// Seated people for cars, bus and tram: a posed person is baked once into a plain mesh, so that a driver costs one or two draw calls and no animation.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Slices } from '../core/perf';
import type { GameContext, ISystem } from '../core/types';

interface RigLike { object: THREE.Object3D; play(n: string, o?: object): Promise<void>; update(dt: number): void; locomotion(p: object, dt: number): void; footIk(on: boolean): void; bone(n: string): THREE.Bone; dispose(): void }
export interface CharactersLike extends ISystem { lib: { people: { id: string; sex: 'm' | 'f'; age: number; height: number }[]; create(id: string, o?: object): Promise<RigLike> } }
/** Geometry groups and materials with the pelvis at the origin, facing +Z. */
export interface Seated { geo: THREE.BufferGeometry; mats: THREE.Material[]; /** Name of the mesh behind every group. */ parts: string[] }

async function bakeMesh(m: THREE.SkinnedMesh, inv: THREE.Matrix4, S: Slices): Promise<THREE.BufferGeometry> {
  const s = m.geometry, P = s.getAttribute('position'), N = s.getAttribute('normal'), g = new THREE.BufferGeometry(), p = new Float32Array(P.count * 3), v = new THREE.Vector3(), w = new THREE.Vector3(), n = new Float32Array(P.count * 3);
  // bind-space normal: difference of two skinned points
  for (let i = 0; i < P.count; i++) { if (!(i & 127) && S.due) await S.rest(); v.fromBufferAttribute(P, i); w.fromBufferAttribute(N, i).multiplyScalar(.01).add(v); m.applyBoneTransform(i, v); m.applyBoneTransform(i, w); v.applyMatrix4(m.matrixWorld).applyMatrix4(inv); w.applyMatrix4(m.matrixWorld).applyMatrix4(inv); p.set([v.x, v.y, v.z], i * 3); w.sub(v).normalize(); n.set([w.x, w.y, w.z], i * 3); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); const uv = s.getAttribute('uv'), u = new Float32Array(P.count * 2); if (uv) for (let i = 0; i < P.count; i++) { u[i * 2] = uv.getX(i); u[i * 2 + 1] = uv.getY(i); } g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.setIndex(s.index ? Array.from(s.index.array) : Array.from({ length: P.count }, (_, i) => i)); return g;
}
/** One seated figure per available person; empty when there are no characters. */
export async function bakeSeated(ctx: GameContext, clip: 'drive' | 'sit_idle', max: number, /** Both levels of the hair, as parts 'hair' and 'hair_lod1'. */ fineHair = false): Promise<Seated[]> {
  const ch = ctx.systems.get('characters') as CharactersLike | undefined, out: Seated[] = [], S = new Slices(); if (!ch?.lib?.people) return out;
  for (const q of ch.lib.people.filter((p) => p.id !== 'player').slice(0, max)) try {
    const r = await ch.lib.create(q.id, { physics: null, cheap: true, seed: 3 }), o = r.object; o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); r.footIk(false); void r.play(clip, { layer: 'full', fade: .01, loop: true }); for (let i = 0; i < 6; i++) { r.locomotion({ velocity: new THREE.Vector3(), heading: 0, grounded: true, crouch: 0 }, .1); r.update(.1); } o.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().makeTranslation(r.bone('pelvis').getWorldPosition(new THREE.Vector3()).negate()), G: THREE.BufferGeometry[] = [], M: THREE.Material[] = [], todo: THREE.SkinnedMesh[] = []; o.traverse((c) => { const m = c as THREE.SkinnedMesh; if (m.isSkinnedMesh && (/_lod1$/.test(m.name) || m.name === 'eyes' || fineHair && m.name === 'hair')) todo.push(m); }); for (const m of todo) { m.skeleton.update(); G.push(await bakeMesh(m, inv, S)); M.push(m.material as THREE.Material); await S.rest(); }
    r.dispose(); if (G.length) { const geo = mergeGeometries(G, true); if (geo) out.push({ geo, mats: M, parts: todo.map((m) => m.name) }); }
  } catch (e) { console.warn('[sim] Sitzfigur', q.id, e); }
  return out;
}
