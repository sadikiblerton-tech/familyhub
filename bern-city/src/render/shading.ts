// Global shader extensions for all built-in three.js materials: height fog with sun scattering, sun shadow cascades,
// indoor light volumes, wetness, puddles and snow. Installed once, before the first material is compiled.
// Parameters live in shared typed arrays: UniformsUtils keeps references to them, so one write reaches every material.
import * as THREE from 'three';

/** 0 density,1/H,y0,snowfall | 1 fog away from sun | 2 fog towards sun | 3 sunDir | 4 wetness,snow,rain,time | 5 volumes,–,puddles,– | 6 camera | 7 height map cx,cz,half,on */
export const B = new Float32Array(8 * 4);
export const MAX_VOL = 10;
/** Per volume: centre xyz, cos | half xyz, sin | ambient rgb, sky share */
export const VOL = new Float32Array(MAX_VOL * 12);

/** Textures with this flag are shared by reference instead of cloned per material. */
export function sharedTexture<T extends THREE.Texture>(t: T): T { Object.defineProperty(t, 'isTexture', { value: false }); return t; }

const shared: Record<string, { value: unknown }> = {
  uBern: { value: B }, uBernVol: { value: VOL }, uBernNoise: { value: null }, uBernHeight: { value: null },
};

const COMMON = /* glsl */`
uniform vec4 uBern[ 8 ];
`;

const FOG_PARS = /* glsl */`
#ifdef USE_FOG
	varying vec3 vFogRel;
	vec3 bernFogColor( vec3 d ) {
		float c = max( dot( d, uBern[ 3 ].xyz ), 0.0 );
		return mix( uBern[ 1 ].rgb, uBern[ 2 ].rgb, 0.25 * c + 0.75 * c * c * c * c );
	}
	float bernFog( vec3 rel ) {
		float l = length( rel ), k = uBern[ 0 ].y, a = rel.y * k;
		float h = abs( a ) < 1e-3 ? 1.0 - 0.5 * a : ( 1.0 - exp( - a ) ) / a;
		return 1.0 - exp( - min( uBern[ 0 ].x * exp( - ( uBern[ 6 ].y - uBern[ 0 ].z ) * k ) * l * h, 40.0 ) );
	}
#endif
`;

const LIT_PARS = /* glsl */`
uniform vec4 uBernVol[ ${MAX_VOL * 3} ];
// Ambient light inside rooms: rgb irradiance added, a = share of sky light that remains.
vec4 bernIndoor( vec3 p ) {
	vec4 r = vec4( 0.0, 0.0, 0.0, 1.0 );
	int n = int( uBern[ 5 ].x );
	for ( int i = 0; i < ${MAX_VOL}; i ++ ) {
		if ( i >= n ) break;
		vec4 c = uBernVol[ i * 3 ], h = uBernVol[ i * 3 + 1 ], a = uBernVol[ i * 3 + 2 ];
		vec3 d = p - c.xyz;
		d.xz = vec2( d.x * c.w - d.z * h.w, d.x * h.w + d.z * c.w );
		vec3 q = h.xyz - abs( d );
		float w = smoothstep( -0.05, 0.35, min( q.x, min( q.y, q.z ) ) );
		if ( w > 0.0 ) r = mix( r, a, w );
	}
	return r;
}
#ifdef BERN_WET
	uniform sampler2D uBernNoise;
	uniform sampler2D uBernHeight;
	// 1 = open sky above the point, 0 = below a roof, bridge or canopy.
	float bernOpen( vec3 p ) {
		vec2 u = ( p.xz - uBern[ 7 ].xy ) / ( 2.0 * uBern[ 7 ].z ) + 0.5;
		if ( uBern[ 7 ].w < 0.5 || any( lessThan( u, vec2( 0.0 ) ) ) || any( greaterThan( u, vec2( 1.0 ) ) ) ) return 1.0;
		u.y = 1.0 - u.y;
		return 1.0 - smoothstep( 0.25, 0.7, texture2D( uBernHeight, u ).r - p.y );
	}
	// Expanding rings of rain drops on water; returns the surface gradient.
	vec2 bernRipples( vec2 p, float t ) {
		vec2 g = vec2( 0.0 );
		for ( int k = 0; k < 3; k ++ ) {
			vec2 q = p * ( 3.1 + float( k ) * 1.7 ) + float( k ) * 7.3, c = floor( q );
			vec3 h = fract( sin( vec3( dot( c, vec2( 127.1, 311.7 ) ), dot( c, vec2( 269.5, 183.3 ) ), dot( c, vec2( 419.2, 371.9 ) ) ) ) * 43758.5453 );
			float a = fract( t * ( 1.1 + h.z * 0.6 ) + h.z );
			vec2 d = q - c - 0.25 - 0.5 * h.xy; float r = length( d ) + 1e-4, x = ( r - a * 0.45 ) * 34.0;
			g += d / r * sin( x ) * exp( - x * x * 0.16 ) * ( 1.0 - a );
		}
		return g;
	}
#endif
`;

