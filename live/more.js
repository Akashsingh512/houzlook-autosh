/* Calendar, Activity, Settings, Help and the share kit. Uses the helpers in app.js. */
'use strict';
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
const XNOTE = {threads: 'Threads shows the first 500 characters of your caption and one hashtag.',
  pinterest: 'Pinterest uses the first line as the pin title and links the pin to your website.',
  bluesky: 'Bluesky takes up to 4 photos and about 300 characters. Videos are skipped there.',
  reddit: 'Reddit uses the first line as the post title. Videos are skipped there.',
  flickr: 'Flickr uploads each photo separately.', youtube: 'YouTube takes videos only.'};

const btn = (t, fn, cls = 'ghost') => { const b = el('button', cls, t); b.type = 'button'; b.onclick = fn; return b; };
const card = (t, sub) => { const c = el('section', 'card box'); c.append(el('h2', '', t)); if (sub) c.append(el('p', 'hint', sub)); return c; };
let uid = 0;
function labelled(name, tag, val, fn, type) { const d = el('div', 'fld'), l = el('label', '', name), i = el(tag); i.id = l.htmlFor = 'f' + (++uid); if (type) i.type = type; if (tag === 'textarea') i.rows = 3; i.value = val ?? ''; if (fn) i.oninput = () => fn(i.value); d.append(l, i); d.input = i; return d; }
function tick(name, on, fn) { const l = el('label', 'check'), i = el('input'); i.type = 'checkbox'; i.checked = !!on; if (fn) i.onchange = () => fn(i.checked, i); l.append(i, name); l.input = i; return l; }
const copy = async (t, done) => { try { await navigator.clipboard.writeText(t); toast(done); } catch { toast('This browser did not allow copying.'); } };
const connected = () => new Set(status.connected || [...MAIN3, ...(cfg.default_platforms || []), ...S.posted.flatMap(p => Object.keys(p.done || {}))]);
const ago = t => { const m = Math.max(0, Math.round((Date.now() - Date.parse(t)) / 6e4)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };

// ---------- calendar ----------
let month = '', picked = '';
function calendarView(box) {
  const today = nowIST().slice(0, 10); month ||= today.slice(0, 7); picked ||= today;
  const move = n => { const d = new Date(month + '-15T00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); month = d.toISOString().slice(0, 7); draw(); };
  const head = el('div', 'calhead'), all = [...S.queue, ...S.failed, ...S.posted], by = {}; all.forEach(p => (by[p.when.slice(0, 10)] ||= []).push(p));
  head.append(btn('Previous', () => move(-1)), el('h2', '', say(month + '-15T00:00', { month: 'long', year: 'numeric' })), btn('Next', () => move(1)));
  const g = el('div', 'cal'); ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach(d => g.append(el('span', 'wd', d)));
  const first = new Date(month + '-01T00:00Z'), days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  for (let i = 0; i < (first.getUTCDay() + 6) % 7; i++) g.append(el('span'));
  for (let d = 1; d <= days; d++) {
    const k = `${month}-${String(d).padStart(2, '0')}`, ps = by[k] || [], b = btn('', () => { picked = k; draw(); }, 'day' + (k === today ? ' today' : '') + (k < today ? ' past' : ''));
    b.setAttribute('aria-pressed', k === picked); b.setAttribute('aria-label', `${say(k + 'T00:00', { day: 'numeric', month: 'long' })}, ${ps.length} posts`); b.append(el('span', '', d));
    const e = el('span', 'evs'); ps.sort((x, y) => ms(x.when) - ms(y.when)).slice(0, 3).forEach(p => e.append(el('i', p.box, clock(p.when)))); b.append(e); g.append(b);
  }
  box.append(head, g, el('h3', '', dayName(picked + 'T00:00')));
  const ps = by[picked] || []; ps.forEach(p => box.append(row(p))); if (!ps.length) box.append(el('p', 'hint', 'No posts on this day.'));
  if (picked >= today) box.append(btn('Add a post on this day', () => { const taken = new Set(S.queue.map(p => p.when)), s = slots().map(t => `${picked}T${t}`).find(w => ms(w) > ms(nowIST()) + 6e5 && !taken.has(w)); open(null, s || (picked === today ? iso(ms(nowIST()) + 36e5) : picked + 'T20:00')); }));
}

// ---------- activity ----------
const RESULT = { success: ['good', 'Worked'], failure: ['er', 'Failed'], cancelled: ['late', 'Stopped'] };
function activityView(box) {
  const a = card('Accounts'), p = card('Cloud publisher', 'It looks for posts to publish about every 5 minutes, even when your laptop is off.'), h = card('Latest changes');
  const list = el('ul', 'lines'), line = (l, n, v, c) => { const li = el('li'); li.append(el('b', '', n), el('span', c || '', v)); l.append(li); };
  [['Instagram', status.instagram?.username && '@' + status.instagram.username], ['Facebook', status.page?.name], ['Threads', status.threads?.username && '@' + status.threads.username]].forEach(([n, v]) => line(list, n, v || 'Not connected', v ? 'good' : 'er'));
  [...connected()].filter(x => !MAIN3.includes(x)).forEach(x => line(list, NAMES[x] || x, 'Connected', 'good'));
  a.append(list); (status.problems || []).forEach(t => a.append(el('p', 'err', t)));
  a.append(el('p', 'hint', status.checked_at ? `Last checked ${say(status.checked_at.replace(' ', 'T'), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : 'Not checked yet'), btn('Check the accounts now', b => start('verify', 'Checking. The result shows here in about a minute.')));
  const runs = el('ul', 'lines'), log = el('ul', 'lines'); runs.append(el('li', '', 'Loading…')); log.append(el('li', '', 'Loading…'));
  p.append(runs, btn('Publish due posts now', () => start('once', 'Started. Posts whose time has come go out in a few minutes.'))); h.append(log);
  const g = el('div', 'two-up'); g.append(a, p); box.append(g, h);
  gh('GET', `${R}/actions/workflows/post.yml/runs?per_page=8`).then(r => { runs.replaceChildren(); r.workflow_runs.forEach(x => { const [c, t] = RESULT[x.conclusion] || ['late', 'Running now']; line(runs, ago(x.created_at), t, c); }); }).catch(e => runs.replaceChildren(el('li', '', e.message)));
  gh('GET', `${R}/commits?per_page=10`).then(r => { log.replaceChildren(); r.forEach(x => line(log, x.commit.message.split('\n')[0].slice(0, 90), ago(x.commit.committer.date))); }).catch(e => log.replaceChildren(el('li', '', e.message)));
}
async function start(cmd, done) { try { await gh('POST', `${R}/actions/workflows/post.yml/dispatches`, { ref: 'main', inputs: { cmd } }); toast(done); if (cmd === 'verify') setTimeout(() => fresh(true), 75000); } catch (e) { toast(e.message); } }

// ---------- settings ----------
const theme = t => { t ? document.documentElement.dataset.theme = t : delete document.documentElement.dataset.theme; };
try { theme(localStorage.getItem('postifyTheme')); } catch { /* follows the device */ }
function settingsView(box) {
  const on = connected(), def = new Set(cfg.default_platforms || MAIN3), g = el('div', 'stack');
  const a = card('Platforms', 'Ticked platforms are chosen by default for a new post. Each post can still change them.'), b = card('Posting'), c = card('Captions'), d = card('Laptop', 'These work only while Postify is running on your laptop.'), e = card('Look of this page');
  const pl = Object.entries(NAMES).map(([k, n]) => { const t = tick(n + (on.has(k) ? '' : ' (not connected)'), def.has(k) && on.has(k)); t.input.disabled = !on.has(k); t.key = k; a.append(t); return t; });
  a.append(el('p', 'hint', 'To connect another platform, open Settings in Postify on your laptop. Those sign-ins need the laptop.'));
  const sl = labelled('Daily posting times, 24-hour, separated by commas', 'input', slots().join(', ')), gr = labelled('Skip a post that is later than this many minutes', 'input', cfg.late_grace_minutes ?? 120, null, 'number'), url = labelled('Your website', 'input', cfg.website_url || 'https://www.houzlook.com');
  b.append(sl, gr, url);
  const bn = labelled('Brand note: tone, language, what you sell', 'textarea', cfg.brand_note), ht = labelled('Default hashtags', 'textarea', cfg.default_hashtags), em = tick('Allow emojis in AI captions', cfg.caption_emojis); c.append(bn, ht, em);
  const ib = tick('Schedule files dropped in the Inbox folder', cfg.inbox_enabled !== false), at = tick('Start publishing on time from the laptop', cfg.auto_trigger !== false); d.append(ib, at);
  const look = el('div', 'chips'); let cur = ''; try { cur = localStorage.getItem('postifyTheme') || ''; } catch { /* default */ }
  [['', 'Same as my device'], ['dark', 'Dark'], ['light', 'Light']].forEach(([k, n]) => { const x = btn(n, () => { theme(k); try { k ? localStorage.setItem('postifyTheme', k) : localStorage.removeItem('postifyTheme'); } catch { /* until the page closes */ } look.querySelectorAll('button').forEach(y => y.setAttribute('aria-pressed', y === x)); }); x.setAttribute('aria-pressed', cur === k); look.append(x); }); e.append(look);
  const msg = el('p', 'err'), sv = btn('Save settings', async () => {
    const times = sl.input.value.split(',').map(x => x.trim()).filter(Boolean).map(x => x.padStart(5, '0')), late = +gr.input.value, chosen = pl.filter(t => t.input.checked).map(t => t.key); msg.textContent = '';
    if (!times.length || times.some(x => !/^([01]\d|2[0-3]):[0-5]\d$/.test(x))) return msg.textContent = 'Write the times like 09:00, 13:00, 18:00.';
    if (!(late >= 10 && late <= 1440)) return msg.textContent = 'The late limit must be between 10 and 1440 minutes.';
    if (!chosen.length) return msg.textContent = 'Tick at least one platform.';
    if (!/^https?:\/\/\S+\.\S+/.test(url.input.value.trim())) return msg.textContent = 'The website must start with https://';
    sv.disabled = true; sv.textContent = 'Saving…';
    try {
      const f = (await readTree()).files.find(x => x.path === 'config.json'), old = f ? await blobText(f.sha) : '{}';      // the newest copy, so changes made on the laptop are kept
      const next = { ...JSON.parse(old), default_platforms: chosen, auto_slots: [...new Set(times)].sort(), late_grace_minutes: late, website_url: url.input.value.trim(), brand_note: bn.input.value.trim(), default_hashtags: ht.input.value.trim(), caption_emojis: em.input.checked, inbox_enabled: ib.input.checked, auto_trigger: at.input.checked };
      const sha = (await gh('POST', `${R}/git/blobs`, { content: JSON.stringify(next, null, 2), encoding: 'utf-8' })).sha; await commit('settings from Postify Live', () => [put('config.json', sha)]); cfg = next; toast('Settings saved. Your laptop gets them too.');
    } catch (x) { msg.textContent = x.message; } finally { sv.disabled = false; sv.textContent = 'Save settings'; }
  }, 'main'); msg.setAttribute('role', 'alert'); g.append(a, b, c, d, msg, sv, e); box.append(g);
}

// ---------- help ----------
function helpView(box) {
  const g = el('div', 'stack');
  [['Can I turn my laptop off?', 'Yes. Everything you schedule here is published from the cloud.'],
    ['How do I write a caption with AI?', 'In a new post, press “Copy AI prompt”. Paste it into ChatGPT or Claude together with your photo, then paste the answer back here. On the laptop, “Generate with AI” does it in one step.'],
    ['A post is under Failed. What now?', 'Open it to see the reason, then choose a new time or “Post now”. Platforms that already worked are not posted twice.'],
    ['Why can’t I change a post?', 'From 2 minutes before its time it may already be going out, so it is locked.'],
    ['My password is lost, or someone else knows it', 'On GitHub, delete the old “Postify Live” key. Make a new one, sign out here, choose “Use a GitHub key” and set a new password.'],
    ['What works only on the laptop?', 'The Inbox folder, one-step AI captions, connecting new platforms and the Postify Helper browser extension.'],
    ['Who can see my posts?', 'Only someone with your password can post or change anything. The repository is public though, so scheduled photos and captions can be seen there.']].forEach(([q, a]) => { const d = el('details', 'card box'); d.append(el('summary', '', q), el('p', '', a)); g.append(d); });
  box.append(g);
}

// ---------- share kit: sites that have no automatic posting ----------
function kitView(box, p) {
  box.replaceChildren(); box.hidden = !p || p.box === 'failed'; if (box.hidden) return;
  const kit = { ...(p.meta.kit || {}) }, s = el('summary'), count = () => { s.textContent = `Share on other sites (${MANUAL.filter(m => kit[m[0]]).length} of ${MANUAL.length} done)`; }; count();
  const acts = el('div', 'chips'); acts.append(btn('Copy caption', () => copy([p.caption, p.tags].filter(Boolean).join('\n\n'), 'Caption copied')));
  p.images.forEach((f, i) => { const a = el('a', 'ghost', `Photo ${i + 1}`); a.href = raw(p, f); a.target = '_blank'; a.rel = 'noopener'; acts.append(a); });
  box.append(s, el('p', 'hint', 'These sites cannot be posted to automatically. Copy the caption, open the site and paste. Tick it when done.'), acts);
  MANUAL.forEach(([k, n, u, how]) => {
    const r = el('div', 'site'), a = el('a', '', 'Open'), t = tick(n, kit[k], async (v, i) => {
      if (busy) { i.checked = !v; return; } busy = i.disabled = true; v ? kit[k] = 'manual' : delete kit[k];
      try { const path = `${p.box}/${p.name}/post.json`, meta = { ...p.meta, kit: { ...kit } }, sha = (await gh('POST', `${R}/git/blobs`, { content: JSON.stringify(meta, null, 2), encoding: 'utf-8' })).sha;
        await commit('share kit from Postify Live', t => { if (going(p) || !t.files.some(f => f.path === path && f.sha === p.files['post.json'])) throw new Oops('This post was just changed. Close it and refresh.'); return [put(path, sha)]; }); p.meta = meta; p.files['post.json'] = sha; cache.set(sha, JSON.stringify(meta)); count(); }
      catch (e) { v ? delete kit[k] : kit[k] = 'manual'; i.checked = !v; toast(e.message); } finally { busy = i.disabled = false; }
    }); a.href = u; a.target = '_blank'; a.rel = 'noopener'; const d = el('div'); d.append(t, el('span', 'hint', how)); r.append(d, a); box.append(r);
  });
}
