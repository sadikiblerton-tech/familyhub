// Recolours the clothing of the player for the chosen outfit. The cut stays the same; jacket, trousers and shoes get new dyes.
import * as THREE from 'three';

export interface Dye { top: string; bottom: string; shoes: string; /** One fabric, shirt as well: pyjamas. */ plain?: boolean }
const u = { uDye: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] } };
const done = new WeakSet<object>();

/** The blue channel of the roughness picture tells the garments apart (tools/character/rocketbox.py, regions): 0 skin, 1/4 jacket, 1/2 trousers, 3/4 shoes, 1 shirt. */
export function dress(root: THREE.Object3D, dye: Dye | null) {
  root.traverse((o) => {
    const m = o as THREE.Mesh, mat = m.material as THREE.MeshStandardMaterial; if (!m.isMesh || mat?.name !== 'body' || !mat.roughnessMap || done.has(mat)) return;
    done.add(mat); const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey.call(mat);
    mat.onBeforeCompile = (s, r) => { prev?.call(mat, s, r); s.uniforms.uDye = u.uDye;
      // the texture keeps its weave, seams and wear relative to the local mean colour
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uDye[5];').replace('#include <map_fragment>', '#include <map_fragment>\n{ float part = texture2D(roughnessMap, vRoughnessMapUv).b * 4.0; int id = int(part + 0.5); vec4 dye = uDye[id]; if (dye.a > 0.5 && id > 0) { const vec3 L = vec3(0.2126, 0.7152, 0.0722); float a = dot(textureLod(map, vMapUv, 4.5).rgb, L), d = dot(texture2D(map, vMapUv).rgb, L); diffuseColor.rgb = diffuse * dye.rgb * mix(clamp(d / max(a, 0.004), 0.45, 1.7), 1.0, dye.a > 1.5 ? 0.7 : 0.0); } }'); };
    mat.customProgramCacheKey = () => key + '-dye'; mat.needsUpdate = true;
  });
  const c = new THREE.Color(); [null, dye?.top, dye?.bottom, dye?.shoes, dye?.plain ? dye.top : null].forEach((h, i) => { if (h) { c.set(h); u.uDye.value[i].set(c.r, c.g, c.b, dye?.plain ? 2 : 1); } else u.uDye.value[i].set(0, 0, 0, 0); });
}
