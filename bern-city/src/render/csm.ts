// Stable sun cascades: N shadow casting DirectionalLights treated as one light by the shader (see shading.ts).
// Each cascade encloses a sphere around its view slice and snaps to whole texels, so edges do not crawl.
import * as THREE from 'three';
import type { EngineQuality } from '../core/quality';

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
