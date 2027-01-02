// Rain streaks, splashes and snow flakes around the camera, clipped by a top-down height map so that roofs keep rain out.
import * as THREE from 'three';
import { B } from './shading';

/** World height seen from above (metres) in a square around the camera; also used by wet and snowy materials. */
export class HeightMap {
  readonly half = 56; readonly rt: THREE.WebGLRenderTarget; private cam = new THREE.OrthographicCamera(-56, 56, 56, -56, 0, 400);
  private mat: THREE.ShaderMaterial; private center = new THREE.Vector3(1e9, 0, 0); private age = 1e9;
  constructor(private gl: THREE.WebGLRenderer, size: number) {
    this.rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, format: THREE.RedFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.mat = new THREE.ShaderMaterial({
      vertexShader: '#include <common>\n#include <batching_pars_vertex>\nvarying float vY; void main() {\n#include <batching_vertex>\nvec3 transformed = position; vec4 mvPosition = vec4( transformed, 1.0 );\n#ifdef USE_BATCHING\nmvPosition = batchingMatrix * mvPosition;\n#endif\n#ifdef USE_INSTANCING\nmvPosition = instanceMatrix * mvPosition;\n#endif\nvec4 w = modelMatrix * mvPosition; vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'varying float vY; void main() { gl_FragColor = vec4( vY, 0.0, 0.0, 1.0 ); }', side: THREE.DoubleSide,
    });
    this.cam.up.set(0, 0, -1);
  }
  invalidate() { this.age = 1e9; }
  update(scene: THREE.Scene, at: THREE.Vector3, dt: number) {
    this.age += dt;
    if (Math.hypot(at.x - this.center.x, at.z - this.center.z) < 14 && this.age < 15) return;
    this.age = 0;
    const s = 2 * this.half / this.rt.width;
    this.center.set(Math.round(at.x / s) * s, at.y, Math.round(at.z / s) * s);
    this.cam.position.set(this.center.x, at.y + 200, this.center.z); this.cam.lookAt(this.center.x, at.y, this.center.z); this.cam.updateMatrixWorld();
    const hidden: THREE.Object3D[] = [];
    scene.traverseVisible((o) => {
      const m = o as THREE.Mesh, mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material | undefined;
      if (o.userData.noHeight || (m as unknown as THREE.SkinnedMesh).isSkinnedMesh || (o as THREE.Points).isPoints || (o as THREE.Sprite).isSprite || (mat && (mat.transparent || mat.alphaTest > 0 || (mat as THREE.ShaderMaterial).isShaderMaterial))) hidden.push(o);
    });
    hidden.forEach((o) => { o.visible = false; });
    const gl = this.gl, bg = scene.background, env = scene.environment, fog = scene.fog, auto = gl.shadowMap.autoUpdate, cc = gl.getClearColor(new THREE.Color()), ca = gl.getClearAlpha();
    scene.overrideMaterial = this.mat; scene.background = null; gl.shadowMap.autoUpdate = false; scene.fog = null;
    gl.setClearColor(new THREE.Color(-500, 0, 0), 1); gl.setRenderTarget(this.rt); gl.clear(); gl.render(scene, this.cam);
    scene.overrideMaterial = null; scene.background = bg; scene.environment = env; scene.fog = fog; gl.shadowMap.autoUpdate = auto; gl.setClearColor(cc, ca);
    hidden.forEach((o) => { o.visible = true; });
    // Texture v runs against world z because the camera's up vector is north.
    B.set([this.center.x, this.center.z, this.half, 1], 28);
  }
}

const HEIGHT = /* glsl */`
uniform sampler2D uH; uniform vec4 uHp;
float groundH( vec2 p ) { vec2 u = ( p - uHp.xy ) / ( 2.0 * uHp.z ) + 0.5; u.y = 1.0 - u.y; return uHp.w < 0.5 || any( lessThan( u, vec2( 0.0 ) ) ) || any( greaterThan( u, vec2( 1.0 ) ) ) ? - 1e3 : textureLod( uH, u, 0.0 ).r; }`;

