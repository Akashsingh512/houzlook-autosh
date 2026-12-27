"""
Meta auto-poster (GitHub Actions version).
Reads post folders from ./queue, and when the time in the folder name arrives,
posts to Instagram (photo / carousel / reel) and the Facebook Page.
Meta fetches media from the public raw.githubusercontent.com URL of this repo.

    python poster.py list
    python poster.py once [--dry-run]     post everything that is due, then exit
"""
import json, os, re, shutil, subprocess, sys, time, logging
from datetime import datetime
from pathlib import Path
from urllib.parse import quote
from zoneinfo import ZoneInfo

import requests

BASE = Path(__file__).resolve().parent
QUEUE, POSTED, FAILED = BASE / "queue", BASE / "posted", BASE / "failed"

cfg_file = BASE / "config.json"
CONFIG = json.loads(cfg_file.read_text(encoding="utf-8")) if cfg_file.exists() else {}
def conf(key, env, default=None):
    return os.environ.get(env) or CONFIG.get(key) or default

TOKEN = conf("access_token", "META_ACCESS_TOKEN")
IG_ID = conf("instagram_user_id", "IG_USER_ID")
PAGE_ID = conf("facebook_page_id", "FB_PAGE_ID")
THREADS_TOKEN = conf("threads_access_token", "THREADS_ACCESS_TOKEN")
THREADS_ID = conf("threads_user_id", "THREADS_USER_ID")
LI_TOKEN = conf("linkedin_access_token", "LINKEDIN_ACCESS_TOKEN")
LI_ORG = conf("linkedin_org_id", "LINKEDIN_ORG_ID")
LI_VERSION = CONFIG.get("linkedin_version", "202511")
YT_ID = conf("youtube_client_id", "YOUTUBE_CLIENT_ID")
YT_SECRET = conf("youtube_client_secret", "YOUTUBE_CLIENT_SECRET")
YT_REFRESH = conf("youtube_refresh_token", "YOUTUBE_REFRESH_TOKEN")
TH_GRAPH = CONFIG.get("threads_graph", "https://graph.threads.net/v1.0")
REPO = conf("repo", "GITHUB_REPOSITORY")            # e.g. youruser/yourrepo
BRANCH = conf("branch", "GITHUB_REF_NAME", "main")
TZ = ZoneInfo(CONFIG.get("timezone", "Asia/Kolkata"))
GRAPH = f"https://graph.facebook.com/{CONFIG.get('graph_version', 'v21.0')}"
GRACE_MIN = CONFIG.get("late_grace_minutes", 120)
POST_IG = CONFIG.get("post_to_instagram", True)
POST_FB = CONFIG.get("post_to_facebook", True)
IMG_EXT = {".jpg", ".jpeg", ".png"}
VID_EXT = {".mp4", ".mov"}

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s",
                    handlers=[logging.FileHandler(BASE / "log.txt", encoding="utf-8"),
                              logging.StreamHandler()])
log = logging.getLogger("poster")


def parse_folder(folder: Path):
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})", folder.name)
    return datetime(*map(int, m.groups())) if m else None


def load_post(folder: Path):
    files = sorted(p for p in folder.iterdir() if p.is_file())
    images = [p for p in files if p.suffix.lower() in IMG_EXT and p.stem.lower() != "cover"]
    videos = [p for p in files if p.suffix.lower() in VID_EXT]
    cap = folder / "caption.txt"
    caption = cap.read_text(encoding="utf-8").strip() if cap.exists() else ""
    tags = folder / "hashtags.txt"
    if tags.exists():
        caption += "\n\n" + tags.read_text(encoding="utf-8").strip()
    elif CONFIG.get("default_hashtags"):
        caption += "\n\n" + CONFIG["default_hashtags"]
    if videos:
        return "reel", videos[:1], caption
    if len(images) > 1:
        return "carousel", images[:10], caption
    if images:
        return "image", images[:1], caption
    if any(PIECE.match(p.name) for p in files):
        raise ValueError("the video did not arrive completely; delete this post and add it again")
    raise ValueError("no image/video found in folder")


def load_parts(folder: Path):
    """Caption body and hashtags separately (Threads wants a short text with at most one hashtag)."""
    rd = lambda n: (folder / n).read_text(encoding="utf-8").strip() if (folder / n).exists() else ""
    tags = rd("hashtags.txt") if (folder / "hashtags.txt").exists() else CONFIG.get("default_hashtags", "")
    return rd("caption.txt"), tags


def read_meta(folder: Path):
    f = folder / "post.json"
    try:
        return json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    except Exception:
        return {}


def write_meta(folder: Path, meta):
    (folder / "post.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")


PIECE = re.compile(r"^(.+)\.part(\d{3})$")


def join_pieces():
    """Big videos sent from the Postify Live page arrive in pieces (01.mp4.part001, ...). Put each one back together."""
    for f in sorted(QUEUE.iterdir()) if QUEUE.exists() else []:
        pieces = sorted(p for p in f.iterdir() if PIECE.match(p.name)) if f.is_dir() else []
        if not pieces:
            continue
        meta, names = read_meta(f), {PIECE.match(p.name)[1] for p in pieces}
        right = [int(PIECE.match(p.name)[2]) for p in pieces] == list(range(1, len(pieces) + 1))
        if len(names) != 1 or not right or len(pieces) != meta.get("pieces"):
            log.error("JOIN %s: pieces are missing (%d of %s)", f.name, len(pieces), meta.get("pieces"))
            continue
        with (f / names.pop()).open("wb") as out:
            for p in pieces:
                out.write(p.read_bytes())
        for p in pieces:
            p.unlink()
        write_meta(f, {k: v for k, v in meta.items() if k != "pieces"})
        log.info("JOINED %s from %d pieces", f.name, len(pieces))


def raw_url(path: Path):
    rel = path.relative_to(BASE).as_posix()
    return f"https://raw.githubusercontent.com/{REPO}/{BRANCH}/{quote(rel)}"


def gcall(method, path, **kw):
    params = kw.pop("params", {})
    params["access_token"] = TOKEN
    r = requests.request(method, f"{GRAPH}/{path}", params=params, timeout=300, **kw)
    j = r.json()
    if r.status_code >= 400 or "error" in j:
        raise RuntimeError(f"Meta API error on {path}: {j.get('error', j)}")
    return j


