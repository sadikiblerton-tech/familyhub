// Touch controls for phones and tablets: movement stick, look drag, steering slider and action buttons.
// They feed the same key set / one-shot presses as the keyboard, plus analog axes for stick and steering.

export interface TouchHost {
  keys: Set<string>;
  press(code: string): void;             // one-shot key press (also triggers hotkeys)
  look(dx: number, dy: number): void;    // camera look delta in "mouse pixels"
  inVehicle(): boolean;
  hidden(): boolean;                     // true while a menu, the map or the title screen is open
  mapOpen(): boolean;
}
export interface TouchPrefs { sens: number; size: number; swap: boolean }

const KEY = 'bern-ow-touch';
export function loadTouchPrefs(): TouchPrefs {
  const d: TouchPrefs = { sens: 1, size: 1, swap: false };
  try { return { ...d, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return d; }
}
export function saveTouchPrefs(p: TouchPrefs) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage unavailable */ } }
export function isTouchDevice(): boolean {
  if (/[?&]touch=1/.test(location.search)) return true;
  if (/[?&]touch=0/.test(location.search)) return false;
  return (navigator.maxTouchPoints || 0) > 0 && matchMedia('(pointer: coarse)').matches;
}

const ICONS: Record<string, string> = {
  use: '<svg viewBox="0 0 24 24"><path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11m0-1.5a1.5 1.5 0 0 1 3 0V12m0-1a1.5 1.5 0 0 1 3 0v4.5A5.5 5.5 0 0 1 12.5 21h-1a5.5 5.5 0 0 1-4.6-2.5L4.5 14.8a1.5 1.5 0 0 1 2.4-1.8L9 15"/></svg>',
  jump: '<svg viewBox="0 0 24 24"><path d="M12 20V5M6 11l6-6 6 6"/></svg>',
  sprint: '<svg viewBox="0 0 24 24"><path d="M5 6l6 6-6 6M12 6l6 6-6 6"/></svg>',
  crouch: '<svg viewBox="0 0 24 24"><path d="M12 4v15M6 13l6 6 6-6"/></svg>',
  cam: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-2.5h6L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.4"/></svg>',
  map: '<svg viewBox="0 0 24 24"><path d="M9 4L3 6.5v13.5L9 17.5l6 2.5 6-2.5V4l-6 2.5zM9 4v13.5M15 6.5V20"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>',
  light: '<svg viewBox="0 0 24 24"><path d="M9 6a6 6 0 0 0 0 12h1V6zM14 7h6M14 12h7M14 17h6"/></svg>',
  horn: '<svg viewBox="0 0 24 24"><path d="M4 10v4h3l6 4V6l-6 4zM17 9a4 4 0 0 1 0 6"/></svg>',
  hand: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7.5"/><path d="M12 8v5M12 16v.5"/></svg>',
  reset: '<svg viewBox="0 0 24 24"><path d="M5 12a7 7 0 1 0 2.2-5.1M5 5v4h4"/></svg>',
};

export class TouchControls {
  root: HTMLElement; prefs: TouchPrefs;
  ax = 0; ay = 0; steer = 0;             // analog move right / forward, steering (-1 … 1, right positive)
  private foot: HTMLElement; private drive: HTMLElement; private sys: HTMLElement;
  private base!: HTMLElement; private knob!: HTMLElement; private wheel!: HTMLElement; private wheelKnob!: HTMLElement;
  private mode = '';

  constructor(private host: TouchHost) {
    this.prefs = loadTouchPrefs();
    const root = this.root = document.createElement('div'); root.id = 'touch';
    document.body.insertBefore(root, document.getElementById('ui'));
    document.body.classList.add('touch');
    // full-screen look surface (lowest layer)
    const look = this.div('tlook', root);
    this.bindLook(look);
    this.foot = this.div('tset', root); this.drive = this.div('tset', root); this.sys = this.div('tsys', root);
    // ---- on foot
    const stick = this.div('tstick', this.foot);
    this.base = this.div('tbase', stick); this.knob = this.div('tknob', this.base);
    this.bindStick(stick);
    const fr = this.div('tpad', this.foot);
    this.btn(fr, 'use', 'KeyE', 'b-use big', false);
    this.btn(fr, 'jump', 'Space', 'b-jump', true);
    this.btn(fr, 'sprint', 'ShiftLeft', 'b-sprint', true);
    this.btn(fr, 'crouch', 'KeyC', 'b-crouch small', false);
    // ---- driving
    const wz = this.div('twheel', this.drive);
    this.wheel = this.div('tbar', wz); this.wheelKnob = this.div('tbarknob', this.wheel);
    this.bindWheel(wz);
    const dr = this.div('tpad', this.drive);
    this.btn(dr, '', 'KeyW', 'b-gas big', true, 'GAS');
    this.btn(dr, '', 'KeyS', 'b-brake', true, 'BREMSE');
    this.btn(dr, 'hand', 'Space', 'b-hand', true);
    this.btn(dr, 'use', 'KeyE', 'b-exit small', false);
    this.btn(dr, 'light', 'KeyL', 'b-light small', false);
    this.btn(dr, 'horn', 'KeyH', 'b-horn small', false);
    this.btn(dr, 'reset', 'KeyR', 'b-reset small', false);
    // ---- always visible
    this.btn(this.sys, 'pause', 'Escape', 'small', false);
    this.btn(this.sys, 'map', 'KeyM', 'small', false);
    this.btn(this.sys, 'cam', 'KeyV', 'small', false);
    this.apply();
    addEventListener('contextmenu', e => e.preventDefault());
  }

