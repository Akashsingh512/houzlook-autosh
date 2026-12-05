# Meta Auto-Poster (GitHub Actions, same method as Gyan Ki Baat)

Add a post: make a folder in `queue/` named `YYYY-MM-DD_HHMM_name` (IST, 24h):
    caption.txt, hashtags.txt (optional), then 1 image = photo, 2-10 images = carousel, 1 video = Reel.
Then run `powershell -File push_queue.ps1`. GitHub Actions posts it at that time to Instagram + Facebook Page,
moves it to `posted/` (media deleted) or `failed/` (with error.txt). Repo must be PUBLIC (Meta fetches raw.githubusercontent.com URLs).

Secrets (repo Settings > Secrets > Actions): META_ACCESS_TOKEN (Page token), IG_USER_ID, FB_PAGE_ID.
Backup trigger: cron-job.org -> workflow_dispatch on post.yml (GitHub's own cron can be late).
Always `git pull` before editing (Actions commits state back).

## Dashboard
Double-click `Open Dashboard.bat` (or `python app.py`) -> http://127.0.0.1:8765
Add posts, edit times/captions, see Scheduled / Posted / Failed, calendar view, and "Send to GitHub".
