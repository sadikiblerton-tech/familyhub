// Stable sun cascades: N shadow casting DirectionalLights treated as one light by the shader (see shading.ts).
// Each cascade encloses a sphere around its view slice and snaps to whole texels, so edges do not crawl.
import * as THREE from 'three';
import type { EngineQuality } from '../core/quality';
import { PERF } from '../core/perf';

export class SunCascades {
  lights: THREE.DirectionalLight[] = [];
  private ends: number[] = []; private centers: THREE.Vector3[] = []; private frame = 0; private lastDir = new THREE.Vector3();
  constructor(private scene: THREE.Scene, private q: EngineQuality) {
    const n = q.cascades, D = q.shadowDistance;
    // Practical split scheme, tuned for eye height: detail within ten metres.
    this.ends = n === 1 ? [D] : n === 2 ? [20, D] : n === 3 ? [11, 44, D] : [8, 26, 80, D];
    for (let i = 0; i < n; i++) {
      const l = new THREE.DirectionalLight(0xffffff, 1);
      l.name = `sun_cascade_${i}`; l.castShadow = true;
      l.shadow.mapSize.setScalar(q.shadowMap);
      l.shadow.autoUpdate = false; l.shadow.needsUpdate = true;
      l.shadow.camera.near = 0; l.shadow.camera.far = 700;
      scene.add(l, l.target); this.lights.push(l); this.centers.push(new THREE.Vector3(1e9, 0, 0));
    }
  }
  setColor(c: THREE.Color, intensity: number) { for (const l of this.lights) { l.color.copy(c); l.intensity = intensity; } }
  /** Forces a full refresh, e.g. after streaming in large casters. */
  invalidate() { for (const l of this.lights) l.shadow.needsUpdate = true; }

  private f = new THREE.Vector3(); private c = new THREE.Vector3(); private x = new THREE.Vector3(); private y = new THREE.Vector3(); private m = new THREE.Matrix4();
  update(cam: THREE.PerspectiveCamera, dir: THREE.Vector3, intensity: number) {
    const turned = this.lastDir.dot(dir) < 0.9999995;
    if (turned) this.lastDir.copy(dir);
    const d = this.lastDir;
    cam.getWorldDirection(this.f);
    const t = Math.tan(cam.fov * Math.PI / 360), k2 = t * t * (1 + cam.aspect * cam.aspect);
    this.m.lookAt(d, new THREE.Vector3(), Math.abs(d.y) > 0.99 ? new THREE.Vector3(0, 0, 1) : THREE.Object3D.DEFAULT_UP);
    this.x.setFromMatrixColumn(this.m, 0); this.y.setFromMatrixColumn(this.m, 1);
    let near = 0;
    this.lights.forEach((l, i) => {
      const end = this.ends[i], last = i === this.lights.length - 1;
      // Far cascades refresh less often; the last one is centred near the camera and survives fast turns.
      const every = i < 2 ? 1 : last ? 4 : 2;
      let depth: number, r: number;
      if (last && i > 0) { depth = end * 0.35; r = end * 0.72; }
      else {
        // Smallest sphere through the four near and four far corners of the slice.
        depth = Math.min(end, (near + end) * (1 + k2) / 2);
        r = Math.sqrt((end - depth) ** 2 + end * end * k2);
      }
      near = end * 0.9;
      r = Math.ceil(r * 8) / 8;
      const texel = 2 * r / l.shadow.mapSize.x;
      this.c.copy(cam.position).addScaledVector(this.f, depth);
      const moved = this.c.distanceTo(this.centers[i]) > r * 0.05;
      if (!l.shadow.needsUpdate && !turned && (this.frame + i) % every !== 0 && !(moved && i < 2)) return;
      this.centers[i].copy(this.c);
      const sx = Math.round(this.c.dot(this.x) / texel) * texel, sy = Math.round(this.c.dot(this.y) / texel) * texel, sz = this.c.dot(d);
      l.target.position.set(0, 0, 0).addScaledVector(this.x, sx).addScaledVector(this.y, sy).addScaledVector(d, sz);
      // Long reach towards the sun so that the 60 m towers cast their full shadow at low sun.
      const back = Math.max(r, 420);
      l.position.copy(l.target.position).addScaledVector(d, back);
      const sc = l.shadow.camera;
      if (sc.right !== r || sc.far !== back + r + 60) { sc.left = sc.bottom = -r; sc.right = sc.top = r; sc.far = back + r + 60; sc.updateProjectionMatrix(); }
      l.updateMatrixWorld(); l.target.updateMatrixWorld();
      l.shadow.bias = -Math.min(0.0006, texel * 0.9 / sc.far);
      l.shadow.normalBias = texel * 0.8;
      l.shadow.needsUpdate = intensity > 1e-4;
    });
    this.frame++;
  }
  dispose() { for (const l of this.lights) { this.scene.remove(l, l.target); l.dispose(); } }
}

