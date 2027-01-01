// Browser helper for look checks in the engine's test scene: import('/tools/character/stage.js').then(s => s.init(game))
import * as THREE from 'three';
import { CharacterLibrary } from '/src/character/library.ts'; import { setLod } from '/src/character/library.ts';
export let lib, ctx, game;
export async function init(g) { game = g; ctx = g.ctx; ctx.systems.get('sandbox')?.figure?.removeFromParent(); lib = new CharacterLibrary(ctx); await lib.init(); return lib.people.map((p) => p.id); }
export const Z = new THREE.Vector3();
/** People are placed on the street of the sandbox (y = 0 at x in -3.3..3.3). */
export async function put(id, x, z, h, o = {}) { const r = await lib.create(id, { physics: ctx.physics, seed: o.seed ?? 3, ...o }); ctx.scene.add(r.object); r.object.position.set(x, ctx.physics.groundAt(x, z, 3)?.y ?? 0, z); r.locomotion({ velocity: Z, heading: h, grounded: true, crouch: 0 }, 1 / 60); r.resetFeet(); for (let i = 0; i < 40; i++) r.update(1 / 60); return r; }
/** Walks a figure for T seconds so that it ends at its place. */
export function walk(r, v, T, h = 0) { const o = r.object.position, e = o.clone(); o.x -= Math.sin(h) * v * T; o.z -= Math.cos(h) * v * T; const vel = new THREE.Vector3(Math.sin(h) * v, 0, Math.cos(h) * v); r.locomotion({ velocity: vel, heading: h, grounded: true, crouch: 0 }, 1 / 60); r.resetFeet(); const n = Math.round(T * 60); for (let i = 0; i < n; i++) { o.x += vel.x / 60; o.z += vel.z / 60; r.locomotion({ velocity: vel, heading: h, grounded: true, crouch: 0 }, 1 / 60); r.update(1 / 60); } return e.distanceTo(o); }
export function stand(r, T) { for (let i = 0; i < T * 60; i++) { r.locomotion({ velocity: Z, heading: r.object.rotation.y, grounded: true, crouch: 0 }, 1 / 60); r.update(1 / 60); } }
export function act(r, name, t, o) { void r.play(name, { fade: 0.05, ...o }); stand(r, t); }
export function cam(x, y, z, tx, ty, tz, fov = 40) { const p = new THREE.Vector3(x, y, z), l = new THREE.Vector3(tx, ty, tz); game.camera.shot({ pos: p, look: l, fov, blend: 0, drift: 0 }); game.camera.update(1 / 60); ctx.ui.hideHud?.(true); }
export function prop(w, h, d, x, y, z, color = 0x8a8f94) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.8 })); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; ctx.scene.add(m); return m; }
export function clear() { for (const o of [...ctx.scene.children]) if (o.getObjectByName?.('pelvis')) ctx.scene.remove(o); }
export { THREE, setLod };
