"""
Create: one topic becomes an image, a carousel or a Reel in the brand's own look.
The words come from Claude Code on this PC, the designs are HTML (studio/design.js), so there is nothing to pay per post.
Everything here is private to this PC (studio_data/, not sent to GitHub) until a post is approved.
"""
import base64, io, json, os, queue, re, shutil, subprocess, tempfile, threading, time, urllib.error, urllib.request, uuid
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urlparse

A = None            # what we use from app.py, set by setup()
LOCK = threading.RLock()
JOBS = queue.Queue()
BUSY = {}           # draft id or "plan:<brand>" -> {"what", "p"}
NOTES = {}          # brand id -> last planning error
WANTED = {}         # the slide that is waiting for a picture from the browser: {"id", "i", "head", "prompt", "t"}
CF = "https://api.cloudflare.com/client/v4/accounts/"
ID = re.compile(r"[a-f0-9]{10}")
FILE = re.compile(r"[a-f0-9]{12}\.jpg")
FORMATS, LOOKS = ("image", "carousel", "reel"), ("editorial", "bold", "night")
FONTS, MUSIC = ("modern", "elegant", "friendly", "strong"), ("calm", "bright", "warm", "none")
LAYOUTS = ("cover", "point", "list", "compare", "end")
HEX = re.compile(r"#[0-9a-fA-F]{6}")
STATIC = {".js": "application/javascript; charset=utf-8", ".html": "text/html; charset=utf-8", ".woff2": "font/woff2", ".m4a": "audio/mp4"}


def setup(app):
    """app: an object with BASE, BUCKETS, NOWIN, QLOCK, PLATFORMS, slug, now_local, settings, read_meta, write_meta, schedule_push, log_event."""
    global A, DATA, ICONS
    A = app
    DATA = A.BASE / "studio_data"
    ICONS = re.findall(r'^"([a-z0-9-]+)":', (A.BASE / "studio" / "icons.js").read_text(encoding="utf-8"), re.M)
    for d in ("brands", "drafts", "out"):
        (DATA / d).mkdir(parents=True, exist_ok=True)
    for d in drafts():                      # the dashboard was closed in the middle of something
        if d["status"] in ("writing", "making"):
            d["status"] = "draft" if d["slides"] else "idea"
            save(d)
    threading.Thread(target=worker, daemon=True).start()


# ---------------------------------------------------------------- storage
def _write(f: Path, obj):
    t = f.with_suffix(".tmp")
    t.write_text(json.dumps(obj, indent=1, ensure_ascii=False), encoding="utf-8")
    os.replace(t, f)


def _id(v):
    if not ID.fullmatch(str(v or "")):
        raise ValueError("bad id")
    return v


def bdir(b):
    return DATA / "brands" / _id(b)


def brand(b):
    f = bdir(b) / "brand.json"
    if not f.exists():
        raise ValueError("This brand no longer exists")
    return json.loads(f.read_text(encoding="utf-8"))


def brands():
    out = [json.loads(f.read_text(encoding="utf-8")) for f in (DATA / "brands").glob("*/brand.json")]
    return sorted(out, key=lambda b: b["created"])


def draft(i):
    f = DATA / "drafts" / (_id(i) + ".json")
    if not f.exists():
        raise ValueError("This draft no longer exists")
    return json.loads(f.read_text(encoding="utf-8"))


def drafts():
    return [json.loads(f.read_text(encoding="utf-8")) for f in (DATA / "drafts").glob("*.json")]


def save(d):
    _write(DATA / "drafts" / (d["id"] + ".json"), d)


def out_dir(i):
    return DATA / "out" / _id(i)


def new_draft(b, fmt, topic, when=None, note=""):
    d = {"id": uuid.uuid4().hex[:10], "brand": b["id"], "format": fmt, "topic": topic[:200], "note": note[:400], "when": when, "status": "idea", "error": "",
         "look": b["look"], "music": b["music"], "slides": [], "caption": "", "hashtags": "", "created": time.time(), "rev": 0}
    save(d)
    return d


# ---------------------------------------------------------------- cleaning (AI answers and browser input go through the same door)
def txt(v, n):
    return re.sub(r"\s+", " ", v if isinstance(v, str) else str(v) if isinstance(v, (int, float)) else "").strip()[:n]


def clean_slides(raw, b, fmt):
    out, photos = [], {p["f"] for p in b["photos"]}
    for s in (raw if isinstance(raw, list) else [])[:10]:
        if not isinstance(s, dict):
            continue
        lay = s.get("layout") if s.get("layout") in LAYOUTS else "point"
        side = lambda x: {"title": txt((x or {}).get("title"), 30), "items": [t for t in (txt(i, 70) for i in ((x or {}).get("items") or [])[:4]) if t]} if isinstance(x, dict) else None
        o = {"layout": lay, "kicker": txt(s.get("kicker"), 60), "head": txt(s.get("head"), 120), "text": txt(s.get("text"), 260),
             "icon": s.get("icon") if s.get("icon") in ICONS else "sparkles", "photo": s.get("photo") if s.get("photo") in photos else "", "pic": txt(s.get("pic"), 500),
             "n": int(s["n"]) if str(s.get("n") or "").isdigit() and 0 < int(s["n"]) < 100 else 0}
        if lay == "list":
            o["items"] = [t for t in (txt(i, 90) for i in (s.get("items") or [])[:6]) if t]
        if lay == "compare":
            o["left"], o["right"] = side(s.get("left")), side(s.get("right"))
        if lay == "end":
            o["cta"] = txt(s.get("cta"), 40)
        out.append(o)
    return out[:1] if fmt == "image" else out


