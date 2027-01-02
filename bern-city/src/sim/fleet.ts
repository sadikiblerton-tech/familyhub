// Instanced cars for everything that is not close to the camera: one draw call per model, material and detail level, lamps as instance attribute.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameContext } from '../core/types';
import { beamTexture } from '../vehicle/materials';
import { ContactShade } from './contact';

export type Kind = 'kombi' | 'hatch' | 'sedan' | 'suv' | 'van';
export const KINDS: Kind[] = ['kombi', 'hatch', 'sedan', 'suv', 'van'];
/** Lamps: x head/daytime running light, y tail and brake, z left blinker, w right blinker. */
export interface FleetItem { kind: Kind; color: number; x: number; y: number; z: number; h: number; pitch: number; lamp: [number, number, number, number]; beam: number }
interface Set { paint: THREE.InstancedMesh; rest: THREE.InstancedMesh[]; lamp: THREE.InstancedBufferAttribute; n: number }
const MAT = new THREE.Matrix4(), POS = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), ONE = new THREE.Vector3(1, 1, 1), C = new THREE.Color();

/** Float copy of a mesh geometry in model space with the given attributes only. */
function bake(m: THREE.Mesh, root: THREE.Object3D, names: string[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), s = m.geometry; for (const n of names) { const a = s.getAttribute(n); if (!a) continue; const k = a.itemSize, o = new Float32Array(a.count * k); for (let i = 0; i < a.count; i++) for (let c = 0; c < k; c++) o[i * k + c] = a.getComponent(i, c); g.setAttribute(n, new THREE.BufferAttribute(o, k)); }
  g.setIndex(s.index ? Array.from(s.index.array) : Array.from({ length: s.getAttribute('position').count }, (_, i) => i)); g.applyMatrix4(new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(m.matrixWorld)); return g;
}
function detail(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ name: 'fleet_detail', vertexColors: true, roughness: 1, metalness: 1 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 _pbr; attribute vec4 iLamp; varying vec4 vPbr; varying vec3 vLamp;').replace('#include <begin_vertex>', `#include <begin_vertex>
	vPbr = _pbr; int ch = int( _pbr.z * 255.0 / 16.0 + 0.5 ); vLamp = ch == 1 || ch == 2 ? vec3( 1.0, 0.97, 0.9 ) * iLamp.x : ch == 3 || ch == 4 ? vec3( 1.0, 0.03, 0.02 ) * iLamp.y : ch == 5 ? vec3( 1.0, 0.36, 0.02 ) * iLamp.z : ch == 6 ? vec3( 1.0, 0.36, 0.02 ) * iLamp.w : vec3( 0.0 );`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vPbr; varying vec3 vLamp;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPbr.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vPbr.y;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vLamp;').replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vColor.a; reflectedLight.indirectSpecular *= vColor.a;');
  }; m.customProgramCacheKey = () => 'fleet_detail'; return m;
}
export class Fleet {
  readonly group = new THREE.Group(); private sets = new Map<string, Set>(); private beams: THREE.InstancedMesh; private nb = 0; readonly missing: Kind[] = []; /** Only on presets without ambient occlusion. */ shade: ContactShade | null = null;
  constructor(private ctx: GameContext, private colors: [string, number][], private cap: number) { this.group.name = 'fleet'; const g = new THREE.PlaneGeometry(9, 22).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, .06, 14.2); this.beams = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ map: beamTexture(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, fog: false }), 48); this.beams.frustumCulled = false; this.beams.count = 0; this.beams.renderOrder = 1; this.beams.name = 'fleet_beams'; this.beams.setColorAt(0, C.set(1, 1, 1)); this.group.add(this.beams); if (!ctx.quality.ao) { this.shade = new ContactShade(); this.group.add(this.shade.mesh); } }
  async init(): Promise<void> {
    const paint = new THREE.MeshPhysicalMaterial({ name: 'fleet_paint', metalness: .45, roughness: .38, clearcoat: 1, clearcoatRoughness: .05 }), det = detail(), glass = new THREE.MeshPhysicalMaterial({ name: 'fleet_glass', color: '#0c1211', roughness: .03, metalness: 0, transparent: true, opacity: .62, depthWrite: false }); this.ctx.env.registerWet(paint); this.ctx.env.registerWet(det);
    await Promise.all(KINDS.map(async (k) => { for (const lod of [1, 2]) { try { const g = (await this.ctx.assets.gltf(`models/vehicles/${k}_lod${lod}.glb`)).scene; this.build(k, lod, g, paint, det, glass); } catch (e) { if (!this.missing.includes(k)) this.missing.push(k); console.warn('[sim] Modell fehlt', k, lod, e); } } }));
  }
  private build(k: Kind, lod: number, g: THREE.Group, paint: THREE.Material, det: THREE.Material, glass: THREE.Material): void {
    g.updateMatrixWorld(true); const by = new Map<string, THREE.BufferGeometry[]>(); g.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const n = (m.material as THREE.Material).name, t = n === 'paint' ? 'paint' : /glass/.test(n) ? 'glass' : 'detail'; if (t === 'detail' && !m.geometry.getAttribute('_pbr')) return; (by.get(t) ?? by.set(t, []).get(t)!).push(bake(m, g, t === 'detail' ? ['position', 'normal', 'color', '_pbr'] : ['position', 'normal'])); });
    const lamp = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 4), 4); lamp.setUsage(THREE.DynamicDrawUsage); let P: THREE.InstancedMesh | null = null; const rest: THREE.InstancedMesh[] = [];
    for (const [t, l] of by) { const geo = mergeGeometries(l); if (!geo) throw new Error(`${k}: ${t}`); if (t === 'detail') geo.setAttribute('iLamp', lamp); const M = new THREE.InstancedMesh(geo, t === 'paint' ? paint : t === 'glass' ? glass : det, this.cap); M.name = `fleet_${k}_${lod}_${t}`; M.count = 0; M.frustumCulled = false; M.castShadow = t !== 'glass' && lod === 1; M.receiveShadow = lod === 1; if (t === 'glass') M.renderOrder = 3; M.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(M); if (t === 'paint') { P = M; M.setColorAt(0, C.set(1, 1, 1)); } else rest.push(M); }
    if (P) this.sets.set(k + lod, { paint: P, rest, lamp, n: 0 });
  }
  private fr = new THREE.Frustum(); private ball = new THREE.Sphere(new THREE.Vector3(), 3.6); private near = 55; private far = 1e9; private pv = new THREE.Matrix4();
  begin(): void { this.shade?.begin(); const c = this.ctx.camera, low = this.ctx.quality.key === 'performance'; this.near = low ? 22 : this.ctx.quality.key === 'balanced' ? 35 : 55; this.far = low ? 200 : 1e9; this.fr.setFromProjectionMatrix(this.pv.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); for (const s of this.sets.values()) s.n = 0; this.nb = 0; }
  add(i: FleetItem, d: number): void {
    if (d > this.far) return; if (d > 14) { this.ball.center.set(i.x, i.y + .8, i.z); if (!this.fr.intersectsSphere(this.ball)) return; } const s = this.sets.get(i.kind + (d < this.near ? 1 : 2)); if (!s || s.n >= this.cap) return; E.set(-i.pitch, i.h, 0); MAT.compose(POS.set(i.x, i.y, i.z), Q.setFromEuler(E), ONE); s.paint.setMatrixAt(s.n, MAT); if (d < 60) this.shade?.add(MAT, i.kind === 'van' ? 3 : 2.8, i.kind === 'van' ? 6.3 : i.kind === 'hatch' ? 5.1 : 5.7, .05); s.paint.setColorAt(s.n, C.set(this.colors[i.color % this.colors.length][0])); for (const r of s.rest) r.setMatrixAt(s.n, MAT); s.lamp.setXYZW(s.n, ...i.lamp); s.n++;
    if (i.beam > .02 && d < 170 && this.nb < 48) { this.beams.setMatrixAt(this.nb, MAT); this.beams.setColorAt(this.nb++, C.setScalar(i.beam)); }
  }
  end(): void { this.shade?.end(); for (const s of this.sets.values()) { for (const m of [s.paint, ...s.rest]) { m.count = s.n; m.visible = s.n > 0; m.instanceMatrix.needsUpdate = true; } s.paint.instanceColor!.needsUpdate = true; s.lamp.needsUpdate = true; } this.beams.count = this.nb; this.beams.visible = this.nb > 0; this.beams.instanceMatrix.needsUpdate = true; this.beams.instanceColor!.needsUpdate = true; }
  dispose(): void { this.group.removeFromParent(); this.group.traverse((o) => { const m = o as THREE.InstancedMesh; if (m.isInstancedMesh) { m.geometry.dispose(); m.dispose(); } }); }
}
