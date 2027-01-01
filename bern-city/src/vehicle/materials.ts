// Runtime car materials: metallic paint with flakes, clear coat, dirt and rain drops; glass with opaque reflections;
// one merged "detail" material (vertex colour + roughness/metalness/lamp channel) so a car needs few draw calls.
import * as THREE from 'three';
import type { GameContext } from '../core/types';

/** Lamp channels written by tools/vehicle/pack.mjs into the `_pbr` attribute. */
export const CH = { head: 1, drl: 2, tail: 3, brake: 4, blinkL: 5, blinkR: 6, reverse: 7, ambient: 8, dome: 9 } as const;
/** Per-car uniforms shared by all its materials. */
export interface CarUniforms { uCarInv: { value: THREE.Matrix4 }; uLamp: { value: THREE.Vector3[] }; uCar: { value: THREE.Vector4 }; uCarT: { value: number } }
export const carUniforms = (): CarUniforms => ({ uCarInv: { value: new THREE.Matrix4() }, uLamp: { value: Array.from({ length: 10 }, () => new THREE.Vector3()) }, uCar: { value: new THREE.Vector4(.12, 0, 0, 1) }, uCarT: { value: 0 } });

const NOISE = /* glsl */`
float cHash( vec3 p ) { p = fract( p * vec3( 443.897, 441.423, 437.195 ) ); p += dot( p, p.yzx + 19.19 ); return fract( ( p.x + p.y ) * p.z ); }
float cNoise( vec3 p ) { vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( mix( cHash( i ), cHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( cHash( i + vec3( 0, 1, 0 ) ), cHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
		mix( mix( cHash( i + vec3( 0, 0, 1 ) ), cHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( cHash( i + vec3( 0, 1, 1 ) ), cHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }
`;
const VERT_P = '#include <common>\nuniform mat4 uCarInv; varying vec3 vCar;', VERT = '#include <begin_vertex>\nvCar = ( uCarInv * modelMatrix * vec4( position, 1.0 ) ).xyz;';
/** uCar: x dirt 0..1, y wetness 0..1, z rain 0..1, w detail on/off */
const FRAG_P = `#include <common>\n${NOISE}\nuniform vec4 uCar; uniform float uCarT; varying vec3 vCar; float cDirt = 0.0;`;
const DIRT = /* glsl */`
	{ float low = smoothstep( 0.95, 0.15, vCar.y ), n = cNoise( vCar * 5.0 ) * 0.6 + cNoise( vCar * 23.0 ) * 0.4;
	  float arch = max( smoothstep( 0.62, 0.38, length( vCar.yz - vec2( 0.32, 1.32 ) ) ), smoothstep( 0.75, 0.38, length( vCar.yz - vec2( 0.32, -1.32 ) ) ) );
	  cDirt = clamp( uCar.x * ( low * 0.9 + arch * 0.7 + 0.08 ) * ( 0.35 + n ), 0.0, 0.85 );
	  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.16, 0.145, 0.125 ) * ( 0.6 + 0.5 * n ), cDirt ); }
`;
/** beads of water: cells with a random drop, gradient in car space */
const DROPS = /* glsl */`
	if ( uCar.w > 0.5 && uCar.y > 0.02 && length( vViewPosition ) < 14.0 ) {
		vec3 an = abs( normalize( cross( dFdx( vCar ), dFdy( vCar ) ) ) ); vec2 p = an.y > 0.6 ? vCar.xz : vec2( an.x > an.z ? vCar.z : vCar.x, vCar.y + uCarT * 0.02 );
		vec2 g = vec2( 0.0 ); float fade = smoothstep( 14.0, 5.0, length( vViewPosition ) );
		for ( int k = 0; k < 2; k ++ ) { float s = k == 0 ? 90.0 : 190.0; vec2 q = p * s, c = floor( q ); float h = cHash( vec3( c, float( k ) ) ), h2 = cHash( vec3( c.yx, 7.0 + float( k ) ) ); if ( h < uCar.y * 0.55 ) { vec2 d = q - c - 0.3 - 0.4 * vec2( h2, fract( h * 17.0 ) ); float r = 0.16 + 0.2 * h2, l = length( d ); if ( l < r ) g += d / r * 0.75; } }
		vec3 t = an.y > 0.6 ? vec3( g.x, 0.0, g.y ) : ( an.x > an.z ? vec3( 0.0, g.y, g.x ) : vec3( g.x, g.y, 0.0 ) ); clearDrop = ( viewMatrix * vec4( t * fade, 0.0 ) ).xyz;
	}
`;
const key = (m: THREE.Material, k: string) => { m.customProgramCacheKey = () => k; };
const bind = (s: THREE.WebGLProgramParametersWithUniforms, u: CarUniforms) => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', VERT_P).replace('#include <begin_vertex>', VERT); };

