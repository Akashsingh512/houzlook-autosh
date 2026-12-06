"""
Dashboard for the auto-poster.   Run:  python app.py   (opens http://127.0.0.1:8765)
Creates/edits/deletes folders in ./queue, shows posted/failed, pushes to GitHub.
"""
import base64, json, os, re, shutil, subprocess, threading, uuid, webbrowser, urllib.request, urllib.parse, urllib.error
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from zoneinfo import ZoneInfo

BASE = Path(__file__).resolve().parent
BUCKETS = {"queue": BASE / "queue", "posted": BASE / "posted", "failed": BASE / "failed"}
CFG = BASE / "config.json"
IMG = {".jpg", ".jpeg", ".png"}
VID = {".mp4", ".mov"}
NAME_RE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})_?(.*)$")
DEFAULTS = {"timezone": "Asia/Kolkata", "default_hashtags": "", "late_grace_minutes": 120,
            "post_to_instagram": True, "post_to_facebook": True, "repo": "", "caption_emojis": False,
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
    return out


def git(*args):
    r = subprocess.run(["git", *args], cwd=BASE, capture_output=True, text=True)
    return r.returncode, (r.stdout + r.stderr).strip()


def push():
    if not (BASE / ".git").exists():
        return False, "This folder is not connected to GitHub yet. Ask Claude to create the repo."
    log = []
    for a in (["pull", "--rebase", "--autostash"], ["add", "-A"], ["commit", "-m", "add posts"], ["push"]):
        c, o = git(*a)
        log.append(f"$ git {' '.join(a)}\n{o}")
        if c and a[0] != "commit":
            return False, "\n".join(log)
    return True, "\n".join(log)


def gh(*args, inp=None):
    try:
        r = subprocess.run(["gh", *args], cwd=BASE, capture_output=True, text=True, input=inp)
        return r.returncode, (r.stdout + r.stderr).strip()
    except FileNotFoundError:
        return 127, "GitHub CLI (gh) is not installed"


SECRET_NAMES = ["META_ACCESS_TOKEN", "IG_USER_ID", "FB_PAGE_ID"]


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
    (BASE / ".gitignore").write_text("log.txt\n__pycache__/\nmemory.md\n", encoding="utf-8")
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
                           cwd=tmp, capture_output=True, text=True, timeout=180, encoding="utf-8")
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
            if u.path == "/guide.js":
                return self.send(200, (BASE / "guide.js").read_bytes(), "application/javascript; charset=utf-8")
            if u.path == "/api/state":
                return self.send(200, state())
            if u.path == "/api/github":
                return self.send(200, github_status())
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
            if u.path == "/api/create":  # make the folder + text files
                d = self.json_in()
                when = datetime.fromisoformat(d["when"])
                name = f"{when:%Y-%m-%d_%H%M}_{slug(d.get('title', ''))}"
                f = BUCKETS["queue"] / name
                if f.exists():
                    raise ValueError("A post with the same time and title already exists")
                f.mkdir(parents=True)
                (f / "caption.txt").write_text(d.get("caption", ""), encoding="utf-8")
                if d.get("hashtags", "").strip():
                    (f / "hashtags.txt").write_text(d["hashtags"].strip(), encoding="utf-8")
                return self.send(200, {"name": name})
            if u.path == "/api/upload":  # raw body = one file
                f = BUCKETS["queue"] / safe_name(q["name"])
                fn = safe_name(Path(q["file"]).name.replace(" ", "_"))
                if Path(fn).suffix.lower() not in IMG | VID:
                    raise ValueError("Only jpg, png, mp4, mov allowed")
                (f / fn).write_bytes(self.rfile.read(int(self.headers["Content-Length"])))
                return self.send(200, {"ok": True})
            if u.path == "/api/update":  # edit caption / hashtags / time
                d = self.json_in()
                f = BUCKETS["queue"] / safe_name(d["name"])
                (f / "caption.txt").write_text(d["caption"], encoding="utf-8")
                ht = f / "hashtags.txt"
                if d["hashtags"].strip():
                    ht.write_text(d["hashtags"].strip(), encoding="utf-8")
                elif ht.exists():
                    ht.unlink()
                when = datetime.fromisoformat(d["when"])
                m = NAME_RE.match(f.name)
                new = f.with_name(f"{when:%Y-%m-%d_%H%M}_{m.group(6) if m else 'post'}")
                if new != f:
                    f.rename(new)
                return self.send(200, {"name": new.name})
            if u.path == "/api/delete":
                d = self.json_in()
                shutil.rmtree(BUCKETS[d["bucket"]] / safe_name(d["name"]))
                return self.send(200, {"ok": True})
            if u.path == "/api/retry":  # move a failed post back to the queue at a new time
                d = self.json_in()
                src = BUCKETS["failed"] / safe_name(d["name"])
                when = datetime.fromisoformat(d["when"])
                m = NAME_RE.match(src.name)
                (src / "error.txt").unlink(missing_ok=True)
                shutil.move(str(src), BUCKETS["queue"] / f"{when:%Y-%m-%d_%H%M}_{m.group(6) if m else 'post'}")
                return self.send(200, {"ok": True})
            if u.path == "/api/settings":
                save_settings(self.json_in())
                return self.send(200, {"ok": True})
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
            if u.path == "/api/secrets":
                ok, msg, info = save_secrets(self.json_in())
                return self.send(200, {"ok": ok, "message": msg, "info": info})
            if u.path == "/api/push":
                ok, out = push()
                return self.send(200, {"ok": ok, "output": out})
            self.send(404, {"error": "not found"})
        except Exception as e:
            self.send(400, {"error": str(e)})


if __name__ == "__main__":
    for p in BUCKETS.values():
        p.mkdir(exist_ok=True)
    srv = ThreadingHTTPServer(("127.0.0.1", 8765), H)
    print("Dashboard running at http://127.0.0.1:8765   (Ctrl+C to stop)")
    threading.Timer(0.8, lambda: webbrowser.open("http://127.0.0.1:8765")).start()
    srv.serve_forever()
