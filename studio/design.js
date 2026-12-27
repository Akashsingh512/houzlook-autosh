/* Postify Create: draws one post from {brand, look, format, slides}. The same layouts are used for the
   dashboard preview, the finished images, and (animated as a function of time) the finished Reel. */
(() => {
const FONTS = {
  modern:   ["'Space Grotesk'", "'Space Grotesk'", 700, 500, -0.035],
  elegant:  ["'DM Serif Display'", "'DM Sans'", 400, 450, -0.015],
  friendly: ["'Poppins'", "'Poppins'", 700, 500, -0.03],
  strong:   ["'Archivo Black'", "'Archivo'", 400, 500, -0.03],
};
const FALL = "'Poppins','Nirmala UI','Segoe UI',sans-serif";
const face = (n, f, w, r) => `@font-face{font-family:'${n}';src:url(/studio/fonts/${f}.woff2) format('woff2');font-weight:${w};font-display:block${r ? ';unicode-range:' + r : ''}}`;
const HI = 'U+0900-097F,U+1CD0-1CF9,U+200C-200D,U+20B9,U+25CC,U+A830-A839,U+A8E0-A8FF';
const FACES = [face('Space Grotesk', 'space-grotesk', '300 700'), face('Space Grotesk', 'space-grotesk-ext', '300 700', 'U+0100-02FF,U+1E00-1EFF,U+20A0-20BF'),
  face('DM Serif Display', 'dm-serif', 400), face('DM Sans', 'dm-sans', '100 1000'), face('Archivo Black', 'archivo-black', 400), face('Archivo', 'archivo', '100 900'),
  face('Poppins', 'poppins-500', 500), face('Poppins', 'poppins-700', 700), face('Poppins', 'poppins-hi-500', 500, HI), face('Poppins', 'poppins-hi-700', 700, HI)].join('');
const CSS = `
.ds{position:relative;overflow:hidden;background:var(--bg);color:var(--ink);font-family:var(--fb);font-weight:var(--wb);line-height:1.38;--k:1;text-align:left;-webkit-font-smoothing:antialiased;letter-spacing:-.01em}
.ds *{box-sizing:border-box;margin:0;padding:0}.ds img{display:block}
.ds .ph{position:absolute;overflow:hidden;background:#222}.ds .ph img{width:100%;height:100%;object-fit:cover;transform-origin:50% 45%}
.ds .full{inset:0}.ds .shade{position:absolute;inset:0}
.ds .deco{position:absolute;border-radius:50%;background:var(--tint)}.ds .deco.ring{background:none;border:96px solid var(--tint)}
.ds .site{position:absolute;left:var(--px);bottom:74px;font-size:36px;opacity:.85}
.ds .ghost{position:absolute;color:var(--tint2)}.ds svg{display:block;width:100%;height:100%;fill:none;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round;overflow:visible}
.ds .logo{position:absolute;left:var(--px);display:flex;align-items:center;gap:18px;font:var(--wh) 36px/1 var(--fh);letter-spacing:-.01em}
.ds .logo img,.ds .biglogo img{height:62px;width:auto;max-width:420px;object-fit:contain}.ds .logo img,.ds .biglogo img{flex:none}.ds .plate{background:#fff;border-radius:16px;padding:9px 11px}
.ds .box{position:absolute;left:var(--px);right:var(--pr);display:flex;flex-direction:column}
.ds .box>*{flex:none}
.ds .kick{font-size:calc(42px*var(--k));margin-bottom:calc(20px*var(--k));opacity:.92}
.ds .h{font-family:var(--fh);font-weight:var(--wh);line-height:1.04;letter-spacing:var(--ls);overflow-wrap:normal;text-wrap:balance}
.ds .h.hi{line-height:1.24;letter-spacing:0}
.ds .w{display:inline-block;will-change:transform}.ds .hl{color:var(--hl)}
.ds .t{font-size:calc(var(--ts)*var(--k));margin-top:calc(30px*var(--k));max-width:880px;opacity:.94;text-wrap:pretty}
.ds .num{font:var(--wh) calc(150px*var(--k))/.8 var(--fh);color:var(--hl);letter-spacing:-.05em;margin-bottom:calc(46px*var(--k))}
.ds .ico{width:calc(330px*var(--k));height:calc(330px*var(--k));color:var(--hl);margin:0 0 calc(56px*var(--k)) calc(-18px*var(--k))}
.ds ul{list-style:none;margin-top:calc(52px*var(--k));border-top:3px solid var(--rule)}
.ds li{display:flex;gap:30px;align-items:center;padding:calc(29px*var(--k)) 0;border-bottom:3px solid var(--rule);font-size:calc(49px*var(--k));line-height:1.22}
.ds li i{flex:none;width:calc(50px*var(--k));height:calc(50px*var(--k));color:var(--hl)}
.ds .cmp{display:grid;grid-template-columns:1fr 1fr;gap:28px;margin-top:calc(56px*var(--k))}
.ds .col{border-radius:30px;padding:calc(40px*var(--k)) 36px;background:var(--tint);font-size:calc(41px*var(--k));line-height:1.26}
.ds .col.b{background:var(--hl);color:var(--onhl)}.ds .col b{display:block;font:var(--wh) calc(50px*var(--k))/1.1 var(--fh);margin-bottom:calc(10px*var(--k))}
.ds .col p{padding-top:calc(24px*var(--k))}
.ds .biglogo{display:flex;align-items:center;gap:26px;font:var(--wh) 74px/1 var(--fh);letter-spacing:-.02em;margin-bottom:74px;transform-origin:0 50%}.ds .biglogo img{height:128px;max-width:760px}
.ds .biglogo .plate{padding:18px 20px;border-radius:26px}
.ds .btn{align-self:flex-start;background:var(--btn);color:var(--onbtn);border-radius:99px;padding:26px 48px;font-size:46px;font-weight:700;margin-top:calc(58px*var(--k));line-height:1.1;transform-origin:0 50%}
.ds .tel{font-size:44px;margin-top:32px}
.ds .swipe{position:absolute;right:var(--px);display:flex;align-items:center;gap:16px;font-size:36px}.ds .swipe i{width:50px;height:50px}
.ds .pg{position:absolute;right:var(--px);font-size:34px;font-variant-numeric:tabular-nums;opacity:.75}`;

/* ---------- colour ---------- */
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const hex = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const mix = (a, b, k) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * k));
const lum = h => rgb(h).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
const con = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const push = (c, bg, want, to) => { for (let k = 0; k <= 1; k += .08) { const m = mix(c, to, k); if (con(m, bg) >= want) return m; } return to; };
const rgba = (h, a) => `rgba(${rgb(h)},${a})`;
function tone(kind, b) {
  const { main, dark, light, accent } = b.colors, on = c => con(light, c) >= 3.2 ? light : dark;
  const mk = (bg, ink, hl, btn) => ({ bg, ink, hl, onhl: on(hl), btn, onbtn: on(btn), tint: rgba(ink, .075), tint2: rgba(ink, .13), rule: rgba(ink, .17) });
  if (kind === 'main') { const ink = on(main), other = ink === light ? dark : light; return mk(main, ink, con(other, main) >= 3 ? other : ink, con(other, main) >= 3 ? other : ink); }
  if (kind === 'dark') { const hl = push(main, dark, 3.4, light); return mk(dark, light, hl, hl); }
  if (kind === 'photo') { const hl = push(accent, '#4a4540', 5, '#ffffff'); return { ...mk('#1b1917', '#ffffff', hl, hl), photo: 1, onhl: '#17150f', onbtn: '#17150f', tint: 'rgba(255,255,255,.16)' }; }
  const hl = push(main, light, 3.2, dark); return mk(light, dark, hl, hl);
}
const ORDER = { editorial: ['light', 'light', 'light', 'light'], bold: ['main', 'light', 'main', 'light'], night: ['dark', 'dark', 'dark', 'dark'] };
const REELS = { editorial: ['light', 'main', 'light', 'dark'], bold: ['main', 'light', 'dark', 'light'], night: ['dark', 'main', 'dark', 'light'] };
function kindOf(p, i, full) {
  if (full) return 'photo';
  const n = p.slides.length, s = p.slides[i];
  if (s.layout === 'end' && n > 1) return p.look === 'editorial' && p.format !== 'reel' ? 'main' : p.look === 'night' && p.format !== 'reel' ? 'main' : 'dark';
  return (p.format === 'reel' ? REELS : ORDER)[p.look]?.[i % 4] || 'light';
}

