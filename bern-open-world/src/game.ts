// Story missions, side activities, economy, progression and save games.
import * as THREE from 'three';
import { Geo, clamp } from './data';
import { City, Spot } from './city';
import { Hud, Blip, chf } from './hud';
import { Player } from './player';
import { Traffic, Vehicle, CARS } from './vehicle';
import { Environment } from './sky';
import { GameAudio } from './audio';

export interface Save {
  money: number; xp: number; done: string[]; owned: string[]; active: string; found: string[]; seen: string[]; flat: boolean;
  items: string[]; pos: [number, number] | null; time: number; day: number; season: number; stats: { km: number; fines: number; jobs: number };
}
const SAVE_KEY = 'bern-open-world-save-v1';
export const newSave = (): Save => ({ money: 120, xp: 0, done: [], owned: [], active: '', found: [], seen: [], flat: false, items: ['Halbtax-Abo', 'Stadtplan Bern'], pos: null, time: 9.4, day: 1, season: 1, stats: { km: 0, fines: 0, jobs: 0 } });

interface P { x: number; z: number }
interface Step {
  text: string; target?: P; radius?: number; need?: 'car' | 'foot'; talk?: [string, string][];
  enter?: () => void; done?: (dt: number) => boolean; fail?: () => string | null; timer?: number; clearTimer?: boolean; noRoute?: boolean;
}
interface Mission { id: string; title: string; giver: string; who: string; pitch: string; reward: number; xp: number; steps: () => Step[]; cleanup?: () => void }

export interface Ctx {
  geo: Geo; city: City; hud: Hud; player: Player; traffic: Traffic; env: Environment; audio: GameAudio; scene: THREE.Scene;
  setWaypoint(p: P | null): void; roadSpot(x: number, z: number, onRoad?: boolean): { x: number; z: number; h: number }; fadeTo(fn: () => void): void;
}

export class Game {
  save: Save = newSave();
  active: Mission | null = null; steps: Step[] = []; si = 0; timer = -1; talkI = 0; talkT = 0; comfort = 100;
  missionCar: Vehicle | null = null; ownedCar: Vehicle | null = null;
  private beacon: THREE.Mesh; private giverMarks = new Map<string, THREE.Mesh>(); private extra: THREE.Object3D[] = [];
  private missions: Mission[] = []; private shareTick = 0; private saveT = 20; private lastPos = new THREE.Vector3();
  private sites: { key: string; x: number; z: number; label: string; color: string; prompt: string; act: () => void }[] = [];
  private bagPts: P[] = []; private bags: THREE.Mesh[] = [];

  constructor(private c: Ctx) {
    const bm = new THREE.MeshBasicMaterial({ color: 0xf0c44a, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    this.beacon = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 24, 1, true), bm); this.beacon.visible = false; this.beacon.renderOrder = 5; c.scene.add(this.beacon);
    this.defineMissions(); this.defineSites();
  }

  // ------------------------------------------------------------------ helpers
  L(key: string, fb = 'zytglogge'): P { const l = this.c.city.landmarks.get(key) || this.c.city.landmarks.get(fb); return l ? { x: l.x, z: l.z } : { x: 0, z: 0 }; }
  get level() { return Math.floor(Math.sqrt(this.save.xp / 100)) + 1; }
  get levelFrac() { const l = this.level - 1; return (this.save.xp - l * l * 100) / ((l + 1) * (l + 1) * 100 - l * l * 100); }
  pay(n: number, why: string) { this.save.money += n; this.c.hud.toast(`${n >= 0 ? '+' : '−'} ${chf(Math.abs(n))} · ${why}`, n >= 0 ? 'good' : 'bad'); if (n > 0) this.c.audio.money(); }
  fine(n: number, why: string) { this.save.money = Math.max(0, this.save.money - n); this.save.stats.fines += n; this.c.hud.toast(`Busse ${chf(n)} · ${why}`, 'bad'); this.c.audio.ui(false); }
  addXp(n: number) { const before = this.level; this.save.xp += n; if (this.level > before) { this.c.hud.toast(`Ruf gestiegen: Stufe ${this.level}`, 'good'); } }
  has(id: string) { return this.save.done.includes(id); }

