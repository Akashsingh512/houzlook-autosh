/* extras.js: Pinterest, Tumblr, Bluesky, Flickr and Reddit connection cards, the manual "share kit" for
   platforms without an API, and the email Newsletter builder. Loaded by ui.html; uses its helpers ($, api, ic, esc, toast, S). */

/* ---------- platform connection cards ---------- */
const XREDIR = k => `http://${k === 'pinterest' ? 'localhost' : '127.0.0.1'}:8765/oauth/${k}`;   // same as oauth_redirect in app.py
const XPL = {
  pinterest: {title: 'Connect Pinterest', signin: 'Sign in with Pinterest',
    sub: 'Every pin links back to your website, so it brings visitors for months. Needs a Pinterest business account.',
    fields: [['client_id', 'App ID', 'text'], ['client_secret', 'App secret (shown once Pinterest approves trial access)', 'password'], ['board', 'Board name or ID (optional, a new "Houzlook Interiors" board is made if you have none)', 'text'],
      ['token', 'Or paste an access token (from Generate token on the app page)', 'password'], ['env', 'Token environment', 'select', [['production', 'Production'], ['sandbox', 'Sandbox (test only, pins are not public)']]]],
    steps: ['Go to <b>developers.pinterest.com</b>, My apps, Connect app.', `In the app, add this redirect URI: <span class="mono">${XREDIR('pinterest')}</span>`,
      '<b>Best:</b> paste the App ID and App secret and press Sign in. This stays signed in for about 60 days.', '<b>While the app secret is not shown yet:</b> press Generate token on the app page, pick the same environment here, paste the token, and press Save pasted values. A pasted token cannot renew itself, so paste a new one when it expires.', 'New apps start on <b>Trial access</b>. If pins fail with an access error, request <b>Standard access</b> on the app page.']},
  tumblr: {title: 'Connect Tumblr', signin: 'Sign in with Tumblr',
    sub: 'Posts photos, carousels and videos to your Tumblr blog, with the hashtags as Tumblr tags.',
    fields: [['client_id', 'OAuth consumer key', 'text'], ['client_secret', 'Secret key', 'password'], ['blog', 'Blog name (optional, your main blog is used)', 'text']],
    steps: ['Go to <b>tumblr.com/oauth/apps</b>, Register application.', `Set the Default callback URL to <span class="mono">${XREDIR('tumblr')}</span>`,
      'Paste the OAuth consumer key and secret here and press Sign in.']},
  bluesky: {title: 'Connect Bluesky', signin: '',
    sub: 'Photo posts with up to 4 images. Images are shrunk under 1 MB automatically. Videos are skipped.',
    fields: [['handle', 'Handle (for example houzlook.bsky.social)', 'text'], ['password', 'App password (not your main password)', 'password']],
    steps: ['In Bluesky, Settings, Privacy and security, <b>App passwords</b>, Add app password.', 'Paste your handle and that app password here, then press Save. It is checked with Bluesky first.']},
  flickr: {title: 'Connect Flickr', signin: 'Sign in with Flickr',
    sub: 'Uploads every photo publicly with title, description, tags and your website link. Google Images indexes Flickr well.',
    fields: [['client_id', 'API key', 'text'], ['client_secret', 'Secret', 'password']],
    steps: ['Go to <b>flickr.com/services/apps/create</b> and get an API key.', `Edit the app's authentication flow and set the Callback URL to <span class="mono">${XREDIR('flickr')}</span>`,
      'Paste the key and secret here and press Sign in.', 'Free Flickr accounts keep at most 1,000 photos.']},
  reddit: {title: 'Connect Reddit', signin: '',
    sub: 'Photo and gallery posts. Leave Subreddit empty to post on your own Reddit profile, which is the safe choice. Most subreddits ban promotion and remove automated posts.',
    fields: [['client_id', 'Client ID (the code under the app name)', 'text'], ['client_secret', 'Secret', 'password'], ['username', 'Reddit username', 'text'],
      ['password', 'Reddit password', 'password'], ['subreddit', 'Subreddit (optional, without r/)', 'text']],
    steps: ['Go to <b>reddit.com/prefs/apps</b>, create another app, type <b>script</b>, redirect URI <span class="mono">http://127.0.0.1:8765</span>.',
      'If Reddit asks you to request API access, submit that form first.', 'Accounts with two-step login cannot be used. Use a separate brand account.', 'Fill everything in and press Save. It signs in once to check.']},
};
const XSTATE = {pinterest: ['PINTEREST_REFRESH_TOKEN', 'PINTEREST_BOARD_ID'], tumblr: ['TUMBLR_TOKEN', 'TUMBLR_BLOG'], bluesky: ['BLUESKY_HANDLE', 'BLUESKY_APP_PASSWORD'],
  flickr: ['FLICKR_TOKEN'], reddit: ['REDDIT_CLIENT_ID', 'REDDIT_PASSWORD']};
