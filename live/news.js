/* Newsletter: the same three email templates as Postify on the laptop (extras.js). */
'use strict';
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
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
    ctaText: 'Book a free design consultation', ctaUrl: cfg.website_url || 'https://www.houzlook.com',
    footer: 'Houzlook Interiors · Bangalore (HSR Layout) · Bhubaneswar', unsub: '{{unsubscribe_url}}', month: mon};
}
let NL = null, nlView = 'preview', nlDevice = 'mobile';
function nlLoad() { if (!NL) { try { NL = JSON.parse(localStorage.getItem('postifyNews') || 'null'); } catch (e) { } NL = Object.assign(nlDefault(), NL || {}); } }
function nlSave() { try { localStorage.setItem('postifyNews', JSON.stringify(NL)); } catch { /* the draft is kept until the page closes */ }; }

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


function newsView(box) {
  nlLoad();
  const save = () => { nlSave(); show(); }, again = () => { nlSave(); draw(); };
  const field = (k, name, long) => labelled(name, long ? 'textarea' : 'input', NL[k], v => { NL[k] = v; save(); });
  const left = el('div', 'stack'), t = card('Template'), w = card('Text'), c = card('Projects', 'Each project has a photo, a title, a short text and an optional link.');
  Object.entries(NL_TPL).forEach(([k, [name, d]]) => { const b = el('button', 'option'); b.type = 'button'; b.setAttribute('aria-pressed', NL.tpl === k); b.append(el('b', '', name), el('span', '', d)); b.onclick = () => { NL.tpl = k; again(); }; t.append(b); });
  w.append(field('subject', 'Subject line'), field('preheader', 'Preview text, shown after the subject'));
  if (NL.tpl === 'roundup') w.append(field('month', 'Month'));
  w.append(field('headline', 'Headline'), field('intro', 'Intro', 1));
  if (NL.tpl === 'offer') w.append(field('offerTitle', 'Offer label'), field('offerText', 'Offer details', 1), field('offerCode', 'Offer code (optional)'));
  if (NL.tpl === 'roundup') w.append(field('tip', 'Design tip', 1));
  w.append(field('ctaText', 'Button text'), field('ctaUrl', 'Button link'), field('footer', 'Footer'), field('unsub', 'Unsubscribe link from your email tool'));
  NL.cards.forEach((p, i) => {
    const d = el('div', 'proj'), acts = el('div', 'chips'), f = el('input'); f.type = 'file'; f.accept = 'image/*'; f.hidden = true;
    if (p.img) { const im = el('img'); im.alt = ''; im.src = p.img.public; d.append(im); }
    f.onchange = () => f.files[0] && nlPhoto(async () => { const im = await loadImg(f.files[0]), k = Math.min(1, 1200 / im.naturalWidth, 1600 / im.naturalHeight), W = Math.round(im.naturalWidth * k), H = Math.round(im.naturalHeight * k);
      const j = await canvasJpg(im, W, H, g => g.drawImage(im, 0, 0, W, H)); p.img = await nlStore((await gh('POST', `${R}/git/blobs`, { content: await b64(j), encoding: 'base64' })).sha); });
    acts.append(btn(p.img ? 'Change photo' : 'Add photo', () => f.click()), btn('Move up', () => { if (i) { NL.cards.splice(i - 1, 0, NL.cards.splice(i, 1)[0]); again(); } }), btn('Remove', () => { NL.cards.splice(i, 1); again(); }), f);
    d.append(acts, labelled('Title', 'input', p.title, v => { p.title = v; save(); }), labelled('Text', 'textarea', p.text, v => { p.text = v; save(); }), labelled('Link (optional)', 'input', p.link, v => { p.link = v; save(); })); c.append(d);
  });
  const add = el('div', 'chips'); add.append(btn('Add a project', () => { NL.cards.push({ img: null, title: '', text: '', link: '' }); again(); }), btn('Fill from scheduled posts', nlFill)); c.append(add);
  left.append(t, w, c, btn('Start over', async () => { if (await ask('Start over?', 'This clears the newsletter draft on this device.', 'Clear')) { NL = nlDefault(); again(); } }));
  const right = card('Your email'), tabs = el('div', 'chips'), out = el('div'), acts = el('div', 'chips');
  [['preview', 'Preview'], ['html', 'HTML code'], ['text', 'Plain text']].forEach(([k, name]) => { const b = btn(name, () => { nlView = k; draw(); }); b.setAttribute('aria-pressed', nlView === k); tabs.append(b); });
  acts.append(btn('Copy HTML', () => copy(nlHTML('public'), 'HTML copied. Paste it in your email tool.')), btn('Copy text', () => copy(nlText(), 'Text copied')), btn('Download', () => { const a = el('a'), u = URL.createObjectURL(new Blob([nlHTML('public')], { type: 'text/html' })); a.href = u; a.download = 'newsletter.html'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }));
  right.append(tabs, out, acts, el('p', 'hint', 'Postify makes the email. You send it from your own email tool. The draft stays on this device.'));
  const grid = el('div', 'news'); grid.append(left, right); box.append(grid);
  function show() {
    if (nlView === 'preview') { let f = out.querySelector('iframe'); if (!f) { f = el('iframe'); f.title = 'Email preview'; f.setAttribute('sandbox', ''); out.replaceChildren(f); } f.srcdoc = nlHTML('public'); }
    else { const a = el('textarea', 'code'); a.readOnly = true; a.rows = 18; a.value = nlView === 'html' ? nlHTML('public') : nlText(); a.setAttribute('aria-label', 'Newsletter code'); out.replaceChildren(a); }
  }
  show();
}
// photos in an email must have a public address, so they are saved in the repository
async function nlStore(sha) {
  const file = `newsletter/assets/${nowIST().slice(0, 10).replace(/-/g, '')}-live-${enc(crypto.getRandomValues(new Uint8Array(6))).replace(/\W/g, '')}.jpg`;
  await commit('newsletter photo from Postify Live', () => [put(file, sha)]); const u = `https://raw.githubusercontent.com/${REPO}/main/${file}`; return { public: u, local: u };
}
async function nlPhoto(work) { if (busy) return; busy = true; toast('Adding the photo…'); try { await work(); nlSave(); toast('Photo added'); } catch (e) { toast(e.message); } finally { busy = false; if (tab === 'news') draw(); } }
function nlFill() {
  const ps = S.queue.filter(p => p.images.length).slice(0, 4); if (!ps.length) return toast('No scheduled posts have photos right now.');
  return nlPhoto(async () => { for (const p of ps) { const l = p.caption.split('\n').filter(x => x.trim()); NL.cards.push({ img: await nlStore(p.files[p.images[0]]), title: (l[0] || 'Our work').slice(0, 70), text: l.slice(1).join(' ').slice(0, 220), link: '' }); } });
}