  load(): boolean { try { const s = localStorage.getItem(SAVE_KEY); if (!s) return false; this.save = { ...newSave(), ...JSON.parse(s) }; return true; } catch { return false; } }
  static hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch { return false; } }
  persist() {
    const p = this.c.player.pos, e = this.c.env;
    this.save.pos = this.active ? this.save.pos : [Math.round(p.x), Math.round(p.z)]; this.save.time = e.time; this.save.day = e.day; this.save.season = e.season;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch { /* storage unavailable */ }
  }
  reset() { this.save = newSave(); try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ } }

  private spawnCar(key: string, at: P, color?: number, kind: Vehicle['kind'] = 'mission'): Vehicle {
    const sp = this.c.roadSpot(at.x, at.z), v = new Vehicle(CARS[key], color, true);
    v.kind = kind; v.addHeadlight(); v.place(sp.x, sp.z, sp.h, this.c.geo); this.c.scene.add(v.group); return v;
  }
  private dropCar(v: Vehicle | null) { if (!v) return; if (this.c.player.vehicle === v) this.c.player.exit() || (this.c.player.vehicle = null, this.c.player.rig.root.visible = true); this.c.scene.remove(v.group); }

  /** Puts the player's own active car at a place (garage, home, mission start). */
  summonOwned(at: P) {
    if (!this.save.active) return null;
    if (this.ownedCar && this.ownedCar.spec.id !== this.save.active) { this.dropCar(this.ownedCar); this.ownedCar = null; }
    if (!this.ownedCar) { this.ownedCar = this.spawnCar(this.save.active, at, this.save.active === 'flitzer' ? 0x2f6f8f : undefined, 'player'); this.ownedCar.owned = true; }
    else { const sp = this.c.roadSpot(at.x, at.z); this.ownedCar.place(sp.x, sp.z, sp.h, this.c.geo); }
    return this.ownedCar;
  }

  enterable(): Vehicle[] { const l: Vehicle[] = [...this.c.traffic.shared]; if (this.ownedCar) l.push(this.ownedCar); if (this.missionCar) l.push(this.missionCar); return l; }

  // ------------------------------------------------------------------ missions
  private defineMissions() {
    const c = this.c, L = (k: string, fb?: string) => this.L(k, fb);
    const inCar = () => !!c.player.vehicle;
    this.missions = [
      {
        id: 'heimkehr', title: 'Heimkehr', giver: 'bahnhof', who: 'Noa', pitch: '', reward: 150, xp: 60,
        steps: () => [
          { text: '', talk: [['Noa', 'Bern. Zwölf Jahre war ich weg – und es riecht noch immer nach Regen auf Sandstein.'], ['Noa', 'Onkel Res hat geschrieben, ich soll zuerst bei der Zytglogge vorbei. Frau Tschanz wartet dort.']] },
          { text: 'Geh vom Bahnhof durch die Spitalgasse und die Marktgasse zur <b>Zytglogge</b>. <kbd class="k">Shift</kbd> sprintet, <kbd class="k">V</kbd> wechselt die Kamera.', target: L('zytglogge'), radius: 14 },
          { text: '', talk: [['Frau Tschanz', 'Du bist also das Gottenkind vom Res. Grüessech! Schau hinauf – merkst du etwas?'], ['Noa', 'Die Zeiger stehen still.'], ['Frau Tschanz', 'Seit gestern Nacht. Im Spielwerk ist ein Zahnrad gesprungen, fünfhundert Jahre alt. Ohne Ersatz schlägt morgen keine Stunde.'], ['Frau Tschanz', 'Dein Onkel kann es nachfräsen. Nimm ein TeilAuto am Casinoplatz und fahr zu ihm in die Matte.']] },
          { text: 'Steig am <b>Casinoplatz</b> in ein rotes <b>TeilAuto</b> (<kbd class="k">E</kbd>).', target: L('casinoplatz'), radius: 4, done: inCar },
          { text: 'Fahr über den Nydeggstalden hinunter in die <b>Matte</b> zu Onkel Res’ Garage.', target: L('matte'), radius: 12, need: 'car' },
          { text: '', talk: [['Onkel Res', 'Noa! Gross bist du geworden. Und fahren kannst du ja auch – halbwegs.'], ['Onkel Res', 'Das Zahnrad? Gib mir eine Nacht an der Fräse. Komm morgen wieder, dann bringst du es hinauf.']] },
        ],
      },
      {
        id: 'zahnrad', title: 'Ds Zahnrad', giver: 'matte', who: 'Onkel Res', pitch: 'Das Zahnrad ist fertig. Es muss heil zur Zytglogge – vor dem Stundenschlag.', reward: 400, xp: 120,
        steps: () => [
          { text: '', talk: [['Onkel Res', 'Da ist es. Messing, auf den Hundertstel genau. Fallen lassen ist verboten.'], ['Onkel Res', 'Und nimm den alten Piccolo. Er gehört jetzt dir – er mag die Kurven am Stalden, aber bremse früh.']], enter: () => { if (!this.save.owned.includes('flitzer')) { this.save.owned.push('flitzer'); } this.save.active = this.save.active || 'flitzer'; this.summonOwned(L('matte')); this.give('Zytglogge-Zahnrad'); } },
          { text: 'Steig in deinen <b>Aare Piccolo</b>.', done: inCar, target: L('matte'), radius: 3 },
          { text: 'Bring das Zahnrad zur <b>Zytglogge</b>, bevor die Stunde schlägt. Das Auto darf kaum Schaden nehmen.', target: L('zytglogge'), radius: 14, need: 'car', timer: 230, fail: () => (c.player.vehicle && c.player.vehicle.health < 55 ? 'Das Zahnrad hat den Aufprall nicht überstanden.' : null) },
          { text: '', clearTimer: true, enter: () => { this.take('Zytglogge-Zahnrad'); c.audio.chime(20); setTimeout(() => c.audio.bell(30, 3, 220), 2600); }, talk: [['Frau Tschanz', 'Gerade rechtzeitig. Hör hin …'], ['Frau Tschanz', 'Der Hahn kräht, die Bären drehen ihre Runde. Bern hat seine Zeit zurück.'], ['Frau Tschanz', 'Im Bundeshaus sucht übrigens jemand eine zuverlässige Botin. Frag am Bundesplatz nach Dominic.']] },
        ],
      },
      {
        id: 'session', title: 'Sessionsstress', giver: 'bundesplatz', who: 'Dominic', pitch: 'Drei Dossiers müssen vor der Abstimmung bei den richtigen Leuten sein. Zu Fuss bist du in der Altstadt oft schneller.', reward: 600, xp: 150,
        steps: () => [
          { text: '', talk: [['Dominic', 'Session, letzter Tag, und der Kopierer streikt. Drei Dossiers, drei Adressen, zwanzig Minuten.'], ['Dominic', 'Rathaus, Kornhaus, Käfigturm. Reihenfolge egal – Hauptsache, du bist zurück, bevor die Glocke zur Abstimmung ruft.']], enter: () => this.give('Dossiers (3)') },
          { text: 'Bring das erste Dossier zum <b>Rathaus</b>.', target: L('rathaus'), radius: 12, timer: 420 },
          { text: 'Zweites Dossier: <b>Kornhaus</b>.', target: L('kornhaus'), radius: 12 },
          { text: 'Drittes Dossier: <b>Käfigturm</b>.', target: L('kaefigturm'), radius: 12 },
          { text: 'Zurück zum <b>Bundesplatz</b> – die Abstimmung beginnt gleich.', target: L('bundesplatz'), radius: 14 },
          { text: '', clearTimer: true, enter: () => this.take('Dossiers (3)'), talk: [['Dominic', 'Alle drei? Und die Glocke hat noch nicht einmal geläutet. Merci vielmal!'], ['Dominic', 'Falls du Abkühlung brauchst: Im Marzili fragt Lou ständig nach Leuten für den Aareschwumm.']] },
        ],
      },
      {
        id: 'aare', title: 'Aareschwumm', giver: 'marzili', who: 'Lou', pitch: 'Drei Aaresäcke sind uns davongetrieben. Hol sie aus dem Fluss – und steig vor der Schwelle aus!', reward: 350, xp: 120,
        steps: () => {
          const r = this.riverRun(L('marzili'));
          const s: Step[] = [
            { text: '', talk: [['Lou', 'Ah, ein neues Gesicht! Regel Nummer eins: Die Aare trägt dich, du musst nur lenken.'], ['Lou', 'Regel Nummer zwei: Vor der Schwelle im Schwellenmätteli bist du draussen. Immer.']], enter: () => { this.bagPts = r.bags; this.bags = r.bags.map(b => this.addBag(b)); } },
            { text: 'Geh zum Ufer und spring in die <b>Aare</b>.', target: r.entry, radius: 9, done: () => c.player.swimming, noRoute: true },
          ];
          r.bags.forEach((b, i) => s.push({ text: `Lass dich treiben und sammle den <b>${i + 1}. Aaresack</b> ein.`, target: b, radius: 5, noRoute: true, done: () => { const d = Math.hypot(c.player.pos.x - b.x, c.player.pos.z - b.z) < 5; if (d) { c.scene.remove(this.bags[i]); c.audio.ui(); } return d; }, fail: () => this.passed(r.limit, r.dir) ? 'Du bist an der Schwelle vorbeigetrieben.' : null }));
          s.push({ text: 'Schwimm ans Ufer und steig <b>vor der Schwelle</b> aus.', target: r.exit, radius: 7, noRoute: true, done: () => !c.player.swimming && Math.hypot(c.player.pos.x - r.exit.x, c.player.pos.z - r.exit.z) < 30, fail: () => this.passed(r.limit, r.dir) ? 'Du bist an der Schwelle vorbeigetrieben.' : null });
          s.push({ text: '', enter: () => this.give('Aaresack'), talk: [['Lou', 'Sauber! Der Sack gehört dir. Damit bist du offiziell Bernerin – oder Berner, wie du willst.'], ['Lou', 'Am Bundesplatz suchen sie übrigens Fahrer für den Zibelemärit. Frühaufsteher bevorzugt.']] });
          return s;
        },
        cleanup: () => { for (const b of this.bags) c.scene.remove(b); this.bags = []; },
      },
      {
        id: 'zibele', title: 'Zibelemärit', giver: 'bundesplatz', who: 'Vreni', pitch: 'Vier Wirtschaften warten auf ihre Zwiebelzöpfe. Der Märit beginnt um fünf in der Früh – im Nebel.', reward: 800, xp: 180,
        steps: () => {
          const stops = this.deliveryStops(4);
          const s: Step[] = [
            { text: '', talk: [['Vreni', 'Vierter Montag im November, fünf Uhr früh, und ganz Bern riecht nach Zwiebeln und Glühwein.'], ['Vreni', 'Der Transporter ist geladen. Vier Beizen, vier Zöpfe – und fahr mir keine Konfetti-Kinder über den Haufen.']], enter: () => { c.env.setSeason(2); c.env.time = 5.1; c.env.autoWeather = false; c.env.setWeather('fog', true); this.missionCar = this.spawnCar('van', L('bundesplatz'), 0xe8e4da); this.give('Zwiebelzöpfe (4)'); } },
            { text: 'Steig in den <b>Saane Transporter</b>.', done: inCar, target: L('bundesplatz'), radius: 3 },
          ];
          stops.forEach((st, i) => s.push({ text: `Liefere einen Zwiebelzopf ans <b>${st.name}</b> (${i + 1}/4).`, target: st, radius: 13, need: 'car', timer: i === 0 ? 520 : undefined }));
          s.push({ text: 'Bring den Transporter zurück zum <b>Bundesplatz</b>.', target: L('bundesplatz'), radius: 14, need: 'car' });
          s.push({ text: '', clearTimer: true, enter: () => this.take('Zwiebelzöpfe (4)'), talk: [['Vreni', 'Alles geliefert, bevor es hell wird. Du hast dir einen Zibelechueche verdient.'], ['Vreni', 'Drüben beim BärenPark hat die Pflegerin Sorgen mit dem alten Mani. Schau doch vorbei.']] });
          return s;
        },
        cleanup: () => { c.env.autoWeather = true; this.dropCar(this.missionCar); this.missionCar = null; },
      },
      {
        id: 'mani', title: 'Mani, der Bär', giver: 'baerenpark', who: 'Pflegerin Selin', pitch: 'Mani frisst nicht. Die Tierärztin kommt mit dem Zug – hol sie am Bahnhof ab, schnell, aber sanft.', reward: 1200, xp: 250,
        steps: () => [
          { text: '', talk: [['Selin', 'Mani liegt seit dem Morgen nur da. Dr. Aebi ist unterwegs, aber vom Bahnhof hierher dauert es mit dem Bus zu lange.'], ['Selin', 'Sie wird im Auto operationsbereit sein müssen. Also: zügig – aber ohne Vollbremsungen.']], enter: () => { if (!c.player.vehicle) this.summonOwned(L('baerenpark')); } },
          { text: 'Fahr zum <b>Bahnhof</b> und hol Dr. Aebi ab.', target: L('bahnhofplatz', 'bahnhof'), radius: 16, need: 'car' },
          { text: '', talk: [['Dr. Aebi', 'Sie sind das Taxi? Gut. Ich ziehe unterwegs die Spritze auf – bitte keine Schlaglöcher.']], enter: () => { this.comfort = 100; } },
          { text: 'Bring Dr. Aebi zum <b>BärenPark</b>. Fahr zügig, aber ruhig.', target: L('baerenpark'), radius: 16, need: 'car', timer: 300, fail: () => this.comfort < 35 ? 'Dr. Aebi ist ausgestiegen: zu ruppig gefahren.' : null },
          { text: '', clearTimer: true, talk: [['Dr. Aebi', 'Ein Zahn. Nur ein entzündeter Zahn. In zwei Tagen frisst er wieder Rüebli.'], ['Selin', 'Und schau, was er im Gehege ausgegraben hat: ein altes Messingrad. Mit dem Berner Wappen.'], ['Noa', 'Das Original aus der Zytglogge … Frau Tschanz wird Augen machen.'], ['Noa', 'Zwölf Jahre weg – und nach einer Woche kennt mich die halbe Stadt. Bern, i bi wieder da.']], enter: () => this.give('Original-Zahnrad (1530)') },
        ],
      },
    ];
  }

  give(item: string) { if (!this.save.items.includes(item)) { this.save.items.push(item); this.c.hud.toast(`Erhalten: ${item}`, 'good'); } }
  take(item: string) { const i = this.save.items.indexOf(item); if (i >= 0) this.save.items.splice(i, 1); }

  private addBag(p: P): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 10), new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.5, emissive: 0xff5a10, emissiveIntensity: 0.4 }));
    m.position.set(p.x, this.c.geo.water(p.x, p.z) + 0.1, p.z); m.scale.y = 0.7; this.c.scene.add(m); return m;
  }
  private passed(limit: P, dir: [number, number]) { const p = this.c.player.pos; return (p.x - limit.x) * dir[0] + (p.z - limit.z) * dir[1] > 0 && Math.hypot(p.x - limit.x, p.z - limit.z) < 160; }

  /** Lays out the swim course along the real river axis downstream of a start point. */
  riverRun(from: P) {
    const geo = this.c.geo;
    // chain the river centre line into one polyline (the longest way)
    let best = geo.w.rivers[0];
    for (const r of geo.w.rivers) if (r.p.length > best.p.length) best = r;
    const pts: P[] = []; for (let i = 0; i < best.p.length; i += 2) pts.push({ x: best.p[i], z: best.p[i + 1] });
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    const at = (d: number): P => { d = clamp(d, 0, cum[cum.length - 1] - 0.01); let i = 1; while (cum[i] < d) i++; const t = (d - cum[i - 1]) / (cum[i] - cum[i - 1]); return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, z: pts[i - 1].z + (pts[i].z - pts[i - 1].z) * t }; };
    let bi = 0, bd = 1e9; pts.forEach((p, i) => { const d = Math.hypot(p.x - from.x, p.z - from.z); if (d < bd && geo.inBounds(p.x, p.z, 30)) { bd = d; bi = i; } });
    const d0 = cum[bi] + 15;
    const wet = (p: P) => geo.water(p.x, p.z) > 0;
    const inWater = (d: number) => { const p = at(d); if (wet(p)) return p; for (let r = 4; r < 40; r += 4) for (let a = 0; a < 6.28; a += 0.5) { const q = { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r }; if (wet(q)) return q; } return p; };
    const bank = (d: number): P => { const p = at(d); let b = p, bdist = 1e9; for (let r = 6; r < 70; r += 3) for (let a = 0; a < 6.28; a += 0.3) { const q = { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r }; if (!wet(q) && geo.inBounds(q.x, q.z, 10) && geo.ground(q.x, q.z) - geo.water(p.x, p.z) < 2.5 && !geo.blocked(q.x, q.z) && r < bdist) { b = q; bdist = r; } } return b; };
    const a = at(d0 + 500), b2 = at(d0 + 530), dl = Math.hypot(b2.x - a.x, b2.z - a.z) || 1;
    return { entry: inWater(d0), bags: [inWater(d0 + 110), inWater(d0 + 220), inWater(d0 + 330)], exit: bank(d0 + 420), limit: a, dir: [(b2.x - a.x) / dl, (b2.z - a.z) / dl] as [number, number], land: bank(d0) };
  }

  /** Real restaurants reachable by car, spread across the city. */
  deliveryStops(n: number): (P & { name: string })[] {
    const geo = this.c.geo, cand: (P & { name: string })[] = [];
    for (const s of this.c.city.cafes) {
      if (!s.name || s.kind === 'fast_food') continue;
      const nd = geo.nearest(geo.car, s.x, s.z, 30); if (!nd || geo.water(nd.x, nd.z)) continue;
      if (nd.e.some(e => e.way.br)) continue;
      cand.push({ x: nd.x, z: nd.z, name: s.name });
    }
    const out: (P & { name: string })[] = []; let cur = this.L('bundesplatz');
    for (let i = 0; i < n && cand.length; i++) {
      // next stop: 250-700 m from the previous one
      cand.sort((a, b2) => Math.abs(Math.hypot(a.x - cur.x, a.z - cur.z) - 450) - Math.abs(Math.hypot(b2.x - cur.x, b2.z - cur.z) - 450));
      const pick = cand.find(q => !out.some(o => Math.hypot(o.x - q.x, o.z - q.z) < 200 || o.name === q.name)) || cand[0];
      out.push(pick); cand.splice(cand.indexOf(pick), 1); cur = pick;
    }
    return out;
  }

  private defineSites() {
    const c = this.c;
    const site = (key: string, at: P, label: string, color: string, prompt: string, act: () => void) => this.sites.push({ key, x: at.x, z: at.z, label, color, prompt, act });
    site('garage', this.L('matte'), 'Garage Matte', '#6fb6ff', 'Garage Matte öffnen', () => this.garageMenu());
    const home = this.L('muehlenplatz', 'matte');
    site('home', { x: home.x + 6, z: home.z + 4 }, 'Loft in der Matte', '#9be38f', 'Loft', () => this.homeMenu());
    const bh = this.L('bahnhof', 'bahnhofplatz');
    site('kurier', { x: bh.x + 10, z: bh.z + 8 }, 'Kurierzentrale', '#ffb45e', 'Kurierauftrag annehmen', () => this.courierJob());
    // car sharing stations
    for (const k of ['casinoplatz', 'bahnhofplatz', 'bundesplatz', 'matte', 'baerenpark', 'helvetiaplatz', 'marzili', 'waisenhausplatz']) {
      const l = c.city.landmarks.get(k); if (!l) continue;
      const a = hashStr(k) * 6.28, sp = c.roadSpot(l.x + Math.cos(a) * 14, l.z + Math.sin(a) * 14);
      c.traffic.addShared(sp.x, sp.z, sp.h).addHeadlight();
    }
  }

  blips(): Blip[] {
    const out: Blip[] = [];
    const st = this.steps[this.si];
    if (this.active && st && st.target) out.push({ x: st.target.x, z: st.target.z, color: '#f0c44a', kind: 'mission', label: this.active.title });
    if (!this.active) { const m = this.nextMission(); if (m && m.id !== 'heimkehr') { const p = this.L(m.giver); out.push({ x: p.x, z: p.z, color: '#f0c44a', kind: 'mission', label: `Mission: ${m.title}` }); } }
    for (const s of this.sites) if (s.key !== 'garage' || this.has('heimkehr')) out.push({ x: s.x, z: s.z, color: s.color, kind: 'shop', label: s.label });
    for (const v of this.c.traffic.shared) out.push({ x: v.x, z: v.z, color: '#e2001a', kind: 'car', label: 'TeilAuto' });
    if (this.ownedCar) out.push({ x: this.ownedCar.x, z: this.ownedCar.z, color: '#ffffff', kind: 'car', label: 'Dein Auto' });
    for (const f of this.c.city.fountains) if (!this.save.found.includes(f.name)) out.push({ x: f.x, z: f.z, color: '#5ec8e8', kind: 'poi' });
    return out;
  }

  nextMission(): Mission | null { return this.missions.find(m => !this.has(m.id)) || null; }

  start(m: Mission) {
    this.active = m; this.steps = m.steps(); this.si = -1; this.timer = -1; this.persist();
    if (m.id !== 'heimkehr' || true) this.c.hud.banner('Mission', m.title, m.who);
    this.advance();
  }
  private advance() {
    this.si++;
    if (this.si >= this.steps.length) { this.complete(); return; }
    const st = this.steps[this.si];
    if (st.clearTimer) this.timer = -1;
    if (st.timer) this.timer = st.timer;
    this.talkI = 0; this.talkT = 0;
    if (st.enter) st.enter();
    this.c.setWaypoint(st.target && !st.noRoute ? st.target : null);
    if (st.talk) this.say();
  }
  private say() { const st = this.steps[this.si], l = st.talk![this.talkI]; this.talkT = Math.max(3.2, l[1].length * 0.062); this.c.hud.subtitle(l[0], l[1], this.talkT + 0.3); }
  skipTalk() { if (this.active && this.steps[this.si]?.talk) this.talkT = 0.01; }
  private complete() {
    const m = this.active!; this.save.done.push(m.id); this.active = null; this.timer = -1; this.c.setWaypoint(null);
    if (m.cleanup) m.cleanup();
    this.save.money += m.reward; this.addXp(m.xp); this.c.audio.money();
    this.c.hud.banner('Mission bestanden', m.title, `+ ${chf(m.reward)}`);
    const n = this.nextMission(); if (n) setTimeout(() => this.c.hud.toast(`Neue Mission: „${n.title}“ – ${n.who} wartet (gelbe Markierung).`), 4500);
    else setTimeout(() => this.c.hud.toast('Du hast die Geschichte abgeschlossen. Bern gehört dir – Kurierjobs, Brunnen und die Garage warten.', 'good'), 4500);
    this.persist();
  }
  failMission(why: string) {
    const m = this.active; if (!m) return;
    this.active = null; this.timer = -1; this.c.setWaypoint(null); if (m.cleanup) m.cleanup();
    for (const it of ['Zytglogge-Zahnrad', 'Dossiers (3)', 'Zwiebelzöpfe (4)']) this.take(it);
    this.c.hud.banner('Mission gescheitert', m.title, why); this.c.audio.ui(false);
  }

  private courierJob() {
    const c = this.c, spots: Spot[] = [...c.city.shops, ...c.city.cafes].filter(s => s.name);
    if (!spots.length) return;
    const a = spots[Math.floor(Math.random() * spots.length)]; let b = a;
    for (let i = 0; i < 40 && Math.hypot(a.x - b.x, a.z - b.z) < 350; i++) b = spots[Math.floor(Math.random() * spots.length)];
    const dist = Math.hypot(a.x - b.x, a.z - b.z), pay = Math.round((45 + dist * 0.22) / 5) * 5;
    const m: Mission = {
      id: 'kurier', title: 'Kurierauftrag', giver: 'bahnhof', who: 'Kurierzentrale', pitch: '', reward: pay, xp: 25,
      steps: () => [
        { text: `Hol die Sendung bei <b>${a.name}</b> ab.`, target: a, radius: 8 },
        { text: `Liefere die Sendung an <b>${b.name}</b>.`, target: b, radius: 8, timer: Math.round(90 + dist * 0.4), enter: () => this.give('Kuriersendung') },
        { text: '', clearTimer: true, enter: () => { this.take('Kuriersendung'); this.save.stats.jobs++; }, talk: [['Kundschaft', 'Merci, das ging ja tifig!']] },
      ],
    };
    this.start(m); this.save.done = this.save.done.filter(d => d !== 'kurier');
  }

  // ------------------------------------------------------------------ menus
  private garageMenu() {
    const c = this.c, hud = c.hud;
    const render = () => hud.sheet(s => {
      s.innerHTML = `<h1>Garage Matte</h1><p>Onkel Res: «Was darf’s sein?» · Kontostand ${chf(this.save.money)}</p><h2>Werkstatt</h2>`;
      const v = c.player.vehicle || this.ownedCar, row = document.createElement('div'); row.className = 'row'; s.appendChild(row);
      if (v && v.health < 99) { const cost = Math.round((100 - v.health) * 6); row.appendChild(hud.button(`${v.label || v.spec.name} reparieren · ${chf(cost)}`, () => { if (this.save.money >= cost) { this.save.money -= cost; v.health = 100; c.audio.ui(); render(); } else c.audio.ui(false); }, this.save.money >= cost ? 'pri' : '')); }
      else row.appendChild(Object.assign(document.createElement('p'), { textContent: v ? 'Dein Fahrzeug ist in einwandfreiem Zustand.' : 'Kein Fahrzeug in der Werkstatt.' }));
      s.insertAdjacentHTML('beforeend', '<h2>Fahrzeuge</h2>');
      for (const k of ['flitzer', 'kombi', 'van', 'limo', 'suv', 'sport']) {
        const sp = CARS[k], own = this.save.owned.includes(k), card = document.createElement('div'); card.className = 'card';
        card.innerHTML = `<div><div class="t">${sp.name}</div><div class="m">${sp.cls} · ${Math.round(sp.top * 3.6)} km/h · Beschleunigung ${'●'.repeat(Math.round(sp.power / 1.5))}${'○'.repeat(5 - Math.min(5, Math.round(sp.power / 1.5)))} · Haftung ${'●'.repeat(Math.round(sp.grip * 4))}${'○'.repeat(5 - Math.min(5, Math.round(sp.grip * 4)))}</div></div>`;
        const can = this.save.money >= sp.price;
        const b = own ? hud.button(this.save.active === k ? 'Ausgewählt' : 'Bereitstellen', () => { this.save.active = k; if (c.player.vehicle === this.ownedCar) c.player.exit(); this.summonOwned(this.L('matte')); c.audio.ui(); render(); }, this.save.active === k ? 'on' : '')
          : hud.button(k === 'flitzer' ? 'Geschenk von Res (Mission)' : `Kaufen · ${chf(sp.price)}`, () => { if (k !== 'flitzer' && can) { this.save.money -= sp.price; this.save.owned.push(k); this.save.active = k; if (c.player.vehicle === this.ownedCar) c.player.exit(); this.summonOwned(this.L('matte')); this.addXp(40); c.audio.money(); render(); } else c.audio.ui(false); }, can && k !== 'flitzer' ? 'pri' : '');
        if (!own && (!can || k === 'flitzer')) b.disabled = true;
        card.appendChild(b); s.appendChild(card);
      }
      const r2 = document.createElement('div'); r2.className = 'row'; r2.style.marginTop = '16px'; r2.appendChild(hud.button('Schliessen', () => { hud.closeModal(); this.persist(); })); s.appendChild(r2);
    });
    render();
  }

  private homeMenu() {
    const c = this.c, hud = c.hud, PRICE = 25000;
    hud.sheet(s => {
      s.innerHTML = `<h1>Loft in der Matte</h1><p>Zwei Zimmer unter dem Dach, Blick auf die Aare, das Rauschen der Schwelle inklusive.</p>`;
      const row = document.createElement('div'); row.className = 'row'; row.style.marginTop = '16px';
      if (!this.save.flat) row.appendChild(hud.button(`Kaufen · ${chf(PRICE)}`, () => { if (this.save.money >= PRICE) { this.save.money -= PRICE; this.save.flat = true; this.addXp(150); c.audio.money(); hud.closeModal(); hud.toast('Das Loft gehört dir. Hier kannst du schlafen und speichern.', 'good'); this.persist(); } else { c.audio.ui(false); hud.toast('Dafür reicht dein Geld noch nicht.', 'bad'); } }, this.save.money >= PRICE ? 'pri' : ''));
      else {
        row.appendChild(hud.button('Schlafen bis zum Morgen', () => { hud.closeModal(); c.fadeTo(() => { if (c.env.time > 7) c.env.day++; c.env.time = 7; this.persist(); hud.toast('Ausgeschlafen. Spiel gespeichert.', 'good'); }); }, 'pri'));
        row.appendChild(hud.button('Bis zum Abend ausruhen', () => { hud.closeModal(); c.fadeTo(() => { if (c.env.time > 20.5) c.env.day++; c.env.time = 20.5; this.persist(); }); }));
        if (this.save.active) row.appendChild(hud.button('Auto vors Haus stellen', () => { hud.closeModal(); this.summonOwned({ x: c.player.pos.x, z: c.player.pos.z }); }));
      }
      row.appendChild(hud.button('Schliessen', () => hud.closeModal())); s.appendChild(row);
    });
  }

  inventory() {
    const hud = this.c.hud, sv = this.save;
    hud.sheet(s => {
      s.innerHTML = `<h1>Inventar</h1><p>Noa Zbinden · Ruf Stufe ${this.level} · ${chf(sv.money)}</p><h2>Gegenstände</h2>` +
        (sv.items.length ? sv.items.map(i => `<div class="card"><div class="t">${i}</div></div>`).join('') : '<p>Leer.</p>') +
        `<h2>Besitz</h2><div class="grid2"><div class="kv"><span>Fahrzeuge</span><span>${sv.owned.map(k => CARS[k].name).join(', ') || '–'}</span></div><div class="kv"><span>Immobilie</span><span>${sv.flat ? 'Loft in der Matte' : '–'}</span></div></div>` +
        `<h2>Fortschritt</h2><div class="grid2"><div class="kv"><span>Missionen</span><span>${this.missions.filter(m => this.has(m.id)).length} / ${this.missions.length}</span></div><div class="kv"><span>Berner Brunnen entdeckt</span><span>${sv.found.length} / ${this.c.city.fountains.length}</span></div><div class="kv"><span>Sehenswürdigkeiten</span><span>${sv.seen.length} / ${SIGHTS.length}</span></div><div class="kv"><span>Kurieraufträge</span><span>${sv.stats.jobs}</span></div><div class="kv"><span>Gefahrene Kilometer</span><span>${sv.stats.km.toFixed(1)}</span></div><div class="kv"><span>Bussen bezahlt</span><span>${chf(sv.stats.fines)}</span></div></div>`;
      const r = document.createElement('div'); r.className = 'row'; r.style.marginTop = '18px'; r.appendChild(hud.button('Schliessen', () => hud.closeModal())); s.appendChild(r);
    });
  }

  // ------------------------------------------------------------------ per-frame
  /** Returns the current interaction (prompt + action) if any. */
  interaction(): { key: string; text: string; act: () => void } | null {
    const c = this.c, p = c.player.pos;
    if (this.active && this.steps[this.si]?.talk) return { key: 'E', text: 'Weiter', act: () => this.skipTalk() };
    if (c.player.vehicle) return null;
    if (!this.active) {
      const m = this.nextMission();
      if (m) { const g = this.L(m.giver); if (Math.hypot(p.x - g.x, p.z - g.z) < 5) return { key: 'E', text: `${m.who}: „${m.pitch}“`, act: () => this.start(m) }; }
      for (const s of this.sites) {
        if (s.key === 'garage' && !this.has('heimkehr')) continue;
        if (Math.hypot(p.x - s.x, p.z - s.z) < 5) return { key: 'E', text: s.prompt, act: s.act };
      }
    }
    return null;
  }

  onImpact(strength: number) { if (this.active?.id === 'mani') this.comfort -= strength * 2.2; }
  onPedHit() { this.fine(250, 'Person angefahren'); this.save.xp = Math.max(0, this.save.xp - 30); if (this.active?.id === 'mani') this.comfort -= 40; }

  update(dt: number) {
    const c = this.c, p = c.player.pos, hud = c.hud, v = c.player.vehicle;
    // distance statistics and car sharing fees
    if (v) { this.save.stats.km += Math.hypot(p.x - this.lastPos.x, p.z - this.lastPos.z) / 1000; if (v.kind === 'share') { this.shareTick += dt; if (this.shareTick > 20) { this.shareTick = 0; this.save.money = Math.max(0, this.save.money - 1); } } }
    this.lastPos.copy(p);
    if (this.active?.id === 'mani' && v) { if (v.slip > 4) this.comfort -= dt * 9; if (v.brake > 0.9 && v.speed > 9) this.comfort -= dt * 6; }
    // discoveries
    for (const f of c.city.fountains) if (!this.save.found.includes(f.name) && Math.hypot(p.x - f.x, p.z - f.z) < 7 && !v) {
      this.save.found.push(f.name); this.pay(50, `Brunnen entdeckt: ${f.name}`); this.addXp(15);
      if (this.save.found.length === c.city.fountains.length) { this.pay(1000, 'Alle Berner Brunnen gefunden!'); this.addXp(200); }
    }
    for (const [k, name] of SIGHTS) { const l = c.city.landmarks.get(k); if (l && !this.save.seen.includes(k) && Math.hypot(p.x - l.x, p.z - l.z) < 28) { this.save.seen.push(k); hud.toast(`Entdeckt: ${name}`, 'good'); this.addXp(10); } }
    // mission flow
    const st = this.active ? this.steps[this.si] : null;
    if (this.active && st) {
      if (this.timer >= 0) { this.timer -= dt; if (this.timer < 0) { this.failMission('Die Zeit ist abgelaufen.'); return; } }
      const why = st.fail ? st.fail() : null; if (why) { this.failMission(why); return; }
      if (st.talk) { this.talkT -= dt; if (this.talkT <= 0) { this.talkI++; if (this.talkI >= st.talk.length) this.advance(); else this.say(); } }
      else {
        const t = st.target, near = t ? Math.hypot(p.x - t.x, p.z - t.z) < (st.radius ?? 10) : true;
        const needOk = st.need === 'car' ? !!v && v.speed < 4 : st.need === 'foot' ? !v : true;
        const ok = st.done ? st.done(dt) : (near && needOk);
        if (ok) { c.audio.ui(); this.advance(); }
      }
    }
    // HUD
    const cur = this.active ? this.steps[this.si] : null;
    if (this.active && cur && !cur.talk) {
      const d = cur.target ? Math.hypot(p.x - cur.target.x, p.z - cur.target.z) : -1;
      hud.setObjective(this.active.title + (this.active.id === 'mani' && this.si >= 3 ? ` · Komfort ${Math.max(0, Math.round(this.comfort))}%` : ''), cur.text, d);
    } else if (!this.active) {
      const m = this.nextMission();
      if (m) { const g = this.L(m.giver); hud.setObjective('Nächste Mission', `„${m.title}“ – ${m.who} (gelbe Markierung)`, Math.hypot(p.x - g.x, p.z - g.z)); }
      else hud.setObjective('Freies Spiel', 'Kurierjobs am Bahnhof · Brunnen entdecken · Garage Matte');
    } else hud.setObjective(null);
    hud.setTimer(this.timer >= 0 ? `${Math.floor(this.timer / 60)}:${String(Math.floor(this.timer % 60)).padStart(2, '0')}` : null, this.timer < 30);
    // beacon
    const tgt = this.active && cur && cur.target ? cur.target : (!this.active && this.nextMission() ? this.L(this.nextMission()!.giver) : null);
    if (tgt) { const r = this.active ? Math.min(cur?.radius ?? 6, 9) : 2.2; this.beacon.visible = true; this.beacon.position.set(tgt.x, c.geo.surface(tgt.x, tgt.z, 1e9) + 14, tgt.z); this.beacon.scale.set(r * 0.5, 30, r * 0.5); (this.beacon.material as THREE.MeshBasicMaterial).opacity = 0.22 + Math.sin(performance.now() / 300) * 0.08; }
    else this.beacon.visible = false;
    for (const b of this.bags) { b.position.y = c.geo.water(b.position.x, b.position.z) + 0.1 + Math.sin(performance.now() / 400 + b.position.x) * 0.06; }
    this.saveT -= dt; if (this.saveT <= 0) { this.saveT = 30; if (!this.active) this.persist(); }
  }
}

const SIGHTS: [string, string][] = [['zytglogge', 'Zytglogge'], ['muenster', 'Berner Münster'], ['bundeshaus', 'Bundeshaus'], ['rathaus', 'Rathaus'], ['kornhaus', 'Kornhaus'], ['kaefigturm', 'Käfigturm'],
  ['heiliggeist', 'Heiliggeistkirche'], ['baerenpark', 'BärenPark'], ['plattform', 'Münsterplattform'], ['nydegg', 'Nydeggkirche'], ['einsteinhaus', 'Einsteinhaus'], ['helvetiaplatz', 'Helvetiaplatz'], ['bundesplatz', 'Bundesplatz'], ['histmuseum', 'Bernisches Historisches Museum']];
function hashStr(s: string) { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 9973; return h / 9973; }
