/* Postify Live: a phone-friendly page for the queue in this repository. It has no server: the browser talks
   straight to GitHub with the owner's own key, and the "post" workflow publishes what is in queue/. */
'use strict';
const REPO = 'Akashsingh512/houzlook-autosh', TZ = 'Asia/Kolkata', PART = 20 * 1048576, MAX = 95 * 1048576;
const BOT = { name: 'Postify Live', email: 'autoposter@users.noreply.github.com' };   // the repository is public, so the owner's own email stays out of it
let BRANCH = 'main';
const NAMES = { instagram: 'Instagram', facebook: 'Facebook', threads: 'Threads', linkedin: 'LinkedIn', youtube: 'YouTube', pinterest: 'Pinterest', tumblr: 'Tumblr', bluesky: 'Bluesky', flickr: 'Flickr', reddit: 'Reddit' };
const MAIN3 = ['instagram', 'facebook', 'threads'];
const IMG = /\.(jpe?g|png)$/i, VID = /\.(mp4|mov)$/i, PIECE = /^(.+)\.part(\d{3})$/, NAME = /^(\d{4}-\d\d-\d\d)_(\d\d)(\d\d)_([A-Za-z0-9._-]+)$/;
const $ = s => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
let key = '', S = { queue: [], posted: [], failed: [] }, cfg = {}, status = {}, tab = 'queue', shown = 15, cur = null, busy = false;

// ---------- key ----------
const store = { get: () => { try { return localStorage.getItem('postifyKey') || sessionStorage.getItem('postifyKey') || ''; } catch { return ''; } },
  set(k, keep) { try { this.clear(); (keep ? localStorage : sessionStorage).setItem('postifyKey', k); } catch { /* private window: signed in until the page closes */ } },
  clear() { try { localStorage.removeItem('postifyKey'); sessionStorage.removeItem('postifyKey'); } catch { /* nothing saved */ } } };

// ---------- GitHub ----------
class Oops extends Error { constructor(m, status) { super(m); this.status = status; } }
function why(status, msg) {
  if (status === 401) return 'GitHub did not accept this key. It may have expired. Make a new one and sign in again.';
  if (status === 403 && /rate limit/i.test(msg)) return 'GitHub is asking to slow down. Try again in a few minutes.';
  if (status === 403) return 'This key is not allowed to do that. It needs “Contents” and “Actions” set to Read and write.';
  if (status === 404) return `This key cannot open ${REPO}. Choose that repository when you make the key.`;
  return `GitHub said: ${msg || status}`;
}
// XMLHttpRequest, because fetch cannot show upload progress
function gh(method, path, body, onUp) {
  return new Promise((done, fail) => {
    const x = new XMLHttpRequest();
    x.open(method, 'https://api.github.com' + path + (method === 'GET' ? (path.includes('?') ? '&' : '?') + '_=' + Date.now() : ''));
    if (key) x.setRequestHeader('Authorization', 'Bearer ' + key);
    x.setRequestHeader('Accept', 'application/vnd.github+json');
    if (body) x.setRequestHeader('Content-Type', 'application/json');
    if (onUp) x.upload.onprogress = e => onUp(e.loaded / e.total);
    x.onload = () => { let j = null; try { j = JSON.parse(x.responseText); } catch { /* empty answer */ }
      x.status < 300 ? done(j) : fail(new Oops(why(x.status, j && j.message), x.status)); };
    x.onerror = () => fail(new Oops('No internet, or GitHub cannot be reached. Try again.', 0));
    x.send(body ? JSON.stringify(body) : null);
  });
}
const R = `/repos/${REPO}`;
const b64 = blob => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result.slice(f.result.indexOf(',') + 1)); f.onerror = () => no(new Oops('This file could not be read.')); f.readAsDataURL(blob); });
const text = t => new Blob([t], { type: 'text/plain' });

async function readTree() {
  const head = (await gh('GET', `${R}/git/ref/heads/${BRANCH}`)).object.sha;
  const t = await gh('GET', `${R}/git/trees/${head}?recursive=1`);
  return { head, files: t.tree.filter(f => f.type === 'blob' && /^(queue|posted|failed)\/[^/]+\/[^/]+$|^(config|status)\.json$/.test(f.path)) };
}
// build(tree) returns the changed files; when someone else saved in between, it is built again on top of that
async function commit(message, build) {
  for (let n = 0; ; n++) {
    const t = await readTree(), tree = await gh('POST', `${R}/git/trees`, { base_tree: t.head, tree: build(t) });
    const c = await gh('POST', `${R}/git/commits`, { message, tree: tree.sha, parents: [t.head], author: BOT, committer: BOT });
    try { await gh('PATCH', `${R}/git/refs/heads/${BRANCH}`, { sha: c.sha }); return; }
    catch (e) { if (![409, 422].includes(e.status) || n > 3) throw e; await new Promise(r => setTimeout(r, 600 * (n + 1))); }
  }
}
const put = (path, sha) => ({ path, mode: '100644', type: 'blob', sha });
async function publisher() {      // start the cloud publisher now instead of at its next 5-minute turn
  if (BRANCH !== 'main') return true;
  try { await gh('POST', `${R}/actions/workflows/post.yml/dispatches`, { ref: 'main', inputs: { cmd: 'once' } }); return true; } catch { return false; }
}

