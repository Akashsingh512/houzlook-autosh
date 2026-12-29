"""
Dashboard for the auto-poster.   Run:  python app.py   (opens http://127.0.0.1:8765)
Creates/edits/deletes folders in ./queue, shows posted/failed, pushes to GitHub.
"""
from collections import deque
import base64, io, json, os, re, shutil, subprocess, sys, threading, time, uuid, webbrowser, urllib.request, urllib.parse, urllib.error
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from zoneinfo import ZoneInfo

import studio

# background commands (git, gh, ffmpeg...) must not open a black window when the dashboard runs hidden
NOWIN = {"creationflags": 0x08000000} if os.name == "nt" else {}

ThreadingHTTPServer.request_queue_size = 64   # Create opens several pages at once; the default of 5 turns some away
BASE = Path(__file__).resolve().parent
BUCKETS = {"queue": BASE / "queue", "posted": BASE / "posted", "failed": BASE / "failed"}
CFG = BASE / "config.json"
IMG = {".jpg", ".jpeg", ".png"}
VID = {".mp4", ".mov"}
NAME_RE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})_?(.*)$")
DEFAULTS = {"timezone": "Asia/Kolkata", "default_hashtags": "", "late_grace_minutes": 120,
            "post_to_instagram": True, "post_to_facebook": True, "repo": "", "caption_emojis": False,
            "auto_send": True, "auto_trigger": True, "inbox_paths": [], "inbox_enabled": True, "default_platforms": ["instagram", "facebook"], "auto_slots": ["09:00", "13:00", "18:00"],
            "website_url": "https://www.houzlook.com",
            "brand_note": "Houzlook is an interior design brand. Tone: warm, premium, helpful. Language: English."}


def settings():
    s = dict(DEFAULTS)
    if CFG.exists():
        s.update(json.loads(CFG.read_text(encoding="utf-8")))
    return s


def save_settings(new):
    s = settings()
    for k in DEFAULTS:
        if k in new:
            s[k] = new[k]
    CFG.write_text(json.dumps(s, indent=2), encoding="utf-8")


def now_local():
    return datetime.now(ZoneInfo(settings()["timezone"])).replace(tzinfo=None)


def slug(t):
    return re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-")[:40] or "post"


def safe_name(n):
    if not re.fullmatch(r"[A-Za-z0-9._-]+", n or "") or n.startswith("."):
        raise ValueError("bad name")
    return n


def read_meta(folder: Path):
    f = folder / "post.json"
    try:
        return json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    except Exception:
        return {}


def write_meta(folder: Path, meta):
    (folder / "post.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")


PLATFORMS = ("instagram", "facebook", "threads", "linkedin", "youtube", "pinterest", "tumblr", "bluesky", "flickr", "reddit")


def clean_platforms(v):
    v = [x for x in (v or []) if x in PLATFORMS]
    return v or settings().get("default_platforms", ["instagram", "facebook"])


def describe(bucket, folder: Path):
    m = NAME_RE.match(folder.name)
    when = datetime(*map(int, m.groups()[:5])) if m else None
    files = sorted(p for p in folder.iterdir() if p.is_file())
    imgs = [p.name for p in files if p.suffix.lower() in IMG]
    vids = [p.name for p in files if p.suffix.lower() in VID]
    kind = "reel" if vids else "carousel" if len(imgs) > 1 else "image" if imgs else "empty"
    rd = lambda n: (folder / n).read_text(encoding="utf-8").strip() if (folder / n).exists() else ""
    d = {"bucket": bucket, "name": folder.name, "when": when.isoformat(timespec="minutes") if when else None,
         "title": m.group(6) if m else folder.name, "kind": kind, "images": imgs, "videos": vids,
         "caption": rd("caption.txt"), "hashtags": rd("hashtags.txt"), "error": rd("error.txt")}
    meta = read_meta(folder)
    d["platforms"] = meta.get("platforms") or settings().get("default_platforms", ["instagram", "facebook"])
    d["done"] = meta.get("done", {})
    d["kit"] = meta.get("kit", {})   # sites without an API, ticked by hand or by the Postify Helper extension
    if bucket == "queue" and when:
        late = (now_local() - when).total_seconds() / 60
        g = settings()["late_grace_minutes"]
        d["status"] = "scheduled" if late < 0 else "due" if late <= g else "overdue"
    return d


def state():
    out = {}
    for b, p in BUCKETS.items():
        p.mkdir(exist_ok=True)
        items = [describe(b, f) for f in p.iterdir() if f.is_dir() and NAME_RE.match(f.name)]
        out[b] = sorted(items, key=lambda x: x["when"] or "", reverse=(b != "queue"))
    out["now"] = now_local().isoformat(timespec="minutes")
    out["settings"] = settings()
    out["git"] = (BASE / ".git").exists()
    out["dirty"] = False
    if out["git"]:
        c, o = git("status", "--porcelain")
        out["dirty"] = any(re.match(r"^[ MADRCU?]{2} ", l) for l in o.splitlines())
    out["sync"] = dict(SYNC)
    out["inbox"] = {"path": str(INBOX), "paths": [str(r) for r in inbox_roots()], "enabled": settings().get("inbox_enabled", True),
                    "items": INBOX_STATUS["items"], "recent": INBOX_STATUS["recent"]}
    out["autostart"] = autostart_get()
    return out


def git(*args):
    r = subprocess.run(["git", *args], cwd=BASE, capture_output=True, text=True, **NOWIN)
    return r.returncode, (r.stdout + r.stderr).strip()


def push():
    if not (BASE / ".git").exists():
        return False, "This folder is not connected to GitHub yet. Ask Claude to create the repo."
    log = []
    for a in (["pull", "--rebase", "--autostash", "origin", "main"], ["add", "-A"], ["commit", "-m", "add posts"], ["push"]):
        c, o = git(*a)
        log.append(f"$ git {' '.join(a)}\n{o}")
        if c and a[0] != "commit":
            return False, "\n".join(log)
    return True, "\n".join(log)


# ---------------------------------------------------------------- activity log
EVENTS = deque(maxlen=300)
EVFILE = BASE / ".activity.jsonl"


def log_event(kind, msg, level="info"):
    e = {"t": now_local().isoformat(timespec="seconds"), "kind": kind, "msg": str(msg)[:300], "level": level}
    EVENTS.appendleft(e)
    try:
        with EVFILE.open("a", encoding="utf-8") as f:
            f.write(json.dumps(e) + "\n")
    except OSError:
        pass


def load_events():
    try:
        for line in EVFILE.read_text(encoding="utf-8").splitlines()[-150:]:
            EVENTS.appendleft(json.loads(line))
    except Exception:
        pass


# ---------------------------------------------------------------- auto send to GitHub
PLOCK = threading.Lock()      # guards the debounce timer
PUSHLOCK = threading.Lock()   # one git operation at a time
QLOCK = threading.RLock()     # one queue change at a time
SYNC = {"state": "idle", "msg": "", "last": None, "pulled": None}   # idle | pending | syncing | error
_attempt = [0.0]
_last_pull = [0.0]
_timer = None


def run_push():
    with PUSHLOCK:
        _attempt[0] = time.time()
        SYNC.update(state="syncing", msg="")
        log_event("sync", "Sending changes to GitHub")
        try:
            ok, out = push()
        except Exception as e:
            ok, out = False, str(e)
        SYNC.update(state="idle" if ok else "error", msg="" if ok else out[-600:],
                    last=datetime.now().isoformat(timespec="seconds"))
        if ok:
            SYNC["pulled"] = datetime.now().isoformat(timespec="seconds")
        log_event("sync", "Sent to GitHub" if ok else "Could not send to GitHub: " + out.strip().splitlines()[-1][:160],
                  "ok" if ok else "error")
        return ok, out


def schedule_push(delay=3):
    """After any change, send to GitHub automatically a few seconds later (changes are batched)."""
    global _timer
    if not settings().get("auto_send", True) or not (BASE / ".git").exists():
        return
    with PLOCK:
        if _timer:
            _timer.cancel()
        SYNC.update(state="pending", msg="")
        _timer = threading.Timer(delay, run_push)
        _timer.daemon = True
        _timer.start()


# ---------------------------------------------------------------- Inbox folder watcher
INBOX = BASE / "Inbox"
PROCESSED = INBOX / "Processed"
MEDIA = IMG | VID
INBOX_STATUS = {"items": [], "recent": []}
_seen, _errs = {}, {}


def _sig(p: Path):
    if p.is_file():
        s = p.stat()
        return (s.st_size, int(s.st_mtime))
    out = []
    for f in sorted(p.rglob("*")):
        if f.is_file():
            s = f.stat()
            out.append((f.name, s.st_size, int(s.st_mtime)))
    return tuple(out)


def inbox_roots():
    """The built-in Inbox plus any extra folders from Settings (for example a Google Drive folder synced to this PC)."""
    roots = [INBOX]
    for p in settings().get("inbox_paths") or []:
        try:
            pp = Path(str(p).strip().strip('"'))
            if not pp.is_dir() and len(pp.drive) == 2:  # Google Drive can switch drive letter (E:, G:, ...): try the others
                rest = str(pp)[2:]
                for L in "GEHFIJKLMNOPQRSTUVWXYZ":
                    alt = Path(f"{L}:{rest}")
                    if alt.is_dir():
                        pp = alt
                        break
            if str(pp) and pp.is_dir() and pp.resolve() != INBOX.resolve() and pp not in roots:
                roots.append(pp)
        except Exception:
            pass
    return roots


def root_of(p: Path):
    for r in inbox_roots():
        try:
            p.resolve().relative_to(r.resolve())
            return r
        except ValueError:
            continue
    return INBOX


