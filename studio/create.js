/* Create: brands, topic box, month plan and the editor. Drawing is in design.js, the server side in studio.py */
document.head.insertAdjacentHTML('beforeend', `<style>
.cr-brands{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:18px}
.cr-b{display:flex;align-items:center;gap:9px;border:1px solid var(--line);background:var(--surface);border-radius:12px;padding:7px 14px 7px 8px;cursor:pointer;color:var(--mut)}
.cr-b.on{border-color:var(--acc);color:var(--tx)}.cr-b i{width:26px;height:26px;border-radius:7px;background:#fff center/contain no-repeat;border:1px solid var(--line)}
.cr-make{padding:20px;border:1px solid var(--line);border-radius:18px;background:var(--surface);margin-bottom:26px}
.cr-row{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.cr-topic{flex:1;min-width:240px;font-size:16px;padding:13px 15px}
.cr-row .chip{display:inline-flex;gap:7px;align-items:center}.cr-row .grow{flex:1}
.cr-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(188px,45%),1fr));gap:18px 16px}
.cr-c{border:0;background:none;padding:0;text-align:left;cursor:pointer;min-width:0}
.cr-c .fr{position:relative;border-radius:14px;overflow:hidden;border:1px solid var(--line);background:var(--raised);aspect-ratio:4/5;display:grid;place-items:center;transition:border-color .15s,transform .15s}
.cr-c:hover .fr{border-color:var(--acc);transform:translateY(-2px)}.cr-c .fr>.kb{left:8px;bottom:8px}
.cr-c .idea{padding:18px;color:var(--tx);font-size:16px;line-height:1.35;font-weight:600;align-self:start;justify-self:start;text-align:left;overflow-wrap:anywhere}
.cr-c .nm{display:block;margin:9px 2px 2px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.cr-c .mt2{display:flex;gap:8px;align-items:center;margin:0 2px;color:var(--mut);font-size:12.5px;min-height:22px}
.cr-wait{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:10px;background:rgba(10,12,16,.72);color:#fff;font-size:13px;text-align:center;padding:12px}.cr-wait svg{animation:spin 1.1s linear infinite}
.cr-ed{display:grid;grid-template-columns:minmax(0,372px) minmax(0,1fr);gap:28px;align-items:start}@media(max-width:1000px){.cr-ed{grid-template-columns:minmax(0,1fr)}}
.cr-pv{position:sticky;top:18px}@media(max-width:1000px){.cr-pv{position:static}}.cr-stage{border-radius:16px;overflow:hidden;border:1px solid var(--line);background:#000;width:max-content;max-width:100%}
.cr-tabs{display:flex;gap:7px;flex-wrap:wrap;margin:12px 0}.cr-tabs button{min-width:36px;height:34px;padding:0 10px;border-radius:9px;border:1px solid var(--line);background:var(--surface);color:var(--mut);cursor:pointer}.cr-tabs button.on{border-color:var(--acc);color:var(--tx);background:var(--raised)}
.cr-play{display:flex;gap:12px;align-items:center;margin-top:12px}.cr-play input{padding:0;accent-color:var(--acc)}
.cr-photos{display:flex;gap:9px;flex-wrap:wrap}.cr-ph{position:relative;width:74px;height:74px;border-radius:11px;border:2px solid transparent;background:var(--raised) center/cover;cursor:pointer;color:var(--mut);font-size:12px;padding:0}.cr-ph.on{border-color:var(--acc)}
.cr-ph .ai{position:absolute;left:4px;bottom:4px;font-size:10px;font-weight:700;color:#fff;background:rgba(0,0,0,.7);border-radius:5px;padding:0 5px;line-height:16px}
.cr-ph .rm{position:absolute;right:4px;top:4px;width:22px;height:22px;border-radius:7px;border:0;background:rgba(0,0,0,.7);color:#fff;display:grid;place-items:center;cursor:pointer}
.cr-icons{display:flex;gap:6px;flex-wrap:wrap}.cr-icons button{width:38px;height:38px;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--mut);cursor:pointer;display:grid;place-items:center;padding:0}.cr-icons button.on{border-color:var(--acc);color:var(--acc)}
.cr-icons svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.cr-col{display:flex;gap:16px;flex-wrap:wrap}.cr-col label{margin:0;display:flex;gap:9px;align-items:center;color:var(--tx)}.cr-col input{width:44px;height:34px;padding:2px;border-radius:9px;cursor:pointer}
.cr-opt{gap:10px 22px;margin-top:14px}.cr-opt .sw{margin:0}.cr-opt label{margin:0;color:var(--tx)}.cr-opt select{width:auto;padding:6px 10px}
.cr-ed textarea{min-height:74px}.cr-ed textarea.big{min-height:170px}.cr-sec{border-top:1px solid var(--line);margin-top:22px;padding-top:6px}
</style>`);