// ---------- time (always India time, whatever the device says) ----------
const nowIST = () => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`; };
const ms = w => Date.parse(w + ':00Z');
const iso = m => new Date(m).toISOString().slice(0, 16);
const say = (w, o) => new Date(ms(w)).toLocaleString('en-IN', { timeZone: 'UTC', ...o });
const clock = w => say(w, { hour: 'numeric', minute: '2-digit' });
const dayName = w => { const d = Math.round((ms(w.slice(0, 10) + 'T00:00') - ms(nowIST().slice(0, 10) + 'T00:00')) / 864e5); const long = say(w, { weekday: 'long', day: 'numeric', month: 'long' }); return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : d === -1 ? 'Yesterday' : long; };
const slots = () => (cfg.auto_slots || ['09:00', '13:00', '18:00']).filter(s => /^\d\d:\d\d$/.test(s)).sort();
function freeSlot() {
  const taken = new Set(S.queue.map(p => p.when)), t = nowIST();
  for (let d = 0; d < 60; d++) for (const s of slots()) { const w = iso(ms(t.slice(0, 10) + 'T00:00') + d * 864e5).slice(0, 10) + 'T' + s; if (ms(w) > ms(t) + 6e5 && !taken.has(w)) return w; }
  return iso(ms(t) + 36e5);
}

// from 2 minutes before its time the publisher may be posting it right now; changing it then could post it twice
const going = p => { const m = (ms(nowIST()) - ms(p.when)) / 6e4; return p.box === 'queue' && m >= -2 && m < 30; };

// ---------- reading the queue ----------
async function load(quiet) {
  if (!quiet) $('#list').replaceChildren(el('div', 'empty', 'Loading your posts…'));
  const t = await readTree(), by = {}, want = {}, sign = t.head + nowIST().slice(0, 10);
  if (quiet && sign === S.sign && !S.queue.some(going)) return robot();
  for (const f of t.files) {
    const [box, name, file] = f.path.split('/'), m = file && NAME.exec(name);
    if (f.path === 'config.json') { want.cfg = f.sha; continue; }
    if (f.path === 'status.json') { want.st = f.sha; continue; }
    if (!m) continue;
    const p = by[box + '/' + name] ||= { box, name, slug: m[4], when: `${m[1]}T${m[2]}:${m[3]}`, files: {}, head: t.head };
    p.files[file] = f.sha;
  }
  const all = Object.values(by).sort((a, b) => ms(a.when) - ms(b.when));
  const next = { sign, queue: all.filter(p => p.box === 'queue'), posted: all.filter(p => p.box === 'posted').reverse(), failed: all.filter(p => p.box === 'failed').reverse() };
  await words([...next.queue, ...next.failed, ...next.posted.slice(0, shown)], want);
  S = next; quiet && FORMS.has(tab) ? counts() : draw(); robot();
}
const cache = new Map();          // file id -> its text; a file id never changes its content
async function words(posts, extra = {}) {
  const need = new Set([extra.cfg, extra.st].filter(Boolean));
  posts.forEach(p => ['caption.txt', 'hashtags.txt', 'post.json', 'error.txt'].forEach(f => p.files[f] && need.add(p.files[f])));
  const ids = [...need].filter(i => !cache.has(i));
  for (let i = 0; i < ids.length; i += 60) {
    const part = ids.slice(i, i + 60), [owner, name] = REPO.split('/');
    const r = await gh('POST', '/graphql', { query: `query($o:String!,$n:String!){repository(owner:$o,name:$n){${part.map((id, k) => `f${k}:object(oid:"${id}"){...on Blob{text}}`).join(' ')}}}`, variables: { o: owner, n: name } });
    if (!r.data || !r.data.repository) throw new Oops(why(404));
    part.forEach((id, k) => cache.set(id, (r.data.repository['f' + k] || {}).text || ''));
  }
  if (extra.cfg) { try { cfg = JSON.parse(cache.get(extra.cfg)); } catch { /* defaults are fine */ } }
  if (extra.st) { try { status = JSON.parse(cache.get(extra.st)) || {}; } catch { status = {}; } }
  const get = (p, f) => (cache.get(p.files[f]) || '').trim();
  posts.forEach(p => {
    p.caption = get(p, 'caption.txt'); p.tags = p.files['hashtags.txt'] ? get(p, 'hashtags.txt') : (cfg.default_hashtags || ''); p.error = get(p, 'error.txt');
    try { p.meta = JSON.parse(get(p, 'post.json') || '{}'); } catch { p.meta = {}; }
    p.plats = p.meta.platforms || cfg.default_platforms || ['instagram', 'facebook']; p.done = p.meta.done || {};
    const f = Object.keys(p.files).sort();
    p.cover = f.find(x => /^cover\.jpe?g$/i.test(x)); p.video = f.find(x => VID.test(x)); p.images = f.filter(x => IMG.test(x) && x !== p.cover);
    p.joining = f.some(x => PIECE.test(x));
    p.kind = p.video || p.joining ? 'Reel' : p.images.length > 1 ? `Carousel, ${p.images.length} photos` : p.images.length ? 'Photo' : '';
  });
}
const raw = (p, f) => `https://raw.githubusercontent.com/${REPO}/${p.head}/${p.box}/${encodeURIComponent(p.name)}/${encodeURIComponent(f)}`;
const blobText = async sha => { if (!cache.has(sha)) cache.set(sha, new TextDecoder().decode(dec((await gh('GET', `${R}/git/blobs/${sha}`)).content.replace(/\s/g, '')))); return cache.get(sha); };
async function robot() {
  try {
    const r = (await gh('GET', `${R}/actions/workflows/post.yml/runs?per_page=1`)).workflow_runs[0], m = Math.max(0, Math.round((Date.now() - Date.parse(r.created_at)) / 6e4));
    $('#robot').textContent = r.conclusion === 'failure' ? 'The publisher’s last run failed' : m > 30 ? `The publisher last ran ${m > 120 ? Math.round(m / 60) + ' hours' : m + ' min'} ago` : `Publisher working, ran ${m < 1 ? 'just now' : m + ' min ago'}`;
  } catch { $('#robot').textContent = REPO.split('/')[1]; }
}

