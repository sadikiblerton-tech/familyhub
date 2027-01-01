// Ray marched cumulus/stratus layer, rendered tile by tile into a sky map of the upper hemisphere.
// Channels: R sun energy, G ambient energy, B average distance (km/40), A transmittance. Colour is applied in the sky shader,
// so light changes are instant while the expensive march is spread over many frames.
import * as THREE from 'three';
import { Fx } from './fx';

export interface CloudParams { coverage: number; density: number; height: number; thickness: number; seed: number }

const FRAG = /* glsl */`
precision highp sampler3D;
uniform sampler3D tNoise; uniform vec3 uSun; uniform vec4 uP; uniform vec4 uW; uniform vec2 uSteps;
varying vec2 vUv;
float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
float dens( vec3 p, float h, bool fine ) {
	// Weather map: large scale clusters decide where clouds grow.
	vec3 q = p + vec3( uW.x, 0.0, uW.y );
	float big = textureLod( tNoise, vec3( q.xz * 0.032, uW.z ), 0.0 ).r;
	float cov = clamp( uP.x + ( big - 0.5 ) * 0.75 * ( 1.0 - uP.x * 0.8 ), 0.0, 1.0 );
	float prof = smoothstep( 0.0, mix( 0.12, 0.05, uP.x ), h ) * ( 1.0 - smoothstep( mix( 0.25, 0.7, cov ), 1.0, h ) );
	float n = textureLod( tNoise, q * vec3( 0.20, 0.26, 0.20 ) + uW.z, 0.0 ).r;
	float d = clamp( ( n * prof - ( 1.0 - cov ) * 0.86 ) / max( 0.12, cov ), 0.0, 1.0 );
	if ( d <= 0.0 ) return 0.0;
	if ( fine ) {
		vec2 e = textureLod( tNoise, q * vec3( 0.92, 0.6, 0.92 ) + vec3( 0.0, uW.w, 0.0 ), 0.0 ).rg, e2 = textureLod( tNoise, q * vec3( 2.9, 2.1, 2.9 ), 0.0 ).rg;
		float er = e.g * 0.65 + e2.g * 0.35;
		er = mix( 1.0 - er, er, clamp( h * 5.0, 0.0, 1.0 ) );
		d = clamp( ( d - er * 0.36 * ( 1.0 - d * 0.6 ) ) * 1.55, 0.0, 1.0 );
	}
	return d * uP.y * ( 0.55 + 0.9 * h );
}
float hg( float c, float g ) { return ( 1.0 - g * g ) / ( 12.566 * pow( 1.0 + g * g - 2.0 * g * c, 1.5 ) ); }
void main() {
	vec2 p = vUv * 2.0 - 1.0; float r2 = dot( p, p );
	if ( r2 > 1.05 ) { gl_FragColor = vec4( 0.0, 0.0, 1.0, 1.0 ); return; }
	// Stereographic map: disc centre = zenith, rim = horizon.
	vec3 rd = normalize( vec3( 2.0 * p.x, max( 1.0 - r2, 0.004 ), 2.0 * p.y ) / ( 1.0 + r2 ) );
	const float R = 6371.0; float b = rd.y * R, h0 = uP.z, h1 = uP.z + uP.w;
	float t0 = - b + sqrt( b * b + 2.0 * R * h0 + h0 * h0 ), t1 = - b + sqrt( b * b + 2.0 * R * h1 + h1 * h1 );
	t1 = min( t1, t0 + 12.0 );
	float n = uSteps.x * ( 1.0 + 0.8 * ( 1.0 - rd.y ) * ( 1.0 - rd.y ) ), dt = ( t1 - t0 ) / n, t = t0 + dt * hash( gl_FragCoord.xy );
	float T = 1.0, S = 0.0, A = 0.0, D = 0.0, W = 0.0, c = dot( rd, uSun );
	float ph = mix( hg( c, 0.72 ), hg( c, - 0.18 ), 0.5 ) + 0.03 + 0.06 * smoothstep( 0.97, 1.0, c );
	for ( float i = 0.0; i < n; i += 1.0, t += dt ) {
		if ( T < 0.015 || t > 90.0 ) break;
		vec3 q = rd * t; float h = ( length( q + vec3( 0.0, R, 0.0 ) ) - R - h0 ) / uP.w;
		float d = dens( q, h, true );
		if ( d > 0.001 ) {
			float od = 0.0, l = 0.05;
			for ( int j = 0; j < 5; j ++ ) { vec3 lq = q + uSun * l; float lh = ( length( lq + vec3( 0.0, R, 0.0 ) ) - R - h0 ) / uP.w; if ( lh > 1.0 || lh < 0.0 ) break; od += dens( lq, lh, j < 2 ) * l * 0.9; l *= 1.75; }
			// Octaves of Beer's law approximate multiple scattering inside the cloud.
			float sun = exp( - od * 22.0 ) * ph + exp( - od * 5.5 ) * mix( ph, 0.0796, 0.6 ) * 1.0 + exp( - od * 1.5 ) * 0.0796 * 1.1;
			float pow1 = 1.0 - 0.72 * exp( - d * 9.0 );
			float amb = ( 0.34 + 0.66 * clamp( h, 0.0, 1.0 ) ) * mix( 1.0, 0.72, d );
			float st = exp( - d * dt * 24.0 ), w = T * ( 1.0 - st );
			S += w * sun * pow1; A += w * amb; D += w * t; W += w; T *= st;
		}
	}
	gl_FragColor = vec4( S, A, W > 0.0 ? D / W / 40.0 : 1.0, T );
}`;

