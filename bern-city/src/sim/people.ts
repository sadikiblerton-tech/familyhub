// Passers-by on screen: a pool of animated people is handed to the agents of the simulation that are closest to the camera.
import * as THREE from 'three';
import type { GameContext, ISystem } from '../core/types';
import { hash, type Agent } from './core';
import { pick, type Hub } from './hub';
import { PERF, Slices } from '../core/perf';
import { LAYER } from '../render/csm';
import { has } from '../core/packs';

interface Rig { object: THREE.Object3D; height: number; cheap: boolean; bone(n: string): THREE.Bone; play(n: string, o?: object): Promise<void>; stop(l?: 'full' | 'upper', f?: number): void; lookAt(p: THREE.Vector3 | null, w?: number): void; setHand(s: 'l' | 'r', t: { pos: THREE.Vector3; quat?: THREE.Quaternion; pole?: THREE.Vector3 } | null, w: number, grip?: number): void; face?(n: string, v: number): void }
interface Npc { rig: Rig; position: THREE.Vector3; heading: number; speed: number; update(dt: number, move?: boolean): void; place(p: THREE.Vector3, h: number): void; dispose(): void }
interface Chars extends ISystem { lib: { people: { id: string; sex: 'm' | 'f'; age: number; height: number }[] }; npc(o?: object): Promise<Npc> }
type Pose = '' | 'sit' | 'rise';
type Upper = '' | 'phone_use' | 'phone_call' | 'pockets' | 'coffee_hold';
interface Slot { skin: THREE.MeshStandardMaterial[]; hair: THREE.MeshStandardMaterial[]; base: THREE.Color[]; n: Npc; who: number; sex: 'm' | 'f'; age: number; cloth: THREE.MeshStandardMaterial[]; agent: Agent | null; pose: Pose; upper: Upper; phone: THREE.Mesh; umb: number; d: number; look: THREE.Vector3; hand: THREE.Vector3; gest: number; raise: number }
const HAIR = ['#ffffff', '#c9a987', '#6e5a50', '#b57f5c', '#8a8580', '#e2c9a0'];
const TINTS = ['#ffffff', '#c9d2dc', '#8f9aa8', '#d8cdbb', '#b0a18a', '#9aa58f', '#c7a79a', '#7f8794', '#e6e0d4', '#a9b7c4', '#8c7f78', '#bcae9f', '#9fb0a8', '#cfc4cf', '#77808a', '#dbd6cc'];
const UMB = ['#15171a', '#1d2a44', '#15171a', '#5a1420', '#26392f', '#3d4148', '#15171a', '#8a6a2a'];
const PROTEST = ['He! Aufpassen!', 'Spinnst du eigentlich?', 'Hier gehen Leute!', 'Langsamer!', 'Geht es noch?'], STARTLE = ['Uh, das war knapp.', 'Achtung!'], GREET = ['Grüessech.', 'Guten Tag.', 'Hallo.', 'Salü.', 'Grüessech mitenand.'];
const V = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), C = new THREE.Color(), E = new THREE.Euler();

