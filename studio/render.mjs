// Turns one draft into finished files: node render.mjs {"base","id","out","ffmpeg","chrome","music"}
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { once } from 'node:events';
const a = JSON.parse(process.argv[2]), sleep = ms => new Promise(r => setTimeout(r, ms)), FPS = 30;
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'postify-render-'));
const chrome = spawn(a.chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${prof}`, '--no-first-run', '--mute-audio', '--hide-scrollbars', '--force-color-profile=srgb', '--disable-extensions', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-gpu-vsync', '--disable-frame-rate-limit', 'about:blank'], { stdio: 'ignore', windowsHide: true });
let ff, root, leaving = false; 
const quit = async (code, msg) => {
  if (leaving) return; leaving = true;
  if (msg) console.log('E ' + msg);
  ff?.exitCode === null && ff.kill();
  if (chrome.exitCode === null) { root?.('Browser.close').catch(() => {}); await Promise.race([once(chrome, 'exit'), sleep(2500)]); }
  if (chrome.exitCode === null) { chrome.kill(); await Promise.race([once(chrome, 'exit'), sleep(3000)]); }
  for (let i = 0; i < 25; i++) { try { fs.rmSync(prof, { recursive: true, force: true }); break; } catch { await sleep(200); } }
  process.exit(code);
};
for (const k of ['unhandledRejection', 'uncaughtException']) process.on(k, e => quit(1, String(e?.message || e)));
try {
let port; for (let i = 0; i < 150 && !port; i++) { try { port = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { await sleep(100); } }
if (!port) await quit(1, 'The browser did not start.');
const link = async url => {
  const ws = new WebSocket(url), wait = new Map(); let id = 0, gone = '';
  await new Promise((r, x) => { ws.onopen = r; ws.onerror = () => x(new Error('Could not reach the browser')); });
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { const w = wait.get(m.id); wait.delete(m.id); if (w) m.error ? w[1](new Error(m.error.message)) : w[0](m.result); } };
  ws.onclose = e => { gone = `The page connection closed (${e.code})`; for (const w of wait.values()) w[1](new Error(gone)); };
  const send = (method, params = {}) => new Promise((r, x) => {
    if (gone) return x(new Error(gone));
    const n = ++id, late = setTimeout(() => { wait.delete(n); x(new Error('The browser stopped answering')); }, 25000);
    wait.set(n, [v => { clearTimeout(late); r(v); }, e => { clearTimeout(late); x(e); }]); ws.send(JSON.stringify({ id: n, method, params }));
  });
  return send;
};
root = await link((await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()).webSocketDebuggerUrl);
const tab = async H => { for (let n = 1; ; n++) try { return await page(H); } catch (e) { if (n === 3) throw e; await sleep(400); } };
async function page(H) {       // each page gets its own window: a page in a background tab neither loads nor draws
  const { targetId } = await root('Target.createTarget', { url: 'about:blank', newWindow: true, width: 1080, height: H });
  const send = await link(`ws://127.0.0.1:${port}/devtools/page/${targetId}`);
  const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'Page error'); return r.result.value; };
  await send('Emulation.setDeviceMetricsOverride', { width: 1080, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `${a.base}/studio/render.html?id=${a.id}` });
  let info; for (let i = 0; i < 300 && !info; i++) { info = await ev('window.info').catch(() => null); if (!info) await sleep(100); }
  if (!info || info.error) throw new Error(info?.error || 'The design did not load.');
  const shot = async (x, q = 90) => { await ev(`(async()=>{await show(${x})})()`); return Buffer.from((await send('Page.captureScreenshot', { format: 'jpeg', quality: q, optimizeForSpeed: true })).data, 'base64'); };
  return { info, shot, send };
}
const first = await tab(1920), { info } = first;
if (!info.reel) {
  await first.send('Emulation.setDeviceMetricsOverride', { width: 1080, height: 1350, deviceScaleFactor: 1, mobile: false });
  for (let i = 0; i < info.n; i++) { fs.writeFileSync(path.join(a.out, String(i + 1).padStart(2, '0') + '.jpg'), await first.shot(i, 94)); console.log('P ' + (i + 1) / info.n); }
  await quit(0);
}
fs.writeFileSync(path.join(a.out, 'cover.jpg'), await first.shot(info.coverAt, 92));
const total = Math.round(info.total * FPS), dur = total / FPS, tabs = [first, ...await Promise.all([1, 2, 3, 4].map(() => tab(1920)))];
const args = ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', FPS, '-c:v', 'mjpeg', '-i', '-'];
if (a.music) args.push('-stream_loop', '-1', '-i', a.music); else args.push('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo');
args.push('-map', '0:v', '-map', '1:a', '-t', dur, '-vf', 'scale=in_range=full:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-af', `afade=t=in:d=0.15,afade=t=out:st=${(dur - 1.3).toFixed(2)}:d=1.3`,
  '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-maxrate', '12M', '-bufsize', '24M', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-movflags', '+faststart', path.join(a.out, '01.mp4'));
ff = spawn(a.ffmpeg, args.map(String), { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true }); let err = ''; ff.stderr.on('data', d => err += d); ff.stdin.on('error', () => {});
const done = new Map; let next = 0, wrote = 0, lost = 0; const ended = once(ff, 'exit');
await Promise.all(tabs.map(async t => {
  while (next < total) {
    while (next - wrote > 60) await sleep(10);
    const i = next++; if (i >= total) break;
    for (;;) {                // a page can lose its connection now and then: open a fresh one and draw the same frame again
      try { done.set(i, await t.shot(i / FPS)); break; } catch (e) { if (++lost > 6) throw e; t = await tab(1920); }
    }
    while (done.has(wrote)) { const b = done.get(wrote); done.delete(wrote); wrote++; if (ff.exitCode !== null) throw new Error('Video maker stopped: ' + err.slice(-200)); if (!ff.stdin.write(b)) await Promise.race([once(ff.stdin, 'drain'), ended]); if (wrote % 15 === 0) console.log('P ' + (wrote / total).toFixed(3)); }
  }
}));
ff.stdin.end(); const [code] = await ended;
await quit(code ? 1 : 0, code ? 'Video maker failed: ' + err.slice(-200) : '');
} catch (e) { await quit(1, String(e?.message || e)); }
