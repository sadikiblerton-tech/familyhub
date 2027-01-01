// Fully synthesised soundscape (Web Audio): engine, tyres, city, river, weather, birds, bells, trams, voices.
import { clamp } from './data';

export interface AudioState {
  inCar: boolean; rpm: number; throttle: number; slip: number; speed: number; carPitch: number;
  rain: number; wind: number; night: number; riverDist: number; traffic: number; crowd: number; trees: number;
  oldTown: number; tramDist: number; tramSpeed: number; swimming: boolean; hour: number;
}

export class GameAudio {
  ctx: AudioContext | null = null; master!: GainNode; private dry!: GainNode; private wet!: GainNode;
  private g: Record<string, GainNode> = {}; private f: Record<string, BiquadFilterNode> = {};
  private osc: OscillatorNode[] = []; private noiseBuf!: AudioBuffer;
  volume = 0.8; private birdT = 2; private murmurT = 1;

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = (window as any).AudioContext || (window as any).webkitAudioContext; if (!AC) return;
    const ctx: AudioContext = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.volume;
    const comp = ctx.createDynamicsCompressor(); this.master.connect(comp); comp.connect(ctx.destination);
    this.dry = ctx.createGain(); this.dry.connect(this.master);
    // synthetic reverb for narrow lanes and arcades
    const conv = ctx.createConvolver(), len = ctx.sampleRate * 1.6, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    conv.buffer = ir; this.wet = ctx.createGain(); this.wet.gain.value = 0.1; this.dry.connect(conv); conv.connect(this.wet); this.wet.connect(this.master);
    // noise source
    const nb = this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), nd = nb.getChannelData(0); let last = 0;
    for (let i = 0; i < nd.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; nd[i] = w * 0.5 + last * 6; }
    const layer = (name: string, type: BiquadFilterType, freq: number, q: number) => {
      const src = ctx.createBufferSource(); src.buffer = nb; src.loop = true; src.playbackRate.value = 0.8 + Math.random() * 0.4;
      const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = freq; fl.Q.value = q;
      const gn = ctx.createGain(); gn.gain.value = 0; src.connect(fl); fl.connect(gn); gn.connect(this.dry); src.start();
      this.g[name] = gn; this.f[name] = fl;
    };
    layer('city', 'lowpass', 320, 0.4); layer('river', 'bandpass', 900, 0.5); layer('rain', 'highpass', 2600, 0.3); layer('wind', 'bandpass', 420, 1.2);
    layer('skid', 'bandpass', 1500, 2.5); layer('road', 'lowpass', 520, 0.6); layer('tram', 'lowpass', 240, 1.5); layer('murmur', 'bandpass', 620, 1.6);
    // engine
    const eg = ctx.createGain(); eg.gain.value = 0; const ef = ctx.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 900; ef.connect(eg); eg.connect(this.dry);
    this.g.engine = eg; this.f.engine = ef;
    for (const [type, det] of [['sawtooth', 1], ['square', 0.5], ['sawtooth', 1.51]] as [OscillatorType, number][]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = 40; const og = ctx.createGain(); og.gain.value = det === 1 ? 0.5 : 0.28; o.connect(og); og.connect(ef); o.start();
      (o as any)._det = det; this.osc.push(o);
    }
  }

  setVolume(v: number) { this.volume = v; if (this.ctx) this.master.gain.value = v; }

  private set(n: AudioParam, v: number, tc = 0.15) { n.setTargetAtTime(v, this.ctx!.currentTime, tc); }

  update(dt: number, s: AudioState) {
    const ctx = this.ctx; if (!ctx || ctx.state !== 'running') return;
    const inside = s.inCar ? 0.7 : 1;
    this.set(this.g.engine.gain, s.inCar ? 0.05 + s.rpm * 0.09 + s.throttle * 0.06 : 0);
    const base = (34 + s.rpm * 150) * s.carPitch;
    for (const o of this.osc) this.set(o.frequency, base * (o as any)._det, 0.05);
    this.set(this.f.engine.frequency, 380 + s.rpm * 1700 + s.throttle * 700);
    this.set(this.g.skid.gain, s.inCar ? clamp((s.slip - 1.2) * 0.07, 0, 0.22) : 0, 0.06);
    this.set(this.g.road.gain, s.inCar ? clamp(s.speed * 0.006, 0, 0.16) * (1 + s.rain) : 0);
    this.set(this.g.city.gain, (0.04 + s.traffic * 0.13) * (1 - s.night * 0.6) * inside);
    this.set(this.g.river.gain, clamp(1 - s.riverDist / 90, 0, 1) ** 2 * 0.22 * inside + (s.swimming ? 0.2 : 0));
    this.set(this.g.rain.gain, s.rain * 0.22 * (s.inCar ? 1.1 : 1)); this.set(this.f.rain.frequency, s.inCar ? 1400 : 2600);
    this.set(this.g.wind.gain, (0.02 + s.wind * 0.12) * inside); this.set(this.f.wind.frequency, 300 + s.wind * 500 + Math.sin(ctx.currentTime * 0.4) * 120, 0.5);
    this.set(this.g.tram.gain, clamp(1 - s.tramDist / 60, 0, 1) * (0.05 + s.tramSpeed * 0.02) * inside);
    this.set(this.g.murmur.gain, s.crowd * 0.07 * inside);
    this.set(this.wet.gain, 0.06 + s.oldTown * 0.3 * (s.inCar ? 0.3 : 1), 0.5);
    this.murmurT -= dt; if (this.murmurT <= 0) { this.murmurT = 0.18 + Math.random() * 0.3; this.set(this.f.murmur.frequency, 380 + Math.random() * 900, 0.08); }
    // birds: daytime, dry, near trees
    this.birdT -= dt;
    if (this.birdT <= 0) {
      this.birdT = 0.6 + Math.random() * 3.5;
      const act = s.trees * (1 - s.night) * (1 - s.rain) * (s.hour < 8 ? 1.5 : 1) * inside;
      if (Math.random() < act) this.bird();
    }
  }

  private tone(freq: number, dur: number, vol: number, type: OscillatorType = 'sine', slideTo?: number, delay = 0) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.dry); o.start(t); o.stop(t + dur + 0.05);
  }
  private burst(freq: number, q: number, dur: number, vol: number, delay = 0) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime + delay, src = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noiseBuf; fl.type = 'bandpass'; fl.frequency.value = freq; fl.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl); fl.connect(g); g.connect(this.dry); src.start(t, Math.random() * 2, dur + 0.05);
  }

  bird() { const f = 2200 + Math.random() * 2400, n = 1 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) this.tone(f * (1 + Math.random() * 0.2), 0.09 + Math.random() * 0.08, 0.025, 'sine', f * (0.8 + Math.random() * 0.6), i * 0.14); }
  step(wet: boolean, crouch: boolean) { this.burst(wet ? 1800 : 700 + Math.random() * 300, 1.2, 0.07, crouch ? 0.02 : 0.055); }
  splash() { this.burst(900, 0.6, 0.7, 0.3); this.burst(2600, 0.8, 0.5, 0.15, 0.05); }
  crash(strength: number) { const v = clamp(strength / 18, 0.08, 0.6); this.burst(180, 0.7, 0.35, v); this.burst(2400, 0.9, 0.18, v * 0.5); this.tone(70, 0.3, v * 0.8, 'triangle', 35); }
  horn(vol = 0.16, delay = 0) { this.tone(415, 0.42, vol, 'square', undefined, delay); this.tone(523, 0.42, vol * 0.8, 'square', undefined, delay); }
  door() { this.burst(220, 1.5, 0.12, 0.25); this.tone(95, 0.12, 0.2, 'triangle', 60); }
  ui(ok = true) { this.tone(ok ? 880 : 300, 0.09, 0.08, 'triangle'); if (ok) this.tone(1320, 0.12, 0.06, 'triangle', undefined, 0.08); }
  money() { for (let i = 0; i < 4; i++) this.tone(1568 + i * 262, 0.12, 0.06, 'triangle', undefined, i * 0.06); }
  shout(dist: number) { const v = clamp(1 - dist / 40, 0, 1) * 0.12; if (v < 0.01) return; const f = 500 + Math.random() * 300; this.tone(f, 0.28, v, 'sawtooth', f * 1.35); this.burst(1400, 2, 0.25, v * 0.6); }
  tramBell(dist: number) { const v = clamp(1 - dist / 90, 0, 1) * 0.16; if (v < 0.01) return; for (let i = 0; i < 2; i++) { this.tone(1975, 0.5, v, 'sine', undefined, i * 0.32); this.tone(2960, 0.35, v * 0.4, 'sine', undefined, i * 0.32); } }
  /** Church bell built from inharmonic partials; dist in metres. */
  bell(dist: number, strikes: number, base = 196) {
    const v = clamp(1 - dist / 700, 0.04, 1) * 0.3;
    const parts = [[0.5, 1.0, 5.5], [1, 0.8, 4.5], [1.19, 0.55, 3.2], [1.5, 0.4, 2.6], [2, 0.5, 2.2], [2.51, 0.25, 1.6], [3.01, 0.18, 1.1], [4.1, 0.1, 0.8]];
    for (let s = 0; s < strikes; s++) for (const [m, a, d] of parts) this.tone(base * m, d, v * a * 0.5, 'sine', undefined, s * 1.9);
  }
  chime(dist: number) { const v = clamp(1 - dist / 500, 0.04, 1) * 0.16; [523, 659, 587, 392].forEach((f, i) => { this.tone(f, 1.4, v, 'sine', undefined, i * 0.55); this.tone(f * 2.76, 0.5, v * 0.25, 'sine', undefined, i * 0.55); }); }
}
