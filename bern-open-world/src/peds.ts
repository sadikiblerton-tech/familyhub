// Pedestrians with daily routines, activities and reactions to the player, traffic and weather.
import * as THREE from 'three';
import { Geo, GEdge, clamp, angDiff, mulberry } from './data';
import { Rig, randomLook, Pose } from './rig';
import { City, Spot } from './city';
import { Environment } from './sky';
import { labelTexture } from './textures';
import { Obstacle } from './vehicle';

type State = 'walk' | 'chat' | 'phone' | 'shop' | 'sit' | 'photo' | 'flee' | 'down' | 'watch' | 'greet';
const GREET = ['Grüessech!', 'Grüessech wohl!', 'Salü!', 'Tschou zäme!', 'Schöne Tag no!', 'Äuä, du bisch zrügg z Bärn?', 'Hesch o scho ghört? D Zytglogge steit still!', 'Ds Wätter isch hüt nid schlächt, gäu?', 'Muesch ungere Loube düre, de wirsch nid nass.', 'Gang mau ga luege bim Bäregrabe.'];
const ANGRY = ['Pass uf!', 'Hee! Spinnsch?', 'Gopfridstutz!', 'Langsam, Herrgott!', 'Hallo?! Hie het’s Lüt!'];
const SHOCK = ['Ui ui ui!', 'Hesch das gseh?', 'Jesses!', 'Um Himmels Wille!'];

export class Ped {
  rig: Rig; x = 0; z = 0; y = 0; heading = 0; state: State = 'walk'; timer = 0; speed = 1.4; base = 1.4;
  edge: GEdge | null = null; s = 0; side = 1; off = 0; fx = 0; fz = 0; lookX = 0; lookZ = 0; cool = 0; prev: State = 'walk';
  bubble: THREE.Sprite | null = null; bubbleT = 0; fixed = false; hitCool = 0;
  constructor(r: () => number, shadows: boolean) { this.rig = new Rig(randomLook(r), shadows); }
}

const bubbleCache = new Map<string, { tex: THREE.Texture; aspect: number }>();

export class Crowd {
  peds: Ped[] = []; density = 1; events: { type: string; x: number; z: number }[] = [];
  onHit: (p: Ped, speed: number) => void = () => {};
  private rnd = mulberry(4242); private timer = 0;

  constructor(private scene: THREE.Scene, private geo: Geo, private city: City, private env: Environment, private maxPeds: number, private shadows: boolean) {}