def wait_ready(cid, tries=90):
    for _ in range(tries):
        s = gcall("GET", cid, params={"fields": "status_code,status"})
        if s.get("status_code") == "FINISHED":
            return
        if s.get("status_code") in ("ERROR", "EXPIRED"):
            raise RuntimeError(f"Instagram processing failed: {s}")
        time.sleep(5)
    raise RuntimeError("Instagram processing timed out")


# ---------------------------------------------------------------- Reel thumbnail
# Without one, Instagram and Facebook show the very first frame, which is often black or blank.
def ffmpeg_exe():
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    import imageio_ffmpeg          # GitHub's machine has no ffmpeg of its own
    return imageio_ffmpeg.get_ffmpeg_exe()


def pick_cover(video: Path):
    """(milliseconds, jpeg bytes) of a good frame: early, not blank, not mid-transition. None if it cannot be read."""
    from PIL import Image, ImageChops, ImageFilter, ImageStat
    W, H, FPS = 90, 160, 2
    ff = ffmpeg_exe()
    raw = subprocess.run([ff, "-v", "error", "-t", "12", "-i", str(video), "-vf", f"fps={FPS}:round=up,scale={W}:{H}",
                          "-f", "rawvideo", "-pix_fmt", "gray", "-"], capture_output=True, timeout=180).stdout
    frames = [Image.frombytes("L", (W, H), raw[i:i + W * H]) for i in range(0, len(raw) - W * H + 1, W * H)]
    if not frames:
        return None
    # detail = how much there is to see (edges); jump = the biggest change in any small area, compared with the frames around it
    detail = [ImageStat.Stat(f.filter(ImageFilter.FIND_EDGES).crop((2, 2, W - 2, H - 2))).mean[0] for f in frames]
    diff = [ImageChops.difference(a, b).resize((9, 16), Image.BOX).getextrema()[1] for a, b in zip(frames, frames[1:])]
    jump = [max(diff[max(0, i - 1):i + 1] or [0]) for i in range(len(frames))]
    score = [d / (1 + j / 25) for d, j in zip(detail, jump)]
    ok = [i for i, f in enumerate(frames) if ImageStat.Stat(f).stddev[0] > 12 and detail[i] > 2.5]
    ok = ok or [max(range(len(frames)), key=detail.__getitem__)]
    start = [i for i in ok if i <= ok[0] + 3 * FPS and i > 0] or ok      # the opening scene, but not frame 0
    top = max(score[i] for i in start)
    best = next(i for i in start if score[i] >= .92 * top)               # the earliest one that is about as good as the best
    sec = best / FPS
    jpg = subprocess.run([ff, "-v", "error", "-ss", f"{sec:.2f}", "-i", str(video), "-frames:v", "1", "-q:v", "3",
                          "-f", "image2", "-c:v", "mjpeg", "-"], capture_output=True, timeout=120).stdout
    return (int(sec * 1000), jpg) if jpg else None


def reel_cover(folder: Path, video: Path):
    """The thumbnail for this Reel: cover.jpg in the post's folder if there is one, else a good frame of the video."""
    own = next((p for p in sorted(folder.iterdir()) if p.stem.lower() == "cover" and p.suffix.lower() in (".jpg", ".jpeg")), None)
    if own:
        return {"url": raw_url(own), "jpg": own.read_bytes()}
    try:
        got = pick_cover(video)
    except Exception as e:                                  # a thumbnail must never stop the post itself
        log.warning("THUMBNAIL could not be made for %s: %s", folder.name, e)
        got = None
    if not got:
        return {"ms": 1000}                                 # one second in is still better than the first frame
    log.info("THUMBNAIL %s: frame at %.1f s", folder.name, got[0] / 1000)
    return {"ms": got[0], "jpg": got[1]}


def set_facebook_cover(video_id, jpg):
    err = None
    for _ in range(8):                                      # Facebook may still be processing the video
        try:
            r = requests.post(f"{GRAPH}/{video_id}/thumbnails", params={"access_token": TOKEN},
                              data={"is_preferred": "true"}, files={"source": ("cover.jpg", jpg, "image/jpeg")}, timeout=120).json()
            if r.get("success") or r.get("id"):
                log.info("THUMBNAIL set on Facebook video %s", video_id)
                return True
            err = r.get("error", r)
        except Exception as e:
            err = type(e).__name__
        time.sleep(15)
    log.warning("THUMBNAIL not set on Facebook video %s: %s", video_id, err)
    return False


def post_instagram(kind, urls, caption, cover=None):
    if kind == "image":
        cid = gcall("POST", f"{IG_ID}/media", data={"image_url": urls[0], "caption": caption})["id"]
    elif kind == "carousel":
        kids = []
        for u in urls:
            k = gcall("POST", f"{IG_ID}/media", data={"image_url": u, "is_carousel_item": "true"})["id"]
            wait_ready(k); kids.append(k)
        cid = gcall("POST", f"{IG_ID}/media", data={
            "media_type": "CAROUSEL", "children": ",".join(kids), "caption": caption})["id"]
    else:
        data = {"media_type": "REELS", "video_url": urls[0], "caption": caption, "share_to_feed": "true"}
        pic = {"cover_url": cover["url"]} if (cover or {}).get("url") else {"thumb_offset": cover["ms"]} if cover else {}
        try:
            cid = gcall("POST", f"{IG_ID}/media", data={**data, **pic})["id"]
            wait_ready(cid)
        except RuntimeError as e:
            if not pic or "timed out" in str(e):
                raise
            log.warning("Instagram did not accept the thumbnail, posting without it: %s", e)   # nothing is published yet
            cid = gcall("POST", f"{IG_ID}/media", data=data)["id"]
    wait_ready(cid)
    return gcall("POST", f"{IG_ID}/media_publish", data={"creation_id": cid})["id"]


