// Test stage for the vehicle interaction in the engine's sandbox: import('/tools/gameplay/stage.js').then(s => s.init(g))
import * as THREE from 'three';
import { VehicleSystem } from '/src/vehicle/index.ts'; import { createSystems } from '/src/character/index.ts'; import { CarEntry } from '/src/gameplay/entry.ts';
export let ctx, game, g, V, P, E, car;
export async function init(api, kind = 'kombi', o = {}) {
  g = api; ctx = g.ctx; game = g.game; const sb = ctx.systems.get('sandbox'); sb.figure.removeFromParent(); ctx.physics.world.removeRigidBody(sb.body); ctx.systems.delete('sandbox'); const cam = ctx.systems.get('camera'); ctx.systems.delete('camera');
  V = new VehicleSystem(); await V.init(ctx); ctx.systems.set('vehicles', V); for (const s of createSystems()) { await s.init(ctx); ctx.systems.set(s.id, s); } P = ctx.systems.get('player'); E = new CarEntry(ctx, P, V); ctx.systems.set('entry', { id: 'entry', update: () => E.after() }); ctx.systems.set('camera', cam);
  const q = o.quat; car = await V.spawn(kind, o.x ?? 0, (o.y ?? 0) + .05, o.z ?? 0, o.h ?? 0, { player: true }); car.setLocked(true); void q; P.teleport(new THREE.Vector3(o.px ?? 3.2, (o.y ?? 0) + .15, o.pz ?? -3), Math.PI); cam.snap?.(); g.step(1.2, false); return { V, P, E, car };
}
/** View in the frame of the car. */
export function view(p, l, fov = 38) { const f = (a) => new THREE.Vector3(...a).applyQuaternion(car.object.quaternion).add(car.object.position); game.camera.shot({ pos: f(p), look: f(l), fov, blend: 0, drift: 0 }); game.camera.update(1 / 60); ctx.ui.hideHud?.(true); }
let sheetC, cols = 4, n = 0, cw = 0, ch = 0;
export function sheet(c, rows) { const s = game.pipeline.renderer?.domElement ?? document.querySelector('canvas'); cols = c; cw = Math.floor(innerWidth / c); ch = Math.floor(innerHeight / rows); sheetC = document.createElement('canvas'); sheetC.width = innerWidth; sheetC.height = innerHeight; sheetC.style.cssText = 'position:fixed;inset:0;z-index:99999;width:100%;height:100%'; n = 0; void s; }
export function snap(label) { const s = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0]; g.render(1); const x = sheetC.getContext('2d'), a = cw / ch, sw = Math.min(s.width, s.height * a), sh = sw / a; x.drawImage(s, (s.width - sw) / 2, (s.height - sh) / 2, sw, sh, (n % cols) * cw, Math.floor(n / cols) * ch, cw - 2, ch - 2); x.fillStyle = '#fff'; x.font = '15px sans-serif'; x.shadowColor = '#000'; x.shadowBlur = 4; x.fillText(label, (n % cols) * cw + 8, Math.floor(n / cols) * ch + 20); n++; }
export const show = () => document.body.append(sheetC);
/** Steps until `f()` is true; returns false after T seconds. */
export const until = (f, T = 30) => { for (let i = 0; i < T * 60; i++) { if (f()) return true; g.step(1 / 60, false); } return f(); };
export const tick = () => new Promise((r) => setTimeout(r, 0));
