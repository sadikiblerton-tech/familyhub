// Google Photorealistic 3D Tiles (Map Tiles API) as the visible city: streamed photogrammetry of the real Bern.
// The tiles are only streamed and displayed (never stored or modified), with Google's attribution on screen.
// Gameplay keeps using the swisstopo terrain and OSM footprints; the mesh is aligned to them at runtime.
import * as THREE from 'three';
import { TilesRenderer } from '3d-tiles-renderer';
import { GoogleCloudAuthPlugin } from '3d-tiles-renderer/core/plugins';
import { GLTFExtensionsPlugin, TileCompressionPlugin, TilesFadePlugin, UnloadTilesPlugin } from '3d-tiles-renderer/three/plugins';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';

const GKEY = 'bern-ow-gkey';
export const getGoogleKey = (): string => { try { return localStorage.getItem(GKEY) || ''; } catch { return ''; } };
export const setGoogleKey = (k: string) => { try { if (k) localStorage.setItem(GKEY, k); else localStorage.removeItem(GKEY); } catch { /* storage unavailable */ } };

/** Approximate swisstopo formulas LV95 -> WGS84 (about 1 m accuracy). Returns [lat, lon] in degrees. */
export function lv95ToWgs84(E: number, N: number): [number, number] {
  const y = (E - 2600000) / 1e6, x = (N - 1200000) / 1e6;
  const lon = 2.6779094 + 4.728982 * y + 0.791484 * y * x + 0.1306 * y * x * x - 0.0436 * y * y * y;
  const lat = 16.9023892 + 3.238272 * x - 0.270978 * y * y - 0.002528 * x * x - 0.0447 * y * y * x - 0.0140 * x * x * x;
  return [lat * 100 / 36, lon * 100 / 36];
}

/** Matrix that maps earth-centred (ECEF) coordinates to game coordinates (x east, y up, z south) around an origin. */
export function ecefToGame(lat: number, lon: number, h: number): THREE.Matrix4 {
  const p = lat * Math.PI / 180, l = lon * Math.PI / 180, a = 6378137, e2 = 6.69437999014e-3;
  const sp = Math.sin(p), cp = Math.cos(p), sl = Math.sin(l), cl = Math.cos(l), n = a / Math.sqrt(1 - e2 * sp * sp);
  const P = new THREE.Vector3((n + h) * cp * cl, (n + h) * cp * sl, (n * (1 - e2) + h) * sp);
  const e = new THREE.Vector3(-sl, cl, 0), nn = new THREE.Vector3(-sp * cl, -sp * sl, cp), u = new THREE.Vector3(cp * cl, cp * sl, sp);
  return new THREE.Matrix4().set(
    e.x, e.y, e.z, -e.dot(P),
    u.x, u.y, u.z, -u.dot(P),
    -nn.x, -nn.y, -nn.z, nn.dot(P),
    0, 0, 0, 1);
}

export interface GoogleOpts { key: string; url?: string; errorTarget: number; cacheMB: number; originE: number; originN: number; originAlt: number }

export class GoogleBern {
  tiles: TilesRenderer; error = ''; models = 0; yOff = 0; calibrated = false;
  private base: THREE.Matrix4; private mats = new Set<THREE.Material>(); private tint = new THREE.Color(1, 1, 1);
  private ray = new THREE.Raycaster(); private calT = 0; private attrEl: HTMLElement; private attrT = 0;