/** Layers: 0 everything that stands still, MOVING people and vehicles, CASTER simple stand-ins that only the sun sees. */
export const LAYER = { MOVING: 2, CASTER: 3, /** Standing things the eye cannot see at the moment but the sun can. */ SUN: 4 } as const;
const STILL_MASK = 1 | (1 << LAYER.SUN), MOVING_MASK = (1 << LAYER.MOVING) | (1 << LAYER.CASTER);
/** Marks all meshes below `o` as moving: they leave the cached map and are drawn into the small one. */
export function markMoving(o: THREE.Object3D) { o.traverse((q) => { if ((q as THREE.Mesh).isMesh) q.layers.set(LAYER.MOVING); }); }

/** Phones: one large map around the viewer for the standing world, drawn only when the viewer has walked on, the sun has turned
 *  or something was built, and one small map for moving things (see shading.ts, CACHED). */
export class SunCached {
  lights: THREE.DirectionalLight[] = [];
  /** Inside without sunlight nothing is refreshed. */ off = false;
  /** Number of refreshes, for the report. */ refreshed = 0;
  private center = new THREE.Vector3(1e9, 0, 0); private dir = new THREE.Vector3(); private dir1 = new THREE.Vector3(); private n = 0; private dirty = true; private age = 1e9;
  private m = new THREE.Matrix4(); private x = new THREE.Vector3(); private y = new THREE.Vector3(); private zero = new THREE.Vector3(); private c = new THREE.Vector3(); private f = new THREE.Vector3(); private north = new THREE.Vector3(0, 0, 1);
  constructor(private scene: THREE.Scene, private q: EngineQuality) {
    for (let i = 0; i < 2; i++) {
      const l = new THREE.DirectionalLight(0xffffff, 1); l.name = `sun_cascade_${i}`; l.castShadow = true; l.shadow.mapSize.setScalar(i ? 1024 : q.shadowMap); l.shadow.autoUpdate = false; l.shadow.needsUpdate = true;
      l.shadow.camera.layers.mask = i ? MOVING_MASK : STILL_MASK; l.shadow.camera.near = 0; scene.add(l, l.target); this.lights.push(l);
    }
  }
  setColor(c: THREE.Color, intensity: number) { for (const l of this.lights) { l.color.copy(c); l.intensity = intensity; } }
  invalidate() { this.dirty = true; }
  /** Like three.js would make it, but with a one-byte colour part: only the depth is ever read. */
  private target(l: THREE.DirectionalLight) {
    const n = l.shadow.mapSize.x, t = new THREE.WebGLRenderTarget(n, n, { format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }), d = t.depthTexture = new THREE.DepthTexture(n, n, THREE.UnsignedIntType);
    d.format = THREE.DepthFormat; d.name = `${l.name}.shadowMap`; d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; l.shadow.map = t;
  }
  private place(i: number, c: THREE.Vector3, d: THREE.Vector3, r: number, back: number, down: number) {
    const l = this.lights[i], s = l.shadow, sc = s.camera, texel = 2 * r / s.mapSize.x; this.m.lookAt(d, this.zero, Math.abs(d.y) > 0.99 ? this.north : THREE.Object3D.DEFAULT_UP); this.x.setFromMatrixColumn(this.m, 0); this.y.setFromMatrixColumn(this.m, 1);
    l.target.position.set(0, 0, 0).addScaledVector(this.x, Math.round(c.dot(this.x) / texel) * texel).addScaledVector(this.y, Math.round(c.dot(this.y) / texel) * texel).addScaledVector(d, c.dot(d));
    l.position.copy(l.target.position).addScaledVector(d, back); const far = back + r + down;
    if (sc.right !== r || sc.far !== far) { sc.left = sc.bottom = -r; sc.right = sc.top = r; sc.far = far; sc.updateProjectionMatrix(); }
    l.updateMatrixWorld(); l.target.updateMatrixWorld(); if (!s.map) this.target(l); s.bias = -Math.min(0.0006, texel * 0.9 / far); s.normalBias = texel * 0.8; s.needsUpdate = true;
  }
  /** While driving the map lies ahead of the car and has more spare ground, so it is drawn about once a second instead of twice. */
  private ahead = new THREE.Vector3(); private seen = new THREE.Vector3(1e9, 0, 0); private step = new THREE.Vector3();
  private lead(cam: THREE.PerspectiveCamera) {
    const d = this.step.copy(cam.position).sub(this.seen); this.seen.copy(cam.position); d.y = 0; const l = d.length(); if (l > 2) { this.ahead.set(0, 0, 0); return; }
    // metres per picture to metres per second, for 60 pictures
    d.multiplyScalar(60); if (d.length() > 15) d.setLength(15); if (d.length() < 3) d.set(0, 0, 0); this.ahead.lerp(d, 0.03);
  }
  /** Inside the sun may turn a little further before the map follows. */ inside = false;
  /** True when the next `update` will draw the cached map again. */
  pending(cam: THREE.PerspectiveCamera, env: { shadowDir: THREE.Vector3; light: { sunE: number } }) {
    const A = this.lights[0].shadow; if (env.light.sunE <= 1e-4) return false; if (A.map === null) return true; if (this.age < 5) return false;
    return this.dirty || A.mapSize.x !== PERF.shadowMap || this.dir.dot(env.shadowDir) < (this.inside ? 0.99998 : 0.999994) || Math.hypot(cam.position.x + this.ahead.x - this.center.x, cam.position.z + this.ahead.z - this.center.z) > 7 + this.ahead.length() * 0.7 || Math.abs(cam.position.y - this.center.y) > 7;
  }
  update(cam: THREE.PerspectiveCamera, dir: THREE.Vector3, intensity: number) {
    const A = this.lights[0].shadow, B = this.lights[1].shadow, want = this.pending(cam, this.now(dir, intensity)); this.n++; this.age++;
    if (this.off || intensity <= 1e-4) { A.needsUpdate = A.map === null; B.needsUpdate = B.map === null; this.dirty = true; return; }
    if (A.mapSize.x !== PERF.shadowMap) A.mapSize.setScalar(PERF.shadowMap);
    const size = PERF.shadowRadius > 24 ? 1024 : 768; if (B.mapSize.x !== size) B.mapSize.setScalar(size);
    // A sphere around the viewer survives every turn of the head; 7 m of spare ground cover walking.
    A.needsUpdate = want; if (want) { this.center.copy(cam.position).add(this.ahead); this.dir.copy(dir); this.dirty = false; this.age = 0; this.refreshed++; this.place(0, this.center, dir, this.q.shadowDistance + 8, 420, 60); }
    this.lead(cam);
    B.needsUpdate = B.map === null || this.n % PERF.shadowEvery === 0;
    if (B.needsUpdate) { this.dir1.copy(this.dir); cam.getWorldDirection(this.f); this.f.y = 0; const r = PERF.shadowRadius; this.place(1, this.c.copy(cam.position).addScaledVector(this.f, r * 0.45), this.dir1, r, 40, 30); }
  }
  private state = { shadowDir: this.dir1, light: { sunE: 0 } }; private now(d: THREE.Vector3, e: number) { this.state.shadowDir = d; this.state.light.sunE = e; return this.state; }
  /** After a lost context the maps are empty. */
  reset() { for (const l of this.lights) { l.shadow.map?.dispose(); l.shadow.map = null; } this.dirty = true; this.age = 1e9; }
  dispose() { for (const l of this.lights) { this.scene.remove(l, l.target); l.dispose(); } }
}