const CASCADES = /* glsl */`
	#if NUM_DIR_LIGHT_SHADOWS > 0 && defined( SHADOWMAP_TYPE_PCF )
	// 5x5 tent filter with 9 bilinear comparisons (Castano): smooth, free of noise and stable in motion.
	float bernPcf( sampler2DShadow m, vec2 size, vec3 c ) {
		vec2 uv = c.xy * size, b = floor( uv + 0.5 ) , st = uv + 0.5 - b; b -= 0.5;
		vec3 uw = vec3( 4.0 - 3.0 * st.x, 7.0, 1.0 + 3.0 * st.x ), vw = vec3( 4.0 - 3.0 * st.y, 7.0, 1.0 + 3.0 * st.y );
		vec3 u = vec3( ( 3.0 - 2.0 * st.x ) / uw.x - 2.0, ( 3.0 + st.x ) / uw.y, st.x / uw.z + 2.0 );
		vec3 v = vec3( ( 3.0 - 2.0 * st.y ) / vw.x - 2.0, ( 3.0 + st.y ) / vw.y, st.y / vw.z + 2.0 );
		vec2 i = 1.0 / size; float s = 0.0;
		for ( int y = 0; y < 3; y ++ ) for ( int x = 0; x < 3; x ++ )
			s += uw[ x ] * vw[ y ] * texture( m, vec3( ( b + vec2( u[ x ], v[ y ] ) ) * i, c.z ) );
		return s / 144.0;
	}
	float bernEdge( vec3 c ) { vec2 e = abs( c.xy * 2.0 - 1.0 ); return c.z > 1.0 || c.z < 0.0 ? 1.0 : max( e.x, e.y ); }
	float bernSunShadow() {
		float s = 0.0, left = 1.0, e, w;
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
			if ( left > 0.0 ) {
				e = bernEdge( vDirectionalShadowCoord[ i ].xyz );
				w = left * ( 1.0 - smoothstep( 0.86, 0.985, e ) );
				if ( w > 0.0 ) { s += w * bernPcf( directionalShadowMap[ i ], directionalLightShadows[ i ].shadowMapSize, vDirectionalShadowCoord[ i ].xyz + vec3( 0.0, 0.0, directionalLightShadows[ i ].shadowBias ) ); left -= w; }
			}
		}
		#pragma unroll_loop_end
		return s + left;
	}
	#endif
`;

