// HDR pipeline: MSAA scene -> ambient occlusion, wet reflections, metering, bloom, depth of field -> filmic output.
import * as THREE from 'three';
import type { EngineQuality } from '../core/quality';
import { PERF } from '../core/perf';
import type { Environment } from './environment';
import { Fx } from './fx';

const DEPTH = /* glsl */`
uniform sampler2D tDepth; uniform vec2 uNF; uniform vec2 uTan;
float viewZ( vec2 uv ) { float d = texture2D( tDepth, uv ).r; return uNF.x * uNF.y / ( uNF.y - d * ( uNF.y - uNF.x ) ); }
vec3 viewPos( vec2 uv ) { vec2 sz = vec2( textureSize( tDepth, 0 ) ); uv = ( floor( uv * sz ) + 0.5 ) / sz; float z = viewZ( uv ); return vec3( ( uv * 2.0 - 1.0 ) * uTan * z, - z ); }
vec3 viewPosZ( vec2 uv, float z ) { return vec3( ( uv * 2.0 - 1.0 ) * uTan * z, - z ); }
float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
// Normal from the smaller depth differences, so silhouettes keep clean normals.
vec3 normalAt( vec2 uv, vec3 p, vec2 px ) {
	vec3 a = viewPos( uv + vec2( px.x, 0.0 ) ) - p, b = p - viewPos( uv - vec2( px.x, 0.0 ) ), c = viewPos( uv + vec2( 0.0, px.y ) ) - p, d = p - viewPos( uv - vec2( 0.0, px.y ) );
	return normalize( cross( abs( a.z ) < abs( b.z ) ? a : b, abs( c.z ) < abs( d.z ) ? c : d ) );
}`;

// Ground truth style horizon AO: cosine weighted visibility over SLICES directions.
const AO = DEPTH + /* glsl */`
uniform vec2 uPx; uniform float uR; varying vec2 vUv;
void main() {
	float z = viewZ( vUv );
	if ( z > 160.0 ) { gl_FragColor = vec4( 1.0, min( z, 6e4 ), 0.0, 1.0 ); return; }
	vec2 uv0 = ( floor( vUv / uPx ) + 0.5 ) * uPx; z = viewZ( uv0 ); vec3 p = viewPosZ( uv0, z ), n = normalAt( uv0, p, uPx ), v = normalize( - p );
	float r = uR * ( 1.0 + z * 0.05 ), rs = r / ( uTan.y * z ) * 0.5; rs = min( rs, 0.22 );
	float ns = ign( gl_FragCoord.xy ), nj = ign( gl_FragCoord.xy + 17.3 ), vis = 0.0;
	if ( rs < uPx.y * 1.5 ) { gl_FragColor = vec4( 1.0, z, 0.0, 1.0 ); return; }
	for ( int s = 0; s < SLICES; s ++ ) {
		float ph = ( float( s ) + ns ) * 3.14159265 / float( SLICES ); vec2 o = vec2( cos( ph ), sin( ph ) );
		vec3 dir = vec3( o, 0.0 ), ort = dir - dot( dir, v ) * v, ax = normalize( cross( ort, v ) ), pn = n - ax * dot( n, ax );
		float pl = length( pn ), sg = sign( dot( ort, pn ) ), cn = clamp( dot( pn, v ) / max( pl, 1e-4 ), 0.0, 1.0 ), g = sg * acos( cn );
		vec2 h = vec2( - 1.0 );
		for ( int k = 0; k < STEPS; k ++ ) {
			float t = ( float( k ) + nj ) / float( STEPS ); t = t * t + 0.012; vec2 d = o * rs * t * vec2( uTan.y / uTan.x, 1.0 );
			vec3 a = viewPos( uv0 + d ) - p, b = viewPos( uv0 - d ) - p; float la = length( a ), lb = length( b );
			float fa = clamp( 1.0 - ( la / r ) * ( la / r ), 0.0, 1.0 ), fb = clamp( 1.0 - ( lb / r ) * ( lb / r ), 0.0, 1.0 );
			h.x = max( h.x, mix( - 1.0, dot( a, v ) / la, fa ) ); h.y = max( h.y, mix( - 1.0, dot( b, v ) / lb, fb ) );
		}
		float h0 = - acos( clamp( h.y, - 1.0, 1.0 ) ), h1 = acos( clamp( h.x, - 1.0, 1.0 ) );
		h0 = g + max( h0 - g, - 1.5708 ); h1 = g + min( h1 - g, 1.5708 );
		float sn = sin( g );
		vis += pl * 0.25 * ( ( cn + 2.0 * h0 * sn - cos( 2.0 * h0 - g ) ) + ( cn + 2.0 * h1 * sn - cos( 2.0 * h1 - g ) ) );
	}
	vis = clamp( vis / float( SLICES ), 0.0, 1.0 );
	gl_FragColor = vec4( mix( vis, 1.0, smoothstep( 90.0, 160.0, z ) ), z, 0.0, 1.0 );
}`;
const AO_BLUR = /* glsl */`
uniform sampler2D tA; uniform vec2 uD; varying vec2 vUv;
void main() {
	vec2 c = texture2D( tA, vUv ).rg; float s = c.r, w = 1.0;
	for ( int i = 1; i <= 3; i ++ ) for ( int j = -1; j <= 1; j += 2 ) {
		vec2 a = texture2D( tA, vUv + uD * float( i * j ) ).rg; float k = exp( - abs( a.g - c.g ) / ( 0.04 + c.g * 0.02 ) * 2.0 ) * ( 1.0 - float( i ) * 0.2 );
		s += a.r * k; w += k;
	}
	gl_FragColor = vec4( s / w, c.g, 0.0, 1.0 );
}`;