/* ---------- building ---------- */
const E = (c, parent, txt, tag = 'div') => { const e = document.createElement(tag); if (c) e.className = c; if (txt != null) e.textContent = txt; parent?.append(e); return e; };
const icon = (name, parent, sw = 1.5, c = 'i') => { const e = E(c === 'i' ? '' : c, parent, null, c === 'i' ? 'i' : 'div'); e.innerHTML = `<svg viewBox="0 0 24 24" stroke-width="${sw}">${window.DESIGN_ICONS[name] || window.DESIGN_ICONS.sparkles}</svg>`; return e; };
const INDIC = /[\u0900-\u0dff]/;
/* "Plan the *whole wall*" -> words, the starred ones in the highlight colour */
function words(parent, s, cls) {
  const h = E('h ' + cls + (INDIC.test(s) ? ' hi' : ''), parent); let on = false;
  String(s || '').split(/\s+/).filter(Boolean).forEach((w, i) => {
    if (i) h.append(' ');
    const e = E('w', h);
    w.split('*').forEach((bit, k) => { if (k) on = !on; if (bit) E(on ? 'hl' : '', e, bit, 'span'); });
  });
  return h;
}
/* the plate behind the logo: none when every main colour of the logo is easy to see, else white (dark for a logo made of light colours) */
function plateFor(b, T) {
  if (b.logo_opaque) return con('#ffffff', T.bg) > 1.25 ? '#ffffff' : '';
  const cs = b.logo_colors?.length ? b.logo_colors : [b.logo_color || '#888888'], worst = bg => Math.min(...cs.map(c => con(c, bg)));
  // letters on a photo must also stand out where the photo is brighter
  if (Math.min(worst(T.bg), T.photo && b.logo_has_name ? worst('#8a8580') : 99) >= 2) return '';
  return worst(b.colors.dark) > worst('#ffffff') * 1.5 ? b.colors.dark : '#ffffff';
}
function lockup(parent, b, cls, T) {
  const e = E(cls, parent), big = cls === 'biglogo';
  if (b.logo) {
    const im = E('', null, null, 'img'), pl = plateFor(b, T), r = b.logo_ratio; im.src = b.logo;
    if (r) { const h = Math.min(b.logo_has_name ? big ? Math.min(230, Math.sqrt(100000 / r)) : Math.min(96, Math.sqrt(26000 / r)) : big ? 128 : 62, (big ? 760 : 440) / r); im.style.height = h.toFixed(1) + 'px'; im.style.width = (h * r).toFixed(1) + 'px'; im.style.maxWidth = 'none'; }
    if (pl) { const q = E('plate', e); q.style.background = pl; q.append(im); } else e.append(im);
  }
  if (!b.logo || !b.logo_has_name) { const n = E('', e, null, 'span'); String(b.name || '').split('*').forEach((bit, k) => bit && E(k % 2 ? 'hl' : '', n, bit, 'span')); }
  return e;
}
function build(p, i, W = 1080, H) {
  const s = p.slides[i], b = p.brand, reel = p.format === 'reel', n = p.slides.length;
  H = H || (reel ? 1920 : 1350);
  const F = FONTS[b.font] || FONTS.modern, L = s.layout, pic = s.photo && L !== 'end';
  const split = pic && L === 'point' && !reel, full = pic && !split, T = tone(kindOf(p, i, full), b);
  const d = E('ds'); d.style.cssText = `width:${W}px;height:${H}px`;
  const v = { bg: T.bg, ink: T.ink, hl: T.hl, onhl: T.onhl, btn: T.btn, onbtn: T.onbtn, tint: T.tint, tint2: T.tint2, rule: T.rule, fh: F[0] + ',' + FALL, fb: F[1] + ',' + FALL, wh: F[2], wb: F[3], ls: F[4] + 'em', px: '84px', ts: reel ? '56px' : '45px', pr: reel ? '118px' : '84px' };
  for (const k in v) d.style.setProperty('--' + k, v[k]);
  const top = reel ? 250 : 178, bot = reel ? 430 : 96;          // Reels keep clear of Instagram's own buttons and caption
  let boxTop = top + (reel ? 120 : 0), just = 'flex-end';
  if (pic) {
    const ph = E('ph' + (split ? '' : ' full'), d), im = E('', ph, null, 'img'); im.src = p.url(s.photo); im.dataset.a = 'photo';
    if (split) { ph.style.cssText = `left:0;right:0;top:0;height:${Math.round(H * .53)}px`; boxTop = Math.round(H * .53) + 56; just = 'flex-start'; const g = E('shade', ph); g.style.background = 'linear-gradient(rgba(0,0,0,.5),transparent 32%)'; }
    else { const g = E('shade', d); g.style.background = L === 'cover' || L === 'point' ? `linear-gradient(rgba(12,10,8,.55),rgba(12,10,8,.06) 24%,rgba(12,10,8,.12) 42%,rgba(12,10,8,.86) 82%)` : 'rgba(14,12,10,.72)'; }
  } else {
    const c = E('deco' + (i % 2 ? ' ring' : ''), d), big = reel ? 1180 : 900, pos = [[.42, -.3], [-.38, .5], [.5, .46], [-.34, -.26]][i % 4];
    c.style.cssText = `width:${big}px;height:${big}px;left:${pos[0] * W}px;top:${pos[1] * H}px`; c.dataset.a = 'deco';
    if (L === 'cover') { const g = icon(s.icon || 'sparkles', d, 1, 'ghost'); const z = reel ? 860 : 720; g.style.cssText = `width:${z}px;height:${z}px;right:${-z * .2}px;top:${reel ? 330 : 40}px`; g.dataset.a = 'draw'; }
  }
  const lk = L !== 'end' && lockup(d, b, 'logo', split ? { bg: '#2a2724', photo: 1 } : T);
  if (lk) { lk.style.top = (reel ? 210 : 74) - (lk.querySelector('.plate') && b.logo_has_name ? 9 : 0) + 'px'; if (split) lk.style.cssText += ';color:#fff;--hl:' + tone('photo', b).hl; }
  if (!reel && n > 1 && L !== 'end') { if (i === 0) { const w = E('swipe', d, 'Swipe'); w.style.top = '80px'; if (split) w.style.color = '#fff'; icon('arrow', w, 2); } else { const g = E('pg', d, `${i + 1}/${n}`); g.style.top = '88px'; if (split) g.style.color = '#fff'; } }
  const lone = !reel && n === 1 && L !== 'end' && b.site; if (lone) E('site', d, b.site);
  const box = E('box', d); box.style.top = boxTop + 'px'; box.style.bottom = bot + (lone ? 84 : 0) + 'px';
  if (L === 'list' || L === 'compare' || L === 'end') just = 'center';
  if (L === 'point' && !pic) just = reel ? 'center' : 'flex-end';
  if (L === 'cover' && !pic) just = 'flex-end';
  box.style.justifyContent = just;
  const add = (cls, txt, a) => { if (!txt) return; const e = E(cls, box, txt); e.dataset.a = a; return e; };
  const head = px => { if (!s.head) return; const h = words(box, s.head, ''); h.style.fontSize = `calc(${px}px*var(--k))`; h.dataset.a = 'words'; return h; };
  if (L === 'end') {
    const g = lockup(box, b, 'biglogo', T); g.dataset.a = 'pop'; head(112); add('t', s.text, 'up');
    add('btn', s.cta || b.site, 'pop'); if (b.phone) add('tel', b.phone, 'up');
  } else if (L === 'list') {
    add('kick', s.kicker, 'up'); head(reel ? 118 : 94); const ul = E('', box, null, 'ul');
    (s.items || []).forEach(x => { const li = E('', ul, null, 'li'); icon('check', li, 2.6); E('', li, x, 'span'); li.dataset.a = 'item'; });
  } else if (L === 'compare') {
    add('kick', s.kicker, 'up'); head(94); const g = E('cmp', box);
    [['', s.left], ['b', s.right]].forEach(([c, x]) => { const q = E('col ' + c, g); q.dataset.a = 'item'; E('', q, x?.title || '', 'b'); (x?.items || []).forEach(y => E('', q, y, 'p')); });
  } else if (L === 'point') {
    if (!pic) { const g = icon(s.icon || 'sparkles', box, 1.25, 'ico'); g.dataset.a = 'draw'; }
    if (s.n) { const e = add('num', String(s.n), 'up'); if (split) e.style.fontSize = 'calc(104px*var(--k))', e.style.marginBottom = 'calc(30px*var(--k))'; }
    add('kick', s.kicker, 'up'); head(split ? 88 : reel ? 136 : 116); add('t', s.text, 'up');
  } else { add('kick', s.kicker, 'up'); head(reel ? 156 : 148); add('t', s.text, 'up'); }
  d._box = box; return d;
}
/* shrink the type until everything is inside its area; returns false if the text is simply too long */
function fit(d) {
  const b = d._box, max = b.clientHeight, wide = b.clientWidth;
  const over = () => { let h = 0; for (const c of b.children) { const s = getComputedStyle(c); h += c.offsetHeight + parseFloat(s.marginTop) + parseFloat(s.marginBottom); }
    return h > max + 1 || [...b.querySelectorAll('.w,.col b,.btn')].some(w => w.offsetWidth > (w.closest('.col') ? wide / 2 - 85 : wide) + 1); };
  let k = 1; d.style.setProperty('--k', 1);
  while (over() && k > .46) { k -= .03; d.style.setProperty('--k', k.toFixed(2)); }
  return !over();
}

