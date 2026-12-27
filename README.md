# Postify (auto-poster)

Schedule posts once and they publish by themselves to Instagram, Facebook and Threads (LinkedIn and YouTube are planned). Captions and hashtags can be written by AI. Publishing runs in the cloud (GitHub Actions), so your PC does not need to be on at posting time.

## Set up everything in one go

1. Double-click **`Setup.bat`** (or run `powershell -ExecutionPolicy Bypass -File setup.ps1`).
2. It checks and installs Python, Git and the GitHub CLI (using winget), installs the Python packages, signs you in to GitHub (a browser window opens), connects this folder to the repo, creates the `Inbox`, `queue`, `posted` and `failed` folders, offers to start the dashboard with Windows, and tells you which credentials are still missing.
3. The dashboard opens at http://127.0.0.1:8765. Follow the **Setup guide** tab for the Meta credentials. Steps that are already satisfied are ticked automatically.

You can run `Setup.bat` again at any time. It is safe to repeat.

Before the first run, ask the repo owner to add your GitHub account under repo Settings, Collaborators, and accept the invite.

## What needs to be running

| Task | PC and dashboard must be on? |
|---|---|
| Publishing at the scheduled time | **No.** It runs in the cloud, as long as the post has already reached GitHub. |
| Getting a new or edited post to GitHub ("Synced with GitHub" in the top bar) | **Yes**, the dashboard must be running. It sends changes automatically a few seconds after you make them. |
| The **Inbox** folder (drop files and they schedule themselves) | **Yes.** The dashboard watches the folder. |
| Starting the publisher exactly on time | **Helps.** While the dashboard runs, it starts the cloud publisher the moment a post is due. Otherwise the 5-minute cloud timer (cron-job.org or GitHub's own) does it, up to a few minutes later. |

So: schedule while the dashboard is open, wait for **Synced with GitHub**, and then you can close the dashboard or switch the PC off. Everything already synced still publishes. To avoid ever having to think about it, turn on **Settings, Start this dashboard when Windows starts**.

## Daily use

- **New post** (sidebar): drop images or a video, choose platforms and a time, add a caption or press **Generate with AI**, then **Schedule post**.
  1 image is a photo, 2 to 10 images are a carousel, 1 video is a Reel.
- **Create**: type one topic and choose image, carousel (with the number of slides) or Reel. With **Complete post: words, photos and files** on, the post is made in one go: Claude writes the words, your own photos are used where they fit, Cloudflare makes the missing ones when it is connected, and the finished files are ready to check. **Complete all posts** does the same for every unfinished post of the brand, and **Stop after this post** ends it early. Nothing is published until you approve a post. In **Edit brand** you can list the **Real facts** Postify may use; it takes numbers and promises only from there.
- **Inbox folder** (Schedule page, **Open folder**): drop files in and they are scheduled for you. Inside it are two folders, and a READ ME file explains them to anyone using the folder:
    - **`1 - Single posts`**: drop photos or videos. Every file becomes its own post. 10 photos give 10 posts, one after another.
    - **`2 - Carousels`**: make a new folder for each carousel and put 2 to 10 photos in it. Each folder is one swipeable post.
    - The AI writes the captions and hashtags, and each post takes the next free daily time (default 09:00, 13:00, 18:00, set in Settings).
    - Your own words or time (optional): put a text file with the same name next to a file (`photo.jpg` and `photo.txt`), or `caption.txt`, `hashtags.txt` and `time.txt` (for example `2026-12-10 18:30`) inside a carousel folder.
    - **Google Drive:** install Google Drive for desktop, then add your synced folder (for example `G:\My Drive\Postify Inbox`) under Settings, Inbox folder, Extra folders to watch. The same two folders and the READ ME are created there, so anyone with access to that Drive folder can just drop files in. This works while the dashboard is running on your PC.
- **Activity**: a live view of everything in motion. It shows where every post is on its way (found, caption, scheduled, on GitHub, published), the folders being watched (including Google Drive), whether changes have reached GitHub, when the cloud publisher last ran, and a log of recent events with the reason for any problem. Each section can be collapsed, and long lists show the latest few with a **Show all** button. Under **Watched folders** you can add more folders to watch: press **Browse** to pick one in a normal Windows window, or paste a path (for example another Google Drive folder). Each added folder gets the same `1 - Single posts` and `2 - Carousels` folders, and you can stop watching it with the x button. Your files are never deleted when you stop watching.
- **Schedule / Calendar**: click any post to edit its time or caption, or delete it.
- **Posted / Failed**: published posts, and posts that failed with the reason and a **Retry** button (retry repeats only the platforms that failed).

## Important facts

- The repo must stay **public**. Meta and Threads download your media from GitHub's public links. Media is deleted from the repo right after posting.
- Credentials are stored only as encrypted **GitHub secrets**: `META_ACCESS_TOKEN`, `IG_USER_ID`, `FB_PAGE_ID`, `THREADS_ACCESS_TOKEN`, `THREADS_USER_ID`. Never as files, and never share them in chat.
- Threads tokens last 60 days. Save a GitHub token as the secret `GH_ADMIN_TOKEN` (permission: Secrets, Read and write) so it renews itself.
- Timing: GitHub's own 5-minute timer is unreliable on new repos. Set up the backup timer at cron-job.org (see Setup guide, step 10).
- Times are in Indian time (IST) unless you change the timezone in Settings.

## Files

| File | What it is |
|---|---|
| `Setup.bat` / `setup.ps1` | One-click setup |
| `Open Dashboard.bat` | Opens the dashboard (starts the server if needed) |
| `app.py`, `ui.html`, `guide.js` | The dashboard |
| `poster.py`, `.github/workflows/post.yml` | The cloud publisher |
| `config.json` | Settings (no secrets) |
| `Inbox/` | Drop zone, local only |
| `queue/`, `posted/`, `failed/` | Posts waiting, published, and failed |
| `status.json` | Latest connection health report (values hidden) |
| `studio.py`, `studio/` | Create: one topic becomes a complete image, carousel or Reel (words, photos, files). `design.js` holds the layouts, `render.mjs` makes the files (needs Node.js, ffmpeg and Chrome, Edge or Brave), Claude Code writes the words and chooses your photos, Cloudflare (optional) makes the missing ones |
| `studio_data/` | Brands, photos and drafts. Stays on this PC (ignored by Git); a post reaches GitHub only when it is approved |
| `docs/` | Privacy policy and terms drafts for platform applications |

## Commands (optional)

    python app.py                    start the dashboard
    python poster.py list            show the queue
    python poster.py once --dry-run  test the publisher without posting
    python poster.py verify          check the saved credentials