def post_facebook(kind, urls, caption, cover=None):
    if kind == "image":
        return gcall("POST", f"{PAGE_ID}/photos", data={"url": urls[0], "caption": caption})["id"]
    if kind == "carousel":
        data = {"message": caption}
        for i, u in enumerate(urls):
            pid = gcall("POST", f"{PAGE_ID}/photos", data={"url": u, "published": "false"})["id"]
            data[f"attached_media[{i}]"] = json.dumps({"media_fbid": pid})
        return gcall("POST", f"{PAGE_ID}/feed", data=data)["id"]
    vid = gcall("POST", f"{PAGE_ID}/videos", data={"file_url": urls[0], "description": caption})["id"]
    if (cover or {}).get("jpg"):
        set_facebook_cover(vid, cover["jpg"])
    return vid


def th_call(method, path, **kw):
    params = kw.pop("params", {})
    params["access_token"] = THREADS_TOKEN
    r = requests.request(method, f"{TH_GRAPH}/{path}", params=params, timeout=120, **kw)
    j = r.json()
    if r.status_code >= 400 or "error" in j:
        raise RuntimeError(f"Threads API error on {path}: {j.get('error', j)}")
    return j


def th_wait(cid, tries=60):
    for _ in range(tries):
        s = th_call("GET", cid, params={"fields": "status,error_message"})
        if s.get("status") == "FINISHED":
            return
        if s.get("status") in ("ERROR", "EXPIRED"):
            raise RuntimeError(f"Threads processing failed: {s}")
        time.sleep(4)
    raise RuntimeError("Threads processing timed out")


def threads_text(body, tags, limit=500):
    first_tag = (re.findall(r"#\w+", tags) or [""])[0]
    text = (body + ("\n\n" + first_tag if first_tag else "")).strip()
    if len(text) > limit:
        text = text[: limit - 1].rsplit(" ", 1)[0].rstrip() + "…"
    return text


def post_threads(kind, urls, body, tags):
    text = threads_text(body, tags)
    uid = THREADS_ID
    if kind == "image":
        cid = th_call("POST", f"{uid}/threads", data={"media_type": "IMAGE", "image_url": urls[0], "text": text})["id"]
    elif kind == "carousel":
        kids = []
        for u in urls:
            k = th_call("POST", f"{uid}/threads", data={"media_type": "IMAGE", "image_url": u, "is_carousel_item": "true"})["id"]
            th_wait(k)
            kids.append(k)
        cid = th_call("POST", f"{uid}/threads", data={"media_type": "CAROUSEL", "children": ",".join(kids), "text": text})["id"]
    else:
        cid = th_call("POST", f"{uid}/threads", data={"media_type": "VIDEO", "video_url": urls[0], "text": text})["id"]
    th_wait(cid)
    return th_call("POST", f"{uid}/threads_publish", data={"creation_id": cid})["id"]


# ---------------------------------------------------------------- LinkedIn (company Page)
LI_API = "https://api.linkedin.com/rest"


def li_headers(extra=None):
    h = {"Authorization": f"Bearer {LI_TOKEN}", "LinkedIn-Version": LI_VERSION, "X-Restli-Protocol-Version": "2.0.0"}
    h.update(extra or {})
    return h


def li_call(method, path, **kw):
    r = requests.request(method, f"{LI_API}/{path}", headers=li_headers(kw.pop("headers", None)), timeout=300, **kw)
    if r.status_code >= 400:
        raise RuntimeError(f"LinkedIn API error on {path}: {r.status_code} {r.text[:300]}")
    return r


def li_escape(text):
    """LinkedIn treats these characters as markup in a post's text. Hashtags (#) are kept so they stay clickable."""
    return re.sub(r"([\\|{}@\[\]()<>*_~])", r"\\\1", text)


def li_upload_image(owner, path: Path):
    j = li_call("POST", "images?action=initializeUpload", json={"initializeUploadRequest": {"owner": owner}}).json()["value"]
    r = requests.put(j["uploadUrl"], data=path.read_bytes(), headers={"Authorization": f"Bearer {LI_TOKEN}"}, timeout=300)
    if r.status_code >= 400:
        raise RuntimeError(f"LinkedIn image upload failed: {r.status_code} {r.text[:200]}")
    return j["image"]


def li_upload_video(owner, path: Path):
    data = path.read_bytes()
    j = li_call("POST", "videos?action=initializeUpload", json={"initializeUploadRequest": {
        "owner": owner, "fileSizeBytes": len(data), "uploadCaptions": False, "uploadThumbnail": False}}).json()["value"]
    etags = []
    for part in j["uploadInstructions"]:
        chunk = data[part["firstByte"]:part["lastByte"] + 1]
        r = requests.put(part["uploadUrl"], data=chunk, headers={"Content-Type": "application/octet-stream"}, timeout=600)
        if r.status_code >= 400:
            raise RuntimeError(f"LinkedIn video upload failed: {r.status_code} {r.text[:200]}")
        etags.append(r.headers.get("etag", "").strip('"'))
    li_call("POST", "videos?action=finalizeUpload", json={"finalizeUploadRequest": {
        "video": j["video"], "uploadToken": j.get("uploadToken", ""), "uploadedPartIds": etags}})
    for _ in range(60):  # wait until LinkedIn has processed the video
        st = li_call("GET", "videos/" + quote(j["video"], safe="")).json().get("status")
        if st == "AVAILABLE":
            return j["video"]
        if st in ("PROCESSING_FAILED",):
            raise RuntimeError("LinkedIn could not process the video")
        time.sleep(5)
    raise RuntimeError("LinkedIn video processing timed out")


def post_linkedin(kind, media, caption):
    owner = f"urn:li:organization:{LI_ORG}"
    body = {"author": owner, "commentary": li_escape(caption)[:3000], "visibility": "PUBLIC",
            "distribution": {"feedDistribution": "MAIN_FEED", "targetEntities": [], "thirdPartyDistributionChannels": []},
            "lifecycleState": "PUBLISHED", "isReshareDisabledByAuthor": False}
    if kind == "image":
        body["content"] = {"media": {"id": li_upload_image(owner, media[0])}}
    elif kind == "carousel":
        body["content"] = {"multiImage": {"images": [{"id": li_upload_image(owner, p)} for p in media]}}
    else:
        body["content"] = {"media": {"id": li_upload_video(owner, media[0])}}
    r = li_call("POST", "posts", json=body)
    return r.headers.get("x-restli-id") or r.headers.get("x-linkedin-id") or "posted"