  constructor(scene: THREE.Scene, private camera: THREE.PerspectiveCamera, private renderer: THREE.WebGLRenderer, o: GoogleOpts) {
    const t = this.tiles = o.url ? new TilesRenderer(o.url) : new TilesRenderer();
    if (!o.url) t.registerPlugin(new GoogleCloudAuthPlugin({ apiToken: o.key, autoRefreshToken: true, useRecommendedSettings: false }));
    const draco = new DRACOLoader(); draco.setDecoderPath('./draco/');
    t.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: draco }));
    t.registerPlugin(new TileCompressionPlugin());
    t.registerPlugin(new UnloadTilesPlugin());
    t.registerPlugin(new TilesFadePlugin());
    t.errorTarget = o.errorTarget;
    t.lruCache.maxBytesSize = o.cacheMB * 1024 * 1024; t.lruCache.minSize = 300; t.lruCache.maxSize = 1200;
    t.setCamera(camera); t.setResolutionFromRenderer(camera, renderer);
    // Swiss heights (LN02) sit roughly 49.6 m below WGS84 ellipsoid heights in Bern; refined by calibrate().
    const [lat, lon] = lv95ToWgs84(o.originE, o.originN);
    this.base = ecefToGame(lat, lon, o.originAlt + 49.6);
    t.group.matrixAutoUpdate = false; this.applyMatrix();
    t.addEventListener('load-model', (e: any) => {
      this.models++;
      e.scene.traverse((c: any) => { if (c.isMesh && c.material) { const m = c.material as THREE.MeshBasicMaterial; m.toneMapped = false; if (m.color) m.color.copy(this.tint); this.mats.add(m); } });
    });
    t.addEventListener('dispose-model', (e: any) => { e.scene.traverse((c: any) => { if (c.isMesh) this.mats.delete(c.material); }); });
    t.addEventListener('load-error', (e: any) => { if (!this.models) this.error = String((e.error && e.error.message) || e.error || 'Ladefehler'); });
    scene.add(t.group);
    (this.ray as any).firstHitOnly = true;
    this.attrEl = document.createElement('div'); this.attrEl.id = 'gattr'; this.attrEl.textContent = 'Google'; document.body.appendChild(this.attrEl);
  }

  private applyMatrix() {
    const g = this.tiles.group; g.matrix.copy(this.base); g.matrix.elements[13] += this.yOff; g.matrixWorldNeedsUpdate = true; g.updateMatrixWorld(true);
  }

  /** Height of the Google mesh below (x, yFrom, z), or null when nothing is loaded there. */
  heightAt(x: number, z: number, yFrom: number, maxDrop = 8): number | null {
    this.ray.set(new THREE.Vector3(x, yFrom, z), new THREE.Vector3(0, -1, 0)); this.ray.far = maxDrop;
    const hit = this.ray.intersectObject(this.tiles.group, true)[0];
    return hit ? hit.point.y : null;
  }

  /**
   * Shifts the mesh vertically so that the street under the player matches the game's terrain height.
   * Uses the median of several samples so parked cars or kerbs baked into the mesh do not cause jumps.
   */
  private calibrate(px: number, pz: number, ground: (x: number, z: number) => number, dt: number) {
    const d: number[] = [];
    for (const [ox, oz] of [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5], [5, 5], [-5, -5]]) {
      const gy = ground(px + ox, pz + oz), h = this.heightAt(px + ox, pz + oz, gy + 3, 7);
      if (h !== null) d.push(gy - h);
    }
    if (d.length < 3) return;
    d.sort((a, b) => a - b);
    const med = d[d.length >> 1];
    if (!this.calibrated) { this.yOff += med; this.calibrated = true; }
    else this.yOff += Math.max(-0.6, Math.min(0.6, med)) * Math.min(1, dt * 1.5);
    this.applyMatrix();
  }

  update(dt: number, px: number, pz: number, ground: (x: number, z: number) => number, night: number, overcast: number) {
    const t = this.tiles;
    t.setResolutionFromRenderer(this.camera, this.renderer);
    this.camera.updateMatrixWorld(); t.update();
    // day / night / weather tint of the baked photo textures
    const k = 1 - night, dim = 1 - overcast * 0.28;
    const r = (0.07 + 0.93 * k) * dim, g = (0.09 + 0.91 * k) * dim, b = (0.17 + 0.83 * k) * dim;
    if (Math.abs(r - this.tint.r) > 0.004 || Math.abs(b - this.tint.b) > 0.004) { this.tint.setRGB(r, g, b); for (const m of this.mats) (m as THREE.MeshBasicMaterial).color.copy(this.tint); }
    this.calT -= dt;
    if (this.calT <= 0 && this.models > 0) { this.calT = this.calibrated ? 0.5 : 0.25; this.calibrate(px, pz, ground, 0.5); }
    this.attrT -= dt;
    if (this.attrT <= 0) {
      this.attrT = 2;
      const a = t.getAttributions().filter(x => x.type === 'string').map(x => String(x.value)).join(' · ');
      this.attrEl.textContent = 'Google' + (a ? ' · ' + a : '');
    }
  }
}
