// Sky dome: scattering table, cloud map, sun and moon discs, stars. A second variant without discs feeds the image based lighting.
import * as THREE from 'three';
import { LAT } from './astro';

const SKY = /* glsl */`
uniform sampler2D tAtmo, tCloudA, tCloudB, tNoise;
uniform float uCloudMix, uOvercast, uDisc, uPhase, uFlash, uCloudVis, uStarFade;
uniform vec3 uSun, uMoon, uSunE, uCloudSun, uCloudAmb, uOcZenith, uNightZ, uNightH, uGround, uMoonCol;
uniform vec3 uFogA, uFogB; uniform vec2 uFog;
varying vec3 vDir;
vec3 clearSky( vec3 d ) {
	float el = asin( clamp( d.y, 0.0, 1.0 ) ), v = sqrt( el / 1.5707963 );
	vec2 a = normalize( d.xz + 1e-6 ), b = normalize( uSun.xz + 1e-6 );
	float u = acos( clamp( dot( a, b ), - 1.0, 1.0 ) ) / 3.14159265;
	return texture2D( tAtmo, vec2( ( u * 47.0 + 0.5 ) / 48.0, ( v * 63.0 + 0.5 ) / 64.0 ) ).rgb / 256.0;
}
vec2 cloudUv( vec3 d ) { return d.xz / ( 1.0 + max( d.y, 0.0 ) ) * 0.5 + 0.5; }
void main() {
	vec3 d = normalize( vDir );
	float y = max( d.y, 0.0 );
	vec3 night = mix( uNightH, uNightZ, pow( y, 0.45 ) );
	vec3 sky = clearSky( d ) * uSunE + night;
	vec3 col = sky;
	#ifndef IBL
		float cm = dot( d, uMoon );
		if ( cm > 0.99996 ) {
			vec3 mx = normalize( cross( vec3( 0.0, 1.0, 0.0 ), uMoon ) ), my = cross( uMoon, mx );
			vec2 q = vec2( dot( d, mx ), dot( d, my ) ) / 0.0052; float r2 = dot( q, q );
			if ( r2 < 1.0 ) {
				vec3 n = normalize( mx * q.x + my * q.y - uMoon * sqrt( 1.0 - r2 ) );
				float lit = smoothstep( - 0.05, 0.25, dot( n, uSun ) );
				float mare = texture2D( tNoise, q * 0.16 + 0.31 ).r;
				col += uMoonCol * lit * mix( 0.45, 1.0, smoothstep( 0.25, 0.6, mare ) ) * smoothstep( 1.0, 0.9, r2 );
			}
		}
	#endif
	vec2 uv = cloudUv( d );
	vec4 c = mix( texture2D( tCloudA, uv ), texture2D( tCloudB, uv ), uCloudMix );
	float fade = smoothstep( 0.0, 0.05, d.y );
	vec3 cloud = c.r * uCloudSun + c.g * uCloudAmb;
	// Distant clouds dissolve into the haze of the horizon.
	float haze = ( 1.0 - exp( - c.b * 40.0 * 0.028 ) );
	float T = mix( 1.0, c.a, uCloudVis * fade );
	col = col * T + uCloudVis * fade * ( cloud * ( 1.0 - haze ) + sky * haze * ( 1.0 - c.a ) );
	// Closed cloud cover: CIE overcast distribution modulated by the structure of the base.
	float tex = texture2D( tNoise, d.xz / ( d.y + 0.22 ) * 0.045 + 0.1 ).r * 0.6 + texture2D( tNoise, d.xz / ( d.y + 0.22 ) * 0.16 ).r * 0.4;
	vec3 oc = uOcZenith * ( 1.0 + 2.0 * y ) / 3.0 * ( 1.0 + ( tex - 0.5 ) * 0.34 * smoothstep( 0.02, 0.3, d.y ) ) + night * 1.5;
	col = mix( col, oc, uOvercast );
	#ifndef IBL
		float cs = dot( d, uSun );
		if ( cs > 0.99996 && d.y > - 0.01 ) { float x = clamp( ( 1.0 - cs ) / 1.1e-5, 0.0, 1.0 ); col += uSunE * uDisc * T * ( 1.0 - uOvercast ) * sqrt( 1.0 - x ) * step( x, 0.9999 ); }
	#endif
	// Ground haze: same integral as the scene fog for an endless ray.
	float f = 1.0 - exp( - min( 30.0, uFog.x / max( d.y * uFog.y, 1.0 / 20000.0 ) ) );
	float k = max( dot( d, uSun ), 0.0 );
	vec3 fogC = mix( uFogA, uFogB, 0.25 * k + 0.75 * k * k * k * k );
	col = mix( col, fogC, d.y < 0.0 ? 1.0 : f );
	#ifdef IBL
		col = mix( uGround, col, smoothstep( - 0.12, 0.02, d.y ) );
	#endif
	col += uFlash * vec3( 0.75, 0.82, 1.0 ) * ( 0.4 + 0.6 * tex );
	gl_FragColor = vec4( min( col, vec3( 3000.0 ) ), 1.0 );
}`;
const VERT = /* glsl */`
varying vec3 vDir;
void main() { vDir = position; vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 ); gl_Position = p.xyww; }`;
// The IBL cube camera needs a regular projection without the far plane trick.
const VERT_IBL = /* glsl */`
varying vec3 vDir;
void main() { vDir = position; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }`;