# ---------------------------------------------------------------- YouTube (videos and Shorts)
def yt_access_token():
    r = requests.post("https://oauth2.googleapis.com/token", data={
        "client_id": YT_ID, "client_secret": YT_SECRET, "refresh_token": YT_REFRESH, "grant_type": "refresh_token"}, timeout=60)
    j = r.json()
    if r.status_code >= 400 or "access_token" not in j:
        raise RuntimeError(f"YouTube sign-in failed: {j.get('error_description') or j.get('error') or j}. "
                           "Reconnect YouTube in Settings.")
    return j["access_token"]


def post_youtube(kind, media, body, tags, privacy="public"):
    if kind != "reel":
        raise RuntimeError("YouTube needs a video. Images and carousels cannot go to YouTube.")
    path = media[0]
    first = (body.strip().splitlines() or ["Houzlook"])[0].strip()
    title = (first[:92] or "Houzlook") + (" #Shorts" if "#shorts" not in first.lower() else "")
    tag_list = re.findall(r"#(\w+)", tags)[:15]
    desc = (body.strip() + "\n\n" + tags.strip() + ("\n#Shorts" if "#shorts" not in tags.lower() else "")).strip()
    meta = {"snippet": {"title": title[:100], "description": desc[:4900], "tags": tag_list, "categoryId": "26"},
            "status": {"privacyStatus": privacy, "selfDeclaredMadeForKids": False}}
    auth = {"Authorization": f"Bearer {yt_access_token()}"}
    init = requests.post("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
                         headers={**auth, "Content-Type": "application/json; charset=UTF-8",
                                  "X-Upload-Content-Type": "video/*"}, json=meta, timeout=60)
    if init.status_code >= 400 or "location" not in init.headers:
        raise RuntimeError(f"YouTube upload could not start: {init.status_code} {init.text[:300]}")
    up = requests.put(init.headers["location"], data=path.read_bytes(), headers={**auth, "Content-Type": "video/*"}, timeout=1800)
    if up.status_code >= 400:
        raise RuntimeError(f"YouTube upload failed: {up.status_code} {up.text[:300]}")
    return up.json().get("id", "uploaded")


# ---------------------------------------------------------------- shared helpers for the extra platforms
WEBSITE = CONFIG.get("website_url", "https://www.houzlook.com")
PIN_ID, PIN_SECRET = conf("pinterest_app_id", "PINTEREST_APP_ID"), conf("pinterest_app_secret", "PINTEREST_APP_SECRET")
PIN_REFRESH, PIN_BOARD = conf("pinterest_refresh_token", "PINTEREST_REFRESH_TOKEN"), conf("pinterest_board_id", "PINTEREST_BOARD_ID")
PIN_ACCESS = conf("pinterest_access_token", "PINTEREST_ACCESS_TOKEN")
PIN_API = ("https://api-sandbox.pinterest.com/v5" if (conf("pinterest_env", "PINTEREST_ENV") or "").lower() == "sandbox"
           else CONFIG.get("pinterest_api", "https://api.pinterest.com/v5"))
TU_CK, TU_CS = conf("tumblr_consumer_key", "TUMBLR_CONSUMER_KEY"), conf("tumblr_consumer_secret", "TUMBLR_CONSUMER_SECRET")
TU_TOK, TU_TS = conf("tumblr_token", "TUMBLR_TOKEN"), conf("tumblr_token_secret", "TUMBLR_TOKEN_SECRET")
TU_BLOG = conf("tumblr_blog", "TUMBLR_BLOG")
BS_HANDLE, BS_PASS = conf("bluesky_handle", "BLUESKY_HANDLE"), conf("bluesky_app_password", "BLUESKY_APP_PASSWORD")
BS_PDS = CONFIG.get("bluesky_pds", "https://bsky.social")
FL_CK, FL_CS = conf("flickr_key", "FLICKR_KEY"), conf("flickr_secret", "FLICKR_SECRET")
FL_TOK, FL_TS = conf("flickr_token", "FLICKR_TOKEN"), conf("flickr_token_secret", "FLICKR_TOKEN_SECRET")
RD_ID, RD_SECRET = conf("reddit_client_id", "REDDIT_CLIENT_ID"), conf("reddit_client_secret", "REDDIT_CLIENT_SECRET")
RD_USER, RD_PASS = conf("reddit_username", "REDDIT_USERNAME"), conf("reddit_password", "REDDIT_PASSWORD")
RD_SUB = conf("reddit_subreddit", "REDDIT_SUBREDDIT")


def skipped(why):
    """A platform that cannot take this kind of post is skipped, so it never marks the whole post as failed."""
    log.info("SKIPPED: %s", why)
    return "skipped: " + why


def title_of(body, limit=100):
    first = next((ln.strip() for ln in body.splitlines() if ln.strip()), "Houzlook")
    return first if len(first) <= limit else first[: limit - 1].rsplit(" ", 1)[0] + "…"


def clip(text, limit):
    text = text.strip()
    return text if len(text) <= limit else text[: limit - 1].rsplit(" ", 1)[0].rstrip() + "…"


def tag_words(tags, n=30):
    return [t for t in re.findall(r"#(\w+)", tags)][:n]


def mime_of(p: Path):
    return {".png": "image/png", ".mp4": "video/mp4", ".mov": "video/quicktime"}.get(p.suffix.lower(), "image/jpeg")


def jpeg_under(path: Path, max_bytes, max_px=2000):
    """Image bytes small enough for strict platforms (Bluesky allows under 1 MB). Returns (bytes, width, height)."""
    from io import BytesIO
    from PIL import Image
    im = Image.open(path)
    im = im.convert("RGB")
    im.thumbnail((max_px, max_px))
    for q in (90, 82, 74, 66, 58, 50, 42):
        buf = BytesIO()
        im.save(buf, "JPEG", quality=q, optimize=True)
        if buf.tell() <= max_bytes:
            return buf.getvalue(), im.width, im.height
        if q == 58:
            im.thumbnail((int(im.width * 0.75), int(im.height * 0.75)))
    raise RuntimeError(f"could not make {path.name} small enough")


def need(ok, what):
    if not ok:
        raise RuntimeError(f"{what} is not connected (Settings, Connect {what})")


