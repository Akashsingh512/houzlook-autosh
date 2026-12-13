/* Postify Helper: runs inside the website tab (Justdial and others).
   teach(): you click a box or button once, it remembers how to find it again.
   run():   uploads the photos, types the text, and (only if allowed) clicks Post after a countdown you can cancel. */
(() => {
  if (window.__postify) return;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const Z = 2147483647;

  function visible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
  }
  function unique(sel) { try { return document.querySelectorAll(sel).length === 1; } catch (e) { return false; } }
  const q = v => String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const stableId = id => id && !/\d{4,}|^[a-f0-9-]{16,}$|[:]/i.test(id);

  /* A selector that should still work next time: id, then meaningful attributes, then a short path. */
  function cssSel(el) {
    if (!(el instanceof Element)) return null;
    if (stableId(el.id) && unique('#' + CSS.escape(el.id))) return '#' + CSS.escape(el.id);
    const tag = el.tagName.toLowerCase();
    for (const a of ['name', 'aria-label', 'placeholder', 'data-testid', 'data-test', 'title', 'accept']) {
      const v = el.getAttribute(a);
      if (v && v.length < 80) { const s = `${tag}[${a}="${q(v)}"]`; if (unique(s)) return s; }
    }
    const parts = [];
    let e = el;
    while (e && e !== document.body && parts.length < 7) {
      if (stableId(e.id) && e !== el) { parts.unshift('#' + CSS.escape(e.id)); break; }
      let p = e.tagName.toLowerCase();
      const sib = e.parentElement ? [...e.parentElement.children].filter(x => x.tagName === e.tagName) : [];
      if (sib.length > 1) p += `:nth-of-type(${sib.indexOf(e) + 1})`;
      parts.unshift(p);
      e = e.parentElement;
    }
    return parts.join(' > ');
  }
  const textOf = el => ((el.innerText || el.value || el.getAttribute('aria-label') || el.getAttribute('title') || '') + '').trim().replace(/\s+/g, ' ').slice(0, 60);

  function nearFile(el) {
    if (!el) return null;
    if (el.matches && el.matches('input[type=file]')) return el;
    const lab = el.closest && el.closest('label');
    if (lab && lab.control && lab.control.type === 'file') return lab.control;
    let e = el;
    for (let i = 0; i < 6 && e; i++) { const f = e.querySelector && e.querySelector('input[type=file]'); if (f) return f; e = e.parentElement; }
    const all = [...document.querySelectorAll('input[type=file]')];
    return all.length === 1 ? all[0] : null;
  }

  function find(step) {
    if (!step) return null;
    let el = null;
    try { el = step.sel ? document.querySelector(step.sel) : null; } catch (e) { }
    if ((!el || !visible(el)) && step.placeholder) {
      try { el = document.querySelector(`[placeholder="${q(step.placeholder)}"]`) || el; } catch (e) { }
    }
    if ((!el || !visible(el)) && step.text) {
      const c = [...document.querySelectorAll('button,a,[role=button],input[type=submit],input[type=button],label,div,span')]
        .filter(x => visible(x) && textOf(x) === step.text);
      el = c.find(x => /^(BUTTON|A|INPUT|LABEL)$/.test(x.tagName) || x.getAttribute('role') === 'button') || c[c.length - 1] || el;
    }
    return el;
  }

  /* ---------- on-page banner ---------- */
  function banner(html, tone = 'info') {
    let b = document.getElementById('__postify_bar');
    if (!b) {
      b = document.createElement('div');
      b.id = '__postify_bar';
      b.style.cssText = `position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:${Z};font:600 14px/1.4 system-ui,Segoe UI,Arial;
        color:#fff;padding:10px 16px;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.35);display:flex;gap:12px;align-items:center;max-width:90vw`;
      document.documentElement.appendChild(b);
    }
    b.style.background = tone === 'err' ? '#b91c1c' : tone === 'ok' ? '#15803d' : '#4f46e5';
    b.innerHTML = '<span style="opacity:.8">Postify</span>' + html;
    return b;
  }
  const unbanner = (ms = 0) => setTimeout(() => { const b = document.getElementById('__postify_bar'); if (b) b.remove(); }, ms);

  /* ---------- teach ---------- */
  let teachCancel = null;
  function teach(label, kind) {
    return new Promise(res => {
      const box = document.createElement('div');
      box.style.cssText = `position:fixed;z-index:${Z - 1};pointer-events:none;border:3px solid #6366f1;background:rgba(99,102,241,.15);border-radius:6px;transition:all .06s`;
      document.documentElement.appendChild(box);
      banner(`<span>Click the <b>${label}</b>. Press Esc to skip.</span>`);
      const over = e => { const r = e.target.getBoundingClientRect(); Object.assign(box.style, {left: r.left - 3 + 'px', top: r.top - 3 + 'px', width: r.width + 6 + 'px', height: r.height + 6 + 'px'}); };
      const done = v => { document.removeEventListener('mouseover', over, true); document.removeEventListener('click', click, true);
        document.removeEventListener('keydown', key, true); box.remove(); unbanner(); teachCancel = null; res(v); };
      const click = e => {
        e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
        let el = e.target;
        if (kind !== 'upload') el = el.closest('button,a,[role=button],input,textarea,[contenteditable=""],[contenteditable=true],label') || el;
        const info = {sel: cssSel(el), text: textOf(el), tag: el.tagName.toLowerCase(), placeholder: el.getAttribute('placeholder') || ''};
        if (kind === 'upload') { const f = nearFile(el); info.fileSel = f ? cssSel(f) : null; info.multiple = !!(f && f.multiple); info.hasInput = !!f; }
        done(info);
        if (kind === 'start') setTimeout(() => el.click(), 60);   // open the form now, so the next steps can be taught inside it
      };
      const key = e => { if (e.key === 'Escape') { e.preventDefault(); done(null); } };
      teachCancel = () => done(null);
      document.addEventListener('mouseover', over, true);
      document.addEventListener('click', click, true);
      document.addEventListener('keydown', key, true);
    });
  }

  /* ---------- checks ---------- */
  function check() {
    const cap = [...document.querySelectorAll('iframe[src*="recaptcha"],iframe[src*="hcaptcha"],iframe[src*="captcha"],.g-recaptcha,[id*="captcha" i],[class*="captcha" i]')].some(visible);
    const login = [...document.querySelectorAll('input[type=password]')].some(visible);
    return {captcha: cap, login, url: location.href};
  }

  /* ---------- fill ---------- */
  async function typeInto(el, text) {
    el.scrollIntoView({block: 'center'});
    el.focus();
    await sleep(rnd(200, 500));
    const chunks = text.match(/[\s\S]{1,12}/g) || [];
    if (el.isContentEditable) {
      document.execCommand('selectAll', false);
      document.execCommand('delete', false);
      for (const c of chunks) { document.execCommand('insertText', false, c); await sleep(rnd(20, 70)); }
    } else {
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const set = Object.getOwnPropertyDescriptor(proto, 'value').set;
      let cur = '';
      for (const c of chunks) { cur += c; set.call(el, cur); el.dispatchEvent(new Event('input', {bubbles: true})); await sleep(rnd(20, 70)); }
      el.dispatchEvent(new Event('change', {bubbles: true}));
    }
    el.blur();
  }
  function toFiles(list) {
    const dt = new DataTransfer();
    for (const f of list) {
      const bin = atob(f.b64), u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      dt.items.add(new File([u8], f.name, {type: f.type}));
    }
    return dt;
  }
  async function upload(step, files) {
    let inp = null;
    try { inp = step.fileSel ? document.querySelector(step.fileSel) : null; } catch (e) { }
    const zone = find(step);
    if (!inp || inp.type !== 'file') inp = nearFile(zone);
    if (inp) {
      const dt = toFiles(inp.multiple ? files : files.slice(0, 1));
      inp.files = dt.files;
      inp.dispatchEvent(new Event('input', {bubbles: true}));
      inp.dispatchEvent(new Event('change', {bubbles: true}));
      return inp.multiple ? files.length : 1;
    }
    if (zone) {   // drag-and-drop area without a file input
      const dt = toFiles(files);
      for (const t of ['dragenter', 'dragover', 'drop']) zone.dispatchEvent(new DragEvent(t, {bubbles: true, cancelable: true, dataTransfer: dt}));
      return files.length;
    }
    throw new Error('Could not find the photo upload box. Teach this page again.');
  }

  async function run(recipe, payload, opts) {
    const send = stage => { try { chrome.runtime.sendMessage({type: 'postify-stage', stage}); } catch (e) { } };
    const c = check();
    if (c.captcha) return {status: 'stopped', msg: 'A captcha is showing. Solve it yourself, then try again.'};
    if (c.login) return {status: 'stopped', msg: 'This page is asking you to log in. Log in first, then try again.'};
    try {
      banner('<span>Filling this page...</span>');
      let n = 0;
      if (recipe.start) {   // for example "Add project": opens the upload form first
        const s = find(recipe.start);
        if (!s) throw new Error('Could not find the start button (for example "Add project"). Teach this page again.');
        s.scrollIntoView({block: 'center'}); await sleep(rnd(300, 700)); s.click(); await sleep(rnd(2500, 4000));
      }
      if (recipe.upload && payload.files.length) { n = await upload(recipe.upload, payload.files); await sleep(rnd(2500, 4500)); }
      for (const [k, val, what] of [['title', payload.title, 'title box'], ['text', payload.text, 'description box']]) {
        if (!recipe[k] || !val) continue;
        const el = find(recipe[k]);
        if (!el) throw new Error(`Could not find the ${what}. Teach this page again.`);
        await typeInto(el, val);
        await sleep(rnd(400, 900));
      }
      send('filled');
      if (!opts.click) { banner(`<span>Filled${n ? `: ${n} photo(s)` : ''}. Check it, then click Post yourself.</span>`, 'ok'); unbanner(8000); return {status: 'filled', photos: n}; }

      const btn = find(recipe.post);
      if (!btn) throw new Error('Could not find the Post button. Teach this page again.');
      let cancelled = false;
      const wait = Math.round(rnd(opts.waitMin, opts.waitMax));
      for (let s = wait; s > 0 && !cancelled; s--) {
        const b = banner(`<span>Posting in <b>${s}s</b></span><button id="__postify_cancel" style="all:unset;cursor:pointer;background:#fff;color:#111;padding:4px 12px;border-radius:8px">Cancel</button>`);
        b.querySelector('#__postify_cancel').onclick = () => { cancelled = true; };
        await sleep(1000);
      }
      if (cancelled) { banner('<span>Cancelled. Nothing was posted.</span>', 'err'); unbanner(5000); return {status: 'cancelled'}; }
      if (check().captcha) return {status: 'stopped', msg: 'A captcha appeared. Solve it and click Post yourself.'};
      const before = document.body.innerText.toLowerCase(), url = location.href;
      btn.scrollIntoView({block: 'center'});
      await sleep(rnd(400, 900));
      send('clicked');
      btn.click();
      banner('<span>Clicked Post. Checking...</span>');
      const bad = ['something went wrong', 'try again', 'failed', 'error', 'not allowed', 'limit'];
      for (let i = 0; i < 30; i++) {
        await sleep(1000);
        const now = document.body.innerText.toLowerCase();
        if (recipe.success && count(now, recipe.success) > count(before, recipe.success)) { banner('<span>Posted.</span>', 'ok'); unbanner(5000); return {status: 'posted'}; }
        if (check().captcha) return {status: 'stopped', msg: 'A captcha appeared after clicking Post. Finish it yourself.'};
        const err = bad.find(w => now.includes(w) && !before.includes(w));
        if (err) { banner(`<span>The site said "${err}". Check the page.</span>`, 'err'); return {status: 'error', msg: `The site showed "${err}" after clicking Post.`}; }
        if (!recipe.success && (location.href !== url || !document.contains(btn))) { banner('<span>Posted (page changed).</span>', 'ok'); unbanner(5000); return {status: 'posted'}; }
      }
      banner('<span>Clicked Post, but could not confirm it worked. Please check.</span>', 'err');
      return {status: 'unsure', msg: 'Clicked Post, but could not confirm. Check the page. Tip: set the "success text" for this site.'};
    } catch (e) {
      banner(`<span>${String(e.message || e).replace(/</g, '&lt;')}</span>`, 'err');
      return {status: 'error', msg: String(e.message || e)};
    }
  }

  function count(hay, needle) { needle = needle.toLowerCase(); let n = 0, i = 0; while ((i = hay.indexOf(needle, i)) >= 0) { n++; i += needle.length; } return n; }
  function successNow(text) { return !!text && document.body.innerText.toLowerCase().includes(text.toLowerCase()); }

  window.__postify = {teach, run, check, successNow, cancelTeach: () => teachCancel && teachCancel()};
})();