SINGLE_DIR = "1 - Single posts"
CAROUSEL_DIR = "2 - Carousels"
STRUCT = {SINGLE_DIR.lower(), CAROUSEL_DIR.lower()}
HOWTO = """HOW TO USE THIS FOLDER
======================

Drop your photos and videos into one of the folders below.
Keep the Postify dashboard open: it writes the caption and hashtags
and schedules everything by itself.


1 - Single posts
    Drop photos or videos here. EVERY FILE BECOMES ITS OWN POST.
    Dropped 10 photos? You get 10 posts, one after another.

2 - Carousels
    Make a NEW FOLDER for each carousel and put 2 to 10 photos in it.
    Each folder becomes ONE swipeable post.
    Photos appear in file-name order (1.jpg, 2.jpg, 3.jpg ...).


WANT YOUR OWN CAPTION OR TIME? (optional)
    Single post:  put a text file with the same name next to the file
                  (photo.jpg and photo.txt).
    Carousel:     put caption.txt inside the carousel's folder.
    Also optional inside a carousel folder:
                  hashtags.txt
                  time.txt   (write a date and time like  2026-12-10 18:30 )
    Without these, the AI writes the caption and the next free time
    slot is used.
    If you give only a caption, the AI still adds the hashtags.
    Your own hashtags.txt (carousel folders) replaces the AI hashtags.

GOOD TO KNOW
    * Videos: up to 95 MB. Vertical (9:16) works best for Reels.
    * Photos: JPG works best.
    * Finished files move to the "Processed" folder, so nothing is
      scheduled twice.
    * If something needs attention, the Schedule page of the dashboard
      tells you why.
"""


def ensure_structure(root: Path):
    try:
        for n in (SINGLE_DIR, CAROUSEL_DIR):
            (root / n).mkdir(exist_ok=True)
        f = root / "READ ME - How this folder works.txt"
        if not f.exists() or f.read_text(encoding="utf-8", errors="ignore") != HOWTO:
            f.write_text(HOWTO, encoding="utf-8")
    except OSError:
        pass


def _skip(p: Path):
    n = p.name.lower()
    return n.startswith((".", "_", "~$")) or n == "processed" or n.endswith((".tmp", ".crdownload", ".part"))


def _media_under(d: Path):
    out = []
    for f in d.rglob("*"):
        if f.is_file() and f.suffix.lower() in MEDIA and not any(_skip(x) for x in f.relative_to(d).parents if x.name) and not _skip(f):
            out.append(f)
    return sorted(out)


def _is_batch(d: Path):
    return d.name.lower().startswith("batch") or (d / "batch.txt").exists()


def inbox_candidates():
    out = []
    for root in inbox_roots():
        if not root.exists():
            continue
        ensure_structure(root)
        for p in sorted(root.iterdir(), key=lambda x: x.stat().st_mtime):
            if _skip(p):
                continue
            n = p.name.lower()
            if p.is_dir() and n == SINGLE_DIR.lower():          # every file inside is its own post
                out.extend(_media_under(p))
            elif p.is_dir() and n == CAROUSEL_DIR.lower():       # every folder inside is one carousel
                for c in sorted(p.iterdir(), key=lambda x: x.stat().st_mtime):
                    if _skip(c):
                        continue
                    if c.is_file() and c.suffix.lower() in MEDIA:
                        out.append(c)
                    elif c.is_dir() and any(f.is_file() and f.suffix.lower() in MEDIA for f in c.iterdir()):
                        out.append(c)
            elif p.is_file() and p.suffix.lower() in MEDIA:      # older layout: loose file in the root
                out.append(p)
            elif p.is_dir():
                media = sorted(f for f in p.iterdir() if f.is_file() and f.suffix.lower() in MEDIA)
                if media:
                    out.extend(media) if _is_batch(p) else out.append(p)
    return out


def parse_when(txt):
    t = txt.strip().replace("T", " ")
    for fmt in ("%Y-%m-%d %H:%M", "%Y-%m-%d %H%M"):
        try:
            return datetime.strptime(t, fmt)
        except ValueError:
            pass
    return None


def next_slot(taken):
    slots = sorted({s for s in (settings().get("auto_slots") or []) if re.fullmatch(r"\d{1,2}:\d{2}", str(s))}) \
        or ["09:00", "13:00", "18:00"]
    earliest = now_local() + timedelta(minutes=10)
    day = earliest.date()
    for _ in range(400):
        for s in slots:
            h, m = map(int, s.split(":"))
            dt = datetime(day.year, day.month, day.day, h, m)
            if dt > earliest and dt.isoformat(timespec="minutes") not in taken:
                return dt
        day += timedelta(days=1)
    raise ValueError("No free time slot found in the next 400 days")


def _img_b64(path: Path, maxpx=1024):
    try:
        from PIL import Image
        im = Image.open(path).convert("RGB")
        im.thumbnail((maxpx, maxpx))
        b = io.BytesIO()
        im.save(b, "JPEG", quality=82)
        data = b.getvalue()
    except Exception:
        if path.stat().st_size > 3 * 1048576:
            return None
        data = path.read_bytes()
    return "data:image/jpeg;base64," + base64.b64encode(data).decode()


def _video_frame_b64(path: Path):
    ff = shutil.which("ffmpeg")
    if not ff:
        return None
    (BASE / ".tmp").mkdir(exist_ok=True)
    out = BASE / ".tmp" / f"f_{uuid.uuid4().hex[:8]}.jpg"
    try:
        subprocess.run([ff, "-y", "-ss", "1", "-i", str(path), "-frames:v", "1", "-vf", "scale=1024:-1", str(out)],
                       capture_output=True, timeout=60, **NOWIN)
        return "data:image/jpeg;base64," + base64.b64encode(out.read_bytes()).decode() if out.exists() else None
    except Exception:
        return None
    finally:
        out.unlink(missing_ok=True)


def process_item(p: Path):
    """Turn one Inbox item (a file, or a folder) into a scheduled post."""
    isdir = p.is_dir()
    files = sorted(f for f in (p.iterdir() if isdir else [p]) if f.is_file() and f.suffix.lower() in MEDIA)
    title = p.name if isdir else p.stem
    vids = [f for f in files if f.suffix.lower() in VID]
    imgs = [f for f in files if f.suffix.lower() in IMG]
    if vids and imgs:
        raise ValueError("A folder can hold images or one video, not both.")
    if len(vids) > 1:
        raise ValueError("Only one video per post. Put each video in its own folder, or drop it by itself.")
    if len(imgs) > 10:
        raise ValueError("A carousel can have at most 10 images.")
    for v in vids:
        if v.stat().st_size > 95 * 1048576:
            raise ValueError("The video is over 95 MB. GitHub rejects files over 100 MB, so compress it first.")
    rd = lambda f: f.read_text(encoding="utf-8-sig").strip() if f.exists() else ""
    side = p.with_suffix(".txt")
    cap, tags, tfile = (rd(p / "caption.txt"), rd(p / "hashtags.txt"), rd(p / "time.txt")) if isdir \
        else (rd(side), "", "")
    if not cap or not tags:  # let the AI write whatever is missing (caption and/or hashtags)
        frames = []
        for f in (imgs or vids)[:3]:
            b = _img_b64(f) if f.suffix.lower() in IMG else _video_frame_b64(f)
            if b:
                frames.append(b)
        g = generate_caption(frames, re.sub(r"[_-]+", " ", title))
        cap = cap or g["caption"]
        tags = tags or g["hashtags"]
    with QLOCK:
        q = BUCKETS["queue"]
        taken = set()
        for f in q.iterdir():
            m = NAME_RE.match(f.name)
            if m and f.is_dir():
                taken.add(datetime(*map(int, m.groups()[:5])).isoformat(timespec="minutes"))
        when = parse_when(tfile) if tfile else None
        when = when or next_slot(taken)
        base_name = f"{when:%Y-%m-%d_%H%M}_{slug(title)}"
        name, n = base_name, 2
        while (q / name).exists() or (q / ("_uploading_" + name)).exists():
            name, n = f"{base_name}-{n}", n + 1
        stage = q / ("_uploading_" + name)
        stage.mkdir(parents=True)
        try:
            for i, f in enumerate(files, 1):
                ext = f.suffix.lower()
                dest = stage / f"{i:02d}{ext}"
                if ext == ".png":
                    try:
                        from PIL import Image
                        dest = stage / f"{i:02d}.jpg"
                        Image.open(f).convert("RGB").save(dest, "JPEG", quality=92)
                        continue
                    except Exception:
                        dest = stage / f"{i:02d}.png"
                shutil.copy2(f, dest)
            (stage / "caption.txt").write_text(cap, encoding="utf-8")
            write_meta(stage, {"platforms": clean_platforms(None)})
            if tags:
                (stage / "hashtags.txt").write_text(tags, encoding="utf-8")
            stage.rename(q / name)
        except Exception:
            shutil.rmtree(stage, ignore_errors=True)
            raise
    day = root_of(p) / "Processed" / f"{now_local():%Y-%m-%d}"
    day.mkdir(parents=True, exist_ok=True)
    for src in [p] + ([side] if (not isdir and side.exists()) else []):
        tgt = day / src.name
        if tgt.exists():
            tgt = day / f"{src.stem}_{int(time.time())}{src.suffix}"
        shutil.move(str(src), str(tgt))
    schedule_push()
    return name, when


