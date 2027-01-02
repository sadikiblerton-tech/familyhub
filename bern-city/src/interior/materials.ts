// Materials of the interior: baked light (sky, morning sun, lamps) from lightmaps or vertices, plus room reflections.
// The bakes are unit responses, so time of day, weather and light switches only change a few shared uniforms.
import * as THREE from 'three';
import type { IAssets } from '../core/types';

export const ROOMS = ['bed', 'living', 'kitchen', 'bath', 'office', 'hall', 'core', 'garage', 'lift', 'ext'] as const;
export type Room = typeof ROOMS[number];
const TEX: Record<string, number> = { floor_oak: 1, oak: 0.8, plaster: 0.7, linen: 0.9, knit: 1, rug: 1, tile_floor: 0.8, tile_wall: 1, terrazzo: 0.5, concrete: 0.9, epoxy: 0.6, ramp: 1, steel: 0.4, leather: 1, stone: 0.3 };

/** Shared by all interior materials. */
export const U = {
  uSkyE: { value: new THREE.Color(1, 1, 1) }, uSunE: { value: new THREE.Color(0, 0, 0) }, uFill: { value: new THREE.Color(0, 0, 0) }, uLamp: { value: new Float32Array(16) }, uEmit: { value: new Float32Array(17) },
  uLm0a: { value: null as THREE.Texture | null }, uLm0b: { value: null as THREE.Texture | null }, uLm0c: { value: null as THREE.Texture | null },
  uLm1a: { value: null as THREE.Texture | null }, uLm1b: { value: null as THREE.Texture | null }, uLm1c: { value: null as THREE.Texture | null },
  uRot: { value: new THREE.Matrix3() }, uOrg: { value: new THREE.Vector3() },
};
/** Reflection probe and its room box (building frame), one set per zone. */
export interface ProbeSet { uBoxMin: { value: THREE.Vector3 }; uBoxMax: { value: THREE.Vector3 }; uProbe: { value: THREE.Vector3 }; uHasProbe: { value: number } }
export const probeSet = (): ProbeSet => ({ uBoxMin: { value: new THREE.Vector3(-1, -1, -1) }, uBoxMax: { value: new THREE.Vector3(1, 1, 1) }, uProbe: { value: new THREE.Vector3() }, uHasProbe: { value: 0 } });

