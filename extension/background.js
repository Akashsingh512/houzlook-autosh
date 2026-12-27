// Clicking the toolbar icon opens the Postify side panel.
chrome.runtime.onInstalled.addListener(() => chrome.sidePanel.setPanelBehavior({openPanelOnActionClick: true}));
chrome.runtime.onStartup.addListener(() => chrome.sidePanel.setPanelBehavior({openPanelOnActionClick: true}));

/* ---------- pictures for Postify's Create section ----------
   After you press ChatGPT or Gemini in Postify, the description is typed and sent for you (ai-site.js).
   One click on "Use this picture in Postify" brings the picture back. The right-click menu does the same. */
const POSTIFY = 'http://127.0.0.1:8765/api/studio/';
const AI_SITES = ['https://chatgpt.com/*', 'https://gemini.google.com/*'];
chrome.runtime.onInstalled.addListener(() => chrome.contextMenus.removeAll(() => {
  chrome.contextMenus.create({id: 'postify-img', title: 'Send picture to Postify', contexts: ['image']});
  chrome.contextMenus.create({id: 'postify-any', title: 'Send picture to Postify', contexts: ['page', 'link', 'selection'], documentUrlPatterns: AI_SITES});   // some sites cover the picture with a button
}));
chrome.contextMenus.onClicked.addListener((info, tab) => sendPicture(info, tab));
chrome.runtime.onMessage.addListener((m, from, reply) => {
  if (m?.type === 'postify-take' && from.tab) { sendPicture({srcUrl: String(m.src || ''), frameId: from.frameId}, from.tab).then(j => { reply(j); if (!j.error) backToPostify(); }); return true; }
  if (m?.type !== 'postify-wanted') return;
  fetch(POSTIFY + 'ext_wanted', {method: 'POST', body: '{}'}).then(r => r.json()).then(reply, () => reply({}));
  return true;
});

async function backToPostify() {
  const [t] = await chrome.tabs.query({url: 'http://127.0.0.1/*'}).then(a => a.filter(t => t.url.startsWith(new URL(POSTIFY).origin + '/')));
  if (t) { await chrome.tabs.update(t.id, {active: true}); chrome.windows.update(t.windowId, {focused: true}); }
}
const say = (tab, text, bad) => chrome.scripting.executeScript({target: {tabId: tab.id}, args: [text, !!bad], func: (text, bad) => {
  document.getElementById('__postify_say')?.remove();
  const d = document.createElement('div');
  d.id = '__postify_say'; d.textContent = text;
  d.style.cssText = `position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:2147483647;max-width:90vw;padding:12px 18px;border-radius:12px;font:600 14px/1.4 system-ui;color:#fff;background:${bad ? '#b91c1c' : '#15803d'};box-shadow:0 8px 30px rgba(0,0,0,.35)`;
  document.documentElement.append(d); setTimeout(() => d.remove(), 7000);
}}).catch(() => {});

/* runs in the page: the clicked picture, or the biggest one on screen, as base64 */
async function grab(src) {
  if (!src) {
    const seen = [...document.images].map(i => { const r = i.getBoundingClientRect(), w = Math.min(r.right, innerWidth) - Math.max(r.left, 0), h = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0); return [w > 0 && h > 0 && i.naturalWidth >= 256 ? w * h : 0, i]; }).sort((a, b) => b[0] - a[0])[0];
    if (!seen || !seen[0]) return {error: 'No picture was found here. Scroll to it and try again.'};
    src = seen[1].currentSrc || seen[1].src;
  }
  try {
    const b = await (await fetch(src)).blob();
    if (!b.type.startsWith('image/')) throw 0;
    return {b64: await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(b); })};
  } catch { return {src}; }
}
async function sendPicture(info, tab) {
  try {
    const [r] = await chrome.scripting.executeScript({target: {tabId: tab.id, ...(info.frameId ? {frameIds: [info.frameId]} : {})}, func: grab, args: [info.srcUrl || '']});
    const got = r?.result || {};
    if (got.error) throw new Error(got.error);
    let body;
    if (got.b64) body = Uint8Array.from(atob(got.b64), c => c.charCodeAt(0));
    else { const x = await fetch(got.src, {credentials: 'include'}); if (!x.ok) throw new Error('This picture could not be read. Copy it and press Ctrl+V in Postify.'); body = await x.arrayBuffer(); }
    const res = await fetch(POSTIFY + 'ext_photo', {method: 'POST', body}).catch(() => { throw new Error('Postify is not running on this PC.'); }), j = await res.json();
    if (!res.ok) throw new Error(j.error);
    say(tab, j.placed ? 'The picture is on your slide in Postify.' : 'The slide changed, so the picture was saved in your photos in Postify.');
    return j;
  } catch (e) { say(tab, e.message, true); return {error: e.message}; }
}
