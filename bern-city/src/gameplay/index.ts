// Game flow (system id 'gameplay'): morning in the flat, objectives, the player's car, getting in and out, phone, navigation, save data.
import * as THREE from 'three';
import { GROUP, type GameContext, type ISystem } from '../core/types';
import type { Ui } from '../ui/ui';
import { groups, type Physics } from '../physics/physics';
import type { Input } from '../input/input';
import type { CameraSystem } from '../render/camera';
import type { PlayerController } from '../character/index';
import type { CarKind, Vehicle, VehicleSystem } from '../vehicle/index';
import { CarEntry } from './entry';
import { walkPath } from './path';
import { Navigation, type Place } from './nav';
import { Phone } from './phone';
import { Router, type RoadData } from './route';

export type Chapter = 'wake' | 'morning' | 'lift' | 'car' | 'out' | 'free';
interface Anchor { pos: [number, number, number]; heading: number; free?: boolean }
type IEvent = { type: string; zone?: string; [k: string]: unknown };
interface InteriorLike extends ISystem { anchors: Record<string, Anchor>; zone: string | null; roomsReady: boolean; roomAt(p: THREE.Vector3): string | null; loadRooms(): Promise<void>; asleep(): void; wakeUp(): Promise<void>; on(f: (e: IEvent) => void): () => void; group: THREE.Object3D; phoneTaken: boolean; takePhone(): void; landing?(): THREE.Vector3; phoneNode: THREE.Object3D | null }
interface TransitLike extends ISystem { ride: unknown; abort?(): void; hub: { claim(v: unknown, on: boolean): void }; departures(id: string): { line: string; dest: string; min: number }[] }
interface Saved { chapter: Chapter; seated: boolean; stand: number[]; h: number; nav: Place | null; engine: boolean }
/** World rectangle in which play is possible; outside there is only background. */
export const EDGE = { x0: -535, x1: 555, z0: -515, z1: 475 };
const GOAL: Record<Chapter, string | null> = { wake: null, morning: 'Mach dich bereit: Bad, Kleider, Kaffee, Handy. Danach zur Wohnungstür.', lift: 'Nimm den Lift in die Tiefgarage (T).', car: 'Geh zu deinem Auto auf Platz 5.', out: 'Fahr über die Rampe hinaus auf die Waldmannstrasse.', free: null };
const PARKED: [CarKind, string][] = [['hatch', '#8a8f94'], ['suv', '#1a1c1f'], ['sedan', '#e9ebec'], ['kombi', '#55595e'], ['hatch', '#7c1a1e'], ['sedan', '#1b2f4a'], ['suv', '#b9bdc1'], ['hatch', '#e9ebec']];

export class Gameplay implements ISystem {
  readonly id = 'gameplay'; chapter: Chapter = 'free'; entry!: CarEntry; nav!: Navigation; phone!: Phone; router!: Router; car: Vehicle | null = null; private ctx!: GameContext; private parked: Vehicle[] = []; private stand = new THREE.Vector3(); private standH = 0; private edgeT = 0; private flip = 0; private stuck = 0; private stuckAt = new THREE.Vector3(); private done = new Set<string>(); private pos = new THREE.Vector3();
  private get P() { return this.ctx.systems.get('player') as PlayerController | undefined; } private get V() { return this.ctx.systems.get('vehicles') as VehicleSystem | undefined; } private get I() { return this.ctx.systems.get('interior') as InteriorLike | undefined; } private get T() { return this.ctx.systems.get('transit') as TransitLike | undefined; } private get cam() { return this.ctx.systems.get('camera') as CameraSystem | undefined; }

