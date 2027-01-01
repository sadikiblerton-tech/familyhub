// Material finishing: woven micro structure on cloth, soft light transport on skin, hair without hard alpha edges, clear cornea.
import * as THREE from 'three';
import type { GameContext } from '../core/types';

const CLOTH = /* glsl */`
#ifdef USE_MAP
{ // thread relief below the texel size of the atlas, fades with distance
  vec2 th = vMapUv * 1150.0; float fw = max(fwidth(th.x), fwidth(th.y)), k = 1.0 - smoothstep(0.25, 0.9, fw);
  if (k > 0.01) { vec2 s = sin(th * 6.2831853); float w = s.x * s.y; diffuseColor.rgb *= 1.0 + 0.10 * k * w; }
}
#endif`;
const SKIN = /* glsl */`
{ // light bleeding through skin: the terminator turns warm instead of grey
  float l = dot(reflectedLight.directDiffuse, vec3(0.3333)), a = max(dot(diffuseColor.rgb, vec3(0.3333)) , 0.05), e = l / (a + l);
  reflectedLight.directDiffuse *= mix(vec3(1.18, 0.96, 0.88), vec3(1.0), smoothstep(0.02, 0.55, e));
}`;

export function finishMaterials(root: THREE.Object3D, ctx?: GameContext) {
  const seen = new Set<THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh; if (!mesh.isMesh) return; const m = mesh.material as THREE.MeshStandardMaterial; if (seen.has(m)) return; seen.add(m);
    const patch = (key: string, f: (s: string) => string) => { const prev = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { prev?.call(m, sh, r); sh.fragmentShader = f(sh.fragmentShader); }; m.customProgramCacheKey = () => key; };
    if (m.name === 'cloth') { patch('bern-cloth', (s) => s.replace('#include <alphatest_fragment>', CLOTH + '\n#include <alphatest_fragment>')); m.normalScale.setScalar(1); m.side = THREE.DoubleSide; m.shadowSide = THREE.DoubleSide; ctx?.env.registerWet(m); }
    else if (m.name === 'skin') { patch('bern-skin', (s) => s.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + SKIN)); m.envMapIntensity = 0.9; }
    else if (m.name === 'hair') { m.transparent = false; m.alphaToCoverage = true; m.side = THREE.DoubleSide; m.envMapIntensity = 0.8; m.roughness = 0.55; m.color.setRGB(1.45, 1.55, 1.65);
      // cards carry the normals of the skull: seen from behind they must not flip, or half of the hair turns black
      patch('bern-hair', (s) => s.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')));
    }
    else if (m.name === 'eye') { m.roughness = 0.06; m.envMapIntensity = 0.7; m.color.setRGB(0.60, 0.555, 0.53); }
  });
}
