// Touch-control test in a phone-sized viewport: real touch events (CDP), simulation stepped at 30 Hz.
// Usage: node tools/touchtest.mjs   (dev server on :5173)
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
const p = await ctx.newPage(); const cdp = await ctx.newCDPSession(p);
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto((process.env.URL || 'http://127.0.0.1:5173/') + '?q=performance&dr=0', { waitUntil: 'load' });
await p.waitForFunction('(window.__dbg && window.__dbg.frames > 1) || window.__err', null, { timeout: 240000 });
let pass = 0, fail = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); cond ? pass++ : fail++; };
// Synthetic pointer events, hit-tested with elementFromPoint like a real finger (CDP touch events report wrong
// client coordinates under mobile emulation in this headless build, so they are not used here).
const touch = (type, pts) => p.evaluate(([type, pts]) => {
  const st = window.__tp = window.__tp || new Map(), seen = new Set();
  const fire = (el, t, x, y, id) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 100 + id, pointerType: 'touch', clientX: x, clientY: y, isPrimary: false }));
  for (const [x, y, id] of pts) {
    seen.add(id);
    if (!st.has(id)) { const el = document.elementFromPoint(x, y); st.set(id, el); fire(el, 'pointerdown', x, y, id); }
    else fire(st.get(id), 'pointermove', x, y, id);
  }
  if (type === 'touchEnd' || type === 'touchStart' || type === 'touchMove') for (const [id, el] of [...st]) if (!seen.has(id)) { fire(el, 'pointerup', 0, 0, id); st.delete(id); }
}, [type, pts]);
const run = (sec) => p.evaluate((s) => { const g = window.__dbg; for (let i = 0; i < s * 30; i++) g.step(1 / 30); }, sec);
const ev = (f) => p.evaluate(f);
ok('touch detected without URL flag', await ev('!!window.__dbg.touch'));
await p.tap('#title button');
await ev('window.__dbg.renderer.setAnimationLoop(null)');
// close intro dialogue if any, put the player on a long free foot path
await ev(`(()=>{const g=window.__dbg; let best=null; for(const n of g.geo.foot.list) for(const e of n.e) if(!best||e.len>best.len) best=e; const a=best.a||best.from||null; const n=g.geo.foot.list.find(n=>n.e.includes(best)); const h=Math.atan2(best.b.x-n.x,best.b.z-n.z); g.player.teleport(n.x,n.z,h); g.touch.update(); })()`);
ok('on-foot controls visible', await ev(`getComputedStyle(document.querySelector('#touch .tstick').parentElement).display!=='none'`));
// --- stick: push forward
let a = await ev('({x:window.__dbg.player.pos.x,z:window.__dbg.player.pos.z})');
await touch('touchStart', [[120, 300, 1]]); await touch('touchMove', [[120, 230, 1]]);
ok('stick gives analog forward', (await ev('window.__dbg.touch.ay')) > 0.9, 'ay=' + (await ev('window.__dbg.touch.ay')).toFixed(2));
await run(3);
let c = await ev('({x:window.__dbg.player.pos.x,z:window.__dbg.player.pos.z})');
const walked = Math.hypot(c.x - a.x, c.z - a.z);
ok('walking with stick', walked > 6, walked.toFixed(1) + ' m in 3 s');
// --- sprint button held with a second finger
const box = async (sel) => ev(`(()=>{const r=document.querySelector('${sel}').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`);
const sp = await box('#touch .b-sprint');
await touch('touchStart', [[120, 230, 1], [sp[0], sp[1], 2]]);
a = c; await run(3); c = await ev('({x:window.__dbg.player.pos.x,z:window.__dbg.player.pos.z})');
const ran = Math.hypot(c.x - a.x, c.z - a.z);
ok('sprint button', ran > walked * 1.3, ran.toFixed(1) + ' m in 3 s');
await touch('touchEnd', []);
ok('stick released', (await ev('window.__dbg.touch.ay')) === 0 && !(await ev(`window.__dbg.keys.has('ShiftLeft')`)));
// --- look drag on the right side
const yaw0 = await ev('window.__dbg.player.camYaw');
await touch('touchStart', [[560, 150, 3]]); await touch('touchMove', [[640, 150, 3]]); await run(0.1); await touch('touchEnd', []);
ok('look drag turns camera', Math.abs((await ev('window.__dbg.player.camYaw')) - yaw0) > 0.2);
// --- jump
const j = await box('#touch .b-jump'); await touch('touchStart', [[j[0], j[1], 4]]); await run(0.2); await touch('touchEnd', []);
ok('jump button', await ev('!window.__dbg.player.onGround || window.__dbg.player.vel.y !== 0'));
await run(1.5);
// --- camera button
const cam = await box('#touch .tsys .tb:nth-child(3)'); await touch('touchStart', [[cam[0], cam[1], 5]]); await touch('touchEnd', []); await run(0.1);
ok('camera button toggles first person', await ev('window.__dbg.player.firstPerson'));
await touch('touchStart', [[cam[0], cam[1], 5]]); await touch('touchEnd', []); await run(0.1);
// --- vehicle: place a car on the longest straight road, enter via action button
await ev(`(()=>{const g=window.__dbg; let best=null,bn=null; for(const n of g.geo.drive.list) for(const e of n.e) if(!e.way.br&&(!best||e.len>best.len)){best=e;bn=n;} const h=Math.atan2(best.b.x-bn.x,best.b.z-bn.z); const car=g.traffic.shared[0]; car.place(bn.x+Math.sin(h)*4,bn.z+Math.cos(h)*4,h,g.geo); g.player.teleport(car.x+Math.cos(h)*1.8,car.z-Math.sin(h)*1.8,h); })()`);
await run(0.2);
const use = await box('#touch .b-use');
// the first taps may advance the intro dialogue, then the same button enters the car
for (let i = 0; i < 8 && !(await ev('!!window.__dbg.player.vehicle')); i++) { await touch('touchStart', [[use[0], use[1], 6]]); await touch('touchEnd', []); await run(0.3); }
ok('action button enters vehicle', await ev('!!window.__dbg.player.vehicle'));
await ev('window.__dbg.touch.update()');
ok('driving controls visible', await ev(`getComputedStyle(document.querySelector('#touch .twheel').parentElement).display!=='none'`));
const gas = await box('#touch .b-gas'); await touch('touchStart', [[gas[0], gas[1], 7]]); await run(4);
const v1 = await ev('window.__dbg.player.vehicle.speed*3.6');
ok('gas button accelerates', v1 > 25, v1.toFixed(0) + ' km/h after 4 s');
const bar = await ev(`(()=>{const r=document.querySelector('#touch .tbar').getBoundingClientRect();return [r.left,r.top+r.height/2,r.width]})()`);
const h0 = await ev('window.__dbg.player.vehicle.heading');
await touch('touchStart', [[gas[0], gas[1], 7], [bar[0] + bar[2] * 0.5, bar[1], 8]]); await touch('touchMove', [[gas[0], gas[1], 7], [bar[0] + bar[2] * 0.9, bar[1], 8]]);
const st = await ev('window.__dbg.touch.steer'); await run(1.2);
const h1 = await ev('window.__dbg.player.vehicle.heading');
ok('steering bar steers right', st > 0.5 && h1 < h0 - 0.1, 'steer=' + st.toFixed(2) + ' dHeading=' + (h1 - h0).toFixed(2));
await touch('touchEnd', []);
const br = await box('#touch .b-brake'); await touch('touchStart', [[br[0], br[1], 9]]); await run(3);
const v2 = await ev('window.__dbg.player.vehicle.forwardSpeed*3.6');
ok('brake button slows / reverses', v2 < 5, v2.toFixed(0) + ' km/h');
await touch('touchEnd', []);
await ev(`(()=>{const v=window.__dbg.player.vehicle; v.vx=v.vz=0; v.speed=0;})()`); await run(0.5);
const ex = await box('#touch .b-exit'); await touch('touchStart', [[ex[0], ex[1], 10]]); await touch('touchEnd', []); await run(0.3);
ok('exit button leaves vehicle', await ev('!window.__dbg.player.vehicle'));
// --- pause + map
const pa = await box('#touch .tsys .tb:nth-child(1)'); await touch('touchStart', [[pa[0], pa[1], 11]]); await touch('touchEnd', []);
ok('pause button opens menu with touch options', await ev(`!!window.__dbg.hud.modal && document.querySelector('.sheet').textContent.includes('Touch: Tastengrösse')`));
ok('controls hidden in menu', await ev(`(window.__dbg.touch.update(), getComputedStyle(document.querySelector('#touch .tsys')).display==='none')`));
await ev('window.__dbg.hud.closeModal()');
ok('no runtime errors', errs.length === 0, errs.join(' | ').slice(0, 300));
await p.screenshot({ path: 'test-out/touchtest-end.png' });
console.log(`\n${pass} passed, ${fail} failed`);
await b.close(); process.exit(fail ? 1 : 0);