export function paintMaterial(color: THREE.ColorRepresentation, u: CarUniforms, opts: { metallic?: number; hq?: boolean } = {}): THREE.MeshPhysicalMaterial {
  const metal = opts.metallic ?? .6, m = new THREE.MeshPhysicalMaterial({ color, metalness: metal * .85, roughness: metal > .1 ? .36 : .5, clearcoat: 1, clearcoatRoughness: .035 }); m.name = 'paint';
  m.onBeforeCompile = s => {
    bind(s, u); s.fragmentShader = s.fragmentShader.replace('#include <common>', FRAG_P).replace('#include <color_fragment>', '#include <color_fragment>\nvec3 clearDrop = vec3( 0.0 );' + DIRT)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.85, cDirt );').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - cDirt;')
      // aluminium flakes: tiny random facets under the clear coat, faded out before they alias
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${opts.hq === false || metal < .1 ? '' : `if ( uCar.w > 0.5 ) { float fw = length( fwidth( vCar ) ); float f = smoothstep( 0.0035, 0.0008, fw ); if ( f > 0.0 ) { vec3 c = floor( vCar * 750.0 ); vec3 r = vec3( cHash( c ), cHash( c + 31.0 ), cHash( c + 67.0 ) ) - 0.5; normal = normalize( normal + r * 0.16 * f ); } }`}${DROPS}\nnormal = normalize( normal + clearDrop * 0.5 );`)
      .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\nclearcoatNormal = normalize( clearcoatNormal + clearDrop );')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1.0 - cDirt; material.clearcoatRoughness = max( material.clearcoatRoughness, 0.02 + cDirt * 0.3 );');
  };
  key(m, 'carpaint' + (metal > .1) + (opts.hq !== false)); return m;
}
export function detailMaterial(u: CarUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }); m.name = 'detail';
  m.onBeforeCompile = s => {
    bind(s, u); s.vertexShader = s.vertexShader.replace('varying vec3 vCar;', 'varying vec3 vCar; attribute vec4 _pbr; varying vec4 vPbr; varying vec3 vLamp; uniform vec3 uLamp[ 10 ];').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPbr = _pbr; vLamp = uLamp[ int( _pbr.z * 255.0 / 16.0 + 0.5 ) ];');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', FRAG_P + 'varying vec4 vPbr; varying vec3 vLamp;').replace('#include <color_fragment>', '#include <color_fragment>\nif ( abs( vCar.x ) > 0.7 || vCar.y < 0.35 || abs( vCar.z ) > 1.75 ) {' + DIRT + '}')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( vPbr.x, 0.9, cDirt );').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPbr.y * ( 1.0 - cDirt );').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vLamp;')
      .replace('#include <aomap_fragment>', 'float cAo = vColor.a; reflectedLight.indirectDiffuse *= cAo; reflectedLight.indirectSpecular *= clamp( pow( saturate( dot( normal, normalize( vViewPosition ) ) ) + cAo, exp2( -16.0 * roughnessFactor - 1.0 ) ) - 1.0 + cAo, 0.0, 1.0 );');
  };
  key(m, 'cardetail'); return m;
}
/** Glass keeps its reflections at full strength although the pane itself is transparent. */
export function glassMaterial(tint: THREE.ColorRepresentation, opacity: number, u: CarUniforms, lamp = false): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color: tint, roughness: .015, metalness: 0, transparent: true, opacity, depthWrite: false, premultipliedAlpha: true, ior: 1.5 }); m.name = 'glass';
  m.onBeforeCompile = s => {
    bind(s, u); s.vertexShader = s.vertexShader.replace('varying vec3 vCar;', 'varying vec3 vCar; varying vec3 vGl; uniform vec3 uLamp[ 10 ];').replace('#include <begin_vertex>', `#include <begin_vertex>\nvGl = ${lamp ? 'uLamp[ 3 ] * 0.008 + uLamp[ 4 ] * 0.014' : 'vec3( 0.0 )'};`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', FRAG_P + 'varying vec3 vGl;').replace('#include <color_fragment>', `#include <color_fragment>\nvec3 clearDrop = vec3( 0.0 ); ${DIRT.replace('uCar.x *', 'uCar.x * 0.35 *')} diffuseColor.a = mix( diffuseColor.a, 1.0, cDirt );`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${DROPS}\nnormal = normalize( normal + clearDrop * 0.8 );`).replace('#include <opaque_fragment>', 'outgoingLight = totalDiffuse * diffuseColor.a + totalSpecular + vGl;\n#include <opaque_fragment>').replace('#include <premultiplied_alpha_fragment>', '');
  };
  key(m, 'carglass' + lamp); return m;
}
/** Textured materials from the GLB (tyre, plate, fabric) are shared by all cars of a model. */
const shared = new WeakMap<THREE.Material, THREE.MeshStandardMaterial>();
export function sharedFrom(src: THREE.MeshStandardMaterial, ctx?: GameContext): THREE.MeshStandardMaterial {
  let m = shared.get(src); if (m) return m; m = src.clone(); if (ctx) for (const t of [m.map, m.normalMap]) if (t) t.anisotropy = ctx.quality.anisotropy; if (src.name === 'tire') m.normalScale.set(1.4, 1.4); shared.set(src, m); return m;
}
let glowTex: THREE.CanvasTexture | null = null;
/** Soft elliptical light pool used in front of AI cars at night (one quad instead of a real light). */
export function beamTexture(): THREE.CanvasTexture {
  if (glowTex) return glowTex; const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d')!, d = g.createImageData(128, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 128; x++) { const u = (x - 63.5) / 64, v = y / 256; const lobe = (k: number) => Math.exp(-(((u - k * (.25 + .15 * v)) / (.16 + .42 * v)) ** 2)); const f = (lobe(-1) + lobe(1)) * Math.min(1, v * 9) * Math.exp(-v * 2.9) * (1 - v) * Math.max(0, 1 - u * u) * .9; const i = (y * 128 + x) * 4; d.data[i] = 255 * Math.min(1, f); d.data[i + 1] = 250 * Math.min(1, f); d.data[i + 2] = 238 * Math.min(1, f); d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0); glowTex = new THREE.CanvasTexture(c); glowTex.colorSpace = THREE.SRGBColorSpace; return glowTex;
}
