// Trees, shrubs, hedges, lawn blades and small plants. Everything stands in few instanced draws, sorted front to back so that near crowns hide far ones.
// Near: leaf masses on lobes; middle: fewer, larger masses over closed dark cores; far: one picture per tree, all species in one draw.
// Shadows: crown discs turned to the sun instead of leaves. Models, pictures and ground map come from tools/city/trees.py and pack_veg.mjs.
import * as THREE from 'three';
import type { GameContext } from '../core/types';
import { LAWN, U } from './material';

const STRIDE = 13; // x y z ry sx sy seed variant - - tone rgb
/** Sun shadow on light that shines through leaves, and leaf edges resolved by the multisampled target instead of a hard cut. */
const COVER = /* glsl */`
uniform sampler2D uLamps; uniform vec4 uLife;
/** Light of the street lamps in leaves and on trunks, from the map of all lamps: strongest at the height of the lamp, and from below on what is above it. */
vec3 leafLamp( vec3 p, vec3 n ) {
	if ( uLife.z < 0.001 ) return vec3( 0.0 );
	vec4 t = texture2D( uLamps, ( p.xz - vec2( -540.0, -520.0 ) ) / vec2( 1100.0, 1000.0 ) ); float h = p.y - ( t.g * 60.0 - 10.0 );
	return vec3( 1.0, 0.72, 0.42 ) * ( 0.12 * t.r + t.r * t.r ) * uLife.z * smoothstep( 15.0, 4.5, h ) * smoothstep( -4.0, -2.0, h ) * ( 0.62 + 0.38 * n.y * sign( 6.0 - h ) );
}
#ifdef VEG_A2C
	float leafCover( float a ) { return clamp( ( a - 0.5 ) / max( fwidth( a ), 0.02 ) + 0.5, 0.0, 1.0 ); }
	#define LEAF_CUT( x ) { float cov = leafCover( x ); if ( cov < 0.12 ) discard; diffuseColor.a = cov; }
#else
	#define LEAF_CUT( x ) if ( ( x ) < 0.5 ) discard;
#endif
`;
/** x end of the near level, y end of the middle level, z width of the handover. */
const lod = new THREE.Vector4(18, 55, 5, 900);
/** The same for the camera being drawn: mirrors use shorter distances. */
const lodNow = lod.clone();
const UV: Record<string, THREE.IUniform> = { ...U, uLod: { value: lodNow }, uLeaves: { value: null }, uFar: { value: null } };