const XNOTE = {threads: 'Threads shows the first 500 characters of your caption and one hashtag.',
  pinterest: 'Pinterest uses the first line as the pin title and links the pin to your website.',
  bluesky: 'Bluesky takes up to 4 photos and about 300 characters. Videos are skipped there.',
  reddit: 'Reddit uses the first line as the post title. Videos are skipped there.',
  flickr: 'Flickr uploads each photo separately.', youtube: 'YouTube takes videos only.'};

function xState(k) { const s = (CONN && CONN.secrets) || {};
  if (k === 'pinterest') return (s.PINTEREST_REFRESH_TOKEN || s.PINTEREST_ACCESS_TOKEN) && s.PINTEREST_BOARD_ID ? 'ok' : 'off';
  return (XSTATE[k] || []).every(n => s[n]) ? 'ok' : 'off'; }

function extCardHTML() {
  return `<section class="card" id="extcard"><h3>Postify Helper browser extension</h3>
  <p class="sub">Posts your photos and captions on sites without a posting API (Justdial, Houzz and more) from your own logged-in browser. Works in Chrome, Brave and Edge.</p>
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"><a class="btn" href="/extension.zip" download>${ic('down', 16)}<span>Download extension</span></a>
   <button class="btn sec" onclick="api('/api/open_ext',{})">${ic('folder', 16)}<span>Open extension folder (this PC)</span></button>
   <button class="btn sec" onclick="navigator.clipboard.writeText('chrome://extensions');toast('Copied. Paste it in the address bar.')">${ic('copy', 16)}<span>Copy chrome://extensions</span></button></div>
  <ol class="muted" style="font-size:13px;margin:0 0 0 18px;padding:0">
   <li><b>On this PC:</b> skip the download. Use the <b>extension</b> folder (Open extension folder).</li>
   <li><b>On another PC:</b> download, then right-click the zip, <b>Extract All</b>.</li>
   <li>Open <b>chrome://extensions</b> (Brave: brave://extensions, Edge: edge://extensions) and turn on <b>Developer mode</b>.</li>
   <li>Click <b>Load unpacked</b> and choose the folder (the one with manifest.json inside).</li>
   <li>Pin <b>Postify Helper</b> from the puzzle icon. Click it on Justdial or Houzz to open the panel.</li></ol>
  <p class="sub" style="margin:10px 0 0">Browsers do not let a website install extensions by itself. For one-click "Add to Chrome", the extension has to be published on the Chrome Web Store.</p></section>`;
}