// Phones: map 0 holds everything that stands still and is drawn rarely, map 1 the moving things near the camera.
const CACHED = /* glsl */`
	#if NUM_DIR_LIGHT_SHADOWS > 0 && defined( SHADOWMAP_TYPE_PCF )
	// 3x3 tent filter with 4 bilinear comparisons.
	float bernPcf( sampler2DShadow m, vec2 size, vec3 c ) {
		vec2 uv = c.xy * size, b = floor( uv + 0.5 ), st = uv + 0.5 - b; b -= 0.5;
		vec2 uw = vec2( 3.0 - 2.0 * st.x, 1.0 + 2.0 * st.x ), vw = vec2( 3.0 - 2.0 * st.y, 1.0 + 2.0 * st.y ), i = 1.0 / size;
		vec2 u = vec2( ( 2.0 - st.x ) / uw.x - 1.0, st.x / uw.y + 1.0 ), v = vec2( ( 2.0 - st.y ) / vw.x - 1.0, st.y / vw.y + 1.0 );
		return ( uw.x * vw.x * texture( m, vec3( ( b + vec2( u.x, v.x ) ) * i, c.z ) ) + uw.y * vw.x * texture( m, vec3( ( b + vec2( u.y, v.x ) ) * i, c.z ) )
			+ uw.x * vw.y * texture( m, vec3( ( b + vec2( u.x, v.y ) ) * i, c.z ) ) + uw.y * vw.y * texture( m, vec3( ( b + vec2( u.y, v.y ) ) * i, c.z ) ) ) / 16.0;
	}
	float bernEdge( vec3 c ) { vec2 e = abs( c.xy * 2.0 - 1.0 ); return c.z > 1.0 || c.z < 0.0 ? 1.0 : max( e.x, e.y ); }
	float bernSunShadow() {
		float s = 1.0, f = 1.0 - smoothstep( 0.86, 0.985, bernEdge( vDirectionalShadowCoord[ 0 ].xyz ) );
		if ( f > 0.0 ) s = mix( 1.0, bernPcf( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, vDirectionalShadowCoord[ 0 ].xyz + vec3( 0.0, 0.0, directionalLightShadows[ 0 ].shadowBias ) ), f );
		#if NUM_DIR_LIGHT_SHADOWS > 1
			if ( s > 0.0 ) { f = 1.0 - smoothstep( 0.86, 0.985, bernEdge( vDirectionalShadowCoord[ 1 ].xyz ) ); if ( f > 0.0 ) s *= mix( 1.0, bernPcf( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, vDirectionalShadowCoord[ 1 ].xyz + vec3( 0.0, 0.0, directionalLightShadows[ 1 ].shadowBias ) ), f ); }
		#endif
		return s;
	}
	#endif
`;