  async init(ctx: GameContext, progress?: (f: number, label: string) => void): Promise<void> {
    this.ctx = ctx; const P = this.P, V = this.V, ui = ctx.ui as unknown as Ui; if (!P || !V) return; progress?.(0, 'Spiel'); this.entry = new CarEntry(ctx, P, V); this.entry.onState = (s) => { (ctx.input as Input).touch.root.classList.toggle('busy', s !== 'foot' && s !== 'drive');  if (s === 'enter' && this.chapter === 'car') this.ctx.ui.objective(null); if (s === 'drive' && (this.chapter === 'car' || this.chapter === 'lift' || this.chapter === 'morning')) this.to(this.below(this.car!.object.position) ? 'out' : 'free'); };
    const a = this.I?.anchors.player_car; this.car = a ? await V.spawn('kombi', a.pos[0], a.pos[1] + .04, a.pos[2], a.heading, { player: true }) : await V.spawn('kombi', 192, 8, -84, -2.95, { player: true }); this.car.setLocked(true);
    progress?.(.4, 'Tiefgarage'); await this.park(); this.walls();
    const [road, bld, site] = await Promise.all([ctx.assets.json<RoadData>('world/roads.json'), ctx.assets.json<{ addr?: string; ring: number[][] }[]>('world/buildings.json'), ctx.assets.json<{ exitPath: number[][]; ramp: { centreline: number[][] } }>('models/interior/site.json').catch(() => null)]); this.router = new Router(road);
    this.nav = new Navigation(ctx, this.router, ui.map, () => { const d = this.entry.driving, c = this.car!, p = d ? c.object.position : P.position; return { x: p.x, y: p.y, z: p.z, heading: d ? c.heading : P.heading, car: d, below: this.below(p) }; }); if (site) this.nav.garagePath = [...[...site.ramp.centreline].reverse(), ...site.exitPath]; this.nav.places = this.places(road, bld);
    this.phone = new Phone({ game: ui.game, player: () => P, nav: this.nav, car: () => this.car, inHand: () => this.I?.phoneNode ?? null, canHold: () => P.enabled, free: () => this.chapter === 'free', resetCar: () => this.resetCar(), departures: (id) => this.T?.departures(id) ?? [], stops: () => road.stops.filter((s) => s.mode === 'tram').map((s) => ({ id: s.id, name: s.name })) });
    this.phone.request = () => this.usePhone(); ui.overlay = { open: () => this.phone.open, back: () => { if (this.phone.app === 'home') this.phone.close(); else this.phone.show('home'); } };
    if (this.car.screens) {
      // Both screens are 4 MB of picture that goes to the graphics chip with every redraw: often only for the eye inside the car.
      const S = this.car.screens, draw = S.update.bind(S); S.mapPainter = (g, x, z, h) => this.nav.paint(g, x, z, h); S.update = (s, t) => draw(s, t, this.cam?.mode === 'first' ? (ctx.quality.lite ? 8 : 15) : 1.5);
    }
    ctx.ui.addInteraction({ id: 'car_in', label: 'Einsteigen', position: this.pos, radius: 2.9, priority: 1, enabled: () => this.entry.state === 'foot' && P.enabled && !!this.car && Math.abs(this.car.speed) < .5 && Math.abs(this.car.object.position.y - P.position.y) < 1 && this.reach(), act: () => void this.entry.enter(this.car!).then((m) => { if (m) ctx.ui.toast(m); }) });
    ctx.ui.addInteraction({ id: 'car_out', label: 'Aussteigen', position: this.pos, radius: 6, enabled: () => this.entry.driving && Math.abs(this.car!.speed) < .5, act: () => { const m = this.entry.exit(); if (m) ctx.ui.toast(m); } });
    // the city is streamed: never drive or walk onto ground that has not arrived yet
    const W = ctx.systems.get('world') as unknown as { ready?(p: THREE.Vector3, r: number): boolean; stream?(p: THREE.Vector3): void } | undefined; let held = 0; if (W?.ready) ui.game.hold = () => { const o = P.rig.object.position, I = this.I, room = I && !I.roomsReady ? I.roomAt(this.tmp.copy(o).setY(o.y + .3)) : null; if (room && !['core', 'lift', 'garage'].includes(room)) { void I!.loadRooms().catch(() => undefined); if (++held === 2) ctx.ui.toast('Wohnung wird geladen …', 4000); return true; } const r = this.entry.driving ? 12 + Math.abs(this.car!.speed) * 2.5 : this.T?.ride ? 25 : 8; if (W.ready!(o, r)) { held = 0; return false; } W.stream?.(o); if (++held === 30) ctx.ui.toast('Umgebung wird geladen …', 4000); return true; };
    this.I?.on((e) => this.event(e)); progress?.(1, 'Spiel');
  }
  private below(p: THREE.Vector3) { const W = this.ctx.systems.get('world') as unknown as { height?(x: number, z: number): number } | undefined, g = W?.height?.(p.x, p.z); return g !== undefined && p.y < g - 1.6; }
  /** Neighbours' cars in the occupied bays; they cost nothing while nobody is in the garage. */
  private async park() {
    const A = this.I?.anchors; if (!A) return; const b = Object.entries(A).filter(([k, v]) => k.startsWith('bay_') && v.free === false).slice(0, this.ctx.quality.mobile || this.ctx.quality.lite ? 4 : 8); let i = 0;
    for (const [, v] of b) { const [k, c] = PARKED[i++ % PARKED.length], q = await this.V!.spawn(k, v.pos[0], v.pos[1] + .02, v.pos[2], v.heading + (i % 3 === 0 ? .03 : -.01), { color: c, kinematic: true }); q.engineOn = false; q.controls.handbrake = true; q.setLocked(true); q.lights.blinkL = q.lights.blinkR = false; this.T?.hub.claim(q, true); this.parked.push(q); }
  }
  /** Invisible limits at the edge of the built quarter. */
  private walls() { const R = this.ctx.physics.R, W = this.ctx.physics.world, { x0, x1, z0, z1 } = EDGE, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, lx = (x1 - x0) / 2 + 4, lz = (z1 - z0) / 2 + 4; for (const [x, z, hx, hz] of [[x0 - 1, cz, 1, lz], [x1 + 1, cz, 1, lz], [cx, z0 - 1, lx, 1], [cx, z1 + 1, lx, 1]]) W.createCollider(R.ColliderDesc.cuboid(hx, 60, hz).setTranslation(x, 30, z).setFriction(.1).setCollisionGroups(groups(GROUP.STATIC, GROUP.PLAYER | GROUP.VEHICLE))); }
  private places(road: RoadData, bld: { addr?: string; ring: number[][] }[]): Place[] {
    const o: Place[] = [{ name: 'Zuhause', detail: 'Waldmannstrasse 25', x: 192, z: -84, kind: 'home' }], seen = new Set<string>(); for (const s of road.stops) { const k = s.name + s.mode; if (seen.has(k)) continue; seen.add(k); o.push({ name: s.name, detail: s.mode === 'tram' ? 'Tramhaltestelle' : 'Bushaltestelle', x: s.x, z: s.z, kind: 'stop' }); }
    const ex = this.router.lanes.filter((l) => l.d.exit && !l.d.rail && l.name && !l.d.narrow); const e = ex.sort((a, b) => b.d.pts[b.d.pts.length - 1][0] - a.d.pts[a.d.pts.length - 1][0]).find((l) => { const q = l.d.pts[l.d.pts.length - 1]; return q[0] > 100 && this.router.car({ x: 192, z: -84, heading: -2.95 }, { x: q[0], z: q[2] })?.lanes.includes(l.d.id); }); if (e) { const q = e.d.pts[Math.max(0, e.d.pts.length - 3)]; o.push({ name: 'Richtung Europaplatz', detail: `bis Kartenrand, ${e.name}`, x: q[0], z: q[2], kind: 'edge' }); }
    const by = new Map<string, { l: number; p: number[] }>(); for (const r of road.roads) { if (!r.name) continue; let l = 0; for (let i = 1; i < r.pts.length; i++) l += Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][2] - r.pts[i - 1][2]); const c = by.get(r.name); if (!c || l > c.l) by.set(r.name, { l, p: r.pts[r.pts.length >> 1] }); } for (const [name, v] of by) o.push({ name, detail: 'Strasse', x: v.p[0], z: v.p[2], kind: 'street' });
    for (const b of bld) { if (!b.addr || seen.has(b.addr)) continue; seen.add(b.addr); let x = 0, z = 0; for (const p of b.ring) { x += p[0]; z += p[1]; } o.push({ name: b.addr, x: x / b.ring.length, z: z / b.ring.length, kind: 'address' }); } return o;
  }

  // ---------------------------------------------------------------- flow
  /** Called once when play begins. `fresh` starts the morning in the flat or, with `where` = 'street', beside the car; otherwise the loaded state continues. */
  begin(fresh: boolean, where: 'flat' | 'street' = 'flat') { if (fresh && where === 'street' && this.P) return this.street(); if (!fresh || !this.I || !this.P) return; this.ctx.env.hour = 7.5; void this.morning(); }
  /** Start outside: the car stands at the kerb in front of the house, everything for the day is packed. */
  private street() {
    const P = this.P!, gy = (x: number, z: number) => { const s = this.surface(x, z, 8); return this.ctx.physics.groundAt(x, z, s + 2, 5)?.y ?? s; }; this.ctx.env.hour = 9.5; this.I?.takePhone();
    if (this.car) this.car.place(191.5, gy(191.5, -84) + .05, -84, -2.95); P.teleport(new THREE.Vector3(188.6, gy(188.6, -85), -85), -2.6); this.cam?.snap(-2.6); this.chapter = 'out'; this.to('free');
  }
  async morning(): Promise<void> { const I = this.I!; this.done.clear(); this.to('wake'); I.asleep(); this.ctx.ui.toast('Donnerstag, 07:30. Bethlehem, Bern.', 3600); await I.wakeUp(); this.to('morning'); }
  private to(c: Chapter) { if (c === this.chapter && c !== 'wake') return; const was = this.chapter; this.chapter = c; this.ctx.ui.objective(GOAL[c]); if (c === 'free' && was !== 'free') this.ctx.ui.toast(this.ctx.input.isTouch ? 'Ab hier bist du frei. Navigation und Wetter findest du im Handy.' : 'Ab hier bist du frei. Mit T öffnest du das Handy mit Navigation und Wetter.', 6000); }
  private event(e: IEvent) {
    if (e.type === 'phone') { this.done.add('Handy'); this.phone.show(); } if (e.type === 'outfit') this.done.add('Kleider'); if (e.type === 'bathroom') this.done.add('Bad'); if (e.type === 'coffee') this.done.add('Kaffee');
    if (this.chapter === 'morning' && ['phone', 'outfit', 'bathroom', 'coffee'].includes(e.type)) { const L = ['Bad', 'Kleider', 'Kaffee', 'Handy'].filter((x) => !this.done.has(x)); this.ctx.ui.objective(L.length ? `Noch offen, wenn du magst: ${L.join(', ')}. Danach zur Wohnungstür.` : 'Du bist bereit. Geh zur Wohnungstür.'); }
    if (e.type === 'zone') { const z = e.zone ?? ''; if (this.chapter === 'morning' && (z === 'core' || z === 'lift' || z === 'stair')) { if (this.I && !this.I.phoneTaken) { this.I.takePhone(); this.ctx.ui.toast('Handy eingesteckt'); } this.to('lift'); } if ((this.chapter === 'lift' || this.chapter === 'morning') && z === 'garage') this.to('car'); }
  }
  private usePhone() { const d = this.entry.driving; if (this.entry.busy) return; if (d && Math.abs(this.car!.speed) > 1) { this.ctx.ui.toast('Halte an, bevor du das Handy benutzt.'); return; } if (!d && !this.P?.enabled && !this.T?.ride) return; if (this.I && !this.I.phoneTaken) { this.ctx.ui.toast('Dein Handy liegt noch in der Wohnung.'); return; } this.phone.show(); }

  // ---------------------------------------------------------------- loop
  update(dt: number): void {
    const P = this.P, c = this.car; if (!P || !this.entry) return; this.entry.after(); this.phone.update(dt); this.nav.update(dt); const p = P.position;
    if (this.entry.driving) this.pos.copy(c!.object.position); else if (c) { const l = c.object.worldToLocal(this.pos.copy(p)); this.pos.set(l.x >= 0 ? c.spec.width / 2 : -c.spec.width / 2, .6, THREE.MathUtils.clamp(l.z, -1.2, .7)); c.object.localToWorld(this.pos); }
    const in2 = this.ctx.input; if (!this.ctx.ui.menuOpen && !this.phone.open && (in2.mode === 'foot' || in2.mode === 'drive')) { const want = this.entry.driving ? 'drive' : 'foot'; if (!this.entry.busy && in2.mode !== want && !this.T?.ride) in2.mode = want; }
    // the camera inside the head must not see the head
    const h = P.rig.joint('head', this.tmp); P.hideHead = !P.enabled && this.entry.state !== 'foot' && h.distanceToSquared(this.ctx.camera.position) < .1;
    if (P.enabled && this.entry.state === 'foot') { this.stand.copy(p); this.standH = P.heading; }
    const near = this.ctx.camera.position.y < 7.2 && Math.hypot(this.ctx.camera.position.x - 190, this.ctx.camera.position.z + 35) < 70; for (const q of this.parked) if (!near) q.object.visible = false; // the vehicle package has already hidden what no camera can see
    if (c) c.keep = this.entry.state !== 'foot';
    if (this.chapter === 'out' && c && !this.below(c.object.position) && c.object.position.z < -72) this.to('free'); if ((this.chapter === 'lift' || this.chapter === 'car' || this.chapter === 'morning') && P.enabled && !this.I?.zone && Math.hypot(p.x - 180, p.z + 40) > 45) this.to('free');
    this.edgeT -= dt; const q = this.entry.driving ? c!.object.position : p; if (this.edgeT <= 0 && (q.x < EDGE.x0 + 5 || q.x > EDGE.x1 - 5 || q.z < EDGE.z0 + 5 || q.z > EDGE.z1 - 5)) { this.edgeT = 12; this.ctx.ui.toast('Hier endet das gebaute Quartier.'); } this.rescue(dt);
  }
  private tmp = new THREE.Vector3(); private reachT = -1; private reachOk = false;
  /** False when a wall or a closed door stands between the player and the car: nothing in the line of sight, or a short way around it. */
  private reach(): boolean {
    const now = this.ctx.time.elapsed; if (Math.abs(now - this.reachT) < .4) return this.reachOk; this.reachT = now; const ph = this.ctx.physics as Physics, c = this.car!, a = this.P!.position.clone(), b = this.pos.clone(); a.y += 1.1; b.y = Math.max(b.y, a.y - .4);
    const d = b.sub(a), l = d.length(), hit = l < .05 ? null : ph.world.castRay(new ph.R.Ray(a, d.multiplyScalar(1 / l)), l, true, ph.R.QueryFilterFlags.EXCLUDE_SENSORS, groups(0xffff, GROUP.STATIC | GROUP.DOOR));
    if (!hit) return this.reachOk = true; const p = walkPath(ph, this.P!.position.clone(), c.object.localToWorld(new THREE.Vector3(c.spec.width / 2 + .45, 0, 0)).setY(this.P!.position.y), .27); let n = 0, q = this.P!.position; for (const v of p ?? []) { n += v.distanceTo(q); q = v; } return this.reachOk = !!p && n < 7;
  }
  /** A car on its roof, or anything that has left the world, is put back. */
  private rescue(dt: number) {
    const c = this.car, P = this.P!; if (!c) return; const up = this.tmp.set(0, 1, 0).applyQuaternion(c.object.quaternion).y, lost = c.object.position.y < -40; this.flip = lost || up < .35 && Math.abs(c.speed) < 1 ? this.flip + dt : 0;
    if (this.flip > 2.5) { this.flip = 0; const o = c.object.position, n = this.router.near(o.x, o.z, undefined, undefined, 400, 1)[0], s = lost && n ? n.lane.d.pts[0] : [o.x, o.y, o.z], g = this.ctx.physics.groundAt(s[0], s[2], s[1] + 3, 8); c.place(s[0], (g?.y ?? s[1]) + .25, s[2], c.heading); this.ctx.ui.toast('Dein Auto steht wieder auf den Rädern.'); }
    // wedged between walls or posts: full throttle for some seconds without moving offers the way out
    const ctl = c.controls; if (this.entry.driving && ctl.throttle > .3 && !ctl.handbrake) { if (c.object.position.distanceTo(this.stuckAt) > .35) { this.stuckAt.copy(c.object.position); this.stuck = 0; } else if ((this.stuck += dt) > 4) { this.stuck = -12; this.ctx.ui.toast(this.ctx.input.isTouch ? 'Dein Auto steckt fest. Im Handy unter «Auto» kannst du es auf die Strasse zurücksetzen.' : 'Dein Auto steckt fest. Mit T und «Auto» kannst du es auf die Strasse zurücksetzen.', 7000); } } else if (this.stuck > 0) this.stuck = Math.max(0, this.stuck - dt);
    if (P.enabled && P.position.y < -40) P.teleport(this.stand.y > -40 ? this.stand.clone() : new THREE.Vector3(190, 8, -86), this.standH);
  }
  /** Puts the car on the nearest free piece of road, in the garage on its own bay. */
  resetCar(): boolean {
    const c = this.car; if (!c || this.entry.busy || Math.abs(c.speed) > 3) return false; const o = c.object.position; c.controls.throttle = 0; c.controls.reverse = false; this.stuck = 0;
    const bay = this.I?.anchors.player_car; if (this.below(o) && bay) { c.place(bay.pos[0], bay.pos[1] + .04, bay.pos[2], bay.heading); this.after(c); return true; }
    const free = (x: number, z: number) => this.V!.list.every((v) => v === c || Math.hypot(v.object.position.x - x, v.object.position.z - z) > 7);
    for (const n of this.router.near(o.x, o.z, c.heading, undefined, 400, 12)) {
      const L = n.lane; if (L.d.rail || L.d.junction || L.d.narrow) continue;
      for (const ds of [0, 9, -9, 18, -18, 30, -30]) {
        const s = Math.min(L.len - 3, Math.max(3, n.s + ds)); let i = 0; while (i < L.cum.length - 2 && L.cum[i + 1] < s) i++; const a = L.d.pts[i], b = L.d.pts[i + 1], k = (s - L.cum[i]) / Math.max(.01, L.cum[i + 1] - L.cum[i]), x = a[0] + (b[0] - a[0]) * k, y = a[1] + (b[1] - a[1]) * k, z = a[2] + (b[2] - a[2]) * k;
        if (!free(x, z)) continue; const g = this.ctx.physics.groundAt(x, z, y + 2, 5); if (!g) continue; c.place(x, g.y + .08, z, Math.atan2(b[0] - a[0], b[2] - a[2])); this.after(c); return true;
      }
    }
    return false;
  }
  private after(c: Vehicle) { c.controls.handbrake = true; if (this.entry.driving) this.cam?.snap(c.heading); this.ctx.ui.toast('Dein Auto steht wieder auf freier Fahrbahn.'); }
  serialize(): Saved { const E = this.entry, seated = E.state === 'drive'; let s = this.stand.clone(); const bed = this.I?.anchors.spawn; if (this.chapter === 'wake' && bed) s.set(...bed.pos); else if (this.T?.ride) { const r = this.P!.rig.object.position; let b: number[] | null = null, bd = Infinity; for (const q of this.router.data.stops) { const d = Math.hypot(q.x - r.x, q.z - r.z); if (q.mode === 'tram' && q.platform && d < bd) { bd = d; b = q.platform.reduce((m, v) => [m[0] + v[0] / q.platform!.length, m[1] + v[1] / q.platform!.length], [0, 0]); } } if (b) s = new THREE.Vector3(b[0], this.surface(b[0], b[1], r.y), b[1]); }
    else if (this.I?.zone === 'lift' && this.I.landing) s = this.I.landing(); // never inside the shaft: the cabin is elsewhere after loading
    return { chapter: this.chapter, seated, stand: s.toArray(), h: this.standH, nav: this.nav.target, engine: !!this.car?.engineOn }; }
  /** Ground including the raised pavement; `groundAt` from above would find the roof of a shelter. */
  private surface(x: number, z: number, y: number) { const W = this.ctx.systems.get('world') as unknown as { ground?(x: number, z: number): number } | undefined; return W?.ground?.(x, z) ?? y; }
  deserialize(d: unknown): void {
    const s = d as Saved; if (!s?.chapter || !this.entry) return; const P = this.P!; if (this.phone.open) this.phone.close(); this.T?.abort?.(); this.entry.reset(); this.nav.stop(); this.chapter = s.chapter; this.ctx.ui.objective(GOAL[s.chapter]);
    // saved in bed: the morning starts again
    if (s.chapter === 'wake' && this.I) { this.ctx.input.mode = 'foot'; if (this.car) this.car.engineOn = false; void this.morning(); return; }
    if (s.seated && this.car) this.entry.place(this.car); else if (s.stand?.every(Number.isFinite)) { if (!P.enabled) P.setEnabled(true); const g = this.ctx.physics.groundAt(s.stand[0], s.stand[2], s.stand[1] + 1, 60); P.teleport(new THREE.Vector3(s.stand[0], g?.y ?? s.stand[1], s.stand[2]), s.h ?? 0); this.cam?.setSubject(P.subject, .001); this.cam?.snap(s.h ?? 0); if (this.car) this.car.engineOn = false; this.ctx.input.mode = 'foot'; }
    if (s.nav) this.nav.start(s.nav);
  }
  dispose(): void { this.entry?.dispose(); for (const i of ['car_in', 'car_out']) this.ctx.ui.removeInteraction(i); }
}
export function createSystems(): ISystem[] { return [new Gameplay()]; }
