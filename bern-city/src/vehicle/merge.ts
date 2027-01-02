// Phones: all parts of a car that stand still against the body while the doors are shut become one mesh per material, and the sun sees one simple stand-in.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LAYER } from '../render/csm';

const MOVES = /^(WHEEL_|HUB_|STEER|PEDAL_|WIPER_|MIRROR_[LR]|SCREEN_|TDOOR_)/, KEEP = /^(mirror|screen|display_dest)$/;
const cache = new Map<string, Map<string, THREE.BufferGeometry>>(), proxies = new Map<string, THREE.BufferGeometry>();
const I8 = (v: number) => Math.max(-127, Math.min(127, Math.round(v * 127)));
function bake(m: THREE.Mesh, to: THREE.Matrix4, names: string[]): THREE.BufferGeometry {
  const s = m.geometry, mat = new THREE.Matrix4().multiplyMatrices(to, m.matrixWorld), nm = new THREE.Matrix3().getNormalMatrix(mat), v = new THREE.Vector3(), g = new THREE.BufferGeometry(), N = s.getAttribute('position').count;
  for (const k of names) {
    const a = s.getAttribute(k);
    if (k === 'position') { const p = new Float32Array(N * 3); for (let i = 0; i < N; i++) v.fromBufferAttribute(a, i).applyMatrix4(mat).toArray(p, i * 3); g.setAttribute(k, new THREE.BufferAttribute(p, 3)); }
    else if (k === 'normal') { const p = new Int8Array(N * 4); for (let i = 0; i < N; i++) { v.fromBufferAttribute(a, i).applyMatrix3(nm).normalize(); p[i * 4] = I8(v.x); p[i * 4 + 1] = I8(v.y); p[i * 4 + 2] = I8(v.z); } g.setAttribute(k, new THREE.BufferAttribute(p, 4, true)); }
    else if (k.startsWith('uv')) { const p = new Float32Array(N * 2); if (a) for (let i = 0; i < N; i++) { p[i * 2] = a.getX(i); p[i * 2 + 1] = a.getY(i); } g.setAttribute(k, new THREE.BufferAttribute(p, 2)); }
    else { const p = new Uint8Array(N * 4); for (let i = 0; i < N; i++) for (let c = 0; c < 4; c++) p[i * 4 + c] = Math.round(255 * (a ? (c < a.itemSize ? a.getComponent(i, c) : 1) : 1)); g.setAttribute(k, new THREE.BufferAttribute(p, 4, true)); }
  }
  const ix = s.index; g.setIndex(ix ? Array.from(ix.array) : Array.from({ length: N }, (_, i) => i)); if (mat.determinant() < 0) { const q = g.index!; for (let i = 0; i < q.count; i += 3) { const t = q.getX(i); q.setX(i, q.getX(i + 2)); q.setX(i + 2, t); } } return g;
}
const moving = (o: THREE.Object3D, root: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p && p !== root; p = p.parent) if (MOVES.test(p.name)) return true; return false; };