const WET = /* glsl */`
float bernReflect = 0.0;
#if defined( BERN_WET ) && defined( STANDARD )
{
	vec3 bP = uBern[ 6 ].xyz + ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz;
	vec3 bG = transformNormalByInverseViewMatrix( nonPerturbedNormal, viewMatrix );
	vec3 bN = transformNormalByInverseViewMatrix( normal, viewMatrix );
	float bUp = clamp( bG.y, 0.0, 1.0 ), wet = uBern[ 4 ].x, snow = uBern[ 4 ].y;
	float bDist = length( vViewPosition );
	if ( wet > 0.002 || snow > 0.002 ) {
		float open = bernOpen( bP + bG * 0.8 * ( 1.0 - bUp ) );
		vec4 n1 = texture2D( uBernNoise, bP.xz * 0.041 ), n2 = texture2D( uBernNoise, bP.xz * 0.37 );
		float w = wet * mix( 0.12, 1.0, open ) * mix( 0.5, 1.0, bUp );
		#ifdef BERN_SOIL
			float soil = BERN_SOIL; // grass and earth soak water up: no film, no puddles, no mirror
		#else
			float soil = 0.0;
		#endif
		// Water fills the pores: darker and a little more saturated, then smoother.
		float pore = smoothstep( 0.3, 0.8, roughnessFactor ) * ( 1.0 - metalnessFactor );
		diffuseColor.rgb = mix( diffuseColor.rgb, pow( max( diffuseColor.rgb, 1e-4 ), vec3( 1.0 + 0.30 * pore ) ) * mix( 0.96, mix( 0.56, 0.84, soil ), pore ), w );
		roughnessFactor = mix( roughnessFactor, min( roughnessFactor, 0.11 + 0.26 * roughnessFactor + 0.16 * ( n2.g - 0.5 ) ), w * ( 1.0 - 0.8 * soil ) );
		float water = 0.0;
		#ifdef BERN_PUDDLES
			float lvl = n1.r * 0.72 + n2.r * 0.28;
			float th = mix( 1.02, 0.62, w * uBern[ 5 ].z );
			water = smoothstep( th - 0.05, th + 0.17, lvl ) * ( 1.0 - soil ) * smoothstep( 0.975, 0.997, bG.y ) * open * smoothstep( 0.25, 0.6, wet ) * ( 1.0 - smoothstep( 0.25, 0.6, snow ) );
			diffuseColor.rgb *= 1.0 - 0.35 * water;
			roughnessFactor = mix( roughnessFactor, 0.045, water );
			bN = normalize( mix( bN, bG, water * 0.97 ) );
			float rn = uBern[ 4 ].z * ( 1.0 - smoothstep( 12.0, 30.0, bDist ) ) * max( water, 0.25 * w * bUp ) * ( 1.0 - soil );
			if ( rn > 0.01 ) { vec2 g = bernRipples( bP.xz, uBern[ 4 ].w ); bN = normalize( bN + vec3( g.x, 0.0, g.y ) * 0.22 * rn ); }
		#endif
		if ( snow > 0.002 ) {
			float s = snow * open;
			#ifdef BERN_PUDDLES
				s *= 0.72 + 0.28 * n1.g; // Driven and walked surfaces keep slushy gaps.
				float cover = smoothstep( 0.5, 0.95, bUp ) * smoothstep( 0.34, 0.62, s * 1.15 - 0.38 * n2.r + 0.12 * n1.r );
			#else
				float cover = smoothstep( 0.45, 0.8, bN.y * 0.55 + bG.y * 0.45 + 0.25 * ( n2.r - 0.5 ) ) * smoothstep( 0.1, 0.38, s * 1.2 - 0.45 * n2.r + 0.1 );
			#endif
			vec3 sn = normalize( bG + vec3( n2.g - 0.5, 0.0, n2.b - 0.5 ) * 0.22 + vec3( n1.g - 0.5, 0.0, n1.b - 0.5 ) * 0.2 );
			diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.80, 0.83, 0.87 ) * ( 0.94 + 0.12 * n2.g ), cover );
			roughnessFactor = mix( roughnessFactor, 0.72, cover ); metalnessFactor *= 1.0 - cover;
			bN = normalize( mix( bN, sn, cover * 0.85 ) ); water *= 1.0 - cover; w *= 1.0 - cover;
		}
		normal = normalize( ( viewMatrix * vec4( bN, 0.0 ) ).xyz );
		float nv = clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 );
		bernReflect = ( 0.02 + 0.98 * pow( 1.0 - nv, 5.0 ) ) * smoothstep( 0.9, 0.99, bG.y ) * mix( 0.62 * smoothstep( 0.5, 0.22, roughnessFactor ), 1.0, water ) * ( 1.0 - soil );
	}
}
#endif
`;