  say(p: Ped, text: string, dur = 2.8) {
    let c = bubbleCache.get(text); if (!c) bubbleCache.set(text, c = labelTexture(text, { bg: 'rgba(250,250,246,0.95)', fg: '#1a1a1a', font: '600 34px "Helvetica Neue", Arial, sans-serif', radius: 22, pad: 16 }));
    if (p.bubble) p.rig.root.remove(p.bubble);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: c.tex, depthTest: false, transparent: true }));
    sp.scale.set(0.34 * c.aspect, 0.34, 1); sp.position.y = p.rig.look.height + 0.42; sp.renderOrder = 10;
    p.rig.root.add(sp); p.bubble = sp; p.bubbleT = dur;
  }

  private near(list: Spot[], x: number, z: number, r: number): Spot | null {
    let best: Spot | null = null, bd = r;
    for (const s of list) { const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; best = s; } }
    return best;
  }

  private spawn(px: number, pz: number, initial: boolean) {
    const geo = this.geo, r = this.rnd;
    const a = r() * 6.283, d = (initial ? 12 : 45) + r() * 70, x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d;
    const n = geo.nearest(geo.foot, x, z, 40); if (!n || !n.e.length || !geo.inBounds(n.x, n.z, 12)) return;
    const hour = this.env.time, roll = r();
    const p = new Ped(r, this.shadows);
    p.base = (1.15 + r() * 0.5) * ((hour > 6.5 && hour < 9) || (hour > 16.5 && hour < 18.5) ? 1.2 : 1);
    const put = (sx: number, sz: number, st: State, t: number, face?: [number, number]) => {
      if (geo.blocked(sx, sz) || geo.water(sx, sz)) return false;
      p.x = sx; p.z = sz; p.state = st; p.timer = t; p.fixed = true;
      if (face) p.heading = Math.atan2(face[0] - sx, face[1] - sz);
      return true;
    };
    let placed = false;
    const cafe = this.near(this.city.cafes, n.x, n.z, 28), sight = this.near(this.city.sights, n.x, n.z, 30), shop = this.near(this.city.shops, n.x, n.z, 22);
    const dry = this.env.cur.rain < 0.3 && this.env.cur.snow < 0.3;
    if (roll < 0.14 && cafe && hour > 7.5 && hour < 23.5 && dry) placed = put(cafe.x + 0.6 + (r() < 0.5 ? 0.75 : -0.75), cafe.z + (r() - 0.5) * 0.4, 'sit', 40 + r() * 80, [cafe.x + 0.6, cafe.z]);
    else if (roll < 0.22 && sight && hour > 8 && hour < 20) placed = put(n.x + (r() - 0.5) * 3, n.z + (r() - 0.5) * 3, 'photo', 8 + r() * 14, [sight.x + (r() - 0.5) * 30, sight.z + (r() - 0.5) * 30]);
    else if (roll < 0.32 && shop) placed = put(n.x + (shop.x - n.x) * 0.5, n.z + (shop.z - n.z) * 0.5, 'shop', 6 + r() * 12, [shop.x * 2 - n.x, shop.z * 2 - n.z]);
    else if (roll < 0.42) placed = put(n.x + (r() - 0.5) * 2, n.z + (r() - 0.5) * 2, 'phone', 10 + r() * 25);
    else if (roll < 0.54 && this.peds.length < this.maxPeds - 1) {
      // two people chatting
      const ox = n.x + (r() - 0.5) * 3, oz = n.z + (r() - 0.5) * 3, ang = r() * 6.283;
      placed = put(ox + Math.cos(ang) * 0.45, oz + Math.sin(ang) * 0.45, 'chat', 15 + r() * 40, [ox, oz]);
      if (placed) {
        const q = new Ped(r, this.shadows); q.x = ox - Math.cos(ang) * 0.45; q.z = oz - Math.sin(ang) * 0.45; q.state = 'chat'; q.timer = p.timer; q.fixed = true; q.base = p.base;
        q.heading = Math.atan2(ox - q.x, oz - q.z); q.rig.phase = 2; this.finish(q, n.e[0]);
      }
    }
    if (!placed) { const e = n.e[Math.floor(r() * n.e.length)]; p.s = r() * e.len; this.assign(p, e); const t = p.s / e.len; p.x = e.a.x + (e.b.x - e.a.x) * t + p.fx * 0; p.z = e.a.z + (e.b.z - e.a.z) * t; p.state = 'walk'; this.finish(p, e, false); }
    else this.finish(p, n.e[0]);
  }

  private finish(p: Ped, e: GEdge, keepEdge = true) {
    if (keepEdge && !p.edge) { this.assign(p, e); p.s = 0; }
    p.y = this.geo.surface(p.x, p.z, 1e9); if (p.edge && !p.edge.way.br) p.y = this.geo.ground(p.x, p.z);
    p.rig.root.position.set(p.x, p.y, p.z); p.rig.root.rotation.y = p.heading;
    this.scene.add(p.rig.root); this.peds.push(p);
  }

  private assign(p: Ped, e: GEdge) {
    p.edge = e; const car = ['residential', 'tertiary', 'secondary', 'unclassified', 'service'].includes(e.way.k) && !e.way.cb;
    p.off = car ? e.way.w / 2 + 0.9 : (this.rnd() - 0.5) * Math.max(0.2, e.way.w - 1.2) * 0.8;
  }

  private nextEdge(p: Ped) {
    const e = p.edge!, opts = e.b.e.filter(n => n.b !== e.a && this.geo.inBounds(n.b.x, n.b.z, 10));
    if (!opts.length) { const back = e.b.e.find(n => n.b === e.a); if (back) { this.assign(p, back); p.s = 0; } return; }
    const dx = (e.b.x - e.a.x) / e.len, dz = (e.b.z - e.a.z) / e.len;
    let best = opts[0], bw = -1;
    for (const o of opts) {
      const c = ((o.b.x - o.a.x) * dx + (o.b.z - o.a.z) * dz) / o.len;
      const w = (c + 1.4) * (o.way.k === 'steps' ? 0.35 : o.way.k === 'pedestrian' || o.way.name ? 1.5 : 1) * (0.3 + this.rnd());
      if (w > bw) { bw = w; best = o; }
    }
    const keepOff = p.off; this.assign(p, best); p.s = 0;
    if (Math.abs(keepOff) < 3 && Math.abs(p.off) < 3) p.off = keepOff * 0.7 + p.off * 0.3;
  }

  private remove(p: Ped) { this.scene.remove(p.rig.root); const i = this.peds.indexOf(p); if (i >= 0) this.peds.splice(i, 1); }

  notify(type: 'horn' | 'crash', x: number, z: number) {
    for (const p of this.peds) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d > (type === 'crash' ? 45 : 22) || p.state === 'down' || p.state === 'flee' || p.state === 'sit') continue;
      if (p.state !== 'watch') p.prev = p.state;
      p.state = 'watch'; p.timer = type === 'crash' ? 4 + Math.random() * 3 : 1.6; p.lookX = x; p.lookZ = z;
      if (type === 'crash' && Math.random() < 0.4) this.say(p, SHOCK[Math.floor(Math.random() * SHOCK.length)]);
    }
  }

  greet(p: Ped, px: number, pz: number) {
    if (p.state === 'down' || p.state === 'flee') return;
    if (p.state !== 'greet') p.prev = p.state === 'watch' ? 'walk' : p.state;
    p.state = 'greet'; p.timer = 3; p.lookX = px; p.lookZ = pz;
    this.say(p, GREET[Math.floor(Math.random() * GREET.length)], 3.4);
  }

  update(dt: number, px: number, pz: number, playerSpeed: number, playerOnFoot: boolean, vehicles: Obstacle[], playerCar: any) {
    const geo = this.geo, env = this.env, hour = env.time;
    const timeF = hour < 5.5 ? 0.12 : hour < 7 ? 0.5 : hour < 9 ? 1.1 : hour < 11.5 ? 0.85 : hour < 14 ? 1.15 : hour < 17 ? 0.9 : hour < 19.5 ? 1.2 : hour < 23 ? 0.6 : 0.25;
    const weatherF = 1 - env.cur.rain * 0.45 - env.cur.snow * 0.3;
    const ob = geo.w.meta.oldBox, inOld = px > ob[0] && px < ob[1] && pz > ob[2] && pz < ob[3];
    const want = Math.round(this.maxPeds * this.density * timeF * weatherF * (inOld ? 1 : 0.6));
    this.timer -= dt;
    if (this.timer <= 0) { this.timer = 0.25; if (this.peds.length < want) this.spawn(px, pz, this.peds.length < want * 0.4); }
    const raining = env.cur.rain > 0.3 || env.cur.snow > 0.4;
    for (const p of [...this.peds]) {
      const dP = Math.hypot(p.x - px, p.z - pz);
      if (dP > 135) { this.remove(p); continue; }
      p.cool -= dt; p.hitCool -= dt;
      if (p.bubble) { p.bubbleT -= dt; if (p.bubbleT <= 0) { p.rig.root.remove(p.bubble); p.bubble = null; } }
      // danger from vehicles
      if (p.state !== 'down') {
        for (const v of vehicles) {
          const sp = Math.hypot(v.vx, v.vz); if (sp < 1.5) continue;
          const dx = p.x - v.x, dz = p.z - v.z, d = Math.hypot(dx, dz);
          if (d < v.r + 0.35 && sp > 2.2 && v.ref === playerCar && p.hitCool <= 0) {
            p.state = 'down'; p.timer = 6 + Math.random() * 3; p.hitCool = 10; p.heading = Math.atan2(v.vx, v.vz);
            this.events.push({ type: 'hit', x: p.x, z: p.z }); this.onHit(p, sp); this.notify('crash', p.x, p.z); break;
          }
          if (d < 5 + sp * 1.1 && p.state !== 'flee' && sp > 4) {
            const ahead = (dx * v.vx + dz * v.vz) / sp, lat = (dx * -v.vz + dz * v.vx) / sp;
            if (ahead > 0 && Math.abs(lat) < 2.4 && v.ref === playerCar) {
              if (p.state !== 'watch' && p.state !== 'greet') p.prev = p.state === 'sit' ? 'sit' : 'walk';
              p.state = 'flee'; p.timer = 1.6 + Math.random(); const sgn = lat >= 0 ? 1 : -1;
              p.fx = -v.vz / sp * sgn; p.fz = v.vx / sp * sgn;
              if (p.cool <= 0) { p.cool = 6; this.say(p, ANGRY[Math.floor(Math.random() * ANGRY.length)]); this.events.push({ type: 'shout', x: p.x, z: p.z }); }
            }
          }
        }
      }
      if (playerOnFoot && dP < 0.75 && p.state !== 'down' && p.state !== 'sit') {
        const dx = p.x - px, dz = p.z - pz, d = dP || 1; p.x += dx / d * dt * 2.2; p.z += dz / d * dt * 2.2;
        if (playerSpeed > 4.5 && p.cool <= 0) { p.cool = 8; this.say(p, ANGRY[Math.floor(Math.random() * ANGRY.length)]); this.events.push({ type: 'shout', x: p.x, z: p.z }); }
      }
      let pose: Pose = 'idle', spd = 0;
      switch (p.state) {
        case 'walk': {
          const e = p.edge; if (!e) { this.remove(p); continue; }
          p.speed = p.base * (raining && !p.rig.look.umbrella ? 1.45 : 1) * (e.way.k === 'steps' ? 0.7 : 1);
          p.s += p.speed * dt;
          if (p.s >= e.len) { this.nextEdge(p); }
          const ee = p.edge!, t = clamp(p.s / ee.len, 0, 1), dx = (ee.b.x - ee.a.x) / ee.len, dz = (ee.b.z - ee.a.z) / ee.len;
          const tx = ee.a.x + (ee.b.x - ee.a.x) * t - dz * p.off, tz = ee.a.z + (ee.b.z - ee.a.z) * t + dx * p.off;
          const mx = tx - p.x, mz = tz - p.z, md = Math.hypot(mx, mz);
          if (md > 0.05) { const st = Math.min(md, p.speed * 1.25 * dt); p.x += mx / md * st; p.z += mz / md * st; p.heading += clamp(angDiff(p.heading, Math.atan2(mx, mz)), -dt * 5, dt * 5); }
          const col = geo.collide(p.x, p.z, 0.3, p.y + 1); if (col) { p.x = col[0]; p.z = col[1]; }
          pose = p.speed > 2.1 ? 'run' : 'walk'; spd = p.speed;
          if (this.rnd() < dt * 0.012) { p.state = 'phone'; p.timer = 6 + this.rnd() * 14; }
          break;
        }
        case 'flee': {
          p.x += p.fx * 4.6 * dt; p.z += p.fz * 4.6 * dt; p.heading += clamp(angDiff(p.heading, Math.atan2(p.fx, p.fz)), -dt * 10, dt * 10);
          const col = geo.collide(p.x, p.z, 0.3, p.y + 1); if (col) { p.x = col[0]; p.z = col[1]; }
          pose = 'run'; spd = 4.6; p.timer -= dt; if (p.timer <= 0) { p.state = 'watch'; p.timer = 2; p.prev = 'walk'; p.lookX = px; p.lookZ = pz; }
          break;
        }
        case 'down': pose = 'fall'; p.timer -= dt; if (p.timer <= 0) { p.state = 'watch'; p.timer = 3; p.prev = 'walk'; p.lookX = px; p.lookZ = pz; } break;
        case 'watch': case 'greet':
          p.heading += clamp(angDiff(p.heading, Math.atan2(p.lookX - p.x, p.lookZ - p.z)), -dt * 6, dt * 6);
          pose = p.state === 'greet' ? 'wave' : 'idle'; p.timer -= dt;
          if (p.timer <= 0) { p.state = p.prev === 'watch' || p.prev === 'greet' || p.prev === 'flee' || p.prev === 'down' ? 'walk' : p.prev; if (p.state !== 'walk' && !p.fixed) p.state = 'walk'; if (p.timer <= 0 && p.state !== 'walk') p.timer = 8; }
          break;
        default:
          pose = p.state === 'chat' ? 'talk' : p.state === 'sit' ? 'sit' : p.state === 'photo' ? 'photo' : p.state === 'phone' ? 'phone' : 'idle';
          p.timer -= dt;
          if (p.state === 'sit' && raining) p.timer -= dt * 8;
          if (p.timer <= 0) { p.state = 'walk'; p.fixed = false; if (!p.edge) { this.remove(p); continue; } }
      }
      if (p.state === 'walk' || p.state === 'flee') {
        const yS = p.edge && p.edge.way.br ? geo.surface(p.x, p.z, p.y + 1.2) : geo.ground(p.x, p.z);
        p.y += clamp(yS - p.y, -dt * 6, dt * 6);
        if (geo.water(p.x, p.z) && geo.ground(p.x, p.z) < geo.water(p.x, p.z) - 0.5 && !(p.edge && p.edge.way.br)) { this.remove(p); continue; }
      }
      const root = p.rig.root;
      root.position.set(p.x, p.y, p.z); root.rotation.y = p.heading;
      root.visible = dP < 120;
      if (dP < 70) p.rig.animate(pose, dt, spd, raining && p.state !== 'sit' && p.state !== 'down');
    }
  }
}
