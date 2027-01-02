// WebAudio engine: positional one-shots and loops, weather and time driven ambience, room filter and reverb.
import * as THREE from 'three';
import type { IAudio } from '../core/types';
import type { Environment } from '../render/environment';
import { settings } from '../core/settings';
import { ALIAS, LOOPS, SHOTS } from './synth';
import { Birds, type Call } from './birds';

const SR = 32000;
interface L { src: AudioBufferSourceNode | null; gain: GainNode; pan: PannerNode | null; name: string; g: number; r: number; pos?: THREE.Vector3; amb: boolean }

export class AudioEngine implements IAudio {
  ctx: AudioContext | null = null;
  private master!: GainNode; private fx!: GainNode; private amb!: GainNode; private ambLp!: BiquadFilterNode; private verb!: ConvolverNode; private send!: GainNode;
  private bufs = new Map<string, AudioBuffer>(); private loops = new Map<string, L>(); private unknown = new Set<string>(); private alt = new Map<string, number>(); private lp = new THREE.Vector3(); private voices = 0; private inCar = 0;

  /** Real bird calls; the recording follows once the game runs. */
  birds = new Birds((c) => this.sing(c)); private birdFile: ArrayBuffer | null = null; private birdBuf: AudioBuffer | null = null; private birdGain!: GainNode;
  setBirds(file: ArrayBuffer) { this.birdFile = file; this.decodeBirds(); }
  private decodeBirds() { if (this.ctx && this.birdFile) { const f = this.birdFile; this.birdFile = null; this.ctx.decodeAudioData(f.slice(0)).then((b) => { this.birdBuf = b; }, (e) => console.warn('[audio] birds', e)); } }
  private sing(c: Call) {
    if (!this.ctx || !this.birdBuf || this.ctx.state !== 'running') return; const a = this.ctx, s = a.createBufferSource(), g = a.createGain(), f = a.createBiquadFilter(), p = a.createPanner(), d = c.pos.distanceTo(this.lp);
    // air takes the high notes away with distance
    f.type = 'lowpass'; f.frequency.value = 14000 * Math.exp(-d / 90); g.gain.value = c.gain; p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 12; p.rolloffFactor = 1.2; this.place(p, c.pos);
    s.buffer = this.birdBuf; s.playbackRate.value = c.rate; s.connect(f).connect(g).connect(p).connect(this.birdGain); s.onended = () => p.disconnect(); s.start(0, c.cut[0], c.cut[1] + 0.06);
  }