def inbox_tick():
    INBOX.mkdir(exist_ok=True)
    now, items, live, ready = time.time(), [], set(), None
    for p in inbox_candidates():
        key = str(p)
        live.add(key)
        sg = _sig(p)
        new_item = key not in _seen
        if new_item or _seen[key][0] != sg:
            _seen[key] = (sg, now)
        files = [f for f in (p.iterdir() if p.is_dir() else [p]) if f.is_file() and f.suffix.lower() in MEDIA]
        info = "video" if any(f.suffix.lower() in VID for f in files) else \
            (f"{len(files)} images (carousel)" if len(files) > 1 else "1 image")
        label = p.name if (p.parent in inbox_roots() or p.parent.name.lower() in STRUCT) else f"{p.parent.name}/{p.name}"
        e = {"name": label, "info": info, "status": "waiting", "msg": "Waiting for the copy to finish"}
        if new_item:
            log_event("inbox", f"Found {label} ({info})")
        if now - _seen[key][1] >= 4:
            err = _errs.get(key)
            if err and now < err[1]:
                e.update(status="error", msg=err[0])
            else:
                e.update(status="ready", msg="")
                ready = ready or (p, e)
        items.append(e)
    for k in list(_seen):
        if k not in live:
            _seen.pop(k, None)
            _errs.pop(k, None)
    INBOX_STATUS["items"] = items
    INBOX_STATUS["last_scan"] = time.time()
    if ready:
        p, e = ready
        e.update(status="processing", msg="Writing the caption and finding a time slot")
        log_event("inbox", f"Writing the caption and scheduling {e['name']}")
        try:
            name, when = process_item(p)
            items.remove(e)
            log_event("inbox", f"Scheduled {e['name']} for {when:%d %b, %H:%M}", "ok")
            par = p.parent      # a batch folder that has been fully processed is removed
            if par not in inbox_roots() and par.name.lower() not in STRUCT and par.exists() and not any(f.suffix.lower() in MEDIA for f in par.rglob("*") if f.is_file()):
                shutil.rmtree(par, ignore_errors=True)
            INBOX_STATUS["recent"] = ([{"name": name, "when": when.isoformat(timespec="minutes"),
                                        "at": now_local().isoformat(timespec="minutes")}] + INBOX_STATUS["recent"])[:5]
        except Exception as ex:
            _errs[str(p)] = (str(ex), now + 300)
            log_event("inbox", f"Could not schedule {e['name']}: {ex}", "error")
            e.update(status="error", msg=str(ex))


def inbox_loop():
    while True:
        try:
            if settings().get("inbox_enabled", True):
                inbox_tick()
            else:
                INBOX_STATUS["items"] = []
                INBOX_STATUS["last_scan"] = time.time()
        except Exception:
            pass
        time.sleep(5)


# ---------------------------------------------------------------- start the cloud publisher on time
_trig = {}   # post folder name -> (times started, last start)


def is_dirty():
    if not (BASE / ".git").exists():
        return False
    c, o = git("status", "--porcelain")
    return any(re.match(r"^[ MADRCU?]{2} ", l) for l in o.splitlines())


def trigger_tick():
    """GitHub's own timer is slow. While this dashboard runs, start the cloud publisher the moment a post is due."""
    repo = settings().get("repo", "")
    if not settings().get("auto_trigger", True) or not repo or SYNC["state"] in ("pending", "syncing"):
        return
    now, grace = now_local(), settings().get("late_grace_minutes", 120)
    for f in BUCKETS["queue"].iterdir():
        m = NAME_RE.match(f.name)
        if not (m and f.is_dir()):
            continue
        late = (now - datetime(*map(int, m.groups()[:5]))).total_seconds() / 60
        n, last = _trig.get(f.name, (0, 0))
        if late < 0 or late > grace or n >= 3 or time.time() - last < 240:
            continue
        if is_dirty():          # the post must already be on GitHub
            return
        c, _ = gh("workflow", "run", "post.yml", "-R", repo)
        _trig[f.name] = (n + 1, time.time())
        log_event("cloud", f"Started the cloud publisher for {f.name}" if c == 0 else f"Could not start the cloud publisher: {_[:120]}",
                  "info" if c == 0 else "error")
        if c == 0:              # then pull the result so the dashboard shows it
            t = threading.Timer(100, lambda: connection(True))
            t.daemon = True
            t.start()
        return


_known = {"posted": None, "failed": None}


def track_outcomes():
    """Log a line when a post newly appears as published or failed (after the dashboard pulls the cloud's result)."""
    for b in ("posted", "failed"):
        p = BUCKETS[b]
        if not p.exists():
            continue
        cur = {f.name for f in p.iterdir() if f.is_dir() and NAME_RE.match(f.name)}
        if _known[b] is not None:
            for n in sorted(cur - _known[b]):
                if b == "posted":
                    log_event("cloud", f"Published {n}", "ok")
                else:
                    err = (p / n / "error.txt")
                    log_event("cloud", f"Failed {n}: " + (err.read_text(encoding="utf-8")[:140] if err.exists() else ""), "error")
        _known[b] = cur


_RUNS = {"t": 0, "v": None}


def cloud_runs():
    if time.time() - _RUNS["t"] < 30 and _RUNS["v"] is not None:
        return _RUNS["v"]
    v = {"last_age_min": None, "conclusion": None, "hour": None, "ok": None}
    repo = settings().get("repo", "")
    if repo:
        c, o = gh("run", "list", "-R", repo, "--limit", "20", "--json", "createdAt,conclusion,status")
        if c == 0:
            try:
                rs = json.loads(o)
                utc = datetime.now(timezone.utc).replace(tzinfo=None)
                ts = [datetime.strptime(r["createdAt"], "%Y-%m-%dT%H:%M:%SZ") for r in rs]
                if rs:
                    v["last_age_min"] = round((utc - ts[0]).total_seconds() / 60, 1)
                    v["conclusion"] = rs[0]["conclusion"] or rs[0]["status"]
                v["hour"] = sum(1 for t in ts if (utc - t).total_seconds() <= 3600)
                v["ok"] = all((r["conclusion"] in ("success", None)) for r in rs[:3])
            except Exception:
                pass
    _RUNS.update(t=time.time(), v=v)
    return v


def activity():
    track_outcomes()
    unsynced = set()
    if (BASE / ".git").exists():
        c, o = git("status", "--porcelain")
        for l in o.splitlines():
            m = re.match(r'^..\s+"?queue/([^/"]+)', l)
            if m:
                unsynced.add(m.group(1))
    slim = lambda it: {k: it.get(k) for k in ("name", "title", "when", "kind", "status", "platforms", "done", "error")}
    q = [dict(slim(describe("queue", f)), synced=f.name not in unsynced)
         for f in BUCKETS["queue"].iterdir() if f.is_dir() and NAME_RE.match(f.name)]
    posted = sorted((slim(describe("posted", f)) for f in BUCKETS["posted"].iterdir() if f.is_dir() and NAME_RE.match(f.name)),
                    key=lambda x: x["when"] or "", reverse=True)[:6]
    failed = [slim(describe("failed", f)) for f in BUCKETS["failed"].iterdir() if f.is_dir() and NAME_RE.match(f.name)]
    waiting = {}
    for p in inbox_candidates():
        waiting[str(root_of(p))] = waiting.get(str(root_of(p)), 0) + 1
    roots = [{"path": str(r), "exists": r.exists(), "waiting": waiting.get(str(r), 0), "primary": r == INBOX} for r in inbox_roots()]
    ls = INBOX_STATUS.get("last_scan")
    return {"now": now_local().isoformat(timespec="seconds"), "queue": sorted(q, key=lambda x: x["when"] or ""),
            "posted": posted, "failed": failed, "inbox": {"items": INBOX_STATUS["items"], "roots": roots,
            "enabled": settings().get("inbox_enabled", True), "scan_age": None if ls is None else round(time.time() - ls, 1)},
            "sync": dict(SYNC), "unsynced": len(unsynced), "dirty": is_dirty(), "runs": cloud_runs(),
            "auto_send": settings().get("auto_send", True), "events": list(EVENTS)[:80]}


def auto_pull():
    """Every minute, bring the cloud's results (published posts, status) down to this PC."""
    if not (BASE / ".git").exists() or SYNC["state"] in ("pending", "syncing") or time.time() - _last_pull[0] < 60:
        return
    _last_pull[0] = time.time()
    with PUSHLOCK:
        c, o = git("pull", "--rebase", "--autostash", "-q", "origin", "main")
        if c:
            git("rebase", "--abort")
            log_event("sync", "Could not get updates from GitHub: " + (o.strip().splitlines() or [""])[-1][:140], "error")
        else:
            SYNC["pulled"] = datetime.now().isoformat(timespec="seconds")


def auto_push_safety():
    """If something is still not on GitHub (a failed send, or a file added by hand), try again by itself."""
    if settings().get("auto_send", True) and SYNC["state"] in ("idle", "error") and time.time() - _attempt[0] > 90 and is_dirty():
        schedule_push(1)


def trigger_loop():
    while True:
        try:
            trigger_tick()
            auto_push_safety()
            auto_pull()
            track_outcomes()
        except Exception:
            pass
        time.sleep(20)


# ---------------------------------------------------------------- choose which folders to watch
def pick_folder():
    """Open the normal Windows folder picker on this PC and return the chosen path ('' if cancelled)."""
    ps = ("Add-Type -AssemblyName System.Windows.Forms; $o = New-Object System.Windows.Forms.Form; $o.TopMost = $true; "
          "$f = New-Object System.Windows.Forms.FolderBrowserDialog; $f.Description = 'Choose a folder for Postify to watch'; "
          "$f.ShowNewFolderButton = $true; if ($f.ShowDialog($o) -eq 'OK') { Write-Output $f.SelectedPath }")
    r = subprocess.run(["powershell", "-NoProfile", "-STA", "-Command", ps], capture_output=True, text=True, timeout=300, **NOWIN)
    return r.stdout.strip()


def _same(x, y):
    try:
        return Path(x).resolve() == Path(y).resolve()
    except OSError:
        return str(x).lower() == str(y).lower()