const COMMON = /* glsl */`
attribute vec4 iA, iB; // x y z ry | sx sy seed+variant tone
uniform vec4 uLod, uLife, uSeason; uniform vec3 uCam, uWind;
vec3 tone24( float v ) { return vec3( mod( v, 256.0 ), mod( floor( v / 256.0 ), 256.0 ), floor( v / 65536.0 ) ) / 160.0; }
vec3 turn( vec3 v, float a ) { float c = cos( a ), s = sin( a ); return vec3( c * v.x + s * v.z, v.y, c * v.z - s * v.x ); }
`;
const PARS = COMMON + /* glsl */`
attribute vec4 _data;
flat varying vec4 vD; flat varying float vSeed; varying vec2 vUm; varying vec3 vCW; varying vec3 vCN;
`;
const NORMAL = /* glsl */`
vec3 objectNormal = normalize( turn( normal / vec3( iB.x, iB.y, iB.x ), iA.w ) );
#ifdef USE_TANGENT
	vec3 objectTangent = vec3( 0.0 );
#endif
`;
// Leaf masses come and go one at a time, so no pattern appears on the screen while two levels hand over.
const MOVE = /* glsl */`
float kd = floor( _data.y + 0.5 ), seed = fract( iB.z ), variant = floor( iB.z ), rank = ( _data.w + 0.5 ) / 256.0, idist = distance( iA.xyz + vec3( 0.0, 1.5, 0.0 ), uCam );
vec3 transformed = iA.xyz + turn( position * vec3( iB.x, iB.y, iB.x ), iA.w );
vec3 sway = vec3( uWind.x, 0.0, uWind.y ) * uWind.z; float ph = dot( iA.xz, vec2( 0.13, 0.17 ) ) + seed * 6.0, hh = ( transformed.y - iA.y ) * 0.1;
transformed += sway * hh * hh * 0.10 * ( 0.6 + 0.4 * sin( uLife.w * 1.1 + ph ) + 0.25 * sin( uLife.w * 2.7 + ph * 1.7 ) );
bool gone = false;
#if VEG_LEVEL == 0
	gone = rank < smoothstep( uLod.x - uLod.z, uLod.x, idist );
#else
	gone = rank >= smoothstep( uLod.x - uLod.z, uLod.x, idist );
	#ifdef VEG_FAR
		gone = gone || rank < smoothstep( uLod.y - uLod.z, uLod.y, idist ) || ( kd < 12.5 && kd > 10.5 && idist > uLod.y - uLod.z );
	#endif
#endif
if ( kd == 14.0 || kd == 16.0 ) { // leaf masses face the camera; those on the far side of the crown are left out, the dark cores close it
	vec3 tc = normalize( uCam - transformed ), sd = normalize( vec3( tc.z, 1e-4, - tc.x ) ), ud = cross( tc, sd ); vec2 k = ( fract( uv * 4.0 ) - 0.5 ) / 0.494; float an = _data.w * 0.1713, ca = cos( an ), sa = sin( an ); k = vec2( k.x * ca - k.y * sa, k.x * sa + k.y * ca );
	if ( dot( objectNormal, tc ) < ( VEG_LEVEL == 0 ? - 0.12 : - 0.08 ) ) gone = true; float sz = _data.x * 0.05 * iB.x; transformed += ( sd * k.x + ud * k.y ) * sz + tc * sz * 0.16 * sin( an * 5.0 + k.x * 2.0 ); objectNormal = normalize( objectNormal + ( sd * k.x + ud * k.y ) * 0.55 );
}
if ( kd > 13.5 ) {
	float fl = _data.z / 255.0, p2 = _data.w * 0.0246 + ph; transformed += vec3( sin( uLife.w * 3.1 + p2 ), sin( uLife.w * 4.3 + p2 * 1.3 ), cos( uLife.w * 3.7 + p2 ) ) * fl * ( 0.010 + 0.022 * uWind.z );
}
if ( ( kd == 14.0 || kd == 12.0 ) && uSeason.y > 0.0 && uSeason.y * 1.02 > fract( _data.w * 0.137 + seed ) ) gone = true; // bare in winter
if ( gone ) transformed = vec3( 0.0, -900.0, 0.0 );
`;
const VERT = /* glsl */`
vD = floor( _data + 0.5 ); vSeed = seed; vCW = transformed; vCN = objectNormal; vUm = uv; vColor.rgb *= tone24( iB.w );
if ( kd > 13.5 ) { if ( variant == 1.0 ) vUm.x += 0.25; else if ( variant == 2.0 ) vUm += vec2( -0.5, -0.25 ); vUm.y = 1.0 - vUm.y; }
`;
const AUTUMN = /* glsl */`
vec3 autumn( vec3 alb, float s, float amount ) { float k = fract( s * 7.3 ), l = dot( alb, vec3( 0.3, 0.6, 0.1 ) ) * 2.0; vec3 a = k < 0.45 ? vec3( 0.95, 0.60, 0.07 ) : k < 0.75 ? vec3( 0.85, 0.32, 0.05 ) : vec3( 0.55, 0.50, 0.08 ); return mix( alb, a * l, amount * ( 0.55 + 0.45 * fract( s * 3.1 ) ) ); }
`;
const FRAG = /* glsl */`
precision highp sampler2DArray;
uniform sampler2DArray uAlb; uniform sampler2D uLeaves, uCNoise; uniform vec4 uSeason; uniform vec3 uCam;
flat varying vec4 vD; flat varying float vSeed; varying vec2 vUm; varying vec3 vCW; varying vec3 vCN; float cLeaf;
` + COVER + AUTUMN;
const MAP = /* glsl */`
float kind = vD.y, ao = mix( vColor.a, 1.0, 0.18 ); cLeaf = 1.0; vec3 alb;
if ( kind > 13.5 ) {
	vec4 c = texture2D( uLeaves, vUm );
	#if VEG_LEVEL == 0
		c.a -= 1.0 - smoothstep( 0.7, 1.5, distance( vCW, uCam ) ); // nothing sticks to the lens
	#endif
	LEAF_CUT( c.a ) alb = c.rgb * vColor.rgb; if ( kind < 14.5 && uSeason.z > 0.0 ) alb = autumn( alb, vSeed, uSeason.z * smoothstep( 0.0, 0.02, c.g - c.r * 0.92 ) ); float lum = dot( c.rgb, vec3( 0.25, 0.65, 0.1 ) ); alb *= ( 0.52 + 0.85 * smoothstep( 0.015, 0.13, lum ) ) * ( kind > 14.5 && kind < 15.5 ? vec3( 0.86, 0.80, 0.66 ) : vec3( 1.02, 1.08, 1.06 ) );
} else if ( kind > 10.5 ) { vec2 u = vD.z > 0.5 ? vec2( dot( vCW.xz, vec2( 0.83, 0.56 ) ), vUm.y ) : vUm; alb = texture( uAlb, vec3( u * vec2( 1.0, -1.0 ), 23.0 ) ).rgb * vColor.rgb; if ( vD.z < 0.5 && dot( alb, vec3( 0.3, 0.6, 0.1 ) ) < 0.030 + 0.030 * texture2D( uCNoise, vCW.xz * 0.9 + vCW.y * 1.3 ).g ) discard; /* ragged core: gaps between leaves instead of a closed polygon */ if ( vD.z > 0.5 ) { float n = texture2D( uCNoise, vCW.xz * 0.11 + vCW.y * 0.2 ).g; alb *= vec3( 0.66, 0.58, 0.62 ) * ( 0.7 + 0.8 * n ); } if ( kind > 11.5 && uSeason.z > 0.0 ) alb = autumn( alb, vSeed, uSeason.z ); }
else {
	cLeaf = 0.0; vec2 u = vUm * vec2( 1.0, -1.0 ) / 0.9; alb = texture( uAlb, vec3( u, vD.x ) ).rgb * vColor.rgb;
	if ( vD.z > 0.5 ) { float n = texture2D( uCNoise, vUm * vec2( 0.9, 0.55 ) + vSeed ).g, l = dot( alb, vec3( 0.333 ) ); // plane: plates of cream, olive and grey; birch: white with dark lenticels
		if ( vD.z < 1.5 ) alb = ( 0.55 + l * 3.0 ) * ( n < 0.42 ? vec3( 0.30, 0.27, 0.19 ) : n < 0.56 ? vec3( 0.19, 0.18, 0.12 ) : vec3( 0.13, 0.115, 0.09 ) ); else { float d = smoothstep( 0.60, 0.68, texture2D( uCNoise, vec2( vUm.x * 0.5, vUm.y * 2.6 ) + vSeed ).b * 0.75 + n * 0.3 ); alb = mix( vec3( 0.50, 0.49, 0.45 ), vec3( 0.05, 0.045, 0.04 ), d ) * ( 0.75 + l ); } }
	alb = mix( alb, vec3( 0.06, 0.075, 0.03 ), 0.45 * smoothstep( 0.45, 0.75, texture2D( uCNoise, vCW.xy * 0.4 ).g ) );
}
diffuseColor.rgb = alb * mix( 1.0, ao, 0.5 );
`;
const LIGHT = /* glsl */`
#include <lights_fragment_begin>
#if NUM_DIR_LIGHTS > 0
if ( cLeaf > 0.5 ) { // light shining through the leaves
	vec3 sl = directionalLights[ 0 ].direction, sc = vec3( 0.0 );
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) { sc = max( sc, directionalLights[ i ].color ); }
	#pragma unroll_loop_end
	float bk = saturate( 0.25 - dot( geometryNormal, sl ) * 0.75 ) * ( 0.35 + 0.65 * pow( saturate( - dot( geometryViewDir, sl ) ), 3.0 ) ); 
	float bs = 0.32;
	#if defined( VEG_LEVEL ) && defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
		if ( bk > 0.06 ) bs = 0.13 + 0.29 * bernSunShadow(); // little glow in the shade of houses and other crowns
	#endif
	reflectedLight.directDiffuse += sc * diffuseColor.rgb * vec3( 1.10, 1.10, 0.42 ) * bk * bs * ao;
}
#endif
`;
const AO = 'reflectedLight.indirectDiffuse *= mix( vec3( ao ), vec3( 1.70, 1.82, 1.40 ) * ( 0.25 + 0.75 * ao ), cLeaf ); /* a leaf takes the light of the sky from both sides and passes it on to its neighbours */ reflectedLight.indirectDiffuse += leafLamp( vCW, normalize( nw ) ) * diffuseColor.rgb * ( cLeaf > 0.5 ? 0.5 : 0.25 ) * ( 0.4 + 0.6 * ao ); reflectedLight.indirectSpecular *= ao * ao * 0.6; reflectedLight.directDiffuse *= mix( 1.0, ao, 0.42 );';
const SPEC = '#include <lights_physical_fragment>\nif ( cLeaf > 0.5 ) { material.specularColor *= 0.2; material.specularColorBlended *= 0.2; material.specularF90 = 0.03; }';
const WORLD_N = 'normal = normalize( ( viewMatrix * vec4( normalize( nw ), 0.0 ) ).xyz );';

