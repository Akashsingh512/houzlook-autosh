/* Postify Helper side panel. Talks to the Postify dashboard on this PC (127.0.0.1:8765) and drives the open tab via agent.js. */
const API = 'http://127.0.0.1:8765';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const HINTS = {houzz: 'On Houzz, use your professional profile: Your Houzz, Profile, Projects. Teach "Add project" as the first step. Ideabooks only save other people\'s photos.',
  justdial: 'Open your business listing page where you add photos, logged in.'};
const KNOWN = [['justdial', 'justdial', 'Justdial'], ['houzz', 'houzz', 'Houzz'], ['sulekha', 'sulekha', 'Sulekha'], ['nobroker', 'nobroker', 'NoBroker'],
  ['housing.com', 'nobroker', 'Housing.com'], ['magicbricks', 'nobroker', 'MagicBricks'], ['behance', 'behance', 'Behance'],
  ['businessconnect.apple', 'apple', 'Apple Business Connect'], ['quora', 'quora', 'Quora'], ['business.google', 'gbp', 'Google Business Profile']];
const STEPS = [['start', 'button that opens the upload form, like "Add project" (skip if the upload box is already showing)', false], ['upload', 'photo upload button or box', true], ['title', 'photo title box', false], ['text', 'description / caption box', false], ['post', 'Post / Save / Submit button', true]];

let posts = [], recipes = {}, tab = null, pick = null, localFiles = [], teaching = null, busy = false, stage = '';