// ---------- lists ----------
function picture(p) {
  const f = p.cover || p.images[0];
  if (f) { const i = el('img', 'pic'); i.alt = ''; i.loading = 'lazy'; i.src = raw(p, f); return i; }
  if (p.video) { const v = el('video', 'pic'); v.muted = true; v.preload = 'metadata'; v.src = raw(p, p.video) + '#t=1'; return v; }
  return el('span', 'pic', p.joining ? 'Preparing' : p.box === 'posted' ? 'Posted' : 'No file');
}
const FORMS = new Set(['news', 'settings']), VIEWS = { cal: calendarView, act: activityView, news: newsView, settings: settingsView, help: helpView };
let only = 'All';
function counts() {
  $('#nq').textContent = S.queue.length || ''; $('#nf').textContent = S.failed.length || '';
  document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === tab));
  $('#add').hidden = FORMS.has(tab) || tab === 'help';
}
function draw() {
  counts(); const box = $('#list'); box.replaceChildren(); if (VIEWS[tab]) return VIEWS[tab](box);
  if (tab === 'queue' && S.queue.length) {
    const n = S.queue.find(p => !going(p) && ms(p.when) > ms(nowIST()));
    if (n) { const m = Math.round((ms(n.when) - ms(nowIST())) / 6e4), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60); box.append(el('p', 'next', `Next post in ${[d && d + (d > 1 ? ' days' : ' day'), h && h + ' h', !d && m % 60 && m % 60 + ' min'].filter(Boolean).join(' ')}`)); }
    const c = el('div', 'chips'); ['All', 'Photos', 'Carousels', 'Reels'].forEach(k => c.append(chip(k, only === k, () => { only = k; draw(); }))); if (S.queue.length > 1) box.append(c); else only = 'All';
  }
  const rows = tab === 'posted' ? S.posted.slice(0, shown) : tab === 'queue' && only !== 'All' ? S.queue.filter(p => p.kind.startsWith(only.slice(0, -1))) : S[tab];
  if (!rows.length && tab === 'queue' && S.queue.length) return box.append(el('p', 'hint', `No ${only.toLowerCase()} are scheduled.`));
  if (!rows.length) {
    const e = el('div', 'empty'), t = { queue: ['Nothing is scheduled', 'Press New post to add a photo or a Reel.'], posted: ['Nothing published yet', 'Posts appear here after they go out.'], failed: ['All good', 'Posts that could not be published appear here.'] }[tab];
    e.append(el('b', '', t[0]), t[1]); box.append(e); return;
  }
  let day = '';
  for (const p of rows) {
    const d = dayName(p.when); if (d !== day) { day = d; box.append(el('h3', '', d)); } box.append(row(p));
  }
  if (tab === 'posted' && S.posted.length > shown) { const m = el('button', 'ghost', 'Show older posts'); m.type = 'button'; m.onclick = async () => { shown += 20; m.disabled = true; try { await words(S.posted.slice(0, shown)); draw(); } catch (e) { toast(e.message); } }; box.append(m); }
}
function row(p) {
    const b = el('button', 'post'), t = el('div'), s = el('small'); b.type = 'button';
    t.append(el('b', '', clock(p.when)), el('p', '', p.caption || 'No caption'), s); b.append(picture(p), t);
    const where = p.plats.map(x => NAMES[x] || x).join(', '), late = going(p);
    if (p.box === 'failed') { s.className = 'er'; s.textContent = 'Not published. Tap to try again.'; }
    else if (p.box === 'posted') { s.className = 'good'; s.textContent = Object.keys(p.done).length ? 'Published on ' + Object.keys(p.done).map(x => NAMES[x] || x).join(', ') : 'Published'; }
    else if (late) { s.className = 'late'; s.textContent = 'Going out now'; }
    else s.textContent = [p.kind, where].filter(Boolean).join(' · ');
    b.onclick = () => open(p); return b;
}