function edit(s: THREE.WebGLProgramParametersWithUniforms, vp: string, vn: string, vm: string, ve: string, fp: string, map: string, nrm: string) {
  Object.assign(s.uniforms, UV);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + vp).replace('#include <beginnormal_vertex>', vn).replace('#include <begin_vertex>', vm).replace('#include <project_vertex>', ve + '#include <project_vertex>');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + fp).replace('#include <map_fragment>', map).replace('#include <color_fragment>', '').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = cLeaf > 0.5 ? 0.7 : 0.9;').replace('#include <normal_fragment_maps>', nrm + WORLD_N)
    .replace('#include <lights_physical_fragment>', SPEC).replace('#include <lights_fragment_begin>', LIGHT).replace('#include <aomap_fragment>', AO);
}
/** Leaf edges as sample coverage. Where the alpha channel of the target holds the reflectivity of wet ground (screen space reflections), coverage must not lower it. */
function coverage(m: THREE.MeshStandardMaterial, a2c: boolean, keepAlpha: boolean) {
  if (!a2c) return; m.defines!.VEG_A2C = 1; m.alphaToCoverage = true;
  if (keepAlpha) Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor });
}
function plantMaterial(level: 0 | 1, far: boolean) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }); m.defines = { STANDARD: '', VEG_LEVEL: level, ...(far ? { VEG_FAR: 1 } : {}) };
  m.onBeforeCompile = (s) => edit(s, PARS, NORMAL, MOVE, VERT, FRAG, MAP, 'vec3 nw = vCN;'); m.customProgramCacheKey = () => `cityveg${level}${far}`; return m;
}
/** Far trees: one upright picture each, turned to the camera. iB = width, height, column + seed, tone. */
function farMaterial() {
  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }); m.defines = { STANDARD: '' };
  m.onBeforeCompile = (s) => edit(s, COMMON + 'varying vec2 vUm; varying vec2 vSp; flat varying vec3 vAx, vTone; flat varying vec3 vM; varying vec3 vCW;', 'vec3 objectNormal = vec3( 0.0, 1.0, 0.0 );', /* glsl */`
vec3 toC = uCam - iA.xyz; float idist = length( toC - vec3( 0.0, 1.5, 0.0 ) ); toC.y = 0.0; toC = normalize( toC ); vec3 side = vec3( toC.z, 0.0, - toC.x ); float col = floor( iB.z ), flip = iA.w > 3.14159 ? -1.0 : 1.0;
vec3 transformed = iA.xyz + side * position.x * iB.x + vec3( 0.0, position.y * iB.y, 0.0 ); vSp = vec2( position.x * 2.0, position.y ); vCW = transformed; vAx = toC; vTone = tone24( iB.w );
float ever = col > 4.5 && col < 6.5 ? 1.0 : 0.0, winter = step( 0.5, uSeason.y ) * ( 1.0 - ever ); vM = vec3( fract( iB.z ), ever, iA.w < -50.0 ? 1.0 : smoothstep( uLod.y - 2.0 * uLod.z, uLod.y - uLod.z, idist ) );
if ( iA.w < -50.0 ) { vM.z = smoothstep( uLod.x * 2.0 - uLod.z, uLod.x * 2.0, idist ); }
vec2 q = vec2( position.x * flip * 0.992 + 0.5, 1.0 - position.y ); vUm = col > 6.5 ? vec2( ( 7.0 + q.x ) / 8.0, ( q.y * 0.99 + ( col - 7.0 ) ) * 0.25 + 0.5 * winter ) : vec2( ( col + q.x ) / 8.0, q.y * 0.498 + 0.5 * winter );`, '', /* glsl */`
uniform sampler2D uFar, uCNoise; uniform vec4 uSeason; varying vec2 vUm; varying vec2 vSp; flat varying vec3 vAx, vTone; flat varying vec3 vM; varying vec3 vCW; float cLeaf;
` + COVER + AUTUMN, /* glsl */`
vec4 c = texture2D( uFar, vUm ); LEAF_CUT( c.a ) if ( vM.z < 1.0 && texture2D( uCNoise, vUm * vec2( 4.0, 2.0 ) + vM.x ).g > 0.15 + vM.z * 0.8 ) discard;
float ao = 1.0; cLeaf = 1.0; vec3 alb = c.rgb * vTone * ( vM.y > 0.5 ? 1.15 : 1.35 ); if ( uSeason.z > 0.0 ) alb = autumn( alb, vM.x, uSeason.z * ( 1.0 - vM.y ) * smoothstep( 0.0, 0.02, c.g - c.r * 0.92 ) ); diffuseColor.rgb = alb;
`, 'vec2 p = vec2( vSp.x, vSp.y * 2.0 - 1.1 ); vec3 nw = vec3( vAx.z, 0.0, - vAx.x ) * p.x * 1.3 + vec3( 0.0, p.y * 0.8 + 0.35, 0.0 ) + vAx * sqrt( max( 0.08, 1.0 - min( 1.0, dot( p, p ) ) ) );');
  m.customProgramCacheKey = () => 'cityvegfar'; return m;
}
/** Shadow of hedges: the closed body. */
function hedgeDepth() {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); m.onBeforeCompile = (s) => { Object.assign(s.uniforms, UV); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + COMMON).replace('#include <begin_vertex>', 'vec3 transformed = iA.xyz + turn( position * vec3( iB.x, iB.y, iB.x ), iA.w );'); };
  m.customProgramCacheKey = () => 'cityhedgedepth'; return m;
}
/** Shadow of trees: two discs of leaves that face the sun and a strip for the trunk; conifers use their picture.
 *  iA = x y z trunk radius, iB = crown centre, radius, half height, kind (0 leaves, 1 cone, 2 shrub, 3 pine). `position` = corner x, y and part. */