// Reflections on wet ground. The scene alpha stores 1 - reflectivity for registered wet materials.
const SSR = DEPTH + /* glsl */`
uniform sampler2D tScene; uniform mat4 uProj; uniform mat3 uView; uniform vec2 uPx; varying vec2 vUv;
void main() {
	float k = 1.0 - texture2D( tScene, vUv ).a;
	gl_FragColor = vec4( 0.0 );
	if ( k < 0.02 ) return;
	float z = viewZ( vUv ); if ( z > 140.0 ) return;
	vec3 p = viewPosZ( vUv, z ), n = uView * vec3( 0.0, 1.0, 0.0 ), rd = reflect( normalize( p ), n );
	float len = min( 60.0, 6.0 + z * 2.0 ), j = ign( gl_FragCoord.xy );
	vec3 hit = vec3( 0.0 ); float conf = 0.0, pt = 0.0;
	for ( int i = 0; i < 28; i ++ ) {
		float u = ( float( i ) + j ) / 28.0, t = 0.08 + len * u * u; vec3 q = p + rd * t;
		if ( q.z > - uNF.x ) break;
		vec2 s = q.xy / ( - q.z * uTan ) * 0.5 + 0.5;
		if ( any( lessThan( s, vec2( 0.0 ) ) ) || any( greaterThan( s, vec2( 1.0 ) ) ) ) break;
		float d = - q.z - viewZ( s );
		if ( d > 0.0 && d < 0.35 + ( t - pt ) * 1.6 ) {
			float a = pt, b = t;
			for ( int m = 0; m < 5; m ++ ) { float c = ( a + b ) * 0.5; vec3 e = p + rd * c; vec2 f = e.xy / ( - e.z * uTan ) * 0.5 + 0.5; if ( - e.z - viewZ( f ) > 0.0 ) b = c; else a = c; s = f; }
			vec2 ed = smoothstep( vec2( 0.0 ), vec2( 0.06 ), s ) * smoothstep( vec2( 0.0 ), vec2( 0.06 ), 1.0 - s );
			hit = min( texture2D( tScene, s ).rgb, vec3( 60.0 ) ); conf = ed.x * ed.y * ( 1.0 - u * u ); break;
		}
		pt = t;
	}
	gl_FragColor = vec4( hit * conf, conf );
}`;

const METER = /* glsl */`
uniform sampler2D tScene; varying vec2 vUv;
void main() { float s = 0.0; for ( int i = 0; i < 16; i ++ ) { vec2 o = ( vec2( float( i % 4 ), float( i / 4 ) ) - 1.5 ) / 4.0 / 32.0; vec3 c = texture2D( tScene, vUv + o ).rgb; s += log2( clamp( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ), 1e-4, 40.0 ) ); } gl_FragColor = vec4( s / 16.0, 0.0, 0.0, 1.0 ); }`;
// Blends the metered mean with the level expected from sun, sky and interior, then follows it slowly.
const ADAPT = /* glsl */`
uniform sampler2D tM, tPrev; uniform float uExpect, uMix, uUp, uDown, uSnap;
void main() {
	float s = 0.0, w = 0.0;
	for ( int y = 0; y < 16; y ++ ) for ( int x = 0; x < 16; x ++ ) { vec2 u = ( vec2( float( x ), float( y ) ) + 0.5 ) / 16.0; vec2 q = u * 2.0 - 1.0; q.y += 0.25; float k = exp( - dot( q, q ) * 1.3 ); s += texture2D( tM, u ).r * k; w += k; }
	float t = mix( uExpect, clamp( s / w, uExpect - 3.0, uExpect + 2.5 ), uMix ), p = texture2D( tPrev, vec2( 0.5 ) ).r;
	gl_FragColor = vec4( uSnap > 0.5 ? t : p + ( t - p ) * ( t > p ? uUp : uDown ), 0.0, 0.0, 1.0 );
}`;