export class Precipitation {
  readonly group = new THREE.Group(); private drops: THREE.Mesh; private splash: THREE.Mesh; private n: number; private ns: number;
  private u: Record<string, THREE.IUniform>; private last = new THREE.Vector3(); private first = true;
  constructor(count: number, height: THREE.Texture) {
    this.n = count; this.ns = Math.round(count / 6);
    this.u = { uT: { value: 0 }, uCam: { value: new THREE.Vector3() }, uV: { value: new THREE.Vector3() }, uRel: { value: new THREE.Vector3() }, uRain: { value: 0 }, uSnow: { value: 0 }, uCol: { value: new THREE.Color() }, uOff: { value: new THREE.Vector3() }, uH: { value: height }, uHp: { value: new THREE.Vector4() } };
    const inst = (n: number) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random(); g.setAttribute('seed', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = 0; return g; };
    const common = { transparent: true, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide, uniforms: this.u };
    this.drops = new THREE.Mesh(inst(count), new THREE.ShaderMaterial({ ...common,
      vertexShader: HEIGHT + /* glsl */`
attribute vec4 seed; uniform float uT, uSnow; uniform vec3 uCam, uRel, uOff; varying vec2 vQ; varying float vA;
void main() {
	vec3 box = uSnow > 0.5 ? vec3( 17.0, 11.0, 17.0 ) : vec3( 19.0, 12.0, 19.0 );
	float sp = mix( 0.85 + 0.3 * seed.w, 0.7 + 0.6 * seed.w, uSnow );
	vec3 w = fract( seed.xyz + ( uOff * vec3( 1.0, sp, 1.0 ) - uCam ) / box ) - 0.5;
	vec3 c = uCam + w * box;
	c.xz += uSnow * 0.35 * vec2( sin( uT * 1.3 + seed.w * 40.0 ), cos( uT * 1.1 + seed.x * 40.0 ) );
	vec3 d = c - uCam; float l = length( d );
	float open = step( groundH( c.xz ), c.y );
	vec3 rel = uRel * vec3( 1.0, sp, 1.0 ), ax = normalize( rel ), side = normalize( cross( ax, d ) );
	vQ = vec2( position.x, position.y * 2.0 - 1.0 );
	// Streak length is the path during a 1/70 s exposure; width never drops below about one pixel.
	float wd = mix( max( 0.0008, l * 0.00085 ), 0.008 + 0.011 * seed.x * seed.x, uSnow );
	vec3 p;
	if ( uSnow > 0.5 ) { vec3 r = normalize( cross( vec3( 0.0, 1.0, 0.0 ), d ) ), u = normalize( cross( d, r ) ); float s = wd * ( 1.0 + l * 0.05 ); p = c + r * position.x * s + u * vQ.y * s + ax * vQ.y * length( rel ) * 0.004; }
	else p = c + side * position.x * wd + rel * ( 0.011 + 0.007 * seed.x ) * position.y;
	vA = open * smoothstep( 0.5, 1.6, l ) * ( 1.0 - smoothstep( 6.5, 9.4, l ) ) * mix( 0.0012 / wd, 1.0, uSnow );
	gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
	if ( open < 0.5 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
}`,
      fragmentShader: /* glsl */`uniform vec3 uCol; uniform float uSnow; varying vec2 vQ; varying float vA;
void main() { float a = uSnow > 0.5 ? smoothstep( 1.0, 0.25, length( vQ ) ) * 0.95 : max( 0.0, 1.0 - vQ.x * vQ.x ) * max( 0.0, 1.0 - vQ.y * vQ.y ) * 0.55; gl_FragColor = vec4( uCol * mix( 1.3, 1.25, uSnow ), a * vA ); }` }));
    this.splash = new THREE.Mesh(inst(this.ns), new THREE.ShaderMaterial({ ...common,
      vertexShader: HEIGHT + /* glsl */`
attribute vec4 seed; uniform float uT; uniform vec3 uCam; varying vec2 vQ; varying float vL, vA;
float h1( float n ) { return fract( sin( n ) * 43758.5453 ); }
void main() {
	float t = uT * ( 3.2 + seed.w ) + seed.z * 17.0, k = floor( t ); vL = fract( t );
	vec2 o = vec2( h1( k * 1.37 + seed.x * 91.0 ), h1( k * 2.11 + seed.y * 73.0 ) ), cell = vec2( 15.0 );
	vec2 xz = ( fract( o - uCam.xz / cell ) - 0.5 ) * cell + uCam.xz; float y = groundH( xz );
	vec3 c = vec3( xz.x, y, xz.y ), d = c - uCam; vec3 r = normalize( cross( vec3( 0.0, 1.0, 0.0 ), d ) );
	float s = 0.014 + 0.02 * seed.x; vQ = position.xy;
	vec3 p = c + r * position.x * s * ( 0.5 + vL ) + vec3( 0.0, 1.0, 0.0 ) * ( position.y * s * 1.5 + 0.002 );
	vA = 1.0 - smoothstep( 5.0, 7.5, length( d ) );
	gl_Position = y < - 400.0 ? vec4( 2.0, 2.0, 2.0, 1.0 ) : projectionMatrix * viewMatrix * vec4( p, 1.0 );
}`,
      fragmentShader: /* glsl */`uniform vec3 uCol; varying vec2 vQ; varying float vL, vA;
void main() { float x = abs( vQ.x ), y = vQ.y, a = x / ( 0.25 + 0.75 * vL ); float arc = 4.0 * vL * ( 1.0 - vL ) * a * a; float l = smoothstep( 0.22, 0.0, abs( y - arc ) ) * smoothstep( 1.0, 0.8, a ); gl_FragColor = vec4( uCol * 1.2, l * vA * ( 1.0 - vL ) * 0.5 ); }` }));
    for (const m of [this.drops, this.splash]) { m.frustumCulled = false; m.renderOrder = 950; m.userData.noHeight = true; this.group.add(m); }
    this.group.userData.noHeight = true;
  }
  update(dt: number, cam: THREE.Vector3, rain: number, snow: number, wind: THREE.Vector2, col: THREE.Color) {
    const on = rain > 0.01 || snow > 0.01; this.group.visible = on; if (!on) { this.first = true; return; }
    const u = this.u, isSnow = snow > rain;
    const v = (u.uV.value as THREE.Vector3).set(wind.x * 0.6, isSnow ? -1.15 : -8.5, wind.y * 0.6);
    u.uT.value = (u.uT.value as number + dt) % 1000;
    (u.uOff.value as THREE.Vector3).addScaledVector(v, dt);
    if (this.first) { this.last.copy(cam); this.first = false; }
    // Streaks follow the apparent motion, so they tilt towards a moving camera.
    const rel = u.uRel.value as THREE.Vector3;
    if (dt > 0) { const cv = this.last.sub(cam).divideScalar(dt); if (cv.lengthSq() > 2500) cv.set(0, 0, 0); rel.lerp(cv.add(v), rel.lengthSq() ? 0.2 : 1); }
    this.last.copy(cam); (u.uCam.value as THREE.Vector3).copy(cam);
    u.uSnow.value = isSnow ? 1 : 0; (u.uCol.value as THREE.Color).copy(col); (u.uHp.value as THREE.Vector4).fromArray(B, 28);
    (this.drops.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.round(this.n * Math.min(1, isSnow ? snow : rain));
    (this.splash.geometry as THREE.InstancedBufferGeometry).instanceCount = isSnow ? 0 : Math.round(this.ns * Math.min(1, rain));
  }
}