function xCardsHTML() {
  return extCardHTML() + Object.entries(XPL).map(([k, c]) => {
    const st = xState(k);
    return `<section class="card" id="x_${k}"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><h3>${c.title}</h3>${st === 'ok' ? '<span class="pill p-posted">Connected</span>' : '<span class="pill p-failed">Not connected</span>'}</div>
  <p class="sub">${c.sub}</p><ol class="muted" style="font-size:13px;margin:0 0 6px 18px;padding:0">${c.steps.map(s => `<li style="margin:3px 0">${s}</li>`).join('')}</ol>
  ${c.fields.map(([f, l, t, opts]) => `<label for="x_${k}_${f}">${l}</label>` + (t === 'select' ? `<select id="x_${k}_${f}">${opts.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select>` : `<input type="${t}" id="x_${k}_${f}" autocomplete="off" ${st === 'ok' && t === 'password' ? 'placeholder="Saved. Leave empty to keep it."' : ''}>`)).join('')}
  <div id="x_${k}_msg"></div><p>${c.signin ? `<button class="btn" onclick="xSignIn('${k}')">${c.signin}</button> <button class="btn sec" onclick="xSave('${k}')">Save pasted values</button>` : `<button class="btn" onclick="xSave('${k}')">Verify and save</button>`}</p>
  <p class="sub" style="margin:0">Stored as encrypted GitHub secrets. Empty boxes keep their current value.</p></section>`;
  }).join('') + `<section class="card"><h3>Keep Threads signed in</h3><p class="sub">The Threads token stops working after 60 days unless the publisher can renew it. Give it a GitHub token that can only change this repository's secrets.</p>
  <ol class="muted" style="font-size:13px;margin:0 0 6px 18px;padding:0"><li>Open <b>github.com/settings/personal-access-tokens/new</b> (fine-grained token).</li><li>Repository access: <b>Only select repositories</b>, pick <b>${esc((S.settings && S.settings.repo) || 'your repo')}</b>.</li><li>Permissions: <b>Secrets: Read and write</b>. Nothing else. Expiry: up to 1 year.</li></ol>
  <label for="x_ghadmin_token">GitHub token</label><input type="password" id="x_ghadmin_token" autocomplete="off" placeholder="${(CONN && CONN.secrets && CONN.secrets.GH_ADMIN_TOKEN) ? 'Saved. Paste a new one to replace it.' : 'github_pat_...'}">
  <div id="x_ghadmin_msg"></div><p><button class="btn" onclick="xSave('ghadmin')">Save</button></p></section>`;
}

function xVals(k) { const o = {kind: k}; (XPL[k] ? XPL[k].fields.map(f => f[0]) : ['token']).forEach(f => { const e = $(`#x_${k}_${f}`); if (e) o[f] = e.value; }); return o; }
function xMsg(k, ok, text) { const m = $(`#x_${k}_msg`); if (m) m.innerHTML = `<div class="note ${ok ? 'okk' : 'err'}">${ic(ok ? 'check' : 'alert', 16)}<span>${esc(text)}</span></div>`; }

window.xSave = async k => {
  try {
    const r = await api('/api/plat_save', xVals(k));
    xMsg(k, r.ok, r.message + ' ' + Object.values(r.info || {}).join(' '));
    if (r.ok) { await refreshConn(); toast(r.message); settings(); }
  } catch (e) { xMsg(k, false, e.message); }
};

window.xSignIn = async k => {
  const v = xVals(k), body = {client_id: v.client_id, client_secret: v.client_secret, org_id: v.board || '', blog: v.blog || ''};
  try {
    const r = await api(`/api/${k}_auth`, body);
    if (!r.ok) { xMsg(k, false, r.message); return; }
    window.open(r.url, '_blank');
    xMsg(k, true, 'A sign-in window opened. Approve it, then come back here. This page updates by itself.');
    for (let i = 0; i < 60; i++) { await sleep(3000); await refreshConn(); if (xState(k) === 'ok') { toast(XPL[k].title.replace('Connect ', '') + ' connected'); shell(); settings(); return; } }
  } catch (e) { xMsg(k, false, e.message); }
};

/* ---------- manual share kit (platforms with no posting API) ---------- */
const MANUAL = [
  ['gbp', 'Google Business Profile', 'https://business.google.com/', 'Add update, photo'],
  ['houzz', 'Houzz', 'https://www.houzz.in/', 'Your profile, Projects, Add photos'],
  ['justdial', 'Justdial', 'https://www.justdial.com/', 'Business listing, Photos'],
  ['sulekha', 'Sulekha', 'https://www.sulekha.com/', 'Business profile, Gallery'],
  ['nobroker', 'NoBroker / Housing / MagicBricks', 'https://www.nobroker.in/', 'Partner listing, Portfolio'],
  ['behance', 'Behance', 'https://www.behance.net/', 'Create a project'],
  ['apple', 'Apple Business Connect', 'https://businessconnect.apple.com/', 'Showcases'],
  ['quora', 'Quora', 'https://www.quora.com/', 'Answer a related question with a photo'],
];
const kitKey = it => 'kit:' + it.name.slice(16);
const kitDone = it => { let loc = {}; try { loc = JSON.parse(localStorage.getItem(kitKey(it)) || '{}'); } catch (e) { }
  return {...loc, ...Object.fromEntries(Object.keys(it.kit || {}).map(k => [k, true]))}; };   // ticks saved in Postify, also set by the Postify Helper extension

function shareKitHTML(it) {
  if (it.bucket === 'failed') return '';
  const d = kitDone(it), n = MANUAL.filter(m => d[m[0]]).length, imgs = it.images || [];
  return `<details class="kit" style="margin-top:16px;border:1px solid var(--line);border-radius:12px;padding:10px 14px"><summary style="cursor:pointer;font-weight:600">Share kit for sites without auto-posting <span class="muted" style="font-weight:400">(${n}/${MANUAL.length} done)</span></summary>
  <p class="muted" style="font-size:12.5px;margin:8px 0">These sites have no posting API. Copy the caption, download the photos, open the site and paste. Tick it when done so you know what is left. Faster: the <a href="#" onclick="closeDrawer();go('settings');setTimeout(()=>{const e=document.getElementById('extcard');if(e)e.scrollIntoView({behavior:'smooth'})},300);return false" style="color:var(--acc)">Postify Helper extension</a> fills and posts for you.</p>
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px"><button class="btn sec sm" onclick="kitCopy()">${ic('copy', 15)}<span>Copy caption</span></button>${imgs.map((f, i) => `<a class="btn sec sm" href="${fileUrl(it, f)}" download="${esc(it.title)}-${i + 1}${f.slice(f.lastIndexOf('.'))}">${ic('down', 15)}<span>Photo ${i + 1}</span></a>`).join('')}</div>
  ${MANUAL.map(([k, l, u, h]) => `<div class="kvrow" style="align-items:center"><label class="sw" style="margin:0;flex:1"><input type="checkbox" ${d[k] ? 'checked' : ''} onchange="kitTick('${k}',this.checked)"><span></span>${l}</label><span class="muted" style="font-size:12px;width:auto">${h}</span><a class="btn ghost sm" href="${u}" target="_blank" rel="noopener" onclick="kitCopy(true)">Open</a></div>`).join('')}</details>`;
}
window.kitCopy = quiet => { const it = cur.it; navigator.clipboard.writeText(((it.caption || '') + '\n\n' + (it.hashtags || '')).trim()); if (!quiet) toast('Caption copied'); };
window.kitTick = async (k, on) => { const it = cur.it; localStorage.removeItem(kitKey(it));
  try { const j = await api('/api/kit', {bucket: it.bucket, name: it.name, site: k, done: on, how: 'manual'}); it.kit = j.kit; } catch (e) { toast(e.message, 'err'); } };

/* ---------- newsletter builder ---------- */
const NL_TPL = {
  showcase: ['Project showcase', 'One big hero project, then the rest stacked. Best for "homes we delivered".'],
  offer: ['Festive offer', 'Red offer banner, discount and code up top, projects below. For campaigns and sales.'],
  roundup: ['Monthly roundup', 'Two projects per row, plus a design tip. For a monthly newsletter.'],
};
const NL_RED = '#E62326', NL_INK = '#111827', NL_MUT = '#6B7280', NL_BG = '#F3F4F6';
const NL_LOGO = 'https://erp.houzlook.com/files/houzlook_logo.jpg';
function nlDefault() {
  const mon = new Date().toLocaleString('en-IN', {month: 'long', year: 'numeric'});
  return {tpl: 'showcase', subject: `New homes we delivered this ${new Date().toLocaleString('en-IN', {month: 'long'})}`, preheader: 'Real Houzlook homes, real budgets. Take a look inside.',
    headline: 'Homes our clients moved into this month', intro: 'Here are a few homes our team finished recently. Every one was designed around how the family actually lives.',
    cards: [], offerTitle: 'Year-end offer', offerText: 'Book your interiors this month and get up to 36% off on modular kitchens and wardrobes.', offerCode: '',
    tip: 'Plan your lighting before you choose finishes. Warm 2700K lights make wood and fabric look richer.',
    ctaText: 'Book a free design consultation', ctaUrl: (S.settings && S.settings.website_url) || 'https://www.houzlook.com',
    footer: 'Houzlook Interiors · Bangalore (HSR Layout) · Bhubaneswar', unsub: '{{unsubscribe_url}}', month: mon};
}
let NL = null, nlView = 'preview', nlDevice = 'desktop';
function nlLoad() { if (!NL) { try { NL = JSON.parse(localStorage.getItem('nl_draft') || 'null'); } catch (e) { } NL = Object.assign(nlDefault(), NL || {}); } }
function nlSave() { localStorage.setItem('nl_draft', JSON.stringify(NL)); }

const nlP = t => esc(t).replace(/\n/g, '<br>');
const nlImg = (c, mode) => c.img ? (mode === 'preview' ? c.img.local : (c.img.public || c.img.local)) : '';
function nlBtn(text, url, bg = NL_RED) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto"><tr><td align="center" bgcolor="${bg}" style="border-radius:8px">
<a href="${esc(url)}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:8px">${esc(text)}</a></td></tr></table>`;
}
function nlCard(c, mode, w) {
  const src = nlImg(c, mode);
  return `${src ? `<a href="${esc(c.link || NL.ctaUrl)}" target="_blank"><img src="${esc(src)}" width="${w}" alt="${esc(c.title || 'Houzlook project')}" style="display:block;width:100%;max-width:${w}px;height:auto;border:0;border-radius:10px"></a>` : ''}
<h3 style="margin:14px 0 6px;font-family:Arial,Helvetica,sans-serif;font-size:18px;line-height:24px;color:${NL_INK}">${esc(c.title)}</h3>
<p style="margin:0 0 8px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:21px;color:#374151">${nlP(c.text)}</p>
${c.link ? `<a href="${esc(c.link)}" target="_blank" style="font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:bold;color:${NL_RED};text-decoration:none">View this project &rarr;</a>` : ''}`;
}
function nlHTML(mode) {
  const n = NL, cards = n.cards.filter(c => c.img || c.title || c.text), row = (inner, pad = '24px 32px') => `<tr><td style="padding:${pad}">${inner}</td></tr>`;
  let body = '';
  if (n.tpl === 'offer') {
    body += `<tr><td bgcolor="${NL_RED}" style="padding:30px 32px;text-align:center;font-family:Arial,Helvetica,sans-serif;color:#ffffff">
<div style="font-size:13px;letter-spacing:2px;text-transform:uppercase;opacity:.9">${esc(n.offerTitle)}</div>
<div style="font-size:26px;line-height:34px;font-weight:bold;margin:8px 0">${esc(n.headline)}</div>
<div style="font-size:15px;line-height:22px">${nlP(n.offerText)}</div>
${n.offerCode ? `<div style="display:inline-block;margin-top:16px;padding:8px 18px;border:2px dashed #ffffff;border-radius:8px;font-size:18px;font-weight:bold;letter-spacing:2px">${esc(n.offerCode)}</div>` : ''}</td></tr>`;
    body += row(`<p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:23px;color:#374151">${nlP(n.intro)}</p>`, '28px 32px 8px');
    body += row(nlBtn(n.ctaText, n.ctaUrl), '16px 32px 8px');
    cards.forEach(c => body += row(nlCard(c, mode, 536)));
  } else if (n.tpl === 'roundup') {
    body += row(`<div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;letter-spacing:2px;text-transform:uppercase;color:${NL_RED};font-weight:bold">${esc(n.month)}</div>
<h1 style="margin:8px 0 12px;font-family:Arial,Helvetica,sans-serif;font-size:26px;line-height:34px;color:${NL_INK}">${esc(n.headline)}</h1>
<p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:23px;color:#374151">${nlP(n.intro)}</p>`, '28px 32px 8px');
    for (let i = 0; i < cards.length; i += 2) {
      const a = cards[i], b = cards[i + 1];
      body += `<tr><td style="padding:16px 22px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td class="col" width="50%" valign="top" style="padding:0 10px">${nlCard(a, mode, 258)}</td>
<td class="col" width="50%" valign="top" style="padding:0 10px">${b ? nlCard(b, mode, 258) : ''}</td></tr></table></td></tr>`;
    }
    if (n.tip) body += row(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:#FEF2F2;border-left:4px solid ${NL_RED};border-radius:6px;padding:16px 18px;font-family:Arial,Helvetica,sans-serif">
<div style="font-size:13px;font-weight:bold;color:${NL_RED};text-transform:uppercase;letter-spacing:1px">Design tip</div><div style="font-size:14px;line-height:21px;color:#374151;margin-top:6px">${nlP(n.tip)}</div></td></tr></table>`);
    body += row(nlBtn(n.ctaText, n.ctaUrl), '8px 32px 32px');
  } else {
    const [hero, ...rest] = cards;
    if (hero && nlImg(hero, mode)) body += `<tr><td style="padding:0"><a href="${esc(hero.link || n.ctaUrl)}" target="_blank"><img src="${esc(nlImg(hero, mode))}" width="600" alt="${esc(hero.title || 'Houzlook project')}" style="display:block;width:100%;max-width:600px;height:auto;border:0"></a></td></tr>`;
    body += row(`<h1 style="margin:0 0 12px;font-family:Arial,Helvetica,sans-serif;font-size:26px;line-height:34px;color:${NL_INK}">${esc(n.headline)}</h1>
<p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:23px;color:#374151">${nlP(n.intro)}</p>
${hero ? `<h3 style="margin:18px 0 6px;font-family:Arial,Helvetica,sans-serif;font-size:18px;color:${NL_INK}">${esc(hero.title)}</h3><p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:21px;color:#374151">${nlP(hero.text)}</p>` : ''}`, '28px 32px 8px');
    rest.forEach(c => body += row(`<div style="border-top:1px solid #E5E7EB;padding-top:24px">${nlCard(c, mode, 536)}</div>`));
    body += row(nlBtn(n.ctaText, n.ctaUrl), '16px 32px 32px');
  }
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting">
<title>${esc(n.subject)}</title>
<style>body{margin:0;padding:0;background:${NL_BG}}img{-ms-interpolation-mode:bicubic}a{color:${NL_RED}}
@media only screen and (max-width:620px){.wrap{width:100%!important}.col{display:block!important;width:100%!important;padding:0 0 22px!important}}</style></head>
<body style="margin:0;padding:0;background:${NL_BG}">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${esc(n.preheader)}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${NL_BG}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:600px;max-width:600px;border-radius:14px;overflow:hidden">
<tr><td align="center" style="padding:22px 32px;border-bottom:1px solid #E5E7EB"><a href="${esc(n.ctaUrl)}" target="_blank"><img src="${NL_LOGO}" width="130" alt="Houzlook" style="display:block;width:130px;height:auto;border:0"></a></td></tr>
${body}
<tr><td style="padding:24px 32px;background:#F9FAFB;border-top:1px solid #E5E7EB;text-align:center;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;color:${NL_MUT}">
${nlP(n.footer)}<br><a href="${esc(n.ctaUrl)}" target="_blank" style="color:${NL_MUT}">${esc(n.ctaUrl.replace(/^https?:\/\//, ''))}</a><br><br>
You are getting this because you contacted Houzlook. <a href="${esc(n.unsub)}" style="color:${NL_MUT}">Unsubscribe</a></td></tr>
</table></td></tr></table></body></html>`;
}
function nlText() {
  const n = NL, line = '------------------------------';
  let t = `${n.subject}\n\n`;
  if (n.tpl === 'offer') t += `${n.offerTitle.toUpperCase()}\n${n.headline}\n${n.offerText}${n.offerCode ? `\nCode: ${n.offerCode}` : ''}\n\n`;
  else t += `${n.tpl === 'roundup' ? n.month + '\n' : ''}${n.headline}\n\n`;
  t += `${n.intro}\n\n`;
  n.cards.filter(c => c.title || c.text).forEach(c => t += `${line}\n${c.title}\n${c.text}${c.link ? '\n' + c.link : ''}\n\n`);
  if (n.tpl === 'roundup' && n.tip) t += `DESIGN TIP\n${n.tip}\n\n`;
  return t + `${n.ctaText}: ${n.ctaUrl}\n\n${line}\n${n.footer}\nUnsubscribe: ${n.unsub}\n`;
}

function newsletterView() {
  nlLoad();
  const f = (id, label, val, area) => `<label for="nl_${id}">${label}</label>${area ? `<textarea id="nl_${id}" data-k="${id}" style="min-height:70px">${esc(val)}</textarea>` : `<input id="nl_${id}" data-k="${id}" value="${esc(val)}">`}`;
  $('#main').innerHTML = `<div class="nlwrap" style="display:grid;grid-template-columns:minmax(320px,440px) 1fr;gap:16px;align-items:start">
 <div><section class="card"><h3>Template</h3><p class="sub">Pick a layout. All three are Houzlook red, mobile friendly and work in Gmail, Outlook and Apple Mail.</p>
  <div style="display:grid;gap:8px">${Object.entries(NL_TPL).map(([k, [t, d]]) => `<button type="button" class="chip ${NL.tpl === k ? 'on' : ''}" style="text-align:left;border-radius:12px;padding:10px 14px" onclick="nlSet('tpl','${k}')"><b style="color:var(--tx)">${t}</b><br><small>${d}</small></button>`).join('')}</div></section>
 <section class="card"><h3>Text</h3>${f('subject', 'Subject line', NL.subject)}${f('preheader', 'Preview text (shown after the subject in the inbox)', NL.preheader)}
  ${NL.tpl === 'roundup' ? f('month', 'Month label', NL.month) : ''}${f('headline', 'Headline', NL.headline)}${f('intro', 'Intro', NL.intro, 1)}
  ${NL.tpl === 'offer' ? f('offerTitle', 'Offer label', NL.offerTitle) + f('offerText', 'Offer details', NL.offerText, 1) + f('offerCode', 'Offer code (optional)', NL.offerCode) : ''}
  ${NL.tpl === 'roundup' ? f('tip', 'Design tip', NL.tip, 1) : ''}
  <div class="grid2"><div>${f('ctaText', 'Button text', NL.ctaText)}</div><div>${f('ctaUrl', 'Button link', NL.ctaUrl)}</div></div>
  ${f('footer', 'Footer', NL.footer)}${f('unsub', 'Unsubscribe link (your email tool\'s merge tag)', NL.unsub)}</section>
 <section class="card"><h3>Projects</h3><p class="sub">Each project has a photo, title, short text and an optional link. Photos are resized for email and stored on GitHub so they load in every inbox.</p>
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"><button class="btn sec sm" onclick="nlAdd()">${ic('plus', 15)}<span>Add project</span></button><button class="btn sec sm" onclick="nlFill()">${ic('spark', 15)}<span>Fill from scheduled posts</span></button></div>
  <div id="nl_cards">${NL.cards.map((c, i) => `<div style="border:1px solid var(--line);border-radius:12px;padding:12px;margin-bottom:10px">
   <div style="display:flex;gap:10px;align-items:center">${c.img ? `<img src="${esc(c.img.local)}" style="width:72px;height:54px;object-fit:cover;border-radius:8px">` : `<div style="width:72px;height:54px;border-radius:8px;background:var(--raised);display:grid;place-items:center">${ic('image', 20)}</div>`}
   <label class="btn ghost sm" style="cursor:pointer">${ic('upload', 15)}<span>${c.img ? 'Change' : 'Upload'} photo</span><input type="file" accept=".jpg,.jpeg,.png" hidden onchange="nlUp(${i},this.files[0])"></label>
   <button class="btn ghost sm" onclick="nlPick(${i})">From a post</button><span style="flex:1"></span>
   <button class="iconbtn" onclick="nlMove(${i},-1)" aria-label="Move up">${ic('left', 15)}</button><button class="iconbtn" onclick="nlDel(${i})" aria-label="Remove">${ic('trash', 15)}</button></div>
   <input placeholder="Title, for example 3BHK in Whitefield" value="${esc(c.title)}" oninput="nlCardSet(${i},'title',this.value)" style="margin-top:8px">
   <textarea placeholder="Two or three lines about the project" style="min-height:56px;margin-top:6px" oninput="nlCardSet(${i},'text',this.value)">${esc(c.text)}</textarea>
   <input placeholder="Link (optional)" value="${esc(c.link)}" oninput="nlCardSet(${i},'link',this.value)" style="margin-top:6px"></div>`).join('') || '<p class="muted">No projects yet. Add one, or fill from your scheduled posts.</p>'}</div></section>
 <p><button class="btn ghost" onclick="nlReset()">Start over</button></p></div>
 <div style="position:sticky;top:12px"><section class="card" style="padding:14px">
  <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px">
   ${[['preview', 'Preview'], ['html', 'HTML code'], ['text', 'Plain text']].map(([k, l]) => `<button class="chip ${nlView === k ? 'on' : ''}" onclick="nlTab('${k}')">${l}</button>`).join('')}
   ${nlView === 'preview' ? `<span style="width:8px"></span>${[['desktop', 'Desktop'], ['mobile', 'Mobile']].map(([k, l]) => `<button class="chip ${nlDevice === k ? 'on' : ''}" onclick="nlDev('${k}')">${l}</button>`).join('')}` : ''}<span style="flex:1"></span>
   <button class="btn sm" onclick="nlCopy('html')">${ic('copy', 15)}<span>Copy HTML</span></button><button class="btn sec sm" onclick="nlCopy('text')">${ic('copy', 15)}<span>Copy text</span></button>
   <button class="btn sec sm" onclick="nlDownload()">${ic('down', 15)}<span>Download</span></button><button class="btn ghost sm" onclick="nlOpen()">Open in new tab</button></div>
  <div class="muted" style="font-size:12.5px;margin-bottom:8px"><b>Subject:</b> ${esc(NL.subject)} &nbsp;·&nbsp; <b>Preview text:</b> ${esc(NL.preheader)}</div>
  <div id="nl_out"></div></section></div></div>`;
  document.querySelectorAll('#main [data-k]').forEach(e => e.oninput = () => { NL[e.dataset.k] = e.value; nlSave(); nlRender(); });
  nlRender();
}
function nlRender() {
  const o = $('#nl_out'); if (!o) return;
  if (nlView === 'preview') {
    o.innerHTML = `<div style="background:#e5e7eb;border-radius:12px;padding:12px;display:flex;justify-content:center"><iframe id="nl_if" title="Email preview" style="width:${nlDevice === 'mobile' ? 390 : 680}px;max-width:100%;height:78vh;border:0;border-radius:10px;background:#fff"></iframe></div>`;
    $('#nl_if').srcdoc = nlHTML('preview');
  } else o.innerHTML = `<textarea readonly style="width:100%;height:78vh;font-family:ui-monospace,Consolas,monospace;font-size:12px">${esc(nlView === 'html' ? nlHTML('public') : nlText())}</textarea>`;
}
window.nlSet = (k, v) => { NL[k] = v; nlSave(); newsletterView(); };
window.nlTab = k => { nlView = k; newsletterView(); };
window.nlDev = k => { nlDevice = k; newsletterView(); };
window.nlAdd = () => { NL.cards.push({img: null, title: '', text: '', link: ''}); nlSave(); newsletterView(); };
window.nlDel = i => { NL.cards.splice(i, 1); nlSave(); newsletterView(); };
window.nlMove = (i, d) => { const j = i + d; if (j < 0 || j >= NL.cards.length) return; [NL.cards[i], NL.cards[j]] = [NL.cards[j], NL.cards[i]]; nlSave(); newsletterView(); };
window.nlCardSet = (i, k, v) => { NL.cards[i][k] = v; nlSave(); nlRender(); };
window.nlReset = async () => { if (!await ask('Start over?', 'This clears the current newsletter draft.', 'Clear', true)) return; NL = nlDefault(); nlSave(); newsletterView(); };
window.nlUp = async (i, file) => {
  if (!file) return;
  try { toast('Uploading photo...'); const r = await fetch(`/api/nl_image?name=${encodeURIComponent(file.name.replace(/\.\w+$/, ''))}`, {method: 'POST', body: file}); const j = await r.json(); if (!r.ok) throw new Error(j.error);
    NL.cards[i].img = j; nlSave(); newsletterView(); toast('Photo added. It is sent to GitHub so email inboxes can load it.'); } catch (e) { toast(e.message, 'err'); }
};
function nlPosts() { return [...S.queue, ...S.posted].filter(x => (x.images || []).length); }
window.nlPick = i => {
  const ps = nlPosts(), dl = $('#dlg');
  dl.innerHTML = `<h3>Choose a photo</h3><p class="muted" style="margin:0 0 10px">From scheduled posts. Posted posts no longer keep their photos.</p>
  <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;max-height:60vh;overflow:auto">${ps.flatMap(p => p.images.map(f => `<img src="${fileUrl(p, f)}" title="${esc(p.title)}" style="width:100%;aspect-ratio:1;object-fit:cover;border-radius:8px;cursor:pointer" onclick="nlUse(${i},'${p.bucket}','${esc(p.name)}','${esc(f)}')">`)).join('') || '<p class="muted">No photos in scheduled posts.</p>'}</div>
  <div class="dact"><button class="btn ghost" onclick="$('#dlg').close()">Cancel</button></div>`;
  dl.showModal();
};
window.nlUse = async (i, bucket, name, file) => {
  $('#dlg').close();
  try { const j = await api('/api/nl_from_post', {bucket, name, file}); NL.cards[i].img = j; const p = nlPosts().find(x => x.name === name);
    if (p && !NL.cards[i].title) { NL.cards[i].title = (p.caption || '').split('\n')[0].slice(0, 70); NL.cards[i].text = (p.caption || '').split('\n').slice(1).join(' ').trim().slice(0, 220); }
    nlSave(); newsletterView(); } catch (e) { toast(e.message, 'err'); }
};
window.nlFill = async () => {
  const ps = nlPosts().slice(0, 4);
  if (!ps.length) { toast('No scheduled posts with photos to use.', 'err'); return; }
  toast('Adding photos from your scheduled posts...');
  for (const p of ps) {
    try { const j = await api('/api/nl_from_post', {bucket: p.bucket, name: p.name, file: p.images[0]});
      const lines = (p.caption || '').split('\n').filter(x => x.trim());
      NL.cards.push({img: j, title: (lines[0] || p.title).slice(0, 70), text: lines.slice(1).join(' ').slice(0, 220), link: ''}); } catch (e) { toast(e.message, 'err'); }
  }
  nlSave(); newsletterView();
};
window.nlCopy = async k => {
  const pending = NL.cards.some(c => c.img && !c.img.public);
  await navigator.clipboard.writeText(k === 'html' ? nlHTML('public') : nlText());
  toast(k === 'html' ? (pending ? 'HTML copied. Connect GitHub so the photos get public links.' : 'HTML copied. Paste it into your email tool as HTML / code.') : 'Plain text copied');
};
window.nlDownload = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([nlHTML('public')], {type: 'text/html'})); a.download = (NL.subject || 'newsletter').replace(/[^\w-]+/g, '-').slice(0, 60) + '.html'; a.click(); };
window.nlOpen = () => { const w = window.open(); w.document.write(nlHTML('preview')); w.document.close(); };
