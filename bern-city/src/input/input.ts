// Keyboard, mouse, gamepad and touch merged into one set of actions and axes.
import type { Action, IInput } from '../core/types';
import { settings } from '../core/settings';
import { TouchControls } from './touch';

export const ACTIONS: { id: Action; label: string; keys: string; pad?: number }[] = [
  { id: 'interact', label: 'Interagieren', keys: 'KeyE', pad: 2 }, { id: 'jump', label: 'Springen', keys: 'Space', pad: 0 },
  { id: 'sprint', label: 'Rennen', keys: 'ShiftLeft', pad: 10 }, { id: 'crouch', label: 'Ducken', keys: 'KeyC', pad: 1 },
  { id: 'camera', label: 'Kamera wechseln', keys: 'KeyV', pad: 8 }, { id: 'map', label: 'Karte', keys: 'KeyM' },
  { id: 'pause', label: 'Pause', keys: 'Escape', pad: 9 }, { id: 'phone', label: 'Telefon', keys: 'KeyT', pad: 12 },
  { id: 'lights', label: 'Licht', keys: 'KeyL', pad: 13 }, { id: 'horn', label: 'Hupe', keys: 'KeyH', pad: 11 },
  { id: 'handbrake', label: 'Handbremse', keys: 'Space', pad: 0 }, { id: 'blinkL', label: 'Blinker links', keys: 'KeyQ', pad: 14 },
  { id: 'blinkR', label: 'Blinker rechts', keys: 'KeyR', pad: 15 }, { id: 'photo', label: 'Fotomodus', keys: 'KeyP' }, { id: 'lookBack', label: 'Zurückschauen', keys: 'KeyB', pad: 3 },
];
const dead = (v: number, d = 0.14) => (Math.abs(v) < d ? 0 : Math.sign(v) * (Math.abs(v) - d) / (1 - d));

export class Input implements IInput {
  move = { x: 0, y: 0 }; look = { dx: 0, dy: 0 }; drive = { throttle: 0, brake: 0, steer: 0 };
  mode: IInput['mode'] = 'foot'; isTouch = false; lastDevice: 'key' | 'pad' | 'touch' = 'key';
  /** Mouse wheel/pinch since the last frame, used for zoom. */
  zoom = 0;
  touch: TouchControls;
  private keys = new Set<string>(); private down = new Set<Action>(); private prev = new Set<Action>();
  private latchFrame = new Set<Action>(); private latchFixed = new Set<Action>(); private inFixed = false;
  private mouse = { dx: 0, dy: 0 }; private steerKey = 0; private padPrev: boolean[] = [];
  private inj: { move?: { x: number; y: number }; drive?: { throttle: number; brake: number; steer: number }; hold: Set<Action>; press: Set<Action>; look: { dx: number; dy: number } } = { hold: new Set(), press: new Set(), look: { dx: 0, dy: 0 } };
  /** When set, the next key press is delivered here (key binding menu). */
  capture: ((code: string) => void) | null = null;
  locked = false;

