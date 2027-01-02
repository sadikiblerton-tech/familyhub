// Trees, shrubs and hedges (instanced, three levels) and the grass ring around the camera.
import * as THREE from 'three';
import type { GameContext } from '../core/types';
import { U } from './material';
import { LodInstances } from './lod';
import { FADE_GLSL } from './glsl';

const lodV = new THREE.Vector4(30, 95, 5, 900);
const UV: Record<string, THREE.IUniform> = { ...U, uLod: { value: lodV }, uLeaves: { value: null }, uSprites: { value: null } };
const PARS = /* glsl */`
attribute vec4 _data; attribute vec4 aInst; attribute vec3 aAcc; attribute vec3 aTone;
uniform vec4 uLod, uLife, uSeason; uniform vec3 uCam, uWind;
flat varying vec4 vD; flat varying vec4 vI; flat varying float vFade; varying vec2 vUm; varying vec3 vCW; varying vec3 vCN; varying vec2 vSp; flat varying vec3 vAx;
`;
const MOVE = /* glsl */`
#include <begin_vertex>
vec3 io = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz; float kd = floor( _data.y + 0.5 ); vSp = vec2( 0.0 ); vAx = vec3( 0.0, 0.0, 1.0 );
if ( kd > 15.5 ) { // upright sprite turned to the camera
	vec3 toC = ( uCam - io ) * mat3( instanceMatrix ); toC.y = 0.0; toC = normalize( toC ); vSp = vec2( sign( position.x ), position.y > 0.1 ? 1.0 : 0.0 ); transformed = vec3( toC.z, 0.0, - toC.x ) * position.x + vec3( 0.0, position.y, 0.0 ); vec3 wc = uCam - io; wc.y = 0.0; vAx = normalize( wc );
} else {
	vec3 sway = vec3( uWind.x, 0.0, uWind.y ) * uWind.z; float ph = dot( io.xz, vec2( 0.13, 0.17 ) ) + aInst.x * 6.0, h = position.y * 0.1;
	vec3 mv = sway * h * h * 0.10 * ( 0.6 + 0.4 * sin( uLife.w * 1.1 + ph ) + 0.25 * sin( uLife.w * 2.7 + ph * 1.7 ) );
	if ( kd > 13.5 ) { float fl = _data.z / 255.0, p2 = _data.w * 0.0246 + ph; mv += vec3( sin( uLife.w * 3.1 + p2 ), sin( uLife.w * 4.3 + p2 * 1.3 ), cos( uLife.w * 3.7 + p2 ) ) * fl * ( 0.010 + 0.022 * uWind.z ); 
		if ( kd < 14.5 && uSeason.y > fract( _data.w * 0.137 + aInst.x ) + 0.001 ) transformed = vec3( 0.0, -2.0, 0.0 ); } // bare in winter
	transformed += mv * mat3( instanceMatrix );
}
`;
const VERT = /* glsl */`
vD = floor( _data + 0.5 ); vI = aInst; vUm = uv; vec4 cw = modelMatrix * instanceMatrix * vec4( transformed, 1.0 ); vCW = cw.xyz; vCN = normalize( mat3( instanceMatrix ) * objectNormal );
${FADE_GLSL}
#ifdef USE_COLOR_ALPHA
	vColor.rgb *= aTone;
#endif
`;
const FRAG = /* glsl */`
precision highp sampler2DArray;
uniform sampler2DArray uAlb; uniform sampler2D uLeaves, uSprites, uCNoise; uniform vec4 uSeason;
flat varying vec4 vD; flat varying vec4 vI; flat varying float vFade; varying vec2 vUm; varying vec3 vCW; varying vec3 vCN; varying vec2 vSp; flat varying vec3 vAx; float cLeaf;
float ignv() { return fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ); }
// Coverage of a texel: sharp leaf edges near the camera; in the distance, where one pixel holds many leaves, the mean cover (slightly raised) with a fine dither between the samples.
float leafCov( sampler2D t, vec2 uv, float size, inout vec4 c ) { c = texture2D( t, uv ); vec2 d = fwidth( uv ) * size; float lod = log2( max( d.x, d.y ) + 1e-5 ), s = clamp( ( c.a - 0.5 ) / max( fwidth( c.a ), 0.02 ) + 0.5, 0.0, 1.0 ); return mix( s, clamp( c.a * 1.35 + ( ignv() - 0.5 ) * 0.34, 0.0, 1.0 ), smoothstep( 0.6, 2.6, lod ) ); }
`;
const MAP = /* glsl */`
if ( vFade != 0.0 ) { float ign = ignv(); if ( vFade < 0.0 ? ign < - vFade : ign >= vFade ) discard; }
float kind = vD.y, ao = vColor.a; cLeaf = 0.0; vec3 alb; float rough = 0.85;
if ( kind > 13.5 ) {
	vec4 c; float cov; bool sprite = kind > 15.5; float ever = sprite ? step( 0.5, vD.w ) : step( 14.5, kind );
	if ( sprite ) { float winter = step( 0.5, uSeason.y ) * ( 1.0 - ever ); cov = leafCov( uSprites, vUm - vec2( 0.0, 0.5 * winter ), 2048.0, c ); ever = max( ever, winter ); ao = 1.0; } else {
		cov = leafCov( uLeaves, vUm, 2048.0, c );
		// cards seen along their plane would show as green planks
		vec3 fx = dFdx( vViewPosition ), fy = dFdy( vViewPosition ), fn = normalize( cross( fx, fy ) ); cov *= smoothstep( 0.10, 0.34, abs( dot( fn, normalize( vViewPosition ) ) ) );
	}
	// Coverage instead of a hard cut: the multisampled target resolves leaf edges smoothly.
	if ( cov < 0.1 ) discard; diffuseColor.a = cov; alb = c.rgb * vColor.rgb; cLeaf = 1.0; float green = smoothstep( 0.0, 0.012, c.g - c.r * 0.96 );
	float au = uSeason.z * ( 1.0 - ever ) * green; if ( au > 0.0 ) { float k = fract( vI.x * 7.3 ), l = dot( alb, vec3( 0.3, 0.6, 0.1 ) ) * 2.0; vec3 a = k < 0.45 ? vec3( 0.95, 0.60, 0.07 ) : k < 0.75 ? vec3( 0.85, 0.32, 0.05 ) : vec3( 0.55, 0.50, 0.08 ); alb = mix( alb, a * l, au * ( 0.55 + 0.45 * fract( vI.x * 3.1 ) ) ); }
	float lum = dot( alb, vec3( 0.25, 0.65, 0.1 ) ); alb = mix( vec3( lum ) * vec3( 1.0, 1.02, 0.86 ), alb, 0.94 ); alb *= ever > 0.5 ? 1.25 : 1.12;
} else { vec2 u = vUm * vec2( 1.0, -1.0 ) / ( vD.x > 15.5 && vD.x < 16.5 ? 1.5 : 0.9 ); alb = texture( uAlb, vec3( u, vD.x ) ).rgb * vColor.rgb; alb = mix( alb, vec3( 0.07, 0.085, 0.04 ), 0.35 * texture2D( uCNoise, vCW.xy * 0.4 ).g ); }
diffuseColor.rgb = alb * mix( 1.0, ao, 0.5 );
`;
const LIGHT = /* glsl */`
#include <lights_fragment_begin>
if ( cLeaf > 0.5 ) { // light shining through the leaves
	#if NUM_DIR_LIGHTS > 0
		vec3 sl = directionalLights[ 0 ].direction; vec3 sc = vec3( 0.0 );
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) { sc = max( sc, directionalLights[ i ].color ); }
		#pragma unroll_loop_end
		float bk = saturate( 0.25 - dot( geometryNormal, sl ) * 0.75 ) * ( 0.35 + 0.65 * pow( saturate( - dot( geometryViewDir, sl ) ), 3.0 ) );
		#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
			bk *= 0.12 + 0.88 * bernSunShadow();
		#endif
		reflectedLight.directDiffuse += sc * diffuseColor.rgb * vec3( 1.45, 1.25, 0.45 ) * bk * 0.55 * ao;
	#endif
}
`;
function vegMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, alphaTest: 0.01, alphaToCoverage: true });
  // The alpha channel of the target holds the reflectivity of wet ground: coverage must not lower it.
  Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, UV);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + PARS).replace('#include <begin_vertex>', MOVE).replace('#include <project_vertex>', VERT + '#include <project_vertex>');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG).replace('#include <map_fragment>', MAP).replace('#include <color_fragment>', '').replace('#include <alphatest_fragment>', '')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = cLeaf > 0.5 ? 0.7 : 0.9;')
      .replace('#include <normal_fragment_maps>', `vec3 nw = vCN; if ( kind > 15.5 ) { vec2 p = vec2( vSp.x, vSp.y * 2.0 - 1.1 ); vec3 T = vec3( vAx.z, 0.0, - vAx.x ); nw = T * p.x * 1.3 + vec3( 0.0, p.y * 0.8 + 0.35, 0.0 ) + vAx * sqrt( max( 0.08, 1.0 - min( 1.0, dot( p, p ) ) ) ); } normal = normalize( ( viewMatrix * vec4( normalize( nw ), 0.0 ) ).xyz );`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nif ( cLeaf > 0.5 ) { material.specularColor *= 0.35; material.specularColorBlended *= 0.35; material.specularF90 = 0.10; }')
      .replace('#include <lights_fragment_begin>', LIGHT).replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= ao * mix( vec3( 1.0 ), vec3( 1.02, 1.08, 0.86 ), cLeaf ); reflectedLight.indirectSpecular *= ao * ao * 0.6; reflectedLight.directDiffuse *= mix( 1.0, ao, 0.55 );');
  };
  m.customProgramCacheKey = () => 'cityveg'; return m;
}
function vegDepth() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide, alphaTest: 0.01 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, UV);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + PARS).replace('#include <begin_vertex>', MOVE + '\nvD = floor( _data + 0.5 ); vUm = uv; vI = aInst; vFade = 0.0; vCW = io; vCN = io;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uLeaves; flat varying vec4 vD; varying vec2 vUm;').replace('#include <map_fragment>', 'if ( vD.y > 13.5 && texture2D( uLeaves, vUm, -1.0 ).a < 0.42 ) discard;').replace('#include <alphatest_fragment>', '');
  };
  m.customProgramCacheKey = () => 'cityvegdepth'; return m;
}