// encoding range of the lightmaps (SC in tools/interior/lm.py); the lamp value is relative to the factor 4 in uLamp
const LMS = [{ value: new THREE.Vector3(0.25, 0.4, 0.5) }, { value: new THREE.Vector3(1, 0.4, 1) }];
const VERT = /* glsl */`
attribute vec4 _tint; attribute vec4 _pbr;
uniform float uLamp[ 16 ]; uniform float uEmit[ 17 ];
varying vec3 vTint; varying vec3 vPbr; varying float vLampK; varying vec3 vWp;
#ifdef INT_LM
	attribute vec2 uv1; varying vec2 vLm;
#else
	attribute vec4 _lit; attribute vec4 _litb; varying vec3 vSky; varying vec3 vSun; varying vec3 vLampL;
#endif
`;
const VERT_MAIN = /* glsl */`
vTint = _tint.rgb * _tint.rgb; vPbr = vec3( _pbr.rg, uEmit[ int( _pbr.b * 255.0 / 8.0 + 0.5 ) ] ); vLampK = uLamp[ int( _pbr.a * 255.0 / 16.0 + 0.5 ) ];
vWp = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
#ifdef INT_LM
	vLm = uv1;
#else
	vSky = _lit.rgb * _lit.rgb; vSun = vec3( _lit.a, _litb.rg ); vSun *= vSun; vLampL = vec3( _litb.ba, _tint.a ); vLampL *= vLampL;
#endif
`;
const FRAG = /* glsl */`
uniform vec3 uSkyE; uniform vec3 uSunE; uniform vec3 uFill; uniform mat3 uRot; uniform vec3 uOrg; uniform vec3 uBoxMin; uniform vec3 uBoxMax; uniform vec3 uProbe; uniform float uHasProbe;
varying vec3 vTint; varying vec3 vPbr; varying float vLampK; varying vec3 vWp;
#ifdef INT_LM
	varying vec2 vLm; uniform sampler2D uLmA; uniform sampler2D uLmB; uniform sampler2D uLmC; uniform vec3 uLmS;
#else
	varying vec3 vSky; varying vec3 vSun; varying vec3 vLampL;
#endif
vec3 intLight() {
	#ifdef INT_LM
		vec3 a = texture2D( uLmA, vLm ).rgb, b = texture2D( uLmB, vLm ).rgb, c = texture2D( uLmC, vLm ).rgb; a *= a * uLmS.x; b *= b * uLmS.y; c *= c * uLmS.z;
	#else
		vec3 a = vSky, b = vSun, c = vLampL;
	#endif
	// enclosed faces (inside of lamp shades) were baked black: a part of the mean light of the room reaches them
	float baked = dot( a + b + c, vec3( 1.0 ) ); return a * uSkyE + b * uSunE + c * vLampK + uFill * ( 1.0 - smoothstep( 0.0, 0.003, baked ) );
}
`;
// Replaces the sky based ambient light: irradiance from the bake, reflections from the room probe scaled to the local light level.
const MAPS = /* glsl */`
vec3 inE = intLight();
#if defined( RE_IndirectDiffuse )
	irradiance += inE;
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
{
	vec3 wn = inverseTransformDirection( normal, viewMatrix ), wv = normalize( vWp - cameraPosition ), rd = reflect( wv, wn );
	rd = normalize( mix( rd, wn, material.roughness * material.roughness ) );
	vec3 sd = rd;
	if ( uHasProbe > 0.5 ) {
		vec3 lp = uRot * ( vWp - uOrg ), ld = uRot * rd;
		vec3 t1 = ( uBoxMax - lp ) / ld, t2 = ( uBoxMin - lp ) / ld, tm = max( t1, t2 ); float t = min( min( tm.x, tm.y ), tm.z );
		if ( t > 0.0 && t < 30.0 ) sd = normalize( ( lp + ld * t - uProbe ) * uRot );
	}
	vec3 rl = textureLod( envMap, envMapRotation * sd, roughnessToMip( material.roughness ) ).rgb; float ref = PI * dot( textureLod( envMap, envMapRotation * wn, ENVMAP_MAX_LOD ).rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
	#ifdef INT_CABIN // the picture of a cabin with open doors holds patches of blue sky, which metal showed as ink spots
		rl = mix( vec3( dot( rl, vec3( 0.2126, 0.7152, 0.0722 ) ) ), rl, 0.15 );
	#endif
	float k = clamp( dot( inE, vec3( 0.2126, 0.7152, 0.0722 ) ) / max( ref, 1e-3 ), 0.0, mix( 1.25, 2.0, material.roughness ) );
	radiance += rl * mix( k, min( 1.0, k * 1.6 ), 1.0 - material.roughness );
}
#endif
`;