/* ---------- motion: everything is a function of time, so every frame can be drawn exactly ---------- */
const cl = x => Math.max(0, Math.min(1, x)), out = x => 1 - (1 - cl(x)) ** 4, io = x => (x = cl(x)) < .5 ? 8 * x ** 4 : 1 - (-2 * x + 2) ** 4 / 2;
const back = x => { x = cl(x) - 1; return 1 + 2.4 * x ** 3 + 1.4 * x ** 2; };
const count = s => [s.kicker, s.head, s.text, ...(s.items || []), s.left?.title, s.right?.title, ...(s.left?.items || []), ...(s.right?.items || [])].filter(Boolean).join(' ').split(/\s+/).length;
function times(p) { let t = 0; return p.slides.map((s, i) => { const d = s.layout === 'end' ? 3.4 : Math.min(5.5, Math.max(2.4, 1.25 + .2 * count(s))), r = { t0: t, d }; t += d; return r; }); }
function reel(p) {
  const root = E('ds'); root.style.cssText = 'width:1080px;height:1920px;background:#000';
  const T = times(p), total = T.at(-1).t0 + T.at(-1).d, sc = p.slides.map((_, i) => { const e = build(p, i); e.style.position = 'absolute'; e.style.inset = '0'; root.append(e); return e; });
  let okay = true;
  const plan = sc.map(e => {
    const L = []; let at = .28;
    e.querySelectorAll('[data-a]').forEach(x => {
      const a = x.dataset.a;
      if (a === 'photo' || a === 'deco') return L.push([a, x, 0]);
      if (a === 'draw') { x.querySelectorAll('svg>*').forEach(y => { y.setAttribute('pathLength', 1); y.style.strokeDasharray = 1; }); L.push([a, x, .12]); if (x.className !== 'ghost') at += .2; return; }
      if (a === 'words') { const w = [...x.querySelectorAll('.w')]; w.forEach((y, k) => L.push(['word', y, at + k * .085])); at += w.length * .085 + .12; return; }
      L.push([a, x, at]); at += a === 'item' ? .34 : .2;
    }); return L;
  });
  function seek(t) {
    t = Math.min(t, total - .001);
    sc.forEach((e, i) => {
      const { t0, d } = T[i], u = t - t0, nextIn = i + 1 < sc.length ? T[i + 1].t0 + .62 : 1e9, show = (i === 0 || u >= 0) && t < nextIn;
      e.style.visibility = show ? 'visible' : 'hidden'; if (!show) return;
      const c = io(u / .6);
      e.style.clipPath = i === 0 || c >= 1 ? 'none' : i % 3 === 1 ? `inset(${(1 - c) * 100}% 0 0 0)` : i % 3 === 2 ? `circle(${c * 125}% at 18% 78%)` : `inset(0 0 0 ${(1 - c) * 100}%)`;
      for (const [a, x, at] of plan[i]) {
        const v = i === 0 ? u + .2 : u - .12, q = v - at;
        if (a === 'photo') x.style.transform = `scale(${1.05 + .13 * (i % 2 ? 1 - u / (d + .6) : u / (d + .6))})`;
        else if (a === 'deco') x.style.transform = `translate(${Math.sin(t * .55 + i) * 34}px,${Math.cos(t * .5 + i) * 40}px)`;
        else if (a === 'draw') { [...x.querySelectorAll('svg>*')].forEach((y, k) => { const z = io((q - k * .13) / .95); y.style.strokeDasharray = z > .998 ? 'none' : 1; y.style.strokeDashoffset = 1 - z; y.style.opacity = z > .002 ? 1 : 0; }); x.style.transform = `translateY(${Math.sin(t * 1.3) * 9}px)`; }
        else if (a === 'word') { const z = out(q / .62); x.style.opacity = cl(q / .16); x.style.transform = `translateY(${(1 - z) * 84}px) rotate(${(1 - z) * 5}deg)`; }
        else if (a === 'up') { const z = out(q / .6); x.style.opacity = cl(q / .35); x.style.transform = `translateY(${(1 - z) * 46}px)`; }
        else if (a === 'item') { const z = out(q / .6); x.style.opacity = cl(q / .3); x.style.transform = `translateX(${(1 - z) * 110}px)`; }
        else if (a === 'pop') { x.style.opacity = cl(q / .15); x.style.transform = `scale(${.6 + .4 * back(q / .55)})`; }
      }
    });
  }
  return { el: root, total, times: T, coverAt: Math.min(T[0].d - .15, 2.2), fit: () => (okay = sc.map(fit).every(Boolean)), seek };
}