# ---------------------------------------------------------------- Pinterest (API v5)
def pin_token():
    if not (PIN_REFRESH and PIN_ID and PIN_SECRET):   # pasted access token (no app secret yet)
        if PIN_ACCESS:
            return PIN_ACCESS
        raise RuntimeError("Pinterest is not connected (Settings, Connect Pinterest)")
    import base64
    basic = base64.b64encode(f"{PIN_ID}:{PIN_SECRET}".encode()).decode()
    r = requests.post("https://api.pinterest.com/v5/oauth/token", headers={"Authorization": f"Basic {basic}"},
                      data={"grant_type": "refresh_token", "refresh_token": PIN_REFRESH}, timeout=60)
    j = r.json()
    if r.status_code >= 400 or "access_token" not in j:
        raise RuntimeError(f"Pinterest sign-in failed: {j.get('message', j)}. Connect Pinterest again in Settings.")
    return j["access_token"]


def pin_call(tok, method, path, **kw):
    r = requests.request(method, f"{PIN_API}/{path}", headers={"Authorization": f"Bearer {tok}"}, timeout=300, **kw)
    j = r.json() if r.content else {}
    if r.status_code >= 400:
        raise RuntimeError(f"Pinterest API error on {path}: {r.status_code} {j.get('message', j)}")
    return j


def post_pinterest(kind, media, urls, body, tags):
    need((PIN_REFRESH or PIN_ACCESS) and PIN_BOARD, "Pinterest")
    tok = pin_token()
    desc = clip(body + ("\n\n" + " ".join("#" + t for t in tag_words(tags, 8)) if tags else ""), 500)
    pin = {"board_id": PIN_BOARD, "title": title_of(body), "description": desc, "link": WEBSITE,
           "alt_text": clip(body, 500)}
    if kind == "image":
        pin["media_source"] = {"source_type": "image_url", "url": urls[0]}
    elif kind == "carousel":
        pin["media_source"] = {"source_type": "multiple_image_urls", "items": [{"url": u} for u in urls[:5]], "index": 0}
    else:
        reg = pin_call(tok, "POST", "media", json={"media_type": "video"})
        up = requests.post(reg["upload_url"], data=reg["upload_parameters"],
                           files={"file": (media[0].name, media[0].read_bytes(), mime_of(media[0]))}, timeout=1800)
        if up.status_code >= 400:
            raise RuntimeError(f"Pinterest video upload failed: {up.status_code} {up.text[:200]}")
        for _ in range(90):
            st = pin_call(tok, "GET", f"media/{reg['media_id']}").get("status")
            if st == "succeeded":
                break
            if st == "failed":
                raise RuntimeError("Pinterest could not process the video")
            time.sleep(5)
        else:
            raise RuntimeError("Pinterest video processing timed out")
        pin["media_source"] = {"source_type": "video_id", "media_id": reg["media_id"], "cover_image_key_frame_time": 1}
    return pin_call(tok, "POST", "pins", json=pin)["id"]


# ---------------------------------------------------------------- Tumblr (Neue Post Format, OAuth 1.0a)
def post_tumblr(kind, media, body, tags):
    need(TU_CK and TU_CS and TU_TOK and TU_TS and TU_BLOG, "Tumblr")
    import oauth1
    blocks, files = [], {}
    if kind == "reel":
        files["vid0"] = (media[0].name, media[0].read_bytes(), mime_of(media[0]))
        blocks.append({"type": "video", "media": {"type": mime_of(media[0]), "identifier": "vid0"}})
    else:
        for i, p in enumerate(media):
            files[f"img{i}"] = (p.name, p.read_bytes(), mime_of(p))
            blocks.append({"type": "image", "media": [{"type": mime_of(p), "identifier": f"img{i}"}]})
    blocks.append({"type": "text", "text": body.strip()})
    payload = {"content": blocks, "tags": ",".join(tag_words(tags))}
    blog = TU_BLOG if "." in TU_BLOG else TU_BLOG + ".tumblr.com"
    url = f"https://api.tumblr.com/v2/blog/{blog}/posts"
    auth = oauth1.header("POST", url, TU_CK, TU_CS, TU_TOK, TU_TS)   # multipart body is not part of the signature
    r = requests.post(url, headers={"Authorization": auth},
                      files={"json": (None, json.dumps(payload), "application/json"), **files}, timeout=600)
    j = r.json()
    if r.status_code >= 400:
        raise RuntimeError(f"Tumblr API error: {r.status_code} {j.get('errors') or j.get('meta')}")
    return str(j.get("response", {}).get("id", "posted"))


# ---------------------------------------------------------------- Bluesky (AT Protocol)
def bs_call(path, jwt=None, **kw):
    h = kw.pop("headers", {})
    if jwt:
        h["Authorization"] = f"Bearer {jwt}"
    r = requests.post(f"{BS_PDS}/xrpc/{path}", headers=h, timeout=120, **kw)
    j = r.json()
    if r.status_code >= 400:
        raise RuntimeError(f"Bluesky error on {path}: {j.get('message') or j.get('error') or j}")
    return j


def bluesky_text(body, tags, limit=300):
    """Fit the caption and as many hashtags as possible into 300 characters, then make the hashtags clickable."""
    tl = ["#" + t for t in tag_words(tags, 5)]
    tail = ""
    for t in tl:   # keep at most ~80 characters of hashtags so the caption itself stays readable
        if len(tail) + len(t) + 1 <= 80:
            tail = (tail + " " + t).strip()
    text = clip(body, limit - (len(tail) + 2 if tail else 0)) + ("\n\n" + tail if tail else "")
    facets, raw = [], text.encode("utf-8")
    for m in re.finditer(rb"#(\w+)", raw):
        facets.append({"index": {"byteStart": m.start(), "byteEnd": m.end()},
                       "features": [{"$type": "app.bsky.richtext.facet#tag", "tag": m.group(1).decode()}]})
    return text, facets


