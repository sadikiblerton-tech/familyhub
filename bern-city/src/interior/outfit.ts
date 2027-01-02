// Recolours the clothing of the player for the chosen outfit. The cut stays the same; jacket, trousers and shoes get new dyes.
import * as THREE from 'three';

export interface Dye { top: string; bottom: string; shoes: string; /** Laces and soles as well: slippers. */ plain?: boolean }
const u = { uDye: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] } };
const done = new WeakSet<object>();

/** Marks the garments of the one-piece clothing mesh: connected parts are told apart by their height in the bind pose. 0 stays as it is, 1 top, 2 trousers, 3 shoe uppers, 4 soles and laces. */
function mark(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position'), ix = g.index!, par = new Int32Array(p.count).map((_, i) => i), f = (a: number) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; }, seen = new Map<string, number>();
  for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`, o = seen.get(k); if (o === undefined) seen.set(k, i); else par[f(i)] = f(o); }
  for (let i = 0; i < ix.count; i += 3) { const a = f(ix.getX(i)); par[f(ix.getX(i + 1))] = a; par[f(ix.getX(i + 2))] = f(a); }
  const lo = new Map<number, number>(), hi = new Map<number, number>(); for (let i = 0; i < p.count; i++) { const r = f(i), y = p.getY(i); lo.set(r, Math.min(lo.get(r) ?? 9, y)); hi.set(r, Math.max(hi.get(r) ?? -9, y)); }
  const a = new Float32Array(p.count); for (let i = 0; i < p.count; i++) { const r = f(i), l = lo.get(r)!, h = hi.get(r)!; a[i] = h > 1.4 && l < 1.15 ? 1 : h > 0.9 && l < 0.3 ? 2 : h < 0.16 && h > 0.095 && l < 0.04 ? 3 : h < 0.16 ? 4 : 0; } g.setAttribute('garment', new THREE.BufferAttribute(a, 1));
}

export function dress(root: THREE.Object3D, dye: Dye | null) {
  root.traverse((o) => {
    const m = o as THREE.Mesh, mat = m.material as THREE.MeshStandardMaterial; if (!m.isMesh || mat?.name !== 'cloth' || !m.geometry.index) return; if (!done.has(m.geometry)) { done.add(m.geometry); mark(m.geometry); }
    if (done.has(mat)) return; done.add(mat); const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey.call(mat);
    mat.onBeforeCompile = (s, r) => { prev?.call(mat, s, r); s.uniforms.uDye = u.uDye; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float garment; varying float vGarment;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvGarment = garment;');
      // the texture keeps its weave, seams and wear relative to the local mean colour
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGarment; uniform vec4 uDye[5];').replace('#include <map_fragment>', '#include <map_fragment>\n{ vec4 dye = uDye[int(vGarment + 0.5)]; if (dye.a > 0.5) { const vec3 L = vec3(0.2126, 0.7152, 0.0722); float a = dot(textureLod(map, vMapUv, 4.5).rgb, L), d = dot(texture2D(map, vMapUv).rgb, L); diffuseColor.rgb = diffuse * dye.rgb * mix(clamp(d / max(a, 0.004), 0.45, 1.7), 1.0, dye.a > 1.5 ? 0.7 : 0.0); } }'); };
    mat.customProgramCacheKey = () => key + '-dye'; mat.needsUpdate = true;
  });
  const c = new THREE.Color(); [null, dye?.top, dye?.bottom, dye?.shoes, dye?.plain ? dye.shoes : null].forEach((h, i) => { if (h) { c.set(h); u.uDye.value[i].set(c.r, c.g, c.b, dye?.plain ? 2 : 1); } else u.uDye.value[i].set(0, 0, 0, 0); });
}
