// The city material: one MeshStandardMaterial for everything built, fed by two texture arrays (albedo, normal+ORM).
// Vertex data: _data = (layer, kind, p1, p2), colour = linear tint, a = ambient occlusion. Kinds as in tools/city/kit.py.
import * as THREE from 'three';
import { B, makeNoise } from '../render/shading';
import { FADE_GLSL } from './glsl';

export const LAYERS = ['concrete_board', 'concrete_smooth', 'washed_concrete', 'plaster', 'paint', 'metal', 'corrugated', 'roof_tiles', 'asphalt', 'asphalt_old', 'pavers', 'paving_blocks', 'cobble', 'gravel', 'ballast', 'grass', 'soil', 'wood', 'fabric', 'bark', 'rubber'] as const;
export const TILE = new Float32Array(LAYERS.length).fill(1);
/** x = near detail distance, y = middle distance, z = crossfade width, w = draw distance. */
export const LOD = new THREE.Vector4(42, 150, 10, 900);

export const U: Record<string, THREE.IUniform> = {
  uAlb: { value: null }, uNrm: { value: null }, uTile: { value: TILE }, uRooms: { value: null }, uSigns: { value: null }, uCNoise: { value: null }, uLow: { value: null }, uGrime: { value: null },
  uLod: { value: LOD }, uCam: { value: new THREE.Vector3() }, /** x interior daylight, y share of lit rooms, z street lamps, w wind phase */ uLife: { value: new THREE.Vector4(0.12, 0, 0, 0) }, uSeason: { value: new THREE.Vector4(1, 0, 0, 0) }, uWind: { value: new THREE.Vector3(1, 0, 0.3) },
};
/** Noise is sampled under a private name, because the engine declares its own only for wet materials. */
export function initShared() { if (!U.uCNoise.value) U.uCNoise.value = makeNoise(); }

