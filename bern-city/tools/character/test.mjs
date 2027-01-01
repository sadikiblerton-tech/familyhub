// Automatic motion test: node tools/character/test.mjs [glb]. Runs the real runtime (src/character/rig.ts) in Node on synthetic ground and measures bones, not intentions.
import { build } from 'esbuild';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), TMP = ROOT + '/test-out/character'; fs.mkdirSync(TMP, { recursive: true });
await build({ stdin: { contents: `export * as THREE from 'three'; export { CharacterRig } from './src/character/rig.ts'; export { AnimSet } from './src/character/anims.ts';`, resolveDir: ROOT, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: TMP + '/rig.mjs', logLevel: 'error' });
const { THREE, CharacterRig, AnimSet } = await import(TMP + '/rig.mjs?' + Date.now()); const V = THREE.Vector3, DEG = 180 / Math.PI;
const bin = fs.readFileSync(ROOT + '/public/models/character/anims.bin'), meta = JSON.parse(fs.readFileSync(ROOT + '/public/models/character/anims.json')), anims = () => new AnimSet(meta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length));

function skeleton(file) {
  const b = fs.readFileSync(file), n = b.readUInt32LE(12), g = JSON.parse(b.subarray(20, 20 + n)), J = new Set(g.skins[0].joints), nodes = g.nodes.map((d, i) => { const o = J.has(i) ? new THREE.Bone() : new THREE.Object3D(); o.name = d.name ?? ''; if (d.translation) o.position.fromArray(d.translation); if (d.rotation) o.quaternion.fromArray(d.rotation); if (d.scale) o.scale.fromArray(d.scale); return o; });
  g.nodes.forEach((d, i) => d.children?.forEach((c) => nodes[i].add(nodes[c]))); const r = new THREE.Group(); for (const i of g.scenes[0].nodes) r.add(nodes[i]); return r;
}
const UP = new V(0, 1, 0), flat = (y) => ({ y, normal: UP, surface: 'asphalt' });
const GROUND = {
  flat: () => flat(0), slope: (x, z) => { const a = 0.10; return { y: z * a, normal: new V(0, 1, -a).normalize(), surface: 'asphalt' }; },
  stairsUp: (x, z) => flat(z < 2 ? 0 : Math.min(12, Math.floor((z - 2) / 0.29) + 1) * 0.17), stairsDown: (x, z) => flat(z < 2 ? 0 : -Math.min(12, Math.floor((z - 2) / 0.29) + 1) * 0.17), curb: (x, z) => flat(z > 3 && z < 7 ? 0.12 : 0),
};
function setup(ground, file) { const obj = skeleton(file), g = GROUND[ground]; return new CharacterRig(obj, anims(), { physics: { groundAt: (x, z) => g(x, z) }, seed: 5 }); }

