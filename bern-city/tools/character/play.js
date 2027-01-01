// Player check in the running engine: node tools/shot.mjs --url '?sandbox&manual' --evalfile tools/character/play.js
const sb = ctx.systems.get('sandbox'); sb.figure.removeFromParent(); ctx.physics.world.removeRigidBody(sb.body); ctx.systems.delete('sandbox');
const M = await import('/src/character/index.ts'); for (const s of M.createSystems()) { await s.init(ctx); ctx.systems.set(s.id, s); }
const p = ctx.systems.get('player'); p.teleport(new p.rig.object.position.constructor(0, 0.02, 9), Math.PI); ctx.systems.get('camera').snap?.();
const out = [], pos = () => p.rig.object.position, log = (n) => out.push(`${n}: ${pos().toArray().map((v) => v.toFixed(2)).join(' ')}`);
g.step(0.5, false); log('start'); let mx = 0, last = pos().clone();
const go = (T, move, hold = []) => { ctx.input.inject({ move, hold }); let m = 0, dy = 0; for (let i = 0; i < T * 60; i++) { g.step(1 / 60, false); const q = pos(); m = Math.max(m, Math.hypot(q.x - last.x, q.z - last.z) * 60); dy = Math.max(dy, Math.abs(q.y - last.y)); last.copy(q); } return `max ${m.toFixed(2)} m/s, groesster Hoehenschritt ${(dy * 100).toFixed(1)} cm`; };
out.push('gehen ' + go(3, { x: 0, y: 1 })); log('nach 3 s'); out.push('rennen ' + go(3, { x: 0, y: 1 }, ['sprint'])); log('nach 3 s'); ctx.input.inject({ release: ['sprint'] });
out.push('quer ' + go(4, { x: 1, y: 0 })); log('nach 4 s'); ctx.input.inject({ press: ['jump'] }); out.push('sprung ' + go(1.2, { x: 0, y: 0 })); log('nach Sprung');
ctx.input.inject({ move: { x: 0, y: 1 } }); g.step(1.3, false); g.render(4); return out.join('\n');