/** Canopy with eight sagging panels, tips, shaft and handle; the grip is the origin. White parts take the instance colour. */
function umbrella(): THREE.BufferGeometry {
  const p: number[] = [], c: number[] = [], ix: number[] = []; const add = (x: number, y: number, z: number, k: number) => { p.push(x, y, z); c.push(k, k, k); return p.length / 3 - 1; }; const R = .52, H = .74, S = 32, N = 7;
  for (let i = 0; i <= N; i++) for (let j = 0; j <= S; j++) { const r = i / N, a = j / S * Math.PI * 2, seam = Math.abs(Math.cos(a * 4)), e = 1 - (1 - seam) * .09 * r, y = H - .20 * r * r - (1 - seam) * .022 * r * (1 - r) * 4; add(Math.sin(a) * R * r * e, y, Math.cos(a) * R * r * e, .92 + .08 * seam); } for (let i = 0; i < N; i++) for (let j = 0; j < S; j++) { const a = i * (S + 1) + j, b = a + S + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); }
  const tube = (y0: number, y1: number, r: number) => { const o = p.length / 3; for (let k = 0; k < 2; k++) for (let j = 0; j < 6; j++) { const a = j / 6 * Math.PI * 2; add(Math.sin(a) * r, k ? y1 : y0, Math.cos(a) * r, .03); } for (let j = 0; j < 6; j++) { const n = (j + 1) % 6; ix.push(o + j, o + n, o + 6 + j, o + n, o + 6 + n, o + 6 + j); } }; tube(-.06, .07, .014); tube(.07, H + .05, .005);
  for (let j = 0; j < 8; j++) { const a = j / 8 * Math.PI * 2, o = p.length / 3; add(Math.sin(a) * .01, H - .22, Math.cos(a) * .01, .03); add(Math.sin(a) * R * .55, H - .075, Math.cos(a) * R * .55, .03); add(Math.sin(a) * R * .55, H - .082, Math.cos(a) * R * .55, .03); ix.push(o, o + 1, o + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
export class PeopleSystem implements ISystem {
  readonly id = 'people'; private ctx!: GameContext; slots: Slot[] = []; private umb: THREE.InstancedMesh | null = null; private t = 0; private at = 0; private epoch = 0; private talkT = 0; private o = { x: 0, y: 0, z: 0, h: 0 }; range = 170;
  constructor(readonly hub: Hub) {}
  get sim() { return this.hub.world.people; }
  async init(ctx: GameContext, progress?: (f: number, label: string) => void): Promise<void> {
    this.ctx = ctx; await this.hub.init(ctx); const ch = ctx.systems.get('characters') as Chars | undefined, L = (ch?.lib?.people ?? []).filter((q) => q.id !== 'player'); this.range = ctx.quality.mobile ? 130 : 180; if (!ch || !L.length) { console.warn('[sim] keine Passanten-Modelle vorhanden'); return; }
    this.fill = async (progress) => {
    const pg = new THREE.BoxGeometry(.074, .152, .008), pm = new THREE.MeshStandardMaterial({ name: 'phone', color: '#0b0c0e', roughness: .15, metalness: .3 }), ps = new THREE.MeshStandardMaterial({ name: 'phone_screen', color: '#05070a', roughness: .1, emissive: '#9fc0e8', emissiveIntensity: .9 });
    const bad = new Set<string>(), S = new Slices(); for (let i = 0; i < ctx.quality.npcs; i++) { progress?.(i / ctx.quality.npcs, 'Passanten'); const ok = L.filter((q) => !bad.has(q.id)); if (!ok.length) break; const w = ok[i % ok.length]; try {
      await S.rest(); const n = await ch.npc({ person: w.id, seed: 100 + i * 7, tint: '#ffffff', collide: true, own: true }), cloth: THREE.MeshStandardMaterial[] = [], skin = new Set<THREE.MeshStandardMaterial>(), hair = new Set<THREE.MeshStandardMaterial>(); n.rig.object.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).name === 'cloth') cloth.push(m.material as THREE.MeshStandardMaterial); else if (m.isMesh && (m.material as THREE.Material).name === 'skin') skin.add(m.material as THREE.MeshStandardMaterial); else if (m.isMesh && (m.material as THREE.Material).name === 'hair') hair.add(m.material as THREE.MeshStandardMaterial); }); const base = [...hair].map((h) => h.color.clone());
      const phone = new THREE.Mesh(pg, [pm, pm, pm, pm, ps, pm]); phone.visible = false; phone.layers.set(LAYER.MOVING); ctx.scene.add(phone); const s: Slot = { n, who: L.indexOf(w), sex: w.sex, age: w.age, cloth, skin: [...skin], hair: [...hair], base, agent: null, pose: '', upper: '', phone, umb: -1, d: 1e9, look: new THREE.Vector3(), hand: new THREE.Vector3(), gest: 0, raise: 0 }; this.free(s, i); this.slots.push(s);
    } catch (e) { console.warn('[sim] Person', w.id, e); bad.add(w.id); i--; } }
    this.umb = new THREE.InstancedMesh(umbrella(), new THREE.MeshStandardMaterial({ name: 'umbrella', vertexColors: true, roughness: .62, side: THREE.DoubleSide }), Math.max(1, this.slots.length)); this.umb.castShadow = true; this.umb.layers.set(LAYER.MOVING); this.umb.frustumCulled = false; this.umb.count = 0; this.umb.setColorAt(0, C.set(1, 1, 1)); ctx.scene.add(this.umb); this.assign(); };
    if (has('people')) await this.fill(progress);
  }
  private fill: ((p?: (f: number, label: string) => void) => Promise<void>) | null = null;
  /** The passers-by follow one by one when their models have arrived. */
  async late(): Promise<void> { if (this.fill && !this.umb) await this.fill(); }
  private free(s: Slot, i: number): void { s.agent = null; s.n.rig.object.visible = false; s.phone.visible = false; s.d = 1e9; s.n.speed = 0; s.n.place(V.set(3900, -300, 3900 + i * 3), 0); s.n.update(1 / 60, false); this.reset(s); }
  private reset(s: Slot): void { if (s.pose) s.n.rig.stop('full', .01); if (s.upper) s.n.rig.stop('upper', .01); s.pose = ''; s.upper = ''; s.gest = s.raise = 0; s.n.rig.setHand('r', null, 0); s.n.rig.setHand('l', null, 0); s.n.rig.lookAt(null, 0); }
  private assign(): void {
    const c = this.ctx.camera.position, W = this.hub.world.people, L = W.list.map((a) => ({ a, d: Math.hypot(a.x - c.x, a.z - c.z) })).filter((q) => q.d < this.range && !(q.a.state === 'door' && q.a.timer > .05)).sort((a, b) => a.d - b.d), live = new Set(W.list); if (this.epoch !== this.hub.epoch) { this.epoch = this.hub.epoch; this.slots.forEach((s, i) => this.free(s, i)); }
    const want = new Set(L.slice(0, Math.max(3, Math.round(this.slots.length * PERF.people))).map((q) => q.a)), T = this.hub.world.traffic; this.slots.forEach((s, i) => { if (!s.agent) return; const gone = !live.has(s.agent); if (gone || (!want.has(s.agent) && (s.d > this.range + 15 || T.hidden(s.agent.x, s.agent.z)))) this.free(s, i); });
    const has = new Set(this.slots.map((s) => s.agent)); for (const { a } of L) { if (!want.has(a) || has.has(a)) continue; let b: Slot | null = null, bc = 1e9; const near = this.slots.filter((s) => s.agent && Math.hypot(s.agent.x - a.x, s.agent.z - a.z) < 40); for (const s of this.slots) { if (s.agent) continue; const k = (s.sex === a.p.sex ? 0 : 3) + Math.abs(s.age - a.p.years) / 22 + hash(a.p.id, s.who) * .8 + (near.some((q) => q.who === s.who) ? 9 : 0); if (k < bc) { bc = k; b = s; } } if (!b) break; if (bc > 8 && Math.hypot(a.x - c.x, a.z - c.z) > 30) continue; /* no twin in view: wait until another figure is free */ this.take(b, a); }
  }
  private take(s: Slot, a: Agent): void { this.reset(s); s.agent = a; const r = s.n.rig, k = THREE.MathUtils.clamp(a.p.height / (r.height || 1.75), .9, 1.06); r.object.scale.setScalar(k); for (const m of s.cloth) m.color.set(TINTS[a.p.tint % TINTS.length]);
    const q = hash(a.p.id, 71), w = hash(a.p.id, 72); for (const m of s.skin) m.color.setRGB(.86 + .14 * q, .83 + .15 * q, .80 + .17 * q * w); s.hair.forEach((m, i) => m.color.copy(s.base[i]).multiply(C.set(HAIR[Math.floor(w * HAIR.length)])).multiplyScalar(s.age > 64 ? 1 : .8 + .5 * q)); r.object.visible = true; this.hub.pose(a, this.o); s.n.speed = a.v; s.n.place(V.set(this.o.x, this.o.y, this.o.z), this.o.h); if (a.state === 'sit') { s.pose = 'sit'; void r.play('sit_idle', { layer: 'full', fade: .01, loop: true }); } }
  private say(a: Agent, text: string, ms: number): void { if (this.talkT > 0) return; const c = this.ctx.camera.position; if (Math.hypot(a.x - c.x, a.z - c.z) > 14) return; this.talkT = 5; this.ctx.ui.subtitle(a.p.sex === 'm' ? 'Passant' : 'Passantin', text, ms); }
  fixedUpdate(dt: number): void {
    if (!this.hub.world || this.hub.alpha > .5) return; /* once per simulation tick */ this.talkT -= dt * 3; for (const e of this.hub.world.people.events) { const r = hash(e.agent.id, Math.floor(this.t)); if (e.type === 'protest') this.say(e.agent, pick(PROTEST, r), 2600); else if (e.type === 'startle') { if (this.hub.vehicles?.driver) this.say(e.agent, pick(STARTLE, r), 1800); } else this.say(e.agent, pick(GREET, r), 2000); } this.hub.world.people.events.length = 0;
  }
  update(dt: number): void {
    this.t += dt; if (!this.slots.length || dt <= 0) return; if ((this.at -= dt) < 0) { this.at = .25; this.assign(); } const c = this.ctx.camera.position, rain = this.hub.world.clock.rain > .3; let nu = 0;
    for (const s of this.slots) {
      const a = s.agent; if (!a) continue; this.hub.pose(a, this.o); const o = this.o, n = s.n, r = n.rig; s.d = Math.hypot(o.x - c.x, o.z - c.z); n.position.x = o.x; n.position.z = o.z; if (s.d > 70) n.position.y = o.y; n.heading = o.h; n.speed = a.v < .06 ? 0 : a.v;
      const want: Pose = a.state === 'sit' ? 'sit' : a.state === 'stand' ? 'rise' : ''; if (want !== s.pose) { if (want === 'sit') void r.play('sit_down', { layer: 'full' }); else if (want === 'rise') void r.play('stand_up', { layer: 'full' }); else if (s.pose === 'sit') r.stop('full', .4); s.pose = want; }
      const open = rain && a.p.umbrella && a.kind !== 'jog' && a.state !== 'enter' && a.state !== 'board' && a.state !== 'sit', still = a.v < .1, hab = hash(a.p.id, 31); const up: Upper = open ? '' : a.phone === 1 ? 'phone_use' : a.phone === 2 ? 'phone_call' : a.kind === 'jog' || a.state === 'sit' || a.speaker ? '' : hab < .16 ? 'pockets' : still && hab > .8 ? 'pockets' : '';
      if (up !== s.upper) { if (!up) r.stop('upper', .5); else void r.play(up, { layer: 'upper', loop: true, fade: .5 }); s.upper = up; }
      if (a.look && s.d < 45) { s.look.set(a.look.x, a.look.y, a.look.z); r.lookAt(s.look, .85); } else if (up === 'phone_use' && s.d < 45) { s.look.set(o.x + Math.sin(o.h) * .42, n.position.y + r.height * .72, o.z + Math.cos(o.h) * .42); r.lookAt(s.look, .8); } else r.lookAt(null, 0);
      // speaking hands
      s.gest += ((a.speaker && a.state === 'talk' ? 1 : 0) - s.gest) * Math.min(1, dt * 3); if (s.gest > .03 && s.d < 40) { const t = this.t * 1.7 + a.id; s.hand.set(Math.sin(t * 1.3) * .05 - .16, r.height * (.60 + .035 * Math.sin(t * 2.1)), .30 + .05 * Math.sin(t * 1.9 + 1)); this.local(s.hand, n, o.h); r.setHand('r', { pos: s.hand }, s.gest * .9, .25); } else if (!open && s.raise < .02) r.setHand('r', null, 0);
      // umbrella in the right hand, leaning against the walking direction
      s.raise += ((open ? 1 : 0) - s.raise) * Math.min(1, dt * 2.5); if (s.raise > .02) { const sw = Math.sin(this.t * 5.5 + a.id) * .008 * Math.min(1, a.v); s.hand.set(-.11, r.height * .66 + sw, .22); this.local(s.hand, n, o.h); r.setHand('r', { pos: s.hand }, s.raise, .9); if (s.raise > .6 && this.umb && s.d < 120) { Q.setFromEuler(E.set(-.10 + .05 * a.v, o.h, -.15, 'YXZ')); this.umb.setMatrixAt(nu, M.compose(s.hand, Q, ONE)); this.umb.setColorAt(nu++, C.set(UMB[a.p.umbrellaColor % UMB.length])); } }
      n.update(dt, false); const ph = a.phone > 0 && !open && s.d < 22; s.phone.visible = ph; if (ph) this.hold(s, a.phone === 2);
    }
    if (this.umb) { this.umb.count = nu; this.umb.visible = nu > 0; this.umb.instanceMatrix.needsUpdate = true; this.umb.instanceColor!.needsUpdate = true; }
  }
  /** Body-relative point (x left, y up, z forward) to world. */
  private local(p: THREE.Vector3, n: Npc, h: number): void { const x = p.x, z = p.z, s = Math.sin(h), c = Math.cos(h); p.set(n.position.x + c * x + s * z, n.position.y + p.y, n.position.z - s * x + c * z); }
  private hold(s: Slot, call: boolean): void { const h = s.n.rig.bone('hand_r'), m = s.n.rig.bone('middle_01_r'), i = s.n.rig.bone('index_01_r'); h.updateWorldMatrix(true, false); const a = h.getWorldPosition(new THREE.Vector3()), b = m.getWorldPosition(new THREE.Vector3()), k = i.getWorldPosition(new THREE.Vector3()), y = b.clone().sub(a).normalize(), side = k.sub(b), x = side.addScaledVector(y, -side.dot(y)).normalize(), z = new THREE.Vector3().crossVectors(x, y).normalize(); const palm = -1; s.phone.quaternion.setFromRotationMatrix(M.makeBasis(x.clone().multiplyScalar(palm), y, z.clone().multiplyScalar(palm))); s.phone.position.copy(a).lerp(b, call ? .95 : 1.05).addScaledVector(z, .028 * palm); }
  dispose(): void { for (const s of this.slots) { s.n.dispose(); s.phone.removeFromParent(); } this.umb?.removeFromParent(); this.umb?.geometry.dispose(); }
}