export class Vegetation {
  group = new THREE.Group(); trees!: LodInstances; grass?: Grass;
  constructor(private ctx: GameContext, private height: (x: number, z: number) => number) { this.group.name = 'vegetation'; }
  async init() {
    const { assets, quality } = this.ctx; const k = quality.key; lodV.set(k === 'performance' ? 19 : k === 'balanced' ? 26 : k === 'high' ? 42 : 60, k === 'performance' ? 60 : k === 'balanced' ? 75 : k === 'high' ? 130 : 180, 7, quality.drawDistance);
    const [leaves, sprites, g, bin, head, mask] = await Promise.all([assets.texture('textures/leaves.webp', { srgb: true }), assets.texture('textures/trees.webp', { srgb: true }), assets.gltf('models/props/veg.glb'), assets.bin('models/props/veg.bin'), assets.json<{ sets: [string, number, number, number][] }>('models/props/veg.json'), readPixels('textures/ground.png')]);
    UV.uLeaves.value = leaves; UV.uSprites.value = sprites; const geo = new Map<string, THREE.BufferGeometry>(); g.scene.updateMatrixWorld(true);
    g.scene.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const n = (m.userData.name as string) || m.name, a = n.match(/^(.*?)@?(\d)$/); if (!a) return; geo.set(`${a[1]}@${a[2]}`, bake(m.geometry, m.matrixWorld)); });
    const mat = vegMaterial(); this.ctx.env.registerWet(mat); const t = this.trees = new LodInstances(lodV); t.farShadow = false; t.shadowDistance = Math.min(quality.shadowDistance, 220); t.build(new Float32Array(bin), head.sets, (n, i) => geo.get(`${n}@${i}`) ?? null, mat, vegDepth()); t.group.traverse((o) => { o.userData.noHeight = true; }); this.group.add(t.group);
    this.grass = new Grass(quality.grass, this.height, mask); this.ctx.env.registerWet(this.grass.mesh.material as THREE.MeshStandardMaterial); this.group.add(this.grass.mesh);
  }
  update(camera: THREE.PerspectiveCamera, now = 0) {
    const w = (this.ctx.env as unknown as { wind?: THREE.Vector2 }).wind, v = UV.uWind.value as THREE.Vector3; if (w) { const l = w.length(); v.set(l ? w.x / l : 1, l ? w.y / l : 0, Math.min(3, l / 4)); }
    this.trees.drawDistance = this.ctx.quality.mobile ? 420 : 900; this.trees.update(camera, now); this.grass?.update(camera, this.ctx.env.snow);
  }
  /** Lawn density 0..1, raised ground offset in metres, building 0/1 from the 0.5 m ground map. */
  ground(x: number, z: number) { return this.grass!.sample(x, z); }
}
export function bake(src: THREE.BufferGeometry, m: THREE.Matrix4) { const g = src.clone(), p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3(), a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(m).toArray(a, i * 3); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.computeBoundingSphere(); return g; }
async function readPixels(url: string) { const b = await createImageBitmap(await (await fetch(new URL(url, document.baseURI))).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = new OffscreenCanvas(b.width, b.height).getContext('2d', { willReadFrequently: true })!; c.drawImage(b, 0, 0); const d = c.getImageData(0, 0, b.width, b.height).data, o = new Uint8Array(b.width * b.height * 3); for (let i = 0, j = 0; i < d.length; i += 4) { o[j++] = d[i]; o[j++] = d[i + 1]; o[j++] = d[i + 2]; } return { w: b.width, h: b.height, d: o }; }

/** Short lawn: clumps of bent blades near the camera, deterministic on a world grid. */
class Grass {
  mesh: THREE.InstancedMesh; private r: number; private step = 0.24; private last = new THREE.Vector3(1e9); private lq = new THREE.Quaternion(); private uR = { value: 10 };
  constructor(q: number, private height: (x: number, z: number) => number, private map: { w: number; h: number; d: Uint8Array }) {
    this.r = 6 + 9 * q; this.uR.value = this.r; const P: number[] = [], C: number[] = [], I: number[] = []; let s = 3; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    for (let b = 0; b < 15; b++) {
      const a = rnd() * 6.283, d = Math.sqrt(rnd()) * 0.17, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.035 + rnd() * 0.055, w = 0.0032 + rnd() * 0.0025, f = rnd() * 6.283, l = h * (0.25 + rnd() * 0.7), fx = Math.cos(f), fz = Math.sin(f), o = P.length / 3, t = 0.75 + rnd() * 0.5;
      const pt = (k: number, sd: number) => { const ww = w * (1 - k * k) * sd; P.push(x + fx * l * k * k - fz * ww, h * k * (1 - 0.18 * k), z + fz * l * k * k + fx * ww); const c = (0.42 + 0.75 * k) * t; C.push(c * (1 + 0.12 * k), c, c * 0.9); };
      pt(0, -1); pt(0, 1); pt(0.55, -1); pt(0.55, 1); pt(1, 0); I.push(o, o + 1, o + 3, o, o + 3, o + 2, o + 2, o + 3, o + 4);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(P.length).fill(0).map((_, i) => +(i % 3 === 1)), 3)); g.setIndex(I);
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, UV, { uR: this.uR });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform sampler2D uLow, uCNoise; uniform vec3 uCam, uWind; uniform vec4 uLife, uSeason; uniform float uR; varying vec3 vG;').replace('#include <begin_vertex>', `#include <begin_vertex>
vec3 io = instanceMatrix[ 3 ].xyz; float d = distance( io.xz, uCam.xz ); transformed.y *= 1.0 - smoothstep( uR * 0.55, uR, d ); transformed.xz += uWind.xy * uWind.z * 0.35 * position.y * ( 0.4 + 0.6 * sin( uLife.w * 2.3 + io.x * 0.7 + io.z * 0.5 ) );
vec2 cu = ( io.xz - vec2( -540.0, -520.0 ) ) / vec2( 1100.0, 1000.0 ); vec3 low = textureLod( uLow, cu, 0.0 ).rgb; float ll = dot( low, vec3( 0.25, 0.6, 0.15 ) ); vec3 a = vec3( 0.115, 0.150, 0.036 ); a *= mix( vec3( 1.0 ), low / max( ll, 0.02 ) * vec3( 0.92, 0.84, 1.05 ), 0.48 ) * clamp( 0.62 + ll * 3.6, 0.72, 1.28 ); float n2 = textureLod( uCNoise, io.xz * 0.061, 0.0 ).r, ng = textureLod( uCNoise, io.xz * 0.007, 0.0 ).g; a *= 0.80 + 0.4 * n2; a = mix( a, a * vec3( 1.35, 1.13, 0.72 ), smoothstep( 0.62, 0.95, ng ) * 0.55 + uSeason.y * 0.35 ); a = mix( vec3( dot( a, vec3( 0.3, 0.6, 0.1 ) ) ), a, 0.84 ) * vec3( 0.90, 0.87, 0.94 ) * 0.82; vG = a * 1.1;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <color_fragment>', 'diffuseColor.rgb = vColor.rgb * vG;').replace('#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz + normal * 0.0 );');
    };
    m.customProgramCacheKey = () => 'citygrass'; const n = Math.ceil((2 * this.r / this.step + 1) ** 2 * 0.8); this.mesh = new THREE.InstancedMesh(g, m, n); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.count = 0; this.mesh.name = 'grass'; this.mesh.userData.noHeight = true;
  }
  sample(x: number, z: number) { const m = this.map, i = Math.min(m.w - 1, Math.max(0, ((x + 540) * 2) | 0)), j = Math.min(m.h - 1, Math.max(0, ((z + 520) * 2) | 0)), o = (j * m.w + i) * 3; return { lawn: m.d[o] / 255, offset: m.d[o + 1] / 2000, building: m.d[o + 2] > 127 }; }
  /** Bilinear lawn share, so that blades follow curved edges instead of the 0.5 m grid. */
  private lawn(x: number, z: number) { const m = this.map, fx = Math.max(0, Math.min(m.w - 1.01, (x + 540) * 2 - 0.5)), fz = Math.max(0, Math.min(m.h - 1.01, (z + 520) * 2 - 0.5)), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, a = (p: number, q: number) => m.d[(q * m.w + p) * 3]; return ((a(i, j) * (1 - u) + a(i + 1, j) * u) * (1 - v) + (a(i, j + 1) * (1 - u) + a(i + 1, j + 1) * u) * v) / 255; }
  /** Bilinear offset of raised ground. */
  offset(x: number, z: number) { const m = this.map, fx = Math.max(0, Math.min(m.w - 1.01, (x + 540) * 2 - 0.5)), fz = Math.max(0, Math.min(m.h - 1.01, (z + 520) * 2 - 0.5)), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, a = (p: number, q: number) => m.d[(q * m.w + p) * 3 + 1]; return ((a(i, j) * (1 - u) + a(i + 1, j) * u) * (1 - v) + (a(i, j + 1) * (1 - u) + a(i + 1, j + 1) * u) * v) / 2000; }
  update(cam: THREE.PerspectiveCamera, snow: number) {
    const p = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld), q = new THREE.Quaternion().setFromRotationMatrix(cam.matrixWorld); if (p.distanceToSquared(this.last) < 0.6 && Math.abs(q.dot(this.lq)) > 0.995) return; this.last.copy(p); this.lq.copy(q);
    const hg = p.y - this.height(p.x, p.z); if (hg > 7 || snow > 0.6) { this.mesh.count = 0; this.mesh.visible = false; return; }
    const d = new THREE.Vector3(0, 0, -1).applyQuaternion(q), fl = Math.hypot(d.x, d.z) || 1, fx = d.x / fl, fz = d.z / fl, half = THREE.MathUtils.degToRad(cam.fov) / 2, cw = Math.cos(Math.min(1.5, Math.atan(Math.tan(half) * cam.aspect) + 0.35)), st = this.step, R = this.r, a = this.mesh.instanceMatrix.array as Float32Array; let n = 0; const max = a.length / 16;
    for (let j = Math.floor((p.z - R) / st); j < (p.z + R) / st; j++) for (let i = Math.floor((p.x - R) / st); i < (p.x + R) / st && n < max; i++) {
      const h = Math.abs(Math.sin(i * 127.1 + j * 311.7) * 43758.5453), h1 = h - Math.floor(h), h2 = h * 7.13 - Math.floor(h * 7.13), x = (i + h1) * st, z = (j + h2) * st, dx = x - p.x, dz = z - p.z, D = Math.hypot(dx, dz); if (D > R || (D > 1.2 && d.y > -0.8 && (dx * fx + dz * fz) / D < cw)) continue;
      if (this.lawn(x, z) < 0.42 + 0.4 * h2) continue;
      const an = h1 * 40, k = 0.75 + h2 * 0.6, o = n++ * 16, c = Math.cos(an) * k, sn = Math.sin(an) * k; a[o] = c; a[o + 1] = 0; a[o + 2] = -sn; a[o + 3] = 0; a[o + 4] = 0; a[o + 5] = k * (1 - snow); a[o + 6] = 0; a[o + 7] = 0; a[o + 8] = sn; a[o + 9] = 0; a[o + 10] = c; a[o + 11] = 0; a[o + 12] = x; a[o + 13] = this.height(x, z) + this.offset(x, z) - 0.006; a[o + 14] = z; a[o + 15] = 1;
    }
    this.mesh.count = n; this.mesh.visible = n > 0; const m = this.mesh.instanceMatrix; m.clearUpdateRanges(); m.addUpdateRange(0, n * 16); m.needsUpdate = true;
  }
}
