// Cross sections of a car with open driver door: node tools/shot.mjs --url '?sandbox&manual' --evalfile tools/gameplay/measure.js
const THREE = await import('/node_modules/.vite/deps/three.js').catch(() => import('three'));
const VM = await import('/src/vehicle/index.ts'); const V = new VM.VehicleSystem(); await V.init(ctx); ctx.systems.set('vehicles', V);
const out = {}; const R = new (THREE.Raycaster)(); 
for (const k of ['kombi']) {
  const v = await V.spawn(k, 0, 0, 0, 0); v.door('DOOR_FL', 1); v.object.updateMatrixWorld(true); const o = { };
  const P = new THREE.Vector3(), D = new THREE.Vector3(); const m = []; v.node('BODY').traverse((q) => { if (q.isMesh) m.push(q); });
  const cast = (x, y, z, dx, dy, dz, far = 3) => { R.set(P.set(x, y, z), D.set(dx, dy, dz)); R.far = far; const h = R.intersectObjects(m, false).find((q) => q.object.visible !== false); return h ? +h.distance.toFixed(3) : null; };
  // from inside opening (x=.72): free height at z, downwards sill and upwards roof
  o.sill = {}; for (const z of [-.3, -.1, .1, .3, .5, .6, .7]) o.sill[z] = { down72: (() => { const d = cast(.74, .8, z, 0, -1, 0); return d === null ? null : +(0.8 - d).toFixed(3); })(), up72: (() => { const d = cast(.66, .8, z, 0, 1, 0); return d === null ? null : +(.8 + d).toFixed(3); })(), floor37: (() => { const d = cast(.37, .62, z, 0, -1, 0); return d === null ? null : +(0.62 - d).toFixed(3); })(), floor55: (() => { const d = cast(.55, .62, z, 0, -1, 0); return d === null ? null : +(0.62 - d).toFixed(3); })(), roof45: (() => { const d = cast(.45, 1.0, z, 0, 1, 0); return d === null ? null : +(1 + d).toFixed(3); })() };
  o.front = {}; for (const y of [.4, .5, .6, .7, .8, .9, 1.0, 1.1, 1.2, 1.3]) o.front[y] = { z66: +( -.1 + (cast(.66, y, -.1, 0, 0, 1) ?? 9)).toFixed(3), z74: +( -.1 + (cast(.76, y, -.1, 0, 0, 1) ?? 9)).toFixed(3), back66: +(.1 - (cast(.66, y, .1, 0, 0, -1) ?? 9)).toFixed(3), z25: +(.1 + (cast(.25, y, .1, 0, 0, 1) ?? 9)).toFixed(3) };
  out[k] = o; }
return out;