export class CloudMap {
  /** Two finished maps are cross-faded while the third is being rendered. */
  private rt: THREE.WebGLRenderTarget[]; private cur = 0; private tile = -1; private fade = 1;
  private fx: Fx; readonly tiles = 6; private offset = new THREE.Vector2(); private evo = 0; private ready = false;
  readonly uniforms = { tCloudA: { value: null as THREE.Texture | null }, tCloudB: { value: null as THREE.Texture | null }, uCloudMix: { value: 1 } };
  params: CloudParams = { coverage: 0.4, density: 1, height: 1.6, thickness: 1.4, seed: 0 };
  constructor(private gl: THREE.WebGLRenderer, res: number, steps: number, noise: ArrayBuffer) {
    const t = new THREE.Data3DTexture(new Uint8Array(noise), 64, 64, 64);
    t.format = THREE.RGFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true;
    this.rt = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(res, res, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }));
    this.fx = new Fx(FRAG, { tNoise: { value: t }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uP: { value: new THREE.Vector4() }, uW: { value: new THREE.Vector4() }, uSteps: { value: new THREE.Vector2(steps, 0) } });
    this.uniforms.tCloudA.value = this.uniforms.tCloudB.value = this.rt[0].texture;
  }
  private begin(sun: THREE.Vector3) {
    const u = this.fx.uniforms, p = this.params;
    (u.uSun.value as THREE.Vector3).copy(sun); if (sun.y < 0.02) (u.uSun.value as THREE.Vector3).setY(0.02).normalize();
    (u.uP.value as THREE.Vector4).set(p.coverage, p.density, p.height, p.thickness);
    (u.uW.value as THREE.Vector4).set(this.offset.x, this.offset.y, p.seed + this.evo * 0.02, this.evo);
    this.tile = 0;
  }
  private renderTile(all = false) {
    const t = this.rt[(this.cur + 1) % 3], s = t.width / this.tiles;
    const n = all ? 1 : this.tiles, k = this.tile;
    t.scissorTest = !all;
    if (!all) t.scissor.set((k % n) * s, Math.floor(k / n) * s, Math.ceil(s), Math.ceil(s));
    this.fx.render(this.gl, t);
    t.scissorTest = false;
    this.tile++;
    if (all || this.tile >= n * n) {
      this.uniforms.tCloudA.value = this.ready ? this.rt[this.cur].texture : t.texture;
      this.cur = (this.cur + 1) % 3; this.uniforms.tCloudB.value = t.texture;
      this.fade = 0; this.tile = -1; this.ready = true;
    }
  }
  /** Renders the complete map at once (start, tests, hard weather cuts). */
  refresh(sun: THREE.Vector3) { this.begin(sun); this.renderTile(true); this.uniforms.tCloudA.value = this.uniforms.tCloudB.value; this.fade = 1; this.uniforms.uCloudMix.value = 1; }
  update(dt: number, wind: THREE.Vector2, sun: THREE.Vector3) {
    this.offset.addScaledVector(wind, dt * 0.001); this.evo += dt * 0.0016;
    if (this.fade < 1) { this.fade = Math.min(1, this.fade + dt / 2.5); this.uniforms.uCloudMix.value = this.fade; if (this.fade < 1) return; }
    if (this.tile < 0) this.begin(sun);
    this.renderTile();
  }
  /** Context loss invalidates all maps. */
  reset() { this.ready = false; this.tile = -1; }
}
