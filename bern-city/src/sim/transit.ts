// Tram line 8 on screen: poses the articulated model on the track, doors, destination, bell, and lets the player board, ride and leave.
import * as THREE from 'three';
import type { GameContext, Interaction, ISystem } from '../core/types';
import { DOORS, TRAM_LEN, type TramCar } from './core';
import type { Hub, PlayerLike } from './hub';
import { Passengers } from './passengers';
import { has } from '../core/packs';

interface TramView { follow(at: (d: number) => THREE.Vector3, speed: number, dt: number): void; doors: number; object: THREE.Object3D; setDestination(l: string, t: string): void; lights: { head: 0 | 1; blinkL: boolean; blinkR: boolean } }
interface VehSys extends ISystem { spawnTram(): Promise<TramView> }
interface Cam extends ISystem { mode: string; yaw: number; setSubject(s: unknown, blend?: number): void; setMode(m: string, b?: number): void }
interface View { v: TramView; car: TramCar | null; at: string | null }
/** Floor of the tram above the rails, standing place relative to the door (towards the left side of the car). */
const FLOOR = .36, STAND = .15;

export class TransitSystem implements ISystem {
  readonly id = 'transit'; private ctx!: GameContext; views: View[] = []; /** Tram the player is in, null outside. */ ride: TramCar | null = null; private door = 0; private phase: 'in' | 'ride' | 'out' = 'ride'; private ph = 0; private p = new THREE.Vector3(); private vel = new THREE.Vector3(); private last = new THREE.Vector3(); private hand = new THREE.Vector3(); private board!: Interaction; private leave!: Interaction; private cand: TramCar | null = null; private candDoor = 0; private heading = 0; private epoch = 0; private said = ''; private crowd: Passengers | null = null;
  constructor(readonly hub: Hub) {}
  /** The headless simulation, for other packages. */
  get sim() { return this.hub.world.trams; }
  /** Stops with their next departures; ids as in world/roads.json (tram stops only). */
  departures(stopId: string): { line: string; dest: string; min: number }[] { return this.hub.world.trams.departures(stopId); }
  async init(ctx: GameContext): Promise<void> {
    this.ctx = ctx; await this.hub.init(ctx); const V = ctx.systems.get('vehicles') as VehSys | undefined; if (V?.spawnTram) for (let i = 0; i < 3; i++) try { const v = await V.spawnTram(); v.object.visible = false; if (!i) this.measure(v); this.views.push({ v, car: null, at: null }); } catch (e) { console.warn('[sim] Tram', e); break; }
    if (has('people')) await this.late();
    const stop = (t: TramCar | null) => !!t && t.state === 'dwell' && t.doors > .9 && t.dwell > 2.4;
    this.board = { id: 'tram_board', label: 'Ins Tram 8 einsteigen', position: new THREE.Vector3(0, -999, 0), radius: 2.4, priority: 1, enabled: () => !this.ride && !this.hub.vehicles?.driver && !!this.hub.player?.enabled && stop(this.cand), act: () => this.enter() }; this.leave = { id: 'tram_leave', label: 'Aussteigen', position: new THREE.Vector3(0, -999, 0), radius: 4, priority: 2, enabled: () => this.phase === 'ride' && stop(this.ride), act: () => this.exit() }; ctx.ui.addInteraction(this.board); ctx.ui.addInteraction(this.leave); for (const v of this.views) this.hide(v, 1 / 60);
  }
  async late(): Promise<void> { if (!this.views.length || this.crowd) return; const c = new Passengers(this.ctx); await c.init(this.views[0].v.object); this.crowd = c; }
  /** Door positions come from the model, so that people walk to the real openings. */
  private measure(v: TramView): void { const z = new Map<string, number[]>(); v.object.updateMatrixWorld(true); const a = new THREE.Vector3(); v.object.traverse((o) => { const m = /^TDOOR_(\d)[FB]$/.exec(o.name); if (!m) return; v.object.worldToLocal(o.getWorldPosition(a)); const l = z.get(m[1]) ?? []; if (l.length < 2) l.push(a.z); z.set(m[1], l); }); const at = [...z.keys()].sort().map((k) => TRAM_LEN / 2 - z.get(k)!.reduce((x, y) => x + y, 0) / z.get(k)!.length); if (at.length >= 2 && at.every((d) => d > 1 && d < TRAM_LEN)) DOORS.at = at; }
  private hide(w: View, dt: number): void { w.car = null; w.v.object.visible = false; w.v.follow((d) => new THREE.Vector3(4200, -300, 4200 - d), 0, dt); }
  /** Point on the track of a tram, `d` metres behind its front, between two simulation ticks. */
  private at(t: TramCar, d: number, o = new THREE.Vector3()): THREE.Vector3 { const s = t.ps + (t.s - t.ps) * this.hub.alpha - d, q: [number, number, number] = [0, 0, 0]; t.track.path.at(s, q); return o.set(q[0], q[1], q[2]); }
  private spot(t: TramCar, door: number, side: number, o: THREE.Vector3): number { const d = DOORS.at[door], a = this.at(t, d - .5), b = this.at(t, d + .5), h = Math.atan2(a.x - b.x, a.z - b.z); this.at(t, d, o); o.x += Math.cos(h) * side; o.z -= Math.sin(h) * side; return h; }