def post_bluesky(kind, media, body, tags):
    need(BS_HANDLE and BS_PASS, "Bluesky")
    if kind == "reel":
        return skipped("Bluesky gets photo posts only from this tool")
    s = bs_call("com.atproto.server.createSession", json={"identifier": BS_HANDLE, "password": BS_PASS})
    jwt, imgs = s["accessJwt"], []
    for p in media[:4]:   # Bluesky allows 4 images per post, each under 1 MB
        data, w, h = jpeg_under(p, 950_000)
        blob = bs_call("com.atproto.repo.uploadBlob", jwt, data=data, headers={"Content-Type": "image/jpeg"})["blob"]
        imgs.append({"alt": clip(body, 300), "image": blob, "aspectRatio": {"width": w, "height": h}})
    text, facets = bluesky_text(body, tags)
    rec = {"$type": "app.bsky.feed.post", "text": text, "facets": facets, "langs": ["en"],
           "createdAt": datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%S.%fZ"),
           "embed": {"$type": "app.bsky.embed.images", "images": imgs}}
    return bs_call("com.atproto.repo.createRecord", jwt,
                   json={"repo": s["did"], "collection": "app.bsky.feed.post", "record": rec})["uri"]


# ---------------------------------------------------------------- Flickr (OAuth 1.0a upload)
def post_flickr(kind, media, body, tags):
    need(FL_CK and FL_CS and FL_TOK and FL_TS, "Flickr")
    import oauth1
    url, ids = "https://up.flickr.com/services/upload/", []
    for i, p in enumerate(media):
        title = title_of(body) + (f" ({i + 1}/{len(media)})" if len(media) > 1 else "")
        params = {"title": title, "description": body.strip() + f"\n\n{WEBSITE}", "tags": " ".join(tag_words(tags, 20)),
                  "is_public": "1", "safety_level": "1", "content_type": "1"}
        auth = oauth1.header("POST", url, FL_CK, FL_CS, FL_TOK, FL_TS, params=params)   # Flickr signs every field except the file
        r = requests.post(url, headers={"Authorization": auth}, data=params,
                          files={"photo": (p.name, p.read_bytes(), mime_of(p))}, timeout=900)
        m = re.search(r"<photoid>(\d+)</photoid>", r.text)
        if r.status_code >= 400 or not m:
            err = re.search(r'msg="([^"]+)"', r.text)
            raise RuntimeError(f"Flickr upload failed: {err.group(1) if err else r.text[:200]}")
        ids.append(m.group(1))
    return ",".join(ids)


# ---------------------------------------------------------------- Reddit (script app; posts to your profile or one subreddit)
RD_UA = f"python:postify-houzlook:1.0 (by /u/{RD_USER or 'unknown'})"


def rd_token():
    r = requests.post("https://www.reddit.com/api/v1/access_token", auth=(RD_ID, RD_SECRET), timeout=60,
                      data={"grant_type": "password", "username": RD_USER, "password": RD_PASS}, headers={"User-Agent": RD_UA})
    j = r.json()
    if "access_token" not in j:
        raise RuntimeError(f"Reddit sign-in failed: {j.get('error', j)}. Check the Reddit details in Settings "
                           "(accounts with two-step login cannot use this).")
    return j["access_token"]


def rd_call(tok, method, path, **kw):
    r = requests.request(method, f"https://oauth.reddit.com/{path}", timeout=120,
                         headers={"Authorization": f"bearer {tok}", "User-Agent": RD_UA}, **kw)
    if r.status_code >= 400:
        raise RuntimeError(f"Reddit API error on {path}: {r.status_code} {r.text[:200]}")
    return r.json()


def rd_upload(tok, p: Path):
    j = rd_call(tok, "POST", "api/media/asset.json", data={"filepath": p.name, "mimetype": mime_of(p)})
    a = j["args"]
    action = ("https:" + a["action"]) if a["action"].startswith("//") else a["action"]
    fields = {f["name"]: f["value"] for f in a["fields"]}
    up = requests.post(action, data=fields, files={"file": (p.name, p.read_bytes(), mime_of(p))}, timeout=600)
    if up.status_code >= 400:
        raise RuntimeError(f"Reddit image upload failed: {up.status_code}")
    return j["asset"]["asset_id"], f"{action}/{fields['key']}"


def post_reddit(kind, media, body, tags):
    need(RD_ID and RD_SECRET and RD_USER and RD_PASS, "Reddit")
    if kind == "reel":
        return skipped("Reddit gets photo posts only from this tool")
    tok, sr = rd_token(), (RD_SUB or f"u_{RD_USER}").removeprefix("r/").removeprefix("/r/")
    title = title_of(body, 300)
    if kind == "image":
        _, url = rd_upload(tok, media[0])
        j = rd_call(tok, "POST", "api/submit", data={"sr": sr, "kind": "image", "title": title, "url": url,
                                                     "api_type": "json", "resubmit": "true", "sendreplies": "true"})
    else:
        items = [{"media_id": rd_upload(tok, p)[0], "caption": "", "outbound_url": WEBSITE} for p in media[:20]]
        j = rd_call(tok, "POST", "api/submit_gallery_post.json", json={
            "sr": sr, "title": title, "items": items, "api_type": "json", "show_error_list": True,
            "nsfw": False, "spoiler": False, "sendreplies": True})
    errs = (j.get("json") or {}).get("errors")
    if errs:
        raise RuntimeError(f"Reddit refused the post in r/{sr}: {errs}")
    return ((j.get("json") or {}).get("data") or {}).get("id") or "submitted"


def extra_checks():
    """Quick sign-in test for each extra platform that has credentials. Returns (summary, problems)."""
    out, probs = {}, []
    tests = []
    if PIN_REFRESH or PIN_ACCESS:
        tests.append(("pinterest", lambda: pin_call(pin_token(), "GET", "user_account").get("username")))
    if BS_HANDLE and BS_PASS:
        tests.append(("bluesky", lambda: bs_call("com.atproto.server.createSession",
                                                 json={"identifier": BS_HANDLE, "password": BS_PASS}).get("handle")))
    if RD_ID and RD_PASS:
        tests.append(("reddit", lambda: rd_call(rd_token(), "GET", "api/v1/me").get("name")))
    if TU_TOK:
        def tu():
            import oauth1
            u = "https://api.tumblr.com/v2/user/info"
            return requests.get(u, headers={"Authorization": oauth1.header("GET", u, TU_CK, TU_CS, TU_TOK, TU_TS)},
                                timeout=30).json()["response"]["user"]["name"]
        tests.append(("tumblr", tu))
    if FL_TOK:
        def fl():
            import oauth1
            u, q = "https://www.flickr.com/services/rest/", {"method": "flickr.test.login", "format": "json", "nojsoncallback": "1"}
            j = requests.get(u, params=q, headers={"Authorization": oauth1.header("GET", u, FL_CK, FL_CS, FL_TOK, FL_TS, params=q)},
                             timeout=30).json()
            return j["user"]["username"]["_content"]
        tests.append(("flickr", fl))
    for name, fn in tests:
        try:
            out[name] = {"ok": True, "user": fn()}
        except Exception as e:
            out[name] = {"ok": False}
            probs.append(f"{name.title()}: {e}")
    return out, probs


