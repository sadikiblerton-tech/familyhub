// Decides per picture what of the outdoor world can be seen at all: everything, a part through a window, or nothing behind closed walls.
import * as THREE from 'three';
import type { ISystem } from './types';
import { PERF, VIEW } from './perf';
import type { Environment } from '../render/environment';
import { LAYER, SunCached } from '../render/csm';

/** Filled by the interior system each time it has worked out its own visibility. */
export interface Openings { /** The camera stands in the open. */ outside: boolean; /** No way out for the eye and no way in for the sun. */ sealed: boolean; /** World boxes of the windows and doors that the camera could look through. */ holes: THREE.Box3[]; /** The underground garage is drawn. */ garage: boolean; /** Changes when something that casts a shadow appears, opens or closes. */ key: number }
interface WorldLike extends ISystem { instances?: { group: THREE.Object3D; drawDistance: number; dirty: boolean }; tiles?: { group: THREE.Object3D; tiles: { state: number; meshes?: THREE.Mesh[] }[] }; vegetation?: { group: THREE.Object3D; grass?: { mesh?: THREE.Object3D; herbs?: { mesh: THREE.Object3D } } }; far?: { group: THREE.Object3D } }

export class Zones {
  private frustum = new THREE.Frustum(); private m = new THREE.Matrix4(); private key = -1; private view = 1; private grass = true;
  private sun?: number; private cut = false; private blind = false; private boxes = new WeakMap<THREE.Mesh, THREE.Box3>(); private v = new THREE.Vector3(); private crop = new THREE.Matrix4();
  /** Pieces of the quarter that lie outside the bundle of sight through the windows are left out. */
  private portal(tiles: { state: number; meshes?: THREE.Mesh[] }[], holes: THREE.Box3[], cam: THREE.PerspectiveCamera) {
    let x0 = 1, x1 = -1, y0 = 1, y1 = -1; const P = this.m, v = this.v;
    for (const b of holes) {
      if (!this.frustum.intersectsBox(b)) continue; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
      for (let i = 0; i < 8; i++) { v.set(i & 1 ? b.min.x : b.max.x, i & 2 ? b.min.y : b.max.y, i & 4 ? b.min.z : b.max.z).applyMatrix4(cam.matrixWorldInverse); if (v.z > -0.05) { a0 = b0 = -1; a1 = b1 = 1; break; } v.applyMatrix4(cam.projectionMatrix); a0 = Math.min(a0, v.x); a1 = Math.max(a1, v.x); b0 = Math.min(b0, v.y); b1 = Math.max(b1, v.y); }
      x0 = Math.min(x0, a0); x1 = Math.max(x1, a1); y0 = Math.min(y0, b0); y1 = Math.max(y1, b1);
    }
    x0 = Math.max(-1, x0 - 0.05); x1 = Math.min(1, x1 + 0.05); y0 = Math.max(-1, y0 - 0.05); y1 = Math.min(1, y1 + 0.05); const sx = 2 / Math.max(0.01, x1 - x0), sy = 2 / Math.max(0.01, y1 - y0);
    this.crop.set(sx, 0, 0, -sx * (x0 + x1) / 2, 0, sy, 0, -sy * (y0 + y1) / 2, 0, 0, 1, 0, 0, 0, 0, 1); this.frustum.setFromProjectionMatrix(P.premultiply(this.crop)); this.cut = true;
    for (const t of tiles) for (const m of t.meshes ?? []) { let b = this.boxes.get(m); if (!b) { b = new THREE.Box3().setFromObject(m); this.boxes.set(m, b); } m.layers.mask = this.frustum.intersectsBox(b) ? 1 : 1 << LAYER.SUN; }
  }
  /** In the rooms the morning sun comes in flat: with the small offset for the open air the floor shaded itself in a grid. Call after the sun map was placed. */
  sunOnFloor(env: Environment, lite: boolean) {
    const csm = env.csm; if (!lite || !(csm instanceof SunCached) || !csm.inside) return;
    for (const l of csm.lights) { const s = l.shadow; s.normalBias = Math.min(0.11, (2 * s.camera.right / s.mapSize.x) * 2.2); }
  }
  apply(systems: Map<string, ISystem>, env: Environment, cam: THREE.PerspectiveCamera, q: { lite: boolean; shadowDistance: number }) {
    const lite = q.lite, o = (systems.get('interior') as (ISystem & { openings?: Openings }) | undefined)?.openings, w = systems.get('world') as WorldLike | undefined; let see: typeof PERF.world = 'full';
    if (o && !o.outside) {
      see = 'none'; if (!o.sealed) { this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); for (const b of o.holes) if (this.frustum.intersectsBox(b)) { see = 'window'; break; } }
    }
    PERF.world = see; VIEW.garage = !o || o.garage; const sealed = !!o?.sealed; env.sunGain = sealed ? 0 : 1;
    const csm = env.csm; let stale = false;
    if (csm instanceof SunCached) {
      csm.off = sealed; let key = o?.key ?? 0; if (w?.tiles) for (const t of w.tiles.tiles) if (t.state === 2) key = (key * 31 + 7) | 0; if (key !== this.key) { this.key = key; csm.invalidate(); }
      const inside = !!o && !o.outside;
      // Indoors the map covers less ground and is finer in return: the edge of the sun on the floor was stepped.
      if (inside !== csm.inside) { csm.inside = inside; if (lite) { this.sun ??= q.shadowDistance; q.shadowDistance = inside ? Math.min(16, this.sun) : this.sun; csm.invalidate(); } }
      stale = !sealed && csm.pending(cam, env);
    }
    if (!w?.instances) return;
    // While the sun map is drawn again, the houses outside must be there; layer SUN keeps them out of the picture itself.
    const on = lite ? see !== 'none' || stale : !sealed; w.instances.group.visible = on; if (w.tiles) w.tiles.group.visible = on; if (w.vegetation) w.vegetation.group.visible = on; if (w.far) w.far.group.visible = lite ? see !== 'none' : !sealed;
    const win = lite && see === 'window', blind = lite && see === 'none', T = w.tiles?.tiles ?? [];
    if (this.cut && !win) { this.cut = false; for (const t of T) for (const m of t.meshes ?? []) m.layers.mask = 1; }
    if (blind !== this.blind) { this.blind = blind; const from = blind ? 1 : 1 << LAYER.SUN, to = blind ? 1 << LAYER.SUN : 1; for (const g of [w.tiles?.group, w.instances.group, w.vegetation?.group]) g?.traverse((q) => { if (q.layers.mask === from) q.layers.mask = to; }); }
    else if (blind && stale) for (const t of T) for (const m of t.meshes ?? []) m.layers.mask = 1 << LAYER.SUN; // also those that arrived meanwhile
    if (win && o) this.portal(T, o.holes, cam);
    const grass = PERF.grass && see === 'full'; if (w.vegetation?.grass?.mesh && grass !== this.grass) { this.grass = grass; w.vegetation.grass.mesh.layers.mask = grass ? 1 : 0; if (w.vegetation.grass.herbs) w.vegetation.grass.herbs.mesh.layers.mask = grass ? 1 : 0; }
    // Small things far below are not missed through a window pane.
    const view = PERF.view * (lite && see === 'window' ? 0.6 : 1); if (this.view !== view) { w.instances.drawDistance *= view / this.view; this.view = view; w.instances.dirty = true; }
  }
}
