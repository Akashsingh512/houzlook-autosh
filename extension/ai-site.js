/* On ChatGPT or Gemini, only while a slide in Postify is waiting for a picture (you pressed ChatGPT or Gemini there):
   types the description, presses Send once, and offers one button to take the finished picture. It never takes a picture without your click. */
(async () => {
  const w = await chrome.runtime.sendMessage({type: 'postify-wanted'}).catch(() => null);
  if (!w || !w.t) return;
  const wait = ms => new Promise(r => setTimeout(r, ms)), flat = s => s.replace(/\s+/g, '');
  const until = async (f, ms) => { for (const end = Date.now() + ms; Date.now() < end; await wait(200)) { const v = f(); if (v) return v; } };
  const big = e => { const r = e.getBoundingClientRect(); return r.width > 150 && r.height > 10; };
  const pics = () => [...document.images].filter(i => i.complete && i.naturalWidth >= 400 && i.naturalHeight >= 400 && i.getBoundingClientRect().width >= 180);
  const src = i => i.currentSrc || i.src;

  const bar = document.createElement('div');
  bar.id = 'postify-bar';
  const show = (text, img) => {
    bar.replaceChildren(); bar.disabled = false;
    bar.style.cssText = 'position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:2147483647;display:flex;align-items:center;gap:12px;max-width:min(560px,92vw);padding:12px 18px;border-radius:12px;font:600 14px/1.45 system-ui;color:#fff;background:#4f46e5;box-shadow:0 8px 30px rgba(0,0,0,.35)';
    if (img) {
      const t = document.createElement('img'), b = document.createElement('button');
      t.src = img; t.alt = ''; t.style.cssText = 'width:52px;height:52px;object-fit:cover;border-radius:8px;flex:none';
      b.id = 'postify-take'; b.textContent = text;
      b.style.cssText = 'all:unset;cursor:pointer;padding:10px 16px;border-radius:9px;background:#fff;color:#312e81;font:700 15px/1.3 system-ui';
      b.onclick = async e => {
        if (!e.isTrusted || bar.disabled) return;      // only a real click, never the page itself
        bar.disabled = true; b.textContent = 'Sending...';
        const r = await chrome.runtime.sendMessage({type: 'postify-take', src: img}).catch(() => ({error: 'x'}));
        if (r?.error) { bar.disabled = false; b.textContent = text; } else { clearInterval(watch); bar.remove(); }
      };
      bar.append(t, b);
    } else bar.append(text);
    const x = document.createElement('button');
    x.textContent = '✕'; x.setAttribute('aria-label', 'Close'); x.style.cssText = 'all:unset;cursor:pointer;padding:4px 6px;opacity:.8';
    x.onclick = () => { clearInterval(watch); bar.remove(); };
    bar.append(x); document.documentElement.append(bar);
  };

  /* a picture that was not here before: offer it */
  const old = new Set(w.prompt ? pics().map(src) : []), stop = Date.now() + 3600e3;
  let offered = '';
  const watch = setInterval(() => {
    if (Date.now() > stop) { clearInterval(watch); bar.remove(); return; }
    const i = pics().filter(i => !old.has(src(i)) && !bar.contains(i)).at(-1);
    if (i && src(i) !== offered && !bar.disabled) { offered = src(i); show('Use this picture in Postify', offered); }
  }, 1000);
  if (!w.prompt) return;

  const find = () => [...document.querySelectorAll('#prompt-textarea, rich-textarea [contenteditable=true], .ql-editor[contenteditable=true], main [contenteditable=true], main textarea, [contenteditable=true], textarea')].find(big);
  const text = b => b.value ?? b.innerText;
  let box = await until(find, 30000), typed = false, sent = false;
  if (box) {
    await wait(600); box = find() || box; box.focus();
    if (!text(box).trim()) { document.execCommand('insertText', false, w.prompt); await wait(300); }
    box = find() || box; typed = flat(text(box)) === flat(w.prompt);
  }
  if (typed) {
    const btn = await until(() => [...document.querySelectorAll('button[data-testid="send-button"], #composer-submit-button, button.send-button, button[aria-label^="Send" i]')]
      .find(b => !b.disabled && b.getAttribute('aria-disabled') !== 'true' && !/stop/i.test(b.getAttribute('aria-label') || '') && b.getBoundingClientRect().width), 6000);
    if (btn && flat(text(box)) === flat(w.prompt)) { btn.click(); sent = !!await until(() => !flat(text(find() || box)).includes(flat(w.prompt).slice(0, 30)), 4000); }
  }
  if (!offered) show(sent ? 'Postify: sent. A button appears here when the picture is ready.' : typed ? 'Postify: the description is typed. Press Send.' : 'Postify: sign in if needed, paste the description with Ctrl+V and press Send.');
})();