def clean_tags(v):
    seen = {}
    for t in re.findall(r"[^\s#,]+", " ".join(v) if isinstance(v, list) else str(v or "")):
        seen.setdefault(t.lower(), "#" + t)
    return " ".join(seen.values())[:900]


def clean_brand(d, old):
    b = dict(old)
    for k, n in (("name", 60), ("what", 400), ("tone", 200), ("language", 60), ("site", 80), ("phone", 40), ("tags", 300), ("avoid", 400)):
        if k in d:
            b[k] = txt(d[k], n)
    if not b["name"].replace("*", "").strip():
        raise ValueError("Give the brand a name")
    for k in ("main", "dark", "light", "accent"):
        if HEX.fullmatch(str((d.get("colors") or {}).get(k, ""))):
            b["colors"][k] = d["colors"][k].lower()
    for k, ok in (("font", FONTS), ("look", LOOKS), ("music", MUSIC)):
        if d.get(k) in ok:
            b[k] = d[k]
    for k in ("logo_has_name", "auto_photos"):
        if k in d:
            b[k] = bool(d[k])
    return b


def save_brand(d):
    with LOCK:
        if d.get("id"):
            b = clean_brand(d, brand(d["id"]))
        else:
            b = clean_brand(d, {"id": uuid.uuid4().hex[:10], "created": time.time(), "name": "", "what": "", "tone": "Warm and helpful", "language": "English", "site": "", "phone": "",
                                "tags": "", "avoid": "", "colors": {"main": "#2f5d50", "dark": "#141414", "light": "#f4f1ea", "accent": "#f2c879"}, "font": "modern", "look": "editorial",
                                "music": "warm", "logo": "", "logo_opaque": False, "logo_color": "#888888", "logo_has_name": False, "photos": [], "connected": False})
            (bdir(b["id"]) / "photos").mkdir(parents=True)
        if d.get("connected") and not b["connected"]:       # the accounts connected to this Postify belong to one brand only
            for x in brands():
                if x["connected"] and x["id"] != b["id"]:
                    x["connected"] = False
                    _write(bdir(x["id"]) / "brand.json", x)
        if "connected" in d:
            b["connected"] = bool(d["connected"])
        _write(bdir(b["id"]) / "brand.json", b)
        return b


def open_image(raw):
    from PIL import Image, ImageOps
    try:
        im = Image.open(io.BytesIO(raw))
        im.load()
        return ImageOps.exif_transpose(im)
    except Exception:
        raise ValueError("This picture could not be opened. Use a JPG or PNG.")