const BLOOM_DOWN = /* glsl */`
uniform sampler2D tA, tExp; uniform vec2 uD; uniform float uFirst, uKey; varying vec2 vUv;
vec3 f( vec2 o ) { vec3 c = min( texture2D( tA, vUv + o * uD ).rgb, vec3( 3000.0 ) ); return c; }
void main() {
	vec3 a = f( vec2( - 1.0, - 1.0 ) ), b = f( vec2( 1.0, - 1.0 ) ), c = f( vec2( - 1.0, 1.0 ) ), d = f( vec2( 1.0, 1.0 ) ), s;
	if ( uFirst > 0.5 ) {
		float e = uKey * exp2( - texture2D( tExp, vec2( 0.5 ) ).r );
		// Only light far above paper white scatters visibly in the lens; Karis weights remove fireflies.
		#define T( v ) { v *= e; float l = max( v.r, max( v.g, v.b ) ); v *= smoothstep( 3.0, 9.0, l ); v = min( v, vec3( 90.0 ) ); v /= 1.0 + max( v.r, max( v.g, v.b ) ) * 0.04; }
		T( a ) T( b ) T( c ) T( d )
	}
	gl_FragColor = vec4( ( a + b + c + d ) * 0.25, 1.0 );
}`;
const BLOOM_UP = /* glsl */`
uniform sampler2D tA, tB; uniform vec2 uD; uniform float uK; varying vec2 vUv;
void main() { vec3 s = vec3( 0.0 ); for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) { float w = ( x == 0 ? 2.0 : 1.0 ) * ( y == 0 ? 2.0 : 1.0 ); s += texture2D( tA, vUv + vec2( float( x ), float( y ) ) * uD ).rgb * w; } gl_FragColor = vec4( texture2D( tB, vUv ).rgb + s / 16.0 * uK, 1.0 ); }`;

const DOF = DEPTH + /* glsl */`
uniform sampler2D tScene; uniform vec4 uLens; uniform vec2 uPx; varying vec2 vUv;
float coc( float z ) { return clamp( uLens.y * abs( z - uLens.x ) / max( z, 0.01 ) * ( uLens.x > 900.0 ? 0.0 : 1.0 ), 0.0, uLens.z ); }
void main() {
	float z = viewZ( vUv ), c0 = coc( z ); vec3 s = min( texture2D( tScene, vUv ).rgb, vec3( 80.0 ) ); float w = 1.0, a = ign( gl_FragCoord.xy ) * 6.283; float R = uLens.z;
	for ( int i = 0; i < TAPS; i ++ ) {
		float r = sqrt( ( float( i ) + 0.5 ) / float( TAPS ) ) * R, t = float( i ) * 2.39996 + a; vec2 uv = vUv + vec2( cos( t ), sin( t ) ) * r * uPx;
		float zs = viewZ( uv ), c = coc( zs ); if ( zs > z ) c = min( c, c0 * 2.0 );
		float k = smoothstep( r - 1.0, r + 1.0, c ); s += min( texture2D( tScene, uv ).rgb, vec3( 80.0 ) ) * k; w += k;
	}
	gl_FragColor = vec4( s / w, 1.0 );
}`;

