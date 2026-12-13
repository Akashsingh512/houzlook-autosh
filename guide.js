// Setup guide shown in the dashboard "Guide" tab. Plain data + one render function.
const REPO = () => (S && S.settings && S.settings.repo) || 'Akashsingh512/houzlook-autosh';
const L = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t || u}</a>`;
const CP = (t, label = 'Copy') => `<button class="btn sec cp" data-t="${String(t).replace(/"/g, '&quot;')}">${label}</button>`;

const GUIDE = () => [
 {id:'need', auto:'ready', title:'0 · What you need before starting', html:`
  <p>Everything below is free. Have these ready:</p>
  <ul>
   <li>A <b>Windows PC</b> (only used to add/schedule posts — posting itself happens in the cloud, the PC can be off).</li>
   <li>A <b>Facebook Page</b> (e.g. Houzlook) and an <b>Instagram account</b>.</li>
   <li>A <b>Facebook profile that is an admin of that Page</b> (Full control).</li>
   <li>A <b>Meta Business Portfolio</b> at ${L('https://business.facebook.com')} that owns the Page. Needed for a token that never expires.</li>
   <li><b>A second admin</b> in that Business Portfolio. Meta requires another admin to approve the first system-user token.</li>
   <li>A <b>GitHub account</b> that has access to the repo <b>${REPO()}</b>.</li>
  </ul>
  <p class="muted">Never share tokens in chats or screenshots. Anyone with the token can post as your Page.</p>`},

 {id:'pc', auto:'pc', title:'1 · Prepare this PC (one time)', html:`
  <ol>
   <li>Install <b>Python 3.10 or newer</b> from ${L('https://www.python.org/downloads/')}. On the first screen tick <b>“Add python.exe to PATH”</b>.</li>
   <li>Install <b>Git</b>: ${L('https://git-scm.com/download/win')} (all defaults are fine).</li>
   <li>Install the <b>GitHub CLI</b>: ${L('https://cli.github.com')} (default options).</li>
   <li>Open <b>PowerShell</b> and run these one by one:<br>
     <code>pip install requests tzdata</code> ${CP('pip install requests tzdata')}<br>
     <code>gh auth login</code> ${CP('gh auth login')} — choose GitHub.com → HTTPS → “Login with a web browser”, then sign in.</li>
   <li>Close and re-open PowerShell, then check: <code>python --version</code>, <code>git --version</code>, <code>gh auth status</code> — all three must print something without errors.</li>
  </ol>`},

 {id:'github', auto:'github', title:'2 · GitHub (uses the shared repo — nothing to create)', html:`
  <p>The whole project lives in <b>${REPO()}</b>. You do <b>not</b> make a new repo.</p>
  <ol>
   <li>Ask the repo owner to add your GitHub account: repo → <b>Settings → Collaborators → Add people</b> (Write access). Accept the e-mail invitation.</li>
   <li>Get the project onto this PC: <code>gh repo clone ${REPO()}</code> ${CP('gh repo clone ' + REPO())}</li>
   <li>Open the project folder and double-click <b>Open Dashboard.bat</b>. The dashboard opens at <code>http://127.0.0.1:8765</code>.</li>
   <li>Go to <b>Settings</b>. The <b>GitHub</b> card must show <b>Connected</b> and <b>${REPO()}</b>. This step is detected automatically.</li>
  </ol>
  <p class="muted"><b>Why is the repo public?</b> Meta downloads your photos/videos from GitHub's public link. Media is deleted from the repo right after it is posted, but until then anyone with the link could see it — don't queue anything confidential far in advance.</p>
  <p class="muted"><b>Where do the secrets live?</b> Token and IDs are stored as encrypted GitHub “Actions secrets” (repo → Settings → Secrets and variables → Actions). Not on this PC, not in any file.</p>`},

 {id:'ig', auto:'ig', title:'3 · Make Instagram ready (Business/Creator + linked to the Page)', html:`
  <ol>
   <li>Instagram app → <b>Settings → Account type and tools → Switch to professional account</b> → choose <b>Business</b> (or Creator). A personal account cannot be posted to by the API.</li>
   <li>Link it to the Facebook Page: on Facebook open the <b>Page → Settings → Linked accounts → Instagram → Connect</b> and log in. (Or Instagram → Settings → Account Center → add the Page.)</li>
   <li>Check: on the Page, <b>Settings → Linked accounts</b> shows your Instagram handle.</li>
  </ol>`},

 {id:'bm', auto:'portfolio', title:'4 · Put the Page and Instagram inside your Business Portfolio', html:`
  <ol>
   <li>Go to ${L('https://business.facebook.com/latest/settings')} and pick your Business Portfolio (top-left).</li>
   <li><b>Accounts → Pages → Add</b>. Choose <b>“Add a Page”</b> (if you own it) and pick the Page. Make sure you (and later the system user) have <b>Full control</b>.</li>
   <li><b>Accounts → Instagram accounts → Add</b> and connect the Instagram account.</li>
   <li>Write down the two IDs shown in these lists (click the item):
     <b>Page ID</b> and <b>Instagram account ID</b>. Alternative for the Page ID: Page → <b>About → Page transparency</b>.</li>
  </ol>
  <p class="muted">In this project: Page ID <code>209263659250965</code> (Houzlook), Instagram ID <code>17841403159248378</code> (@houzlook). New users with the same Page can reuse these.</p>`},

 {id:'app', auto:'app', title:'5 · Create the Meta app (or use the existing “app to post”)', html:`
  <p>The shared app already exists: <b>app to post</b>, App ID <code>4180203598778868</code>. If you use it, ask its owner to give you a role (App roles → Add people → Admin/Developer) and skip to step 6.</p>
  <p>To make your own:</p>
  <ol>
   <li>Open ${L('https://developers.facebook.com/apps')} → <b>Create App</b>. Pick the <b>Business</b> type (or “Other → Business”), give it a name and choose your Business Portfolio.</li>
   <li>Open the app → <b>Use cases → Add use case</b>. Add the one for <b>Pages</b> (“Manage everything on your Page”) and the one for <b>Instagram</b> (“Manage messaging & content on Instagram”). Menu names change from time to time — what matters is that these permissions become available:
     <code>pages_show_list</code>, <code>pages_manage_posts</code>, <code>pages_read_engagement</code>, <code>instagram_basic</code>, <code>instagram_content_publish</code>.</li>
   <li>In <b>Customize</b> of each use case make sure those five permissions are added/enabled.</li>
   <li>Leave the app in <b>Development</b> mode. Because you own the Page and Instagram, <b>no App Review is needed</b>.</li>
   <li>Link the app to the Business: business.facebook.com → <b>Settings → Accounts → Apps → Add</b> → your App ID.</li>
  </ol>`},

 {id:'sys', auto:'token', title:'6 · Create the System User and the never-expiring token', html:`
  <p>A normal token dies in 1 hour or 60 days. A <b>System User</b> token can be set to <b>Never</b> expire — best for an auto-poster.</p>
  <ol>
   <li>business.facebook.com → <b>Settings → Users → System users → Add</b>. Name it e.g. <code>SocialPoster</code>, role <b>Admin</b>.</li>
   <li>Select it → <b>Add assets</b>:
     <ul><li><b>Pages</b> → your Page → toggle <b>Full control</b>.</li><li><b>Instagram accounts</b> → your account → Full control.</li><li><b>Apps</b> → your app → Full control.</li></ul></li>
   <li>Click <b>Generate token</b>. Pick the app, set expiration to <b>Never</b>, tick all five permissions:<br>
     <code>pages_show_list</code> <code>pages_manage_posts</code> <code>pages_read_engagement</code> <code>instagram_basic</code> <code>instagram_content_publish</code> ${CP('pages_show_list,pages_manage_posts,pages_read_engagement,instagram_basic,instagram_content_publish', 'Copy all')}</li>
   <li><b>Approval:</b> Meta says “this request must be approved by another admin”. Click <b>Copy link to share this request</b> and send it to the second admin. They open it and approve (the request expires in 7 days). Make only <b>one</b> request — cancel duplicates.</li>
   <li>After approval go back to <b>System users → SocialPoster → Generate token</b> again. The token is shown <b>once</b> — copy it straight away.</li>
  </ol>
  <p class="muted">Lost it? Just generate a new one and save it again in step 7. Old tokens can be revoked under the system user.</p>`},

 {id:'save', auto:'secrets', title:'7 · Save the token and IDs in the dashboard', html:`
  <ol>
   <li>Dashboard → <b>Settings</b> → scroll to <b>Or enter credentials manually</b>.</li>
   <li>Paste the <b>token</b>, the <b>Instagram user ID</b> and the <b>Facebook Page ID</b> → click <b>Verify and save</b>.</li>
   <li>You should see your Page name and <b>@instagram-handle</b> plus “Saved to GitHub secrets”, and the Token, Instagram ID and Page ID badges all showing “saved”. This step turns green here automatically.</li>
  </ol>
  <p class="muted">The dashboard first asks Meta whether the values work; if Meta says no, nothing is saved and you see Meta's error message.<br>
  Using a short-lived token from Graph API Explorer instead? Use “Find my Pages” (Settings) with your <b>App secret</b> (developers.facebook.com → app → Settings → Basic) so it is converted to a long-lasting one.</p>`},

 {id:'test', auto:'posted', title:'8 · Send a first test post', html:`
  <ol>
   <li>Dashboard → <b>New post</b> (top of the left sidebar). Drop one JPG image, give a title, set the time <b>10 minutes from now</b>, write a short caption, click <b>Schedule post</b>.</li>
   <li>It is sent to GitHub by itself a few seconds later. The top bar shows <b>Sending to GitHub...</b> and then <b>Synced with GitHub</b>. (If you turned automatic sending off in Settings, click <b>Send now</b>.)</li>
   <li>Open ${L('https://github.com/' + REPO() + '/actions', 'the Actions tab')} — a run called <b>post</b> appears every few minutes. A green tick = OK.</li>
   <li>At the scheduled time (±5 min) the post appears on Instagram and the Page. The folder then moves to the <b>Posted</b> tab.</li>
   <li>If it lands in <b>Failed</b>, open it in the dashboard — the red box shows Meta's reason (see Troubleshooting below).</li>
  </ol>`},

 {id:'daily', auto:'used', title:'9 · Daily use: how to schedule posts', html:`
  <ol>
   <li><b>New post</b> → drop files → title, date/time (IST), caption, hashtags → <b>Schedule post</b>.</li>
   <li>Wait for <b>Synced with GitHub</b> in the top bar. Sending is automatic, and it is what lets the cloud publisher see your post.</li>
   <li>Open <b>Activity</b> to watch uploads and syncing live: each post moves through Found, Caption, Scheduled, On GitHub and Published, and the log explains any problem. On that page you can also add more folders to watch (Browse, or paste a path).</li>
   <li>Watch <b>Schedule</b> and <b>Calendar</b> for what is coming. Click any post to open it: you can change the time and caption, or delete it (changes are sent to GitHub automatically). The top bar tells you when something is still waiting to send.</li>
  </ol>
  <table class="gt"><tr><th>You add</th><th>It posts as</th></tr>
   <tr><td>1 image</td><td>Photo (Instagram + Facebook)</td></tr>
   <tr><td>2–10 images</td><td>Carousel (order = file order you added)</td></tr>
   <tr><td>1 video</td><td>Reel (Instagram) + video (Facebook)</td></tr></table>
  <p><b>Skip the form: use the Inbox folder.</b> On the Schedule page click <b>Open folder</b>. Inside are two folders:</p>
  <ul>
   <li><b>1 - Single posts</b>: drop photos or videos. <b>Every file becomes its own post</b>, so 10 photos give 10 posts.</li>
   <li><b>2 - Carousels</b>: make a <b>new folder for each carousel</b> and put 2 to 10 photos in it. Each folder becomes one swipeable post.</li>
   <li>The dashboard writes the caption and hashtags with AI and gives each post the next free daily time (set in Settings, for example 09:00, 13:00, 18:00).</li>
   <li>Your own caption or time (optional): a text file with the same name next to a file (<code>photo.jpg</code> and <code>photo.txt</code>), or <code>caption.txt</code>, <code>hashtags.txt</code> and <code>time.txt</code> (like <code>2026-12-10 18:30</code>) inside a carousel folder.</li>
   <li>Finished files move to <code>Inbox/Processed</code>, so nothing is lost or scheduled twice.</li>
   <li><b>Google Drive:</b> install Google Drive for desktop and add your synced folder under Settings, Inbox folder, Extra folders to watch. The same two folders appear there.</li>
   <li>This only works while the dashboard is running. Turn on <b>Start this dashboard when Windows starts</b> in Settings.</li>
  </ul>
  <p><b>Media rules that avoid failures</b></p>
  <ul>
   <li><b>Photos:</b> use <b>JPG</b>. Instagram officially supports JPEG only; PNG may be rejected. Under 8 MB. Best size 1080x1350 (4:5) or 1080x1080.</li>
   <li><b>Carousel:</b> 2–10 images, all the same shape (Instagram crops all to the first one).</li>
   <li><b>Reels:</b> MP4 (H.264 video + AAC audio), vertical 9:16 (1080x1920), 3–90 sec is safest. <b>File must be under 100 MB</b> (GitHub's limit) — compress in CapCut/HandBrake if bigger.</li>
   <li><b>Caption:</b> max 2,200 characters, max 30 hashtags. Leave hashtags empty to use your saved defaults.</li>
   <li><b>Time:</b> always Indian time (IST). Instagram allows ~100 API posts per 24 h per account.</li>
   <li><b>Lateness:</b> if a post is more than your “max lateness” (default 120 min) overdue, it is skipped and moved to Failed rather than posting at a wrong time.</li>
  </ul>`},

 {id:'cron', auto:'cron', title:'10 · Make timing reliable (optional but recommended): cron-job.org', html:`
  <p>GitHub's own 5-minute timer is sometimes late or skipped on new repos. A free external timer calls the workflow for you.</p>
  <ol>
   <li>On GitHub: <b>profile picture → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token</b>. Repository access: <b>only ${REPO()}</b>. Permission: <b>Actions → Read and write</b>. Pick the longest expiry and note the date. Copy the token.</li>
   <li>Create a free account at ${L('https://cron-job.org')} → <b>Create cronjob</b>.</li>
   <li><b>URL:</b> <code>https://api.github.com/repos/${REPO()}/actions/workflows/post.yml/dispatches</code> ${CP('https://api.github.com/repos/' + REPO() + '/actions/workflows/post.yml/dispatches')}</li>
   <li><b>Schedule:</b> every 5 minutes. <b>Time zone:</b> Asia/Kolkata.</li>
   <li><b>Advanced:</b> Request method <b>POST</b>. Request body: <code>{"ref":"main"}</code> ${CP('{"ref":"main"}')}<br>
     Headers: <code>Accept: application/vnd.github+json</code>, <code>Authorization: Bearer YOUR_GITHUB_TOKEN</code>, <code>X-GitHub-Api-Version: 2022-11-28</code>, <code>Content-Type: application/json</code></li>
   <li>Click <b>Test run</b> — response <b>204</b> = success. Then Save.</li>
  </ol>
  <p class="muted">Set a calendar reminder before the GitHub token expiry, otherwise the backup timer silently stops.</p>`},

 {id:'threads', auto:'threads', title:'11 · Connect Threads', html:`
  <p>Threads uses the same Meta app, and there is no approval wait.</p>
  <ol>
   <li>Sign in to the <b>Threads</b> app with the Instagram account to create your Threads profile.</li>
   <li>developers.facebook.com → your app → <b>Use cases → Add use case → Access the Threads API</b>. In <b>Customize</b> turn on <code>threads_basic</code> and <code>threads_content_publish</code>.</li>
   <li>Add your Threads account as a <b>Threads Tester</b> and accept the invite inside the Threads app (Settings → Account → Website permissions).</li>
   <li>In the use case, use the <b>User Token Generator</b> and copy the token.</li>
   <li>Dashboard → <b>Settings → Connect Threads</b> → paste the token and your app secret → <b>Verify and save</b>.</li>
  </ol>
  <p class="muted">Threads tokens last 60 days. To renew automatically, save a GitHub fine-grained token (this repo only, permission “Secrets: Read and write”) as the repository secret <code>GH_ADMIN_TOKEN</code>.</p>`},

 {id:'linkedin', auto:'linkedin', title:'12 · LinkedIn company Page (needs LinkedIn approval)', html:`
  <p>Company-Page posting needs LinkedIn's <b>Community Management API</b>, which LinkedIn reviews by hand (days to weeks), so apply early.</p>
  <ol>
   <li>You must be a <b>Super admin</b> of the company Page.</li>
   <li>linkedin.com/developers/apps → <b>Create app</b>. Pick the company Page, add the privacy policy URL and the logo. Open the verification link as the Page admin and click <b>Verify</b>.</li>
   <li><b>Make this app only for the company Page.</b> LinkedIn only allows the Community Management API on an app that has <b>no other product</b>. Do not add “Share on LinkedIn” or “Sign In with LinkedIn” here. If the button is grey with “must be the only product”, create a new separate app.</li>
   <li>App → <b>Products</b> → <b>Community Management API</b> → <b>Access request form</b>. If no form link shows, refresh the page. Fill every field (use case: scheduling our own marketing content to our own Page, used only by our team) and submit.</li>
   <li>Watch your business email. LinkedIn sends an <b>email verification from Microsoft Vetting Services</b>, may ask for company documents, and emails you the decision. Answer quickly, because this review can take days to weeks.</li>
   <li>When approved, in the app's <b>Auth</b> tab add the redirect URL <code>http://127.0.0.1:8765/oauth/linkedin</code>. Then open <b>Settings → Connect LinkedIn</b>, fill Client ID, Client secret and Company Page ID, and press <b>Sign in with LinkedIn</b>. The token is saved by itself (about every 60 days you sign in again). This step is ticked automatically.</li>
  </ol>
  <p class="muted"><b>Personal profile instead?</b> “Share on LinkedIn” posts to a personal profile only (not the company Page) and is instant, but it must live in a different app from the Page app.</p>`},

 {id:'youtube', auto:'youtube', title:'13 · YouTube (needs Google audit to publish publicly)', html:`
  <p>New Google API projects can only upload <b>private</b> videos until Google audits them.</p>
  <ol>
   <li>console.cloud.google.com → pick or create a project → <b>APIs &amp; Services → Library</b> → enable <b>YouTube Data API v3</b>.</li>
   <li><b>Google Auth Platform → Branding</b>: app name, support email, home page, <b>privacy policy link</b>, authorised domain, developer email. Save. (Without this, <b>Publish app</b> stays grey.)</li>
   <li><b>Audience</b>: user type <b>External</b>. Add every Google account that may sign in under <b>Test users</b>. Click <b>Publish app</b> so the sign-in does not expire every 7 days.</li>
   <li><b>Data Access → Add or remove scopes</b>: tick <code>https://www.googleapis.com/auth/youtube.upload</code>. It is a “sensitive” scope, so Google asks <b>how it is used</b>: say it uploads our own marketing videos to our own channel. A demo-video link (an unlisted YouTube screen recording, not the channel page) is only needed if you submit for verification.</li>
   <li><b>Clients → Create client</b>: type <b>Web application</b> (not Desktop), redirect URI exactly <code>http://127.0.0.1:8765/oauth/youtube</code>, then <b>Create</b>. Copy the Client ID and Client secret. A new client can take 5 minutes to a few hours to start working.</li>
   <li>Dashboard → <b>Settings → Connect YouTube</b> → paste Client ID and Client secret → <b>Sign in with Google</b>. Sign in with the Google account that <b>owns or manages the YouTube channel</b> (and, while testing, is a listed test user). If asked, pick the right channel. On “Google hasn't verified this app” click <b>Advanced → Go to … (unsafe)</b>: that is normal for your own app.</li>
   <li><b>Videos only.</b> YouTube posts need a video. Images and carousels are skipped for YouTube and still go to the other platforms.</li>
   <li><b>Public or private?</b> New API projects can only upload <b>private</b> videos until Google audits them. Until then, press Publish in YouTube Studio. To lift this, apply with the YouTube API Services Audit and Quota Extension form: support.google.com/youtube/contact/yt_api_form</li>
  </ol>`},

 {id:'trouble', ref:true, title:'14 · Troubleshooting', html:`
  <table class="gt">
   <tr><th>Problem</th><th>What it means / fix</th></tr>
   <tr><td>YouTube or LinkedIn sign-in says <b>redirect_uri_mismatch</b> / “does not match”</td><td>The redirect URL saved at Google or LinkedIn is not exactly <code>http://127.0.0.1:8765/oauth/youtube</code> (or <code>/oauth/linkedin</code>). Look for a missing letter, a trailing space, or https instead of http.</td></tr>
   <tr><td>LinkedIn sign-in says <b>scope is not valid</b></td><td>LinkedIn has not approved the Community Management API for that app yet. The Auth tab must list <code>w_organization_social</code> first.</td></tr>
   <tr><td>LinkedIn button “Request access” is grey, “must be the only product”</td><td>That app already has another product. Create a new app used only for the company Page.</td></tr>
   <tr><td>Google says <b>no refresh token</b></td><td>Remove the app at myaccount.google.com/permissions and sign in again.</td></tr>
   <tr><td>The same post appeared twice</td><td>Fixed: runs now start from the latest saved state. If you see it again, check the Actions tab for two runs started at the same minute.</td></tr>
   <tr><td>Google Drive folder is not picked up</td><td>Windows can change the Drive letter (E:, G:). The dashboard now finds it on any letter, but the folder must exist and Google Drive for desktop must be running.</td></tr>
   <tr><td>The GitHub card in Settings shows an error or “Loading…”</td><td>The dashboard is an old copy. Close its black window and double-click <b>Open Dashboard.bat</b> again.</td></tr>
   <tr><td>“GitHub CLI isn't signed in”</td><td>Run <code>gh auth login</code> in PowerShell, then refresh the page.</td></tr>
   <tr><td>Verify and save: “Invalid OAuth access token”</td><td>Token copied wrongly (extra space/missing end) or revoked. Generate/copy again.</td></tr>
   <tr><td>“Missing permission” / error #200 / #10</td><td>Token lacks one of the 5 permissions, or the system user lacks Full control on the Page / Instagram. Re-check step 6 assets and permissions, generate a new token.</td></tr>
   <tr><td>Page list is empty (“Find my Pages”)</td><td>That Facebook profile is not an admin of the Page. Use the System User route (step 6) or add the profile under Page → Settings → Page access.</td></tr>
   <tr><td>Token says “expired” / error 190</td><td>It was a short-lived token. Make a System User token with expiry <b>Never</b>.</td></tr>
   <tr><td>Failed: “Media not public yet”</td><td>The post had not reached GitHub yet (check the top bar says <b>Synced with GitHub</b>), or the repo is private. Repo must be public. Retry from the Failed tab.</td></tr>
   <tr><td>Failed: “Instagram processing failed”</td><td>Video/photo format not accepted. Use JPG; Reels as H.264 MP4 under 100 MB; re-export and retry.</td></tr>
   <tr><td>Failed: “Only photos/videos…” or aspect-ratio error</td><td>Crop the image to between 4:5 and 1.91:1; videos 9:16 recommended.</td></tr>
   <tr><td>Post didn't go out, nothing in Failed</td><td>Not synced to GitHub yet, or Actions hasn't run yet. Check the top bar, click <b>Send now</b>, look at the Actions tab, and set up step 10.</td></tr>
   <tr><td>Posted twice</td><td>Make sure no older scheduler (another PC task or workflow) uses the same Page.</td></tr>
   <tr><td>Send to GitHub says “rejected / not up to date”</td><td>GitHub updated state in the meantime — just click <b>Send now</b> again (it pulls first).</td></tr>
   <tr><td>File too large when pushing</td><td>GitHub blocks files over 100 MB. Compress the video.</td></tr>
  </table>`},

 {id:'maint', ref:true, title:'15 · Keeping it running (maintenance)', html:`
  <ul>
   <li><b>System User token:</b> never expires, but stops working if the system user loses its assets or is deleted. If posts suddenly fail with permission errors, regenerate it (step 6) and save it again (step 7).</li>
   <li><b>GitHub token for cron-job.org:</b> expires on the date you chose — renew before then.</li>
   <li><b>Keep the dashboard running</b> (it can sit minimised). It sends your changes and watches the Inbox folder. In Settings, turn on <b>Start this dashboard when Windows starts</b> so it survives restarts.</li>
   <li><b>Delete test posts</b> before connecting real tokens so a dummy doesn't go live.</li>
   <li><b>Logs:</b> repo → Actions → latest <b>post</b> run → <b>Post due items</b> step, or <code>log.txt</code> in the repo.</li>
   <li><b>Security:</b> never paste tokens in chats, screenshots or files. If one leaks, revoke it in Business Settings and generate a new one.</li>
  </ul>`}
];