// ---------- one post ----------
const chip = (label, on, fn) => { const b = el('button', '', label); b.type = 'button'; b.setAttribute('aria-pressed', !!on); b.onclick = () => fn(b); return b; };
function open(p, at) {
  cur = { p, files: [], plats: new Set(p ? p.plats : (cfg.default_platforms || MAIN3).filter(x => connected().has(x))), url: [] };
  const out = p && going(p), ro = p && (p.box === 'posted' || out), bad = p && p.box === 'failed';
  $('#st').textContent = !p ? 'New post' : out ? 'Going out now' : ro ? 'Published post' : bad ? 'Try this post again' : 'Scheduled post';
  $('#pickbox').hidden = !!p; $('#coverbox').hidden = $('#fitbox').hidden = true; $('#files').value = '';
  $('#media').replaceChildren(); progress(); oops('#editErr', bad ? (p.error || 'It could not be published in time.').slice(0, 400) : out ? 'This post is being published, so it cannot be changed now.' : '');
  if (p) { p.images.forEach(f => { const i = el('img'); i.alt = ''; i.src = raw(p, f); $('#media').append(i); });
    if (p.video) { const v = el('video'); v.controls = true; v.playsInline = true; v.preload = 'metadata'; if (p.cover) v.poster = raw(p, p.cover); v.src = raw(p, p.video) + (p.cover ? '' : '#t=1'); $('#media').append(v); } }
  $('#cap').value = p ? p.caption : ''; $('#tags').value = p ? p.tags : (cfg.default_hashtags || ''); count();
  const done = p ? Object.keys(p.done) : [], on = connected(); $('#ai').hidden = ro; $('#copycap').hidden = !p; kitView($('#kit'), p);
  $('#plats').replaceChildren(...[...new Set([...Object.keys(NAMES), ...cur.plats])].map(x => { const b = chip((NAMES[x] || x) + (done.includes(x) ? ' (done)' : ''), cur.plats.has(x), b => { const on = !cur.plats.has(x); on ? cur.plats.add(x) : cur.plats.delete(x); b.setAttribute('aria-pressed', on); notes(); }); b.disabled = ro || done.includes(x) || (!on.has(x) && !cur.plats.has(x)); return b; })); notes();
  const slot = freeSlot(), t = nowIST(), day = n => iso(ms(t.slice(0, 10) + 'T00:00') + n * 864e5).slice(0, 10); cur.now = false;
  const times = [['In 1 hour', iso(ms(t) + 36e5)], ['Today, 6 pm', day(0) + 'T18:00'], ['Tomorrow, 9 am', day(1) + 'T09:00'], ['Tomorrow, 6 pm', day(1) + 'T18:00']].filter(x => ms(x[1]) > ms(t) + 3e5 && x[1] !== slot);
  const quick = [chip(`Next free time: ${dayName(slot)}, ${clock(slot)}`, !p && !at, b => pick(b, slot)), ...times.map(([n, w]) => chip(n, false, b => pick(b, w))), chip('Post now', false, b => pick(b, null))];
  const pick = (b, w) => { quick.forEach(q => q.setAttribute('aria-pressed', q === b)); cur.now = !w; if (w) $('#when').value = w; $('#when').hidden = !w; label(); };
  $('#quick').replaceChildren(...quick); $('#quick').hidden = ro; $('#when').hidden = false;
  $('#when').value = p && !bad ? p.when : at || slot; $('#when').min = nowIST(); $('#when').oninput = () => quick.forEach(q => q.setAttribute('aria-pressed', false));
  if (bad) quick[0].setAttribute('aria-pressed', true);
  ['#cap', '#tags', '#when'].forEach(s => $(s).disabled = ro); $('#save').hidden = ro; $('#del').hidden = !p || ro; label();
  $('#sheet').showModal(); $('#sheet').scrollTop = 0;
}
const notes = () => { $('#pnote').textContent = [...[...cur.plats].map(k => XNOTE[k]), connected().size < Object.keys(NAMES).length && 'Grey ones are not connected yet.'].filter(Boolean).join(' '); };
const label = () => { $('#save').textContent = cur.now ? 'Post now' : cur.p && cur.p.box === 'queue' ? 'Save changes' : 'Schedule post'; };
const count = () => { const n = $('#cap').value.length + $('#tags').value.length + 2; $('#cc').textContent = `${n} of 2200`; };
function oops(where, m) { const e = $(where); e.textContent = m || ''; e.hidden = !m; if (m && where === '#editErr') e.scrollIntoView({ block: 'nearest' }); }
function progress(part, words) { $('#prog').hidden = part == null; if (part != null) { $('#prog i').style.width = Math.round(part * 100) + '%'; $('#prog span').textContent = words; } }

