// Persistent user settings (localStorage), observable by any engine part.
import type { Quality } from './types';

export type SteerMode = 'slider' | 'stick' | 'buttons';
export interface Settings {
  quality: Quality['key'] | 'auto';
  /** Quality ladder: automatic or one fixed level. */
  perfMode: 'auto' | 'smooth' | 'balanced' | 'beautiful'; showPerf: boolean;
  fov: number;
  cameraDistance: number;
  lookSens: number; touchLookSens: number; padLookSens: number; invertY: boolean;
  touchSize: number; touchOpacity: number; steerMode: SteerMode;
  /** Touch button offsets in CSS px, edited in the layout editor. */
  touchPos: Record<string, [number, number]>;
  keys: Record<string, string>;
  volMaster: number; volFx: number; volAmb: number; volBirds: number;
  minimap: boolean; subtitles: boolean; headBob: number;
}
export const DEFAULTS: Settings = {
  quality: 'auto', perfMode: 'auto', showPerf: false, fov: 55, cameraDistance: 1,
  lookSens: 1, touchLookSens: 1, padLookSens: 1, invertY: false,
  touchSize: 1, touchOpacity: 0.75, steerMode: 'slider', touchPos: {}, keys: {},
  volMaster: 0.8, volFx: 1, volAmb: 0.8, volBirds: 0.7, minimap: true, subtitles: true, headBob: 0.6,
};
const KEY = 'bern-city.settings';
type L = (s: Settings, key: keyof Settings) => void;

class SettingsStore {
  value: Settings = { ...DEFAULTS };
  private ls = new Set<L>();
  constructor() {
    try { Object.assign(this.value, JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { /* private mode */ }
  }
  set<K extends keyof Settings>(k: K, v: Settings[K]) {
    this.value[k] = v;
    try { localStorage.setItem(KEY, JSON.stringify(this.value)); } catch { /* storage unavailable */ }
    this.ls.forEach((l) => l(this.value, k));
  }
  on(l: L) { this.ls.add(l); return () => this.ls.delete(l); }
}
export const settings = new SettingsStore();
