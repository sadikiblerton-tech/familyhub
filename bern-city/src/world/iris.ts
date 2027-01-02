// Irises in the bed behind the wooden rail of the water play: fans of sword leaves, some with violet flowers. One draw call.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const RAIL = [[-33.35, -86.3], [-34.0, -90.6], [-34.65, -94.9], [-35.0, -98.8]];
function random(seed: number) { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

function part(pos: number[], col: THREE.Color[], ix: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col.flatMap((c) => [c.r, c.g, c.b]), 3)); g.setIndex(ix); g.computeVertexNormals();
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) { const v = new THREE.Vector3(n.getX(i) * 0.5, 0.8, n.getZ(i) * 0.5).normalize(); n.setXYZ(i, v.x, v.y, v.z); } return g;
}
/** One plant: leaves folded along the middle rib, bent outwards in the upper third. */
function plant(r: () => number, flowers: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [], root = new THREE.Color('#5d6b35'), tip = new THREE.Color('#6f8f4a');
  for (let i = 0; i < 9; i++) {
    const a = r() * 6.283, h = 0.45 + r() * 0.38, w = 0.014 + r() * 0.009, out = 0.05 + r() * 0.2, x0 = (r() - 0.5) * 0.14, z0 = (r() - 0.5) * 0.14, dx = Math.cos(a), dz = Math.sin(a), p: number[] = [], c: THREE.Color[] = [], ix: number[] = [], N = 4;
    for (let k = 0; k <= N; k++) { const t = k / N, b = out * t * t * (1 + 0.8 * t), y = h * (t - 0.12 * t * t * t * (out / 0.2)) - 0.03, ww = w * (1 - t ** 3 * 0.96), cx = x0 + dx * b, cz = z0 + dz * b, q = root.clone().lerp(tip, Math.min(1, t * 1.6)).multiplyScalar(0.8 + r() * 0.1); p.push(cx - dz * ww, y, cz + dx * ww, cx + dx * ww * 0.5, y, cz + dz * ww * 0.5, cx + dz * ww, y, cz - dx * ww); c.push(q, q.clone().multiplyScalar(0.8), q); if (k) { const o = k * 3; ix.push(o - 3, o - 2, o, o - 2, o + 1, o, o - 2, o - 1, o + 1, o - 1, o + 2, o + 1); } }
    parts.push(part(p, c, ix));
  }
  for (let f = 0; f < flowers; f++) {
    const a = r() * 6.283, h = 0.66 + r() * 0.24, x = Math.cos(a) * 0.05, z = Math.sin(a) * 0.05, g = new THREE.Color('#6b8446'), v = new THREE.Color('#5b47a8'), l = new THREE.Color('#8878cf'), y = new THREE.Color('#d9b23c'); parts.push(part([x - 0.005, 0, z, x + 0.005, 0, z, x, 0, z + 0.008, x - 0.004, h, z, x + 0.004, h, z, x, h, z + 0.006], Array(6).fill(g), [0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4, 2, 0, 3, 2, 3, 5]));
    for (let k = 0; k < 6; k++) { const up = k % 2, b = a + k * 1.0472, cx = Math.cos(b), cz = Math.sin(b), s = up ? 0.022 : 0.03, P: number[][] = up ? [[0.006, 0], [0.028, 0.035], [0.022, 0.075], [0.004, 0.092]] : [[0.006, 0.006], [0.042, 0.016], [0.07, -0.016], [0.076, -0.05]], W = [0.3, 1, 1, 0.35], p: number[] = [], c: THREE.Color[] = [], ix: number[] = []; P.forEach(([o, q], i) => { const w = s * W[i]; p.push(x + cx * o - cz * w, h + q, z + cz * o + cx * w, x + cx * o + cz * w, h + q, z + cz * o - cx * w); const t = up ? l : i < 1 ? y : v; c.push(t, t); if (i) { const j = i * 2; ix.push(j - 2, j - 1, j, j - 1, j + 1, j); } }); parts.push(part(p, c, ix)); }
  }
  const g = mergeGeometries(parts); parts.forEach((x) => x.dispose()); return g;
}
/** `ground` gives the height of the terrain. */
export function irisBed(ground: (x: number, z: number) => number): THREE.Group {
  const r = random(71), G = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.62 }), M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0); G.name = 'irises';
  for (const [flowers, n] of [[0, 150], [2, 70]]) {
    const m = new THREE.InstancedMesh(plant(r, flowers), mat, n), c = new THREE.Color();
    for (let i = 0; i < n; i++) { const t = r() * 2.999, k = Math.floor(t), f = t - k, x = RAIL[k][0] + (RAIL[k + 1][0] - RAIL[k][0]) * f - 0.3 - 2.3 * r() ** 1.2, z = RAIL[k][1] + (RAIL[k + 1][1] - RAIL[k][1]) * f, e = 0.8 + r() * 0.45; M.compose(new THREE.Vector3(x, ground(x, z), z), q.setFromAxisAngle(up, r() * 6.283), s.setScalar(e)); m.setMatrixAt(i, M); m.setColorAt(i, c.setScalar(0.85 + r() * 0.3)); }
    m.receiveShadow = true; m.castShadow = false; m.computeBoundingSphere(); m.name = 'iris' + flowers; G.add(m);
  }
  return G;
}