// ---------- choosing files ----------
const canvasJpg = (src, w, h, draw) => new Promise((ok, no) => { const c = el('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); draw(g); c.toBlob(b => b ? ok(b) : no(new Oops('This picture could not be prepared.')), 'image/jpeg', .92); });
const loadImg = f => new Promise((ok, no) => { const i = new Image(), u = URL.createObjectURL(f); cur.url.push(u); i.onload = () => ok(i); i.onerror = () => no(new Oops(`${f.name} cannot be opened here. Save it as a JPG first.`)); i.src = u; });
const odd = i => i.naturalWidth / i.naturalHeight < .8 || i.naturalWidth / i.naturalHeight > 1.91;
async function jpg(i, fit) {      // Instagram takes JPG with a shape between 4:5 and 1.91:1
  let w = i.naturalWidth, h = i.naturalHeight; const r = w / h, t = Math.min(1.91, Math.max(.8, r)), k = Math.min(1, 1440 / Math.max(w, h));
  let W = w, H = h; if (r !== t) { if (fit === 'crop') r < t ? H = w / t : W = h * t; else r < t ? W = h * t : H = w / t; }
  return canvasJpg(i, Math.round(W * k), Math.round(H * k), g => g.drawImage(i, (W - w) / 2 * k, (H - h) / 2 * k, w * k, h * k));
}
async function chosen() {
  oops('#editErr'); const fs = [...$('#files').files], box = $('#media'); if (!fs.length) return;
  cur.files = []; cur.video = null; cur.imgs = null; box.replaceChildren(); $('#coverbox').hidden = $('#fitbox').hidden = true;
  try {
    const v = fs.filter(f => f.type.startsWith('video/') || VID.test(f.name));
    if (v.length) {
      if (fs.length > 1) throw new Oops('Choose one video, or only photos.');
      if (!VID.test(v[0].name)) throw new Oops('The video must be an MP4 or MOV file.');
      if (v[0].size > MAX) throw new Oops(`This video is ${Math.round(v[0].size / 1048576)} MB. The limit here is 95 MB, so use a smaller version.`);
      const e = el('video'), u = URL.createObjectURL(v[0]); cur.url.push(u); e.muted = true; e.playsInline = true; e.preload = 'auto'; e.src = u; box.append(e); cur.video = v[0]; cur.el = e;
      e.onloadeddata = () => { if (cur.el !== e) return; $('#cov').value = Math.min(1000, 1500 / (e.duration || 1)); $('#coverbox').hidden = !e.videoWidth; seek(); };
    } else {
      if (fs.length > 10) throw new Oops('A carousel can have at most 10 photos.');
      const imgs = await Promise.all(fs.map(loadImg)); cur.imgs = imgs; shots();
    }
  } catch (e) { $('#files').value = ''; box.replaceChildren(); oops('#editErr', e.message); }
}
function shots() {              // the chosen photos, in posting order
  $('#fitbox').hidden = !cur.imgs.some(odd);
  $('#media').replaceChildren(...cur.imgs.map((im, i) => { const d = el('div', 'shot'), a = el('div', 'chips'); im.alt = `Photo ${i + 1}`;
    if (i) { const l = btn('‹', () => { cur.imgs.splice(i - 1, 0, cur.imgs.splice(i, 1)[0]); shots(); }); l.setAttribute('aria-label', `Move photo ${i + 1} earlier`); a.append(l); }
    if (cur.imgs.length > 1) { const x = btn('✕', () => { cur.imgs.splice(i, 1); shots(); }); x.setAttribute('aria-label', `Remove photo ${i + 1}`); a.append(x); }
    d.append(im, a); return d; }));
}
const aiPrompt = () => `You are the social media manager for this brand. ${cfg.brand_note || ''}\nLook at the photo or video I attached. My idea: ${$('#cap').value.trim() || '(none)'}\n\nWrite ONE Instagram and Facebook caption: a strong first line, 2 to 4 short lines and a clear call to action, ${cfg.caption_emojis ? 'with light emoji use' : 'with no emojis'}. Do not invent prices, offers, phone numbers or facts. Then, on a separate line, give 15 relevant hashtags, including the brand name.`;
const seek = () => { if (cur.el) cur.el.currentTime = Math.min(cur.el.duration - .05, $('#cov').value / 1000 * cur.el.duration) || 0; };
async function coverJpg() {
  const e = cur.el; if (!e || !e.videoWidth) return null;
  if (e.seeking) await new Promise(r => { e.addEventListener('seeked', r, { once: true }); setTimeout(r, 3000); });
  const k = Math.min(1, 1920 / Math.max(e.videoWidth, e.videoHeight));
  return canvasJpg(e, Math.round(e.videoWidth * k), Math.round(e.videoHeight * k), g => g.drawImage(e, 0, 0, e.videoWidth * k, e.videoHeight * k)).catch(() => null);
}

// ---------- saving ----------
const slugOf = t => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '') || 'post';
function freeName(files, when, slug, own) {
  const used = new Set(files.map(f => f.path.split('/')).filter(x => x[0] !== 'posted' && x[1] !== own).map(x => x[1])), base = when.replace('T', '_').replace(':', '') + '_' + slug;
  let n = base; for (let i = 2; used.has(n); i++) n = `${base}-${i}`; return n;
}
async function save() {
  if (busy) return; oops('#editErr');
  const p = cur.p, when = cur.now ? nowIST() : $('#when').value, cap = $('#cap').value.trim(), tags = $('#tags').value.trim(), plats = [...cur.plats];
  if (!p && !cur.video && !cur.imgs) return oops('#editErr', 'Choose a photo or a video first.');
  if (!plats.length) return oops('#editErr', 'Choose at least one place to post to.');
  if (cap.length + tags.length + 2 > 2200) return oops('#editErr', 'The caption and hashtags are too long for Instagram. The limit is 2200 characters.');
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(when)) return oops('#editErr', 'Choose a date and time.');
  if (!cur.now && ms(when) < ms(nowIST())) return oops('#editErr', 'That time has passed. Choose a later one, or press Post now.');
  if (cur.now && !await ask('Post this now?', `It goes out on ${plats.map(x => NAMES[x] || x).join(', ')} within a few minutes.`, 'Post now')) return;
  if (p && going(p)) return oops('#editErr', 'This post is being published now, so it can no longer be changed.');
  lock(true);
  try {
    const up = [];                                                     // [file name, content]
    if (!p) {
      if (cur.video) {
        const ext = VID.exec(cur.video.name)[0].toLowerCase(), v = cur.video;
        if (v.size <= PART) up.push(['01' + ext, v]);
        else for (let i = 0; i * PART < v.size; i++) up.push([`01${ext}.part${String(i + 1).padStart(3, '0')}`, v.slice(i * PART, (i + 1) * PART)]);
        const c = await coverJpg(); if (c) up.push(['cover.jpg', c]);
      } else for (const [i, im] of cur.imgs.entries()) up.push([String(i + 1).padStart(2, '0') + '.jpg', await jpg(im, $('#fit').value)]);
    }
    const meta = { ...(p ? p.meta : {}), platforms: plats };
    const pieces = up.filter(u => PIECE.test(u[0])).length; if (pieces) meta.pieces = pieces;
    up.push(['caption.txt', text(cap)], ['post.json', text(JSON.stringify(meta, null, 2))], ['hashtags.txt', text(tags)]);
    const total = up.reduce((a, u) => a + u[1].size, 0) || 1; let sent = 0; const sha = {};
    for (const [n, c] of up) {
      const show = f => progress((sent + c.size * f) / total, `Uploading ${Math.round((sent + c.size * f) / total * 100)}%. Keep this page open.`); show(0);
      const body = { content: await b64(c), encoding: 'base64' };
      for (let t = 0; ; t++) { try { sha[n] = (await gh('POST', `${R}/git/blobs`, body, show)).sha; break; } catch (e) { if (t > 1 || (e.status && e.status < 500)) throw e; await new Promise(r => setTimeout(r, 1500)); } }
      sent += c.size;
    }
    progress(1, 'Saving…'); let name;
    await commit(`${p ? 'update' : 'add'} post from Postify Live`, t => {
      const old = p ? t.files.filter(f => f.path.startsWith(`${p.box}/${p.name}/`)) : [];
      if (p && !old.length) throw new Oops('This post was just published or changed somewhere else. Close this and refresh.');
      name = p && p.box === 'queue' && p.when === when ? p.name : freeName(t.files, when, p ? p.slug : slugOf(cap.split(/\s+/).slice(0, 6).join(' ')), p && p.name);
      const out = {}, dir = `queue/${name}/`;
      old.forEach(f => { const n = f.path.split('/')[2]; if (dir + n !== f.path) out[f.path] = null; if (n !== 'error.txt') out[dir + n] = f.sha; });
      Object.entries(sha).forEach(([n, s]) => out[dir + n] = s);
      return Object.entries(out).map(([path, s]) => put(path, s));
    });
    const quick = cur.now || pieces ? await publisher() : true;
    shut(); toast(cur.now ? (quick ? 'Sent. It goes out in a few minutes.' : 'Saved. It goes out within about 5 minutes.') : `Scheduled for ${dayName(when)}, ${clock(when)}`);
    tab = 'queue'; await load(true).catch(() => {});
  } catch (e) { progress(); oops('#editErr', e.message); } finally { lock(false); }
}
async function remove() {
  const p = cur.p; if (busy || !await ask('Delete this post?', 'It will not be published. This cannot be undone here.', 'Delete')) return;
  if (going(p)) return oops('#editErr', 'This post is being published now, so it can no longer be deleted.');
  lock(true);
  try {
    await commit('delete post from Postify Live', t => { const old = t.files.filter(f => f.path.startsWith(`${p.box}/${p.name}/`)); if (!old.length) throw new Oops('This post was just published or changed somewhere else. Close this and refresh.'); return old.map(f => put(f.path, null)); });
    shut(); toast('Post deleted'); await load(true).catch(() => {});
  } catch (e) { oops('#editErr', e.message); } finally { lock(false); }
}
const lock = on => { busy = on; ['#save', '#del', '#close'].forEach(s => $(s).disabled = on); };
const shut = () => { cur.url.forEach(u => URL.revokeObjectURL(u)); cur.el = null; $('#media').replaceChildren(); $('#sheet').close(); };
const ask = (h, t, yes) => new Promise(r => { const d = $('#ask'), [no, ok] = d.querySelectorAll('button'); d.querySelector('h2').textContent = h; d.querySelector('p').textContent = t; ok.textContent = yes; ok.onclick = () => { r(true); d.close(); }; no.onclick = () => d.close(); d.onclose = () => r(false); d.showModal(); });
let tt; const toast = m => { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, 5000); };

