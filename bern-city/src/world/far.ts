// Hills within 10 km as a coarse mesh and the Alps as a panorama with distance and slope, lit at run time.
import * as THREE from 'three';
import type { GameContext } from '../core/types';
import { U } from './material';
import { bake } from './vegetation';

export class Far {
  group = new THREE.Group(); private uSun = { value: new THREE.Vector3() }; private uAmb = { value: new THREE.Vector3() }; private alps!: THREE.Mesh; private sun?: THREE.DirectionalLight;
  constructor(private ctx: GameContext) { this.group.name = 'far'; }
  async init() {
    const { assets } = this.ctx, [g, a, n] = await Promise.all([assets.gltf('models/props/far.glb'), assets.texture('textures/alps.png'), assets.texture('textures/alps_n.png')]);
    for (const t of [a, n]) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; } n.minFilter = n.magFilter = a.magFilter = a.minFilter = THREE.LinearFilter;
    g.scene.updateMatrixWorld(true); let geo: THREE.BufferGeometry | undefined; g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) geo = bake(m.geometry, m.matrixWorld); });
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uCNoise: U.uCNoise, uSeason: U.uSeason }); const clamp = `#include <project_vertex>
const float W0 = 700.0; if ( gl_Position.w > W0 ) { float n0 = ( - projectionMatrix[ 2 ][ 2 ] * W0 + projectionMatrix[ 3 ][ 2 ] ) / W0; gl_Position.z = gl_Position.w * mix( min( n0, 0.99993 ), 0.99998, 1.0 - exp( - ( gl_Position.w - W0 ) / 4000.0 ) ); } // everything beyond the far plane stays visible and sorted`;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', 'vW = transformed;\n' + clamp);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform sampler2D uCNoise; uniform vec4 uSeason;').replace('#include <color_fragment>', `vec3 c = pow( vColor.rgb, vec3( 2.2 ) ); vec3 a = texture2D( uCNoise, vW.xz * 0.004 ).rgb, b = texture2D( uCNoise, vW.xz * 0.031 ).rgb; float hs = step( vColor.a, 0.75 ), f = smoothstep( 0.09, 0.05, c.g ) * ( 1.0 - hs ); if ( hs > 0.5 ) { vec3 N = normalize( cross( dFdx( vW ), dFdy( vW ) ) ); if ( abs( N.y ) < 0.3 ) { float u = dot( vW.xz, vec2( N.z, - N.x ) ); vec2 q = abs( fract( vec2( u / 3.1, vW.y / 2.8 ) ) - 0.5 ), e = fwidth( vec2( u / 3.1, vW.y / 2.8 ) ); c *= 1.0 - 0.62 * smoothstep( 0.24 + e.x, 0.24 - e.x, q.x ) * smoothstep( 0.27 + e.y, 0.27 - e.y, q.y ) * smoothstep( 1.0, 0.4, max( e.x, e.y ) ) - 0.16 * smoothstep( 0.4, 1.0, max( e.x, e.y ) ); } } else c *= 0.7 + 0.6 * mix( a.g, b.g, 0.5 ); c *= 1.0 - f * 0.35 * b.r; c = mix( c, vec3( 0.62, 0.66, 0.72 ), uBern[ 4 ].y * ( 0.85 - 0.5 * f ) ); diffuseColor.rgb = c;`).replace('#include <normal_fragment_maps>', 'vec3 wn = vec3( texture2D( uCNoise, vW.xz * 0.02 ).r - 0.5, 0.0, texture2D( uCNoise, vW.zx * 0.02 ).g - 0.5 ); normal = normalize( normal + ( viewMatrix * vec4( wn * 0.7, 0.0 ) ).xyz * smoothstep( 0.09, 0.05, pow( vColor.g, 2.2 ) ) * step( 0.75, vColor.a ) );');
    };
    mat.customProgramCacheKey = () => 'cityfar'; // Eight sectors around the district, so that three quarters fall outside the view.
    const pa = geo!.attributes.position, ix = geo!.index!, by: number[][] = Array.from({ length: 8 }, () => []); for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i), b = ix.getX(i + 1), c = ix.getX(i + 2), x = pa.getX(a) + pa.getX(b) + pa.getX(c), z = pa.getZ(a) + pa.getZ(b) + pa.getZ(c); by[Math.min(7, Math.floor((Math.atan2(z, x) / Math.PI + 1) * 4))].push(a, b, c); }
    by.forEach((list, k) => { const g = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(geo!.attributes)) g.setAttribute(n, a); g.setIndex(list); const bb = new THREE.Box3(), v = new THREE.Vector3(); for (const i of list) bb.expandByPoint(v.fromBufferAttribute(pa as THREE.BufferAttribute, i)); g.boundingBox = bb; g.boundingSphere = bb.getBoundingSphere(new THREE.Sphere()); const h = new THREE.Mesh(g, mat); h.name = `hills_${k}`; h.renderOrder = 800; h.userData.noHeight = true; this.group.add(h); });
    const seg = 96, az0 = 75, az1 = 235, e0 = -0.6, e1 = 4.6, R = 7000, P: number[] = [], V: number[] = [], I: number[] = []; for (let i = 0; i <= seg; i++) { const t = i / seg, az = THREE.MathUtils.degToRad(az0 + (az1 - az0) * t); for (const [e, v] of [[e0, 0], [e1, 1]]) { P.push(Math.sin(az) * R, Math.tan(THREE.MathUtils.degToRad(e)) * R, -Math.cos(az) * R); V.push(t, v); } if (i < seg) { const o = i * 2; I.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); } }
    const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); ag.setAttribute('uv', new THREE.Float32BufferAttribute(V, 2)); ag.setIndex(I); const am = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: false, transparent: false });
    am.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { tA: { value: a }, tN: { value: n }, uSun: this.uSun, uAmb: this.uAmb, uCNoise: U.uCNoise, uSeason: U.uSeason });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ; varying vec3 vDir;').replace('#include <project_vertex>', '#include <project_vertex>\nvQ = uv; vDir = normalize( position ); gl_Position.z = gl_Position.w * 0.99996;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ; varying vec3 vDir; uniform sampler2D tA, tN, uCNoise; uniform vec3 uSun, uAmb; uniform vec4 uSeason;').replace('#include <map_fragment>', `float e0 = smoothstep( 0.0, 0.1, min( vQ.x, 1.0 - vQ.x ) ); vec2 q0 = vec2( vQ.x, vQ.y / max( e0, 0.001 ) ); if ( q0.y > 0.995 ) discard; // the chain sinks below the horizon towards both ends of the panorama