def watch_add(raw):
    text = str(raw).strip().strip('"').strip()
    if not text:
        raise ValueError("Type or choose a folder first.")
    p = Path(text)
    if not p.is_dir():
        raise ValueError("That folder does not exist. Check the path.")
    rp, rb = p.resolve(), BASE.resolve()
    if rp == Path(rp.anchor):
        raise ValueError("Choose a normal folder, not a whole drive.")
    if _same(rp, INBOX):
        raise ValueError("The built-in Inbox is already watched.")
    if rp == rb or rb in rp.parents or rp in rb.parents:
        raise ValueError("That folder is the project folder, or contains it. Choose a separate folder for your media.")
    cur = [x for x in (settings().get("inbox_paths") or []) if str(x).strip()]
    if any(_same(x, rp) for x in cur):
        raise ValueError("That folder is already being watched.")
    cur.append(str(p))
    save_settings({"inbox_paths": cur})
    ensure_structure(p)
    log_event("folders", f"Now watching {p}", "ok")
    return str(p)


def watch_remove(raw):
    cur = [x for x in (settings().get("inbox_paths") or []) if str(x).strip()]
    new = [x for x in cur if not _same(x, raw)]
    if len(new) == len(cur):
        raise ValueError("That folder is not in the list.")
    save_settings({"inbox_paths": new})
    log_event("folders", f"Stopped watching {raw}")


# ---------------------------------------------------------------- start with Windows
STARTUP = Path(os.environ.get("APPDATA", "")) / "Microsoft/Windows/Start Menu/Programs/Startup/AutoPoster.bat"


def autostart_get():
    return STARTUP.exists()


def autostart_set(on):
    if on:
        pyw = Path(sys.executable).with_name("pythonw.exe")
        exe = pyw if pyw.exists() else Path(sys.executable)
        STARTUP.write_text(f'@echo off\r\ncd /d "{BASE}"\r\nstart "" /min "{exe}" "{BASE / "app.py"}" --background\r\n')
    else:
        STARTUP.unlink(missing_ok=True)


# ---------------------------------------------------------------- connection health (status.json from the cloud)
def read_status():
    f = BASE / "status.json"
    try:
        return json.loads(f.read_text(encoding="utf-8")) if f.exists() else None
    except Exception:
        return None


_GS = {"t": 0, "v": {}}


def guide_status():
    """Facts the setup guide uses to tick steps by itself (cached for 45 s)."""
    if time.time() - _GS["t"] < 45 and _GS["v"]:
        return _GS["v"]
    gs = github_status()
    v = {"git": bool(shutil.which("git")), "gh": bool(shutil.which("gh")), "gh_login": gs.get("login"), "runs_hour": None}
    repo = settings().get("repo", "")
    if repo and gs.get("login"):
        c, o = gh("run", "list", "-R", repo, "--limit", "20", "--json", "createdAt")
        if c == 0:
            try:
                cutoff = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(hours=1)
                v["runs_hour"] = sum(1 for r in json.loads(o)
                                     if datetime.strptime(r["createdAt"], "%Y-%m-%dT%H:%M:%SZ") >= cutoff)
            except Exception:
                pass
    _GS.update(t=time.time(), v=v)
    return v


def connection(refresh=False):
    if refresh and (BASE / ".git").exists():
        with PUSHLOCK:
            git("pull", "--rebase", "--autostash", "-q", "origin", "main")
    return {"status": read_status()}


def run_verify():
    repo = settings().get("repo", "")
    if not repo:
        return False, "Connect GitHub first."
    c, o = gh("workflow", "run", "post.yml", "-R", repo, "-f", "cmd=verify")
    return c == 0, o


def gh(*args, inp=None):
    try:
        r = subprocess.run(["gh", *args], cwd=BASE, capture_output=True, text=True, input=inp, **NOWIN)
        return r.returncode, (r.stdout + r.stderr).strip()
    except FileNotFoundError:
        return 127, "GitHub CLI (gh) is not installed"


SECRET_NAMES = ["META_ACCESS_TOKEN", "IG_USER_ID", "FB_PAGE_ID", "THREADS_ACCESS_TOKEN", "THREADS_USER_ID",
                "LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET", "LINKEDIN_ACCESS_TOKEN", "LINKEDIN_ORG_ID",
                "YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET", "YOUTUBE_REFRESH_TOKEN", "GH_ADMIN_TOKEN",
                "PINTEREST_APP_ID", "PINTEREST_APP_SECRET", "PINTEREST_REFRESH_TOKEN", "PINTEREST_BOARD_ID", "PINTEREST_ACCESS_TOKEN", "PINTEREST_ENV",
                "TUMBLR_CONSUMER_KEY", "TUMBLR_CONSUMER_SECRET", "TUMBLR_TOKEN", "TUMBLR_TOKEN_SECRET", "TUMBLR_BLOG",
                "BLUESKY_HANDLE", "BLUESKY_APP_PASSWORD", "FLICKR_KEY", "FLICKR_SECRET", "FLICKR_TOKEN", "FLICKR_TOKEN_SECRET",
                "REDDIT_CLIENT_ID", "REDDIT_CLIENT_SECRET", "REDDIT_USERNAME", "REDDIT_PASSWORD", "REDDIT_SUBREDDIT"]


def github_status():
    c, login = gh("api", "user", "-q", ".login")
    repo = settings().get("repo", "")
    out = {"login": login if c == 0 else None, "repo": repo, "connected": (BASE / ".git").exists() and bool(repo),
           "secrets": {n: False for n in SECRET_NAMES}}
    if c == 0 and repo and out["connected"]:
        c2, o = gh("secret", "list", "-R", repo)
        if c2 == 0:
            have = {ln.split()[0] for ln in o.splitlines() if ln.strip()}
            out["secrets"] = {n: n in have for n in SECRET_NAMES}
    return out


def connect_repo(repo):
    if not re.fullmatch(r"[A-Za-z0-9_.-]+(/[A-Za-z0-9_.-]+)?", repo or ""):
        return False, "Repo name can only have letters, numbers, - _ . (and one /)"
    log = []
    def run(*a):
        c, o = git(*a); log.append(f"$ git {' '.join(a)}\n{o}"); return c
    if not (BASE / ".git").exists():
        run("init", "-b", "main")
    (BASE / ".gitignore").write_text("log.txt\n__pycache__/\nmemory.md\n.tmp/\nInbox/\nqueue/_uploading_*/\n", encoding="utf-8")
    run("add", "-A"); run("commit", "-m", "initial")
    c, o = git("remote", "get-url", "origin")
    if c != 0:
        c, o = gh("repo", "create", repo, "--public", "--source", ".", "--remote", "origin", "--push")
        log.append(f"$ gh repo create {repo} --public\n{o}")
        if c:
            return False, "\n".join(log)
    else:
        run("push", "-u", "origin", "main")
    c, full = gh("repo", "view", "--json", "nameWithOwner", "-q", ".nameWithOwner")
    save_settings({"repo": full if c == 0 else repo})
    return True, "\n".join(log)


def graph_get(path, token, fields):
    url = f"https://graph.facebook.com/{settings().get('graph_version', 'v21.0')}/{path}?" + \
          urllib.parse.urlencode({"fields": fields, "access_token": token})
    try:
        return json.loads(urllib.request.urlopen(url, timeout=30).read())
    except urllib.error.HTTPError as e:
        err = json.loads(e.read()).get("error", {})
        raise ValueError(err.get("message", "Meta rejected the request"))


LOOKUP = {}   # page_id -> page token, kept in memory only, never sent to the browser


def meta_lookup(token, app_secret=""):
    token = token.strip()
    url = f"https://graph.facebook.com/{settings().get('graph_version', 'v21.0')}/debug_token?" +           urllib.parse.urlencode({"input_token": token, "access_token": token})
    try:
        info = json.loads(urllib.request.urlopen(url, timeout=30).read()).get("data", {})
    except urllib.error.HTTPError as e:
        raise ValueError(json.loads(e.read()).get("error", {}).get("message", "Token rejected by Meta"))
    if not info.get("is_valid"):
        raise ValueError("Meta says this token is not valid (expired?). Generate a new one.")
    notes, long_lived = [], False
    scopes = set(info.get("scopes", []))
    for need in ("pages_show_list", "pages_manage_posts", "instagram_basic", "instagram_content_publish"):
        if need not in scopes:
            notes.append(f"Permission missing on this token: {need}")
    if app_secret.strip():
        try:
            u2 = f"https://graph.facebook.com/{settings().get('graph_version', 'v21.0')}/oauth/access_token?" +                  urllib.parse.urlencode({"grant_type": "fb_exchange_token", "client_id": info.get("app_id"),
                                         "client_secret": app_secret.strip(), "fb_exchange_token": token})
            token = json.loads(urllib.request.urlopen(u2, timeout=30).read())["access_token"]
            long_lived = True
        except urllib.error.HTTPError as e:
            raise ValueError("App secret rejected: " + json.loads(e.read()).get("error", {}).get("message", ""))
    else:
        notes.append("No app secret given: the saved token will stop working in about an hour. "
                     "Add the app secret to make it last.")
    acc = graph_get("me/accounts", token, "id,name,access_token,instagram_business_account{id,username}")
    pages = []
    for p in acc.get("data", []):
        ig = p.get("instagram_business_account") or {}
        LOOKUP[p["id"]] = {"token": p["access_token"], "ig": ig.get("id", "")}
        pages.append({"id": p["id"], "name": p["name"], "ig_id": ig.get("id"), "ig_username": ig.get("username")})
    if not pages:
        notes.append("No Pages found. In Facebook's permission pop-up, tick your Page and your Instagram account, "
                     "then generate the token again.")
    return {"pages": pages, "notes": notes, "long_lived": long_lived}