// ---------- the password: it locks the GitHub key, and the locked key is kept in the repository ----------
// Anyone can download the locked key and try passwords on it, so weak ones are refused and every try is made slow.
const LOCK = 'live-key.json', ROUNDS = 1500000;
const WORDS = ('apple arrow autumn badge baker bamboo banana basket beach bell berry bird blanket blue board boat bottle bread brick bridge brown brush bucket butter button cabin cactus camel camera candle canvas carpet carrot castle cedar chair chalk cherry chess circle clay clock cloud clover coat coconut coffee copper coral corner cotton cricket crown cup curtain daisy dancer desert desk diamond dinner dolphin donkey door dragon drum eagle earth east echo eight elbow engine evening falcon family farm feather fern field finger fire fish five flag flame flower flute forest fork fountain fox frame frog garden garlic gate giant ginger glass globe goat gold grape grass green guitar hammer harbor hat hazel helmet hill honey horse house ice island ivory jacket jasmine jelly jewel jungle kettle kite kitten ladder lake lamp lantern leaf lemon letter light lily lion lotus lunch magnet mango maple marble market meadow melon metal middle milk mint mirror monkey moon morning mountain museum napkin needle nest night nine north number oak ocean olive onion orange orchid otter owl paddle paint palace palm panda paper parrot peach peacock pearl pebble pencil pepper piano picnic pillow pine planet plate pocket pond potato prince pumpkin purple puzzle quilt rabbit radio rain rainbow ribbon rice river road robin rocket roof root rope rose ruby saddle sail salt sand scarf school seed seven shadow sheep shell ship silver singer sky snow soap sofa spice spoon spring square star station stone storm summer sun swan table tea teapot temple tiger tomato tower train tree tulip turtle umbrella valley vanilla velvet village violet violin wagon wall walnut water whale wheat wheel whistle white willow window winter wolf wood yellow yogurt zebra').split(' ');
const suggest = () => [...crypto.getRandomValues(new Uint32Array(6))].map(n => WORDS[n % WORDS.length]).join('-');
const weak = p => p.length < 16 || new Set(p.toLowerCase()).size < 8 || /houz|postify|akash|password|qwerty|12345|instagram/i.test(p);
const enc = u => btoa(String.fromCharCode(...new Uint8Array(u))), dec = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
async function lockKey(pass, salt, rounds) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass.normalize('NFKC').trim()), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function savePassword(pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await lockKey(pass, salt, ROUNDS), new TextEncoder().encode(key));
  const t = JSON.stringify({ v: 1, rounds: ROUNDS, salt: enc(salt), iv: enc(iv), data: enc(data) });
  const sha = (await gh('POST', `${R}/git/blobs`, { content: t, encoding: 'utf-8' })).sha;
  await commit('new password for Postify Live', () => [put(LOCK, sha)]); return JSON.parse(t);
}
async function readLock() { return JSON.parse(atob((await gh('GET', `${R}/contents/${LOCK}`)).content.replace(/\s/g, ''))); }