let CR = null, crBrand = localStorage.getItem('crBrand') || '', crView = 'board', crId = null, crSlide = 0, crFm = JSON.parse(localStorage.getItem('crFm') || '["carousel"]'), crFull = localStorage.getItem('crFull') !== '0', crN = localStorage.getItem('crN') || '8', crTopic = '', crTimer = null, crD = null, crSaveT = null, crPlay = null, crSaving = Promise.resolve(), crForm = null, crWaitPic = null;
const crB = () => CR.brands.find(b => b.id === crBrand) || CR.brands[0], crName = b => b.name.replace(/\*/g, '');
const crBusy = d => d.status === 'writing' || d.status === 'making';
const CF = { image: ['Image', 'image'], carousel: ['Carousel', 'layers'], reel: ['Reel', 'film'] }, CLOOK = { editorial: 'Editorial', bold: 'Bold', night: 'Night' };
const CFONT = { modern: 'Modern', elegant: 'Elegant', friendly: 'Friendly', strong: 'Strong' }, CMUS = { calm: 'Calm', bright: 'Bright', warm: 'Warm', none: 'No music' }, CLAY = { cover: 'Headline', point: 'One point', list: 'List', compare: 'Side by side', end: 'Closing' };
const CST = { idea: 'Idea', writing: 'Writing', draft: 'Draft', making: 'Making files', ready: 'Files ready', scheduled: 'Scheduled', posted: 'Posted', failed: 'Failed' };
const crPill = d => `<span class="pill p-${{ scheduled: 'scheduled', posted: 'posted', failed: 'failed', ready: 'posted', idea: 'due' }[d.status] || 'scheduled'}">${crBusy(d) ? { '': 'Waiting', pick: 'Photos', photo: 'Photos' }[d.what] || CST[d.status] : CST[d.status]}</span>`;
const crPay = d => { const b = CR.brands.find(x => x.id === d.brand); return { format: d.format, look: d.look, slides: d.slides, brand: b, url: f => `/studio/photo?brand=${b.id}&f=${f}` }; };
const crOpts = (o, v) => Object.entries(o).map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${l}</option>`).join('');

async function crLoad() { CR = await api('/api/studio/state'); if (!CR.brands.some(b => b.id === crBrand)) crBrand = CR.brands[0]?.id || ''; await Promise.all([...new Set(CR.brands.map(b => b.font))].map(Design.ready)); }
async function createView() { if (!CR) $('#main').innerHTML = '<div class="muted">Loading...</div>'; try { await crLoad(); } catch (e) { if (tab === 'create') $('#main').innerHTML = `<div class="errbox">${esc(e.message)}</div>`; return; } if (tab === 'create') crDraw(); }
function crStop() { if (crPlay) { cancelAnimationFrame(crPlay.raf); crPlay.audio?.pause(); crPlay = null; } }
function crDraw() {
  crStop(); clearTimeout(crTimer);
  if (!CR.brands.length) crView = 'brand';
  ({ board: crBoard, brand: crBrandForm, edit: crEdit })[crView]();
  crWatch();
}
/* while something is being written or made, look again every 1.5 s */
function crWatch() {
  clearTimeout(crTimer); if (!CR.drafts.some(crBusy) && !CR.planning.length && !crWaitPic) return;
  crTimer = setTimeout(async () => {
    if (tab !== 'create') return;
    const key = () => JSON.stringify([CR.drafts.map(d => [d.id, d.status, d.what, d.rev, d.error, d.hint]), CR.planning, CR.notes, CR.batch]), was = key(), old = CR.drafts;
    try { await crLoad(); } catch { return crWatch(); }
    if (tab !== 'create') return;
    if (crWaitPic && CR.wanted !== crWaitPic.id) crArrived();
    if (key() !== was) {
      const mine = CR.drafts.find(d => d.id === crId), before = old.find(d => d.id === crId);
      for (const d of CR.drafts) { const o = old.find(x => x.id === d.id); if (o && crBusy(o) && !crBusy(d) && !d.stopped) d.error ? toast(d.error, 'err') : (d.status !== 'idea' && d.rev !== o.rev || d.status !== 'draft') && d.status !== 'idea' && toast(`${d.topic.slice(0, 50)}: ${d.status === 'scheduled' ? 'approved and scheduled.' : d.status === 'ready' ? d.hint ? 'files are ready. Some photos are missing.' : 'files are ready.' : 'written.'}`), d.status === 'scheduled' && load(); }
      if (crView === 'board') { const y = scrollY, t = $('#cr_t'), at = document.activeElement === t && [t.selectionStart, t.selectionEnd]; crDraw(); if (at) { $('#cr_t').focus({ preventScroll: true }); $('#cr_t').setSelectionRange(...at); } scrollTo(0, y); return; }
      if (crView === 'edit' && (!mine || mine.status !== before?.status || !mine.what !== !before.what || mine.rev !== before?.rev && crBusy(before))) { crD = null; return crDraw(); }
    }
    document.querySelectorAll('[data-prog]').forEach(e => { const d = CR.drafts.find(x => x.id === e.dataset.prog); if (d) e.textContent = crProg(d); });
    crWatch();
  }, 1500);
}
const crProg = d => ({ photo: `Making photos: ${Math.round(d.p * 100)}%`, pick: 'Choosing your photos...', writing: 'Writing the words...', making: `Making the ${d.format === 'reel' ? 'video' : 'pictures'}: ${Math.round(d.p * 100)}%` })[d.what] || 'Waiting to start...';
const crWaitBox = d => `<div class="cr-wait">${ic('refresh', 24)}<span data-prog="${d.id}">${crProg(d)}</span></div>`;

/* ---------- board ---------- */
function crBoard() {
  const b = crB(), ds = CR.drafts.filter(d => d.brand === b.id).sort((x, y) => (x.when ? 1 : 0) - (y.when ? 1 : 0) || (x.when || '').localeCompare(y.when || '') || y.created - x.created), open = ds.filter(d => d.status === 'idea' || d.status === 'draft'), run = CR.batch.find(x => x.brand === b.id), plan = CR.planning.includes(b.id);
  const loose = ds.filter(d => !d.when), months = {}; ds.filter(d => d.when).forEach(d => (months[d.when.slice(0, 7)] ??= []).push(d));
  $('#main').innerHTML = `<div class="cr-brands">${CR.brands.map(x => `<button class="cr-b ${x.id === b.id ? 'on' : ''}" onclick="crPick('${x.id}')"><i style="background-image:url('${x.logo}')"></i>${esc(crName(x))}</button>`).join('')}
   <button class="btn ghost sm" onclick="crEditBrand('${b.id}')">${ic('edit', 15)}<span>Edit brand</span></button><button class="btn ghost sm" onclick="crEditBrand('')">${ic('plus', 15)}<span>Add brand</span></button><span class="grow"></span><button class="btn ${CR.ai ? 'ghost' : 'sec'} sm" id="cr_cf" onclick="crConnect()">${ic(CR.ai ? 'check' : 'image', 15)}<span>${CR.ai ? 'Cloudflare connected' : 'Connect Cloudflare (free AI photos)'}</span></button></div>
  <section class="cr-make"><div class="cr-row"><input class="cr-topic" id="cr_t" placeholder="Type one topic, like: small kitchen storage ideas" maxlength="200" value="${esc(crTopic)}"><button class="btn" id="cr_go">${ic('spark', 17)}<span>Create</span></button></div>
   <div class="cr-row" style="margin-top:14px">${Object.entries(CF).map(([k, [l, i]]) => `<button class="chip ${crFm.includes(k) ? 'on' : ''}" aria-pressed="${crFm.includes(k)}" onclick="crFmt('${k}')">${ic(i, 15)}${l}</button>`).join('')}<span class="grow"></span>
   <button class="btn sec" id="cr_plan" ${plan ? 'disabled' : ''}>${ic(plan ? 'refresh' : 'calendar', 16)}<span>${plan ? 'Planning the month...' : 'Plan a month'}</span></button></div>
   <div class="cr-row cr-opt"><label class="sw"><input type="checkbox" id="cr_full" ${crFull ? 'checked' : ''}><span></span>Complete post: words, photos and files</label>${crFm.includes('carousel') ? `<div class="cr-row"><label for="cr_n">Slides</label><select id="cr_n">${['Auto', 5, 6, 7, 8, 10].map(n => `<option ${String(n) === crN ? 'selected' : ''}>${n}</option>`).join('')}</select></div>` : ''}</div>
   ${CR.claude ? '' : `<div class="note warn" style="margin-top:14px">${ic('alert', 16)}<span>Claude Code was not found on this PC, so new posts cannot be written.</span></div>`}
   ${CR.notes[b.id] && !plan ? `<div class="note err" style="margin-top:14px">${ic('alert', 16)}<span>The month plan did not work: ${esc(CR.notes[b.id])}</span></div>` : ''}
   ${b.photos.length ? '' : `<div class="note" style="margin-top:14px">${ic('image', 16)}<span>Add your own project photos in Edit brand and the designs will use them.</span></div>`}</section>
  ${run ? `<div class="bar" id="cr_run">${ic('refresh', 17)}<b>${run.stop ? 'Finishing this post, then it stops.' : `Making ${run.at} of ${run.n}`}</b>${run.stop ? '' : `<button class="btn sec sm" id="cr_stop">${ic('x', 15)}<span>Stop after this post</span></button>`}</div>`
    : open.length ? `<div class="bar"><button class="btn" id="cr_all">${ic('spark', 17)}<span>Complete ${open.length > 1 ? `all ${open.length} posts` : '1 post'}</span></button><span class="muted">Words, photos and files. You approve each post after that.</span></div>` : ''}
  ${ds.length ? '' : `<div class="empty"><div class="ring">${ic('spark', 28)}</div><b>No posts here yet</b><span>Type a topic above, or plan a whole month at once. Nothing is published until you approve it.</span></div>`}
  ${loose.length ? `<div class="day"><b>No date yet</b></div><div class="cr-grid">${loose.map(crCard).join('')}</div>` : ''}
  ${Object.entries(months).map(([m, x]) => `<div class="day"><b>${new Date(m + '-01T00:00').toLocaleDateString([], { month: 'long', year: 'numeric' })}</b><span>${x.length} post${x.length > 1 ? 's' : ''}</span></div><div class="cr-grid">${x.map(crCard).join('')}</div>`).join('')}`;
  $('#cr_t').oninput = e => crTopic = e.target.value; $('#cr_t').onkeydown = e => { if (e.key === 'Enter') crCreate(); };
  $('#cr_go').onclick = crCreate; $('#cr_plan').onclick = crPlanAsk;
  $('#cr_full').onchange = e => { crFull = e.target.checked; localStorage.setItem('crFull', crFull ? '1' : '0'); }; if ($('#cr_n')) $('#cr_n').onchange = e => { crN = e.target.value; localStorage.setItem('crN', crN); };
  if ($('#cr_all')) $('#cr_all').onclick = () => crAllAsk(b, open); if ($('#cr_stop')) $('#cr_stop').onclick = () => crDo('finish_stop', { brand: b.id });
  document.querySelectorAll('[data-pv]').forEach(h => { const d = ds.find(x => x.id === h.dataset.pv), p = crPay(d), w = h.parentElement.clientWidth, e = Design.build(p, 0); Design.mount(h, e, w, Design.height(d.format)); if (d.format === 'reel') h.style.marginTop = -Math.round((w / 1080 * 1920 - w * 1.25) * .55) + 'px', h.parentElement.style.placeItems = 'start'; Design.fit(e); });
}
const crCard = d => `<button class="cr-c" onclick="crOpen('${d.id}')"><span class="fr">${d.slides.length ? `<span data-pv="${d.id}"></span>` : `<span class="idea">${esc(d.topic)}</span>`}<span class="kb">${ic(CF[d.format][1], 13)}${CF[d.format][0]}</span>${crBusy(d) ? crWaitBox(d) : ''}</span>
  <span class="nm">${esc(d.topic)}</span><span class="mt2">${crPill(d)}<span>${d.when ? new Date(d.when).toLocaleDateString([], { day: 'numeric', month: 'short' }) : ''}</span>${d.error ? `<span style="color:var(--bad)" title="${esc(d.error)}">${ic('alert', 15)}</span>` : d.hint && d.status === 'ready' ? `<span style="color:var(--warn)" title="${esc(d.hint)}">${ic('alert', 15)}</span>` : ''}</span></button>`;
window.crPick = id => { crBrand = id; localStorage.setItem('crBrand', id); crDraw(); };
window.crFmt = k => { crFm = crFm.includes(k) ? crFm.filter(x => x !== k) : [...crFm, k]; localStorage.setItem('crFm', JSON.stringify(crFm)); crDraw(); };
window.crOpen = id => { crId = id; crSlide = 0; crD = null; crView = 'edit'; scrollTo(0, 0); crDraw(); };
window.crHome = async () => { await crFlush(); crView = 'board'; crD = null; crForm = null; await createView(); };
async function crDo(act, body) { try { const r = await api('/api/studio/' + act, body); await crLoad(); crD = null; if (tab === 'create') crDraw(); return r; } catch (e) { toast(e.message, 'err'); } }
async function crCreate() { const b = $('#cr_go'); b.disabled = true; const r = await crDo('create', { brand: crB().id, topic: crTopic, formats: crFm, slides: +crN || 0, complete: crFull }); if (r) { crTopic = ''; if ($('#cr_t')) $('#cr_t').value = ''; } else if ($('#cr_go')) $('#cr_go').disabled = false; }
function crAllAsk(b, open) {
  const m = $('#dlg'), n = open.length, ideas = open.filter(d => !d.slides.length), many = n > 1;
  m.innerHTML = `<h3>${ic('spark', 20)}Complete ${many ? `all ${n} posts` : 'this post'}?</h3><p class="muted" style="margin:0">Postify writes missing words, adds photos and makes the files, one post after another.</p>
   <ul style="padding-left:20px;line-height:1.6;margin:12px 0 0"><li>Words that are already written are kept.</li><li>It uses your Claude plan${CR.ai ? " and today's free Cloudflare photos" : '. Cloudflare is not connected, so slides without a fitting photo of yours get a drawing'}. A big batch can use up a good part of it.</li><li><b>Nothing is published</b> until you approve each post.</li></ul>
   <div class="dact" style="flex-wrap:wrap"><button class="btn ghost" id="al_x">Cancel</button>${ideas.length ? '<button class="btn sec" id="al_w">Only write the words</button>' : ''}<button class="btn" id="al_y">Complete ${many ? `${n} posts` : 'it'}</button></div>`;
  m.showModal(); $('#al_x').onclick = () => m.close(); $('#al_y').onclick = () => { m.close(); crDo('finish', { brand: b.id, slides: +crN || 0 }); };
  if ($('#al_w')) $('#al_w').onclick = () => { m.close(); crDo('write', { ids: ideas.map(d => d.id) }); };
}
function crPlanAsk() {
  const d = $('#dlg'), t = new Date(nowMs() + 864e5);
  d.innerHTML = `<h3>${ic('calendar', 20)}Plan a month</h3><p class="muted" style="margin:0">Claude suggests topics spread over 30 days. You can change or delete each one, and write them when you like.</p>
   <div class="grid2"><div><label for="pl_n">How many posts</label><select id="pl_n">${[8, 12, 15, 20, 30].map(n => `<option ${n === 12 ? 'selected' : ''}>${n}</option>`).join('')}</select></div><div><label for="pl_s">Start on</label><input type="date" id="pl_s" value="${dkey(t)}" min="${dkey(new Date(nowMs()))}"></div></div>
   <div class="grid2"><div><label for="pl_t">Time of day</label><input type="time" id="pl_t" value="18:00"></div><div><label>Kinds</label><div class="cr-row">${Object.entries(CF).map(([k, [l]]) => `<label style="margin:0;color:var(--tx)"><input type="checkbox" class="pl_f" value="${k}" checked> ${l}</label>`).join('')}</div></div></div>
   <label for="pl_o">Anything to focus on? (optional)</label><input id="pl_o" maxlength="400" placeholder="Modular kitchens and small flats"><div class="dact"><button class="btn ghost" id="pl_x">Cancel</button><button class="btn" id="pl_y">Make the plan</button></div>`;
  d.showModal(); $('#pl_x').onclick = () => d.close();
  $('#pl_y').onclick = () => { const f = [...document.querySelectorAll('.pl_f:checked')].map(x => x.value); if (!$('#pl_s').value || !f.length) return toast('Pick a start date and at least one kind.', 'err'); const o = { brand: crB().id, count: +$('#pl_n').value, start: $('#pl_s').value, time: $('#pl_t').value, formats: f, focus: $('#pl_o').value }; d.close(); crDo('plan', o); };
}

/* ---------- brand ---------- */
window.crEditBrand = id => { crForm = id ? structuredClone(CR.brands.find(b => b.id === id)) : null; crView = 'brand'; crBrandNew = !id; scrollTo(0, 0); crDraw(); };
let crBrandNew = true;
function crBrandForm() {
  const b = crForm ||= { name: '', what: '', tone: 'Warm and helpful', language: 'English', site: '', phone: '', tags: '', avoid: '', colors: { main: '#2f5d50', dark: '#141414', light: '#f4f1ea', accent: '#f2c879' }, font: 'modern', look: 'editorial', music: 'warm', logo: '', photos: [], connected: !CR.brands.length };
  const inp = (k, l, ph, x = '') => `<label for="b_${k}">${l}</label><input id="b_${k}" data-k="${k}" value="${esc(b[k])}" placeholder="${esc(ph)}" ${x}>`;
  $('#main').innerHTML = `${CR.brands.length ? `<button class="btn ghost sm" onclick="crHome()" style="margin-bottom:14px">${ic('left', 16)}<span>All posts</span></button>` : ''}
  <div class="cr-ed" style="grid-template-columns:minmax(0,1fr) minmax(0,300px)"><div><section class="card"><h3 style="margin-top:0">${b.id ? 'Edit ' + esc(crName(b)) : 'Tell Postify about the brand'}</h3>
   ${inp('name', 'Brand name (put *stars* around a part to colour it)', 'HOUZ*LOOK*', 'maxlength="60"')}
   <label for="b_what">What do you do, and for whom?</label><textarea id="b_what" data-k="what" maxlength="400" placeholder="Home interiors for families in Bengaluru: modular kitchens, wardrobes, full homes">${esc(b.what)}</textarea>
   <label for="b_facts">Real facts Postify may use, one per line</label><textarea id="b_facts" data-k="facts" maxlength="3000" rows="5" placeholder="10 year warranty on modular kitchens&#10;Own factory in Bengaluru">${esc(b.facts || '')}</textarea><p class="muted" style="margin:6px 0 0">When this is filled in, numbers, promises and places in your posts come only from here.</p>
   <div class="grid2"><div>${inp('tone', 'Tone', 'Warm, premium, helpful')}</div><div>${inp('language', 'Language', 'English, Hindi or Hinglish')}</div></div>
   <div class="grid2"><div>${inp('site', 'Website', 'www.example.com')}</div><div>${inp('phone', 'Phone (shown on the last slide)', '')}</div></div>
   ${inp('tags', 'Hashtags for every post', '#yourbrand')}${inp('avoid', 'Never say or do (optional)', 'Do not mention prices')}</section>
   <section class="card" style="margin-top:16px"><h3 style="margin-top:0">Look</h3>
   <div class="cr-row"><button class="btn sec" onclick="$('#b_logo').click()">${ic('upload', 16)}<span>${b.logo || crForm._logo ? 'Change logo' : 'Add logo'}</span></button><input type="file" id="b_logo" accept="image/png,image/jpeg,image/webp" hidden>
   <label style="margin:0;color:var(--tx)"><input type="checkbox" id="b_lhn" ${b.logo_has_name ? 'checked' : ''}> The logo already has the name in it</label></div>
   <label>Colours</label><div class="cr-col">${[['main', 'Main'], ['dark', 'Dark'], ['light', 'Light'], ['accent', 'On photos']].map(([k, l]) => `<label><input type="color" data-c="${k}" value="${b.colors[k]}">${l}</label>`).join('')}</div>
   <div class="grid2"><div><label for="b_font">Font</label><select id="b_font" data-k="font">${crOpts(CFONT, b.font)}</select></div><div><label for="b_look">Usual look</label><select id="b_look" data-k="look">${crOpts(CLOOK, b.look)}</select></div></div>
   <label for="b_music">Usual Reel music</label><select id="b_music" data-k="music">${crOpts(CMUS, b.music)}</select></section>
   <section class="card" style="margin-top:16px"><h3 style="margin-top:0">Your photos</h3><p class="muted" style="margin-top:0">Real photos of your work. They stay on this PC until you approve a post that uses them.</p>
   <div class="cr-photos">${b.photos.map(p => `<div class="cr-ph" style="background-image:url('/studio/photo?brand=${b.id}&f=${p.f}')" title="${esc(p.name)}">${p.ai ? '<span class="ai">AI</span>' : ''}<button class="rm" aria-label="Remove photo" onclick="crPhDel('${p.f}')">${ic('x', 13)}</button></div>`).join('')}</div>
   <button class="btn sec" style="margin-top:12px" onclick="$('#b_ph').click()" ${b.id ? '' : 'disabled'}>${ic('image', 16)}<span>${b.id ? 'Add photos' : 'Save the brand first, then add photos'}</span></button><input type="file" id="b_ph" accept="image/*" multiple hidden>
   <div style="margin-top:18px"><label class="sw" style="margin:0"><input type="checkbox" id="b_auto" ${b.auto_photos && CR.ai ? 'checked' : ''} ${CR.ai ? '' : 'disabled'}><span></span>Make missing photos with AI when a post is written</label><p class="muted" style="margin:8px 0 10px">${CR.ai ? 'Cloudflare is connected.' : 'Connect Cloudflare first.'} AI photos are marked and never presented as your own work.</p><button class="btn ghost sm" onclick="crConnect()">${CR.ai ? 'Change connection' : 'Connect Cloudflare'}</button></div></section>
   <section class="card" style="margin-top:16px"><label class="sw" style="margin:0"><input type="checkbox" id="b_con" ${b.connected ? 'checked' : ''}><span></span>The social accounts connected to this Postify belong to this brand</label><p class="muted" style="margin:8px 0 0">Only one brand can have this. Posts for other brands can be downloaded, so they never go out on the wrong account.</p></section>
   <div class="cr-row" style="margin-top:18px"><button class="btn" id="b_save">${ic('check', 17)}<span>Save brand</span></button><span class="grow"></span>${b.id ? `<button class="btn ghost" id="b_del">${ic('trash', 16)}<span>Delete brand</span></button>` : ''}</div></div>
  <div class="cr-pv"><div class="pvh"><span>Preview</span></div><div class="cr-stage"><div id="b_pv"></div></div><div class="cr-stage" style="margin-top:14px"><div id="b_pv2"></div></div></div></div>`;
  const show = async () => { await Design.ready(b.font); const p = { format: 'carousel', look: b.look, brand: { ...b, logo: crForm._logo || b.logo, name: b.name || 'Your brand' }, url: f => `/studio/photo?brand=${b.id}&f=${f}`, slides: [{ layout: 'cover', head: 'One topic, *your look*', text: 'This is how a first slide will look.', icon: 'house', photo: b.photos[0]?.f }, { layout: 'end', head: 'Talk to *us*', text: 'This is the closing slide.', cta: '' }] };
    [['#b_pv', 0], ['#b_pv2', 1]].forEach(([h, i]) => { if (!$(h)) return; const e = Design.build(p, i); Design.mount($(h), e, 260, 1350); Design.fit(e); }); };
  show();
  document.querySelectorAll('[data-k]').forEach(e => e.oninput = () => { b[e.dataset.k] = e.value; show(); });
  document.querySelectorAll('[data-c]').forEach(e => e.oninput = () => { b.colors[e.dataset.c] = e.value; show(); });
  $('#b_lhn').onchange = e => { b._named = true; b.logo_has_name = e.target.checked; show(); }; $('#b_con').onchange = e => b.connected = e.target.checked; $('#b_auto').onchange = e => b.auto_photos = e.target.checked;
  $('#b_logo').onchange = async e => { const f = e.target.files[0]; if (!f) return; b._file = f;      // at once, so a quick Save does not miss it
    try { const x = await fetch('/api/studio/logo_look', { method: 'POST', body: f }), j = await x.json(); if (!x.ok) throw new Error(j.error); Object.assign(b, j, { logo_has_name: j.logo_has_name || !!b.logo_has_name }); } catch (x) { delete b._file; return toast(x.message, 'err'); }
    if ($('#b_lhn')) $('#b_lhn').checked = b.logo_has_name; const r = new FileReader(); r.onload = () => { b._logo = r.result; show(); }; r.readAsDataURL(f); };
  $('#b_ph').onchange = async e => { const fs = [...e.target.files]; let n = 0; for (const f of fs) { try { const r = await crUp('photo', b.id, f); b.photos = r.photos; n++; } catch (x) { toast(`${f.name}: ${x.message}`, 'err'); } } if (n) toast(`${n} photo${n > 1 ? 's' : ''} added.`); await crLoad(); if (crView === 'brand') crBrandForm(); };
  $('#b_save').onclick = async () => {
    const t = $('#b_save'); t.disabled = true;
    try {
      const { _file, _logo, _named, photos, logo, ...send } = b; let r = await api('/api/studio/brand', send);
      if (_file) { r = await crUp('logo', r.id, _file, _named || b.logo_has_name ? b.logo_has_name : ''); if (!b.id && r.logo_color !== '#888888' && b.colors.main === '#2f5d50') r = await api('/api/studio/brand', { id: r.id, colors: { ...r.colors, main: r.logo_color } }); }
      crBrand = r.id; localStorage.setItem('crBrand', r.id); const fresh = !b.id; await crLoad(); toast('Brand saved.');
      if (fresh) { crForm = structuredClone(r); crBrandForm(); } else { crForm = null; crView = 'board'; crDraw(); }
    } catch (x) { toast(x.message, 'err'); t.disabled = false; }
  };
  if ($('#b_del')) $('#b_del').onclick = async () => { if (await ask('Delete ' + crName(b) + '?', 'This removes the brand, its photos and its drafts from this PC. Posts already in your schedule stay there.', 'Delete', true)) { crView = 'board'; crForm = null; crDo('brand_delete', { id: b.id }); } };
}
window.crPhDel = async f => { if (!await ask('Remove this photo?', 'Drafts that use it will lose the picture.', 'Remove', true)) return; try { const r = await api('/api/studio/photo_delete', { brand: crForm.id, f }); crForm.photos = r.photos; await crLoad(); crBrandForm(); } catch (e) { toast(e.message, 'err'); } };
async function crUp(kind, id, f, ai) { const r = await fetch(`/api/studio/${kind}?brand=${id}&${kind === 'logo' ? 'has' : 'ai'}=${ai === '' ? '' : ai ? 1 : 0}&name=${encodeURIComponent(f.name)}`, { method: 'POST', body: f }), j = await r.json(); if (!r.ok) throw new Error(j.error); return j; }

/* ---------- new photos: ChatGPT or Gemini in the browser (the helper types and sends, you pick the picture), or the automatic one ---------- */
const crPic = (d, s) => `${s.head} ${s.text || ''} (${d.topic})`.replace(/\*/g, '').trim(), crNeeds = s => !s.photo && ['cover', 'point'].includes(s.layout);
const crShape = d => d.format === 'reel' ? 'vertical 9:16' : crD.slides[crSlide].layout === 'point' ? 'horizontal 3:2' : 'vertical 4:5';
window.crWeb = async site => {
  const d = crD, i = crSlide, what = $('#s_pic').value.trim(); if (!what) return toast('Describe the photo first.', 'err');
  const text = `Create one image. ${what.replace(/[. ]+$/, '')}. Realistic photograph, natural light, ${crShape(d)} format. No people, no text, no logo.`;
  navigator.clipboard?.writeText(text).catch(() => {});
  d.slides[i].pic = what; d._dirty = true; const saved = crFlush().then(() => api('/api/studio/wanted', { id: d.id, i, prompt: text }));
  window.open(site === 'Gemini' ? 'https://gemini.google.com/app' : 'https://chatgpt.com/', '_blank', 'noopener');
  try { await saved; crWaitPic = { id: d.id, i, site }; CR.wanted = d.id; if (crD === d) crSlideForm(false); crWatch(); } catch (e) { toast(e.message, 'err'); }
};
window.crNoWait = () => { crWaitPic = null; api('/api/studio/wanted', {}).catch(() => {}); if (crView === 'edit' && $('#e_slide')) crSlideForm(false); };
/* the helper has delivered: take over only the new photo, so nothing being typed is lost */
function crArrived() {
  const w = crWaitPic, d = CR.drafts.find(x => x.id === w.id), f = d?.slides[w.i]?.photo; crWaitPic = null;
  if (crView === 'edit' && crD?.id === w.id && f && crD.slides[w.i]) { crD.slides[w.i].photo = f; crD.status = d.status; if ($('#e_slide')) { crSlideForm(false); crShow(); crBtns(); } toast('The picture is on your slide.'); } else if (f) toast('The picture was added.');
}
async function crTake(f) {
  if (!f || !crD) return; const d = crD, i = crSlide, ai = !!crWaitPic;
  try { const r = await crUp('photo', d.brand, f, ai); CR.brands = CR.brands.map(b => b.id === r.id ? r : b); d.slides[i].photo = r.photos.at(-1).f; if (crWaitPic) crNoWait(); if (crD === d) { crTouch(); crSlideForm(false); crShow(); } toast('Photo added.'); } catch (e) { toast(e.message, 'err'); }
}
document.addEventListener('paste', e => { const f = [...e.clipboardData?.files || []].find(x => x.type.startsWith('image/')); if (f && tab === 'create' && crView === 'edit' && $('#s_pic')) { e.preventDefault(); crTake(f); } });
window.crAuto = async all => {
  if (!CR.ai) return crConnect(); const d = crD; if ($('#s_pic').value.trim()) d.slides[crSlide].pic = $('#s_pic').value.trim(); d._dirty = true; await crFlush();
  const items = all ? d.slides.map((s, i) => ({ i, prompt: s.pic || crPic(d, s), s })).filter(x => crNeeds(x.s)).map(({ i, prompt }) => ({ i, prompt })) : [{ i: crSlide, prompt: d.slides[crSlide].pic }];
  crDo('ai_photo', { id: d.id, items });
};
/* the Cloudflare card on the Settings page */
async function crCloudCard() {
  let err = ''; try { await crLoad(); } catch (e) { err = e.message; }
  const el = $('#cfc'); if (!el) return;
  el.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px"><div><h3>Cloudflare: free AI photos</h3><p class="sub">Makes photos by itself for the posts in Create. Free every day up to a limit.</p></div>${err ? '' : `<span class="pill ${CR.ai ? 'p-posted' : 'p-due'}">${CR.ai ? 'Connected' : 'Not connected'}</span>`}</div>
   ${err ? `<div class="hint err">${esc(err)}</div>` : `<button class="btn ${CR.ai ? 'sec' : ''}" id="cf_open" onclick="crConnect()">${CR.ai ? 'Change or disconnect' : 'Connect Cloudflare'}</button>`}`;
}
const crAiChanged = () => tab === 'settings' ? crCloudCard() : tab === 'create' && (crView === 'brand' ? crBrandForm() : crView === 'board' && crDraw());
function crConnect() {
  const m = $('#dlg'); m.innerHTML = `<h3>${ic('image', 20)}Connect Cloudflare: free AI photos</h3><p class="muted" style="margin:0">Cloudflare gives a free amount every day and simply stops when it is used up, as long as you stay on its free plan. Only the photo description is sent, never your photos.</p>
   <ol style="padding-left:20px;line-height:1.7"><li>Make a free account on <a href="https://dash.cloudflare.com/sign-up" target="_blank" rel="noopener">Cloudflare</a>. Do not add a card.</li><li>Open <a href="https://dash.cloudflare.com/?to=/:account/ai/workers-ai" target="_blank" rel="noopener">Workers AI</a> and choose <b>Use REST API</b>.</li><li>Press <b>Create a Workers AI API Token</b>, then copy the token here.</li></ol>
   <label for="cf_t">Token</label><input id="cf_t" type="password" autocomplete="off"><label for="cf_a">Account ID, or the link of that Cloudflare page</label><input id="cf_a" autocomplete="off" spellcheck="false" placeholder="Can stay empty: Postify tries to find it"><div id="cf_e"></div><p class="muted">They are saved only on this PC.</p>
   <div class="dact">${CR.ai ? '<button class="btn ghost" id="cf_r">Disconnect</button>' : ''}<button class="btn ghost" id="cf_x">Cancel</button><button class="btn" id="cf_y">Connect</button></div>`;
  m.showModal(); $('#cf_x').onclick = () => m.close(); if ($('#cf_r')) $('#cf_r').onclick = async () => { await api('/api/studio/ai_keys', { remove: true }); m.close(); await crLoad(); toast('Cloudflare is disconnected.'); crAiChanged(); };
  $('#cf_y').onclick = async () => { const b = $('#cf_y'); b.disabled = true; b.textContent = 'Checking...'; try { await api('/api/studio/ai_keys', { account: $('#cf_a').value, token: $('#cf_t').value }); m.close(); await crLoad(); toast('Cloudflare is connected.'); crAiChanged(); } catch (e) { $('#cf_e').innerHTML = `<div class="hint err">${esc(e.message)}</div>`; b.disabled = false; b.textContent = 'Connect'; } };
}

