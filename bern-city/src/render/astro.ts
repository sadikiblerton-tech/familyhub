// Sun and moon positions for Bern (low precision ephemeris, error < 0.5 degrees).
import * as THREE from 'three';

export const LAT = 46.95, LON = 7.38;
const R = Math.PI / 180;

/** Last Sunday of a month, 01:00 UTC (EU daylight saving rule). */
function lastSunday(y: number, m: number) { const d = new Date(Date.UTC(y, m + 1, 0)); return Date.UTC(y, m, d.getUTCDate() - d.getUTCDay(), 1); }

/** Converts a local calendar day plus fractional Bern hour into UTC milliseconds. */
export function bernUtc(date: Date, hour: number): number {
  const y = date.getFullYear();
  const t = Date.UTC(y, date.getMonth(), date.getDate()) + hour * 3.6e6 - 3.6e6;
  return t >= lastSunday(y, 2) && t < lastSunday(y, 9) ? t - 3.6e6 : t;
}
/** Current wall clock in Bern, independent of the device time zone. */
export function bernNow(): { date: Date; hour: number } {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Zurich', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(new Date()).map((x) => [x.type, +x.value]));
  return { date: new Date(p.year, p.month - 1, p.day), hour: p.hour + p.minute / 60 + p.second / 3600 };
}

/** Ecliptic longitude/latitude (degrees) to a world direction (x east, y up, z south). */
function toWorld(lon: number, lat: number, d: number, out: THREE.Vector3) {
  const e = (23.439 - 4e-7 * d) * R, l = lon * R, b = lat * R;
  const ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
  const dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
  const lst = (280.46061837 + 360.98564736629 * d + LON) * R, h = lst - ra, p = LAT * R;
  const up = Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(h);
  const east = -Math.cos(dec) * Math.sin(h);
  const north = Math.cos(p) * Math.sin(dec) - Math.sin(p) * Math.cos(dec) * Math.cos(h);
  return out.set(east, up, -north).normalize();
}

export function ephemeris(date: Date, hour: number, sun: THREE.Vector3, moon: THREE.Vector3): { phase: number; lst: number } {
  const d = bernUtc(date, hour) / 86400000 - 10957.5; // days since J2000
  const g = (357.529 + 0.98560028 * d) * R;
  const ls = 280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g);
  toWorld(ls, 0, d, sun);
  const m = (134.963 + 13.064993 * d) * R, f = (93.272 + 13.22935 * d) * R;
  const lm = 218.316 + 13.176396 * d + 6.289 * Math.sin(m);
  toWorld(lm, 5.128 * Math.sin(f), d, moon);
  // Illuminated fraction 0 new … 1 full.
  const phase = (1 - Math.cos((lm - ls) * R)) / 2;
  return { phase, lst: ((280.46061837 + 360.98564736629 * d + LON) % 360) * R };
}