  fixedUpdate(dt: number): void {
    const T = this.hub.world.trams; if (this.epoch !== this.hub.epoch) { this.epoch = this.hub.epoch; for (const v of this.views) this.hide(v, dt); if (this.ride) this.abort(); }
    for (const w of this.views) if (w.car && !T.list.includes(w.car)) this.hide(w, dt);
    for (const t of T.list) { let w = this.views.find((q) => q.car === t); if (!w) { w = this.views.find((q) => !q.car); if (!w) continue; w.car = t; w.at = null; w.v.object.visible = true; w.v.setDestination('8', t.track.dir); } w.v.follow((d) => this.at(t, d), t.v, dt); w.v.lights.head = 1;
      const near = this.at(t, 15, this.p).distanceTo(this.ctx.camera.position) < 70; if (w.v.doors === 0 && t.doors > 0 && near) this.ctx.audio.play('door_open', this.at(t, 15).setY(this.p.y + 1.5), .7, .8); if (w.v.doors > .95 && t.doors < .95 && near) this.ctx.audio.play('door_close', this.at(t, 15).setY(this.p.y + 1.5), .7, .8); w.v.doors = t.doors; }
    for (const e of T.events) this.ctx.audio.play('lift_bell', this.at(e.tram, 2).setY(e.tram.track.path.y[0] + 2), 1, .82); if (this.hub.alpha < .5) T.events.length = 0;
    this.offer(); if (this.ride) this.carry(dt);
  }
  update(): void { const k = this.crowd; if (!k) return; k.begin(); for (const w of this.views) if (w.car) k.add(w.v.object, w.car.id, w.car.load, this.at(w.car, 15, new THREE.Vector3()).distanceTo(this.ctx.camera.position), w.car === this.ride && this.hub.player ? this.hub.player.rig.object.position : null); k.end(); }
  private offer(): void {
    const P = this.hub.player; this.cand = null; if (!P || this.ride) return; let b = 9; for (const t of this.hub.world.trams.list) { if (t.state !== 'dwell') continue; for (let i = 0; i < DOORS.at.length; i++) { const q = this.hub.world.trams.door(t, i, .3), d = Math.hypot(q.x - P.position.x, q.z - P.position.z); if (d < b) { b = d; this.cand = t; this.candDoor = i; this.board.position.set(q.x, P.position.y, q.z); } } } if (this.cand) this.board.label = `Ins Tram 8 einsteigen, Richtung ${this.cand.track.dir}`;
  }
  private get cam(): Cam | undefined { return this.ctx.systems.get('camera') as Cam | undefined; }
  enter(): void {
    const P = this.hub.player, t = this.cand; if (!P || !t) return; this.ride = t; this.door = this.candDoor; this.phase = 'in'; this.ph = 0; this.hub.world.trams.riding = t; this.last.copy(P.rig.object.position); P.setEnabled(false); this.said = ''; this.heading = P.rig.object.rotation.y; const c = this.cam; if (c) { c.setSubject(this.subject(), .6); c.setMode('cockpit', .6); }
  }
  exit(): void { if (!this.ride) return; this.phase = 'out'; this.ph = 0; const c = this.cam; if (c) c.setSubject((this.hub.player as PlayerLike).subject, .8); this.hub.player!.rig.object.visible = true; }
  /** Subject for the camera: inside view by default, outside view with the camera key. */
  private subject() { const s = this, P = this.hub.player!; return { kind: 'vehicle', height: 3.4, length: 12, position: (o: THREE.Vector3) => o.copy(P.rig.object.position), heading: () => s.heading, velocity: (o: THREE.Vector3) => o.copy(s.vel), eye: (p: THREE.Vector3, q: THREE.Quaternion) => { p.copy(P.rig.object.position); p.y += P.rig.height * .935; q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, s.heading); } }; }
  /** Ends the ride at once, e.g. before a saved state is applied. */
  abort(): void { if (!this.ride) return; const P = this.hub.player; this.ride = null; this.hub.world.trams.riding = null; if (!P) return; P.rig.setHand('r', null, 0); P.rig.object.visible = true; this.cam?.setSubject(P.subject, .5); P.setEnabled(true); }
  private carry(dt: number): void {
    const P = this.hub.player!, t = this.ride!, T = this.hub.world.trams, o = P.rig.object, h = this.spot(t, this.door, STAND, this.p), sp = .8; this.p.y += FLOOR; let dh = Math.atan2(Math.sin(h - this.heading), Math.cos(h - this.heading)); if (this.phase === 'in') dh = Math.atan2(Math.sin(o.rotation.y - this.heading), Math.cos(o.rotation.y - this.heading)); this.heading += dh * Math.min(1, dt * (this.phase === 'in' ? 3 : 6)); this.vel.set(Math.sin(h) * t.v, 0, Math.cos(h) * t.v); this.leave.position.copy(o.position);
    if (this.phase === 'in') { t.block = 2; const g = this.p.clone(); const d = o.position.distanceTo(g), m = Math.min(d, sp * dt * 1.35), f = g.sub(o.position).normalize(); o.position.addScaledVector(f, m); if (d > .2) o.rotation.y = Math.atan2(f.x, f.z); this.move(dt, d > .1 ? sp : 0, o.rotation.y); this.ph += dt; if (this.ph > .5) o.visible = this.cam?.mode !== 'cockpit'; if (d < .12 || this.ph > 6) { this.phase = 'ride'; this.ctx.ui.toast(`Tram 8 Richtung ${t.track.dir}. Aussteigen an jeder Haltestelle.`, 4200); } return; }
    if (this.phase === 'out') { t.block = 2; const g = T.door(t, this.door, 1.1), y = this.p.y - FLOOR, G = new THREE.Vector3(g.x, y, g.z), gr = this.ctx.physics.groundAt(g.x, g.z, y + 1.2, 2); if (gr) G.y = gr.y; const d = Math.hypot(G.x - o.position.x, G.z - o.position.z), f = G.clone().sub(o.position).normalize(); o.position.addScaledVector(f, Math.min(d, sp * dt * 1.35)); if (d > .15) o.rotation.y = Math.atan2(f.x, f.z); this.move(dt, sp, o.rotation.y); this.ph += dt; P.rig.setHand('r', null, 0); if (d < .12 || this.ph > 5) { this.ride = null; T.riding = null; P.setEnabled(true); } return; }
    o.position.copy(this.p); o.rotation.y = h - Math.PI / 2 + .5; this.move(dt, 0, o.rotation.y); this.hand.set(this.p.x - Math.cos(h) * .28, this.p.y + 1.66, this.p.z + Math.sin(h) * .28); P.rig.setHand('r', { pos: this.hand }, 1, .9); o.visible = this.cam?.mode !== 'cockpit';
    const S = t.track.stops, next = S[t.next]; if (t.state === 'run' && t.since > 2.5 && next && this.said !== next.id) { this.said = next.id; this.ctx.ui.subtitle('Ansage', `Nächster Halt: ${next.name}`, 3600); } const end = t.next >= S.length - 1; if (t.state === 'dwell' && t.doors > .95 && end) { this.ctx.ui.subtitle('Ansage', 'Hier endet die Fahrt im Quartier. Bitte alle aussteigen.', 4200); this.exit(); } else if (t.state === 'run' && t.next >= S.length) this.abort();
  }
  private move(dt: number, v: number, h: number): void { const r = this.hub.player!.rig; r.locomotion({ velocity: new THREE.Vector3(Math.sin(h) * v, 0, Math.cos(h) * v), heading: h, grounded: true, crouch: 0 }, dt); r.update(dt); }
  dispose(): void { this.ctx.ui.removeInteraction('tram_board'); this.ctx.ui.removeInteraction('tram_leave'); this.crowd?.dispose(); }
}
