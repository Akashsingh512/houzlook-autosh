/* On ChatGPT or Gemini: if Postify is waiting for a picture, type its description into the message box. It never presses Send. */
(async () => {
  const w = await chrome.runtime.sendMessage({type: 'postify-wanted'}).catch(() => null);
  if (!w || !w.prompt) return;
  const big = e => { const r = e.getBoundingClientRect(); return r.width > 150 && r.height > 10; };
  const find = () => [...document.querySelectorAll('#prompt-textarea, rich-textarea [contenteditable=true], .ql-editor[contenteditable=true], main [contenteditable=true], main textarea, [contenteditable=true], textarea')].find(big);
  let box;
  for (let i = 0; i < 60 && !(box = find()); i++) await new Promise(r => setTimeout(r, 500));
  let typed = false;
  if (box) {
    await new Promise(r => setTimeout(r, 600));
    box = find() || box; box.focus();
    if (!(box.value ?? box.innerText).trim()) { document.execCommand('insertText', false, w.prompt); await new Promise(r => setTimeout(r, 200)); }
    typed = (box.value ?? box.innerText).includes(w.prompt.slice(0, 30));
  }
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:2147483647;max-width:min(560px,92vw);padding:12px 18px;border-radius:12px;font:600 14px/1.45 system-ui;color:#fff;background:#4f46e5;box-shadow:0 8px 30px rgba(0,0,0,.35);cursor:pointer';
  d.textContent = (typed ? 'Postify: the description is typed. Press Send.' : 'Postify: paste the description with Ctrl+V and press Send.') + ' When the picture is ready, right-click it and choose "Send picture to Postify".';
  d.onclick = () => d.remove(); document.documentElement.append(d); setTimeout(() => d.remove(), 25000);
})();
