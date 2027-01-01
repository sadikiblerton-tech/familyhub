#!/usr/bin/env node
// Headless screenshots and checks with SwiftShader.
// node tools/shot.mjs --url '?sandbox&t=10' --out test-out/engine/a.png [--eval 'js' | --evalfile f.js] [--iphone] [--size 1280x720] [--frames 3]
//   [--step 1.5]  simulate seconds first   [--port 5180]  own dev server port   [--serve http://127.0.0.1:5180]  use a running server
//   [--list file.json]  [{out,eval,step,frames,url?,render?}] several shots on one page (url reloads)   [--timeout 90]  [--hud 0]
// --eval runs as async function body with g = window.__game, ctx, THREE-free; its return value is printed as JSON.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { execSync } from 'node:child_process';
const a = process.argv.slice(2), opt = (n, d) => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, has = (n) => a.includes('--' + n);
if (has('help')) { console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1, 7).join('\n')); process.exit(0); }
const req = createRequire(import.meta.url); let pw; try { pw = req('playwright'); } catch { pw = req(execSync('npm root -g').toString().trim() + '/playwright'); }
const root = resolve(dirname(new URL(import.meta.url).pathname), '..'), port = +opt('port', 5180 + Math.floor(Math.random() * 400)), iphone = has('iphone');
const [W, H] = (opt('size', iphone ? '852x393' : '1280x720')).split('x').map(Number), timeout = +opt('timeout', 90) * 1000;
let base = opt('serve'), srv;
if (!base) {
  srv = spawn('node', [resolve(root, 'node_modules/vite/bin/vite.js'), '--port', String(port), '--strictPort'], { cwd: root, stdio: 'pipe' }); base = `http://127.0.0.1:${port}`;
  await new Promise((r, j) => { srv.stdout.on('data', (d) => /ready in|Local/.test(String(d)) && r()); srv.stderr.on('data', (d) => process.stderr.write(d)); srv.on('exit', (c) => j(new Error('vite exit ' + c))); setTimeout(r, 15000); });
}
const browser = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
let code = 0;
try {
  const cx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: +opt('dpr', 1), hasTouch: iphone, isMobile: iphone, ...(iphone ? { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' } : {}) });
  const page = await cx.newPage(); page.setDefaultTimeout(timeout);
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver|swiftshader/i.test(m.text())) console.log(`[${m.type()}] ${m.text().slice(0, 1800)}`); }); page.on('pageerror', (e) => { console.log('[pageerror]', e.message); code = 1; });
  const go = async (q) => { const u = q.startsWith('http') ? q : `${base}/${q}${q.includes('manual') || has('realtime') ? '' : (q.includes('?') ? '&' : '?') + 'manual'}`; const t = Date.now(); await page.goto(u, { waitUntil: 'domcontentloaded' }); await page.waitForFunction(() => window.__game); await page.evaluate(() => window.__game.ready); console.log(`geladen in ${((Date.now() - t) / 1000).toFixed(1)} s`); };
  const list = opt('list') ? JSON.parse(readFileSync(opt('list'), 'utf8')) : [{ out: opt('out'), eval: has('evalfile') ? readFileSync(opt('evalfile'), 'utf8') : opt('eval'), step: +opt('step', 0), frames: +opt('frames', 3) }];
  await go(opt('url', '?sandbox'));
  for (const s of list) {
    if (s.url) await go(s.url);
    const t = Date.now();
    const r = await page.evaluate(async ({ s, hud }) => { const g = window.__game, ctx = g.ctx; if (s.step) g.step(s.step); let v; if (s.eval) v = await new (Object.getPrototypeOf(async function () {}).constructor)('g', 'ctx', 'game', s.eval)(g, ctx, g.game); if (hud === '0') document.getElementById('ui').hidden = document.getElementById('touch').hidden = true; if (s.render !== false && s.out) g.render(s.frames ?? 3); return v === undefined ? null : JSON.stringify(v); }, { s, hud: opt('hud') });
    if (r) console.log(s.out ?? '', r);
    if (s.out) { const f = resolve(process.cwd(), s.out); mkdirSync(dirname(f), { recursive: true }); await page.waitForTimeout(60); await page.screenshot({ path: f, timeout }); console.log(`${s.out} (${((Date.now() - t) / 1000).toFixed(1)} s)`); }
  }
  const st = await page.evaluate(() => JSON.stringify(window.__game.stats())); if (has('stats')) console.log(st); const er = JSON.parse(st).errors; if (er.length) { console.log('FEHLER', er); code = 1; }
} catch (e) { console.error(e.message); code = 1; } finally { await browser.close().catch(() => {}); srv?.kill('SIGTERM'); }
process.exit(code);