def set_logo(bid, raw):
    im = open_image(raw).convert("RGBA")
    im.thumbnail((900, 900))
    opaque = im.getchannel("A").getextrema()[0] > 250
    if not opaque:
        im = im.crop(im.getchannel("A").point(lambda v: 255 if v > 12 else 0).getbbox() or (0, 0, *im.size))
    else:                                   # cut an even white border away
        from PIL import Image, ImageChops
        flat = im.convert("RGB")
        box = ImageChops.difference(flat, Image.new("RGB", flat.size, flat.getpixel((0, 0)))).convert("L").point(lambda v: 255 if v > 18 else 0).getbbox()
        if box:
            im = im.crop(box)
    small, best, score = im.resize((60, 60)), "#888888", -1.0
    count = {}
    for r, g, bl, al in small.getdata():
        if al > 200:
            k = (r // 24, g // 24, bl // 24)
            c = count.setdefault(k, [0, 0, 0, 0])
            for i, v in enumerate((1, r, g, bl)):
                c[i] += v
    for n, r, g, bl in count.values():
        r, g, bl = r / n, g / n, bl / n
        sat = (max(r, g, bl) - min(r, g, bl)) / 255
        s = n * (.04 + sat) * (0 if min(r, g, bl) > 232 else 1)
        if s > score:
            best, score = f"#{int(r):02x}{int(g):02x}{int(bl):02x}", s
    with LOCK:
        b = brand(bid)
        im.save(bdir(bid) / "logo.png")
        b.update(logo=f"/studio/logo?brand={bid}&v={int(time.time())}", logo_opaque=opaque, logo_color=best)
        _write(bdir(bid) / "brand.json", b)
        return b


def add_photo(bid, raw, name, ai=False):
    im = open_image(raw).convert("RGB")
    im.thumbnail((2200, 2200))
    f = uuid.uuid4().hex[:12] + ".jpg"
    with LOCK:
        b = brand(bid)
        if len(b["photos"]) >= 60:
            raise ValueError("A brand can hold 60 photos. Remove some first.")
        im.save(bdir(bid) / "photos" / f, quality=90)
        b["photos"].append({"f": f, "name": txt(name, 80), **({"ai": True} if ai else {})})
        _write(bdir(bid) / "brand.json", b)
        return b


# ---------------------------------------------------------------- writing with Claude Code
def claude(prompt, sheet=None, timeout=240):
    exe = shutil.which("claude")
    if not exe:
        raise ValueError("Claude Code is not installed on this PC, so the writing step is unavailable.")
    tmp = Path(tempfile.mkdtemp(prefix="postify-write-"))
    try:
        if sheet:
            (tmp / "photos.jpg").write_bytes(sheet)
        r = subprocess.run([exe, "-p", "--output-format", "text", "--model", "sonnet", "--tools", "Read" if sheet else "", "--allowedTools", "Read",
                            "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence"],
                           input=prompt, cwd=tmp, capture_output=True, text=True, timeout=timeout, encoding="utf-8", **A.NOWIN)
        out = (r.stdout or "").strip()
        m = re.search(r"\{.*\}", out, re.S)
        if r.returncode or not m:
            err = " ".join(x for x in (r.stderr or "").splitlines() if not x.startswith("Warning:")).strip()
            raise ValueError("Claude could not write this: " + (err or out or "no answer")[:240])
        return json.loads(m.group(0))
    except subprocess.TimeoutExpired:
        raise ValueError("Writing took too long. Try again.")
    except json.JSONDecodeError:
        raise ValueError("The answer from Claude was not complete. Try again.")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def about(b):
    rows = [("Brand", b["name"].replace("*", "")), ("What they do", b["what"]), ("Tone", b["tone"]), ("Language of all text", b["language"]), ("Website", b["site"]), ("Never say or do", b["avoid"])]
    return "\n".join(f"{k}: {v}" for k, v in rows if v)


RULES = """Rules for the words:
- Specific and useful. A reader should learn something they can use today. No empty lines like "elevate your space" or "in today's world".
- Never invent facts about the brand: no prices, offers, discounts, years of experience, awards, client names, reviews, guarantees or numbers that are not given above. No made-up statistics or studies.
- Plain punctuation. No em dashes, no emojis in slides, no hashtags in slides.
- In "head", put *stars* around the one to three words that matter most, like: Plan the *whole wall* first"""


def sheet_of(b):
    from PIL import Image, ImageDraw, ImageFont
    ph = b["photos"][-40:]
    if not ph:
        return None, []
    n, c = len(ph), 6
    im = Image.new("RGB", (c * 230, -(-n // c) * 230), "#fff")
    dr = ImageDraw.Draw(im)
    for i, p in enumerate(ph):
        with Image.open(bdir(b["id"]) / "photos" / p["f"]) as t:
            t = t.convert("RGB")
            t.thumbnail((220, 220))
            x, y = i % c * 230 + 5, i // c * 230 + 5
            im.paste(t, (x, y))
        dr.rectangle((x, y, x + 46, y + 34), fill="#000")
        dr.text((x + 8, y + 4), str(i + 1), fill="#fff", font=ImageFont.load_default(24))
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=82)
    return buf.getvalue(), ph


SPEC = {
    "image": '"image": {"slides": [ONE slide: "cover", "list" or "compare", whichever explains the topic best at a glance], "caption", "hashtags"}',
    "carousel": '"carousel": {"slides": [6 to 8 slides: first "cover" with a strong hook, then "point" slides (number them with "n": 1, 2, 3...), at most one "list" or "compare", last "end"], "caption", "hashtags"}',
    "reel": '"reel": {"slides": [6 or 7 scenes: first "cover" whose head is a hook of at most 7 words, then short "point" scenes, at most one "list" or "compare", last "end"], "caption", "hashtags"}. '
            'Reel scenes are on screen for about 3 seconds, so keep head to 6 words or fewer and text to 9 words or fewer, with 3 items or fewer',
}


def write(ids, ask=""):
    ds = [draft(i) for i in ids]
    b = brand(ds[0]["brand"])
    sheet, ph = sheet_of(b)
    fake = [str(i + 1) for i, p in enumerate(ph) if p.get("ai")]
    pics = ("Real photos from this brand are in photos.jpg, each with a number in its corner. Look at it with the Read tool. When a photo truly fits a slide, set \"photo\" to its number. "
            "Do not use the same photo twice in one post, do not force a photo that does not fit, and never describe something as this brand's finished project unless the photo clearly shows it." + (f" Photos {', '.join(fake)} were made by AI: use them only as a mood picture, never as this brand's work." if fake else "")) if ph else 'There are no photos, so set "photo" to 0.'
    before = ""
    if ask and ds[0]["slides"]:
        cur = [{k: v for k, v in s.items() if k != "photo"} for s in ds[0]["slides"]]
        before = f"\nThe current version is:\n{json.dumps({'slides': cur, 'caption': ds[0]['caption']}, ensure_ascii=False)}\nChange it as the owner asks: {ask}\nKeep whatever they did not ask to change.\n"
    note = f"\nNotes for this post: {ds[0]['note']}" if ds[0]["note"] else ""
    prompt = f"""You write social media posts for this brand.
{about(b)}

Topic: {ds[0]["topic"]}{note}
{before}
{RULES}

{pics}

Each slide is an object: {{"layout", "kicker", "head", "text", "icon", "photo", "pic", "n"}}
- layout "cover": head up to 8 words, text up to 14 words. "point": head up to 6 words, text up to 22 words. "list": head plus "items", 3 to 5 lines of up to 7 words each.
  "compare": head plus "left" and "right", each {{"title": 1 or 2 words, "items": 2 or 3 lines of up to 7 words}}; the right side is the better choice. "end": head up to 7 words, text up to 14 words, "cta" 2 to 4 words for the button.
- kicker is an optional few words above the head. Leave it "" unless it adds something.
- pic: for the cover and for the two to four "point" slides that gain most from a photo and have none: one sentence describing one realistic photo (the subject, materials, light, camera angle). Nothing else: no people, no text, no brand names. Otherwise "".
- icon is one of: {", ".join(ICONS)}
Caption: a strong first line, two to four short lines that add something the slides do not say, and a simple call to action. Hashtags: 8 to 12, relevant, as one string.

Reply with ONLY one JSON object with these keys:
{(chr(10)).join(SPEC[d["format"]] for d in ds)}"""
    ans = claude(prompt, sheet)
    for d in ds:
        got = ans.get(d["format"]) if isinstance(ans.get(d["format"]), dict) else ans if len(ds) == 1 else {}
        for s in got.get("slides") or []:
            if isinstance(s, dict):
                k = str(s.get("photo") or "0")
                s["photo"] = ph[int(k) - 1]["f"] if k.isdigit() and 0 < int(k) <= len(ph) else ""
        slides = clean_slides(got.get("slides"), b, d["format"])
        with LOCK:
            d = draft(d["id"])
            if slides:
                d.update(slides=slides, caption=str(got.get("caption") or "").strip()[:2000], hashtags=clean_tags(f"{b['tags']} {clean_tags(got.get('hashtags'))}"), status="draft", error="", rev=d["rev"] + 1)
                clear_files(d["id"])
                items = [{"i": i, "prompt": s["pic"]} for i, s in enumerate(slides) if s["pic"] and not s["photo"] and s["layout"] in ("cover", "point")]
                if b.get("auto_photos") and keys() and items and not ask:
                    d["status"] = "writing"
                    JOBS.put(("photo", d["id"], items))
            else:
                d.update(status="draft" if d["slides"] else "idea", error="The answer had no slides in it. Try again.")
            save(d)


def plan(bid, d):
    b = brand(bid)
    n = max(1, min(31, int(d.get("count") or 12)))
    start = datetime.fromisoformat(d["start"])
    slot = d.get("time") if re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", str(d.get("time"))) else "18:00"
    want = [f for f in FORMATS if f in (d.get("formats") or FORMATS)] or list(FORMATS)
    days = [start + timedelta(days=int(i * 30 / n)) for i in range(n)]
    used = [x["topic"] for x in drafts() if x["brand"] == bid][-60:]
    prompt = f"""Plan {n} social media posts for this brand.
{about(b)}
{"Focus for this month: " + txt(d.get("focus"), 400) if d.get("focus") else ""}

The posts go out on these dates, in order: {", ".join(f"{x:%a %d %b %Y}" for x in days)}
{"Already made, so do not repeat: " + "; ".join(used) if used else ""}

Mix: practical tips, mistakes to avoid, choices explained side by side, questions customers really ask, how the work is done. Every topic is specific enough to write a post from, in at most 12 words, and different from the others.
If a date is a day with a fixed date every year (such as 1 or 26 January, 14 February, 15 August, 25 December) you may use it. Do not mention festivals whose date moves from year to year.
Never invent offers, prices, awards or client stories.
"format" is one of: {", ".join(want)}. Use them in a varied order. Use "reel" for things that work as short lines, "carousel" for steps and lists, "image" for one clear idea.

Reply with ONLY: {{"posts": [{{"format": "...", "topic": "...", "note": "one line on the angle"}}]}} with exactly {n} posts."""
    posts = [p for p in claude(prompt).get("posts") or [] if isinstance(p, dict) and txt(p.get("topic"), 200)]
    if not posts:
        raise ValueError("The plan came back empty. Try again.")
    with LOCK:
        for x, p in zip(days, posts):
            new_draft(b, p.get("format") if p.get("format") in want else want[0], txt(p["topic"], 200), f"{x:%Y-%m-%d}T{slot}", txt(p.get("note"), 400))


# ---------------------------------------------------------------- AI photos (Cloudflare's free daily allowance)
def keys():
    f = DATA / "keys.json"
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else None


def cf(path, k, data=None, ctype="application/json"):
    r = urllib.request.Request((CF + k["account"] + path).rstrip("/"), data=data, headers={"Authorization": "Bearer " + k["token"], "Content-Type": ctype})
    try:
        with urllib.request.urlopen(r, timeout=90) as x:
            raw, kind = x.read(30_000_000), x.headers.get("Content-Type", "")
    except urllib.error.HTTPError as e:
        why = e.read(3000).decode("utf-8", "replace")
        if e.code in (401, 403) or '"code":10000' in why.replace(" ", ""):
            raise ValueError("Cloudflare did not accept the key. Check the Account ID and that the key allows Workers AI.")
        if e.code == 429 or "neurons" in why.lower():
            raise ValueError("Today's free Cloudflare pictures are used up. They come back at 5:30 in the morning. Until then use ChatGPT or Gemini.")
        m = re.search(r'"message"\s*:\s*"([^"]{1,160})', why)
        raise ValueError(f"Cloudflare could not make this picture ({e.code}). " + (m[1] if m else ""))
    except OSError:
        raise ValueError("Cloudflare could not be reached. Check the internet connection.")
    return raw if kind.startswith("image/") else json.loads(raw)


def save_keys(d):
    a, t = str(d.get("account") or "").strip().lower(), str(d.get("token") or "").strip()
    if not re.fullmatch(r"[\w-]{20,200}", t):
        raise ValueError("That does not look like a Cloudflare key. Copy it again.")
    m = re.search(r"(?<![a-z0-9])[a-f0-9]{32}(?![a-z0-9])", a)      # the ID itself, or a dash.cloudflare.com link that holds it
    if a and not m:
        raise ValueError("The Account ID is 32 letters and numbers. Copy it again from Cloudflare.")
    if not m:
        try:
            own = [x["id"] for x in cf("", {"account": "", "token": t}).get("result") or []]
        except ValueError:
            own = []
        if len(own) != 1:
            raise ValueError("This key does not say which account it belongs to. Paste the Account ID too. It is on the same Cloudflare page.")
    k = {"account": m[0] if m else own[0], "token": t}
    cf("/ai/models/search?per_page=1", k)
    _write(DATA / "keys.json", k)


def ai_photo(prompt, w, h):
    k = keys()
    if not k:
        raise ValueError("Connect the free Cloudflare AI first")
    prompt = txt(prompt, 600).rstrip(". ") + ". Realistic photograph, natural light, sharp detail. No people, no text, no logo."
    edge = "postify" + uuid.uuid4().hex
    form = "".join(f'--{edge}\r\nContent-Disposition: form-data; name="{n}"\r\n\r\n{v}\r\n' for n, v in (("prompt", prompt), ("width", w), ("height", h))) + f"--{edge}--\r\n"
    tries = (("flux-2-klein-4b", form.encode(), "multipart/form-data; boundary=" + edge), ("flux-1-schnell", json.dumps({"prompt": prompt, "steps": 6}).encode(), "application/json"))
    first = None
    for model, body, ctype in tries:        # the second model steps in when the first one has a problem
        try:
            r = cf("/ai/run/@cf/black-forest-labs/" + model, k, body, ctype)
            raw = r if isinstance(r, bytes) else base64.b64decode(((r.get("result") or {}).get("image") or "").split(",")[-1])
            open_image(raw)
            return raw
        except ValueError as e:
            first = first or e
            if "did not accept" in str(e) or "used up" in str(e) or "reached" in str(e):
                break
    raise first


def set_photo(i, n, head, f):
    """Put photo f on slide n of draft i, if that slide is still the one it was made for."""
    with LOCK:
        d = draft(i)
        s = d["slides"][n] if n < len(d["slides"]) else None
        if not s or s["head"] != head or s["layout"] == "end":
            return False
        s["photo"] = f
        d["rev"] += 1
        d["error"] = ""
        if d["status"] in ("ready", "scheduled"):
            d["status"] = "draft"
        save(d)
        clear_files(i)
        return True


def photos_for(i, items):
    d, done = draft(i), 0
    for x in items:
        BUSY[i] = {"what": "photo", "p": done / len(items)}
        s = d["slides"][x["i"]]
        size = (896, 1600) if d["format"] == "reel" else (1280, 848) if s["layout"] == "point" else (1024, 1280)
        b = add_photo(d["brand"], ai_photo(x["prompt"], *size), s["head"].replace("*", ""), True)
        set_photo(i, x["i"], s["head"], b["photos"][-1]["f"])
        done += 1


# ---------------------------------------------------------------- making the files
def clear_files(i):
    shutil.rmtree(out_dir(i), ignore_errors=True)


def find_browser():
    env = [os.environ.get(k, "") for k in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA")]
    for r in ("Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe", "BraveSoftware/Brave-Browser/Application/brave.exe"):
        for e in env:
            if e and (Path(e) / r).exists():
                return str(Path(e) / r)
    raise ValueError("Chrome, Edge or Brave is needed to make the pictures.")


def make(i, base):
    d = draft(i)
    node, ff = shutil.which("node"), shutil.which("ffmpeg")
    if not node:
        raise ValueError("Node.js is not installed on this PC, so the files cannot be made.")
    if d["format"] == "reel" and not ff:
        raise ValueError("ffmpeg is not installed on this PC, so the Reel cannot be made.")
    clear_files(i)
    out = out_dir(i)
    out.mkdir(parents=True)
    job = {"base": base, "id": i, "out": str(out), "ffmpeg": ff or "", "chrome": find_browser(), "music": "" if d["music"] == "none" else str(A.BASE / "studio" / "music" / (d["music"] + ".m4a"))}
    low = {"creationflags": A.NOWIN.get("creationflags", 0) | 0x00004000} if os.name == "nt" else {}      # a little below normal, so the PC stays smooth
    p = subprocess.Popen([node, str(A.BASE / "studio" / "render.mjs"), json.dumps(job)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace", **low)
    timer, err = threading.Timer(600, p.kill), ""
    timer.start()
    try:
        for line in p.stdout:
            if line.startswith("P "):
                BUSY[i] = {"what": "making", "p": float(line[2:])}
            elif line.strip():
                err = line.removeprefix("E ").strip()
        code = p.wait()
    finally:
        timer.cancel()
    files = [f.name for f in out.iterdir()]
    if code or not any(f.startswith("01.") for f in files):
        clear_files(i)
        raise ValueError(err[:240] or "The files could not be made. Try again.")


def to_queue(d):
    """The approved post becomes a normal post folder, exactly like one made in New post."""
    ap, when = d["approve"], datetime.fromisoformat(d["approve"]["when"])
    if when < A.now_local() + timedelta(minutes=1):
        raise ValueError("That time passed while the files were being made. Pick a new time and approve again.")
    if not brand(d["brand"])["connected"]:
        raise ValueError("This brand is not the one connected to this Postify.")
    q, name = A.BUCKETS["queue"], f"{when:%Y-%m-%d_%H%M}_{A.slug(d['topic'])}"
    with A.QLOCK:
        if (q / name).exists():
            raise ValueError("A post with the same time and topic is already scheduled")
        st = q / ("_uploading_" + name)
        shutil.rmtree(st, ignore_errors=True)
        shutil.copytree(out_dir(d["id"]), st)
        (st / "caption.txt").write_text(d["caption"], encoding="utf-8")
        (st / "hashtags.txt").write_text(d["hashtags"], encoding="utf-8")
        A.write_meta(st, {"platforms": ap["platforms"], "draft": d["id"]})
        st.rename(q / name)
    A.log_event("post", f"Approved in Create and scheduled: {name}", "ok")
    A.schedule_push()


def worker():
    while True:
        kind, arg, extra = JOBS.get()
        ids = arg if kind == "write" else [arg]
        try:
            if kind == "plan":
                plan(arg, extra)
                NOTES.pop(arg, None)
            elif kind == "write":
                ids = [i for i in ids if (DATA / "drafts" / f"{i}.json").exists()]
                if ids:
                    for i in ids:
                        BUSY[i] = {"what": "writing", "p": 0}
                    write(ids, extra)
            elif kind == "photo":
                if (DATA / "drafts" / f"{arg}.json").exists():
                    photos_for(arg, extra)
                    with LOCK:
                        d = draft(arg)
                        d.update(status="draft", error="")
                        save(d)
            elif (DATA / "drafts" / f"{arg}.json").exists():
                make(arg, extra)
                with LOCK:
                    d = draft(arg)
                    if d.get("approve"):
                        to_queue(d)
                        d["status"] = "scheduled"
                        d["when"] = d.pop("approve")["when"]
                    else:
                        d["status"] = "ready"
                    d["error"] = ""
                    save(d)
        except Exception as e:
            msg = str(e) if isinstance(e, ValueError) else f"Something went wrong: {e}"
            if kind == "plan":
                NOTES[arg] = msg
            for i in ids if kind != "plan" else []:
                try:
                    with LOCK:
                        d = draft(i)
                        d.pop("approve", None)
                        made = any(out_dir(i).glob("01.*"))
                        d.update(status="ready" if made else "draft" if d["slides"] else "idea", error=msg)
                        save(d)
                except Exception:
                    pass
        finally:
            for i in ids if kind != "plan" else ["plan:" + arg]:
                BUSY.pop(i, None)


# ---------------------------------------------------------------- web
def where():
    """draft id -> where its post is now (it can be moved, edited or deleted in Schedule)"""
    out = {}
    for bucket, p in A.BUCKETS.items():
        for f in p.iterdir():
            i = A.read_meta(f).get("draft") if f.is_dir() and not f.name.startswith("_") else None
            if i:
                out[i] = {"bucket": bucket, "name": f.name}
    return out


def state():
    pos, ds = where(), drafts()
    for d in ds:
        if d["status"] == "scheduled":
            at = pos.get(d["id"])
            d["at"] = at
            d["status"] = {"queue": "scheduled", "posted": "posted", "failed": "failed"}[at["bucket"]] if at else "ready" if any(out_dir(d["id"]).glob("01.*")) else "draft"
            if at and re.match(r"\d{4}-\d\d-\d\d_\d{4}", at["name"]):
                d["when"] = f"{at['name'][:10]}T{at['name'][11:13]}:{at['name'][13:15]}"
        d["files"] = sorted(f.name for f in out_dir(d["id"]).iterdir()) if d["status"] != "making" and out_dir(d["id"]).exists() else []
        d["p"] = BUSY.get(d["id"], {}).get("p", 0)
        d["what"] = BUSY.get(d["id"], {}).get("what", "")
    return {"brands": brands(), "drafts": ds, "planning": [k[5:] for k in BUSY if k.startswith("plan:")], "notes": NOTES, "icons": [i for i in ICONS], "claude": bool(shutil.which("claude")), "ai": bool(keys()), "wanted": WANTED.get("id")}


def from_helper(h):
    """The Postify Helper extension. Web pages cannot pretend to be an extension."""
    return (h.headers.get("Origin") or "").startswith("chrome-extension://") and urlparse("//" + (h.headers.get("Host") or "")).hostname in ("127.0.0.1", "localhost")


def local_only(h):
    """Only this dashboard's own page may use these addresses, not some other website open in the browser."""
    ok = lambda v: urlparse(v).hostname in ("127.0.0.1", "localhost", "::1")
    if not ok("//" + (h.headers.get("Host") or "")) or (h.headers.get("Origin") and not ok(h.headers["Origin"])) or h.headers.get("Sec-Fetch-Site") == "cross-site":
        raise ValueError("Not allowed from here")


def get(h, u, q):
    local_only(h)
    if u.path == "/api/studio/state":
        return h.send(200, state())
    if u.path == "/api/studio/payload":
        d = draft(q.get("id"))
        return h.send(200, {**{k: d[k] for k in ("format", "look", "slides")}, "brand": brand(d["brand"])})
    if u.path == "/studio/logo":
        return h.send(200, (bdir(q.get("brand")) / "logo.png").read_bytes(), "image/png")
    if u.path == "/studio/photo":
        if not FILE.fullmatch(q.get("f", "")):
            raise ValueError("bad name")
        return h.send(200, (bdir(q.get("brand")) / "photos" / q["f"]).read_bytes(), "image/jpeg")
    if u.path == "/studio/out":
        if not re.fullmatch(r"(\d\d|cover)\.(jpg|mp4)", q.get("f", "")):
            raise ValueError("bad name")
        return h.send(200, (out_dir(q.get("id")) / q["f"]).read_bytes(), "video/mp4" if q["f"].endswith("mp4") else "image/jpeg")
    m = re.fullmatch(r"/studio/((?:fonts/|music/)?[a-z0-9-]+(\.[a-z0-9]+))", u.path)
    if m and m[2] in STATIC and (A.BASE / "studio" / m[1]).exists():
        return h.send(200, (A.BASE / "studio" / m[1]).read_bytes(), STATIC[m[2]])
    return h.send(404, {"error": "not found"})


def start(ids, status):
    at = where()
    for i in ids:
        if i in at:
            raise ValueError("This post is already in your schedule, so it can no longer be changed here")
        with LOCK:
            d = draft(i)
            if d["status"] in ("writing", "making"):
                raise ValueError("This one is already being worked on")
            if status == "making" and not d["slides"]:
                raise ValueError("Write the post first")
            d.update(status=status, error="")
            save(d)


def post(h, u, q):
    act = u.path.removeprefix("/api/studio/")
    if act in ("ext_wanted", "ext_photo"):
        if not from_helper(h):
            raise ValueError("Not allowed from here")
        if not WANTED or time.time() - WANTED["t"] > 3600:
            if act == "ext_wanted":
                return h.send(200, {})
            raise ValueError("No slide is waiting for a picture. In Postify, open a post in Create and press ChatGPT or Gemini first.")
        if act == "ext_wanted":
            fill = not WANTED.get("typed")
            WANTED["typed"] = True
            return h.send(200, {"prompt": WANTED["prompt"] if fill else "", "t": WANTED["t"]})
    else:
        local_only(h)
    if act in ("logo", "photo", "ext_photo"):
        size = int(h.headers.get("Content-Length", 0))
        if not 0 < size <= 40_000_000:
            raise ValueError("Pictures can be up to 40 MB")
        raw = h.rfile.read(size)
        if act == "ext_photo":
            w = dict(WANTED)
            x = draft(w["id"])
            if x["status"] in ("writing", "making") or x["id"] in where():
                raise ValueError("That post is busy or already scheduled")
            b = add_photo(x["brand"], raw, w["head"].replace("*", ""), True)
            put = set_photo(w["id"], w["i"], w["head"], b["photos"][-1]["f"])
            WANTED.clear()
            return h.send(200, {"ok": True, "placed": put})
        return h.send(200, set_logo(q.get("brand"), raw) if act == "logo" else add_photo(q.get("brand"), raw, q.get("name", ""), q.get("ai") == "1"))
    d = h.json_in()
    if act == "brand":
        return h.send(200, save_brand(d))
    if act == "brand_delete":
        with LOCK:
            if any(x["status"] in ("writing", "making") for x in drafts() if x["brand"] == d.get("id")) or "plan:" + str(d.get("id")) in BUSY:
                raise ValueError("Wait until this brand's posts are finished")
            for x in drafts():
                if x["brand"] == d.get("id"):
                    clear_files(x["id"])
                    (DATA / "drafts" / (x["id"] + ".json")).unlink()
            shutil.rmtree(bdir(d.get("id")))
        return h.send(200, {"ok": True})
    if act == "photo_delete":
        with LOCK:
            b = brand(d.get("brand"))
            if not FILE.fullmatch(str(d.get("f"))):
                raise ValueError("bad name")
            b["photos"] = [p for p in b["photos"] if p["f"] != d["f"]]
            _write(bdir(b["id"]) / "brand.json", b)
            for x in drafts():
                if x["brand"] == b["id"] and any(s.get("photo") == d["f"] for s in x["slides"]):
                    for s in x["slides"]:
                        s["photo"] = "" if s.get("photo") == d["f"] else s.get("photo")
                    save(x)
            (bdir(b["id"]) / "photos" / d["f"]).unlink(missing_ok=True)
        return h.send(200, b)
    if act == "create":
        b, t, fm = brand(d.get("brand")), txt(d.get("topic"), 200), [f for f in FORMATS if f in (d.get("formats") or [])]
        if not t:
            raise ValueError("Type a topic first")
        if not fm:
            raise ValueError("Choose image, carousel or Reel")
        ids = [new_draft(b, f, t)["id"] for f in fm]
        start(ids, "writing")
        JOBS.put(("write", ids, ""))
        return h.send(200, {"ids": ids})
    if act == "plan":
        b = brand(d.get("brand"))
        datetime.fromisoformat(d["start"])
        if "plan:" + b["id"] in BUSY:
            raise ValueError("A plan is already being made")
        BUSY["plan:" + b["id"]] = {"what": "planning", "p": 0}
        JOBS.put(("plan", b["id"], d))
        return h.send(200, {"ok": True})
    if act == "write":
        ids = [_id(i) for i in d.get("ids", [])][:40]
        start(ids, "writing")
        for i in ids:
            JOBS.put(("write", [i], txt(d.get("ask"), 500)))
        return h.send(200, {"ok": True})
    if act == "save":
        with LOCK:
            x = draft(d.get("id"))
            if x["status"] in ("writing", "making"):
                raise ValueError("Wait until this post is finished")
            if x["id"] in where():
                raise ValueError("This post is already in your schedule. Edit its caption or time there.")
            if x["status"] == "scheduled":       # it was removed from the schedule
                x["status"] = "ready" if any(out_dir(x["id"]).glob("01.*")) else "draft"
            b, looks = brand(x["brand"]), json.dumps([x["slides"], x["look"], x["music"]])
            if "slides" in d:
                x["slides"] = clean_slides(d["slides"], b, x["format"]) or x["slides"]
            for k, ok in (("look", LOOKS), ("music", MUSIC)):
                if d.get(k) in ok:
                    x[k] = d[k]
            if "caption" in d:
                x["caption"] = str(d["caption"])[:2200]
            if "hashtags" in d:
                x["hashtags"] = clean_tags(d["hashtags"])
            if "topic" in d and txt(d["topic"], 200):
                x["topic"] = txt(d["topic"], 200)
            if d.get("when"):
                x["when"] = datetime.fromisoformat(d["when"]).isoformat(timespec="minutes")
            if json.dumps([x["slides"], x["look"], x["music"]]) != looks:       # the finished files no longer match
                clear_files(x["id"])
                if x["status"] == "ready":
                    x["status"] = "draft"
            x["rev"] += 1
            save(x)
        return h.send(200, x)
    if act in ("make", "approve"):
        base = "http://127.0.0.1:%d" % h.server.server_address[1]
        x = draft(d.get("id"))
        ap = None
        if act == "approve":
            if not brand(x["brand"])["connected"]:
                raise ValueError("This brand is not the one connected to this Postify, so it can only be downloaded.")
            if x["id"] in where():
                raise ValueError("This post is already in your schedule")
            when = datetime.fromisoformat(d["when"])
            if when < A.now_local() + timedelta(minutes=5):
                raise ValueError("Pick a time at least 5 minutes from now")
            plats = [p for p in d.get("platforms", []) if p in A.PLATFORMS and (p != "youtube" or x["format"] == "reel")]
            if not plats:
                raise ValueError("Choose at least one platform")
            ap = {"when": when.isoformat(timespec="minutes"), "platforms": plats}
        start([x["id"]], "making")
        with LOCK:
            x = draft(x["id"])
            x.pop("approve", None)
            if ap:
                x["approve"] = ap
            save(x)
        JOBS.put(("make", x["id"], base))
        return h.send(200, {"ok": True})
    if act == "ai_keys":
        if d.get("remove"):
            (DATA / "keys.json").unlink(missing_ok=True)
        else:
            save_keys(d)
        return h.send(200, {"ok": True})
    if act == "wanted":
        WANTED.clear()
        if d.get("id"):
            x = draft(d["id"])
            n = int(d["i"])
            WANTED.update(id=x["id"], i=n, head=x["slides"][n]["head"], prompt=txt(d.get("prompt"), 700), t=time.time())
        return h.send(200, {"ok": True})
    if act == "ai_photo":
        x = draft(d.get("id"))
        items = [{"i": int(y["i"]), "prompt": txt(y.get("prompt"), 600)} for y in d.get("items", [])[:10]]
        if not keys():
            raise ValueError("Connect the free Cloudflare AI first")
        if not items or any(not y["prompt"] or not 0 <= y["i"] < len(x["slides"]) for y in items):
            raise ValueError("Describe the photo first")
        start([x["id"]], "writing")
        JOBS.put(("photo", x["id"], items))
        return h.send(200, {"ok": True})
    if act == "delete":
        with LOCK:
            x = draft(d.get("id"))
            if x["status"] == "making":
                raise ValueError("Wait until this post is finished")
            clear_files(x["id"])
            (DATA / "drafts" / (x["id"] + ".json")).unlink()
        return h.send(200, {"ok": True})
    return h.send(404, {"error": "not found"})