/** Merged view of one detail level: `on` shows it instead of the single parts. */
export class MergedLod {
  private out: THREE.Mesh[] = []; private parts: THREE.Mesh[] = []; private state = false;
  /** `wheels`: turning parts are included as well (levels for the distance). `key` names the model; its geometry is shared by all cars. */
  constructor(g: THREE.Group, body: THREE.Object3D, key: string, wheels: boolean) {
    g.updateMatrixWorld(true); const by = new Map<string, THREE.Mesh[]>(); g.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || (!wheels && moving(m, g))) return; const n = (m.material as THREE.Material).name; if (KEEP.test(n)) return; (by.get(n) ?? by.set(n, []).get(n)!).push(m); });
    let geo = cache.get(key); if (!geo) {
      cache.set(key, geo = new Map()); const inv = body.matrixWorld.clone().invert();
      for (const [n, l] of by) { if (l.length < 2) continue; const names = new Set<string>(); for (const m of l) for (const k of Object.keys(m.geometry.attributes)) if (k !== 'tangent') names.add(k); const q = mergeGeometries(l.map((m) => bake(m, inv, [...names]))); if (q) { q.computeBoundingSphere(); geo.set(n, q); } }
    }
    for (const [n, l] of by) { const q = geo.get(n); if (!q) continue; const m = new THREE.Mesh(q, l[0].material); m.name = `merged_${n}`; m.receiveShadow = l[0].receiveShadow; m.castShadow = false; m.renderOrder = l[0].renderOrder; m.layers.mask = 0; body.add(m); this.out.push(m); this.parts.push(...l); }
  }
  show(on: boolean) { if (on === this.state) return; this.state = on; for (const m of this.out) m.layers.mask = on ? 1 << LAYER.MOVING : 0; for (const m of this.parts) m.layers.mask = on ? 0 : 1 << LAYER.MOVING; }
}
/** Plain wheel for the distance: a closed cylinder in the place and size of the modelled one; `full` adds a dark tyre wall and a rim with five spokes. */
export function simpleWheel(m: THREE.Mesh, to: THREE.Matrix4, full: boolean): THREE.BufferGeometry {
  const b = new THREE.Box3().setFromObject(m), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()), R = s.y / 2;
  if (!full) { const g = new THREE.CylinderGeometry(R, R, s.x, 14).rotateZ(Math.PI / 2).translate(c.x, c.y, c.z).applyMatrix4(to); g.deleteAttribute('uv'); g.deleteAttribute('normal'); return g; }
  const P: number[] = [], N: number[] = [], K: number[] = [], B: number[] = [], out = c.x < 0 ? -1 : 1, n = 15, at = (k: number, r: number, x: number) => { const a = k / n * Math.PI * 2; return [c.x + x, c.y + Math.cos(a) * r, c.z + Math.sin(a) * r]; };
  // Every face owns its corners: a shared centre would bleed the light hub over the whole black tyre.
  const quad = (q: number[][], nm: number[][], tone: number, rough: number) => { for (const i of [0, 1, 2, 0, 2, 3]) { P.push(...q[i]); N.push(...nm[i]); K.push(tone, tone, tone, 1); B.push(rough, 0, 0, 1); } };
  const w = s.x / 2, face = [out, 0, 0], F = [face, face, face, face], rad = (k: number) => { const a = k / n * Math.PI * 2; return [0, Math.cos(a), Math.sin(a)]; };
  for (let k = 0; k < n; k++) {
    quad([at(k, R, -w), at(k, R, w), at(k + 1, R, w), at(k + 1, R, -w)], [rad(k), rad(k), rad(k + 1), rad(k + 1)], 0.012, 0.92);
    const ring = (r0: number, r1: number, x: number, t: number, ro: number) => { const q = [at(k, r0, x), at(k, r1, x), at(k + 1, r1, x), at(k + 1, r0, x)]; quad(out > 0 ? q : q.reverse(), F, t, ro); };
    ring(R * 0.70, R, out * w, 0.014, 0.9); ring(R * 0.16, R * 0.70, out * (w - 0.015), k % 3 === 0 ? 0.20 : 0.018, 0.5); ring(0.001, R * 0.16, out * w, 0.12, 0.5);
  }
  const g = new THREE.BufferGeometry(), A = (k: string, v: number[], z: number) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(v), z)); A('position', P, 3); A('normal', N, 3); A('color', K, 4); A('_pbr', B, 4); g.setIndex(Array.from({ length: P.length / 3 }, (_, i) => i)); return g.applyMatrix4(to);
}
/** One mesh from the simplest level, seen only by the shadow map of moving things. */
export function shadowProxy(g: THREE.Group, key: string, root: THREE.Object3D = g): THREE.Mesh {
  let geo = proxies.get(key); if (!geo) { g.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), l: THREE.BufferGeometry[] = []; root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.layers.mask !== 1 << LAYER.CASTER && !/glass|lens|display/.test((m.material as THREE.Material).name)) l.push(/^WHEEL_/.test(m.name) ? simpleWheel(m, inv, false) : bake(m, inv, ['position'])); }); geo = mergeGeometries(l) ?? new THREE.BufferGeometry(); geo.computeBoundingSphere(); proxies.set(key, geo); }
  const m = new THREE.Mesh(geo, PROXY); m.name = 'shadow_proxy'; m.castShadow = true; m.layers.set(LAYER.CASTER); return m;
}
const PROXY = new THREE.MeshBasicMaterial({ name: 'shadow_proxy', colorWrite: false });