let installed = false;
export function installShading(noise: THREE.Texture, height: THREE.Texture, cached = false) {
  shared.uBernNoise.value = sharedTexture(noise);
  shared.uBernHeight.value = sharedTexture(height);
  if (installed) return;
  installed = true;
  const C = THREE.ShaderChunk as unknown as Record<string, string>;
  const edit = (chunk: string, from: string, to: string) => {
    if (!C[chunk].includes(from)) throw new Error(`three.js shader chunk changed: ${chunk}`);
    C[chunk] = C[chunk].replace(from, () => to);
  };
  C.common += COMMON;
  C.fog_pars_vertex = '#ifdef USE_FOG\n\tvarying vec3 vFogRel;\n#endif\n';
  C.fog_vertex = '#ifdef USE_FOG\n\tvFogRel = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;\n#endif\n';
  C.fog_pars_fragment = FOG_PARS;
  // Premultiplied and additive surfaces only lose light, they never add fog twice.
  C.fog_fragment = '#ifdef USE_FOG\n\tgl_FragColor.rgb = mix( gl_FragColor.rgb, bernFogColor( normalize( vFogRel ) ), bernFog( vFogRel ) );\n#endif\n';
  C.lights_pars_begin += LIT_PARS;
  edit('lights_fragment_maps', 'irradiance += getIBLIrradiance( geometryNormal );', 'irradiance += getIBLIrradiance( geometryNormal ) * bernIn.a + bernIn.rgb;');
  edit('lights_fragment_maps', 'radiance += iblRadiance;', 'radiance += iblRadiance * bernIn.a + bernIn.rgb * 0.3;');
  edit('lights_fragment_maps', 'clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );', 'clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness ) * bernIn.a + bernIn.rgb * 0.3;');
  C.lights_fragment_maps = 'vec4 bernIn = bernIndoor( uBern[ 6 ].xyz + ( vec4( - vViewPosition, 0.0 ) * viewMatrix ).xyz );\n' + C.lights_fragment_maps;
  C.lights_physical_fragment = WET + C.lights_physical_fragment;
  C.opaque_fragment += '\n#if defined( BERN_WET ) && defined( STANDARD ) && defined( OPAQUE )\n\tgl_FragColor.a = 1.0 - clamp( bernReflect, 0.0, 0.95 );\n#endif\n';
  // Shadowed directional lights are the cascades of one sun: shade once, with the blended cascade shadow.
  edit('shadowmap_pars_fragment', '#if NUM_SUN_LIGHT_SHADOWS > 0\n\t\tfloat getSunShadow', (cached ? CACHED : CASCADES) + '\n\t#if NUM_SUN_LIGHT_SHADOWS > 0\n\t\tfloat getSunShadow');
  const L = C.lights_fragment_begin, a = L.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'), b = L.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
  if (a < 0 || b < 0) throw new Error('three.js shader chunk changed: lights_fragment_begin');
  C.lights_fragment_begin = L.slice(0, a) + /* glsl */`
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
	DirectionalLight directionalLight;
	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
		directionalLight = directionalLights[ 0 ];
		getDirectionalLightInfo( directionalLight, directLight );
		if ( dot( geometryNormal, directLight.direction ) > 0.0 && receiveShadow ) directLight.color *= bernSunShadow();
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
		#if ! defined( USE_SHADOWMAP ) || ( UNROLLED_LOOP_INDEX >= NUM_DIR_LIGHT_SHADOWS )
		directionalLight = directionalLights[ i ];
		getDirectionalLightInfo( directionalLight, directLight );
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
		#endif
	}
	#pragma unroll_loop_end
#endif
` + L.slice(b);
  for (const k of Object.keys(THREE.ShaderLib)) Object.assign((THREE.ShaderLib as Record<string, { uniforms: object }>)[k].uniforms, shared);
  Object.assign(THREE.UniformsLib.fog, shared);
}

/** Tileable 256 px noise: R smooth fbm, G medium, B fine, A white. */
export function makeNoise(): THREE.DataTexture {
  const N = 256, out = new Uint8Array(N * N * 4);
  let seed = 7; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const layer = (c: number) => {
    const g = Float32Array.from({ length: c * c }, rnd);
    return (x: number, y: number) => {
      const fx = x / N * c, fy = y / N * c, i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v);
      const p = (a: number, b: number) => g[((j + b) % c) * c + ((i + a) % c)];
      return (p(0, 0) * (1 - s) + p(1, 0) * s) * (1 - t) + (p(0, 1) * (1 - s) + p(1, 1) * s) * t;
    };
  };
  const fbm = (c: number, n: number) => { const l = Array.from({ length: n }, (_, k) => layer(c << k)); return (x: number, y: number) => { let s = 0, a = 1, w = 0; for (const f of l) { s += f(x, y) * a; w += a; a *= 0.55; } return s / w; }; };
  const ch = [fbm(5, 5), fbm(16, 4), fbm(48, 3)].map((f) => {
    const a = new Float32Array(N * N); for (let y = 0, o = 0; y < N; y++) for (let x = 0; x < N; x++, o++) a[o] = f(x, y);
    const s = Float32Array.from(a).sort(), lo = s[s.length * 0.01 | 0], hi = s[s.length * 0.99 | 0];
    return a.map((v) => Math.max(0, Math.min(1, (v - lo) / (hi - lo))));
  });
  for (let i = 0; i < N * N; i++) { for (let c = 0; c < 3; c++) out[i * 4 + c] = ch[c][i] * 255; out[i * 4 + 3] = rnd() * 255; }
  const t = new THREE.DataTexture(out, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
