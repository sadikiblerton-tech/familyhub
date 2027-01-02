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

/** Light runs across the strands as two soft bands (Kajiya-Kay, root to tip along v); it follows the direct light that really arrives, so it dies in the shade. */
const HAIR_SHINE = `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{ vec3 p1 = dFdx(vViewPosition), p2 = dFdy(vViewPosition); vec2 a = dFdx(vMapUv), b = dFdy(vMapUv); vec3 T = p2 * a.x - p1 * b.x; float l = length(T);
  if (l > 1e-9) { T /= l; T = normalize(T - normal * dot(T, normal)); vec3 H1 = normalize(directionalLights[0].direction + geometryViewDir); float g = dot(diffuseColor.rgb, vec3(0.333)), j = clamp(g * 14.0, 0.2, 1.6) - 0.6;
    float t1 = dot(normalize(T + normal * (0.10 + 0.16 * j)), H1), t2 = dot(normalize(T - normal * (0.18 - 0.16 * j)), H1); float s1 = pow(max(1.0 - t1 * t1, 0.0), 45.0), s2 = pow(max(1.0 - t2 * t2, 0.0), 14.0);
    vec3 got = reflectedLight.directDiffuse / max(diffuseColor.rgb, vec3(0.004)); reflectedLight.directSpecular += got * (s1 * 0.045 + s2 * 0.022 * vec3(1.0, 0.86, 0.74)) * (0.4 + j + 0.4); } }
#endif`;
/** Strands of hair are a few large triangles; lit by their own normals they look like folded paper. They take most of the roundness of the skull. */
function roundHair(g: THREE.BufferGeometry) {
  if (g.userData.round) return; g.userData.round = true; const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), c = new THREE.Vector3(), q = new THREE.Vector3(), out = new Int8Array(p.count * 4); g.computeBoundingBox(); g.boundingBox!.getCenter(c); c.y -= (g.boundingBox!.max.y - g.boundingBox!.min.y) * 0.35;
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).sub(c).normalize().multiplyScalar(0.85).add(q.fromBufferAttribute(n, i).multiplyScalar(0.15)).normalize(); out[i * 4] = v.x * 127; out[i * 4 + 1] = v.y * 127; out[i * 4 + 2] = v.z * 127; }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 4, true));
}
export function finishMaterials(root: THREE.Object3D, ctx?: GameContext) {
  const seen = new Set<THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh; if (!mesh.isMesh) return; const m = mesh.material as THREE.MeshStandardMaterial; if (m.name === 'hair2') roundHair(mesh.geometry); if (seen.has(m)) return; seen.add(m);
    const patch = (key: string, f: (s: string) => string) => { const prev = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { prev?.call(m, sh, r); sh.fragmentShader = f(sh.fragmentShader); }; m.customProgramCacheKey = () => key; };
    if (m.name === 'cloth') { patch('bern-cloth', (s) => s.replace('#include <alphatest_fragment>', CLOTH + '\n#include <alphatest_fragment>')); m.normalScale.setScalar(1); m.side = THREE.DoubleSide; m.shadowSide = THREE.DoubleSide; ctx?.env.registerWet(m); }
    else if (m.name === 'body') { m.side = THREE.DoubleSide; m.shadowSide = THREE.DoubleSide; ctx?.env.registerWet(m); }
    else if (m.name === 'eyeball') { m.envMapIntensity = 0.6; m.color.setScalar(0.84); }
    else if (m.name === 'hair2') { m.transparent = false; m.alphaTest = 0.35; m.alphaToCoverage = true; m.side = THREE.DoubleSide; m.envMapIntensity = 0.2; m.roughness = 0.95; m.metalness = 0; patch('bern-hair2', (s) => s.replace('#include <lights_fragment_end>', HAIR_SHINE).replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))); }
    else if (m.name === 'skin') { patch('bern-skin', (s) => s.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + SKIN)); m.envMapIntensity = 0.9; }
    else if (m.name === 'hair') { m.transparent = false; m.alphaToCoverage = true; m.side = THREE.DoubleSide; m.envMapIntensity = 0.6; m.roughness = 0.72; m.metalness = 0; m.color.setRGB(1.3, 1.36, 1.42);
      // cards carry the normals of the skull: seen from behind they must not flip, or half of the hair turns black
      patch('bern-hair', (s) => s.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')));
    }
    else if (m.name === 'eye') { m.roughness = 0.06; m.envMapIntensity = 0.7; m.color.setRGB(0.60, 0.555, 0.53);
      // the upper lid and its lashes shade the ball; a bright rim of tears stands on the lower lid
      patch('bern-eye', (s) => s.replace('#include <alphatest_fragment>', '{ float ey = vMapUv.y, ex = vMapUv.x; diffuseColor.rgb *= mix( 0.42, 1.0, smoothstep( 0.665, 0.545, ey ) ) * mix( 0.62, 1.0, smoothstep( 0.30, 0.12, abs( ex - 0.5 ) ) ) * mix( 0.8, 1.0, smoothstep( 0.34, 0.42, ey ) ); }\n#include <alphatest_fragment>')); }
  });
}
