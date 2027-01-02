// People sitting in the tram: seat positions are read from the model, figures are baked and drawn instanced for all trams together.
import * as THREE from 'three';
import type { GameContext } from '../core/types';
import { hash } from './core';
import { bakeSeated } from './drivers';
import { LAYER } from '../render/csm';

interface Seat { car: string; m: THREE.Matrix4 }
const NAMES = ['CAR_A', 'CAR_B', 'CAR_C'], TINT = ['#ffffff', '#b9c4d0', '#7f8a99', '#d8c9b2', '#8d9a86', '#b98f83', '#5f6672', '#a59884'];
const M = new THREE.Matrix4(), C = new THREE.Color();

/** Each loose piece of seat fabric is one seat. */
function findSeats(tram: THREE.Object3D): Seat[] {
  const out: Seat[] = []; tram.updateMatrixWorld(true); tram.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || (m.material as THREE.Material).name !== 'interior_fabric') return; let car: THREE.Object3D | null = m; while (car && !NAMES.includes(car.name)) car = car.parent; if (!car || !m.geometry.index) return;
    const P = m.geometry.getAttribute('position'), I = m.geometry.index, key = new Map<string, number>(), id: number[] = []; for (let i = 0; i < P.count; i++) { const k = `${P.getX(i).toFixed(3)},${P.getY(i).toFixed(3)},${P.getZ(i).toFixed(3)}`; if (!key.has(k)) key.set(k, key.size); id.push(key.get(k)!); }
    const p = Array.from(key.values()), find = (x: number) => { while (p[x] !== x) x = p[x] = p[p[x]]; return x; }; for (let i = 0; i < I.count; i += 3) { const a = find(id[I.getX(i)]); p[find(id[I.getX(i + 1)])] = a; p[find(id[I.getX(i + 2)])] = find(a); }
    const box = new Map<number, THREE.Box3>(), v = new THREE.Vector3(), rel = car.matrixWorld.clone().invert().multiply(m.matrixWorld); for (let i = 0; i < P.count; i++) { const r = find(id[i]); let b = box.get(r); if (!b) box.set(r, b = new THREE.Box3()); b.expandByPoint(v.fromBufferAttribute(P, i).applyMatrix4(rel)); }
    for (const b of box.values()) { const s = b.getSize(new THREE.Vector3()); if (s.x < .25 || s.x > .6 || s.y < .4) continue; out.push({ car: car.name, m: new THREE.Matrix4().makeTranslation((b.min.x + b.max.x) / 2, b.min.y + .17, b.min.z + .21) }); }
  }); return out;
}
export class Passengers {
  private seats: Seat[] = []; private sets: THREE.InstancedMesh[][] = []; private cap = 0; private n: number[] = []; /** Of these with fine hair, near the camera. */ private fine: number[] = []; private f = new THREE.Vector3();
  constructor(private ctx: GameContext) {}
  async init(tram: THREE.Object3D): Promise<void> {
    const q = this.ctx.quality.key; this.cap = q === 'performance' ? 14 : q === 'balanced' ? 24 : 40; this.seats = findSeats(tram); const a = tram.getObjectByName('A_DRIVER'); if (a) { const car = a.parent!; this.seats.unshift({ car: 'CAR_A', m: car.matrixWorld.clone().invert().multiply(a.matrixWorld) }); this.seats[0].m.elements[13] += .09; }
    for (const f of await bakeSeated(this.ctx, 'sit_idle', 6, true)) {
      const part = (want: (name: string, mat: string) => boolean) => { const g = new THREE.BufferGeometry(); for (const [k, v] of Object.entries(f.geo.attributes)) g.setAttribute(k, v); g.setIndex(f.geo.index); for (const r of f.geo.groups) if (want(f.parts[r.materialIndex!], f.mats[r.materialIndex!].name)) g.addGroup(r.start, r.count, r.materialIndex); const i = new THREE.InstancedMesh(g, f.mats, this.cap); i.count = 0; i.frustumCulled = false; i.name = 'passengers'; i.layers.set(LAYER.MOVING); i.setColorAt(0, C.set(1, 1, 1)); this.ctx.scene.add(i); return i; };
      const hair = (n: string) => n.startsWith('hair'); this.sets.push([part((_, m) => m === 'cloth'), part((n, m) => m !== 'cloth' && !hair(n)), part((n) => n === 'hair'), part((n) => hair(n) && n !== 'hair')]);
    }
  }
  begin(): void { this.n = this.sets.map(() => 0); this.fine = this.sets.map(() => 0); this.ctx.camera.getWorldDirection(this.f); }
  /** Seats the passengers of one tram; who sits where depends only on tram and seat. */
  add(tram: THREE.Object3D, id: number, load: number, dist: number, eye: THREE.Vector3 | null = null): void {
    if (!this.sets.length || dist > (this.ctx.quality.lite ? 32 : 70) || !tram.visible) return; const cars = new Map<string, THREE.Matrix4>(); for (const k of NAMES) { const o = tram.getObjectByName(k); if (!o) return; o.updateWorldMatrix(true, false); cars.set(k, o.matrixWorld); } const share = Math.min(.8, load / 75), k = this.sets.length;
    for (let i = 0; i < this.seats.length; i++) { if (i && hash(id * 7 + 3, i) > share) continue; const w = Math.floor(hash(id + 11, i * 3) * k) % k, j = this.n[w]; if (j >= this.cap || (j + 1) * k > this.cap * k) continue; const s = this.seats[i]; M.multiplyMatrices(cars.get(s.car)!, s.m); if (eye && Math.hypot(M.elements[12] - eye.x, M.elements[14] - eye.z) < .8) continue; // nobody sees who sits behind the camera; only people close by need every strand of hair
      const c = this.ctx.camera.position, dx = M.elements[12] - c.x, dy = M.elements[13] - c.y, dz = M.elements[14] - c.z, d = Math.hypot(dx, dy, dz); if (d > 2 && dx * this.f.x + dy * this.f.y + dz * this.f.z < d * .3) continue;
      const [a, b, hi, lo] = this.sets[w], near = d < (this.ctx.quality.lite ? 4.5 : 12), h = near ? hi : lo, q = near ? this.fine[w] : j - this.fine[w]; for (const x of [a, b]) x.setMatrixAt(j, M); h.setMatrixAt(q, M); a.setColorAt(j, C.set(i ? TINT[Math.floor(hash(id, i * 5) * TINT.length)] : '#4a5160')); b.setColorAt(j, C.set(1, 1, 1)); h.setColorAt(q, C.set(1, 1, 1)); this.n[w]++; if (near) this.fine[w]++; }
  }
  end(): void { this.sets.forEach((s, w) => s.forEach((i, k) => { i.count = k < 2 ? this.n[w] : k === 2 ? this.fine[w] : this.n[w] - this.fine[w]; i.visible = i.count > 0; i.instanceMatrix.needsUpdate = true; if (i.instanceColor) i.instanceColor.needsUpdate = true; })); }
  dispose(): void { for (const s of this.sets) for (const i of s) { i.removeFromParent(); i.dispose(); } }
}