/* ---------- helpers ---------- */
async function api(path, body) {
  const r = await fetch(API + path, body ? {method: 'POST', body: JSON.stringify(body)} : {});
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'Postify request failed');
  return j;
}
function log(msg, kind = '') {
  const l = $('#log');
  if (l.querySelector('.m')) l.innerHTML = '';
  const d = document.createElement('div');
  d.className = kind;
  d.textContent = new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'}) + '  ' + msg;
  l.prepend(d);
}
const host = () => { try { return new URL(tab.url).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
const siteInfo = () => { const h = host(); const k = KNOWN.find(([m]) => h.includes(m)); return k ? {key: k[1], name: k[2]} : {key: h, name: h}; };
const isWeb = () => tab && /^https?:/.test(tab.url || '');
const today = () => new Date().toISOString().slice(0, 10);
const clip = (t, n) => { t = (t || '').trim(); return t.length <= n ? t : t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…'; };
const fileUrl = (p, f) => `${API}/file?bucket=${p.bucket}&name=${encodeURIComponent(p.name)}&file=${encodeURIComponent(f)}`;

async function inject(func, args = []) {
  await chrome.scripting.executeScript({target: {tabId: tab.id}, files: ['agent.js']});
  const [r] = await chrome.scripting.executeScript({target: {tabId: tab.id}, func, args});
  return r ? r.result : null;
}
async function saveRecipes() { await api('/api/ext/recipes', {recipes}); }

/* ---------- load ---------- */
async function load() {
  try {
    const s = await api('/api/state');
    posts = [...s.queue, ...s.posted.slice(0, 15)];
    recipes = await api('/api/ext/recipes');
    $('#conn').innerHTML = '<span class="dot ok"></span>Postify connected';
  } catch (e) {
    $('#conn').innerHTML = '<span class="dot bad"></span>Postify not running';
    posts = [];
  }
  [tab] = await chrome.tabs.query({active: true, currentWindow: true});
  render();
}

/* ---------- render ---------- */
function render() { renderSite(); renderPosts(); renderActions(); }

function renderSite() {
  const el = $('#site');
  if (!isWeb()) { el.innerHTML = '<h3>Open a website tab</h3><p class="m" style="margin:0">Go to the Justdial page where you add photos, then come back here.</p>'; return; }
  const h = host(), r = recipes[h], si = siteInfo();
  if (teaching) {
    el.innerHTML = `<h3>Teaching ${esc(si.name)}</h3><p class="m" style="margin:0">Click each item on the page when asked. The click is only recorded, nothing is pressed.</p>
     <ol class="steps">${STEPS.map(([k, l, req], i) => `<li class="${i < teaching.i ? 'done' : i === teaching.i ? 'now' : ''}">${l}${req ? '' : ' (optional)'}${teaching.r[k] ? ' ✓' : i < teaching.i ? ' (skipped)' : ''}</li>`).join('')}</ol>
     <div class="row" style="margin-top:8px"><button class="sec" id="skip">${STEPS[teaching.i] && !STEPS[teaching.i][2] ? 'Skip this one' : 'Skip'}</button><button class="bad" id="stopT">Stop teaching</button></div>`;
    $('#skip').onclick = () => inject(() => window.__postify.cancelTeach());
    $('#stopT').onclick = () => { teaching.stop = true; inject(() => window.__postify.cancelTeach()); };
    return;
  }
  if (!r) {
    el.innerHTML = `<h3>${esc(si.name)}: not taught yet</h3><p class="m" style="margin:0 0 8px">Open the exact page where you add photos (logged in). Then press Teach and click the upload box, the text boxes and the Post button once. It only takes a minute.</p>${HINTS[si.key] ? `<p class="m" style="margin:0 0 8px;color:#fcd34d">${HINTS[si.key]}</p>` : ''}
     <button id="teach">Teach this page</button>`;
    $('#teach').onclick = teach;
    return;
  }
  el.innerHTML = `<h3>${esc(si.name)} <span class="tag ok">taught</span></h3>
   <p class="m" style="margin:0">Knows: ${STEPS.filter(([k]) => r[k]).map(([, l]) => l.split(' ')[0]).join(', ')}. ${r.url && r.url !== tab.url ? `<a href="#" id="go" style="color:#a5b4fc">Open the taught page</a>` : ''}</p>
   <label for="succ">Text the site shows after a successful post (helps confirm it worked)</label><input id="succ" value="${esc(r.success || '')}" placeholder="for example: uploaded successfully">
   <div class="row"><div style="flex:1"><label for="max">Max caption length</label><input id="max" type="number" value="${r.maxLen || 1000}"></div><div style="flex:1"><label for="photos">Max photos per post</label><input id="photos" type="number" value="${r.maxPhotos || 5}"></div></div>
   <label class="sw"><input type="checkbox" id="auto" ${r.auto ? 'checked' : ''}> Allow auto-click Post on this site (once a day at most)</label>
   <div class="row"><button class="sec" id="reteach">Teach again</button><button class="sec" id="forget">Forget this site</button></div>`;
  const upd = async () => { r.success = $('#succ').value.trim(); r.maxLen = +$('#max').value || 1000; r.maxPhotos = +$('#photos').value || 5; r.auto = $('#auto').checked; await saveRecipes(); renderActions(); };
  ['#succ', '#max', '#photos', '#auto'].forEach(s => $(s).onchange = upd);
  $('#reteach').onclick = teach;
  $('#forget').onclick = async () => { if (!confirm('Forget what was taught for ' + h + '?')) return; delete recipes[h]; await saveRecipes(); render(); };
  if ($('#go')) $('#go').onclick = e => { e.preventDefault(); chrome.tabs.update(tab.id, {url: r.url}); };
}

function renderPosts() {
  const si = siteInfo();
  $('#posts').innerHTML = posts.map((p, i) => {
    const img = (p.images || [])[0], done = p.kit && p.kit[si.key];
    return `<div class="post ${pick === i ? 'on' : ''}" data-i="${i}">${img ? `<img src="${fileUrl(p, img)}" alt="">` : '<div class="ph"></div>'}
     <div><b>${esc((p.caption || p.title).split('\n')[0])}</b><span class="tag">${p.bucket === 'queue' ? 'scheduled' : 'posted'}</span> <span class="tag">${(p.images || []).length} photo(s)</span>${done ? ` <span class="tag ok">done on ${esc(si.name)}</span>` : ''}</div></div>`;
  }).join('') || '<p class="m">No posts found. Is the Postify dashboard running?</p>';
  document.querySelectorAll('.post').forEach(d => d.onclick = () => { pick = +d.dataset.i; localFiles = []; renderPosts(); renderActions(); });
  const p = posts[pick], el = $('#detail');
  if (!p) { el.innerHTML = ''; return; }
  const r = recipes[host()] || {};
  el.innerHTML = `<label>Photos to upload</label><div class="thumbs">${(p.images || []).map((f, i) => `<label><input type="checkbox" class="ph" value="${esc(f)}" ${i < (r.maxPhotos || 5) ? 'checked' : ''}><img src="${fileUrl(p, f)}" alt=""></label>`).join('')}
    ${localFiles.map(f => `<label><img src="${f.url}" alt=""></label>`).join('')}</div>
   <div class="row" style="margin-top:6px"><label class="sec" style="margin:0;cursor:pointer;padding:6px 10px;border-radius:9px;background:var(--r);border:1px solid var(--l);color:var(--tx)">+ Photos from this PC<input type="file" id="local" accept="image/*" multiple hidden></label></div>
   <label for="ttl">Title</label><input id="ttl" value="${esc(clip((p.caption || '').split('\n')[0], 90))}">
   <label for="txt">Description</label><textarea id="txt">${esc(clip((p.caption || '') + (p.hashtags ? '\n\n' + p.hashtags : ''), r.maxLen || 1000))}</textarea>`;
  $('#local').onchange = e => { localFiles = [...e.target.files].map(f => ({file: f, url: URL.createObjectURL(f)})); renderPosts(); };
}

function renderActions() {
  const el = $('#actions'), r = isWeb() && recipes[host()], p = posts[pick];
  if (!r) { el.innerHTML = '<h3>2. Fill or post</h3><p class="m" style="margin:0">Teach this page first.</p>'; return; }
  el.innerHTML = `<h3>2. Fill or post</h3><p class="m" style="margin:0 0 8px">${p ? 'Ready.' : 'Pick a post above.'} ${r.auto ? 'Auto-click is <b>on</b> for this site: it waits a random 10 to 60 seconds with a Cancel button, then clicks Post.' : 'Auto-click is off for this site, so you click Post yourself.'}</p>
   <div class="row"><button id="fill" ${p && !busy ? '' : 'disabled'}>Fill this page</button>${r.auto ? `<button id="post" ${p && !busy ? '' : 'disabled'}>Fill and Post</button>` : ''}
   <button class="sec" id="mark" ${p ? '' : 'disabled'}>Mark as done</button></div>`;
  if ($('#fill')) $('#fill').onclick = () => go(false);
  if ($('#post')) $('#post').onclick = () => go(true);
  $('#mark').onclick = () => markDone('manual');
}

/* ---------- teach ---------- */
async function teach() {
  if (!isWeb()) return;
  teaching = {i: 0, r: {url: tab.url}, stop: false};
  for (; teaching.i < STEPS.length; teaching.i++) {
    renderSite();
    const [k, label, req] = STEPS[teaching.i];
    let res = null;
    try { res = await inject((l, kind) => window.__postify.teach(l, kind), [label, k]); } catch (e) { log('Could not use this page: ' + e.message, 'err'); break; }
    if (teaching.stop) break;
    if (res) teaching.r[k] = res;
    else if (req) { log(`The ${label} is needed. Teaching stopped.`, 'err'); teaching.stop = true; break; }
  }
  const r = teaching.r, ok = !teaching.stop && r.upload && r.post;
  teaching = null;
  if (ok) {
    const old = recipes[host()] || {};
    recipes[host()] = {...r, success: old.success || '', maxLen: old.maxLen || 1000, maxPhotos: old.maxPhotos || 5, auto: !!old.auto, taught: new Date().toISOString()};
    await saveRecipes();
    log(`Learned ${siteInfo().name}.` + (r.upload.hasInput ? '' : ' Note: no file input was found under the upload box; it will try drag-and-drop.'), 'ok');
  }
  render();
}

/* ---------- fill / post ---------- */
const b64 = buf => { let s = ''; const u8 = new Uint8Array(buf); for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
async function payload() {
  const p = posts[pick], files = [];
  for (const f of [...document.querySelectorAll('.thumbs input.ph:checked')].map(x => x.value)) {
    const res = await fetch(fileUrl(p, f));
    files.push({name: f, type: res.headers.get('content-type') || 'image/jpeg', b64: b64(await res.arrayBuffer())});
  }
  for (const lf of localFiles) files.push({name: lf.file.name, type: lf.file.type || 'image/jpeg', b64: b64(await lf.file.arrayBuffer())});
  return {files, title: $('#ttl').value.trim(), text: $('#txt').value.trim()};
}

async function go(click) {
  const r = recipes[host()], p = posts[pick], si = siteInfo();
  if (!r || !p) return;
  if (click) {
    const last = (await chrome.storage.local.get('last_' + host()))['last_' + host()];
    if (last === today()) { log(`Already auto-posted on ${si.name} today. Use Fill, or try tomorrow. (Keeps the account safe.)`, 'err'); return; }
  }
  busy = true; stage = ''; renderActions();
  try {
    const pl = await payload();
    if (!pl.files.length && r.upload) log('No photos selected. Only the text will be filled.');
    log(click ? `Filling ${si.name} and posting...` : `Filling ${si.name}...`);
    let res;
    try {
      res = await inject((rc, py, op) => window.__postify.run(rc, py, op), [r, pl, {click, waitMin: 10, waitMax: 60}]);
    } catch (e) {
      // The page reloaded after the click, so the result never came back. Check for the success text on the new page.
      if (stage === 'clicked') {
        await new Promise(x => setTimeout(x, 4000));
        const okNow = r.success ? await inject(t => window.__postify.successNow(t), [r.success]).catch(() => false) : false;
        res = okNow ? {status: 'posted'} : {status: 'unsure', msg: 'The page reloaded after clicking Post. Check that the photo is there.'};
      } else throw e;
    }
    if (!res) res = {status: 'error', msg: 'No answer from the page.'};
    if (res.status === 'posted') { await chrome.storage.local.set({['last_' + host()]: today()}); await markDone('auto ' + new Date().toLocaleString()); log(`Posted to ${si.name}.`, 'ok'); }
    else if (res.status === 'filled') log(`Filled (${res.photos || 0} photo(s)). Check the page and click Post yourself, then press Mark as done.`, 'ok');
    else if (res.status === 'cancelled') log('Cancelled. Nothing was posted.');
    else log(res.msg || res.status, 'err');
    if (res.status === 'unsure') await chrome.storage.local.set({['last_' + host()]: today()});
  } catch (e) { log(e.message, 'err'); }
  busy = false; renderActions();
}

async function markDone(how) {
  const p = posts[pick], si = siteInfo();
  if (!p) return;
  try { const j = await api('/api/kit', {bucket: p.bucket, name: p.name, site: si.key, done: true, how}); p.kit = j.kit; renderPosts(); if (how === 'manual') log(`Marked as done on ${si.name}.`, 'ok'); }
  catch (e) { log('Could not save to Postify: ' + e.message, 'err'); }
}

chrome.runtime.onMessage.addListener(m => { if (m && m.type === 'postify-stage') stage = m.stage; });
chrome.tabs.onActivated.addListener(() => { if (!teaching && !busy) load(); });
chrome.tabs.onUpdated.addListener((id, ch) => { if (tab && id === tab.id && ch.status === 'complete' && !teaching && !busy) load(); });
load();