function crownDepth() {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, UV);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + COMMON + 'varying vec2 vUm; flat varying float vPart;').replace('#include <begin_vertex>', /* glsl */`
vec3 ex = vec3( viewMatrix[ 0 ].x, viewMatrix[ 1 ].x, viewMatrix[ 2 ].x ), ey = vec3( viewMatrix[ 0 ].y, viewMatrix[ 1 ].y, viewMatrix[ 2 ].y ); float part = position.z, k = iB.w; vec3 transformed = iA.xyz; vec2 q = position.xy; vPart = part;
bool bare = uSeason.y > 0.5 && ( k < 0.5 || ( k > 1.5 && k < 2.5 ) );
if ( part > 1.5 ) {
	vec3 sd = normalize( vec3( ex.x, 0.0, ex.z ) ); if ( k > 0.5 && k < 1.5 ) { transformed += sd * q.x * iB.z - normalize( vec3( viewMatrix[ 0 ].z, 1e-4, viewMatrix[ 2 ].z ) ) * iB.y * 0.55 + vec3( 0.0, ( q.y * 0.5 + 0.5 ) * iB.z * 4.0, 0.0 ); vUm = vec2( ( 5.5 + q.x * 0.5 ) / 8.0, ( 0.5 - q.y * 0.5 ) * 0.498 ); vPart = 3.0; }
	else transformed += sd * q.x * iA.w + vec3( 0.0, ( q.y * 0.5 + 0.5 ) * iB.x, 0.0 );
} else {
	float e = sqrt( iB.y * iB.y * ( 1.0 - ey.y * ey.y ) + iB.z * iB.z * ey.y * ey.y ); vec3 c = vec3( 0.0, iB.x, 0.0 ); float s2 = 1.06;
	if ( k > 0.5 && k < 1.5 ) { c.y = iB.z * 0.7; e = iB.y * max( 0.3, sqrt( 1.0 - ey.y * ey.y ) ); s2 = part > 0.5 ? 0.0 : 0.9; } else if ( part > 0.5 ) { s2 = 0.86; c += vec3( sin( iA.x * 9.0 ), 0.25, cos( iA.z * 7.0 ) ) * iB.y * 0.18; }
	if ( bare ) s2 = 0.0; c -= vec3( viewMatrix[ 0 ].z, viewMatrix[ 1 ].z, viewMatrix[ 2 ].z ) * min( iB.y, iB.z ) * ( 0.35 + 0.3 * part ); transformed += c + ( ex * q.x * iB.y + ey * q.y * e ) * s2; vec2 r = part > 0.5 ? vec2( q.y, - q.x ) : q; if ( fract( iA.x * 3.7 ) > 0.5 ) r.x = - r.x; vUm = vec2( 0.375, 0.875 ) + r * 0.118;
}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uLeaves, uFar; varying vec2 vUm; flat varying float vPart;').replace('#include <map_fragment>', 'if ( vPart < 1.5 ? texture2D( uLeaves, vUm ).a < 0.5 : vPart > 2.5 && texture2D( uFar, vUm ).a < 0.5 ) discard;');
  };
  m.customProgramCacheKey = () => 'citycrowndepth'; return m;
}

/** One instanced draw with a compact buffer. */
class Batch {
  mesh: THREE.Mesh; n = 0; readonly a: Float32Array; readonly b: Float32Array; private geo: THREE.InstancedBufferGeometry;
  constructor(src: THREE.BufferGeometry, mat: THREE.Material, readonly cap: number, name: string, use: 'main' | 'shadow' | 'both' = 'main', depth?: THREE.Material) {
    const g = this.geo = new THREE.InstancedBufferGeometry(); for (const [k, v] of Object.entries(src.attributes)) g.setAttribute(k, v); g.setIndex(src.index); this.a = new Float32Array(cap * 4); this.b = new Float32Array(cap * 4);
    for (const [k, v] of [['iA', this.a], ['iB', this.b]] as const) { const t = new THREE.InstancedBufferAttribute(v, 4); t.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, t); }
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); g.instanceCount = 0; const m = this.mesh = new THREE.Mesh(g, mat); m.name = name; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; m.receiveShadow = true; m.userData.noHeight = true;
    if (use !== 'main') { m.castShadow = true; m.customDepthMaterial = depth; }
    if (use === 'shadow') { m.onBeforeRender = () => { g.instanceCount = 0; }; m.onBeforeShadow = () => { g.instanceCount = this.n; }; }
  }
  put(x: number, y: number, z: number, w: number, p: number, q: number, r: number, s: number) { if (this.n >= this.cap) return; const o = this.n++ * 4, a = this.a, b = this.b; a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = w; b[o] = p; b[o + 1] = q; b[o + 2] = r; b[o + 3] = s; }
  done() { this.mesh.visible = this.n > 0; this.geo.instanceCount = this.n; if (!this.n) return; for (const k of ['iA', 'iB']) { const t = this.geo.attributes[k] as THREE.InstancedBufferAttribute; t.clearUpdateRanges(); t.addUpdateRange(0, this.n * 4); t.needsUpdate = true; } }
}
interface Head { sets: [string, number, number, number][]; far: [string, number, number, number][]; species: Record<string, { H: number; R: number; base: number; trunk: number }> }
interface PlantSet { name: string; off: number; count: number; near?: Batch; mid?: Batch; col: number; width: number; H: number; R: number; base: number; trunk: number }

export class Plants {
  group = new THREE.Group(); sets: PlantSet[] = []; data!: Float32Array; drawDistance = 900; shadowDistance = 45; materials: THREE.MeshStandardMaterial[] = [];
  private tone!: Float32Array; private far!: Batch; private crown!: Batch; private order = new Float64Array(4096); private last = new THREE.Vector3(1e9, 0, 0); private lastQ = new THREE.Quaternion(); private cam = new THREE.PerspectiveCamera(); private frustum = new THREE.Frustum(); private m4 = new THREE.Matrix4(); private sp = new THREE.Sphere();
  build(data: Float32Array, head: Head, geo: (name: string) => THREE.BufferGeometry | undefined, a2c = false, keepAlpha = false) {
    this.data = data; const n = data.length / STRIDE, T = this.tone = new Float32Array(n), q = (v: number) => Math.max(0, Math.min(255, Math.round(v * 160))); for (let i = 0; i < n; i++) { const o = i * STRIDE + 10; T[i] = q(data[o]) + q(data[o + 1]) * 256 + q(data[o + 2]) * 65536; }
    const m0 = plantMaterial(0, true), m1 = plantMaterial(1, true), m2 = plantMaterial(1, false), mf = farMaterial(), hd = hedgeDepth(); this.materials = [m0, m1, m2, mf]; for (const m of this.materials) coverage(m, a2c, keepAlpha);
    for (const [name, off, count] of head.sets) {
      const s = head.species[name] ?? { H: 1, R: 0.5, base: 0, trunk: 0 }, f = head.far.find((v) => v[0] === name), a = geo(`${name}@0`), b = geo(`${name}@1`), hedge = name === 'hedge';
      const near = a && new Batch(a, m0, Math.min(count, 320), `${name}@0`), mid = b && new Batch(b, hedge ? m2 : m1, Math.min(count, 1600), `${name}@1`, hedge ? 'both' : 'main', hedge ? hd : undefined); for (const v of [near, mid]) if (v) this.group.add(v.mesh);
      this.sets.push({ name, off, count, near, mid, col: f?.[1] ?? -1, width: f?.[2] ?? 0, ...s });
    }
    const quad = new THREE.BufferGeometry(); quad.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3)); quad.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); quad.setIndex([0, 1, 2, 0, 2, 3]); this.far = new Batch(quad, mf, n, 'far_trees'); this.far.mesh.renderOrder = 1;
    const P: number[] = [], I: number[] = []; for (let p = 0; p < 3; p++) { P.push(-1, -1, p, 1, -1, p, 1, 1, p, -1, 1, p); I.push(p * 4, p * 4 + 1, p * 4 + 2, p * 4, p * 4 + 2, p * 4 + 3); } const cr = new THREE.BufferGeometry(); cr.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); cr.setIndex(I);
    this.crown = new Batch(cr, new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }), 2048, 'crown_shadow', 'shadow', crownDepth()); this.group.add(this.far.mesh, this.crown.mesh); this.group.name = 'plants';
  }
  /** Set after a mirror pass: the next main pass sorts again. */ dirty = true;
  /** `view` sorts for another camera (mirror) with the levels moved closer by `bias`; the crown shadows stay as they are. */
  update(camera: THREE.PerspectiveCamera, view?: { range: number; bias: number }) {
    const p = this.sp.center.setFromMatrixPosition(camera.matrixWorld).clone(), q = new THREE.Quaternion().setFromRotationMatrix(camera.matrixWorld); if (view) this.dirty = true; else { if (!this.dirty && p.distanceToSquared(this.last) < 0.8 && Math.abs(q.dot(this.lastQ)) > 0.9976) return; this.dirty = false; this.last.copy(p); this.lastQ.copy(q); }
    const k = view?.bias ?? 1; lodNow.set(lod.x / k, lod.y / k, lod.z / k, lod.w);
    const c = this.cam; c.copy(camera, false); if (!view) { c.fov = Math.min(150, camera.fov + 18); c.aspect = camera.aspect * 1.12; } c.near = 0.01; c.updateProjectionMatrix(); this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(c.projectionMatrix, camera.matrixWorldInverse));
    const D = this.data, { x: nr, y: md, z: w } = lodNow, sh = view ? 0 : this.shadowDistance + 30, far = Math.min(this.drawDistance, view?.range ?? 1e9); this.far.n = 0; if (!view) this.crown.n = 0;
    for (const s of this.sets) {
      if (s.near) s.near.n = 0; if (s.mid) s.mid.n = 0; const hedge = s.name === 'hedge', shrub = s.name === 'shrub'; let m = 0;
      if (this.order.length < s.count) this.order = new Float64Array(s.count * 2); const ord = this.order, lim = hedge ? 170 : shrub ? Math.min(140, far) : far;
      for (let i = s.off, e = s.off + s.count; i < e; i++) { const o = i * STRIDE, dx = D[o] - p.x, dz = D[o + 2] - p.z, d2 = dx * dx + dz * dz; if (d2 < lim * lim) ord[m++] = Math.floor(Math.sqrt(d2 + (D[o + 1] + 1.5 - p.y) ** 2) * 16) * 65536 + (i - s.off); }
      const list = ord.subarray(0, m).sort();
      for (let j = 0; j < m; j++) {
        const i = s.off + (list[j] % 65536), d = Math.floor(list[j] / 65536) / 16, o = i * STRIDE, x = D[o], y = D[o + 1], z = D[o + 2], sx = D[o + 4], sy = D[o + 5], h = s.H * sy, r = s.R * sx;
        if (!hedge && d < sh) { const b = s.base * h; this.crown.put(x, y, z, Math.max(0.05, s.trunk * sx), (b + h) / 2, r, s.name === 'spruce' ? h / 4 : (h - b) / 2, s.name === 'spruce' ? 1 : shrub ? 2 : s.name === 'pine' ? 3 : 0); }
        this.sp.center.set(x, y + h / 2, z); this.sp.radius = Math.hypot(h / 2, r * 1.2) + 0.3; const see = this.frustum.intersectsSphere(this.sp); if (!see && !(hedge && d < sh)) continue;
        const sd = Math.min(0.998, D[o + 6]) + (shrub ? D[o + 7] : 0), t = this.tone[i], ry = D[o + 3];
        if (see && d < nr + 0.2 && s.near) s.near.put(x, y, z, ry, sx, sy, sd, t);
        if (s.mid && (hedge ? d > nr - w - 0.2 || d < sh : d > nr - w - 0.2 && d < md + 0.2)) s.mid.put(x, y, z, ry, sx, sy, sd, t);
        if (see && s.col >= 0 && d > md - 2 * w - 0.2) this.far.put(x, y - 0.05, z, ry % 6.283, s.width * sx, (shrub ? s.width : s.width * 2) * sy, s.col + Math.min(0.998, D[o + 6]) + (shrub ? Math.min(1, D[o + 7]) : 0), t);
      }
      s.near?.done(); s.mid?.done();
    }
    this.far.done(); if (!view) this.crown.done();
  }
  stats() { let t = 0, d = 0, n = 0; for (const b of [...this.sets.flatMap((s) => [s.near, s.mid]), this.far]) if (b?.n) { t += b.n * (b.mesh.geometry.index!.count / 3); d++; n += b.n; } return { triangles: Math.round(t), draws: d, instances: n }; }
}

export class Vegetation {
  group = new THREE.Group(); trees!: Plants; grass?: Grass;
  constructor(private ctx: GameContext, private height: (x: number, z: number) => number) { this.group.name = 'vegetation'; }
  async init() {
    const { assets, quality, env } = this.ctx, k = quality.key; lod.set(k === 'performance' ? 15 : k === 'balanced' ? 24 : k === 'high' ? 40 : 55, k === 'performance' ? 46 : k === 'balanced' ? 75 : k === 'high' ? 130 : 180, 6, quality.drawDistance);
    const tex = (n: string) => assets.texture(`textures/${n}.ktx2`, { srgb: n !== 'asphalt_wear', repeat: n === 'asphalt_wear' });
    const [leaves, far, wear, g, bin, head, mask] = await Promise.all([tex('foliage'), tex('vegetation'), tex('asphalt_wear'), assets.gltf('models/props/veg.glb'), assets.bin('models/props/veg.bin'), assets.json<Head>('models/props/veg.json'), readPixels('textures/ground.png')]);
    leaves.anisotropy = far.anisotropy = 1; UV.uLeaves.value = leaves; UV.uFar.value = far; U.uCrack.value = wear;
    const e = new Uint8Array(mask.w * mask.h); for (let i = 0; i < e.length; i++) e[i] = mask.d[i * 3]; const edge = new THREE.DataTexture(e, mask.w, mask.h, THREE.RedFormat); edge.minFilter = THREE.LinearMipmapLinearFilter; edge.magFilter = THREE.LinearFilter; edge.generateMipmaps = true; edge.unpackAlignment = 1; edge.needsUpdate = true; U.uEdge.value = edge;
    const geo = new Map<string, THREE.BufferGeometry>(); g.scene.updateMatrixWorld(true); g.scene.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const a = ((m.userData.name as string) || m.name).match(/^(.*?)@?(\d)$/); if (a) geo.set(`${a[1]}@${a[2]}`, bake(m.geometry, m.matrixWorld)); });
    const t = this.trees = new Plants(); t.shadowDistance = Math.min(quality.shadowDistance, 220); t.drawDistance = quality.mobile ? 420 : 900; t.build(new Float32Array(bin), head, (n) => geo.get(n), (quality as { msaa?: number }).msaa! > 0, !!(quality as { ssr?: boolean }).ssr); for (const m of t.materials) env.registerWet(m); this.group.add(t.group);
    this.grass = new Grass(quality.grass, this.height, mask); env.registerWet(this.grass.mesh.material as THREE.MeshStandardMaterial); env.registerWet(this.grass.herbs.mesh.material as THREE.MeshStandardMaterial); this.group.add(this.grass.mesh, this.grass.herbs.mesh);
  }
  /** Trees, shrubs and hedges for a mirror camera. */
  mirror(camera: THREE.PerspectiveCamera, view: { range: number; bias: number }) { this.trees.update(camera, view); }
  update(camera: THREE.PerspectiveCamera) {
    const w = (this.ctx.env as unknown as { wind?: THREE.Vector2 }).wind, v = UV.uWind.value as THREE.Vector3; if (w) { const l = w.length(); v.set(l ? w.x / l : 1, l ? w.y / l : 0, Math.min(3, l / 4)); }
    this.trees.update(camera); this.grass?.update(camera, this.ctx.env.snow);
  }
  /** Lawn 0..1, raised ground offset in metres, building yes/no from the 0.5 m ground map. */
  ground(x: number, z: number) { return this.grass!.sample(x, z); }
}
export function bake(src: THREE.BufferGeometry, m: THREE.Matrix4) { const g = src.clone(), p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3(), a = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(m).toArray(a, i * 3); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.computeBoundingSphere(); return g; }
interface Pixels { w: number; h: number; d: Uint8Array }
async function readPixels(url: string): Promise<Pixels> { const b = await createImageBitmap(await (await fetch(new URL(url, document.baseURI))).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = new OffscreenCanvas(b.width, b.height).getContext('2d', { willReadFrequently: true })!; c.drawImage(b, 0, 0); const d = c.getImageData(0, 0, b.width, b.height).data, o = new Uint8Array(b.width * b.height * 3); for (let i = 0, j = 0; i < d.length; i += 4) { o[j++] = d[i]; o[j++] = d[i + 1]; o[j++] = d[i + 2]; } return { w: b.width, h: b.height, d: o }; }

/** Lawn tone at the foot of a blade, same formula as the ground. */
const TONE = /* glsl */`
vec3 footTone( vec2 g ) { vec3 low = textureLod( uLow, ( g - vec2( -540.0, -520.0 ) ) / vec2( 1100.0, 1000.0 ), 0.0 ).rgb; return lawnTone( low, textureLod( uCNoise, g * 0.007, 0.0 ), textureLod( uCNoise, g * 0.061, 0.0 ), uSeason ); }
`;
const UP = 'normal = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );';
// Small plants: picture (4 x 4 cells), height in metres.
const HERB = { tuftA: [0, 0.13], tuftB: [1, 0.12], mid: [2, 0.24], dry: [3, 0.30], tall: [4, 0.42], dandelion: [5, 0.07], clover: [6, 0.05], dock: [7, 0.26], fern: [8, 0.38], nettle: [9, 0.48], daisy: [10, 0.045], bent: [11, 0.17] } as const;
const hash = (i: number, j: number, k: number) => { const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };

/** Short lawn: clumps of single bent blades near the camera and scattered small plants, deterministic on a world grid. Both follow the lawn edge of the ground map. */
class Grass {
  mesh: THREE.Mesh; herbs: Batch; private blades: Batch; private r: number; private rh: number; private step = 0.23; private last = new THREE.Vector3(1e9); private lq = new THREE.Quaternion(); private uR = { value: new THREE.Vector2() };
  constructor(q: number, private height: (x: number, z: number) => number, private map: Pixels) {
    this.r = 6 + 9 * q; this.rh = 11 + 16 * q; this.uR.value.set(this.r, this.rh); const P: number[] = [], C: number[] = [], N: number[] = [], I: number[] = []; let s = 3; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    for (let b = 0; b < 10; b++) {
      const a = rnd() * 6.283, d = Math.sqrt(rnd()) * 0.17, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.030 + rnd() * 0.045, w = 0.0045 + rnd() * 0.0035, f = rnd() * 6.283, l = h * (0.3 + rnd() * 0.9), fx = Math.cos(f), fz = Math.sin(f), o = P.length / 3, t = 0.8 + rnd() * 0.45;
      P.push(x - fz * w, 0, z + fx * w, x + fz * w, 0, z - fx * w, x + fx * l, h, z + fz * l); C.push(0.55 * t, 0.55 * t, 0.5 * t, 0.55 * t, 0.55 * t, 0.5 * t, 1.5 * t, 1.42 * t, 1.25 * t); N.push(0, 1, 0, 0, 1, 0, 0, 1, 0); I.push(o, o + 1, o + 2);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I);
    const mat = (vert: string, pars: string, frag: string, map: string, key: string, colors: boolean) => {
      const m = new THREE.MeshStandardMaterial({ vertexColors: colors, roughness: 0.8, side: THREE.DoubleSide });
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, UV, { uR: this.uR });
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform sampler2D uLow, uCNoise; uniform vec2 uR; varying vec3 vG;' + COMMON + LAWN + TONE + pars).replace('#include <begin_vertex>', vert);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;' + frag).replace('#include <color_fragment>', map).replace('#include <normal_fragment_maps>', UP).replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= 0.3; material.specularColorBlended *= 0.3; material.specularF90 = 0.1;');
      };
      m.customProgramCacheKey = () => key; return m;
    };
    const wind = 'uWind.xy * uWind.z * ( 0.4 + 0.6 * sin( uLife.w * 2.3 + iA.x * 0.7 + iA.z * 0.5 ) )';
    this.blades = new Batch(g, mat(`float d = distance( iA.xz, uCam.xz ); vec3 transformed = turn( position * vec3( iB.x, iB.y * ( 1.0 - smoothstep( uR.x * 0.5, uR.x, d ) ), iB.x ), iA.w ); transformed.xz += ${wind} * 0.35 * position.y; transformed += iA.xyz; vG = footTone( iA.xz ) * cLawnMean * vColor.rgb * 1.15;`, '', '', 'diffuseColor.rgb = vG;', 'citygrass', true), Math.ceil((2 * this.r / this.step + 1) ** 2 * 0.8), 'grass'); this.mesh = this.blades.mesh;
    const q2 = new THREE.BufferGeometry(); q2.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0, 0, 0, -0.5, 0, 0, 0.5, 0, 1, 0.5, 0, 1, -0.5], 3)); q2.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(24).fill(0).map((_, i) => +(i % 3 === 1)), 3)); q2.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0], 2)); q2.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    this.herbs = new Batch(q2, mat(`float d = distance( iA.xz, uCam.xz ); vec3 transformed = turn( position, iA.w ) * iB.x * ( 1.0 - smoothstep( uR.y * 0.75, uR.y, d ) ); transformed.xz += ${wind} * 0.2 * iB.x * position.y; transformed += iA.xyz; vUm = ( vec2( mod( iB.z, 4.0 ), floor( iB.z / 4.0 ) ) + uv * 0.98 + 0.01 ) * 0.125 + 0.5; vG = mix( vec3( 1.0 ), footTone( iA.xz ), iB.w ) * ( 0.62 + 0.5 * position.y );`, 'attribute vec2 uv_; varying vec2 vUm;'.replace('attribute vec2 uv_; ', ''), 'uniform sampler2D uLeaves; varying vec2 vUm;', 'vec4 c = texture2D( uLeaves, vUm ); if ( c.a < 0.5 ) discard; diffuseColor.rgb = c.rgb * vG * 1.2;', 'cityherbs', false), 900, 'herbs');
  }
  private bil(c: number, x: number, z: number) { const m = this.map, fx = Math.max(0, Math.min(m.w - 1.01, (x + 540) * 2 - 0.5)), fz = Math.max(0, Math.min(m.h - 1.01, (z + 520) * 2 - 0.5)), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, o = (j * m.w + i) * 3 + c, d = m.d, w = m.w * 3; return (d[o] * (1 - u) + d[o + 3] * u) * (1 - v) + (d[o + w] * (1 - u) + d[o + w + 3] * u) * v; }
  /** Metres inside the lawn, negative outside, at most 2.5. */
  edge(x: number, z: number) { return (this.bil(0, x, z) - 128) / 50; }
  sample(x: number, z: number) { return { lawn: this.edge(x, z) > 0 ? 1 : 0, offset: this.offset(x, z), building: this.bil(2, x, z) > 127 }; }
  /** Bilinear offset of raised ground. */
  offset(x: number, z: number) { return this.bil(1, x, z) / 2000; }
  update(cam: THREE.PerspectiveCamera, snow: number) {
    const p = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld), q = new THREE.Quaternion().setFromRotationMatrix(cam.matrixWorld); if (p.distanceToSquared(this.last) < 0.6 && Math.abs(q.dot(this.lq)) > 0.995) return; this.last.copy(p); this.lq.copy(q);
    const B = this.blades, W = this.herbs; B.n = W.n = 0; const hg = p.y - this.height(p.x, p.z); if (hg > 7 || snow > 0.6) { B.done(); W.done(); return; }
    const d = new THREE.Vector3(0, 0, -1).applyQuaternion(q), fl = Math.hypot(d.x, d.z) || 1, fx = d.x / fl, fz = d.z / fl, half = THREE.MathUtils.degToRad(cam.fov) / 2, cw = Math.cos(Math.min(1.5, Math.atan(Math.tan(half) * cam.aspect) + 0.3)), seen = (x: number, z: number, R: number) => { const dx = x - p.x, dz = z - p.z, D = Math.hypot(dx, dz); return D < R && (D < 1.2 || d.y < -0.8 || (dx * fx + dz * fz) / D > cw); };
    let st = this.step, R = this.r;
    for (let j = Math.floor((p.z - R) / st); j < (p.z + R) / st; j++) for (let i = Math.floor((p.x - R) / st); i < (p.x + R) / st; i++) {
      const h1 = hash(i, j, 0), h2 = hash(i, j, 1), x = (i + h1) * st, z = (j + h2) * st; if (!seen(x, z, R)) continue; const e = this.edge(x, z); if (e < 0.10 + 0.12 * h1) continue;
      const k = 0.85 + h2 * 0.5; B.put(x, this.height(x, z) + this.offset(x, z) - 0.006, z, h1 * 40, k, k * (1 - snow) * (e < 0.5 ? 1.35 : 1), h2, 0);
    }
    st = 0.42; R = this.rh; const bare = (U.uSeason.value as THREE.Vector4).y > 0.3;
    for (let j = Math.floor((p.z - R) / st); j < (p.z + R) / st; j++) for (let i = Math.floor((p.x - R) / st); i < (p.x + R) / st; i++) {
      const h1 = hash(i, j, 2), h2 = hash(i, j, 3), x = (i + h1) * st, z = (j + h2) * st; if (!seen(x, z, R)) continue; const e = this.edge(x, z); if (e < 0.05) continue;
      const h3 = hash(i, j, 4), h4 = hash(i, j, 5), cl = hash(Math.floor(i / 9), Math.floor(j / 9), 6), wall = e < 1.1 && (this.bil(2, x + 0.8, z) + this.bil(2, x - 0.8, z) + this.bil(2, x, z + 0.8) + this.bil(2, x, z - 0.8)) > 100; let t: readonly [number, number] | null = null, lw = 0.9;
      if (wall && e < 0.7) { if (h3 < 0.6) t = h4 < 0.4 ? HERB.mid : h4 < 0.65 ? HERB.dry : h4 < 0.78 ? HERB.tall : h4 < 0.88 ? HERB.nettle : h4 < 0.95 ? HERB.fern : HERB.dock; }
      else if (e < 0.34) { if (h3 < 0.55) t = h4 < 0.34 ? HERB.tuftA : h4 < 0.62 ? HERB.tuftB : h4 < 0.93 ? HERB.bent : HERB.dandelion; }
      else if (cl < 0.20) { const px = x - p.x, pz = z - p.z; if (h3 < 0.5 && px * px + pz * pz < 110) t = h4 < 0.8 ? HERB.daisy : HERB.clover; } else if (cl < 0.42) { if (h3 < 0.30) t = h4 < 0.85 ? HERB.clover : HERB.daisy; } else if (cl < 0.58) { if (h3 < 0.07) t = h4 < 0.5 ? HERB.dandelion : HERB.tuftB; } else if (h3 < 0.05) t = h4 < 0.5 ? HERB.tuftA : HERB.bent;
      if (!t || (bare && (t === HERB.daisy || t === HERB.dandelion || t === HERB.nettle || t === HERB.fern))) continue; if (t === HERB.daisy || t === HERB.dandelion) lw = 0.3; const sz = t[1] * (0.75 + 0.5 * h1); W.put(x, this.height(x, z) + this.offset(x, z) - 0.012, z, h2 * 40, sz * (1 - snow), 0, t[0], lw);
    }
    B.done(); W.done();
  }
}