const FINAL = /* glsl */`
uniform sampler2D tScene, tAo, tSsr, tBloom, tExp, tDepth; uniform vec2 uPx, uAoPx; uniform vec3 uWb, uSkyH, uSkyZ; uniform float uKey, uEv, uBloom, uT, uSharp, uGrain, uVig, uFlashK; uniform vec2 uNF; uniform mat3 uViewInv; uniform vec2 uTan; varying vec2 vUv;
// AgX (Troy Sobotka), polynomial fit by Benjamin Wrensch, with a slight contrast look.
vec3 agx( vec3 v ) {
	const mat3 i = mat3( 0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104 );
	v = i * v; v = clamp( ( log2( max( v, 1e-10 ) ) + 12.47393 ) / 16.5, 0.0, 1.0 );
	vec3 x2 = v * v, x4 = x2 * x2;
	v = 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + 0.4298 * x2 + 0.1191 * v - 0.00232;
	float l = dot( v, vec3( 0.2126, 0.7152, 0.0722 ) );
	v = pow( max( v, 0.0 ), vec3( 1.16 ) ); l = pow( max( l, 0.0 ), 1.16 ); v = l + ( v - l ) * 1.14;
	const mat3 o = mat3( 1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116 );
	return clamp( o * v, 0.0, 1.0 );
}
float vz( vec2 uv ) { float d = texture2D( tDepth, uv ).r; return uNF.x * uNF.y / ( uNF.y - d * ( uNF.y - uNF.x ) ); }
// Depth aware upsampling of half resolution buffers.
float aoUp( float z ) {
	vec2 f = vUv / uAoPx - 0.5, b = ( floor( f ) + 0.5 ) * uAoPx; f = fract( f ); float s = 0.0, w = 1e-4;
	for ( int i = 0; i < 4; i ++ ) { vec2 o = vec2( float( i & 1 ), float( i >> 1 ) ); vec2 a = texture2D( tAo, b + o * uAoPx ).rg; float k = ( mix( 1.0 - f.x, f.x, o.x ) * mix( 1.0 - f.y, f.y, o.y ) + 0.02 ) / ( 0.02 + abs( a.g - z ) / ( 0.5 + z * 0.05 ) ); s += a.r * k; w += k; }
	return s / w;
}
vec3 tap( vec2 o ) { return texture2D( tScene, vUv + o * uPx ).rgb; }
void main() {
	vec4 sc = texture2D( tScene, vUv ); vec3 c = sc.rgb;
	float ex = uKey * exp2( uEv - texture2D( tExp, vec2( 0.5 ) ).r );
	#ifdef SHARPEN
		// Contrast adaptive sharpening recovers the softness of the resolve and of dynamic resolution.
		vec3 a = tap( vec2( 0.0, 1.0 ) ), b = tap( vec2( 0.0, - 1.0 ) ), d = tap( vec2( 1.0, 0.0 ) ), e = tap( vec2( - 1.0, 0.0 ) );
		vec3 mn = min( c, min( min( a, b ), min( d, e ) ) ), mx = max( c, max( max( a, b ), max( d, e ) ) );
		vec3 am = sqrt( clamp( min( mn, 2.0 / ex - mx ) / max( mx, 1e-5 ), 0.0, 1.0 ) ), w = - am * uSharp;
		c = clamp( ( c + ( a + b + d + e ) * w ) / ( 1.0 + 4.0 * w ), mn, mx );
	#endif
	#ifdef USE_SSR
		float k = 1.0 - sc.a;
		if ( k > 0.02 ) {
			vec4 r = texture2D( tSsr, vUv );
			if ( r.a > 0.001 ) {
				vec3 rd = uViewInv * normalize( vec3( ( vUv * 2.0 - 1.0 ) * uTan, - 1.0 ) ); float y = abs( rd.y );
				c = max( c - mix( uSkyH, uSkyZ, sqrt( y ) ) * k * r.a, c * 0.12 ) + r.rgb * k;
			}
		}
	#endif
	#ifdef USE_AO
		float z = vz( vUv );
		if ( z < 160.0 ) {
			float ao = aoUp( z ), l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) * ex;
			// Occlusion belongs to indirect light: bright sunlit pixels keep most of their energy. Colour bleeding lifts light surfaces.
			vec3 al = clamp( c * ex * 1.1, 0.0, 0.8 ); vec3 mb = max( vec3( ao ), ( ( ao * ( 2.0404 * al - 0.3324 ) + ( - 4.7951 * al + 0.6417 ) ) * ao + ( 2.7552 * al + 0.6903 ) ) * ao );
			c *= mix( mb, vec3( 1.0 ), 0.55 * smoothstep( 0.25, 1.1, l ) );
		}
	#endif
	c *= ex;
	#ifdef USE_BLOOM
		c += texture2D( tBloom, vUv ).rgb * uBloom;
	#endif
	c *= uWb;
	vec2 q = vUv - 0.5; c *= 1.0 - uVig * dot( q, q ) * 1.3;
	c = agx( c );
	float n = ign2( gl_FragCoord.xy ); 
	c += ( n - 0.5 ) * ( uGrain * ( 1.0 - 0.6 * c ) + 1.0 / 255.0 );
	gl_FragColor = vec4( c, 1.0 );
}`.replace('void main() {\n\tvec4 sc', 'float ign2( vec2 p ) { p += fract( uT ) * vec2( 47.0, 17.0 ); return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }\nvoid main() {\n\tvec4 sc');

