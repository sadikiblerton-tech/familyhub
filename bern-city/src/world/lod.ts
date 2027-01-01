// Instanced modules and props: one InstancedMesh per module and detail level, sorted each time the view has moved.
// Main pass draws the instances inside the view; the shadow pass draws the middle level for everything near.
import * as THREE from 'three';
import { LOD } from './material';

interface Level { mesh: THREE.InstancedMesh; inst: Float32Array; acc: Float32Array; tone: Float32Array; main: number; all: number; tris: number }
interface SetDef { name: string; off: number; count: number; levels: Level[]; near: number; mid: number; far: number; shadow: boolean }
export const STRIDE = 13;

export class LodInstances {
  group = new THREE.Group(); sets: SetDef[] = [];
  private data!: Float32Array; private mats!: Float32Array; private bounds!: Float32Array; private cell!: Int32Array;
  private frustum = new THREE.Frustum(); private m4 = new THREE.Matrix4(); private sp = new THREE.Sphere(); private last = new THREE.Vector3(1e9, 0, 0); private lastQ = new THREE.Quaternion(); private cam = new THREE.PerspectiveCamera();
  shadowDistance = 150; drawDistance = 900; dirty = true;

  /** `level(name, i)` returns the geometry of a module level. */
  build(data: Float32Array, head: [string, number, number, number][], level: (name: string, i: number) => THREE.BufferGeometry | null, mat: THREE.Material, depth: THREE.Material) {
    this.data = data; const n = data.length / STRIDE; this.mats = new Float32Array(n * 16); this.bounds = new Float32Array(n * 4); const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Vector3();
    for (const [name, off, count, nl] of head) {
      const geos = Array.from({ length: nl }, (_, i) => level(name, i)).filter((g): g is THREE.BufferGeometry => !!g); if (!geos.length) { console.warn('Modul fehlt', name); continue; }
      for (const g of geos) { if (!g.boundingSphere) g.computeBoundingSphere(); }
      const bs = geos[0].boundingSphere!;
      for (let i = off; i < off + count; i++) {
        const o = i * STRIDE; q.setFromAxisAngle(up, data[o + 3]); m.compose(p.set(data[o], data[o + 1], data[o + 2]), q, s.set(data[o + 4], data[o + 5], data[o + 4])); m.toArray(this.mats, i * 16);
        c.copy(bs.center).applyMatrix4(m); this.bounds.set([c.x, c.y, c.z, bs.radius * Math.max(data[o + 4], data[o + 5])], i * 4);
      }
      // Small things change earlier and vanish earlier.
      const r = bs.radius, big = r > 1.6, prop = !/^(log|gal|pan|cel|shop|balc|roof|entry|clut)/.test(name);
      const def: SetDef = { name, off, count, levels: [], near: LOD.x, mid: LOD.y, far: big ? 1e9 : Math.max(60, r * 220), shadow: r > 0.25 };
      if (prop && geos.length === 1) { def.near = 1e9; def.mid = 1e9; }
      geos.forEach((g, i) => {
        const geo = g.clone(); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); const cap = count; const lv: Level = { inst: new Float32Array(cap * 4), acc: new Float32Array(cap * 3), tone: new Float32Array(cap * 3), main: 0, all: 0, tris: (g.index?.count ?? 0) / 3, mesh: null as never };
        const A = (arr: Float32Array, k: number, nm: string) => { const a = new THREE.InstancedBufferAttribute(arr, k); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(nm, a); };
        A(lv.inst, 4, 'aInst'); A(lv.acc, 3, 'aAcc'); A(lv.tone, 3, 'aTone');
        const im = new THREE.InstancedMesh(geo, mat, cap); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.count = 0; im.visible = false; im.name = `${name}@${i}`; im.receiveShadow = true; im.customDepthMaterial = depth; im.matrixAutoUpdate = false;
        const caster = def.shadow && i === (geos.length > 1 ? 1 : 0); im.castShadow = caster;
        im.onBeforeRender = () => { im.count = lv.main; }; im.onBeforeShadow = () => { im.count = lv.all; }; im.onAfterRender = () => { im.count = lv.all; };
        lv.mesh = im; def.levels.push(lv); this.group.add(im);
      });
      this.sets.push(def);
    }
    this.group.name = 'city_instances'; this.group.matrixAutoUpdate = false;
  }
  update(camera: THREE.PerspectiveCamera) {
    const p = camera.position.clone().setFromMatrixPosition(camera.matrixWorld), q = new THREE.Quaternion().setFromRotationMatrix(camera.matrixWorld);
    if (!this.dirty && p.distanceToSquared(this.last) < 0.8 && Math.abs(q.dot(this.lastQ)) > 0.9976) return; // about 8 degrees
    this.last.copy(p); this.lastQ.copy(q); this.dirty = false;
    const c = this.cam; c.copy(camera, false); c.fov = Math.min(150, camera.fov + 18); c.aspect = camera.aspect * 1.12; c.near = 0.01; c.updateProjectionMatrix(); c.matrixWorldInverse.copy(camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(c.projectionMatrix, camera.matrixWorldInverse));
    const B = this.bounds, D = this.data, w = LOD.z, sd = this.shadowDistance;
    for (const s of this.sets) {
      const L = s.levels, n = L.length, caster = s.shadow ? (n > 1 ? 1 : 0) : -1; for (const l of L) l.main = l.all = 0; const rest: number[] = [];
      for (let i = s.off, e = s.off + s.count; i < e; i++) {
        const b = i * 4, o = i * STRIDE, dx = D[o] - p.x, dy = D[o + 1] - p.y, dz = D[o + 2] - p.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d > s.far || d > this.drawDistance) continue;
        this.sp.center.set(B[b], B[b + 1], B[b + 2]); this.sp.radius = B[b + 3] + 0.3; const vis = this.frustum.intersectsSphere(this.sp); let cast = false;
        if (vis) {
          if (n === 1 || d < s.near) this.put(L[0], i, n === 1 ? 3 : 0);
          if (n > 1 && d > s.near - w && (d < s.mid || n === 2)) { this.put(L[1], i, n === 2 ? 1 : 1); cast = caster === 1; }
          if (n > 2 && d > s.mid - 2 * w) this.put(L[2], i, 2);
          if (n === 1) cast = caster === 0;
        }
        if (!cast && caster >= 0 && d < sd + 40) rest.push(i);
      }
      if (caster >= 0) { const l = L[caster]; l.main = l.all; for (const i of rest) this.put(l, i, caster === 1 ? 1 : 3); }
      L.forEach((l, i) => {
        if (i !== caster) l.main = l.all; const im = l.mesh; im.visible = l.all > 0; im.count = l.all; if (!l.all) return;
        for (const a of [im.instanceMatrix, im.geometry.attributes.aInst, im.geometry.attributes.aAcc, im.geometry.attributes.aTone] as THREE.InstancedBufferAttribute[]) { a.clearUpdateRanges(); a.addUpdateRange(0, l.all * a.itemSize); a.needsUpdate = true; }
      });
    }
  }
  private put(l: Level, i: number, lod: number) {
    const k = l.all++, o = i * STRIDE, D = this.data; (l.mesh.instanceMatrix.array as Float32Array).set(this.mats.subarray(i * 16, i * 16 + 16), k * 16);
    const a = k * 4, c = k * 3; l.inst[a] = D[o + 6]; l.inst[a + 1] = lod; l.inst[a + 2] = D[o + 4]; l.inst[a + 3] = D[o + 5]; l.acc[c] = D[o + 7]; l.acc[c + 1] = D[o + 8]; l.acc[c + 2] = D[o + 9]; l.tone[c] = D[o + 10]; l.tone[c + 1] = D[o + 11]; l.tone[c + 2] = D[o + 12];
  }
  stats() { let t = 0, d = 0, n = 0; for (const s of this.sets) for (const l of s.levels) if (l.main) { t += l.main * l.tris; d++; n += l.main; } return { triangles: Math.round(t), draws: d, instances: n }; }
}