  constructor(private canvas: HTMLCanvasElement) {
    this.isTouch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches;
    this.touch = new TouchControls(this);
    addEventListener('keydown', (e) => {
      if (this.capture) { e.preventDefault(); const c = this.capture; this.capture = null; c(e.code); return; }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) e.preventDefault();
      this.lastDevice = 'key'; this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.touch.release(); });
    canvas.addEventListener('mousedown', () => { if (!this.isTouch && (this.mode === 'foot' || this.mode === 'drive') && !this.locked) this.lock(); });
    document.addEventListener('pointerlockchange', () => { const was = this.locked, own = this.letGo; this.letGo = false; this.locked = document.pointerLockElement === canvas; if (was && !this.locked && !own && (this.mode === 'foot' || this.mode === 'drive')) this.latch('pause'); });
    addEventListener('mousemove', (e) => { if (this.locked || (e.buttons & 1 && !this.isTouch && this.freeDrag && e.target === canvas)) { if (Math.abs(e.movementX) < 300) { this.mouse.dx += e.movementX; this.mouse.dy += e.movementY; } } });
    canvas.addEventListener('wheel', (e) => { this.zoom += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('touchstart', () => { if (!this.isTouch) { this.isTouch = true; } this.lastDevice = 'touch'; }, { passive: true });
  }
  /** Allows looking with a pressed mouse button while the pointer stays free (photo mode). */
  freeDrag = false;
  lock() { try { void (this.canvas.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => undefined); } catch { /* not allowed */ } }
  unlock() { if (document.pointerLockElement) { this.letGo = true; document.exitPointerLock(); } }
  /** The game released the pointer itself (phone, menu): the event that follows is not the Escape key of the player. */
  private letGo = false;
  keyOf(a: Action): string { return settings.value.keys[a] ?? ACTIONS.find((x) => x.id === a)!.keys; }
  latch(a: Action) { this.latchFrame.add(a); this.latchFixed.add(a); }

  /** Once per rendered frame, before the fixed steps. */
  sample(dt: number) {
    const s = settings.value, K = (c: string) => +this.keys.has(c), now = new Set<Action>();
    const foot = this.mode === 'foot', drive = this.mode === 'drive';
    for (const a of ACTIONS) if (this.keys.has(this.keyOf(a.id)) || (a.id === 'sprint' && K('ShiftRight'))) now.add(a.id);
    let mx = K('KeyD') + K('ArrowRight') - K('KeyA') - K('ArrowLeft'), my = K('KeyW') + K('ArrowUp') - K('KeyS') - K('ArrowDown');
    mx = Math.sign(mx); my = Math.sign(my); const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
    let thr = Math.max(0, my > 0 ? 1 : 0), brk = my < 0 ? 1 : 0;
    // Keyboard steering ramps like a hand on the wheel.
    const st = K('KeyD') + K('ArrowRight') - K('KeyA') - K('ArrowLeft'), rate = st === 0 ? 4.5 : Math.sign(st) !== Math.sign(this.steerKey) ? 5 : 2.4;
    this.steerKey += Math.max(-rate * dt, Math.min(rate * dt, Math.sign(st) - this.steerKey));
    let steer = this.steerKey, lx = this.mouse.dx * 0.0021 * s.lookSens, ly = this.mouse.dy * 0.0021 * s.lookSens;
    this.mouse.dx = this.mouse.dy = 0;

    const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard');
    if (pad) {
      const ax = dead(pad.axes[0]), ay = dead(pad.axes[1]), rx = dead(pad.axes[2]), ry = dead(pad.axes[3]);
      if (ax || ay || rx || ry || pad.buttons.some((b) => b.pressed)) this.lastDevice = 'pad';
      if (ax || ay) { mx = ax; my = -ay; steer = Math.sign(ax) * Math.abs(ax) ** 1.6; }
      const curve = (v: number) => Math.sign(v) * Math.abs(v) ** 1.7;
      lx += curve(rx) * 2.9 * dt * s.padLookSens; ly += curve(ry) * 2.0 * dt * s.padLookSens;
      if (drive) { thr = Math.max(thr, pad.buttons[7]?.value ?? 0); brk = Math.max(brk, pad.buttons[6]?.value ?? 0); }
      for (const a of ACTIONS) if (a.pad !== undefined && pad.buttons[a.pad]?.pressed) now.add(a.id);
      if (foot && (pad.buttons[7]?.value ?? 0) > 0.5) now.add('sprint');
    }
    const t = this.touch.sample(dt);
    if (this.isTouch) {
      if (t.mx || t.my) { mx = t.mx; my = t.my; }
      if (drive) { thr = Math.max(thr, t.gas); brk = Math.max(brk, t.brake); if (Math.abs(t.steer) > 0.001) steer = t.steer; }
      lx += t.lx * 0.0042 * s.touchLookSens; ly += t.ly * 0.0042 * s.touchLookSens; this.zoom += t.zoom;
      t.held.forEach((a) => now.add(a)); t.pressed.forEach((a) => this.latch(a));
    }
    if (this.inj.move) { mx = this.inj.move.x; my = this.inj.move.y; }
    if (this.inj.drive) { thr = this.inj.drive.throttle; brk = this.inj.drive.brake; steer = this.inj.drive.steer; }
    this.inj.hold.forEach((a) => now.add(a)); this.inj.press.forEach((a) => this.latch(a)); this.inj.press.clear();
    lx += this.inj.look.dx; ly += this.inj.look.dy; this.inj.look.dx = this.inj.look.dy = 0;

    for (const a of now) if (!this.prev.has(a)) this.latch(a);
    this.prev = new Set(now); this.down = now;
    const active = foot || drive;
    // Shared keys: the space bar jumps on foot and pulls the handbrake in the car.
    if (foot) this.down.delete('handbrake'); if (drive) { this.down.delete('jump'); }
    this.move.x = active ? mx : 0; this.move.y = active ? my : 0;
    this.look.dx = this.mode === 'menu' ? 0 : lx; this.look.dy = this.mode === 'menu' ? 0 : ly * (s.invertY ? -1 : 1);
    this.drive.throttle = drive ? thr : 0; this.drive.brake = drive ? brk : 0; this.drive.steer = drive ? steer : 0;
  }
  held(a: Action) { return (this.mode === 'foot' || this.mode === 'drive' || this.freeDrag) && this.down.has(a); }
  /** True for exactly one update and one fixed step after the press. Pause, map and photo also work in menus. */
  pressed(a: Action) { if ((this.mode === 'menu' || this.mode === 'cutscene') && !['pause', 'map', 'photo', 'interact', 'camera', 'phone'].includes(a)) return false; return (this.inFixed ? this.latchFixed : this.latchFrame).has(a); }
  /** Raw keys for photo mode flight. */
  raw(code: string) { return this.keys.has(code); }
  /** Movement axis that ignores the mode (photo mode). */
  rawMove() { const K = (c: string) => +this.keys.has(c), t = this.touch.stick; return { x: this.inj.move?.x ?? (K('KeyD') - K('KeyA') || t.x), y: this.inj.move?.y ?? (K('KeyW') - K('KeyS') || t.y), up: K('KeyE') + K('Space') - K('KeyQ') }; }
  beginFixed() { this.inFixed = true; }
  endFixed() { this.inFixed = false; this.latchFixed.clear(); }
  endFrame() { this.latchFrame.clear(); this.zoom = 0; }
  /** Swallows an action that has been handled. */
  consume(a: Action) { this.latchFrame.delete(a); this.latchFixed.delete(a); }

  inject(p: Parameters<IInput['inject']>[0]) {
    if ('move' in p) this.inj.move = p.move; if ('drive' in p) this.inj.drive = p.drive;
    p.press?.forEach((a) => this.inj.press.add(a)); p.hold?.forEach((a) => this.inj.hold.add(a)); p.release?.forEach((a) => this.inj.hold.delete(a));
    if (p.look) { this.inj.look.dx += p.look.dx; this.inj.look.dy += p.look.dy; }
  }
}