  apply() {
    this.root.style.setProperty('--ts', String(this.prefs.size));
    this.root.classList.toggle('swap', this.prefs.swap);
  }
  setPrefs(p: Partial<TouchPrefs>) { Object.assign(this.prefs, p); saveTouchPrefs(this.prefs); this.apply(); }

  /** Called every frame: shows the right control set and clears input while menus are open. */
  update() {
    const hidden = this.host.hidden(), mode = hidden ? (this.host.mapOpen() ? 'map' : 'off') : this.host.inVehicle() ? 'drive' : 'foot';
    if (mode === this.mode) return;
    this.mode = mode;
    this.foot.style.display = mode === 'foot' ? '' : 'none';
    this.drive.style.display = mode === 'drive' ? '' : 'none';
    this.sys.style.display = mode === 'off' ? 'none' : '';
    this.root.classList.toggle('maponly', mode === 'map');
    this.root.style.pointerEvents = mode === 'off' || mode === 'map' ? 'none' : '';
    this.release();
  }
  private release() {
    this.ax = this.ay = this.steer = 0;
    for (const k of ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space', 'ShiftLeft']) this.host.keys.delete(k);
    this.base.style.opacity = '0'; this.wheelKnob.style.transform = '';
    this.root.querySelectorAll('.tb.down').forEach(b => b.classList.remove('down'));
  }

  private div(cls: string, parent: HTMLElement) { const d = document.createElement('div'); d.className = cls; parent.appendChild(d); return d; }

  private btn(parent: HTMLElement, icon: string, code: string, cls: string, hold: boolean, label = '') {
    const b = this.div('tb ' + cls, parent); b.innerHTML = icon ? ICONS[icon] : `<span>${label}</span>`; b.dataset.code = code;
    const down = (e: PointerEvent) => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch { /* ignore */ } b.classList.add('down'); this.host.press(code); if (hold) this.host.keys.add(code); };
    const up = (e: PointerEvent) => { e.preventDefault(); b.classList.remove('down'); if (hold) this.host.keys.delete(code); };
    b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
    return b;
  }

  private bindLook(el: HTMLElement) {
    let id = -1, lx = 0, ly = 0;
    el.addEventListener('pointerdown', e => { if (id !== -1) return; id = e.pointerId; lx = e.clientX; ly = e.clientY; try { el.setPointerCapture(id); } catch { /* ignore */ } });
    el.addEventListener('pointermove', e => { if (e.pointerId !== id) return; const k = 2.4 * this.prefs.sens; this.host.look((e.clientX - lx) * k, (e.clientY - ly) * k); lx = e.clientX; ly = e.clientY; });
    const end = (e: PointerEvent) => { if (e.pointerId === id) id = -1; };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }

  private bindStick(zone: HTMLElement) {
    let id = -1, ox = 0, oy = 0;
    const R = () => 54 * this.prefs.size;
    zone.addEventListener('pointerdown', e => {
      if (id !== -1) return; e.preventDefault(); id = e.pointerId; try { zone.setPointerCapture(id); } catch { /* ignore */ }
      const r = zone.getBoundingClientRect(); ox = e.clientX; oy = e.clientY;
      this.base.style.left = (ox - r.left) + 'px'; this.base.style.top = (oy - r.top) + 'px'; this.base.style.opacity = '1'; this.knob.style.transform = '';
    });
    zone.addEventListener('pointermove', e => {
      if (e.pointerId !== id) return;
      let dx = (e.clientX - ox) / R(), dy = (e.clientY - oy) / R(); const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
      this.knob.style.transform = `translate(${dx * R()}px,${dy * R()}px)`;
      const dead = 0.14, m = Math.hypot(dx, dy), s = m < dead ? 0 : (m - dead) / (1 - dead) / (m || 1);
      this.ax = dx * s; this.ay = -dy * s;
    });
    const end = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; this.ax = this.ay = 0; this.base.style.opacity = '0'; };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
  }

  private bindWheel(zone: HTMLElement) {
    let id = -1;
    const set = (e: PointerEvent) => {
      const r = this.wheel.getBoundingClientRect(), half = r.width / 2 - 26;
      let v = (e.clientX - (r.left + r.width / 2)) / half; v = Math.max(-1, Math.min(1, v));
      this.wheelKnob.style.transform = `translateX(${v * half}px)`;
      this.steer = Math.sign(v) * Math.pow(Math.abs(v), 1.35);
    };
    zone.addEventListener('pointerdown', e => { if (id !== -1) return; e.preventDefault(); id = e.pointerId; try { zone.setPointerCapture(id); } catch { /* ignore */ } set(e); });
    zone.addEventListener('pointermove', e => { if (e.pointerId === id) set(e); });
    const end = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; this.steer = 0; this.wheelKnob.style.transform = ''; };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
  }
}