/** Brightest stars seen from Bern: right ascension (h), declination (deg), magnitude. */
const STARS = [[6.752, -16.7, -1.46], [14.261, 19.2, -0.05], [18.616, 38.8, 0.03], [5.278, 46, 0.08], [5.242, -8.2, 0.13], [7.655, 5.2, 0.34], [5.919, 7.4, 0.5], [19.846, 8.9, 0.76], [4.599, 16.5, 0.86], [13.42, -11.2, 0.97], [7.755, 28, 1.14], [20.69, 45.3, 1.25], [10.14, 12, 1.4], [7.577, 31.9, 1.58], [5.418, 6.3, 1.64], [5.438, 28.6, 1.65], [5.603, -1.2, 1.69], [5.679, -1.9, 1.77], [5.533, -0.3, 2.2], [5.795, -9.7, 2.07], [11.062, 61.8, 1.79], [11.031, 56.4, 2.37], [11.897, 53.7, 2.44], [12.257, 57, 3.31], [12.9, 56, 1.77], [13.399, 54.9, 2.27], [13.792, 49.3, 1.86], [2.53, 89.3, 1.98], [0.675, 56.5, 2.24], [0.153, 59.1, 2.27], [0.945, 60.7, 2.47], [1.43, 60.2, 2.68], [1.907, 63.7, 3.38], [3.405, 49.9, 1.79], [2.12, 23.5, 2], [1.162, 35.6, 2.05], [2.065, 42.3, 2.1], [0.14, 29.1, 2.06], [23.063, 28.1, 2.42], [23.079, 15.2, 2.48], [15.578, 26.7, 2.23], [17.582, 12.6, 2.07], [20.37, 40.3, 2.23], [20.77, 34, 2.48], [19.512, 28, 3.05]];

export class Sky {
  readonly mesh: THREE.Mesh; readonly stars: THREE.Points; readonly iblScene = new THREE.Scene();
  readonly uniforms: Record<string, THREE.IUniform>;
  constructor(atmo: THREE.Texture, clouds: Record<string, THREE.IUniform>, noise: THREE.Texture) {
    const v = () => ({ value: new THREE.Color(0, 0, 0) });
    this.uniforms = {
      tAtmo: { value: atmo }, ...clouds, tNoise: { value: noise }, uOvercast: { value: 0 }, uDisc: { value: 80 }, uPhase: { value: 0 }, uFlash: { value: 0 }, uCloudVis: { value: 1 }, uStarFade: { value: 0 },
      uSun: { value: new THREE.Vector3() }, uMoon: { value: new THREE.Vector3() }, uSunE: v(), uCloudSun: v(), uCloudAmb: v(), uOcZenith: v(), uNightZ: v(), uNightH: v(), uGround: v(), uMoonCol: v(),
      uFogA: v(), uFogB: v(), uFog: { value: new THREE.Vector2(1e-4, 1 / 600) },
    };
    const geo = new THREE.IcosahedronGeometry(1, 4);
    const mk = (ibl: boolean) => new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: ibl ? VERT_IBL : VERT, fragmentShader: SKY, defines: ibl ? { IBL: 1 } : {}, side: THREE.BackSide, depthWrite: false, toneMapped: false, fog: false });
    this.mesh = new THREE.Mesh(geo, mk(false));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 900; this.mesh.name = 'sky'; this.mesh.userData.noHeight = true;
    const ibl = new THREE.Mesh(geo, mk(true)); ibl.scale.setScalar(10); ibl.frustumCulled = false; this.iblScene.add(ibl);

    const pos: number[] = [], mag: number[] = [];
    const put = (ra: number, de: number, m: number) => { const a = ra * Math.PI / 12, b = de * Math.PI / 180; pos.push(Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)); mag.push(m); };
    for (const s of STARS) put(s[0], s[1], s[2]);
    let seed = 99; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < 1500; i++) put(rnd() * 24, Math.asin(rnd() * 2 - 1) * 180 / Math.PI, 2.6 + 3.2 * Math.pow(rnd(), 0.4));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('mag', new THREE.Float32BufferAttribute(mag, 1));
    this.stars = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { ...this.uniforms, uRot: { value: new THREE.Matrix3() }, uPx: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
      vertexShader: /* glsl */`attribute float mag; uniform mat3 uRot; uniform float uPx; varying vec3 vD; varying float vI;
void main() { vD = uRot * position; vI = pow( 2.512, - mag ); vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * vD, 1.0 ); gl_Position = p.xyww; gl_PointSize = uPx * ( 1.6 + 1.1 * sqrt( vI ) ); vI = pow( vI, 0.72 ); }`,
      fragmentShader: /* glsl */`uniform sampler2D tCloudB; uniform float uStarFade, uCloudVis, uOvercast; varying vec3 vD; varying float vI;
void main() { if ( vD.y < 0.01 ) discard; float T = mix( 1.0, texture2D( tCloudB, vD.xz / ( 1.0 + vD.y ) * 0.5 + 0.5 ).a, uCloudVis ) * ( 1.0 - uOvercast );
	vec2 q = gl_PointCoord * 2.0 - 1.0; float a = max( 0.0, 1.0 - dot( q, q ) );
	gl_FragColor = vec4( vec3( 0.95, 0.97, 1.0 ) * vI * a * uStarFade * T * smoothstep( 0.0, 0.25, vD.y ), 1.0 ); }`,
    }));
    this.stars.frustumCulled = false; this.stars.renderOrder = 901; this.stars.userData.noHeight = true;
  }
  /** Equatorial to world rotation for the local sidereal time. */
  setSidereal(lst: number) {
    const p = LAT * Math.PI / 180, c = Math.cos(lst), s = Math.sin(lst), sp = Math.sin(p), cp = Math.cos(p);
    // Star vector: x = cos(dec)cos(ra), y = sin(dec), z = cos(dec)sin(ra).
    ((this.stars.material as THREE.ShaderMaterial).uniforms.uRot.value as THREE.Matrix3).set(
      -s, 0, c,
      cp * c, sp, cp * s,
      sp * c, -cp, sp * s);
  }
}
