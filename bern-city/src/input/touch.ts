// Touch layer: floating stick (left), look drag (right), contextual buttons, steering slider, pedals. All sizes in CSS px.
import type { Action } from '../core/types';
import { settings } from '../core/settings';
import { icon } from '../ui/icons';
import type { Input } from './input';

interface Btn { id: string; action?: Action; el: HTMLElement; modes: string; hold: boolean }

export class TouchControls {
  root = document.createElement('div'); stick = { x: 0, y: 0 };
  private base = document.createElement('div'); private knob = document.createElement('div');
  private btns: Btn[] = []; private held = new Set<Action>(); private pressedQ: Action[] = [];
  private stickId = -1; private stickO = { x: 0, y: 0 }; private looks = new Map<number, { x: number; y: number; t: number; moved: number }>();
  private lx = 0; private ly = 0; private pinch = 0; private zoom = 0; private gas = 0; private brake = 0; private gasHeld = false; private brakeHeld = false;
  private steer = 0; private steerId = -1; private steerV = 0; private slider = document.createElement('div'); private sliderKnob = document.createElement('div'); private sprintLock = false;
  private steerL = false; private steerR = false;
  editing = false; private label = ''; private mode = '';

  constructor(private input: Input) {
    const r = this.root; r.id = 'touch'; r.hidden = true;
    this.base.className = 'stick'; this.knob.className = 'knob'; this.base.append(this.knob); r.append(this.base);
    const b = (id: string, label: string, modes: string, action?: Action, hold = true) => {
      const el = document.createElement('button'); el.className = `tbtn t-${id}`; el.setAttribute('aria-label', label); el.innerHTML = icon(id); el.dataset.id = id; r.append(el);
      this.btns.push({ id, action, el, modes, hold });
    };
    b('interact', 'Interagieren', 'foot drive', 'interact', false);
    b('sprint', 'Rennen', 'foot', 'sprint'); b('jump', 'Springen', 'foot', 'jump', false); b('crouch', 'Ducken', 'foot', 'crouch', false);
    b('gas', 'Gas', 'drive'); b('brake', 'Bremse', 'drive'); b('handbrake', 'Handbremse', 'drive', 'handbrake');
    b('blinkL', 'Blinker links', 'drive', 'blinkL', false); b('blinkR', 'Blinker rechts', 'drive', 'blinkR', false); b('lights', 'Licht', 'drive', 'lights', false); b('horn', 'Hupe', 'drive', 'horn');
    b('steerL', 'Links lenken', 'drive'); b('steerR', 'Rechts lenken', 'drive');
    b('camera', 'Kamera wechseln', 'foot drive', 'camera', false); b('pause', 'Pause', 'foot drive', 'pause', false); b('phone', 'Handy', 'foot drive', 'phone', false);
    this.slider.className = 'slider'; this.sliderKnob.className = 'sknob'; this.sliderKnob.innerHTML = icon('wheel'); this.slider.append(this.sliderKnob); r.append(this.slider);
    for (const x of this.btns) this.bind(x);
    this.bindSlider(); this.bindArea();
    settings.on(() => this.layout()); this.layout();
  }