/** Textures of the parts that are seen from the street. */
const OUTSIDE = /^(concrete|ramp|plaster)_|^lm1$/;
function stand(k: string): THREE.DataTexture {
  const c = k === 'lm' ? [110, 110, 110] : k.endsWith('_n') ? [128, 128, 255] : k.endsWith('_o') ? [255, 170, 0] : [150, 145, 138]; const t = new THREE.DataTexture(new Uint8Array([...c, 255]), 1, 1); if (/_c$|^print/.test(k)) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t;
}
/** Zones without any opening to the sky. */
const NO_SUN = new Set(['garage', 'lift', 'base']);
export class InteriorMaterials {
  private cache = new Map<string, THREE.Material>(); private tex = new Map<string, THREE.Texture>();
  constructor(private assets: IAssets, private base = 'models/interior/') {}
  /** `part` outside: only what can be seen from the street, neutral stand-ins for the rest. `part` rest: everything else. */
  async load(part: 'outside' | 'rest' | 'all', progress?: (f: number) => void) {
    const jobs: Promise<void>[] = []; let n = 0; const first = (k: string) => part === 'all' || (part === 'outside') === OUTSIDE.test(k);
    const add = (k: string, file: string, srgb: boolean, repeat: boolean) => { if (!first(k)) { if (part === 'outside') this.tex.set(k, stand(k)); return; } jobs.push(this.assets.texture(this.base + file, { srgb, repeat }).then((t) => { this.swap(k, t); progress?.(++n / jobs.length); })); };
    for (const k of Object.keys(TEX)) { add(k + '_c', `tex/${k}_c.ktx2`, true, true); add(k + '_n', `tex/${k}_n.ktx2`, false, true); add(k + '_o', `tex/${k}_o.ktx2`, false, true); }
    add('print', 'tex/print_c.ktx2', true, false);
    for (const g of [0, 1]) for (const [s, l] of [['a', 'sky'], ['b', 'sun'], ['c', 'lamp']]) if (!first(`lm${g}`)) { if (part === 'outside') (U as unknown as Record<string, { value: unknown }>)[`uLm${g}${s}`].value = stand('lm'); } else jobs.push(this.assets.texture(`${this.base}lm${g}_${l}.webp`).then((t) => { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.anisotropy = 1; t.needsUpdate = true; (U as unknown as Record<string, { value: unknown }>)[`uLm${g}${s}`].value = t; }));
    await Promise.all(jobs);
  }
  /** Replaces a stand-in in all materials that already use it. */
  private swap(k: string, t: THREE.Texture) {
    const old = this.tex.get(k); this.tex.set(k, t); if (!old || old === t) return;
    for (const m of this.cache.values()) { const s = m as unknown as Record<string, unknown>; for (const f of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (s[f] === old) { s[f] = t; m.needsUpdate = true; } }
  }
  texture(k: string) { return this.tex.get(k); }
  /** Material for a GLB material name such as `oak` or `lm0_plaster`; `zone` separates the reflection probes. */
  get(name: string, zone: string, probe: ProbeSet): THREE.Material {
    const key = zone + '|' + name; let m = this.cache.get(key); if (m) return m;
    const lm = /^lm([01])_(.*)$/.exec(name), kind = lm ? lm[2] : name; m = this.make(kind, lm ? +lm[1] : -1, probe, zone); m.name = name; this.cache.set(key, m); return m;
  }
  /** All lit materials of a zone, used to assign the probe texture. */
  of(zone: string) { return [...this.cache].filter(([k]) => k.startsWith(zone + '|')).map(([, m]) => m as THREE.MeshStandardMaterial); }

  /** Without planar mirrors (phone level) a mirror would show black; brushed steel is shown instead. */
  flatMirrors = false;
  private make(kind: string, atlas: number, probe: ProbeSet, zone: string): THREE.Material {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0 }); m.shadowSide = THREE.DoubleSide; const s = TEX[kind];
    if (s !== undefined) { m.map = this.tex.get(kind + '_c') ?? null; m.normalMap = this.tex.get(kind + '_n') ?? null; m.normalScale.setScalar(s); m.roughnessMap = m.metalnessMap = this.tex.get(kind + '_o') ?? null; m.roughness = m.metalness = 1; }
    if (kind === 'print' || kind === 'decal') m.map = this.tex.get('print') ?? null;
    if (kind === 'leaf') { m.side = THREE.DoubleSide; }
    if (kind === 'sheer') { m.side = THREE.DoubleSide; m.transparent = true; m.depthWrite = false; }
    if (kind === 'glass') { m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; }
    if (kind === 'frost') { m.transparent = true; m.opacity = 0.72; }
    if (kind === 'decal') { m.transparent = true; m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; }
    const plain = s === undefined; if (atlas >= 0) m.defines = { ...m.defines, INT_LM: '' }; if (zone === 'lift') m.defines = { ...m.defines, INT_CABIN: '' };
    const lms = atlas === 0 ? { uLmS: LMS[0], uLmA: U.uLm0a, uLmB: U.uLm0b, uLmC: U.uLm0c } : atlas === 1 ? { uLmS: LMS[1], uLmA: U.uLm1a, uLmB: U.uLm1b, uLmC: U.uLm1c } : {};
    m.customProgramCacheKey = () => `int:${kind === 'print' || kind === 'decal' || kind === 'emit' || kind === 'glass' || kind === 'sheer' || kind === 'mirror' || kind === 'leaf' ? kind : plain ? 'plain' : 'tex'}:${atlas >= 0}:${NO_SUN.has(zone)}:${zone === 'lift'}`;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uSkyE: U.uSkyE, uSunE: U.uSunE, uFill: U.uFill, uLamp: U.uLamp, uEmit: U.uEmit, uRot: U.uRot, uOrg: U.uOrg }, lms, probe);
      // With several samples per pixel, values at the rim of a triangle would be taken beside it: on narrow chamfers that gave white and blue dots.
      sh.vertexShader = '#undef varying\n#define varying centroid out\n' + sh.vertexShader; sh.fragmentShader = '#undef varying\n#define varying centroid in\n' + sh.fragmentShader;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VERT).replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_MAIN);
      let f = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG).replace('#include <lights_fragment_maps>', MAPS);
      let col = kind === 'emit' ? 'totalEmissiveRadiance += vTint * vPbr.z; diffuseColor.rgb = vTint * 0.8;' : 'diffuseColor.rgb *= vTint;';
      if (kind === 'print') col += ' if ( vPbr.z > 0.0 ) { totalEmissiveRadiance += diffuseColor.rgb * vPbr.z; diffuseColor.rgb *= 0.05; }';
      if (kind === 'decal') col = 'diffuseColor.a *= smoothstep( 0.3, 0.6, diffuseColor.r ); diffuseColor.rgb = vTint * 0.8;';
      if (kind === 'mirror') col = this.flatMirrors ? 'diffuseColor.rgb = vec3( 0.50, 0.515, 0.52 );' : 'diffuseColor.rgb = vec3( 0.86, 0.88, 0.88 );';
      if (kind === 'glass') col = 'diffuseColor.rgb = vec3( 0.0 );';
      if (kind === 'sheer') col += ' { vec3 vd = normalize( vViewPosition ); float c = abs( dot( vd, normalize( vNormal ) ) ); diffuseColor.a = mix( 0.94, 0.62, c ); }';
      f = f.replace('#include <map_fragment>', '#include <map_fragment>\n' + col);
      if (plain) f = f.replace('#include <roughnessmap_fragment>', `float roughnessFactor = ${kind === 'mirror' ? (this.flatMirrors ? '0.38' : '0.02') : 'vPbr.x'};`).replace('#include <metalnessmap_fragment>', `float metalnessFactor = ${kind === 'mirror' ? (this.flatMirrors ? '0.25' : '1.0') : 'vPbr.y'};`);
      if (NO_SUN.has(zone)) f = f.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('directLight.color *= bernSunShadow();', 'directLight.color *= 0.0;'));
      if (kind === 'sheer' || kind === 'leaf') f = f.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
	#if NUM_DIR_LIGHTS > 0 && defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	{ // light that passes through the thin surface
		float back = max( 0.0, - dot( normal, directionalLights[ 0 ].direction ) ); if ( back > 0.0 && receiveShadow ) reflectedLight.directDiffuse += directionalLights[ 0 ].color * bernSunShadow() * back * diffuseColor.rgb * ${kind === 'sheer' ? '0.55' : '0.35'} / PI;
	}
	#endif`);
      if (kind === 'glass') f = f.replace('#include <opaque_fragment>', `vec3 gs = reflectedLight.directSpecular + reflectedLight.indirectSpecular; float gc = 1.0 - abs( dot( normalize( vViewPosition ), normal ) ); gl_FragColor = vec4( gs, clamp( 0.05 + 0.75 * gc * gc * gc * gc * gc, 0.0, 1.0 ) );`);
      sh.fragmentShader = f;
    };
    return m;
  }
  dispose() { for (const m of this.cache.values()) m.dispose(); }
}
