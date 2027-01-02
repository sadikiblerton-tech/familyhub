// Contact errors for several cars and situations. window.SHEET = {kinds:[], wall:'l'|'r'}
const S = await import('/tools/gameplay/stage.js'); const o = window.SHEET ?? {}; const THREE = await import('/node_modules/.vite/deps/three.js'); const out = [];
const { E, P, V } = await S.init(g, 'kombi');
const inv = () => { P.rig.object.updateMatrixWorld(true); return ['l', 'r'].map((s) => P.rig.object.worldToLocal(P.rig.solePoint(s)).toArray().map((v) => v.toFixed(3)).join(',')); }; out.push('idle soles ' + inv().join(' | '));
V.remove(S.car);
for (const k of o.kinds ?? ['kombi', 'hatch', 'sedan', 'suv', 'van']) {
  const car = await V.spawn(k, 0, .05, 0, 0, { player: true }); car.setLocked(true); let w; if (o.wall) { const sx = o.wall === 'l' ? 1 : -1; w = ctx.physics.world.createCollider(ctx.physics.R.ColliderDesc.cuboid(.1, 1.5, 4).setTranslation(sx * (car.spec.width / 2 + .45), 1.5, 0).setCollisionGroups(0x0001ffff)); } P.teleport(new THREE.Vector3(o.wall === 'l' ? -2.5 : 3, .15, -3.4), Math.PI); g.step(1.2, false); let msg; void E.enter(car).then((m) => { msg = m; });
  const st = {}; let last = null, jump = 0, seat = 0, foot = 0, fa = '', i = 0, tEnter = 0, phase = 0, head = 9, footJump = 0, lf = null;
  for (i = 0; i < 45 * 60; i++) { g.step(1 / 60, false); await S.tick(); if (msg) break; if (E.state === 'enter' && !tEnter) tEnter = i; const p = E.probe;
    if (p && E.state !== 'approach') { for (const s of ['l', 'r']) { const h = p.hand[s]; if (h) { const n = (phase ? 'X' : 'E') + s + h.anchor; st[n] = Math.max(st[n] ?? 0, +(h.err * 100).toFixed(1)); } if (p.foot[s] * 100 > foot && E.state !== 'exit') { foot = p.foot[s] * 100; fa = E.state + s + p.t.toFixed(2); } } }
    const q = P.rig.joint('pelvis'), f = ['l', 'r'].map((s) => P.rig.solePoint(s)); if (last && E.state !== 'foot' && E.state !== 'approach') { jump = Math.max(jump, q.distanceTo(last) * 100); } last = q; lf = f;
    if (E.state === 'drive') { seat = Math.max(seat, p ? p.seat * 100 : 0); if (!phase) { phase = i; } if (i - phase === 60) { const m = E.exit(); if (m) { out.push(k + ' exit: ' + m); break; } } } if (phase && E.state === 'foot') break; }
  out.push(`${k}: msg ${msg} in ${((phase - tEnter) / 60).toFixed(1)}s jump ${jump.toFixed(1)} seat ${seat.toFixed(1)} foot ${foot.toFixed(1)} ${fa} end ${E.state} ${JSON.stringify(st).replace(/"/g, '')}`); if (E.state !== 'foot') { out.push('abbruch'); break; } const e0 = inv(); g.step(1, false); out.push('soles ' + e0.join(' | ') + ' -> ' + inv().join(' | ')); V.remove(car); if (w) ctx.physics.world.removeCollider(w, true);
}
return out;