EXTRA = {"pinterest", "tumblr", "bluesky", "flickr", "reddit"}


def publish(folder: Path, dry=False):
    kind, media, caption = load_post(folder)
    meta = read_meta(folder)
    plats = meta.get("platforms") or [n for n, on in (("instagram", POST_IG), ("facebook", POST_FB)) if on]
    done = dict(meta.get("done", {}))
    todo = [x for x in plats if x not in done]
    log.info("POST %s | %s | %d file(s) | to: %s | already done: %s", folder.name, kind, len(media), todo, list(done))
    if dry:
        return
    urls = [raw_url(p) for p in media]
    for u in urls:  # make sure the platforms will be able to fetch it
        if requests.head(u, timeout=30, allow_redirects=True).status_code != 200:
            raise RuntimeError(f"Media not public yet: {u} (is the repo public and pushed?)")
    cover = reel_cover(folder, media[0]) if kind == "reel" and {"instagram", "facebook"} & set(todo) else None
    errors = []
    for name in todo:  # one platform failing never blocks the others
        try:
            if name == "instagram":
                done[name] = post_instagram(kind, urls, caption, cover)
            elif name == "facebook":
                done[name] = post_facebook(kind, urls, caption, cover)
            elif name == "threads":
                done[name] = post_threads(kind, urls, *load_parts(folder))
            elif name == "linkedin":
                if not (LI_TOKEN and LI_ORG):
                    raise RuntimeError("LinkedIn is not connected (Settings, Connect LinkedIn)")
                done[name] = post_linkedin(kind, media, caption)
            elif name == "youtube":
                if not (YT_ID and YT_SECRET and YT_REFRESH):
                    raise RuntimeError("YouTube is not connected (Settings, Connect YouTube)")
                done[name] = post_youtube(kind, media, *load_parts(folder), privacy=meta.get("youtube_privacy", "public"))
            elif name == "pinterest":
                done[name] = post_pinterest(kind, media, urls, *load_parts(folder))
            elif name == "tumblr":
                done[name] = post_tumblr(kind, media, *load_parts(folder))
            elif name == "bluesky":
                done[name] = post_bluesky(kind, media, *load_parts(folder))
            elif name == "flickr":
                done[name] = post_flickr(kind, media, *load_parts(folder))
            elif name == "reddit":
                done[name] = post_reddit(kind, media, *load_parts(folder))
            else:
                raise RuntimeError("this platform is not set up yet")
        except Exception as e:
            errors.append(f"{name}: {e}")
            log.error("PLATFORM FAILED %s %s: %s", folder.name, name, e)
        write_meta(folder, {**meta, "platforms": plats, "done": done})  # remember what already went out
    if errors:
        raise RuntimeError(" | ".join(errors) + (f"   (already posted to: {', '.join(done)})" if done else ""))
    log.info("DONE %s -> %s", folder.name, done)


def finish(folder: Path, dest: Path):
    dest.mkdir(exist_ok=True)
    target = dest / folder.name
    shutil.move(str(folder), target)
    if dest == POSTED:  # keep repo small: drop the media, keep caption as a record
        for p in target.iterdir():
            if p.suffix.lower() in IMG_EXT | VID_EXT:
                p.unlink()


STATUS_FILE = BASE / "status.json"


def mask(s, keep=5):
    """Show only the first few characters, hide the rest."""
    s = s or ""
    return s[:keep] + "*" * max(4, min(len(s) - keep, 18)) if s else ""


def connected():
    """Names of the platforms that have their keys saved, for the Postify Live page."""
    c = lambda *names: all(conf(n.lower(), n) for n in names)
    on = {"instagram": TOKEN and IG_ID, "facebook": TOKEN and PAGE_ID, "threads": THREADS_TOKEN and THREADS_ID,
          "linkedin": LI_TOKEN and LI_ORG, "youtube": YT_ID and YT_SECRET and YT_REFRESH,
          "pinterest": (PIN_ACCESS or c("PINTEREST_REFRESH_TOKEN")) and c("PINTEREST_BOARD_ID"),
          "tumblr": c("TUMBLR_TOKEN", "TUMBLR_BLOG"), "bluesky": c("BLUESKY_HANDLE", "BLUESKY_APP_PASSWORD"),
          "flickr": c("FLICKR_TOKEN"), "reddit": c("REDDIT_CLIENT_ID", "REDDIT_PASSWORD")}
    return [k for k, v in on.items() if v]


