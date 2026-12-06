"""
Meta auto-poster (GitHub Actions version).
Reads post folders from ./queue, and when the time in the folder name arrives,
posts to Instagram (photo / carousel / reel) and the Facebook Page.
Meta fetches media from the public raw.githubusercontent.com URL of this repo.

    python poster.py list
    python poster.py once [--dry-run]     post everything that is due, then exit
"""
import json, os, re, shutil, sys, time, logging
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
    raise ValueError("no image/video found in folder")


def load_parts(folder: Path):
    """Caption body and hashtags separately (Threads wants a short text with at most one hashtag)."""
    rd = lambda n: (folder / n).read_text(encoding="utf-8").strip() if (folder / n).exists() else ""
    tags = rd("hashtags.txt") or CONFIG.get("default_hashtags", "")
    return rd("caption.txt"), tags


def read_meta(folder: Path):
    f = folder / "post.json"
    try:
        return json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    except Exception:
        return {}


def write_meta(folder: Path, meta):
    (folder / "post.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")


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


def post_instagram(kind, urls, caption):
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
        cid = gcall("POST", f"{IG_ID}/media", data={
            "media_type": "REELS", "video_url": urls[0], "caption": caption,
            "share_to_feed": "true"})["id"]
    wait_ready(cid)
    return gcall("POST", f"{IG_ID}/media_publish", data={"creation_id": cid})["id"]


def post_facebook(kind, urls, caption):
    if kind == "image":
        return gcall("POST", f"{PAGE_ID}/photos", data={"url": urls[0], "caption": caption})["id"]
    if kind == "carousel":
        data = {"message": caption}
        for i, u in enumerate(urls):
            pid = gcall("POST", f"{PAGE_ID}/photos", data={"url": u, "published": "false"})["id"]
            data[f"attached_media[{i}]"] = json.dumps({"media_fbid": pid})
        return gcall("POST", f"{PAGE_ID}/feed", data=data)["id"]
    return gcall("POST", f"{PAGE_ID}/videos", data={"file_url": urls[0], "description": caption})["id"]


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
    errors = []
    for name in todo:  # one platform failing never blocks the others
        try:
            if name == "instagram":
                done[name] = post_instagram(kind, urls, caption)
            elif name == "facebook":
                done[name] = post_facebook(kind, urls, caption)
            elif name == "threads":
                done[name] = post_threads(kind, urls, *load_parts(folder))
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


def verify():
    """Check the saved credentials with Meta and write a masked, public-safe summary to status.json."""
    st = {"checked_at": datetime.now(TZ).strftime("%Y-%m-%d %H:%M"), "ok": False, "problems": []}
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
    elif cmd == "verify":
        verify()