  private bind(x: Btn) {
    const on = (e: PointerEvent) => {
      e.preventDefault(); e.stopPropagation();
      if (this.editing) return this.dragEdit(x, e);
      x.el.setPointerCapture(e.pointerId); x.el.classList.add('on'); navigator.vibrate?.(8);
      if (x.id === 'gas') this.gasHeld = true; else if (x.id === 'brake') this.brakeHeld = true; else if (x.id === 'steerL') this.steerL = true; else if (x.id === 'steerR') this.steerR = true;
      else if (x.id === 'sprint') { this.sprintLock = !this.sprintLock; x.el.classList.toggle('lock', this.sprintLock); }
      else if (x.action) { if (x.hold) this.held.add(x.action); else this.pressedQ.push(x.action); }
    };
    const off = () => {
      x.el.classList.remove('on');
      if (x.id === 'gas') this.gasHeld = false; else if (x.id === 'brake') this.brakeHeld = false; else if (x.id === 'steerL') this.steerL = false; else if (x.id === 'steerR') this.steerR = false; else if (x.action) this.held.delete(x.action);
    };
    x.el.addEventListener('pointerdown', on); x.el.addEventListener('pointerup', off); x.el.addEventListener('pointercancel', off);
  }
  /** Buttons shown while they are arranged. */ editMode: 'foot' | 'drive' = 'foot';
  private dragEdit(x: { id: string; el: HTMLElement }, e: PointerEvent) {
    const p = settings.value.touchPos[x.id] ?? [0, 0], s = { x: e.clientX, y: e.clientY };
    x.el.setPointerCapture(e.pointerId);
    const mv = (m: PointerEvent) => { settings.value.touchPos[x.id] = [p[0] + m.clientX - s.x, p[1] + m.clientY - s.y]; this.layout(); };
    const up = () => { x.el.removeEventListener('pointermove', mv); x.el.removeEventListener('pointerup', up); settings.set('touchPos', settings.value.touchPos); };
    x.el.addEventListener('pointermove', mv); x.el.addEventListener('pointerup', up);
  }
  private bindSlider() {
    const s = this.slider; let x0 = 0;
    s.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (this.editing) return this.dragEdit({ id: 'slider', el: s }, e); s.setPointerCapture(e.pointerId); this.steerId = e.pointerId; x0 = e.clientX - this.steer * this.range(); });
    s.addEventListener('pointermove', (e) => { if (e.pointerId === this.steerId) this.steer = Math.max(-1, Math.min(1, (e.clientX - x0) / this.range())); });
    const up = (e: PointerEvent) => { if (e.pointerId === this.steerId) this.steerId = -1; };
    s.addEventListener('pointerup', up); s.addEventListener('pointercancel', up);
  }
  private range() { return Math.max(40, this.slider.clientWidth / 2 - 30); }

  private bindArea() {
    const r = this.root;
    r.addEventListener('pointerdown', (e) => {
      if (this.editing) return; e.preventDefault(); r.setPointerCapture(e.pointerId);
      const left = e.clientX < innerWidth * 0.42 && (this.mode !== 'drive' || settings.value.steerMode === 'stick');
      if (left && this.stickId < 0) { this.stickId = e.pointerId; this.stickO = { x: e.clientX, y: e.clientY }; this.base.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; this.base.classList.add('on'); }
      else this.looks.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 });
    });
    r.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.stickId) {
        const R = 52 * settings.value.touchSize; let dx = e.clientX - this.stickO.x, dy = e.clientY - this.stickO.y; const l = Math.hypot(dx, dy);
        // The base follows when the thumb leaves the ring, so the direction never saturates.
        if (l > R * 1.35) { this.stickO.x += dx * (1 - R * 1.35 / l); this.stickO.y += dy * (1 - R * 1.35 / l); dx *= R * 1.35 / l; dy *= R * 1.35 / l; this.base.style.transform = `translate(${this.stickO.x}px,${this.stickO.y}px)`; }
        const m = Math.hypot(dx, dy), k = Math.min(1, m / R), v = k < 0.12 ? 0 : (k - 0.12) / 0.88;
        this.stick.x = m ? dx / m * v : 0; this.stick.y = m ? -dy / m * v : 0;
        this.knob.style.transform = `translate(${m ? dx / m * k * R : 0}px,${m ? dy / m * k * R : 0}px)`;
        return;
      }
      const p = this.looks.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; p.moved += Math.abs(dx) + Math.abs(dy);
      if (this.looks.size === 2) { const [a, b] = [...this.looks.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (this.pinch) this.zoom += (this.pinch - d) / 60; this.pinch = d; return; }
      // Mild acceleration: slow drags aim precisely, fast swipes turn around.
      const g = Math.min(1.8, 0.8 + Math.hypot(dx, dy) * 0.045); this.lx += dx * g; this.ly += dy * g;
    });
    const up = (e: PointerEvent) => { if (e.pointerId === this.stickId) this.dropStick(); this.looks.delete(e.pointerId); this.pinch = 0; };
    r.addEventListener('pointerup', up); r.addEventListener('pointercancel', up);
    r.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  }
  private dropStick() { this.stickId = -1; this.stick.x = this.stick.y = 0; this.knob.style.transform = ''; this.base.classList.remove('on'); this.base.style.transform = ''; }
  release() { this.dropStick(); this.looks.clear(); this.held.clear(); this.gasHeld = this.brakeHeld = this.steerL = this.steerR = false; this.steerId = -1; this.btns.forEach((b) => b.el.classList.remove('on')); }

  /** Shows the verb next to the interaction button; null hides the button. */
  setInteraction(label: string | null) { const l = label ?? ''; if (l === this.label) return; this.label = l; this.layout(); }

  layout() {
    const s = settings.value, r = this.root, mode = this.editing ? this.editMode : this.mode, move = (o?: number[]) => o ? `${o[0]}px ${o[1]}px` : '';
    r.style.setProperty('--ts', String(s.touchSize)); r.style.setProperty('--to', String(s.touchOpacity));
    for (const b of this.btns) {
      let vis = b.modes.includes(mode);
      if (b.id === 'interact' && !this.editing) vis = vis && !!this.label;
      if (b.id === 'steerL' || b.id === 'steerR') vis = vis && s.steerMode === 'buttons';
      b.el.hidden = !vis; b.el.style.translate = move(s.touchPos[b.id]);
    }
    const it = this.btns[0].el; it.dataset.label = this.label; it.toggleAttribute('data-drive', mode === 'drive');
    this.slider.hidden = !(mode === 'drive' && s.steerMode === 'slider'); this.slider.style.translate = move(s.touchPos.slider);
    this.base.hidden = this.mode === 'drive' && s.steerMode !== 'stick';
  }

  sample(dt: number) {
    const m = this.input.mode, show = this.input.isTouch && (m === 'foot' || m === 'drive' || this.input.freeDrag || this.editing); this.root.classList.toggle('edit', this.editing);
    if (this.root.hidden === show) this.root.hidden = !show;
    const mode = this.input.freeDrag ? 'free' : m; if (mode !== this.mode) { this.mode = mode; this.release(); this.sprintLock = false; this.btns.find((b) => b.id === 'sprint')!.el.classList.remove('lock'); this.layout(); }
    const s = settings.value.steerMode;
    if (s === 'slider') { if (this.steerId < 0) this.steer *= Math.exp(-dt * 9); this.sliderKnob.style.transform = `translateX(${this.steer * this.range()}px) rotate(${this.steer * 110}deg)`; this.steerV = Math.sign(this.steer) * Math.abs(this.steer) ** 1.35; }
    else if (s === 'stick') this.steerV = Math.sign(this.stick.x) * Math.abs(this.stick.x) ** 1.5;
    else { const t = +this.steerR - +this.steerL; this.steerV += Math.max(-3 * dt, Math.min(3 * dt, t - this.steerV)); }
    // Digital pedals ramp like a foot.
    this.gas += ((this.gasHeld ? 1 : 0) - this.gas) * (1 - Math.exp(-dt * (this.gasHeld ? 5 : 12))); this.brake += ((this.brakeHeld ? 1 : 0) - this.brake) * (1 - Math.exp(-dt * (this.brakeHeld ? 7 : 14)));
    if (this.stick.y < 0.3 && this.sprintLock && Math.hypot(this.stick.x, this.stick.y) < 0.2) { this.sprintLock = false; this.btns.find((b) => b.id === 'sprint')!.el.classList.remove('lock'); }
    const held = new Set(this.held); if (this.sprintLock) held.add('sprint');
    const o = { mx: this.stick.x, my: this.stick.y, lx: this.lx, ly: this.ly, zoom: this.zoom, gas: this.gas > 0.02 ? this.gas : 0, brake: this.brake > 0.02 ? this.brake : 0, steer: this.steerV, held, pressed: this.pressedQ };
    this.lx = this.ly = this.zoom = 0; this.pressedQ = []; return o;
  }
}