def verify():
    """Check the saved credentials with Meta and write a masked, public-safe summary to status.json."""
    st = {"checked_at": datetime.now(TZ).strftime("%Y-%m-%d %H:%M"), "ok": False, "problems": [], "connected": connected()}
    try:
        d = requests.get(f"{GRAPH}/debug_token", params={"input_token": TOKEN, "access_token": TOKEN},
                         timeout=30).json().get("data", {})
        need = {"pages_show_list", "pages_manage_posts", "pages_read_engagement",
                "instagram_basic", "instagram_content_publish"}
        missing = sorted(need - set(d.get("scopes", [])))
        exp = d.get("expires_at") or 0
        st["token"] = {"preview": mask(TOKEN, 6), "type": d.get("type"), "valid": bool(d.get("is_valid")),
                       "expires": "never" if not exp else datetime.fromtimestamp(exp, TZ).strftime("%Y-%m-%d %H:%M"),
                       "missing_scopes": missing}
        page = requests.get(f"{GRAPH}/{PAGE_ID}", params={"fields": "name", "access_token": TOKEN}, timeout=30).json()
        ig = requests.get(f"{GRAPH}/{IG_ID}", params={"fields": "username", "access_token": TOKEN}, timeout=30).json()
        st["page"] = {"id": mask(PAGE_ID, 4), "name": page.get("name")}
        st["instagram"] = {"id": mask(IG_ID, 5), "username": ig.get("username")}
        if not d.get("is_valid"):
            st["problems"].append("The access token is not valid any more. Generate a new one.")
        if missing:
            st["problems"].append("Token is missing permissions: " + ", ".join(missing))
        if not page.get("name"):
            st["problems"].append("The token cannot see the Facebook Page.")
        if not ig.get("username"):
            st["problems"].append("The token cannot see the Instagram account.")
        if exp and exp - time.time() < 7 * 86400:
            st["problems"].append("The token expires soon. Replace it with a never-expiring token.")
        if THREADS_TOKEN and THREADS_ID:
            try:
                me = th_call("GET", "me", params={"fields": "id,username"})
                if str(me.get("id")) != str(THREADS_ID):
                    st["problems"].append("The saved Threads user ID does not match the token. Save the Threads token again in Settings.")
                st["threads"] = {"id": mask(THREADS_ID, 4), "username": me.get("username"),
                                 "refreshed_at": _prev_status().get("threads", {}).get("refreshed_at")}
                _maybe_refresh_threads(st)
            except Exception as e:
                st["problems"].append(f"Threads: {e}")
        st["extra"], probs = extra_checks()
        st["problems"] += probs
        st["ok"] = not st["problems"]
    except Exception as e:
        st["problems"].append(f"Could not reach Meta: {e}")
    STATUS_FILE.write_text(json.dumps(st, indent=2), encoding="utf-8")
    log.info("VERIFY ok=%s problems=%s", st["ok"], st["problems"])
    return st


def _prev_status():
    try:
        return json.loads(STATUS_FILE.read_text(encoding="utf-8"))
    except Exception:
        return {}


def _maybe_refresh_threads(st):
    """Threads tokens last 60 days. If a repo-secrets token is available, renew it every ~10 days."""
    admin = os.environ.get("GH_ADMIN_TOKEN")
    th = st["threads"]
    th["auto_refresh"] = bool(admin)
    if not admin:
        th["note"] = "Add the GH_ADMIN_TOKEN secret so this token renews itself. Otherwise it expires after 60 days."
        return
    last = th.get("refreshed_at")
    if last and (datetime.now(TZ).replace(tzinfo=None) - datetime.strptime(last, "%Y-%m-%d")).days < 10:
        return
    r = requests.get("https://graph.threads.net/refresh_access_token",
                     params={"grant_type": "th_refresh_token", "access_token": THREADS_TOKEN}, timeout=30).json()
    if "access_token" not in r:
        th["note"] = f"Token refresh failed: {r.get('error', r)}"
        return
    import subprocess
    c = subprocess.run(["gh", "secret", "set", "THREADS_ACCESS_TOKEN", "-R", REPO], input=r["access_token"], text=True,
                       capture_output=True, env={**os.environ, "GH_TOKEN": admin})
    if c.returncode == 0:
        th["refreshed_at"] = datetime.now(TZ).strftime("%Y-%m-%d")
        th["note"] = "Token renewed automatically."
    else:
        th["note"] = "Token refreshed but could not be saved: " + c.stderr[:120]


def maybe_verify(max_age_h=12):
    try:
        old = datetime.strptime(json.loads(STATUS_FILE.read_text(encoding="utf-8"))["checked_at"], "%Y-%m-%d %H:%M")
        if (datetime.now(TZ).replace(tzinfo=None) - old).total_seconds() < max_age_h * 3600:
            return
    except Exception:
        pass
    verify()


def run_once(dry=False):
    now = datetime.now(TZ).replace(tzinfo=None)
    for f in sorted(QUEUE.iterdir()) if QUEUE.exists() else []:
        when = parse_folder(f) if f.is_dir() else None
        if when is None or when > now:
            continue
        late = (now - when).total_seconds() / 60
        if late > GRACE_MIN:
            log.warning("SKIP %s (%.0f min late) -> failed", f.name, late)
            if not dry: finish(f, FAILED)
            continue
        try:
            publish(f, dry)
            if not dry: finish(f, POSTED)
        except Exception as e:
            log.error("FAILED %s: %s", f.name, e)
            if not dry:
                (f / "error.txt").write_text(str(e), encoding="utf-8")
                finish(f, FAILED)


if __name__ == "__main__":
    QUEUE.mkdir(exist_ok=True)
    cmd = sys.argv[1] if len(sys.argv) > 1 else "list"
    if cmd == "list":
        for f in sorted(QUEUE.iterdir()):
            if f.is_dir():
                try: kind = load_post(f)[0]
                except Exception as e: kind = f"INVALID ({e})"
                print(f"{parse_folder(f) or 'BAD NAME'}  {kind:9}  {f.name}")
    elif cmd == "once":
        run_once("--dry-run" in sys.argv)
        if "--dry-run" not in sys.argv and TOKEN:
            maybe_verify()
    elif cmd == "join":
        join_pieces()
    elif cmd == "covers":      # test only: shows the thumbnail each waiting Reel gets and asks Instagram to accept it. Publishes nothing.
        for f in sorted(QUEUE.iterdir()):
            if not f.is_dir():
                continue
            kind, media, caption = load_post(f)
            if kind != "reel":
                continue
            auto, c = pick_cover(media[0]), reel_cover(f, media[0])
            log.info("COVER %s | own file: %s | automatic: %s", f.name, "url" in c, f"{auto[0] / 1000:.1f} s" if auto else "none")
            for pic in ([{"cover_url": c["url"]}] if "url" in c else []) + ([{"thumb_offset": auto[0]}] if auto else []):
                try:
                    wait_ready(gcall("POST", f"{IG_ID}/media", data={"media_type": "REELS", "video_url": raw_url(media[0]), "caption": "test", **pic})["id"])
                    log.info("COVER %s | Instagram accepted %s", f.name, list(pic)[0])
                except Exception as e:
                    log.error("COVER %s | Instagram refused %s: %s", f.name, list(pic)[0], e)
    elif cmd == "verify":
        verify()