// ---------- signing in ----------
let locked = null;
function mode(m) { $('#passin').hidden = m !== 'pass'; $('#keybox').hidden = m !== 'key'; $('#toPass').hidden = !locked; if (m === 'key' && !$('#np').value) $('#np').value = suggest(); }
async function gate(m, want) {
  key = ''; $('#app').hidden = $('#bar').hidden = true; $('#gate').hidden = false; oops('#gateErr', m);
  if (!locked) { try { locked = await readLock(); } catch (e) { if (e.status === 404) want = 'key'; } }
  if (!key) mode(want || 'pass');
}
async function enter() {
  await gh('GET', R); $('#gate').hidden = true; $('#app').hidden = $('#bar').hidden = false; await load();
}
const prove = () => gh('POST', `${R}/git/blobs`, { content: 'ok', encoding: 'utf-8' });      // proves that this key may save
const working = (b, on, t) => { $(b).disabled = on; $(b).textContent = on ? t : 'Sign in'; };
$('#passin').onsubmit = async e => {
  e.preventDefault(); oops('#gateErr'); working('#enter2', true, 'Checking…');
  try {
    locked = await readLock().catch(x => { if (locked) return locked; throw x.status === 404 ? new Oops('No password has been made yet. Sign in with a GitHub key first.') : x; });
    let k; try { k = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: dec(locked.iv) }, await lockKey($('#pw').value, dec(locked.salt), locked.rounds), dec(locked.data))); } catch { throw new Oops('That password is not right.'); }
    key = k; try { await prove(); } catch (x) { if (x.status === 401) { store.clear(); await gate('The password is right, but the GitHub key behind it has expired or was deleted. Make a new key below.', 'key'); return; } throw x; }
    store.set(key, $('#keep2').checked); $('#pw').value = ''; await enter();
  } catch (x) { store.clear(); await gate(x.message, 'pass'); } finally { working('#enter2', false); }
};
$('#signin').onsubmit = async e => {
  e.preventDefault(); oops('#gateErr'); const pass = $('#mkpw').checked ? $('#np').value.trim() : '';
  if ($('#mkpw').checked && weak(pass)) return oops('#gateErr', 'This password is too easy to guess. Use at least 16 characters without your name or brand, or press “Suggest another”.');
  key = $('#key').value.trim(); working('#enter', true, 'Signing in…');
  try { await prove(); if (pass) locked = await savePassword(pass);
    store.set(key, $('#keep').checked); $('#key').value = $('#np').value = ''; await enter(); if (pass) toast('Password saved. Use it on your other devices.'); } catch (x) { store.clear(); await gate(x.message, 'key'); } finally { working('#enter', false); }
};
$('#toKey').onclick = () => { oops('#gateErr'); mode('key'); }; $('#toPass').onclick = () => { oops('#gateErr'); mode('pass'); };
$('#copy').onclick = async () => { try { await navigator.clipboard.writeText($('#np').value.trim()); toast('Password copied'); } catch { $('#np').select(); } };
$('#again').onclick = () => { $('#np').value = suggest(); }; $('#mkpw').onchange = () => { $('#newpw').hidden = !$('#mkpw').checked; };
const fresh = async quiet => { try { await load(quiet); } catch (e) { if (e.status === 401) { store.clear(); gate(e.message); } else if (quiet) toast(e.message); else { const b = el('div', 'empty'); b.append(el('b', '', 'Your posts did not load'), e.message); $('#list').replaceChildren(b); } } };
$('#out').onclick = () => { store.clear(); cache.clear(); S = { queue: [], posted: [], failed: [] }; $('#list').replaceChildren(); gate(); };
$('#reload').onclick = () => fresh();
document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; draw(); });
$('#add').onclick = () => open(null); $('#close').onclick = () => { if (!busy) shut(); }; $('#sheet').oncancel = e => { if (busy) e.preventDefault(); };
$('#ai').onclick = () => copy(aiPrompt(), 'Copied. Paste it in ChatGPT or Claude with your photo.'); $('#copycap').onclick = () => copy([$('#cap').value.trim(), $('#tags').value.trim()].filter(Boolean).join('\n\n'), 'Caption copied');
$('#files').onchange = chosen; $('#cov').oninput = seek; $('#cap').oninput = $('#tags').oninput = count; $('#save').onclick = save; $('#del').onclick = remove; $('#edit').onsubmit = e => e.preventDefault();
addEventListener('beforeunload', e => { if (busy) e.preventDefault(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && key && !$('#app').hidden && !$('#sheet').open) fresh(true); });
setInterval(() => { if (!document.hidden && key && !$('#app').hidden && !$('#sheet').open) fresh(true); }, 60000);
$('#rn').textContent = REPO.split('/')[1];
$('#mk').href = 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({ name: 'Postify Live', description: 'Lets the Postify Live page schedule posts', target_name: REPO.split('/')[0], expires_in: '365', contents: 'write', actions: 'write' });
key = store.get();
if (key) enter().catch(e => { if ([401, 404].includes(e.status)) { store.clear(); gate(e.message); } else { $('#gate').hidden = true; $('#app').hidden = $('#bar').hidden = false; const b = el('div', 'empty'); b.append(el('b', '', 'Your posts did not load'), e.message); $('#list').replaceChildren(b); } }); else gate();