/** Drives a rig through script(t) -> {v:[x,z], h, grounded?, y?} and returns measurements from the bone matrices. */
function run(rig, ground, T, script, ev = () => {}) {
  const o = rig.object, g = GROUND[ground], dt = 1 / 60, p = new V(0, g(0, 0).y, 0), m = { slides: [], pen: 0, penAt: '', kneeMin: 180, kneeBack: 180, rot: 0, rotAt: '', pos: 0, posAt: '', acc: 0, steps: 0, curve: [], dropMax: 0 };
  const B = (n) => rig.bone(n), rest = {}; for (const s of 'lr') { rig.object.updateMatrixWorld(true); const f = B(`foot_${s}`).getWorldPosition(new V()).sub(o.position); rest[s] = f.y; } const ankle = meta.rest.ankle * rig.object.getObjectByName('pelvis').position.y / meta.rest.pelvis[1] || rest.l; const ballZ = B('ball_l').position.z;
  rig.onStep = () => m.steps++; const plant = { l: null, r: null }; let prevQ = null, prevP = null, y = p.y; const names = meta.bones.filter((n) => !/^(root|eye)/.test(n)), q = new THREE.Quaternion(), a = new V(), b = new V(), c = new V();
  for (let i = 0; i < T * 60; i++) {
    const t = i * dt, s = script(t); ev(t, rig); p.x += s.v[0] * dt; p.z += s.v[1] * dt; const gy = g(p.x, p.z).y; y = s.y ?? (y + (gy - y) * (1 - Math.exp(-dt / 0.085))); o.position.set(p.x, y, p.z);
    rig.locomotion({ velocity: a.set(s.v[0], s.vy ?? 0, s.v[1]), heading: s.h ?? 0, grounded: s.grounded ?? true, crouch: 0, slope: s.slope ?? 0 }, dt); rig.update(dt); o.updateMatrixWorld(true); const warm = t > (s.warm ?? 0.5);
    for (const sd of 'lr') {
      const f = B(`foot_${sd}`), fb = B(`ball_${sd}`), heel = f.localToWorld(new V(0, -rest[sd], meta.rest.heel)), ball = fb.localToWorld(new V(0, -rest[sd] - fb.position.y, 0)), toe = fb.localToWorld(new V(0, -rest[sd] - fb.position.y, 0.075));
      if (warm && s.feet !== false) for (const [n, pt] of [['heel', heel], ['ball', ball], ['toe', toe]]) { const d = g(pt.x, pt.z).y - pt.y; if (d > m.pen && !(ground.startsWith('stairs') && d > 0.10)) { m.pen = d; m.penAt = `${n}_${sd} t=${t.toFixed(2)}`; } }
      // a point counts as planted while it stays within 6 mm of the ground and the rig reports contact
      const on = rig.feet[sd].contact && s.feet !== false, P = plant[sd] ??= { heel: null, ball: null }; for (const [n, pt] of [['heel', heel], ['ball', ball]]) { if (on && Math.abs(pt.y - g(pt.x, pt.z).y) < 0.006) { const k = P[n] ??= { p: pt.clone(), d: 0 }; k.d = Math.max(k.d, Math.hypot(pt.x - k.p.x, pt.z - k.p.z)); } else if (P[n]) { if (warm) m.slides.push(P[n].d); P[n] = null; } }
      B(`thigh_${sd}`).getWorldPosition(a); B(`calf_${sd}`).getWorldPosition(b); f.getWorldPosition(c); const u = b.clone().sub(a), w = c.clone().sub(b), ang = u.angleTo(w) * DEG, hinge = new V(1, 0, 0).applyQuaternion(B(`calf_${sd}`).getWorldQuaternion(q)), sign = Math.sign(u.clone().cross(w).dot(hinge)) || 1; if (warm) { m.kneeMin = Math.min(m.kneeMin, ang); m.kneeBack = Math.min(m.kneeBack, ang * sign); } if (sd === 'l') m.curve.push(ang);
    }
    const Q = names.map((n) => B(n).getWorldQuaternion(new THREE.Quaternion())), Pn = ['pelvis', 'head', 'hand_l', 'hand_r', 'foot_l', 'foot_r'].map((n) => B(n).getWorldPosition(new V()).sub(p)); if (prevQ && t > 0.05) { Q.forEach((e, k) => { const d = e.angleTo(prevQ[k]) * DEG; if (d > m.rot) { m.rot = d; m.rotAt = `${names[k]} t=${t.toFixed(2)}`; } }); Pn.forEach((e, k) => { const d = e.distanceTo(prevP[k]); if (d > m.pos) { m.pos = d; m.posAt = `${['pelvis', 'head', 'hand_l', 'hand_r', 'foot_l', 'foot_r'][k]} t=${t.toFixed(2)}`; } }); } prevQ = Q; prevP = Pn;
  }
  const S = m.slides; m.mean = S.reduce((x, y2) => x + y2, 0) / (S.length || 1); m.max = Math.max(0, ...S); return m;
}
const file = process.argv[2] ?? [ROOT + '/test-out/character/raw/player.glb'].find((f) => fs.existsSync(f)); let fails = 0; const cm = (x) => (x * 100).toFixed(2).padStart(6); const rows = [];
function check(name, m, lim = {}) { const L = { mean: 0.015, max: 0.04, pen: 0.02, knee: 0, rot: 30, pos: 0.16, ...lim }, bad = []; if (m.mean > L.mean) bad.push('slide mean'); if (m.max > L.max) bad.push('slide max'); if (m.pen > L.pen) bad.push('penetration'); if (m.kneeBack < L.knee) bad.push('knee'); if (m.rot > L.rot) bad.push('rotation jump'); if (m.pos > L.pos) bad.push('position jump'); fails += bad.length; const r = `${bad.length ? 'FAIL' : 'ok  '} ${name.padEnd(28)} slide mean ${cm(m.mean)} max ${cm(m.max)} cm | below ground ${cm(m.pen)} cm ${m.pen > L.pen ? '(' + m.penAt + ')' : ''} | knee min ${m.kneeBack.toFixed(1).padStart(5)} deg | per frame ${m.rot.toFixed(1).padStart(5)} deg (${m.rotAt}) ${cm(m.pos)} cm (${m.posAt}) | steps ${m.steps}${bad.length ? '  <- ' + bad.join(', ') : ''}`; rows.push(r); console.log(r); }
const go = (v) => (t) => ({ v: [0, v * Math.min(1, t / 0.4)], warm: 2 });
for (const v of [0.5, 0.9, 1.2, 1.45, 1.8, 2.1]) check(`walk ${v} m/s`, run(setup('flat', file), 'flat', 8, go(v)));
for (const v of [2.6, 3.4, 4.6, 6.2]) check(`run ${v} m/s`, run(setup('flat', file), 'flat', 7, (t) => ({ v: [0, v * Math.min(1, t / 1)], warm: 2.5 })), { pos: 0.24, rot: 30 });
check('backwards 1.0', run(setup('flat', file), 'flat', 6, (t) => ({ v: [0, -1 * Math.min(1, t / 0.4)], warm: 1.5 })));
check('strafe left 1.0', run(setup('flat', file), 'flat', 6, (t) => ({ v: [Math.min(1, t / 0.4), 0], warm: 1.5 })));
check('strafe right 1.0', run(setup('flat', file), 'flat', 6, (t) => ({ v: [-Math.min(1, t / 0.4), 0], warm: 1.5 })));
check('slope up 10 %', run(setup('slope', file), 'slope', 7, go(1.4))); check('kerb 12 cm up and down', run(setup('curb', file), 'curb', 7, go(1.4)), { pen: 0.035 });
check('stairs up 17/29', run(setup('stairsUp', file), 'stairsUp', 7, (t) => ({ v: [0, 0.95 * Math.min(1, t / 0.4)], slope: t > 1.9 && t < 5.9 ? 0.58 : 0, warm: 1 })), { pen: 0.05 });
check('stairs down 17/29', run(setup('stairsDown', file), 'stairsDown', 7, (t) => ({ v: [0, 0.95 * Math.min(1, t / 0.4)], slope: t > 1.9 && t < 5.9 ? -0.58 : 0, warm: 1 })), { pen: 0.05 });
{ let h = 0; check('circle r=4 m, 1.45 m/s', run(setup('flat', file), 'flat', 9, (t) => { h += 1.45 / 4 / 60; return { v: [Math.sin(h) * 1.45, Math.cos(h) * 1.45], h, warm: 1.5 }; })); }
{ const pr = (t) => { const c = t % 3; return c < 1.6 ? Math.min(1.5, c * 3.6) : Math.max(0, 1.5 - (c - 1.6) * 4.4); }; check('start / stop repeated', run(setup('flat', file), 'flat', 12, (t) => ({ v: [0, pr(t)], warm: 0.1 }))); }
{ const s = (t) => t < 2 ? 1.4 : t < 4 ? 4.6 : t < 6 ? 1.4 : t < 7.5 ? 6 : 0; let v = 0; check('walk - run - walk - sprint - 0', run(setup('flat', file), 'flat', 10, (t) => { v += Math.max(-6.5 / 60, Math.min(5.2 / 60, s(t) - v)); return { v: [0, v], warm: 0.3 }; }), { pos: 0.24, rot: 30 }); }
for (const [n, a] of [['45', Math.PI / 4], ['90', Math.PI / 2], ['180', Math.PI]]) { let h = 0; check(`turn in place ${n}`, run(setup('flat', file), 'flat', 3, (t) => { if (t > 0.4) h += Math.max(-5.2 / 60, Math.min(5.2 / 60, (a - h) * 0.11)); return { v: [0, 0], h, warm: 0.1 }; }), { mean: 0.015 }); }
{ let t0 = -1; check('jump 42 cm', run(setup('flat', file), 'flat', 2.5, (t) => { const a = t - 0.5, y = a > 0 && a < 0.586 ? 2.875 * a - 4.905 * a * a : 0; void t0; return { v: [0, 1.2], y, vy: y > 0 ? 2.875 - 9.81 * a : 0, grounded: !(y > 0), feet: a < -0.01 || a > 0.75, warm: 0.3 }; }), { pos: 0.2 }); }
// every clip once, faded in and out of idle
{ let worst = null; for (const n of Object.keys(meta.clips).filter((k) => !meta.clips[k].gait)) { const d = meta.clips[n].dur, rig = setup('flat', file); let on = 0; const m = run(rig, 'flat', d + 1.6, () => ({ v: [0, 0], feet: false, warm: 0 }), (t, r) => { if (!on && t > 0.3) { on = 1; void r.play(n); } if (on === 1 && t > 0.3 + d + 0.2) { on = 2; r.stop(); } }); const big = /lie|get_up|sit|stand|pickup|drive|air|jump/.test(n); if (!worst || m.rot > worst.m.rot) worst = { n, m }; if (m.rot > (big ? 32 : 24) || m.pos > (big ? 0.2 : 0.13) || m.kneeBack < 0) { fails++; console.log(`FAIL clip ${n}: ${m.rot.toFixed(1)} deg at ${m.rotAt}, ${cm(m.pos)} cm at ${m.posAt}, knee ${m.kneeBack.toFixed(1)}`); } } console.log(`clips: ${Object.keys(meta.clips).length - Object.values(meta.clips).filter((c) => c.gait).length} played, largest per frame ${worst.m.rot.toFixed(1)} deg (${worst.n}, ${worst.m.rotAt})`); }
{ const rig = setup('flat', file); const t0 = performance.now(); const N = 3000; for (let i = 0; i < N; i++) { rig.object.position.z += 1.4 / 60; rig.locomotion({ velocity: new V(0, 0, 1.4), heading: 0, grounded: true, crouch: 0 }, 1 / 60); rig.update(1 / 60); } const a = (performance.now() - t0) / N; rig.cheap = true; const t1 = performance.now(); for (let i = 0; i < N; i++) { rig.object.position.z += 1.4 / 60; rig.locomotion({ velocity: new V(0, 0, 1.4), heading: 0, grounded: true, crouch: 0 }, 1 / 60); rig.update(1 / 60); } console.log(`cost per update: full ${(a * 1000).toFixed(0)} us, cheap ${((performance.now() - t1) / N * 1000).toFixed(0)} us (Node, shared CPU, without physics queries)`); }
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exitCode = fails ? 1 : 0;