/* ---------- editor ---------- */
function crFlush() { clearTimeout(crSaveT); if (!crD?._dirty) return crSaving; const d = crD, { id, slides, look, music, caption, hashtags, topic, when } = d; d._dirty = false;
  return crSaving = crSaving.then(() => api('/api/studio/save', { id, slides, look, music, caption, hashtags, topic, when })).then(r => { d.status = r.status; const i = CR.drafts.findIndex(x => x.id === id); if (i >= 0) CR.drafts[i] = { ...CR.drafts[i], ...r, files: r.status === 'ready' ? CR.drafts[i].files : [] }; crBtns(); }).catch(e => { d._dirty = true; toast('Not saved: ' + e.message, 'err'); }); }
const crTouch = () => { crD._dirty = true; clearTimeout(crSaveT); crSaveT = setTimeout(crFlush, 700); };
function crEdit() {
  const src = CR.drafts.find(d => d.id === crId); if (!src) { crView = 'board'; return crBoard(); }
  crD ||= structuredClone(src);
  const d = crD, b = CR.brands.find(x => x.id === d.brand), busy = crBusy(d), done = ['scheduled', 'posted', 'failed'].includes(d.status), lock = busy || done;
  crSlide = Math.min(crSlide, Math.max(0, d.slides.length - 1));
  const back = `<button class="btn ghost sm" onclick="crHome()" style="margin-bottom:14px">${ic('left', 16)}<span>All posts</span></button>`, err = d.error ? `<div class="errbox" style="margin-top:0">${esc(d.error)}</div>` : d.hint && !lock ? `<div class="note warn" style="margin-bottom:14px">${ic('alert', 16)}<span>${esc(d.hint)}</span></div>` : '';
  if (!d.slides.length) {
    $('#main').innerHTML = `${back}${err}<section class="card" style="max-width:640px"><div class="kv">${crPill(d)}<span class="muted">${CF[d.format][0]}${d.when ? ', ' + fmtT(d.when) : ''}</span></div>
     <label for="e_topic">Topic</label><input id="e_topic" maxlength="200" value="${esc(d.topic)}" ${busy ? 'disabled' : ''}>${d.note ? `<p class="muted">${esc(d.note)}</p>` : ''}
     <div class="cr-row" style="margin-top:16px"><button class="btn" id="e_full" ${busy ? 'disabled' : ''}>${ic(busy ? 'refresh' : 'spark', 17)}<span ${busy ? `data-prog="${d.id}"` : ''}>${busy ? crProg(d) : 'Complete this post'}</span></button>${busy ? '' : '<button class="btn sec" id="e_write">Write this post</button>'}<button class="btn ghost" id="e_del" ${busy ? 'disabled' : ''}>${ic('trash', 16)}<span>Delete</span></button></div></section>`;
    $('#e_topic').oninput = e => { d.topic = e.target.value; crTouch(); };
    $('#e_full').onclick = crFinish; if (!busy) $('#e_write').onclick = async () => { await crFlush(); crDo('write', { ids: [d.id] }); }; $('#e_del').onclick = crDelete; return;
  }
  const reel = d.format === 'reel', dis = lock ? 'disabled' : '';
  $('#main').innerHTML = `${back}${err}<div class="cr-ed"><div class="cr-pv"><div class="pvh"><span>${CF[d.format][0]}</span><span id="e_len"></span></div><div class="cr-stage" style="position:relative"><div id="e_pv"></div>${busy ? crWaitBox(d) : ''}</div>
    ${reel ? `<div class="cr-play"><button class="btn sec sm" id="e_play" aria-label="Play">${ic('film', 15)}<span>Play</span></button><input type="range" id="e_seek" min="0" max="1000" value="0" aria-label="Position in the Reel"></div>` : ''}
    <div class="cr-tabs">${d.slides.length > 1 ? d.slides.map((s, i) => `<button class="${i === crSlide ? 'on' : ''}" onclick="crGo(${i})" aria-label="${reel ? 'Scene' : 'Slide'} ${i + 1}">${i + 1}</button>`).join('') : ''}${lock || d.format === 'image' || d.slides.length > 9 ? '' : `<button onclick="crAdd()" aria-label="Add ${reel ? 'scene' : 'slide'}">${ic('plus', 15)}</button>`}</div><div id="e_warn"></div></div>
   <div><section class="card"><div class="kv" style="margin-top:0">${crPill(d)}<b style="overflow-wrap:anywhere">${esc(d.topic)}</b></div>
     ${lock ? '' : `<div class="cr-row"><input id="e_ask" style="flex:1;min-width:200px" maxlength="500" placeholder="Ask for a change, like: make it shorter and more fun" aria-label="Ask for a change"><button class="btn sec" id="e_re">${ic('spark', 16)}<span>Rewrite</span></button></div>`}
     <div class="grid2"><div><label for="e_look">Look</label><select id="e_look" ${dis}>${crOpts(CLOOK, d.look)}</select></div>${reel ? `<div><label for="e_mus">Music</label><select id="e_mus" ${dis}>${crOpts(CMUS, d.music)}</select></div>` : ''}</div>
     <div id="e_slide" class="cr-sec"></div></section>
    <section class="card" style="margin-top:16px"><label for="e_cap" style="margin-top:0">Caption</label><textarea class="big" id="e_cap" maxlength="2200" ${dis}>${esc(d.caption)}</textarea><label for="e_tag">Hashtags</label><textarea id="e_tag" ${dis}>${esc(d.hashtags)}</textarea></section>
    <section class="card" style="margin-top:16px" id="e_btns"></section></div></div>`;
  crSlideForm(lock); crShow(); crBtns();
  $('#e_look').onchange = e => { d.look = e.target.value; crTouch(); crShow(); }; if (reel && !lock) $('#e_mus').onchange = e => { d.music = e.target.value; crTouch(); crStop(); crShow(); };
  $('#e_cap').oninput = e => { d.caption = e.target.value; crTouch(); }; $('#e_tag').oninput = e => { d.hashtags = e.target.value; crTouch(); };
  if (!lock) { $('#e_re').onclick = async () => { const q = $('#e_ask').value; if (!q.trim() && !await ask('Write it again from the start?', 'The words you have now will be replaced.', 'Write again')) return; await crFlush(); crDo('write', { ids: [d.id], ask: q }); }; $('#e_ask').onkeydown = e => { if (e.key === 'Enter') $('#e_re').click(); }; }
}
async function crFinish() { const id = crD.id; await crFlush(); crDo('finish', { id, slides: +crN || 0 }); }
function crSlideForm(lock) {
  const d = crD, s = d.slides[crSlide], b = CR.brands.find(x => x.id === d.brand), dis = lock ? 'disabled' : '', what = d.format === 'reel' ? 'Scene' : 'Slide';
  const f = (k, l, v, area) => `<label for="s_${k}">${l}</label>${area ? `<textarea id="s_${k}" data-s="${k}" ${dis}>${esc(v)}</textarea>` : `<input id="s_${k}" data-s="${k}" value="${esc(v)}" ${dis}>`}`, L = s.layout;
  $('#e_slide').innerHTML = `<div class="fh"><b>${d.slides.length > 1 ? `${what} ${crSlide + 1}` : 'The picture'}</b><span class="grow"></span>${lock || d.slides.length < 2 ? '' : `<button class="btn ghost sm" onclick="crMove(-1)" ${crSlide ? '' : 'disabled'} aria-label="Move earlier">${ic('left', 15)}</button><button class="btn ghost sm" onclick="crMove(1)" ${crSlide < d.slides.length - 1 ? '' : 'disabled'} aria-label="Move later">${ic('right', 15)}</button><button class="btn ghost sm" onclick="crDel()" aria-label="Delete">${ic('trash', 15)}</button>`}</div>
   <label for="s_layout" style="margin-top:0">Type</label><select id="s_layout" data-s="layout" ${dis}>${crOpts(CLAY, L)}</select>
   ${f('head', 'Headline (put *stars* around words to colour them)', s.head)}
   ${L === 'list' ? f('items', 'Lines, one per row', (s.items || []).join('\n'), 1) : L === 'compare' ? `<div class="grid2"><div>${f('lt', 'Left title', s.left?.title)}${f('li', 'Left lines', (s.left?.items || []).join('\n'), 1)}</div><div>${f('rt', 'Right title', s.right?.title)}${f('ri', 'Right lines', (s.right?.items || []).join('\n'), 1)}</div></div>` : f('text', 'Text', s.text, 1)}
   ${L === 'end' ? f('cta', 'Button', s.cta) : f('kicker', 'Small line above (optional)', s.kicker)}
   ${L === 'end' || lock ? '' : `<label>Photo</label><div class="cr-photos"><button class="cr-ph ${s.photo ? '' : 'on'}" onclick="crPhoto('')">None</button>${b.photos.filter((p, i) => !p.ai || i >= b.photos.length - 20 || d.slides.some(x => x.photo === p.f)).map(p => `<button class="cr-ph ${s.photo === p.f ? 'on' : ''}" style="background-image:url('/studio/photo?brand=${b.id}&f=${p.f}')" aria-label="Photo ${esc(p.name)}" onclick="crPhoto('${p.f}')">${p.ai ? '<span class="ai">AI</span>' : ''}</button>`).join('')}</div>
    <label for="s_pic">New AI photo: what should it show?</label><textarea id="s_pic" data-s="pic" maxlength="500">${esc(s.pic || crPic(d, s))}</textarea>
    <div class="cr-row" style="margin-top:10px"><button class="btn sec sm" onclick="crWeb('ChatGPT')">${ic('spark', 15)}<span>ChatGPT</span></button><button class="btn sec sm" onclick="crWeb('Gemini')">${ic('spark', 15)}<span>Gemini</span></button><button class="btn sec sm" onclick="crAuto(false)">${ic('image', 15)}<span>Automatic</span></button><button class="btn ghost sm" onclick="$('#s_up').click()">${ic('upload', 15)}<span>Upload</span></button>${d.slides.filter(crNeeds).length > 1 ? `<button class="btn ghost sm" onclick="crAuto(true)">Automatic for all ${d.slides.filter(crNeeds).length} slides without a photo</button>` : ''}<input type="file" id="s_up" accept="image/*" hidden onchange="crTake(this.files[0])"></div>
    ${crWaitPic?.id === d.id && crWaitPic.i === crSlide ? `<div class="note" style="margin-top:12px">${ic('info', 16)}<span>Waiting for the picture from ${crWaitPic.site}. The helper types and sends it for you. When the picture is ready, press <b>Use this picture in Postify</b> there. Without the helper: paste the text, press Send, then copy the picture and press Ctrl+V here. <a href="#" onclick="crNoWait();return false">Cancel</a></span></div>` : ''}`}
   ${s.photo || lock || !['cover', 'point'].includes(L) ? '' : `<label>Drawing</label><div class="cr-icons">${Design.icons.map(i => `<button class="${s.icon === i ? 'on' : ''}" title="${i}" aria-label="${i}" onclick="crIcon('${i}')"><svg viewBox="0 0 24 24">${DESIGN_ICONS[i]}</svg></button>`).join('')}</div>`}`;
  const lines = v => v.split('\n').map(x => x.trim()).filter(Boolean);
  document.querySelectorAll('[data-s]').forEach(e => e.oninput = () => { const k = e.dataset.s, v = e.value; if (k === 'items') s.items = lines(v); else if (k === 'lt' || k === 'li') { s.left ||= { title: '', items: [] }; k === 'lt' ? s.left.title = v : s.left.items = lines(v); } else if (k === 'rt' || k === 'ri') { s.right ||= { title: '', items: [] }; k === 'rt' ? s.right.title = v : s.right.items = lines(v); } else s[k] = v; if (k === 'layout') crSlideForm(false); crTouch(); crShow(); });
}
let crShowN = 0;
async function crShow(at) {
  const h = $('#e_pv'), d = crD; if (!h || !d) return; const n = ++crShowN, playing = crPlay && !crPlay.paused; crStop();
  await Design.ready(CR.brands.find(b => b.id === d.brand).font); if (n !== crShowN || !$('#e_pv')) return;
  const w = Math.min(d.format === 'reel' ? 300 : 370, h.parentElement.parentElement.clientWidth); let okay;
  if (d.format === 'reel') {
    const r = Design.reel(crPay(d)); Design.mount(h, r.el, w, 1920); okay = r.fit(); const T = r.times[crSlide];
    const t = at ?? Math.min(T.t0 + T.d - .1, T.t0 + 2.4); crPlay = { r, t, paused: true, raf: 0 }; r.seek(t); $('#e_len').textContent = `${Math.round(r.total)} seconds`; $('#e_seek').value = t / r.total * 1000;
    $('#e_seek').oninput = e => { crPause(); crPlay.t = e.target.value / 1000 * r.total; r.seek(crPlay.t); }; $('#e_play').onclick = () => crPlay.paused ? crRun() : crPause(); $('#e_play').innerHTML = ic('film', 15) + '<span>Play</span>';
    if (playing) crRun();
  } else { const e = Design.build(crPay(d), crSlide); Design.mount(h, e, w, 1350); okay = Design.fit(e); $('#e_len').textContent = d.slides.length > 1 ? `${crSlide + 1} of ${d.slides.length}` : ''; }
  $('#e_warn').innerHTML = okay ? '' : `<div class="note warn">${ic('alert', 16)}<span>${d.format === 'reel' ? 'A scene has' : 'This slide has'} too much text to fit. Shorten it.</span></div>`;
}
function crPause() { const c = crPlay; if (!c || c.paused) return; c.paused = true; cancelAnimationFrame(c.raf); c.audio?.pause(); if ($('#e_play')) $('#e_play').innerHTML = ic('film', 15) + '<span>Play</span>'; }
function crRun() {
  const c = crPlay; c.paused = false; if (c.t > c.r.total - .1) c.t = 0; let last = performance.now(); $('#e_play').innerHTML = ic('x', 15) + '<span>Stop</span>';
  if (crD.music !== 'none') { c.audio ||= Object.assign(new Audio(`/studio/music/${crD.music}.m4a`), { loop: true, volume: .7 }); c.audio.play().catch(() => {}); }
  const step = now => { if (c !== crPlay || c.paused) return; if (!$('#e_pv')) return crStop(); c.t += (now - last) / 1000; last = now; if (c.t >= c.r.total) { c.t = c.r.total; c.r.seek(c.t); c.audio && (c.audio.currentTime = 0); return crPause(); } c.r.seek(c.t); $('#e_seek').value = c.t / c.r.total * 1000; c.raf = requestAnimationFrame(step); };
  c.raf = requestAnimationFrame(step);
}
const crRe = () => { const y = scrollY; crTouch(); crEdit(); scrollTo(0, y); };
window.crGo = i => { crSlide = i; const y = scrollY; crEdit(); scrollTo(0, y); };
window.crAdd = () => { const n = crD.slides.length, at = crD.slides[n - 1]?.layout === 'end' ? n - 1 : n; crD.slides.splice(at, 0, { layout: 'point', kicker: '', head: 'New *point*', text: '', icon: 'star', photo: '', n: 0 }); crSlide = at; crRe(); };
window.crDel = () => { crD.slides.splice(crSlide, 1); crSlide = Math.max(0, crSlide - 1); crRe(); };
window.crMove = k => { const a = crD.slides, j = crSlide + k; [a[crSlide], a[j]] = [a[j], a[crSlide]]; crSlide = j; crRe(); };
window.crPhoto = f => { crD.slides[crSlide].photo = f; crSlideForm(false); crTouch(); crShow(); };
window.crIcon = i => { crD.slides[crSlide].icon = i; crSlideForm(false); crTouch(); crShow(); };
async function crDelete() { if (await ask('Delete this post?', crD.status === 'idea' ? 'The idea is removed.' : 'The draft and its files are removed from this PC. Anything already in your schedule stays there.', 'Delete', true)) { const id = crD.id; crD = null; crView = 'board'; crDo('delete', { id }); } }
function crBtns() {
  const el = $('#e_btns'), d = crD; if (!el || !d) return; const src = CR.drafts.find(x => x.id === d.id), b = CR.brands.find(x => x.id === d.brand), busy = crBusy(d), done = ['scheduled', 'posted', 'failed'].includes(d.status), fs = (src?.files || []).filter(f => f !== 'cover.jpg');
  d._pl ||= (S.settings.default_platforms || []).filter(k => platState(k) === 'ok'); d._when ||= d.when && new Date(d.when) > new Date(nowMs() + 6e5) ? d.when : (() => { const t = new Date(nowMs() + 864e5); t.setHours(18, 0, 0, 0); return isoLocal(t); })();
  const dl = (busy || d.status === 'draft' || !fs.length) ? `${busy ? '' : `<button class="btn sec" id="e_full">${ic('spark', 16)}<span>Complete this post</span></button>`}<button class="btn sec" id="e_make" ${busy ? 'disabled' : ''}>${ic('down', 16)}<span>Make the files to download</span></button>` : fs.map((f, i) => `<a class="btn sec" style="text-decoration:none" href="/studio/out?id=${d.id}&f=${f}" download="${slugOf(d.topic)}${fs.length > 1 ? '-' + (i + 1) : ''}.${f.split('.')[1]}">${ic('down', 16)}<span>${fs.length > 1 ? i + 1 : f.endsWith('mp4') ? 'Download video' : 'Download picture'}</span></a>`).join('') + (d.format === 'reel' && src.files.includes('cover.jpg') ? `<a class="btn ghost" style="text-decoration:none" href="/studio/out?id=${d.id}&f=cover.jpg" download="${slugOf(d.topic)}-cover.jpg">Cover</a>` : '');
  el.innerHTML = done ? `<h3 style="margin-top:0">${d.status === 'posted' ? 'Published' : d.status === 'failed' ? 'This post did not go out' : 'Scheduled for ' + fmtT(d.when)}</h3><p class="muted">${d.status === 'scheduled' ? 'Change its time or caption in Schedule.' : d.status === 'failed' ? 'The reason is in Failed.' : ''}</p><div class="cr-row"><button class="btn" onclick="go('${d.status === 'scheduled' ? 'schedule' : d.status}')">Open ${CST[d.status]}</button>${dl}</div>`
   : `${b.connected ? `<h3 style="margin-top:0">Approve and schedule</h3><label for="e_when">When</label><input type="datetime-local" id="e_when" value="${d._when}" ${busy ? 'disabled' : ''}><label>Where</label><div class="chips">${PLATS.filter(([k]) => platState(k) === 'ok' && (k !== 'youtube' || d.format === 'reel')).map(([k, l]) => `<button class="chip ${d._pl.includes(k) ? 'on' : ''}" aria-pressed="${d._pl.includes(k)}" data-pl="${k}" ${busy ? 'disabled' : ''}>${l}</button>`).join('') || '<span class="muted">No accounts are connected yet.</span>'}</div>` : `<h3 style="margin-top:0">Download</h3><p class="muted">The accounts connected to this Postify belong to another brand, so this post can be downloaded but not scheduled.</p>`}
    <div class="cr-row" style="margin-top:14px">${b.connected ? `<button class="btn" id="e_ok" ${busy ? 'disabled' : ''}>${ic('check', 17)}<span>Approve and schedule</span></button>` : ''}${dl}<span class="grow"></span><button class="btn ghost" id="e_del" ${busy ? 'disabled' : ''}>${ic('trash', 16)}<span>Delete</span></button></div>`;
  if (done || busy) return;
  $('#e_del').onclick = crDelete; if ($('#e_full')) $('#e_full').onclick = crFinish; if ($('#e_make')) $('#e_make').onclick = async () => { await crFlush(); crDo('make', { id: d.id }); };
  if (!b.connected) return;
  $('#e_when').onchange = e => { d._when = e.target.value; if (d._when) { d.when = d._when; crTouch(); } };
  el.querySelectorAll('[data-pl]').forEach(c => c.onclick = () => { const k = c.dataset.pl; d._pl = d._pl.includes(k) ? d._pl.filter(x => x !== k) : [...d._pl, k]; crBtns(); });
  $('#e_ok').onclick = async () => {
    if (!d._when) return toast('Pick a date and time.', 'err');
    if (!await ask('Approve this post?', `It will be published on ${d._pl.map(k => PLATS.find(p => p[0] === k)[1]).join(', ') || 'no platform'} on ${fmtT(d._when)}. The files go to your public GitHub folder first.`, 'Approve')) return;
    await crFlush(); crDo('approve', { id: d.id, when: d._when, platforms: d._pl });
  };
}
const slugOf = t => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'post';
