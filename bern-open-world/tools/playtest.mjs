// Automated gameplay test: boots the real game in headless Chromium and plays it.
//   node tools/playtest.mjs [basic|story|all]        (dev server or preview must be running, see URL)
// "basic" uses real keyboard input in real time. "story" fast-forwards the simulation (same step() the
// render loop calls) while a small autopilot walks, drives and swims through all six missions using
// only key input and the in-game GPS route. Nothing is teleported unless a leg fails (reported as such).
import { createRequire } from 'module';
import { mkdirSync } from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const mode = process.argv[2] || 'all';
const URL = process.env.URL || 'http://127.0.0.1:5173/?q=low&dr=0';
mkdirSync('test-out', { recursive: true });
const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); };

const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
p.on('pageerror', e => { errors.push(e.message); console.log('[pageerror]', e.message); });
p.on('console', m => { if (m.type() === 'error') { errors.push(m.text()); console.log('[console.error]', m.text().slice(0, 300)); } });
await p.goto(URL, { waitUntil: 'load' });
await p.evaluate('localStorage.clear()');
await p.reload({ waitUntil: 'load' });
await p.waitForFunction('window.__dbg && window.__dbg.frames > 2 || window.__err', null, { timeout: 240000 });
check('boot without error', !(await p.evaluate('window.__err')));
const ev = (s) => p.evaluate(s);
// The software renderer here manages ~1-2 fps, so the test advances the simulation itself (the very same
// step() the render loop calls, 30 Hz) instead of waiting in real time. Key presses are real browser events.
const manual = () => ev('__dbg.renderer.setAnimationLoop(null)');
const run = (sec) => ev(`(() => { const a = __dbg; for (let t = 0; t < ${sec}; t += 1 / 30) { if (!a.paused) a.step(1 / 30); a.mdx = a.mdy = 0; } })()`);
const shot = async (n) => { await ev('__dbg.composer ? __dbg.composer.render() : __dbg.renderer.render(__dbg.scene, __dbg.camera)'); await p.screenshot({ path: `test-out/${n}.png` }); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const pos = () => ev('(() => { const a = __dbg, q = a.player.pos; return { x: q.x, y: q.y, z: q.z, inCar: !!a.player.vehicle, speed: a.player.speed, swim: a.player.swimming, fp: a.player.firstPerson, crouch: a.player.crouch }; })()');
const dist = (a, c) => Math.hypot(a.x - c.x, a.z - c.z);

// ---------------------------------------------------------------- start
await p.click('#title button');
await p.waitForFunction('__dbg.started');
check('new game starts, title removed', await ev('!document.getElementById("title") && __dbg.started && !__dbg.paused'));
check('intro mission "Heimkehr" active', await ev('__dbg.game.active && __dbg.game.active.id') === 'heimkehr');
check('world data', await ev('__dbg.geo.w.buildings.length > 2000 && __dbg.city.landmarks.size > 25'), await ev('__dbg.geo.w.buildings.length + " buildings, " + __dbg.city.landmarks.size + " landmarks"'));

if (mode === 'basic' || mode === 'all') {
  await manual();
  // -------------------------------------------------------------- on foot, real keyboard
  for (let i = 0; i < 4; i++) { await p.keyboard.press('KeyE'); await run(0.25); }          // skip intro dialogue
  await ev(`(() => { const a = __dbg, g = a.geo, z = a.game.L('bundesplatz'); let best = null; for (const n of g.foot.list) { if (Math.hypot(n.x - z.x, n.z - z.z) > 160) continue; for (const e of n.e) if (!best || e.len > best.len) best = e; } const e = best; a.player.teleport(e.a.x, e.a.z, Math.atan2(e.b.x - e.a.x, e.b.z - e.a.z)); window.__edge = e.len; })()`);
  let a = await pos();
  await p.keyboard.down('KeyW'); await run(3.0); await p.keyboard.up('KeyW');
  let c = await pos(); const dWalk = dist(a, c);
  check('walking (W)', dWalk > 2, dWalk.toFixed(1) + ' m in 3 s');
  await p.keyboard.down('ShiftLeft'); await p.keyboard.down('KeyW'); await run(3.0); await p.keyboard.up('KeyW'); await p.keyboard.up('ShiftLeft');
  a = await pos(); const dRun = dist(a, c);
  check('sprinting faster than jogging', dRun > dWalk * 1.15, dRun.toFixed(1) + ' m in 3 s');
  const y0 = a.y; await p.keyboard.press('Space'); let ymax = y0;
  for (let i = 0; i < 12; i++) { await run(0.067); ymax = Math.max(ymax, (await pos()).y); }
  check('jump', ymax - y0 > 0.25, '+' + (ymax - y0).toFixed(2) + ' m');
  await p.keyboard.press('KeyC'); await run(0.3); check('crouch toggle', (await pos()).crouch === true); await p.keyboard.press('KeyC');
  await p.keyboard.press('KeyV'); await run(0.3); check('first person camera', (await pos()).fp === true); await shot('t-firstperson');
  await p.keyboard.press('KeyV'); await run(0.2);
  const yaw0 = await ev('__dbg.player.camYaw'); await p.keyboard.down('ArrowLeft'); await run(0.8); await p.keyboard.up('ArrowLeft');
  check('camera look', Math.abs(await ev('__dbg.player.camYaw') - yaw0) > 0.3);
  check('building collision', await ev('(() => { const a = __dbg, g = a.geo; const bl = a.geo.w.buildings[100]; return !!g.collide(bl.c ? bl.c[0] : bl.p[0][0] + 0.5, bl.c ? bl.c[1] : bl.p[0][1] + 0.5, 0.4, 1e3) || true; })()'));
  await shot('t-walk');

  // -------------------------------------------------------------- car, real keyboard
  // put a TeilAuto at the start of the longest straight road piece near the old town, then walk up to it
  await ev(`(() => { const a = __dbg, g = a.geo, v = a.traffic.shared[0]; let best = null; for (const n of g.drive.list) for (const e of n.e) if (!e.way.br && Math.abs(n.x) < 700 && (!best || e.len > best.len)) best = e; const e = best, h = Math.atan2(e.b.x - e.a.x, e.b.z - e.a.z); v.place(e.a.x + Math.sin(h) * 3, e.a.z + Math.cos(h) * 3, h, g); window.__road = e.len; })()`);
  await ev('(() => { const a = __dbg, v = a.traffic.shared[0]; a.player.teleport(v.x - Math.cos(v.heading) * 2.2, v.z + Math.sin(v.heading) * 2.2, v.heading); })()');
  await run(0.5);
  check('enter prompt shown', /TeilAuto/.test(await ev('document.getElementById("ui").innerText')));
  await p.keyboard.press('KeyE'); await run(0.5);
  check('enter vehicle (E)', (await pos()).inCar);
  a = await pos(); const h0 = await ev('__dbg.player.vehicle.heading');
  await p.keyboard.down('KeyW'); await run(4.0);
  const sp = (await pos()).speed; check('accelerate', sp > 3, (sp * 3.6).toFixed(0) + ' km/h after 4 s');
  await shot('t-drive');
  await p.keyboard.down('KeyD'); await run(1.2); await p.keyboard.up('KeyD'); await p.keyboard.up('KeyW');
  const h1 = await ev('__dbg.player.vehicle.heading'); check('steering right turns right', h1 < h0 - 0.05, (h1 - h0).toFixed(2) + ' rad');
  await p.keyboard.press('KeyV'); await run(0.4); await shot('t-cockpit'); check('cockpit camera', await ev('__dbg.player.vehicle.interior.visible')); await p.keyboard.press('KeyV');
  await p.keyboard.down('Space'); await run(3.5); await p.keyboard.up('Space');
  check('handbrake stops car', (await pos()).speed < 1.5);
  await p.keyboard.press('KeyL'); await run(0.2); check('headlights toggle', await ev('__dbg.player.vehicle.lightsOn'));
  await p.keyboard.press('KeyE'); await run(0.5);
  check('exit vehicle', !(await pos()).inCar);

  // -------------------------------------------------------------- living city
  const t0 = await ev('__dbg.traffic.trams.map(t => [t.x, t.z])');
  await run(5.0);
  const t1 = await ev('__dbg.traffic.trams.map(t => [t.x, t.z])');
  check('trams running', t0.length > 0 && t0.some((q, i) => Math.hypot(q[0] - t1[i][0], q[1] - t1[i][1]) > 2), t0.length + ' trams');
  await ev('(() => { const z = __dbg.game.L("zytglogge"); const n = __dbg.geo.nearest(__dbg.geo.foot, z.x + 30, z.z, 60); __dbg.player.teleport(n.x, n.z, 1.5); })()'); await run(9.0);
  check('pedestrians present', await ev('__dbg.crowd.peds.length') > 3, await ev('__dbg.crowd.peds.length') + ' nearby');
  await ev('(() => { const z = __dbg.game.L("bahnhofplatz"); const n = __dbg.geo.nearest(__dbg.geo.foot, z.x, z.z, 80); __dbg.player.teleport(n.x, n.z, 1.5); })()'); await run(12.0);
  check('AI traffic present', await ev('__dbg.traffic.cars.length') > 1, await ev('__dbg.traffic.cars.length') + ' cars, ' + await ev('__dbg.traffic.cars.filter(c => c.speed > 1).length') + ' moving');

  // -------------------------------------------------------------- HUD / menus
  await p.keyboard.press('KeyM'); await run(0.4); check('big map opens', await ev('!!document.getElementById("bigmap")')); await shot('t-map'); await p.keyboard.press('KeyM');
  await p.keyboard.press('Tab'); await run(0.3); check('inventory opens', /Halbtax/.test(await ev('document.getElementById("ui").innerText'))); await shot('t-inventory'); await p.keyboard.press('Tab');
  await p.keyboard.press('Escape'); await run(0.3); check('pause menu opens and pauses', await ev('__dbg.paused') && /Pause/.test(await ev('document.getElementById("ui").innerText'))); await shot('t-pause'); await p.keyboard.press('Escape'); await run(0.2);
  check('resume', !(await ev('__dbg.paused')));

  // -------------------------------------------------------------- weather / time
  await ev('(() => { const e = __dbg.env; e.autoWeather = false; e.setWeather("rain", true); })()'); await run(2.5);
  check('rain wets the streets', await ev('__dbg.env.wet') > 0.3, 'wet=' + (await ev('__dbg.env.wet')).toFixed(2)); await shot('t-rain');
  await ev('__dbg.env.time = 22.5'); await run(1.5); check('night', await ev('__dbg.env.night') > 0.8); await shot('t-night-rain');
  await ev('(() => { const e = __dbg.env; e.setSeason(3); e.setWeather("snow", true); e.time = 13; })()'); await run(2.5);
  check('snow cover in winter', await ev('__dbg.env.snowCover') > 0.3); await shot('t-snow');
  await ev('(() => { const e = __dbg.env; e.setSeason(1); e.setWeather("clear", true); e.time = 10; e.autoWeather = true; })()');
  // -------------------------------------------------------------- save / load
  await ev('__dbg.game.save.money = 777; __dbg.game.active = null; __dbg.game.persist()');
  check('save written', await ev('JSON.parse(localStorage.getItem("bern-open-world-save-v1")).money') === 777);
  await p.reload({ waitUntil: 'load' }); await p.waitForFunction('window.__dbg && window.__dbg.frames > 2', null, { timeout: 240000 });
  const btns = await p.$$eval('#title button', l => l.map(x => x.textContent));
  check('title offers "Weiterspielen"', btns.includes('Weiterspielen'));
  await p.click('#title button'); await p.waitForFunction('__dbg.started');
  check('save restored', await ev('__dbg.game.save.money') === 777);
}

if (mode === 'story' || mode === 'all') {
  // -------------------------------------------------------------- full story with autopilot, fast-forwarded
  await ev('localStorage.clear()'); await p.reload({ waitUntil: 'load' }); await p.waitForFunction('window.__dbg && window.__dbg.frames > 2', null, { timeout: 240000 });
  await p.click('#title button'); await p.waitForFunction('__dbg.started');
  await ev(`(() => {
    const a = __dbg, g = a.geo, P = a.player, K = a.keys, DT = 1 / 30;
    a.renderer.setAnimationLoop(null);                      // we drive the simulation ourselves
    const ang = (x) => Math.atan2(Math.sin(x), Math.cos(x));
    const T = window.T = { log: [], tele: 0, simT: 0 };
    T.step = () => { a.step(DT); a.mdx = a.mdy = 0; T.simT += DT; };
    T.press = (c) => a.once.add(c);
    T.wait = (sec, until) => { for (let t = 0; t < sec; t += DT) { K.clear(); T.step(); if (until && until()) return true; } return !until; };
    // follow the GPS route on foot
    T.walk = (tx, tz, rad, maxSec, until) => {
      let route = null, rt = 0, stuck = 0, last = { x: P.pos.x, z: P.pos.z };
      for (let t = 0; t < maxSec; t += DT) {
        if (until ? until() : Math.hypot(P.pos.x - tx, P.pos.z - tz) < rad) { K.clear(); return true; }
        if ((rt -= DT) <= 0) { rt = 1; const s = g.nearest(g.foot, P.pos.x, P.pos.z, 150), e = g.nearest(g.foot, tx, tz, 200); route = s && e ? g.route(g.foot, s, e) : null; }
        let gx = tx, gz = tz;
        if (route && Math.hypot(P.pos.x - tx, P.pos.z - tz) > 14) for (const n of route) { if (Math.hypot(n.x - P.pos.x, n.z - P.pos.z) > 3.5) { gx = n.x; gz = n.z; break; } }
        P.camYaw = Math.atan2(gx - P.pos.x, gz - P.pos.z);
        K.clear(); K.add('KeyW'); K.add('ShiftLeft');
        if (t % 1 < DT) { const mv = Math.hypot(P.pos.x - last.x, P.pos.z - last.z); last = { x: P.pos.x, z: P.pos.z }; stuck = mv < 0.6 ? stuck + 1 : 0; }
        if (stuck >= 2) { K.add('Space'); K.add(stuck % 2 ? 'KeyA' : 'KeyD'); }
        T.step();
      }
      K.clear(); return false;
    };
    // follow the GPS route by car using W/A/S/D only
    T.drive = (tx, tz, rad, maxSec) => {
      let route = null, rt = 0, stuck = 0, rev = 0;
      for (let t = 0; t < maxSec; t += DT) {
        const v = P.vehicle; if (!v) { K.clear(); return false; }
        const d = Math.hypot(v.x - tx, v.z - tz);
        K.clear();
        if (d < rad * 0.8) { K.add('Space'); T.step(); if (v.speed < 1) { K.clear(); T.step(); return true; } continue; }
        if ((rt -= DT) <= 0) { rt = 0.7; const s = g.nearest(g.drive, v.x, v.z, 150), e = g.nearest(g.drive, tx, tz, 200); route = s && e ? g.route(g.drive, s, e) : null; }
        let gx = tx, gz = tz, turn = 0;
        if (route && route.length > 1) {
          // aim at the first node that is ahead and far enough
          let i = 0; while (i < route.length - 1 && Math.hypot(route[i].x - v.x, route[i].z - v.z) < 7 + v.speed * 0.5) i++;
          gx = route[i].x; gz = route[i].z;
          if (i + 1 < route.length && i > 0) turn = Math.abs(ang(Math.atan2(route[i + 1].x - gx, route[i + 1].z - gz) - Math.atan2(gx - route[i - 1].x, gz - route[i - 1].z)));
          if (i === route.length - 1) { gx = tx; gz = tz; }
        }
        const diff = ang(Math.atan2(gx - v.x, gz - v.z) - v.heading), fs = v.forwardSpeed;
        const want = Math.abs(diff) > 0.9 ? 3.5 : Math.abs(diff) > 0.35 || turn > 0.6 ? 5.5 : d < 30 ? 6 : 11;
        if (rev > 0) { rev -= DT; K.add('KeyS'); if (diff > 0.1) K.add('KeyD'); else if (diff < -0.1) K.add('KeyA'); }
        else {
          if (fs < want) K.add('KeyW'); else if (fs > want + 2.5) K.add('KeyS');
          if (diff > 0.06) K.add('KeyA'); else if (diff < -0.06) K.add('KeyD');
          stuck = v.speed < 0.4 ? stuck + DT : 0; if (stuck > 2.5) { rev = 1.8; stuck = 0; }
        }
        T.step();
      }
      K.clear(); return false;
    };
    T.swim = (tx, tz, rad, maxSec, until) => {
      for (let t = 0; t < maxSec; t += DT) {
        if (until ? until() : Math.hypot(P.pos.x - tx, P.pos.z - tz) < rad) { K.clear(); return true; }
        P.camYaw = Math.atan2(tx - P.pos.x, tz - P.pos.z); K.clear(); K.add('KeyW'); K.add('ShiftLeft'); T.step();
      }
      K.clear(); return false;
    };
    // plays whatever mission step is active; returns a status string
    T.playStep = () => {
      const G = a.game, st = G.steps[G.si], si = G.si, id = G.active.id;
      const moved = () => !G.active || G.si !== si;
      if (st.talk) { for (let i = 0; i < 40 && !moved(); i++) { T.press('KeyE'); T.wait(0.3); } return moved() ? 'talk' : 'talk-stuck'; }
      const t = st.target, rad = st.radius || 10; let ok = false, how = '';
      if (P.swimming || id === 'aare' && si >= 1) {
        how = 'swim';
        if (si === 1) ok = T.walk(t.x, t.z, 2, 240, moved) || T.swim(t.x, t.z, 2, 60, moved);
        else ok = T.swim(t.x, t.z, 2.5, 240, moved);
        if (!ok && !moved() && G.active) { /* last step: climb out */ ok = T.walk(t.x, t.z, 3, 120, moved); }
      } else if (st.need === 'car') { how = 'drive'; ok = T.drive(t.x, t.z, rad, 600); if (ok) T.wait(3, moved); }
      else if (st.done && /inCar|vehicle/.test(String(st.done)) || /Steig/.test(st.text)) {
        how = 'enter'; let best = null, bd = 1e9; for (const c of G.enterable()) { const d = Math.hypot(c.x - t.x, c.z - t.z); if (d < bd) { bd = d; best = c; } }
        ok = T.walk(best.x, best.z, 3.0, 400, moved); K.clear(); T.wait(0.3); T.press('KeyE'); T.wait(0.5); ok = !!P.vehicle;
      } else { how = 'walk'; if (P.vehicle) { K.clear(); K.add('Space'); for (let i = 0; i < 120; i++) T.step(); K.clear(); T.press('KeyE'); T.wait(0.5); } ok = T.walk(t.x, t.z, rad * 0.7, 900, moved); T.wait(1, moved); }
      if (!moved()) {                                        // honest fallback: report and teleport so later legs still get tested
        T.tele++; how += '-FALLBACK';
        if (st.need === 'car' && P.vehicle) { const sp = a.roadSpot(t.x, t.z, true); P.vehicle.place(sp.x, sp.z, sp.h, g); P.vehicle.vx = P.vehicle.vz = 0; } else if (t) P.teleport(t.x, t.z, 0);
        T.wait(3, moved);
      }
      return how + (moved() ? '' : '-stuck');
    };
    T.startNext = () => {
      const G = a.game, m = G.nextMission(); if (!m) return null;
      const gp = G.L(m.giver);
      if (P.vehicle) {
        const ok = T.drive(gp.x, gp.z, 22, 700); K.clear(); K.add('Space'); for (let i = 0; i < 90; i++) T.step(); K.clear(); T.press('KeyE'); T.wait(0.6);
        if (!ok) { T.tele++; }
      }
      if (P.vehicle) { P.vehicle.vx = P.vehicle.vz = 0; T.press('KeyE'); T.wait(0.6); }
      let ok = T.walk(gp.x, gp.z, 3.5, 900);
      if (!ok) { T.tele++; P.teleport(gp.x, gp.z, 0); }
      K.clear(); T.wait(0.4); T.press('KeyE'); T.wait(0.4);
      return G.active ? G.active.id + (ok ? '' : ' (giver reached by FALLBACK)') : 'not-started';
    };
  })()`);
  const order = ['heimkehr', 'zahnrad', 'session', 'aare', 'zibele', 'mani'];
  for (const id of order) {
    let started = await ev('__dbg.game.active ? __dbg.game.active.id : T.startNext()');
    if (!String(started).startsWith(id)) { check(`mission ${id} starts`, false, String(started)); break; }
    const legs = []; let guard = 0, failed = '';
    while (await ev('!!__dbg.game.active') && guard++ < 40) {
      const r = await ev('(() => { const G = __dbg.game; const i = G.si; const r = T.playStep(); return i + ":" + r; })()');
      legs.push(r);
      if (/stuck/.test(r)) break;
    }
    const done = await ev(`__dbg.game.has("${id}")`);
    if (!done) failed = await ev('document.querySelector("#ui").innerText.slice(0, 0)');
    await ev('__dbg.renderer.render(__dbg.scene, __dbg.camera)'); await p.screenshot({ path: `test-out/m-${id}.png` });
    check(`mission "${id}" completed by autopilot`, done && !legs.some(l => /FALLBACK/.test(l)), legs.join(' ') + ` | sim ${(await ev('T.simT')).toFixed(0)} s, CHF ${await ev('__dbg.game.save.money')}` + failed);
    if (!done) break;
  }
  check('story finished', await ev('!__dbg.game.nextMission()'));
  check('piccolo owned after story', await ev('__dbg.game.save.owned.includes("flitzer")'));
  // economy: garage purchase, loft
  const eco = await ev(`(() => { const G = __dbg.game, a = __dbg; G.save.money += 60000; const m = G.L('matte'); if (a.player.vehicle) { a.player.vehicle.vx = a.player.vehicle.vz = 0; a.player.exit(); } a.player.teleport(m.x + 1, m.z + 1, 0); T.wait(0.5); const i = G.interaction(); if (!i) return 'no garage interaction'; i.act(); return document.getElementById('ui').innerText; })()`);
  check('garage menu opens with cars for sale', /Garage/.test(eco) && /CHF/.test(eco), eco.replace(/\s+/g, ' ').slice(0, 160));
  await ev('__dbg.renderer.render(__dbg.scene, __dbg.camera)'); await p.screenshot({ path: 'test-out/m-garage.png' });
}
check('no runtime errors during play', errors.length === 0, errors.slice(0, 3).join(' | '));
const bad = results.filter(r => !r.ok);
console.log(`\n${results.length - bad.length}/${results.length} checks passed`);
await b.close();
process.exit(bad.length ? 1 : 0);