vec3 t = texture2D( tA, q0 ).rgb; if ( texture2D( tN, q0 ).g < 0.5 ) discard; float alt = t.r * 4300.0, d = t.g * 120000.0; vec3 n = vec3( t.b * 2.0 - 1.0, 0.0, 0.0 ); n.z = ( texture2D( tN, q0 ).r * 2.0 - 1.0 ); n.y = sqrt( max( 0.05, 1.0 - dot( n, n ) ) );
float fn = texture2D( uCNoise, vQ * vec2( 90.0, 7.0 ) ).g - 0.5, line = mix( 2650.0, 1250.0, uSeason.y ); vec3 wood = vec3( 0.035, 0.05, 0.028 ), alp = vec3( 0.10, 0.11, 0.05 ), rock = vec3( 0.20, 0.19, 0.18 ), snow = vec3( 0.80, 0.83, 0.88 );
vec3 c = mix( wood, alp, smoothstep( 1300.0, 1800.0, alt + fn * 400.0 ) ); c = mix( c, rock, smoothstep( 1900.0, 2400.0, alt + fn * 300.0 ) ); c = mix( c, snow, smoothstep( line - 250.0, line + 250.0, alt + fn * 900.0 + ( n.y - 0.75 ) * 900.0 ) );
c *= uSun * max( 0.0, dot( n, uBern[ 3 ].xyz ) ) * 0.3183 + uAmb * ( 0.6 + 0.4 * n.y );
float k = max( dot( normalize( vDir ), uBern[ 3 ].xyz ), 0.0 ); vec3 fc = mix( uBern[ 1 ].rgb, uBern[ 2 ].rgb, 0.25 * k + 0.75 * k * k * k * k ); float h = exp( - max( 0.0, alt - 600.0 ) * 0.00042 ); diffuseColor.rgb = mix( c, fc, 1.0 - exp( - d * uBern[ 0 ].x * 0.36 * mix( 0.55, 1.0, h ) ) );`);
    };
    am.customProgramCacheKey = () => 'cityalps'; this.alps = new THREE.Mesh(ag, am); this.alps.name = 'alps'; this.alps.frustumCulled = false; this.alps.renderOrder = 790; this.alps.userData.noHeight = true; this.group.add(this.alps);
  }
  update(camera: THREE.Camera) {
    this.alps.position.setFromMatrixPosition(camera.matrixWorld); this.alps.updateMatrixWorld();
    // Hill sectors all start near the viewer, so their boxes never leave the frustum: cull them by direction instead.
    const c = camera as THREE.PerspectiveCamera, e = camera.matrixWorld.elements, near = Math.hypot(e[12], e[14]) < 700, a = Math.atan2(-e[10], -e[8]), steep = Math.abs(e[9]) > 0.75, half = Math.atan(Math.tan((c.fov ?? 60) * Math.PI / 360) * (c.aspect ?? 2) * 1.3) + Math.PI / 8 + 0.2;
    for (const h of this.group.children) if (h.name.startsWith('hills_')) { let d = Math.abs((+h.name.slice(6) + 0.5) / 4 * Math.PI - Math.PI - a) % (2 * Math.PI); if (d > Math.PI) d = 2 * Math.PI - d; h.visible = !near || steep || d < half; }
    if (!this.sun) this.ctx.scene.traverse((o) => { if (!this.sun && (o as THREE.DirectionalLight).isDirectionalLight) this.sun = o as THREE.DirectionalLight; });
    if (this.sun) { this.uSun.value.set(this.sun.color.r, this.sun.color.g, this.sun.color.b).multiplyScalar(this.sun.intensity); }
    const l = (this.ctx.env as unknown as { light?: { sky?: THREE.Color } }).light?.sky; if (l) this.uAmb.value.set(l.r, l.g, l.b); else this.uAmb.value.setScalar(0.3);
  }
}