def threads_save(d):
    """Check a Threads token with Threads itself, make it long-lasting if an app secret is given, then store it."""
    repo = settings().get("repo", "")
    if not (repo and (BASE / ".git").exists()):
        return False, "Connect GitHub first.", {}
    token, secret, uid = d.get("token", "").strip(), d.get("app_secret", "").strip(), d.get("user_id", "").strip()
    if not token:
        return False, "Paste the Threads access token.", {}

    def get(url, **q):
        try:
            return json.loads(urllib.request.urlopen(url + "?" + urllib.parse.urlencode(q), timeout=30).read())
        except urllib.error.HTTPError as e:
            raise ValueError(json.loads(e.read()).get("error", {}).get("message", "Threads rejected the request"))

    try:
        long_lived = False
        if secret:
            try:
                token = get("https://graph.threads.net/access_token", grant_type="th_exchange_token",
                            client_secret=secret, access_token=token)["access_token"]
                long_lived = True
            except ValueError:
                pass   # already long-lived, or not exchangeable: keep the pasted token
        me = get("https://graph.threads.net/v1.0/me", fields="id,username", access_token=token)
    except ValueError as e:
        return False, f"Threads says: {e}", {}
    uid = me["id"]   # always the ID Threads reports for this token; a typed-in ID is ignored so it cannot be wrong
    for k, v in (("THREADS_ACCESS_TOKEN", token), ("THREADS_USER_ID", uid)):
        c, o = gh("secret", "set", k, "-R", repo, inp=v)
        if c:
            return False, f"Could not save {k}: {o}", {}
    note = "Saved to GitHub secrets." + (" The token was made long-lasting." if long_lived else
            " Add your app secret next time to make it last 60 days.")
    return True, note, {"threads": "@" + me.get("username", "?")}


# ---------------------------------------------------------------- LinkedIn / YouTube sign-in (OAuth)
OAUTH = {}   # state -> pending sign-in; kept in memory only, so client secrets are never written to disk
OAUTH_CFG = {
    "linkedin": {"auth": "https://www.linkedin.com/oauth/v2/authorization", "token": "https://www.linkedin.com/oauth/v2/accessToken",
                 "scope": "w_organization_social"},
    "youtube": {"auth": "https://accounts.google.com/o/oauth2/v2/auth", "token": "https://oauth2.googleapis.com/token",
                "scope": "https://www.googleapis.com/auth/youtube.upload"},
    "pinterest": {"auth": "https://www.pinterest.com/oauth/", "token": "https://api.pinterest.com/v5/oauth/token",
                  "scope": "boards:read,boards:write,pins:read,pins:write,user_accounts:read"},
}


def oauth_redirect(kind):
    return f"http://{'localhost' if kind == 'pinterest' else '127.0.0.1'}:8765/oauth/{kind}"   # Pinterest refuses 127.0.0.1


def oauth_start(d, kind):
    cid, sec = str(d.get("client_id", "")).strip(), str(d.get("client_secret", "")).strip()
    if not (cid and sec):
        raise ValueError("Fill in the Client ID and Client secret first.")
    if kind == "linkedin" and not str(d.get("org_id", "")).strip():
        raise ValueError("Fill in the Company Page ID first.")
    st = uuid.uuid4().hex
    OAUTH[st] = {"kind": kind, "cid": cid, "sec": sec, "org": str(d.get("org_id", "")).strip(), "at": time.time()}
    for k in [k for k, v in OAUTH.items() if time.time() - v["at"] > 900]:
        OAUTH.pop(k, None)
    c = OAUTH_CFG[kind]
    p = {"response_type": "code", "client_id": cid, "redirect_uri": oauth_redirect(kind), "scope": c["scope"], "state": st}
    if kind == "youtube":
        p.update(access_type="offline", prompt="consent")
    return c["auth"] + "?" + urllib.parse.urlencode(p)


def oauth_finish(kind, q):
    """Called when the browser returns from LinkedIn/Google. Swap the code for a token and store it as GitHub secrets."""
    if q.get("error"):
        return False, q.get("error_description") or q["error"]
    pend = OAUTH.pop(q.get("state", ""), None)
    if not pend or pend["kind"] != kind or not q.get("code"):
        return False, "This sign-in link has expired. Start again from Settings."
    body = urllib.parse.urlencode({"grant_type": "authorization_code", "code": q["code"], "client_id": pend["cid"],
                                   "client_secret": pend["sec"], "redirect_uri": oauth_redirect(kind)}).encode()
    hdr = {"Content-Type": "application/x-www-form-urlencoded"}
    if kind == "pinterest":   # Pinterest wants the app ID and secret as Basic auth
        hdr["Authorization"] = "Basic " + base64.b64encode(f"{pend['cid']}:{pend['sec']}".encode()).decode()
    try:
        r = json.loads(urllib.request.urlopen(urllib.request.Request(
            OAUTH_CFG[kind]["token"], data=body, headers=hdr), timeout=30).read())
    except urllib.error.HTTPError as e:
        try:
            j = json.loads(e.read())
            return False, j.get("error_description") or str(j.get("error") or j)
        except Exception:
            return False, f"Sign-in was refused ({e.code})."
    if kind == "linkedin":
        tok = r.get("access_token")
        vals = {"LINKEDIN_ACCESS_TOKEN": tok, "LINKEDIN_CLIENT_ID": pend["cid"], "LINKEDIN_CLIENT_SECRET": pend["sec"],
                "LINKEDIN_ORG_ID": pend["org"].replace("urn:li:organization:", "")}
        note = f"LinkedIn connected. The sign-in lasts about {int(r.get('expires_in', 5184000)) // 86400} days, then sign in again."
    elif kind == "pinterest":
        tok = r.get("refresh_token")
        try:
            board, bname = pinterest_board(r["access_token"], pend.get("org", ""))
        except Exception as e:
            return False, f"Signed in, but could not read your boards: {e}"
        vals = {"PINTEREST_REFRESH_TOKEN": tok, "PINTEREST_APP_ID": pend["cid"], "PINTEREST_APP_SECRET": pend["sec"],
                "PINTEREST_BOARD_ID": board}
        days = int(r.get("refresh_token_expires_in", 31536000)) // 86400
        note = f"Pinterest connected. Pins go to the board \"{bname}\". Sign in again in about {days} days."
    else:
        tok = r.get("refresh_token")
        if not tok:
            return False, ("Google did not return a refresh token. Remove the app at myaccount.google.com/permissions "
                           "and sign in again.")
        vals = {"YOUTUBE_REFRESH_TOKEN": tok, "YOUTUBE_CLIENT_ID": pend["cid"], "YOUTUBE_CLIENT_SECRET": pend["sec"]}
        note = "YouTube connected."
    if not tok:
        return False, "No token came back."
    repo = settings().get("repo", "")
    if not (repo and (BASE / ".git").exists()):
        return False, "Connect GitHub first."
    for k, v in vals.items():
        c, o = gh("secret", "set", k, "-R", repo, inp=v)
        if c:
            return False, f"Could not save {k}: {o}"
    log_event("app", note, "ok")
    return True, note


def save_extra(d, kind):
    """Store LinkedIn / YouTube credentials as encrypted GitHub secrets (blank fields are left as they are)."""
    repo = settings().get("repo", "")
    if not (repo and (BASE / ".git").exists()):
        return False, "Connect GitHub first.", {}
    names = {"linkedin": {"client_id": "LINKEDIN_CLIENT_ID", "client_secret": "LINKEDIN_CLIENT_SECRET",
                          "token": "LINKEDIN_ACCESS_TOKEN", "org_id": "LINKEDIN_ORG_ID"},
             "youtube": {"client_id": "YOUTUBE_CLIENT_ID", "client_secret": "YOUTUBE_CLIENT_SECRET",
                         "token": "YOUTUBE_REFRESH_TOKEN"}}[kind]
    vals = {names[k]: str(d.get(k, "")).strip() for k in names if str(d.get(k, "")).strip()}
    if not vals:
        return False, "Fill in at least one field.", {}
    if "LINKEDIN_ORG_ID" in vals:
        vals["LINKEDIN_ORG_ID"] = vals["LINKEDIN_ORG_ID"].replace("urn:li:organization:", "")
    for k, v in vals.items():
        c, o = gh("secret", "set", k, "-R", repo, inp=v)
        if c:
            return False, f"Could not save {k}: {o}", {}
    return True, f"Saved {len(vals)} value(s) as encrypted GitHub secrets.", {}


# ---------------------------------------------------------------- extra platforms (Pinterest, Tumblr, Bluesky, Flickr, Reddit)
def http_json(url, data=None, headers=None, method=None):
    """Small JSON request helper that turns HTTP errors into readable messages."""
    body = data if isinstance(data, (bytes, type(None))) else json.dumps(data).encode()
    h = dict(headers or {})
    if body is not None and "Content-Type" not in h:
        h["Content-Type"] = "application/json"
    try:
        return json.loads(urllib.request.urlopen(urllib.request.Request(url, data=body, headers=h, method=method), timeout=30).read() or b"{}")
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            j = json.loads(raw)
            msg = j.get("message") or j.get("error_description") or j.get("error") or j.get("meta") or j
        except Exception:
            msg = raw[:200].decode(errors="replace")
        raise ValueError(f"{e.code}: {msg}")


def pinterest_board(access_token, wanted="", base="https://api.pinterest.com/v5"):
    """Use the board named `wanted` (or the first board). If there are no boards, create one."""
    h = {"Authorization": f"Bearer {access_token}"}
    same = lambda s: re.sub(r"[\W_]+", "", s.lower())

    def find():
        boards = http_json(f"{base}/boards?page_size=100", headers=h).get("items", [])
        for b in boards:
            if wanted and (same(b["name"]) == same(wanted) or b["id"] == wanted):
                return b["id"], b["name"]
        return (boards[0]["id"], boards[0]["name"]) if boards and not wanted else None
    if got := find():
        return got
    name = wanted or "Houzlook Interiors"
    try:
        b = http_json(f"{base}/boards", {"name": name, "description": "Interior design projects by Houzlook",
                                         "privacy": "PUBLIC"}, h)
        return b["id"], b["name"]
    except ValueError as e:
        if "already have a board" not in str(e):
            raise
    for _ in range(4):   # a board made moments ago can be missing from Pinterest's list for a while
        time.sleep(3)
        if got := find():
            return got
    raise ValueError(f'the board "{name}" exists, but Pinterest is not listing it yet. If Pinterest already shows as '
                     "connected in Settings, nothing more is needed. Otherwise wait a few minutes and sign in again")