let faces;
async function ready(font) {
  if (!faces) { faces = E('', document.head, FACES, 'style'); }
  const F = FONTS[font] || FONTS.modern;
  await Promise.all([`${F[2]} 40px ${F[0]}`, `${F[3]} 40px ${F[1]}`, "500 40px 'Poppins'", "700 40px 'Poppins'"].flatMap(f => [document.fonts.load(f, 'Aa₹'), document.fonts.load(f, 'अ')])).catch(() => {});
}
window.DESIGN_ICONS.arrow = '<path d="M4 12h16M13 5l7 7-7 7"/>';
/* put a design inside `host`, scaled to `width` screen pixels */
function mount(host, el, width, H) {
  const sh = host.shadowRoot || host.attachShadow({ mode: 'open' }), z = width / 1080;
  sh.innerHTML = `<style>${CSS}</style>`; host.style.cssText = `display:block;width:${width}px;height:${Math.round(H * z)}px;overflow:hidden;position:relative`;
  el.style.transform = `scale(${z})`; el.style.transformOrigin = '0 0'; sh.append(el);
}
window.Design = { FONTS, CSS, build, fit, reel, ready, mount, con, icons: Object.keys(window.DESIGN_ICONS).filter(k => !['arrow', 'x', 'check'].includes(k)), height: f => f === 'reel' ? 1920 : 1350 };
})();
