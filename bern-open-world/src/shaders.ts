// Shared weather uniforms and a material patch that makes surfaces react to rain and snow.
import * as THREE from 'three';

export const ENV = {
  uWet: { value: 0 }, uSnow: { value: 0 }, uTime: { value: 0 }, uDetail: { value: null as THREE.Texture | null },
};

export interface PatchOpt { detail?: boolean; puddles?: boolean; snow?: number; wet?: number }

export function patchSurface<T extends THREE.MeshStandardMaterial>(mat: T, o: PatchOpt = {}): T {
  const snow = (o.snow ?? 1).toFixed(2), wet = (o.wet ?? 1).toFixed(2);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWet = ENV.uWet; sh.uniforms.uSnow = ENV.uSnow; sh.uniforms.uDetail = ENV.uDetail;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvWNrm = mat3(modelMatrix) * objectNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWPos; varying vec3 vWNrm;
uniform float uWet; uniform float uSnow; uniform sampler2D uDetail;
float bHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float bNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(bHash(i), bHash(i+vec2(1,0)), f.x), mix(bHash(i+vec2(0,1)), bHash(i+vec2(1,1)), f.x), f.y); }
float bUp; float bPud; float bSnow;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
bUp = smoothstep(0.5, 0.88, normalize(vWNrm).y);
${o.detail ? 'diffuseColor.rgb *= texture2D(uDetail, vWPos.xz * 0.23).rgb * texture2D(uDetail, vWPos.xz * 0.031).rgb * 4.0;' : ''}
bPud = ${o.puddles ? 'smoothstep(0.52, 0.7, bNoise(vWPos.xz * 0.45) * 0.7 + bNoise(vWPos.xz * 0.11) * 0.45) * smoothstep(0.35, 0.9, uWet) * bUp' : '0.0'};
float bWet = clamp(uWet * ${wet}, 0.0, 1.0) * (0.35 + 0.65 * bUp);
diffuseColor.rgb *= mix(1.0, 0.58, bWet);
diffuseColor.rgb *= mix(1.0, 0.72, bPud);
bSnow = clamp(uSnow * ${snow} * 1.6 - bNoise(vWPos.xz * 0.6) * 0.6, 0.0, 1.0) * bUp;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.90, 0.93, 0.97), bSnow);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.32, bWet * 0.85);
roughnessFactor = mix(roughnessFactor, 0.03, bPud);
roughnessFactor = mix(roughnessFactor, 0.75, bSnow);`);
  };
  mat.customProgramCacheKey = () => `surf_${o.detail ? 1 : 0}${o.puddles ? 1 : 0}_${snow}_${wet}`;
  return mat;
}