  private raw = new Map<string, Float32Array>();
  /** Starts synthesis in a worker while the world loads. */
  prewarm() {
    try {
      const w = new Worker(new URL('./synth.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<[string, Float32Array] | null>) => { if (e.data) this.raw.set(e.data[0], e.data[1]); else w.terminate(); };
      w.onerror = () => w.terminate(); w.postMessage(SR);
    } catch { /* buffers are generated on demand instead */ }
  }

  /** Must run inside a user gesture (iOS). */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext; if (!AC) return;
      const c = this.ctx = new AC({ latencyHint: 'interactive' });
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2; comp.connect(c.destination);
      this.master = c.createGain(); this.master.connect(comp); this.fx = c.createGain(); this.fx.connect(this.master); this.amb = c.createGain(); this.ambLp = c.createBiquadFilter(); this.ambLp.type = 'lowpass'; this.ambLp.frequency.value = 18000; this.amb.connect(this.ambLp).connect(this.master); this.birdGain = c.createGain(); this.birdGain.connect(this.amb); this.decodeBirds();
      this.verb = c.createConvolver(); this.verb.buffer = this.impulse(0.55); this.send = c.createGain(); this.send.gain.value = 0; this.fx.connect(this.send).connect(this.verb).connect(this.master);
      this.volumes(); settings.on(() => this.volumes());
      // Loops requested before the unlock start now.
      for (const l of this.loops.values()) this.startLoop(l);
      const resume = () => { if (c.state !== 'running' && !document.hidden) void c.resume(); }; addEventListener('pointerdown', resume); document.addEventListener('visibilitychange', () => { if (document.hidden) void c.suspend(); else resume(); });
    }
    void this.ctx.resume();
  }
  private volumes() { const s = settings.value, t = this.ctx!.currentTime; this.master.gain.setTargetAtTime(s.volMaster, t, 0.05); this.fx.gain.setTargetAtTime(s.volFx, t, 0.05); this.amb.gain.setTargetAtTime(s.volAmb, t, 0.05); this.birdGain.gain.setTargetAtTime(s.volBirds, t, 0.05); }
  private impulse(len: number) { const c = this.ctx!, n = len * c.sampleRate | 0, b = c.createBuffer(2, n, c.sampleRate); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); let y = 0; for (let i = 0; i < n; i++) { y += (Math.random() * 2 - 1 - y) * (0.7 - 0.5 * i / n); d[i] = y * Math.exp(-i / n * 6.5); } } return b; }
  private buffer(name: string, v: number): AudioBuffer | null {
    const k = name + v; let b = this.bufs.get(k); if (b) return b; const gen = SHOTS[name]?.[0] ?? LOOPS[name]?.[0]; if (!gen || !this.ctx) return null;
    const d = this.raw.get(k) ?? gen(SR, v); this.raw.delete(k); b = this.ctx.createBuffer(1, d.length, SR); b.copyToChannel(d as Float32Array<ArrayBuffer>, 0); this.bufs.set(k, b); return b;
  }
  private resolve(name: string, table: Record<string, unknown>): string | null { const n = name in table ? name : ALIAS[name]; if (n && n in table) return n; if (!this.unknown.has(name)) { this.unknown.add(name); console.warn(`[audio] unbekannter Klang: ${name}`); } return null; }
  private panner(pos: THREE.Vector3) { const p = this.ctx!.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 2.2; p.rolloffFactor = 1.1; p.maxDistance = 400; this.place(p, pos); return p; }
  private place(p: PannerNode, v: THREE.Vector3) { if (p.positionX) { const t = this.ctx!.currentTime; p.positionX.setTargetAtTime(v.x, t, 0.02); p.positionY.setTargetAtTime(v.y, t, 0.02); p.positionZ.setTargetAtTime(v.z, t, 0.02); } else p.setPosition(v.x, v.y, v.z); }

  listener(pos: THREE.Vector3, f: THREE.Vector3) {
    this.lp.copy(pos); const c = this.ctx; if (!c) return; const l = c.listener;
    if (l.positionX) { const t = c.currentTime, s = (p: AudioParam, v: number) => p.setTargetAtTime(v, t, 0.02); s(l.positionX, pos.x); s(l.positionY, pos.y); s(l.positionZ, pos.z); s(l.forwardX, f.x); s(l.forwardY, f.y); s(l.forwardZ, f.z); } else { l.setPosition(pos.x, pos.y, pos.z); l.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
  }
  play(name: string, pos?: THREE.Vector3, gain = 1, rate = 1) {
    if (!this.ctx || this.ctx.state !== 'running') { this.resolve(name, SHOTS); return; }
    const n = this.resolve(name, SHOTS); if (!n) return; if (pos && pos.distanceTo(this.lp) > 120 || this.voices > 36) return;
    const [, vars, ref] = SHOTS[n], last = this.alt.get(n) ?? 0, v = vars < 3 ? (last + 1) % vars : (last + 1 + Math.floor(Math.random() * (vars - 1))) % vars; this.alt.set(n, v);
    const b = this.buffer(n, v); if (!b) return; const c = this.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = rate * (vars > 2 ? 0.96 + Math.random() * 0.08 : 1); g.gain.value = gain * ref;
    s.connect(g); if (pos) { const p = this.panner(pos); g.connect(p).connect(this.fx); } else g.connect(this.fx); this.voices++; s.onended = () => { this.voices--; g.disconnect(); }; s.start();
  }
  /** Delayed by the speed of sound and darker with distance. */
  thunder(d: number) { setTimeout(() => this.play('thunder', undefined, Math.max(0.25, 1.1 - d / 3600), 1.05 - d / 9000), d / 343 * 1000); }

  loop(id: string, name: string, amb = false) {
    let l = this.loops.get(id);
    if (!l || l.name !== name) { l?.src?.stop(); l = { src: null, gain: null as never, pan: null, name, g: 0, r: 1, amb }; this.loops.set(id, l); if (this.ctx) this.startLoop(l); else this.resolve(name, LOOPS); }
    const me = l;
    return {
      set: (gain: number, rate = 1, pos?: THREE.Vector3) => {
        me.g = gain; me.r = rate; if (pos) (me.pos ??= new THREE.Vector3()).copy(pos); if (!this.ctx) return; if (!me.src) { if (gain > 0.001) this.startLoop(me); if (!me.src) return; }
        const t = this.ctx.currentTime; me.gain.gain.setTargetAtTime(gain * LOOPS[this.resolve(me.name, LOOPS)!][1], t, 0.06); me.src.playbackRate.setTargetAtTime(Math.max(0.05, rate), t, 0.04);
        if (pos && !me.pan) { me.pan = this.panner(pos); me.gain.disconnect(); me.gain.connect(me.pan).connect(me.amb ? this.amb : this.fx); } if (pos && me.pan) this.place(me.pan, pos);
      },
      stop: () => { const c = this.ctx; if (this.loops.get(id) === me) this.loops.delete(id); if (c && me.src) { me.gain.gain.setTargetAtTime(0, c.currentTime, 0.08); me.src.stop(c.currentTime + 0.5); me.src = null; } },
    };
  }
  private startLoop(l: L) {
    const c = this.ctx!, n = this.resolve(l.name, LOOPS); if (!n || l.src) return; const b = this.buffer(n, 0); if (!b) return;
    l.src = c.createBufferSource(); l.src.buffer = b; l.src.loop = true; l.src.playbackRate.value = Math.max(0.05, l.r); l.gain = c.createGain(); l.gain.gain.value = 0; l.gain.gain.setTargetAtTime(l.g * LOOPS[n][1], c.currentTime, 0.1); l.src.connect(l.gain);
    if (l.pos) { l.pan = this.panner(l.pos); l.gain.connect(l.pan).connect(l.amb ? this.amb : this.fx); } else l.gain.connect(l.amb ? this.amb : this.fx); l.src.start(0, Math.random() * b.duration);
  }
  /** 0 outside … 1 in a car with closed windows: muffles ambience and turns rain into drumming on the roof. */
  setCabin(k: number) { this.inCar = k; }

  private beds: Record<string, ReturnType<AudioEngine['loop']>> = {}; private tick = 0;
  /** Ambience mix from weather, time of day and enclosure. */
  update(dt: number, env: Environment, paused: boolean) {
    if (!this.ctx || (this.tick += dt) < 0.1) return; const step = this.tick; this.tick = 0;
    const ind = env.indoor, c = this.inCar, out = 1 - Math.max(ind * 0.85, c * 0.75), day = 1 - env.night, wind = env.wind.length(), q = paused ? 0.25 : 1;
    const bed = (n: string, g: number, r = 1) => { (this.beds[n] ??= this.loop('bed_' + n, n, true)).set(g * q, r); };
    if (!paused) this.birds.update(step, env, this.lp, Math.max(ind, c));
    bed('city', (0.35 + 0.65 * Math.min(1, day + 0.25)) * (0.3 + 0.7 * out)); bed('wind', Math.min(1.6, wind / 6) * (0.25 + 0.75 * out)); bed('crickets', 0.4 * env.night * (env.date.getMonth() >= 6 && env.date.getMonth() <= 8 ? 1 : 0) * (env.rain ? 0 : 1) * out);
    bed('rain', env.rain * 1.3 * out); bed('rain_roof', env.rain * Math.max(c, ind * 0.15)); bed('room', ind * (1 - c));
    const t = this.ctx.currentTime; this.ambLp.frequency.setTargetAtTime(18000 * Math.pow(0.05, Math.max(ind * 0.8, c)), t, 0.3); this.send.gain.setTargetAtTime(ind * 0.28 * (1 - c), t, 0.3);
  }
}
