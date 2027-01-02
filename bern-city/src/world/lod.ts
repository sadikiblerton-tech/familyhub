// Instanced modules and props: one InstancedMesh per module and detail level, sorted each time the view has moved.
// Main pass draws the instances inside the view; the shadow pass draws the middle level for everything near.
import * as THREE from 'three';
import { LOD } from './material';
import { FADE } from './glsl';

interface Level { mesh: THREE.InstancedMesh; inst: Float32Array; acc: Float32Array; tone: Float32Array; main: number; all: number; tris: number; radius: number }
interface SetDef { sh?: Level; name: string; off: number; count: number; levels: Level[]; near: number; mid: number; far: number; shadow: boolean }
export const STRIDE = 13;

export class LodInstances {
  group = new THREE.Group(); sets: SetDef[] = [];
  data!: Float32Array; private mats!: Float32Array; private bounds!: Float32Array; private cell!: Int32Array;
  private frustum = new THREE.Frustum(); private m4 = new THREE.Matrix4(); private sp = new THREE.Sphere(); private last = new THREE.Vector3(1e9, 0, 0); private lastQ = new THREE.Quaternion(); private cam = new THREE.PerspectiveCamera();
  /** Far instances cast the shadow of their simplest level. */ farShadow = true; /** Phones: shadows come from one extra mesh per set with the simplest shape, near instances only. */ cheapShadow = false; shadowDistance = 150; drawDistance = 900; dirty = true;