export interface Lens { /** Focus distance in metres. */ focus: number; /** f-number, 0 = depth of field off. */ fstop: number }

export class Pipeline {
  /** Photographic controls, used by photo mode and cutscenes. */
  ev = 0; lens: Lens = { focus: 8, fstop: 0 }; scale = 1; photo = false; aoRadius = 1.1;
  private main!: THREE.WebGLRenderTarget; private ao: THREE.WebGLRenderTarget[] = []; private ssr!: THREE.WebGLRenderTarget; private dofRt: THREE.WebGLRenderTarget | null = null;
  private bloom: THREE.WebGLRenderTarget[] = []; private meter: THREE.WebGLRenderTarget; private exp: THREE.WebGLRenderTarget[];
  private fAo: Fx; private fBlur: Fx; private fSsr: Fx; private fMeter: Fx; private fAdapt: Fx; private fDown: Fx; private fUp: Fx; private fDof: Fx; private fFinal: Fx;
  private w = 0; private h = 0; private cssW = 0; private cssH = 0; private snap = 3; private t = 0; expected = 0; private wb = new THREE.Vector3(1, 1, 1);

  constructor(private gl: THREE.WebGLRenderer, private q: EngineQuality) {
    const V2 = () => ({ value: new THREE.Vector2() }), T = () => ({ value: null as THREE.Texture | null }), N = (v: number) => ({ value: v });
    const dep = () => ({ tDepth: T(), uNF: V2(), uTan: V2() });
    this.fAo = new Fx(AO, { ...dep(), uPx: V2(), uR: N(1) }, { SLICES: q.aoSlices, STEPS: q.mobile ? 4 : 6 });
    this.fBlur = new Fx(AO_BLUR, { tA: T(), uD: V2() });
    this.fSsr = new Fx(SSR, { ...dep(), tScene: T(), uProj: { value: new THREE.Matrix4() }, uView: { value: new THREE.Matrix3() }, uPx: V2() });
    this.fMeter = new Fx(METER, { tScene: T() });
    this.fAdapt = new Fx(ADAPT, { tM: T(), tPrev: T(), uExpect: N(0), uMix: N(0.45), uUp: N(0), uDown: N(0), uSnap: N(1) });
    this.fDown = new Fx(BLOOM_DOWN, { tA: T(), tExp: T(), uD: V2(), uFirst: N(0), uKey: N(1) });
    this.fUp = new Fx(BLOOM_UP, { tA: T(), tB: T(), uD: V2(), uK: N(1) });
    this.fDof = new Fx(DOF, { ...dep(), tScene: T(), uLens: { value: new THREE.Vector4() }, uPx: V2() }, { TAPS: 72 });
    this.fFinal = new Fx(FINAL, { ...dep(), tScene: T(), tAo: T(), tSsr: T(), tBloom: T(), tExp: T(), uPx: V2(), uAoPx: V2(), uWb: { value: this.wb }, uSkyH: { value: new THREE.Color() }, uSkyZ: { value: new THREE.Color() }, uKey: N(0.18), uEv: N(0), uBloom: N(0.016), uT: N(0), uSharp: N(0.1), uGrain: N(0.011), uVig: N(0.22), uFlashK: N(0), uViewInv: { value: new THREE.Matrix3() } }, { SHARPEN: 1, USE_BLOOM: 1, ...(q.ao ? { USE_AO: 1 } : {}), ...(q.ssr ? { USE_SSR: 1 } : {}) });
    this.small = q.lite && this.probeSmall(q.msaa);
    const small = (w: number) => new THREE.WebGLRenderTarget(w, w, { type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.meter = small(32); this.exp = [small(1), small(1)];
  }
  get size() { return { w: this.w, h: this.h }; }
  /** 32 bit HDR format: half the memory traffic of RGBA16F on tile based GPUs. Needs no alpha, so only without wet reflections. */
  private small = false;
  private rt(w: number, h: number, format: THREE.PixelFormat = THREE.RGBAFormat) { const s = this.small && format === THREE.RGBAFormat; return new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: s ? THREE.UnsignedInt101111Type : THREE.HalfFloatType, format: s ? THREE.RGBFormat : format, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); }
  setSize(cssW: number, cssH: number) { this.cssW = cssW; this.cssH = cssH; this.alloc(); }
  /** Depth of field is the only effect on phones that reads depth; the texture exists while the lens is used. */
  private get wantDepth() { return !this.q.lite || this.lens.fstop > 0; }
  private alloc() {
    const pr = this.q.pixelRatio, W = Math.round(this.cssW * pr), H = Math.round(this.cssH * pr), cv = `${this.cssW}x${this.cssH}@${pr}`;
    // Setting the canvas size clears it, so this happens on real size changes only.
    if (cv !== this.canvas) { this.canvas = cv; this.gl.setPixelRatio(pr); this.gl.setSize(this.cssW, this.cssH, false); }
    const w = Math.max(2, Math.round(W * this.scale)), h = Math.max(2, Math.round(H * this.scale)), dep = this.wantDepth;
    if (w === this.w && h === this.h && dep === this.dep) return;
    this.w = w; this.h = h; this.dep = dep; this.disposeTargets();
    const opt: THREE.RenderTargetOptions = { type: this.small ? THREE.UnsignedInt101111Type : THREE.HalfFloatType, format: this.small ? THREE.RGBFormat : THREE.RGBAFormat, samples: this.q.msaa, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    if (dep) { const d = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); d.minFilter = d.magFilter = THREE.NearestFilter; opt.depthTexture = d; } else opt.resolveDepthBuffer = false;
    this.main = new THREE.WebGLRenderTarget(w, h, opt);
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    if (this.q.ao) this.ao = [0, 1].map(() => { const r = this.rt(hw, hh, THREE.RGFormat); r.texture.minFilter = r.texture.magFilter = THREE.NearestFilter; return r; });
    if (this.q.ssr) this.ssr = this.rt(hw, hh);
    let bw = Math.ceil(w / 4), bh = Math.ceil(h / 4); this.levels = this.q.lite ? 3 : 5;
    for (let i = 0; i < this.levels; i++) { this.bloom.push(this.rt(bw, bh), this.rt(bw, bh)); bw = Math.ceil(bw / 2); bh = Math.ceil(bh / 2); }
  }
  private canvas = ''; private dep = true; private levels = 5; private meterN = 0; private meterDt = 0;
  private disposeTargets() { this.main?.depthTexture?.dispose(); this.main?.dispose(); this.ao.forEach((r) => r.dispose()); this.ao = []; this.ssr?.dispose(); this.bloom.forEach((r) => r.dispose()); this.bloom = []; this.dofRt?.dispose(); this.dofRt = null; }
  setScale(s: number) { s = Math.max(0.5, Math.min(1, s)); if (Math.abs(s - this.scale) > 0.001) { this.scale = s; this.alloc(); } }
  /** All targets are made again after a lost context or a change of the sample count. */
  rebuild() { this.w = this.h = 0; this.canvas = ''; this.alloc(); this.snap = 3; }
  /** Asks the driver whether the small HDR format can be rendered with multisampling. */
  private probeSmall(samples: number): boolean {
    const g = this.gl.getContext() as WebGL2RenderingContext; if (!g.getExtension('EXT_color_buffer_float') && !g.getExtension('EXT_color_buffer_half_float')) return false; let ok = false;
    try {
      const old = g.getParameter(g.RENDERBUFFER_BINDING) as WebGLRenderbuffer | null, fo = g.getParameter(g.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null, r = g.createRenderbuffer(), f = g.createFramebuffer(), t = g.createTexture(), u = g.getParameter(g.TEXTURE_BINDING_2D) as WebGLTexture | null; while (g.getError() !== g.NO_ERROR) { /* clear */ }
      g.bindRenderbuffer(g.RENDERBUFFER, r); g.renderbufferStorageMultisample(g.RENDERBUFFER, samples, g.R11F_G11F_B10F, 8, 8); g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferRenderbuffer(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.RENDERBUFFER, r); ok = g.checkFramebufferStatus(g.FRAMEBUFFER) === g.FRAMEBUFFER_COMPLETE;
      g.bindTexture(g.TEXTURE_2D, t); g.texStorage2D(g.TEXTURE_2D, 1, g.R11F_G11F_B10F, 8, 8); g.framebufferRenderbuffer(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.RENDERBUFFER, null); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0); ok = ok && g.checkFramebufferStatus(g.FRAMEBUFFER) === g.FRAMEBUFFER_COMPLETE && g.getError() === g.NO_ERROR;
      g.bindFramebuffer(g.FRAMEBUFFER, fo); g.bindRenderbuffer(g.RENDERBUFFER, old); g.bindTexture(g.TEXTURE_2D, u); g.deleteFramebuffer(f); g.deleteRenderbuffer(r); g.deleteTexture(t); this.gl.resetState();
    } catch { ok = false; }
    return ok;
  }
  /** Next frame jumps to the correct exposure (camera cuts, loading). */
  snapExposure() { this.snap = 3; }

  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, env: Environment, dt: number) {
    const gl = this.gl, u = this.fFinal.uniforms, lite = this.q.lite; this.t += dt; if (this.wantDepth !== this.dep) this.alloc();
    gl.toneMapping = THREE.NoToneMapping;
    const auto = gl.info.autoReset; gl.info.autoReset = false; gl.info.reset();
    gl.setRenderTarget(this.main); gl.setClearColor(0x000000, 1); // Phones: three.js clears after the shadow maps, so the picture is never written to memory and read back in between.
    if (lite) { const ac = gl.autoClear; gl.autoClear = true; gl.render(scene, cam); gl.autoClear = ac; this.forgetDepth(); } else { gl.clear(); gl.render(scene, cam); }
    this.drawn.calls = gl.info.render.calls; this.drawn.triangles = gl.info.render.triangles;
    const tanY = Math.tan(cam.fov * Math.PI / 360) / cam.zoom, dt2 = this.main.depthTexture;
    const depth = (f: Fx) => { if (!dt2) return; f.uniforms.tDepth.value = dt2; (f.uniforms.uNF.value as THREE.Vector2).set(cam.near, cam.far); (f.uniforms.uTan.value as THREE.Vector2).set(tanY * cam.aspect, tanY); };
    const hx = 1 / Math.ceil(this.w / 2), hy = 1 / Math.ceil(this.h / 2);
    if (this.q.ao) {
      depth(this.fAo); (this.fAo.uniforms.uPx.value as THREE.Vector2).set(1 / this.w, 1 / this.h); this.fAo.uniforms.uR.value = this.aoRadius; this.fAo.render(gl, this.ao[0]);
      for (let i = 0; i < 2; i++) { this.fBlur.uniforms.tA.value = this.ao[i].texture; (this.fBlur.uniforms.uD.value as THREE.Vector2).set(i ? 0 : hx, i ? hy : 0); this.fBlur.render(gl, this.ao[1 - i]); }
      u.tAo.value = this.ao[0].texture; (u.uAoPx.value as THREE.Vector2).set(hx, hy);
    }
    const wet = this.q.ssr && env.wetness > 0.03;
    if (this.q.ssr) {
      if (wet) { depth(this.fSsr); const s = this.fSsr.uniforms; s.tScene.value = this.main.texture; (s.uView.value as THREE.Matrix3).setFromMatrix4(cam.matrixWorldInverse); this.fSsr.render(gl, this.ssr); this.ssrClean = false; }
      else if (!this.ssrClean) { gl.setRenderTarget(this.ssr); gl.setClearColor(0, 0); gl.clear(); this.ssrClean = true; }
      u.tSsr.value = this.ssr.texture; (u.uViewInv.value as THREE.Matrix3).setFromMatrix4(cam.matrixWorld);
      const k = env.sky.uniforms; (u.uSkyH.value as THREE.Color).copy(k.uFogA.value as THREE.Color); (u.uSkyZ.value as THREE.Color).copy(env.light.sky).multiplyScalar(1 / Math.PI);
    }
    let src: THREE.Texture = this.main.texture;
    if (this.lens.fstop > 0) {
      this.dofRt ??= this.rt(this.w, this.h);
      depth(this.fDof); const d = this.fDof.uniforms; d.tScene.value = src; (d.uPx.value as THREE.Vector2).set(1 / this.w, 1 / this.h);
      // Thin lens: blur radius in pixels for a 24 mm high sensor.
      const f = 0.012 / tanY, s = this.lens.focus, cocK = f * f / (this.lens.fstop * Math.max(0.05, s - f)) / 0.024 * this.h / 2;
      (d.uLens.value as THREE.Vector4).set(s, cocK, this.h * 0.022, 0); this.fDof.render(gl, this.dofRt); src = this.dofRt.texture;
    }
    // Exposure.
    // The eye adapts over a second: on phones every fourth picture is enough.
    this.meterDt += dt; const meter = !lite || this.snap > 0 || this.meterN++ % 4 === 0, mdt = this.meterDt;
    if (meter) { this.fMeter.uniforms.tScene.value = src; this.fMeter.render(gl, this.meter); this.meterDt = 0; }
    const a = this.fAdapt.uniforms, indoor = env.indoor, E = env.light.ground;
    // Expected scene luminance: outdoor mix of ground and facades, indoor a typical lit room.
    const out = Math.log2(Math.max(0.004, E * 0.16 / Math.PI)), inn = Math.log2(0.14);
    this.expected = THREE.MathUtils.lerp(out, Math.min(out, inn), indoor);
    a.tM.value = this.meter.texture; a.tPrev.value = this.exp[0].texture; a.uExpect.value = this.expected; a.uMix.value = THREE.MathUtils.lerp(0.5, 0.8, Math.max(indoor, env.night * 0.5));
    a.uUp.value = 1 - Math.exp(-mdt / 0.55); a.uDown.value = 1 - Math.exp(-mdt / 1.3); a.uSnap.value = this.snap > 0 ? 1 : 0;
    if (meter) { this.fAdapt.render(gl, this.exp[1]); this.exp.reverse(); }
    // Darker scenes stay darker: the key falls with scene luminance.
    const key = 0.25 * Math.pow(2, 0.6 * env.snow * (1 - env.night) * (1 - indoor) + 0.36 * Math.min(0, this.expected - 0.0) * (1 - indoor * 0.75)) * (1 - 0.14 * env.sky.uniforms.uOvercast.value * (1 - env.snow) * (1 - indoor));
    u.uKey.value = key; u.tExp.value = this.exp[0].texture;
    // Bloom pyramid.
    const D = this.fDown.uniforms, N = this.levels, on = !lite || PERF.bloom; D.tExp.value = this.exp[0].texture; D.uKey.value = key;
    let from = src, fw = this.w, fh = this.h, up = this.exp[0].texture;
    if (on) {
      for (let i = 0; i < N; i++) { const t = this.bloom[i * 2]; D.tA.value = from; D.uFirst.value = i === 0 ? 1 : 0; (D.uD.value as THREE.Vector2).set(1 / fw, 1 / fh); this.fDown.render(gl, t); from = t.texture; fw = t.width; fh = t.height; }
      up = this.bloom[(N - 1) * 2].texture;
      for (let i = N - 2; i >= 0; i--) { const t = this.bloom[i * 2 + 1], U = this.fUp.uniforms; U.tA.value = up; U.tB.value = this.bloom[i * 2].texture; (U.uD.value as THREE.Vector2).set(1 / this.bloom[i * 2 + 2].width, 1 / this.bloom[i * 2 + 2].height); U.uK.value = 0.85; this.fUp.render(gl, t); up = t.texture; }
    }
    u.uBloom.value = on ? 0.016 * (lite ? 1.5 : 1) : 0;
    u.tBloom.value = up;
    // Partial white balance: the camera leans towards the illuminant but keeps warm evenings warm.
    const L = env.light, r = L.sun.r * 0.6 + L.sky.r, g = L.sun.g * 0.6 + L.sky.g, b = L.sun.b * 0.6 + L.sky.b, s = 0.42 * THREE.MathUtils.smoothstep(env.sunDir.y, -0.05, 0.05) * (1 - indoor * 0.45);
    this.wbT.set(Math.pow(g / Math.max(1e-5, r), s), 1, Math.pow(g / Math.max(1e-5, b), s)).clampScalar(0.8, 1.25);
    this.wb.lerp(this.wbT, this.snap > 0 ? 1 : 1 - Math.exp(-dt / 2)); if (this.snap > 0) this.snap--;
    depth(this.fFinal); u.tScene.value = src; u.uEv.value = this.ev; u.uT.value = this.t * 7.13; (u.uPx.value as THREE.Vector2).set(1 / this.w, 1 / this.h); u.uSharp.value = lite ? 0.06 + (1 - this.scale) * 0.2 : 0.09 + (1 - this.scale) * 0.3;
    this.fFinal.render(gl, null);
    gl.info.autoReset = auto;
  }
  private ssrClean = false; private wbT = new THREE.Vector3(1, 1, 1);
  /** Draw calls and triangles of the last scene pass with its shadow maps. */ readonly drawn = { calls: 0, triangles: 0 };
  /** The multisampled depth is never read again: a tile based GPU need not write it to memory. */
  private forgetDepth() { const g = this.gl.getContext() as WebGL2RenderingContext; g.invalidateFramebuffer(g.DRAW_FRAMEBUFFER, this.depthOnly); }
  private depthOnly = [0x8d00];
}