OAUTH1_CFG = {
    "tumblr": {"request": "https://www.tumblr.com/oauth/request_token", "authorize": "https://www.tumblr.com/oauth/authorize",
               "access": "https://www.tumblr.com/oauth/access_token"},
    "flickr": {"request": "https://www.flickr.com/services/oauth/request_token",
               "authorize": "https://www.flickr.com/services/oauth/authorize",
               "access": "https://www.flickr.com/services/oauth/access_token"},
}


def oauth1_start(d, kind):
    import oauth1
    ck, cs = str(d.get("client_id", "")).strip(), str(d.get("client_secret", "")).strip()
    if not (ck and cs):
        raise ValueError("Fill in the key and secret first.")
    c = OAUTH1_CFG[kind]
    auth = oauth1.header("POST", c["request"], ck, cs, extra={"oauth_callback": oauth_redirect(kind)})
    try:
        raw = urllib.request.urlopen(urllib.request.Request(c["request"], data=b"", headers={"Authorization": auth}), timeout=30).read()
    except urllib.error.HTTPError as e:
        raise ValueError(f"{kind.title()} refused the key and secret ({e.code}): {e.read()[:160].decode(errors='replace')}")
    t = dict(urllib.parse.parse_qsl(raw.decode()))
    if "oauth_token" not in t:
        raise ValueError(f"{kind.title()} did not start the sign-in: {raw[:160]!r}")
    OAUTH[t["oauth_token"]] = {"kind": kind, "cid": ck, "sec": cs, "rts": t.get("oauth_token_secret", ""),
                               "blog": str(d.get("blog", "")).strip(), "at": time.time()}
    return c["authorize"] + "?" + urllib.parse.urlencode({"oauth_token": t["oauth_token"], **({"perms": "write"} if kind == "flickr" else {})})


def oauth1_finish(kind, q):
    import oauth1
    pend = OAUTH.pop(q.get("oauth_token", ""), None)
    if not pend or pend["kind"] != kind or not q.get("oauth_verifier"):
        return False, "This sign-in link has expired, or it was cancelled. Start again from Settings."
    c = OAUTH1_CFG[kind]
    auth = oauth1.header("POST", c["access"], pend["cid"], pend["sec"], q["oauth_token"], pend["rts"],
                         extra={"oauth_verifier": q["oauth_verifier"]})
    try:
        raw = urllib.request.urlopen(urllib.request.Request(c["access"], data=b"", headers={"Authorization": auth}), timeout=30).read()
    except urllib.error.HTTPError as e:
        return False, f"{kind.title()} refused the sign-in ({e.code})."
    t = dict(urllib.parse.parse_qsl(raw.decode()))
    if "oauth_token" not in t:
        return False, "No token came back."
    if kind == "tumblr":
        vals = {"TUMBLR_CONSUMER_KEY": pend["cid"], "TUMBLR_CONSUMER_SECRET": pend["sec"],
                "TUMBLR_TOKEN": t["oauth_token"], "TUMBLR_TOKEN_SECRET": t["oauth_token_secret"]}
        u = "https://api.tumblr.com/v2/user/info"
        try:
            info = http_json(u, headers={"Authorization": oauth1.header("GET", u, pend["cid"], pend["sec"], t["oauth_token"],
                                                                        t["oauth_token_secret"])})["response"]["user"]
        except Exception as e:
            return False, f"Signed in, but could not read your blogs: {e}"
        blogs = info.get("blogs", [])
        pick = next((b for b in blogs if pend["blog"] and pend["blog"].lower() in (b["name"].lower(), b.get("uuid", ""))), None) \
            or next((b for b in blogs if b.get("primary")), None) or (blogs[0] if blogs else None)
        if not pick:
            return False, "This Tumblr account has no blog yet. Create one on tumblr.com first."
        vals["TUMBLR_BLOG"] = pick["name"]
        note = f"Tumblr connected. Posts go to the blog {pick['name']}.tumblr.com."
    else:
        vals = {"FLICKR_KEY": pend["cid"], "FLICKR_SECRET": pend["sec"],
                "FLICKR_TOKEN": t["oauth_token"], "FLICKR_TOKEN_SECRET": t["oauth_token_secret"]}
        note = f"Flickr connected as {urllib.parse.unquote(t.get('username', '') or t.get('fullname', '')) or 'your account'}."
    return store_secrets(vals, note)


def store_secrets(vals, note):
    repo = settings().get("repo", "")
    if not (repo and (BASE / ".git").exists()):
        return False, "Connect GitHub first."
    for k, v in vals.items():
        c, o = gh("secret", "set", k, "-R", repo, inp=v)
        if c:
            return False, f"Could not save {k}: {o}"
    log_event("app", note, "ok")
    return True, note


PLAT_FIELDS = {
    "pinterest": {"client_id": "PINTEREST_APP_ID", "client_secret": "PINTEREST_APP_SECRET", "board": "PINTEREST_BOARD_ID",
                  "token": "PINTEREST_ACCESS_TOKEN", "env": "PINTEREST_ENV"},
    "tumblr": {"client_id": "TUMBLR_CONSUMER_KEY", "client_secret": "TUMBLR_CONSUMER_SECRET", "token": "TUMBLR_TOKEN",
               "token_secret": "TUMBLR_TOKEN_SECRET", "blog": "TUMBLR_BLOG"},
    "bluesky": {"handle": "BLUESKY_HANDLE", "password": "BLUESKY_APP_PASSWORD"},
    "flickr": {"client_id": "FLICKR_KEY", "client_secret": "FLICKR_SECRET", "token": "FLICKR_TOKEN", "token_secret": "FLICKR_TOKEN_SECRET"},
    "reddit": {"client_id": "REDDIT_CLIENT_ID", "client_secret": "REDDIT_CLIENT_SECRET", "username": "REDDIT_USERNAME",
               "password": "REDDIT_PASSWORD", "subreddit": "REDDIT_SUBREDDIT"},
    "ghadmin": {"token": "GH_ADMIN_TOKEN"},
}


def plat_save(d):
    """Save pasted values for one platform. Values that can be checked are checked with the platform first.
    Blank fields keep their current value."""
    kind = d.get("kind")
    names = PLAT_FIELDS.get(kind)
    if not names:
        return False, "Unknown platform.", {}
    v = {k: str(d.get(k, "")).strip() for k in names if str(d.get(k, "")).strip()}
    if not v:
        return False, "Fill in at least one field.", {}
    info = {}
    try:
        if kind == "bluesky":
            if not (v.get("handle") and v.get("password")):
                return False, "Fill in both the handle and the app password.", {}
            v["handle"] = v["handle"].lstrip("@")
            if "." not in v["handle"]:
                v["handle"] += ".bsky.social"
            s = http_json("https://bsky.social/xrpc/com.atproto.server.createSession",
                          {"identifier": v["handle"], "password": v["password"]})
            info["bluesky"] = "@" + s.get("handle", v["handle"])
        elif kind == "reddit" and v.get("password"):
            if not all(v.get(k) for k in ("client_id", "client_secret", "username")):
                return False, "To check the password, fill in Client ID, Secret and Username too.", {}
            v["username"] = v["username"].removeprefix("u/").removeprefix("/u/")
            ua = f"python:postify-houzlook:1.0 (by /u/{v['username']})"
            basic = base64.b64encode(f"{v['client_id']}:{v['client_secret']}".encode()).decode()
            tok = http_json("https://www.reddit.com/api/v1/access_token", urllib.parse.urlencode(
                {"grant_type": "password", "username": v["username"], "password": v["password"]}).encode(),
                {"Authorization": "Basic " + basic, "User-Agent": ua, "Content-Type": "application/x-www-form-urlencoded"})
            if "access_token" not in tok:
                return False, f"Reddit refused the sign-in: {tok.get('error', tok)}. Accounts with two-step login cannot be used.", {}
            me = http_json("https://oauth.reddit.com/api/v1/me", headers={"Authorization": "bearer " + tok["access_token"], "User-Agent": ua})
            info["reddit"] = "u/" + me.get("name", v["username"])
        if kind == "pinterest" and v.get("token"):   # pasted access token: check it, then find or make the board
            base = "https://api-sandbox.pinterest.com/v5" if v.get("env") == "sandbox" else "https://api.pinterest.com/v5"
            h = {"Authorization": "Bearer " + v["token"]}
            me = http_json(f"{base}/user_account", headers=h)
            try:
                v["board"], bname = pinterest_board(v["token"], v.get("board", ""), base)
            except ValueError as e:
                return False, (f"The token works (account {me.get('username')}), but it cannot read or create boards: {e}. "
                               "Create a board on Pinterest first, or use a token with board access."), {}
            info["pinterest"] = f"{me.get('username', 'account')} / board: {bname}" + (" (sandbox)" if v.get("env") == "sandbox" else "")
        elif kind == "pinterest" and v.get("board") and not v["board"].isdigit():
            return False, "Paste the board ID (a number), or paste an access token with the board name.", {}
        if kind == "reddit" and v.get("subreddit"):
            v["subreddit"] = re.sub(r"^/?r/", "", v["subreddit"])
        if kind == "tumblr" and v.get("blog"):
            v["blog"] = re.sub(r"\.tumblr\.com/?$", "", re.sub(r"^https?://", "", v["blog"]))
    except ValueError as e:
        return False, f"{kind.title()} says: {e}", {}
    ok, msg = store_secrets({names[k]: val for k, val in v.items()}, f"{kind.title()}: saved {len(v)} value(s).")
    return ok, msg, info


