// Usage: node tools/shot.mjs name1 "js1" name2 "js2" ...   (screenshots land in test-out/)
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +(process.env.W || 1280), height: +(process.env.H || 720) }, hasTouch: !!process.env.MOBILE, isMobile: !!process.env.MOBILE });
p.on('console', m => { const t = m.text(); if ((m.type() === 'error' || m.type() === 'warning') && !/willReadFrequently|GPU stall|Unknown color/.test(t)) console.log('[page]', t.slice(0, 600)); });
p.on('pageerror', e => console.log('[pageerror]', e.message));
await p.goto(process.env.URL || 'http://127.0.0.1:5173/' + (process.env.QS || ''), { waitUntil: 'load' });
await p.waitForFunction('(window.__dbg && window.__dbg.frames > 1) || window.__err', null, { timeout: 240000 });
const err = await p.evaluate('window.__err'); if (err) console.log('BOOT ERROR', err);
for (let i = 0; i < args.length; i += 2) {
  try {
    const r = await p.evaluate(args[i + 1] || '0'); if (r !== undefined && r !== 0) console.log(args[i], '=>', JSON.stringify(r));
    const f0 = await p.evaluate('window.__dbg.frames');
    await p.waitForFunction(`window.__dbg.frames > ${f0} + ${process.env.FRAMES || 3}`, null, { timeout: 240000 });
    await p.screenshot({ path: `test-out/${args[i]}.png` });
  } catch (e) { console.log(args[i], 'FAILED', e.message.slice(0, 500)); }
}
await b.close();