const VERT_PARS = /* glsl */`
attribute vec4 _data;
#ifdef CITY_INST
	attribute vec4 aInst; // seed, -, fade start, fade direction
	attribute vec3 aAcc; attribute vec3 aTone;
#endif
flat varying vec4 vD; flat varying vec4 vI; varying vec2 vUm; varying vec3 vL; varying vec3 vLV; varying vec3 vCW; varying vec3 vCN;
flat varying vec3 vAcc; flat varying float vFade;
uniform vec4 uLod; uniform vec3 uCam; uniform vec4 uLife;
float cHash( float n ) { return fract( sin( n * 127.1 + 3.7 ) * 43758.5453 ); }
`;
/** Moves blinds and awnings; shared with the shadow pass. */
const MOVE = /* glsl */`
#ifdef CITY_INST
{
	float k = _data.y, s = aInst.x;
	if ( k > 1.5 && k < 2.5 ) {
		float r = cHash( s * 91.0 + _data.w * 1.7 ), a = r < 0.42 ? 0.04 : r < 0.66 ? 0.28 + 0.3 * cHash( s * 31.0 + _data.w ) : r < 0.82 ? 0.72 : 1.0;
		transformed.y += uv.y * ( 1.0 - a );
	} else if ( k > 2.5 && k < 3.5 ) {
		float r = cHash( s * 57.0 ), a = r < 0.60 ? 0.03 : r < 0.72 ? 0.45 : 1.0;
		transformed.y += uv.y * 0.4067 * ( 1.0 - a ); transformed.z -= uv.y * 0.9135 * ( 1.0 - a );
		if ( a < 0.1 ) transformed.y = mix( transformed.y, 2.40, 0.6 * step( 0.01, uv.y ) );
	}
}
#endif
`;
const VERT = /* glsl */`
vD = floor( _data + 0.5 ); vL = transformed;
#ifdef CITY_INST
	vI = aInst; vAcc = aAcc; vUm = uv;
	vec4 cw = modelMatrix * instanceMatrix * vec4( transformed, 1.0 );
	${FADE_GLSL}
	#ifdef USE_COLOR_ALPHA
		if ( _data.z > 0.5 || _data.y > 0.5 ) vColor.rgb *= aTone;
	#endif
	mat3 cm = mat3( instanceMatrix ); vec3 sc = vec3( dot( cm[ 0 ], cm[ 0 ] ), dot( cm[ 1 ], cm[ 1 ] ), dot( cm[ 2 ], cm[ 2 ] ) );
	vLV = ( ( cw.xyz - uCam ) * cm ) / sc; vCN = normalize( cm * objectNormal );
#else
	vec4 cw = modelMatrix * vec4( transformed, 1.0 ); vI = vec4( 0.0 ); vAcc = vec3( 1.0 ); vFade = 0.0; vLV = cw.xyz - uCam; vCN = objectNormal;
	#ifdef CITY_GROUND
		vUm = cw.xz;
	#else
		vUm = uv;
	#endif
#endif
vCW = cw.xyz;
`;
const FADE = /* glsl */`
if ( vFade != 0.0 ) { float ign = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ); if ( vFade < 0.0 ? ign < - vFade : ign >= vFade ) discard; }
`;
const FRAG_PARS = /* glsl */`
precision highp sampler2DArray;
uniform sampler2DArray uAlb, uNrm; uniform float uTile[ ${LAYERS.length} ]; uniform sampler2D uRooms, uSigns, uCNoise, uLow, uGrime;
uniform vec4 uLod, uLife, uSeason; uniform vec3 uCam;
flat varying vec4 vD; flat varying vec4 vI; varying vec2 vUm; varying vec3 vL; varying vec3 vLV; varying vec3 vCW; varying vec3 vCN; flat varying vec3 vAcc; flat varying float vFade;
float cHash( float n ) { return fract( sin( n * 127.1 + 3.7 ) * 43758.5453 ); }
float cHash2( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
vec3 cRoom; float cGlass; vec3 cN; float cRough, cMetal, cAo; bool cFlatN; vec2 cSlope; vec3 cEmit;
// Room behind a window: box 3.4 x 2.5 x 4.5 m, picture taken 3 m in front of the window plane.
vec3 roomAt( vec2 p, vec3 d, float seed, float px ) {
	d.z = min( d.z, -0.02 ); vec2 hs = vec2( 1.7, 1.25 ); vec2 q = vec2( clamp( p.x, -1.69, 1.69 ), clamp( p.y - 1.25, -1.24, 1.24 ) );
	vec3 inv = 1.0 / vec3( abs( d.x ) < 1e-4 ? 1e-4 : d.x, abs( d.y ) < 1e-4 ? 1e-4 : d.y, d.z );
	vec2 tw = ( sign( inv.xy ) * hs - q ) * inv.xy; float t = min( min( tw.x, tw.y ), -4.5 * inv.z );
	vec3 h = vec3( q, 0.0 ) + d * t; float k = 3.0 / ( 3.0 - h.z ); vec2 u = h.xy / hs * k * 0.5 + 0.5;
	float i = floor( cHash( seed * 7.0 ) * 8.0 ); if ( cHash( seed * 11.0 ) > 0.5 ) u.x = 1.0 - u.x; u = clamp( u, 0.006, 0.994 );
	vec2 a = vec2( mod( i, 4.0 ), floor( i / 4.0 ) ); vec3 c = textureLod( uRooms, ( a + u ) * vec2( 0.25, 0.5 ), clamp( log2( px * 150.0 * k ), 0.0, 5.0 ) ).rgb;
	return c * mix( 1.0, 0.55, clamp( -h.z / 4.5, 0.0, 1.0 ) );
}
// Shade of a lived-in window: room, net curtain, drapes, lamps in the evening.
vec3 windowView( vec2 p, vec3 d, float seed, float px ) {
	vec3 r = roomAt( p, d, seed, px ); float on = step( cHash( seed * 17.0 + 0.3 ), uLife.y ); vec3 warm = mix( vec3( 1.0, 0.56, 0.24 ), vec3( 1.0, 0.78, 0.52 ), cHash( seed * 23.0 ) );
	float tv = step( 0.9, cHash( seed * 41.0 ) ) * uLife.y; vec3 light = vec3( uLife.x ) + warm * on * 0.095 + vec3( 0.25, 0.4, 0.7 ) * tv * ( 1.0 - on ) * 0.05; vec3 c = r * light;
	vec2 q = p + d.xy / max( 0.05, -d.z ) * 0.14; float h = cHash( seed * 29.0 ), e = 1.7 - abs( q.x ), w = h < 0.3 ? 0.0 : h < 0.75 ? 0.25 + 0.5 * cHash( seed * 37.0 ) : 0.15;
	float fold = 0.62 + 0.38 * sin( q.x * 46.0 + 3.0 * sin( q.x * 9.0 + seed * 40.0 ) ), soft = smoothstep( 0.012, 0.05, px ); fold = mix( fold, 0.7, soft );
	vec3 cc = mix( vec3( 0.80, 0.78, 0.72 ), cHash( seed * 43.0 ) < 0.5 ? vec3( 0.62, 0.52, 0.38 ) : vec3( 0.42, 0.46, 0.50 ), step( 0.55, cHash( seed * 47.0 ) ) );
	float drape = step( e, w ); c = mix( c, cc * fold * ( vec3( uLife.x ) * 1.5 + warm * on * 0.05 ), drape );
	float net = step( 0.62, cHash( seed * 53.0 ) ) * ( 1.0 - drape ) * 0.62; c = mix( c, vec3( 0.86, 0.86, 0.84 ) * ( 0.6 + 0.4 * fold ) * ( vec3( uLife.x ) * 1.9 + warm * on * 0.058 ), net );
	return c;
}
vec4 cNrm; 
void sampleLayer( float l, vec2 uv, out vec3 a, out vec3 n, out vec2 ra ) {
	vec2 u = uv * vec2( 1.0, -1.0 ) / uTile[ int( l ) ]; a = texture( uAlb, vec3( u, l ) ).rgb; vec4 s = texture( uNrm, vec3( u, l ) ); n.xy = s.xy * 2.0 - 1.0; n.z = sqrt( max( 0.02, 1.0 - dot( n.xy, n.xy ) ) ); ra = s.zw;
}
// Breaks up the repetition of ground textures: two shifted copies, chosen by low frequency noise (after I. Quilez).
void sampleFree( float l, vec2 uv, out vec3 a, out vec3 n, out vec2 ra ) {
	vec2 u = uv * vec2( 1.0, -1.0 ) / uTile[ int( l ) ], dx = dFdx( u ), dy = dFdy( u ); float k = texture2D( uCNoise, uv * 0.011 ).r * 8.0, i = floor( k ), f = fract( k );
	vec2 oa = sin( vec2( 3.0, 7.0 ) * i ), ob = sin( vec2( 3.0, 7.0 ) * ( i + 1.0 ) ); vec3 c1 = textureGrad( uAlb, vec3( u + oa, l ), dx, dy ).rgb, c2 = textureGrad( uAlb, vec3( u + ob, l ), dx, dy ).rgb;
	float w = smoothstep( 0.2, 0.8, f - 0.15 * ( c1.g - c2.g ) * 3.0 ); vec4 s = mix( textureGrad( uNrm, vec3( u + oa, l ), dx, dy ), textureGrad( uNrm, vec3( u + ob, l ), dx, dy ), w );
	a = mix( c1, c2, w ); n.xy = s.xy * 2.0 - 1.0; n.z = sqrt( max( 0.02, 1.0 - dot( n.xy, n.xy ) ) ); ra = s.zw;
}
mat3 cFrame( vec3 eye, vec3 N, vec2 uv ) {
	vec3 q0 = dFdx( eye ), q1 = dFdy( eye ); vec2 s0 = dFdx( uv ), s1 = dFdy( uv ); vec3 a = cross( q1, N ), b = cross( N, q0 ), T = a * s0.x + b * s1.x, Bt = a * s0.y + b * s1.y;
	float m = max( dot( T, T ), dot( Bt, Bt ) ), k = m == 0.0 ? 0.0 : inversesqrt( m ); return mat3( T * k, Bt * k, N );
}
`;
// Facade of context buildings: windows, frames, sills and shutters computed in the wall plane, with a real recess.
const FACADE = /* glsl */`
if ( kind > 19.5 ) {
	float nl = kind - 20.0, bw = vD.z / 30.0, sh = vD.w / 30.0, va = floor( vColor.a * 255.0 + 0.5 ), st = floor( va / 40.0 + 0.01 ), bs = va - st * 40.0; cAo = 1.0;
	vec2 cell = floor( vUm ), f = fract( vUm ) * vec2( bw, sh ); float px = length( fwidth( vCW ) ) * 0.7, hs = cHash2( cell + bs * 7.0 );
	vec3 N = normalize( vCN ), T = normalize( vec3( N.z, 0.0, - N.x ) ), V = normalize( vCW - uCam ); vec3 d = vec3( dot( V, T ), V.y, min( dot( V, N ), -0.05 ) );
	vec2 um = vUm * vec2( bw, sh ); sampleLayer( vD.x, um + bs, alb, nT, ra ); alb *= vColor.rgb;
	float ww = st < 0.5 ? 1.12 : st < 1.5 ? 1.7 : st < 2.5 ? bw - 0.35 : bw - 0.5, hh = st < 0.5 ? 1.35 : st < 1.5 ? 1.4 : st < 2.5 ? 1.7 : min( 1.7, sh - 1.2 ), sy = st < 2.5 ? 0.9 : 1.0;
	bool has = st < 3.5 && cell.y >= 0.0 && cell.y < nl + ( st < 0.5 ? 1.0 : 0.0 );
	if ( st < 1.5 && hs < 0.16 ) { ww *= 0.5; } if ( cell.y >= nl ) { ww = 0.9; hh = 1.0; has = has && hs < 0.6; }
	if ( st > 2.5 && hs < 0.22 ) has = false;
	// plinth and base dirt
	float base = smoothstep( 0.5, 0.0, um.y ); alb *= mix( 1.0, 0.62, base * ( 0.6 + 0.4 * texture2D( uCNoise, vCW.xz * 0.2 + vCW.y * 0.1 ).g ) );
	if ( has ) {
		vec2 c = vec2( bw * 0.5, sy + hh * 0.5 ), q = f - c, h = vec2( ww, hh ) * 0.5, e = abs( q ) - h; float ins = max( e.x, e.y );
		float sill = step( abs( q.x ), h.x + 0.06 ) * step( -h.y - 0.07, q.y ) * step( q.y, -h.y ); alb = mix( alb, vec3( 0.55, 0.54, 0.51 ), sill );
		alb *= 1.0 - 0.38 * smoothstep( 0.55, 0.0, -h.y - 0.07 - q.y ) * step( q.y, -h.y - 0.07 ) * smoothstep( 0.12, 0.0, e.x ) * ( 0.35 + 0.65 * texture2D( uCNoise, vec2( um.x * 1.9, um.y * 0.07 ) ).g );
		if ( st < 0.5 && ww > 0.8 ) { // folding shutters
			float sx = abs( q.x ) - h.x, sw = 0.52; if ( sx > 0.02 && sx < sw && abs( q.y ) < h.y + 0.02 ) { float lou = fract( f.y * 16.0 ), fr = step( sx, 0.07 ) + step( sw - 0.05, sx ) + step( h.y - 0.05, abs( q.y ) ); vec3 sc = bs < 9.0 ? vec3( 0.05, 0.13, 0.08 ) : bs < 18.0 ? vec3( 0.16, 0.05, 0.035 ) : bs < 27.0 ? vec3( 0.13, 0.15, 0.17 ) : vec3( 0.30, 0.22, 0.13 ); alb = sc * ( fr > 0.5 ? 1.0 : mix( 0.55 + 0.75 * lou, 0.9, smoothstep( 0.01, 0.04, px ) ) ); ra = vec2( 0.55, 1.0 ); nT = vec3( 0.0, fr > 0.5 ? 0.0 : 0.35, 0.93 ); }
			if ( sx >= sw && sx < sw + 0.07 && q.y < h.y ) alb *= 0.72; }
		if ( ins < 0.0 ) {
			float dz = 0.17; vec2 p = q + d.xy / -d.z * dz; vec2 e2 = abs( p ) - h;
			if ( max( e2.x, e2.y ) > 0.0 ) { alb *= e2.y > e2.x && q.y > 0.0 ? 0.35 : e2.y > e2.x ? 0.95 : 0.6; }
			else {
				float shade = clamp( ( p.y + h.y ) / hh, 0.0, 1.0 ); float blind = cHash2( cell * 1.7 + bs ), bl = blind < 0.55 ? 0.03 : blind < 0.8 ? 0.35 : blind < 0.93 ? 0.7 : 1.0; float n = ww > 1.3 ? ( ww > 2.6 ? 3.0 : 2.0 ) : ww > 0.8 ? 2.0 : 1.0, mx = abs( fract( ( p.x + h.x ) / ww * n + 0.5 ) - 0.5 ) * ww / n;
				bool frame = -e2.x < 0.065 || -e2.y < 0.065 || ( n > 1.5 && mx < 0.05 && -e2.x > 0.1 );
				if ( 1.0 - shade < bl ) { alb = vec3( 0.62, 0.60, 0.55 ) * mix( 0.75 + 0.35 * abs( fract( p.y * 18.0 ) - 0.5 ) * 2.0, 0.92, smoothstep( 0.01, 0.03, px ) ); ra = vec2( 0.6, 0.8 ); nT = vec3( 0.0, 0.0, 1.0 ); }
				else if ( frame ) { alb = bs < 30.0 ? vec3( 0.78, 0.77, 0.73 ) : vec3( 0.20, 0.13, 0.08 ); ra = vec2( 0.45, 0.85 ); nT = vec3( 0.0, 0.0, 1.0 ); }
				else { cGlass = 1.0; alb = vec3( 0.004 ); ra = vec2( 0.05, 1.0 ); nT = vec3( ( hs - 0.5 ) * 0.012, ( cHash( hs ) - 0.5 ) * 0.012, 1.0 ); cEmit = windowView( vec2( p.x * 0.9, p.y + sy + hh * 0.5 ), d, hs + cell.x * 0.13 + bs, px ); }
				cAo = mix( 0.55, 1.0, smoothstep( 1.0, 0.72, shade ) );
			}
		}
	}
} else
`;
const FRAG_MAP = /* glsl */`
${FADE}
vec3 alb, nT; vec2 ra; float layer = vD.x, kind = vD.y; cGlass = 0.0; cMetal = 0.0; cEmit = vec3( 0.0 ); cAo = vColor.a; cRoom = vec3( 0.0 );
float cPx = length( fwidth( vCW ) ) * 0.7;
#ifdef CITY_GROUND
{
	float dist = length( vCW - uCam ); vec2 g = vCW.xz;
	if ( kind > 10.5 ) { alb = vColor.rgb; nT = vec3( ( texture2D( uCNoise, g * 0.3 + uLife.w * 0.02 ).rg - 0.5 ) * 0.10, 1.0 ); ra = vec2( 0.05, 1.0 ); }
	else {
		sampleFree( layer, g, alb, nT, ra );
		bool lawn = layer == 15.0, asph = layer == 8.0 || layer == 9.0;
		vec4 nz = texture2D( uCNoise, g * 0.007 ), n2 = texture2D( uCNoise, g * 0.061 ), n3 = texture2D( uCNoise, g * 0.53 ); alb *= vColor.rgb;
		vec2 cu = ( g - vec2( -540.0, -520.0 ) ) / vec2( 1100.0, 1000.0 ); vec3 gr = texture2D( uGrime, cu ).rgb, low = texture2D( uLow, cu ).rgb;
		float ll = dot( low, vec3( 0.25, 0.6, 0.15 ) );
		if ( lawn ) {
			// colour of the real lawn from the aerial photo, lightness kept plausible
			vec3 t = low / max( ll, 0.02 ); alb = mix( alb, alb * mix( vec3( 1.0 ), t * vec3( 0.92, 0.84, 1.05 ), 0.6 ), 0.8 ) * clamp( 0.62 + ll * 3.6, 0.72, 1.28 );
			alb *= 0.80 + 0.4 * n2.r; alb = mix( alb, alb * vec3( 1.35, 1.13, 0.72 ), smoothstep( 0.62, 0.95, nz.g ) * 0.55 + uSeason.y * 0.35 ); alb = mix( alb, vec3( 0.055, 0.042, 0.028 ) * ( 0.7 + 0.6 * n3.g ), smoothstep( 0.72, 0.95, gr.b * ( 0.55 + 0.5 * n2.g ) ) * 0.55 );
			// mower tracks, clover patches, thin worn places; overall less yellow and darker than the texture
			float nd = nz.b * 6.28, tr = dot( g, vec2( cos( nd * 0.25 + 0.3 ), sin( nd * 0.25 + 0.3 ) ) ) / 1.1, st = smoothstep( -0.25, 0.25, sin( tr * 3.14159 ) ); alb *= 1.0 + 0.075 * ( st - 0.5 ) * smoothstep( 0.05, 0.6, 1.0 - fwidth( tr ) );
			float cl = smoothstep( 0.60, 0.72, n2.g * 0.7 + n3.r * 0.35 ); alb = mix( alb, alb * vec3( 0.72, 0.90, 0.86 ), cl * 0.55 ); alb = mix( alb, vec3( 0.095, 0.080, 0.050 ), smoothstep( 0.76, 0.90, n2.b * 0.62 + n3.b * 0.38 ) * 0.42 );
			alb = mix( vec3( dot( alb, vec3( 0.3, 0.6, 0.1 ) ) ), alb, 0.84 ) * vec3( 0.90, 0.87, 0.94 ) * 0.76;
			alb *= mix( 0.80, 1.0, smoothstep( 6.0, 32.0, dist ) ); ra.x = 0.9;
		} else if ( asph ) {
			float m = clamp( 0.66 + ll * 1.9, 0.78, 1.22 ); alb *= m; alb *= 0.84 + 0.32 * n2.r; alb = mix( alb, alb * vec3( 0.80, 0.81, 0.84 ), gr.r * 0.8 * ( 0.6 + 0.4 * n2.b ) ); ra.x = mix( ra.x, ra.x - 0.17, gr.r );
			alb = mix( alb, alb * vec3( 0.66, 0.63, 0.58 ), gr.g * ( 0.35 + 0.65 * n2.g ) * 0.8 ); // gutter dirt
			alb *= 1.0 - 0.45 * smoothstep( 0.80, 0.90, n3.r * 0.55 + n2.b * 0.5 ) * 0.6; // oil and chewing gum
			alb = mix( alb, vec3( 0.10, 0.075, 0.045 ), smoothstep( 0.66, 0.8, n3.g ) * gr.b * ( 0.25 + 0.5 * uSeason.z ) * 0.5 );
		} else { alb *= clamp( 0.7 + ll * 1.5, 0.8, 1.2 ) * ( 0.84 + 0.32 * n2.r ); alb = mix( alb, alb * vec3( 0.66, 0.66, 0.55 ), gr.g * ( 0.4 + 0.6 * n2.g ) * 0.8 ); }
		// Far away the lawn and the roads take the plain photo colour.
		cAo = 1.0;
	}
	#ifdef CITY_DECAL
		if ( kind > 7.5 && kind < 8.5 ) { vec2 cu = ( g - vec2( -540.0, -520.0 ) ) / vec2( 1100.0, 1000.0 ); float wr = texture2D( uGrime, cu ).r, n = texture2D( uCNoise, g * 0.9 ).g * 0.45 + texture2D( uCNoise, g * 3.7 ).b * 0.35 + texture2D( uCNoise, g * 0.11 ).r * 0.3;
			float wear = vD.z / 255.0 * 0.62 + wr * 0.30; if ( n < wear - 0.12 ) discard; alb = vColor.rgb * ( 0.80 + 0.22 * n ) * mix( 1.0, 0.72, smoothstep( wear + 0.16, wear - 0.1, n ) ); ra = vec2( 0.62, 1.0 ); }
	#endif
}
#else
{
	${FACADE}
	if ( kind > 0.5 && kind < 1.5 ) { // room behind glass
		cGlass = 1.0; alb = vec3( 0.004 ); ra = vec2( 0.045, 1.0 ); float w = cHash( vI.x * 13.0 + vD.w );
		nT = vec3( ( w - 0.5 ) * 0.014, ( cHash( w ) - 0.5 ) * 0.014, 1.0 ); cEmit = windowView( vL.xy, vLV / max( 1e-3, length( vLV ) ), vI.x, cPx );
		if ( vD.z > 0.5 ) { // far level: frame drawn instead of modelled
			float m = abs( fract( vL.x / 1.1 ) - 0.5 ) * 1.1; if ( m > 0.50 ) { cGlass = 0.0; alb = vec3( 0.55 ); cEmit = vec3( 0.0 ); ra.x = 0.5; }
			float r = cHash( vI.x * 91.0 + vD.w * 1.7 ); if ( vL.y > 2.25 - 1.4 * ( r < 0.42 ? 0.04 : r < 0.66 ? 0.4 : r < 0.82 ? 0.72 : 1.0 ) ) { cGlass = 0.0; alb = vec3( 0.50, 0.49, 0.45 ); cEmit = vec3( 0.0 ); ra.x = 0.6; } }
	} else if ( kind > 5.5 && kind < 6.5 ) { // stair glass
		cGlass = 1.0; alb = vec3( 0.01, 0.014, 0.013 ); ra = vec2( 0.08, 1.0 ); nT = vec3( 0.0, 0.0, 1.0 ); cEmit = vec3( 0.05, 0.05, 0.048 ) * uLife.x * 4.0 + vec3( 0.55, 0.50, 0.40 ) * uLife.z * 0.012 * ( 0.7 + 0.3 * sin( vUm.y * 6.0 ) );
	} else if ( kind > 1.5 && kind < 2.5 ) { // roller blind
		float y = vUm.y / 0.052, s = fract( y ), far = smoothstep( 0.008, 0.03, cPx ); alb = mix( vec3( 0.60, 0.585, 0.54 ), vec3( 0.47, 0.45, 0.40 ), step( 0.6, cHash( floor( vI.x * 64.0 ) + 2.0 ) ) ) * mix( 0.72 + 0.32 * smoothstep( 0.0, 0.25, s ), 0.95, far ); nT = normalize( vec3( 0.0, ( s - 0.45 ) * 0.9 * ( 1.0 - far ), 1.0 ) ); ra = vec2( 0.5, 1.0 ); alb *= 0.86 + 0.2 * texture2D( uCNoise, vCW.xy * 0.4 + vCW.z * 0.3 ).r; cAo = 0.85;
	} else if ( kind > 2.5 && kind < 3.5 ) { // awning cloth with woven stripes
		sampleLayer( layer, vUm, alb, nT, ra ); float s = step( 0.5, fract( vUm.x / 0.34 ) ); alb *= mix( vAcc, vec3( 0.83, 0.78, 0.66 ), s * step( 0.35, cHash( vI.x * 3.0 ) ) ); alb *= 0.8 + 0.25 * texture2D( uCNoise, vUm * 0.3 + vI.x ).r; cAo = 1.0;
	} else if ( kind > 3.5 && kind < 4.5 ) { alb = vColor.rgb * 0.8; nT = vec3( 0.0, 0.0, 1.0 ); ra = vec2( 0.35, 1.0 ); cEmit = vColor.rgb * uLife.z * 1.2;
	} else if ( kind > 6.5 && kind < 7.5 ) { // printed sign
		vec2 su = vUm; 
		#ifdef CITY_INST
			if ( vD.z > 3.5 ) su = vAcc.xy + vUm * vec2( vAcc.z, 0.01953125 ); else if ( vD.z > 0.5 && ( vD.z < 1.5 || vD.z > 2.5 ) ) su = vAcc.xy + vUm * vec2( vAcc.z, vAcc.z * ( vD.w > 0.5 ? vD.w / 64.0 : 1.0 ) );
		#endif
		vec4 s = texture2D( uSigns, su ); if ( s.a < 0.5 ) discard; alb = s.rgb; nT = vec3( 0.0, 0.0, 1.0 ); ra = vec2( 0.35, 1.0 ); cAo = 1.0;
		if ( vD.z > 1.5 && vD.z < 2.5 ) cEmit = s.rgb * uLife.z * 0.06; if ( vD.z > 2.5 && vD.z < 3.5 ) alb = vec3( 0.34, 0.35, 0.35 );
	} else if ( kind > 10.5 && kind < 11.5 ) { alb = vColor.rgb * 0.5; nT = vec3( ( texture2D( uCNoise, vCW.xz * 0.6 + uLife.w * 0.05 ).rg - 0.5 ) * 0.12, 1.0 ); ra = vec2( 0.05, 1.0 );
	} else if ( kind > 11.5 && kind < 12.5 ) { // wire mesh
		vec2 q = vec2( vUm.x + vUm.y, vUm.x - vUm.y ) / 0.07, w = fwidth( q ) * 0.75 + 0.045, d = abs( fract( q ) - 0.5 ); float ign = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ); float c = max( smoothstep( w.x, w.x * 0.4, d.x ) * min( 1.0, 0.045 / w.x * 1.6 ), smoothstep( w.y, w.y * 0.4, d.y ) * min( 1.0, 0.045 / w.y * 1.6 ) ); if ( c < 0.08 + 0.84 * ign ) discard; alb = vColor.rgb * 0.45; nT = vec3( 0.0, 0.0, 1.0 ); ra = vec2( 0.5, 1.0 );
	} else if ( kind > 12.5 && kind < 13.5 ) { bool on = abs( vAcc.x - vD.z ) < 0.25; alb = vColor.rgb * 0.06; nT = vec3( 0.0, 0.0, 1.0 ); ra = vec2( 0.15, 1.0 ); if ( on ) cEmit = vColor.rgb * 5.0;
	} else if ( kind < 19.5 ) {
		vec2 u = vUm; 
		#ifdef CITY_INST
			u += vec2( cHash( vI.x * 5.0 ), cHash( vI.x * 9.0 ) ) * 3.0 * step( 0.5, vD.z );
		#endif
		sampleLayer( layer, u, alb, nT, ra ); alb *= vColor.rgb; if ( kind > 4.5 && kind < 5.5 ) alb *= vAcc; if ( layer == 5.0 ) cMetal = 0.9;
		if ( layer < 4.0 ) { // weathering of mineral walls: clouds of tone, rain streaks, moss at the foot and on ledges
			vec3 N = normalize( vCN ); float hz = abs( N.x ) > abs( N.z ) ? vCW.z : vCW.x; vec4 a = texture2D( uCNoise, vec2( hz, vCW.y ) * 0.023 ), b = texture2D( uCNoise, vec2( hz * 0.83, vCW.y * 0.035 ) ), c = texture2D( uCNoise, vec2( hz * 0.21 + 0.3, vCW.y * 0.017 ) );
			float side = 1.0 - abs( N.y ), streak = smoothstep( 0.56, 0.95, b.g * 0.62 + c.r * 0.5 ) * side; alb *= 0.86 + 0.28 * a.r; alb = mix( alb, alb * vec3( 0.56, 0.54, 0.49 ), streak * 0.62 );
			alb = mix( alb, alb * vec3( 1.10, 1.08, 1.02 ), smoothstep( 0.66, 0.98, c.g * 0.6 + b.b * 0.5 ) * side * 0.7 ); alb = mix( alb, alb * vec3( 0.55, 0.57, 0.45 ), smoothstep( 0.4, 1.0, N.y ) * ( 0.35 + 0.5 * a.g ) );
			float north = smoothstep( 0.2, 1.0, - N.z ); alb = mix( alb, alb * vec3( 0.80, 0.84, 0.74 ), north * smoothstep( 0.5, 0.9, a.g ) * 0.6 );
		}
	}
}
#endif
diffuseColor.rgb = alb; cRough = ra.x; cAo *= mix( 1.0, ra.y, 0.7 ); diffuseColor.rgb *= mix( 1.0, cAo, 0.25 );
`;
const FRAG_NRM = /* glsl */`
#if ! defined( CITY_PLAIN )
	if ( dot( nT.xy, nT.xy ) > 1e-7 ) { mat3 fr;
		if ( kind > 19.5 || ( kind > 0.5 && kind < 2.5 ) ) { vec3 N = normalize( vCN ), T = normalize( vec3( N.z, 1e-4, - N.x ) ); fr = mat3( ( viewMatrix * vec4( T, 0.0 ) ).xyz, ( viewMatrix * vec4( cross( N, T ), 0.0 ) ).xyz, normal ); }
		else fr = cFrame( - vViewPosition, normal, vUm );
		normal = normalize( fr * nT ); }
#endif
`;
const FRAG_REFL = /* glsl */`
if ( cGlass > 0.5 ) { // windows mirror the opposite houses and trees, which the sky probe does not know
	vec3 rd = ( vec4( reflect( - geometryViewDir, normal ), 0.0 ) * viewMatrix ).xyz; float az = atan( rd.x, rd.z ), n = texture2D( uCNoise, vec2( az * 0.9 + vCW.x * 0.004, vCW.z * 0.004 ) ).g, hb = step( 0.55, texture2D( uCNoise, vec2( az * 0.35 + vCW.z * 0.002, 0.37 ) ).r );
	float sky = mix( 0.10 + 0.16 * n, 0.30, hb ) - vCW.y * 0.006, m = smoothstep( sky + 0.02, sky - 0.02, rd.y ); radiance = mix( radiance, radiance * mix( vec3( 0.20, 0.23, 0.15 ), vec3( 0.42, 0.41, 0.38 ), hb ) * ( 0.7 + 0.6 * n ), m );
}
`;
export interface CityOpts { inst?: boolean; ground?: boolean; decal?: boolean }
export function cityMaterial(o: CityOpts): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  m.defines = { STANDARD: '', ...(o.inst ? { CITY_INST: 1 } : {}), ...(o.ground ? { CITY_GROUND: 1, BERN_SOIL: '( layer > 14.5 && layer < 16.5 ? 1.0 : layer > 12.5 && layer < 14.5 ? 0.7 : 0.0 )' } : {}), ...(o.decal ? { CITY_DECAL: 1 } : {}) };
  if (o.decal) { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -4; }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    const hasUv = !o.ground;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + (hasUv ? '#ifndef USE_UV\n\t\n#endif\n' : '') + VERT_PARS).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + MOVE).replace('#include <project_vertex>', VERT + '#include <project_vertex>');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG_PARS).replace('#include <map_fragment>', FRAG_MAP).replace('#include <color_fragment>', '')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = cRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = cMetal;').replace('#include <normal_fragment_maps>', FRAG_NRM)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += cEmit * ( 1.0 - 0.1 * cGlass );').replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nif ( cGlass > 0.5 ) { material.specularColor = vec3( 0.085 ); material.specularColorBlended = vec3( 0.085 ); }')
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n' + FRAG_REFL).replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= cAo; reflectedLight.indirectSpecular *= cGlass > 0.5 ? 1.0 : cAo * cAo; reflectedLight.directDiffuse *= mix( 1.0, cAo, 0.35 );');
  };
  m.customProgramCacheKey = () => 'city' + JSON.stringify(o);
  return m;
}
/** Shadow pass with the same moving parts. */
export function cityDepthMaterial(): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.defines = { CITY_INST: 1 };
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 _data; attribute vec4 aInst;\nfloat cHash( float n ) { return fract( sin( n * 127.1 + 3.7 ) * 43758.5453 ); }').replace('#include <begin_vertex>', '#include <begin_vertex>\n' + MOVE); };
  m.customProgramCacheKey = () => 'citydepth'; return m;
}
export const windPhase = () => B[19];