# ---------------------------------------------------------------- newsletter images (kept in the repo so emails can show them)
NL_DIR = BASE / "newsletter" / "assets"
EXT_FILE = BASE / "ext_recipes.json"   # steps the Postify Helper extension learned per site (Teach mode)


def nl_store(data: bytes, hint="img"):
    """Save an image for emails: max 1200 px wide JPEG. Returns local and public URLs."""
    from PIL import Image
    im = Image.open(io.BytesIO(data)).convert("RGB")
    im.thumbnail((1200, 1600))
    NL_DIR.mkdir(parents=True, exist_ok=True)
    name = f"{datetime.now():%Y%m%d}-{slug(hint)[:30] or 'img'}-{uuid.uuid4().hex[:6]}.jpg"
    im.save(NL_DIR / name, "JPEG", quality=84, optimize=True)
    repo = settings().get("repo", "")
    public = f"https://raw.githubusercontent.com/{repo}/main/newsletter/assets/{name}" if repo else ""
    schedule_push()
    return {"local": f"/nlfile?f={name}", "public": public, "name": name, "w": im.width, "h": im.height}


def save_secrets(d):
    repo = settings().get("repo", "")
    if not (repo and (BASE / ".git").exists()):
        return False, "Connect GitHub first (step 1).", {}
    vals = {"META_ACCESS_TOKEN": d.get("token", "").strip(), "IG_USER_ID": d.get("ig_id", "").strip(),
            "FB_PAGE_ID": d.get("fb_id", "").strip()}
    vals = {k: v for k, v in vals.items() if v}
    if not vals:
        return False, "Nothing to save.", {}
    info = {}
    token = vals.get("META_ACCESS_TOKEN")
    try:  # check with Meta before storing anything
        if token and "FB_PAGE_ID" in vals:
            info["facebook_page"] = graph_get(vals["FB_PAGE_ID"], token, "name").get("name")
        if token and "IG_USER_ID" in vals:
            info["instagram"] = "@" + graph_get(vals["IG_USER_ID"], token, "username").get("username", "?")
        if token and not info:
            graph_get("me", token, "id")
    except ValueError as e:
        return False, f"Meta says: {e}", {}
    for k, v in vals.items():
        c, o = gh("secret", "set", k, "-R", repo, inp=v)
        if c:
            return False, f"Could not save {k}: {o}", info
    return True, "Saved to GitHub secrets.", info


def generate_caption(images_b64, hint=""):
    """Ask the local Claude Code CLI (already logged in on this PC) to write caption + hashtags from the images."""
    exe = shutil.which("claude")
    if not exe:
        raise ValueError("Claude Code is not installed on this PC, so auto-generate is unavailable.")
    tmp = BASE / ".tmp"
    tmp.mkdir(exist_ok=True)
    paths = []
    try:
        for b in images_b64[:3]:
            p = tmp / f"gen_{uuid.uuid4().hex[:8]}.jpg"
            p.write_bytes(base64.b64decode(b.split(",")[-1]))
            paths.append(p)
        look = ("Look at these image file(s) with the Read tool: " + ", ".join(p.name for p in paths) + ".") if paths \
            else "There is no image; rely only on the idea below."
        prompt = (f"You are the social media manager for this brand. {settings().get('brand_note', '')}\n"
                  f"{look}\nIdea/title from the user: {hint or '(none)'}\n\n"
                  "Write ONE Instagram/Facebook caption for this post: a strong first line (hook), 2-4 short lines, "
                  "a clear call to action, " + ("light emoji use" if settings().get("caption_emojis") else "and NO emojis at all") + ". Do not invent prices, offers, phone numbers or facts that "
                  "are not visible in the image or the idea. Then give 15 relevant hashtags (include the brand name hashtag, "
                  "mix broad and niche). Reply with ONLY a JSON object: "
                  '{"caption": "...", "hashtags": "#a #b ..."} and nothing else.')
        # prompt goes via stdin: multi-line arguments get cut off by Windows' .cmd launcher
        r = subprocess.run([exe, "-p", "--allowedTools", "Read", "--output-format", "text"], input=prompt,
                           cwd=tmp, capture_output=True, text=True, timeout=180, encoding="utf-8", **NOWIN)
        out = (r.stdout or "").strip()
        m = re.search(r"\{.*\}", out, re.S)
        if r.returncode or not m:
            err = " ".join(l for l in (r.stderr or "").splitlines() if not l.startswith("Warning:")).strip()
            raise ValueError("Could not generate: " + (err or out)[:300])
        d = json.loads(m.group(0))
        return {"caption": d.get("caption", "").strip(), "hashtags": d.get("hashtags", "").strip()}
    except subprocess.TimeoutExpired:
        raise ValueError("Generating took too long. Try again.")
    finally:
        for p in paths:
            p.unlink(missing_ok=True)