  constructor(private L: THREE.Vector4 = LOD) {}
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
      const r = bs.radius, big = r > 1.6, prop = !/@|^(log|win|tbal|gal|hall|cloth|pan|cel|shop|balc|entry|clut)/.test(name);
      const def: SetDef = { name, off, count, levels: [], near: this.L.x, mid: this.L.y, far: name.startsWith('clut') ? this.L.x * 4 : big ? 1e9 : Math.max(60, r * 220), shadow: r > 0.3 && !/^(clut|sign|street|bells|number|manhole|gully|sleeper|stop)/.test(name) };
      if (name === 'sleeper') def.far = 130; // thousands, flush with the ballast
      if (prop && geos.length === 1) { def.near = 1e9; def.mid = 1e9; }
      const cs = this.cheapShadow && def.shadow && geos.length > 1; (cs ? [...geos, geos[Math.min(2, geos.length - 1)]] : geos).forEach((g, i) => { const extra = i === geos.length;
        const geo = g.clone(); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); const cap = count; const lv: Level = { inst: new Float32Array(cap * 4), acc: new Float32Array(cap * 3), tone: new Float32Array(cap * 3), main: 0, all: 0, tris: (g.index?.count ?? 0) / 3, radius: bs.radius, mesh: null as never };
        const A = (arr: Float32Array, k: number, nm: string) => { const a = new THREE.InstancedBufferAttribute(arr, k); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(nm, a); };
        A(lv.inst, 4, 'aInst'); A(lv.acc, 3, 'aAcc'); A(lv.tone, 3, 'aTone');
        const im = new THREE.InstancedMesh(geo, mat, cap); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.count = 0; im.visible = false; im.name = `${name}@${i}`; im.receiveShadow = true; im.customDepthMaterial = depth; im.matrixAutoUpdate = false;
        const caster = def.shadow && i === (geos.length > 1 ? 1 : 0); im.castShadow = cs ? extra : caster || (def.shadow && this.farShadow && i === 2); if (extra) im.name = `${name}@s`;
        im.onBeforeRender = () => { im.count = lv.main; }; im.onBeforeShadow = () => { im.count = lv.all; }; im.onAfterRender = () => { im.count = lv.all; };
        lv.mesh = im; if (extra) def.sh = lv; else def.levels.push(lv); this.group.add(im);
      });
      this.sets.push(def);
    }
    this.group.name = 'city_instances'; this.group.matrixAutoUpdate = false;
  }
  /** Level in use per instance (255 = not seen yet), the one it replaces and the start of the cross-fade. */
  private lev!: Uint8Array; private old!: Uint8Array; private t0!: Float64Array; private until = 0; private lastNow = 0; private drawn: Uint8Array | null = null;
  /** `now` is the clock of the shader (uLife.w). `view` culls for another camera (mirror) at reduced detail without touching the fades. */
  update(camera: THREE.PerspectiveCamera, now = 0, view?: { range: number; bias: number }) {
    const p = camera.position.clone().setFromMatrixPosition(camera.matrixWorld), q = new THREE.Quaternion().setFromRotationMatrix(camera.matrixWorld);
    if (!view) { const fading = this.until > 0 && now > this.until; if (!this.dirty && !fading && p.distanceToSquared(this.last) < 0.8 && Math.abs(q.dot(this.lastQ)) > 0.9976) return; } // about 8 degrees
    // A cut of the camera (or a new clock) changes levels at once, walking and driving cross-fade.
    const cut = !!view || p.distanceToSquared(this.last) > 400 || now < this.lastNow; if (!view) { this.last.copy(p); this.lastQ.copy(q); this.dirty = false; this.until = 0; this.lastNow = now; } else this.dirty = true;
    const N = this.data.length / STRIDE; if (!this.lev) { this.lev = new Uint8Array(N).fill(255); this.old = new Uint8Array(N); this.t0 = new Float64Array(N).fill(-9); this.drawn = new Uint8Array(N); }
    const c = this.cam; c.copy(camera, false); if (!view) { c.fov = Math.min(150, camera.fov + 18); c.aspect = camera.aspect * 1.12; } c.near = 0.01; c.updateProjectionMatrix(); c.matrixWorldInverse.copy(camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(c.projectionMatrix, camera.matrixWorldInverse));
    const B = this.bounds, D = this.data, w = this.L.z * 0.35, lev = this.lev, old = this.old, t0 = this.t0, seen = this.drawn!, bias = view?.bias ?? 1, range = Math.min(this.drawDistance, view?.range ?? 1e9);
    for (const s of this.sets) {
      const L = s.levels, n = L.length, sd = view ? 0 : Math.min(this.shadowDistance + 40, 70 * L[0].radius), caster = s.shadow ? (s.sh ? 9 : n > 1 ? 1 : 0) : -1; for (const l of L) l.main = l.all = 0; if (s.sh && !view) s.sh.main = s.sh.all = 0; const rest: number[] = [], rest2: number[] = [], two = n > 2 && this.farShadow ? 2 : -1;
      for (let i = s.off, e = s.off + s.count; i < e; i++) {
        const b = i * 4, o = i * STRIDE, dx = D[o] - p.x, dy = D[o + 1] - p.y, dz = D[o + 2] - p.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d > s.far || d > range) { if (!view) { lev[i] = 255; seen[i] = 0; } continue; }
        this.sp.center.set(B[b], B[b + 1], B[b + 2]); this.sp.radius = B[b + 3] + 0.3; const vis = this.frustum.intersectsSphere(this.sp); let cast = false, cast2 = false;
        if (n === 1) { if (vis) { this.put(L[0], i, 0, 0); cast = caster === 0; } }
        else {
          const D2 = d * bias, was = lev[i]; let k = D2 < s.near ? 0 : D2 < s.mid || n === 2 ? 1 : 2;
          if (view) { if (vis) this.put(L[k], i, 0, 0); continue; }
          // hysteresis: an instance at the border keeps its level
          if (was !== 255 && was !== k && Math.abs(d - (Math.max(was, k) === 1 ? s.near : s.mid)) < w) k = was;
          if (k !== was) { if (was !== 255 && seen[i] && vis && !cut && Math.abs(k - was) === 1) { old[i] = was; t0[i] = now; } else t0[i] = -9; lev[i] = k; }
          if (vis) {
            const f = now - t0[i] < FADE && t0[i] >= 0; if (f) { this.until = Math.max(this.until, t0[i] + FADE); this.put(L[old[i]], i, t0[i], -1); this.put(L[k], i, t0[i], 1); } else this.put(L[k], i, 0, 0);
            cast = caster === 1 && (k === 1 || (f && old[i] === 1)); cast2 = two === 2 && (k === 2 || (f && old[i] === 2)); if (cast) cast2 = false;
          }
          seen[i] = vis ? 1 : 0;
        }
        if (!cast && !cast2 && caster >= 0 && d < sd) (two === 2 && d > 45 ? rest2 : rest).push(i);
      }
      if (caster >= 0 && !view) { const l = s.sh ?? L[caster]; l.main = l.all; for (const i of rest) this.put(l, i, 0, 0); if (two === 2) { const k = L[2]; k.main = k.all; for (const i of rest2) this.put(k, i, 0, 0); } }
      (s.sh && !view ? [...L, s.sh] : L).forEach((l, i) => {
        if (l !== s.sh && (view || (i !== caster && i !== two))) l.main = l.all; const im = l.mesh; im.visible = l.all > 0; im.count = l.all; if (!l.all) return;
        for (const a of [im.instanceMatrix, im.geometry.attributes.aInst, im.geometry.attributes.aAcc, im.geometry.attributes.aTone] as THREE.InstancedBufferAttribute[]) { a.clearUpdateRanges(); a.addUpdateRange(0, l.all * a.itemSize); a.needsUpdate = true; }
      });
    }
  }
  private put(l: Level, i: number, t: number, dir: number) {
    const k = l.all++, o = i * STRIDE, D = this.data; (l.mesh.instanceMatrix.array as Float32Array).set(this.mats.subarray(i * 16, i * 16 + 16), k * 16);
    const a = k * 4, c = k * 3; l.inst[a] = D[o + 6]; l.inst[a + 1] = 0; l.inst[a + 2] = t; l.inst[a + 3] = dir; l.acc[c] = D[o + 7]; l.acc[c + 1] = D[o + 8]; l.acc[c + 2] = D[o + 9]; l.tone[c] = D[o + 10]; l.tone[c + 1] = D[o + 11]; l.tone[c + 2] = D[o + 12];
  }
  stats() { let t = 0, d = 0, n = 0; for (const s of this.sets) for (const l of s.levels) if (l.main) { t += l.main * l.tris; d++; n += l.main; } return { triangles: Math.round(t), draws: d, instances: n }; }
}