const gKey = 'guide_done';
const gDone = () => JSON.parse(localStorage.getItem(gKey) || '{}');

async function renderGuide() {
  const get = async p => { try { return await api(p); } catch (e) { return null; } };
  const [gh, conn, gs] = await Promise.all([get('/api/github'), get('/api/connection'), get('/api/guide_status')]);
  const st = (conn && conn.status) || null, sec = (gh && gh.secrets) || {};
  const queue = (S && S.queue) || [], posted = (S && S.posted) || [];
  const tokenOk = !!(st && st.token && st.token.valid && !(st.token.missing_scopes || []).length);
  const r = (ok, why) => ({ ok: !!ok, why });
  const A = {
    pc: r(gs && gs.git && gs.gh && gs.gh_login, gs && gs.gh_login ? `Git, GitHub CLI and Python found; signed in to GitHub as ${gs.gh_login}` : 'Git or the GitHub CLI is missing or not signed in'),
    github: r(gh && gh.connected, gh && gh.connected ? `Connected to ${gh.repo}` : 'Not connected yet'),
    ig: r(st && st.instagram && st.instagram.username, st && st.instagram && st.instagram.username ? `Instagram @${st.instagram.username} is reachable` : 'Instagram account not detected yet'),
    portfolio: r(st && st.page && st.page.name && st.instagram && st.instagram.username, st && st.page && st.page.name ? `Page “${st.page.name}” and its Instagram account are reachable by the saved token` : 'Page and Instagram not reachable yet'),
    app: r(tokenOk, tokenOk ? 'A Meta app token is valid with all required permissions' : 'No valid token detected yet'),
    token: r(tokenOk && st.token.expires === 'never', tokenOk && st.token.expires === 'never' ? `Never-expiring ${(st.token.type || '').toLowerCase()} token is saved` : 'No never-expiring token detected yet'),
    secrets: r(['META_ACCESS_TOKEN', 'IG_USER_ID', 'FB_PAGE_ID'].every(k => sec[k]), 'Token, Instagram ID and Page ID are saved as GitHub secrets'),
    posted: r(posted.length > 0, posted.length ? `${posted.length} post(s) published so far` : 'No post published yet'),
    used: r(queue.length + posted.length > 0, queue.length + posted.length ? `${queue.length} scheduled and ${posted.length} published` : 'Nothing scheduled yet'),
    cron: r(gs && gs.runs_hour >= 6, gs && gs.runs_hour != null ? `${gs.runs_hour} cloud runs in the last hour (about 12 means the 5-minute timer is reliable)` : 'Could not read the run history'),
    threads: r(sec.THREADS_ACCESS_TOKEN && sec.THREADS_USER_ID, 'Threads token and user ID are saved'),
    linkedin: r(sec.LINKEDIN_ACCESS_TOKEN, 'LinkedIn connection is saved'),
    youtube: r(sec.YOUTUBE_REFRESH_TOKEN, 'YouTube connection is saved'),
  };
  A.ready = r(A.github.ok && A.secrets.ok && tokenOk, 'GitHub is connected, credentials are saved and the token is healthy');
  const done = gDone(), steps = GUIDE();
  const sOf = s => s.auto ? A[s.auto] : null;
  const isDone = s => !s.ref && ((sOf(s) && sOf(s).ok) || done[s.id]);
  const counted = steps.filter(s => !s.ref), n = counted.filter(isDone).length;
  const firstOpen = steps.findIndex(s => !s.ref && !isDone(s));
  $('#main').innerHTML = `
   <div class="card"><b>Setup guide</b> · ${n} of ${counted.length} steps done
    <div class="prog"><div style="width:${Math.round(n / counted.length * 100)}%"></div></div>
    <p class="muted" style="margin-bottom:0">Steps are ticked automatically when your setup already satisfies them. Tick the rest yourself. Click a step to open it.</p></div>` +
   steps.map((s, i) => {
     const a = sOf(s), auto = a && a.ok;
     const tag = s.ref ? '<span class="badge">Reference</span>'
       : auto ? `<span class="badge b-posted">Done, detected</span>`
       : a ? `<span class="badge">Not detected yet</span>` : '';
     return `<details class="card gstep" ${i === firstOpen ? 'open' : ''}>
     <summary>${s.ref ? '' : `<input type="checkbox" ${isDone(s) ? 'checked' : ''} ${auto ? 'disabled' : ''} data-gid="${s.id}">`}
      <b>${s.title}</b> ${tag}</summary>
     <div class="gbody">${a ? `<div class="note ${auto ? 'okk' : ''}" style="margin-bottom:12px"><span>${a.why}</span></div>` : ''}${s.html}</div></details>`;
  }).join('');
  document.querySelectorAll('[data-gid]').forEach(c => c.onclick = e => {
    e.stopPropagation(); const d = gDone(); d[c.dataset.gid] = c.checked; localStorage.setItem(gKey, JSON.stringify(d)); renderGuide();
  });
}
document.addEventListener('click', e => {
  const b = e.target.closest('.cp'); if (!b) return;
  navigator.clipboard.writeText(b.dataset.t); const o = b.textContent; b.textContent = 'Copied'; setTimeout(() => b.textContent = o, 1500);
});