class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass

    def send(self, code, body, ctype="application/json"):
        b = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def json_in(self):
        return json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0)) or 2) or b"{}")

    def do_GET(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        try:
            if u.path == "/":
                return self.send(200, (BASE / "ui.html").read_bytes(), "text/html; charset=utf-8")
            if u.path == "/extras.js":
                return self.send(200, (BASE / "extras.js").read_bytes(), "application/javascript; charset=utf-8")
            if u.path.startswith(("/studio/", "/api/studio/")):
                return studio.get(self, u, q)
            if u.path == "/guide.js":
                return self.send(200, (BASE / "guide.js").read_bytes(), "application/javascript; charset=utf-8")
            if u.path in ("/assets/logo-icon.png", "/assets/favicon.png"):
                return self.send(200, (BASE / u.path.lstrip("/")).read_bytes(), "image/png")
            if u.path in ("/oauth/linkedin", "/oauth/youtube", "/oauth/pinterest", "/oauth/tumblr", "/oauth/flickr"):
                kind = u.path.split("/")[-1]
                ok, msg = oauth1_finish(kind, q) if kind in OAUTH1_CFG else oauth_finish(kind, q)
                page = ("<html><body style='font-family:sans-serif;background:#111;color:#eee;padding:48px'>"
                        f"<h2>{'Connected' if ok else 'Could not connect'}</h2><p>{msg.replace('<', '&lt;')}</p>"
                        "<p>You can close this tab and go back to the dashboard.</p></body></html>")
                return self.send(200, page.encode(), "text/html; charset=utf-8")
            if u.path == "/api/state":
                return self.send(200, state())
            if u.path == "/api/ext/recipes":
                return self.send(200, json.loads(EXT_FILE.read_text(encoding="utf-8")) if EXT_FILE.exists() else {})
            if u.path == "/api/github":
                return self.send(200, github_status())
            if u.path == "/api/activity":
                return self.send(200, activity())
            if u.path == "/api/guide_status":
                return self.send(200, guide_status())
            if u.path == "/api/connection":
                return self.send(200, connection(q.get("refresh") == "1"))
            if u.path == "/sw.js":   # another app (CloudMount) once ran a web app on this address; replace its helper with one that removes itself
                js = (b"self.addEventListener('install',()=>self.skipWaiting());"
                      b"self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.map(k=>caches.delete(k))))"
                      b".then(()=>self.registration.unregister()).then(()=>self.clients.matchAll()).then(cs=>cs.forEach(c=>c.navigate(c.url)))));")
                self.send_response(200)
                self.send_header("Content-Type", "text/javascript; charset=utf-8")
                self.send_header("Cache-Control", "no-cache")
                self.send_header("Content-Length", str(len(js)))
                self.end_headers()
                self.wfile.write(js)
                return
            if u.path == "/extension.zip":   # Postify Helper browser extension, zipped for download
                import zipfile
                buf = io.BytesIO()
                with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
                    for f in sorted((BASE / "extension").rglob("*")):
                        if f.is_file():
                            z.write(f, "postify-helper/" + f.relative_to(BASE / "extension").as_posix())
                b = buf.getvalue()
                self.send_response(200)
                self.send_header("Content-Type", "application/zip")
                self.send_header("Content-Disposition", 'attachment; filename="postify-helper.zip"')
                self.send_header("Content-Length", str(len(b)))
                self.end_headers()
                self.wfile.write(b)
                return
            if u.path == "/api/ext/info":
                m = json.loads((BASE / "extension" / "manifest.json").read_text(encoding="utf-8"))
                return self.send(200, {"version": m["version"], "folder": str(BASE / "extension")})
            if u.path == "/nlfile":
                return self.send(200, (NL_DIR / safe_name(q["f"])).read_bytes(), "image/jpeg")
            if u.path == "/file":
                p = BUCKETS[q["bucket"]] / safe_name(q["name"]) / safe_name(q["file"])
                ct = "video/mp4" if p.suffix.lower() in VID else "image/jpeg" if p.suffix.lower() in (".jpg", ".jpeg") else "image/png"
                return self.send(200, p.read_bytes(), ct)
            self.send(404, {"error": "not found"})
        except Exception as e:
            self.send(400, {"error": str(e)})

    def do_POST(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        try:
            if u.path.startswith("/api/studio/"):
                return studio.post(self, u, q)
            if u.path == "/api/create":  # make the folder + text files
                d = self.json_in()
                when = datetime.fromisoformat(d["when"])
                name = f"{when:%Y-%m-%d_%H%M}_{slug(d.get('title', ''))}"
                f = BUCKETS["queue"] / ("_uploading_" + name)   # hidden until all files are uploaded
                if f.exists() or (BUCKETS["queue"] / name).exists():
                    raise ValueError("A post with the same time and title already exists")
                f.mkdir(parents=True)
                (f / "caption.txt").write_text(d.get("caption", ""), encoding="utf-8")
                if d.get("hashtags", "").strip():
                    (f / "hashtags.txt").write_text(d["hashtags"].strip(), encoding="utf-8")
                write_meta(f, {"platforms": clean_platforms(d.get("platforms"))})
                return self.send(200, {"name": name})
            if u.path == "/api/upload":  # raw body = one file
                f = BUCKETS["queue"] / ("_uploading_" + safe_name(q["name"]))
                fn = safe_name(Path(q["file"]).name.replace(" ", "_"))
                if Path(fn).suffix.lower() not in IMG | VID:
                    raise ValueError("Only jpg, png, mp4, mov allowed")
                (f / fn).write_bytes(self.rfile.read(int(self.headers["Content-Length"])))
                return self.send(200, {"ok": True})
            if u.path == "/api/finish":  # all files uploaded: make the post visible, then send to GitHub
                name = safe_name(self.json_in()["name"])
                stage, final = BUCKETS["queue"] / ("_uploading_" + name), BUCKETS["queue"] / name
                with QLOCK:
                    if not stage.exists():
                        raise ValueError("Upload session not found")
                    if not any(x.suffix.lower() in MEDIA for x in stage.iterdir()):
                        raise ValueError("No media was uploaded")
                    stage.rename(final)
                log_event("post", f"Post scheduled from the dashboard: {name}", "ok")
                schedule_push()
                return self.send(200, {"name": name})
            if u.path == "/api/update":  # edit caption / hashtags / time
                d = self.json_in()
                f = BUCKETS["queue"] / safe_name(d["name"])
                (f / "caption.txt").write_text(d["caption"], encoding="utf-8")
                ht = f / "hashtags.txt"
                if d["hashtags"].strip():
                    ht.write_text(d["hashtags"].strip(), encoding="utf-8")
                elif ht.exists():
                    ht.unlink()
                if "platforms" in d:
                    meta = read_meta(f)
                    meta["platforms"] = clean_platforms(d["platforms"])
                    write_meta(f, meta)
                when = datetime.fromisoformat(d["when"])
                m = NAME_RE.match(f.name)
                new = f.with_name(f"{when:%Y-%m-%d_%H%M}_{m.group(6) if m else 'post'}")
                if new != f:
                    f.rename(new)
                schedule_push()
                return self.send(200, {"name": new.name})
            if u.path == "/api/delete":
                d = self.json_in()
                shutil.rmtree(BUCKETS[d["bucket"]] / safe_name(d["name"]))
                log_event("post", f"Post deleted: {d['name']}")
                schedule_push()
                return self.send(200, {"ok": True})
            if u.path == "/api/retry":  # move a failed post back to the queue at a new time
                d = self.json_in()
                src = BUCKETS["failed"] / safe_name(d["name"])
                when = datetime.fromisoformat(d["when"])
                m = NAME_RE.match(src.name)
                (src / "error.txt").unlink(missing_ok=True)
                shutil.move(str(src), BUCKETS["queue"] / f"{when:%Y-%m-%d_%H%M}_{m.group(6) if m else 'post'}")
                schedule_push()
                return self.send(200, {"ok": True})
            if u.path == "/api/settings":
                d = self.json_in()
                if "auto_slots" in d:
                    d["auto_slots"] = [s.strip() for s in (d["auto_slots"] if isinstance(d["auto_slots"], list)
                                                           else str(d["auto_slots"]).split(",")) if s.strip()]
                if "inbox_paths" in d:
                    v = d["inbox_paths"] if isinstance(d["inbox_paths"], list) else str(d["inbox_paths"]).splitlines()
                    d["inbox_paths"] = [x.strip().strip('"') for x in v if x.strip()]
                if "autostart" in d:
                    autostart_set(bool(d.pop("autostart")))
                save_settings(d)
                return self.send(200, {"ok": True})
            if u.path == "/api/pick_folder":
                return self.send(200, {"path": pick_folder()})
            if u.path == "/api/watch_add":
                return self.send(200, {"ok": True, "path": watch_add(self.json_in().get("path", ""))})
            if u.path == "/api/watch_remove":
                watch_remove(self.json_in().get("path", ""))
                return self.send(200, {"ok": True})
            if u.path == "/api/open_ext":
                os.startfile(str(BASE / "extension"))
                return self.send(200, {"ok": True})
            if u.path == "/api/open_inbox":
                want = self.json_in().get("path")
                target = next((r for r in inbox_roots() if want and _same(r, want)), INBOX)
                target.mkdir(exist_ok=True)
                os.startfile(str(target))
                return self.send(200, {"ok": True})
            if u.path == "/api/verify":
                ok, out = run_verify()
                return self.send(200, {"ok": ok, "output": out})
            if u.path == "/api/connect":
                ok, out = connect_repo(self.json_in().get("repo", "").strip())
                return self.send(200, {"ok": ok, "output": out})
            if u.path == "/api/generate":
                d = self.json_in()
                try:
                    return self.send(200, {"ok": True, **generate_caption(d.get("images", []), d.get("hint", ""))})
                except ValueError as e:
                    return self.send(200, {"ok": False, "message": str(e)})
            if u.path == "/api/meta_lookup":
                d = self.json_in()
                try:
                    return self.send(200, {"ok": True, **meta_lookup(d.get("token", ""), d.get("app_secret", ""))})
                except ValueError as e:
                    return self.send(200, {"ok": False, "message": str(e)})
            if u.path == "/api/meta_use":
                pid = self.json_in().get("page_id")
                if pid not in LOOKUP:
                    return self.send(200, {"ok": False, "message": "Run the lookup again first."})
                if not LOOKUP[pid]["ig"]:
                    return self.send(200, {"ok": False, "message": "This Page has no Instagram account linked."})
                ok, msg, info = save_secrets({"token": LOOKUP[pid]["token"], "ig_id": LOOKUP[pid]["ig"], "fb_id": pid})
                return self.send(200, {"ok": ok, "message": msg, "info": info})
            if u.path == "/api/threads_save":
                ok, msg, info = threads_save(self.json_in())
                return self.send(200, {"ok": ok, "message": msg, "info": info})
            if u.path in ("/api/linkedin_auth", "/api/youtube_auth", "/api/pinterest_auth", "/api/tumblr_auth", "/api/flickr_auth"):
                kind = u.path.split("/")[-1][:-5]
                try:
                    start = oauth1_start if kind in OAUTH1_CFG else oauth_start
                    return self.send(200, {"ok": True, "url": start(self.json_in(), kind)})
                except ValueError as ex:
                    return self.send(200, {"ok": False, "message": str(ex)})
            if u.path in ("/api/linkedin_save", "/api/youtube_save"):
                ok, msg, info = save_extra(self.json_in(), u.path.split("/")[-1][:-5])
                return self.send(200, {"ok": ok, "message": msg, "info": info})
            if u.path == "/api/ext/recipes":   # Postify Helper extension: what it learned on each site
                d = self.json_in()
                EXT_FILE.write_text(json.dumps(d.get("recipes", {}), indent=2), encoding="utf-8")
                return self.send(200, {"ok": True})
            if u.path == "/api/kit":   # mark a post as done (or not) on a site without an API
                d = self.json_in()
                f = BUCKETS[d["bucket"]] / safe_name(d["name"])
                with QLOCK:
                    meta = read_meta(f)
                    kit = meta.get("kit", {})
                    if d.get("done"):
                        kit[d["site"]] = d.get("how") or now_local().strftime("%Y-%m-%d %H:%M")
                    else:
                        kit.pop(d["site"], None)
                    meta["kit"] = kit
                    write_meta(f, meta)
                if d.get("done") and d.get("how", "").startswith("auto"):
                    log_event("post", f"Postify Helper posted {d['name'][16:]} to {d['site']}", "ok")
                schedule_push()
                return self.send(200, {"ok": True, "kit": kit})
            if u.path == "/api/plat_save":
                ok, msg, info = plat_save(self.json_in())
                return self.send(200, {"ok": ok, "message": msg, "info": info})
            if u.path == "/api/nl_image":   # raw body = one image file
                return self.send(200, nl_store(self.rfile.read(int(self.headers["Content-Length"])), q.get("name", "img")))
            if u.path == "/api/nl_from_post":   # reuse an image from a scheduled or posted post
                d = self.json_in()
                p = BUCKETS[d["bucket"]] / safe_name(d["name"]) / safe_name(d["file"])
                return self.send(200, nl_store(p.read_bytes(), d["name"][16:]))
            if u.path == "/api/secrets":
                ok, msg, info = save_secrets(self.json_in())
                return self.send(200, {"ok": ok, "message": msg, "info": info})
            if u.path == "/api/push":
                ok, out = run_push()
                return self.send(200, {"ok": ok, "output": out})
            self.send(404, {"error": "not found"})
        except Exception as e:
            self.send(400, {"error": str(e)})


if __name__ == "__main__":
    for p in BUCKETS.values():
        p.mkdir(exist_ok=True)
    try:
        srv = ThreadingHTTPServer(("127.0.0.1", 8765), H)
    except OSError:
        print("The dashboard is already running at http://127.0.0.1:8765")
        if "--background" not in sys.argv:
            webbrowser.open("http://127.0.0.1:8765")
        sys.exit(0)
    studio.setup(sys.modules[__name__])
    print("Dashboard running at http://127.0.0.1:8765   (Ctrl+C to stop)")
    load_events()
    log_event("app", "Dashboard started")
    threading.Thread(target=inbox_loop, daemon=True).start()
    threading.Thread(target=trigger_loop, daemon=True).start()
    try:   # also answer on the IPv6 loopback, so "localhost:8765" reaches this dashboard and not another app on the same port
        import socket
        class H6(ThreadingHTTPServer):
            address_family = socket.AF_INET6
        srv6 = H6(("::1", 8765), H)
        threading.Thread(target=srv6.serve_forever, daemon=True).start()
    except OSError:
        pass
    if "--background" not in sys.argv:
        threading.Timer(0.8, lambda: webbrowser.open("http://127.0.0.1:8765")).start()
    srv.serve_forever()
