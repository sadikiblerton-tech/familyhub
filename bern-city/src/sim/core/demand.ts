// How busy the quarter is: hourly curves for Bern, shaped after typical Swiss counting stations (two weekday peaks, flat weekends).
import { clamp, lerp } from './util';
const CAR_WD = [.05, .03, .02, .02, .05, .18, .52, .95, .92, .62, .58, .64, .74, .72, .66, .70, .86, 1.0, .92, .62, .42, .32, .24, .13], CAR_WE = [.11, .08, .05, .03, .03, .05, .10, .18, .32, .50, .62, .68, .66, .62, .64, .66, .68, .66, .58, .46, .36, .28, .22, .16];
const FOOT_WD = [.03, .02, .01, .01, .03, .15, .50, .95, .78, .48, .52, .66, .90, .74, .62, .80, .96, 1.0, .84, .55, .36, .24, .16, .08], FOOT_WE = [.07, .05, .03, .02, .02, .03, .08, .18, .36, .55, .70, .76, .74, .80, .86, .88, .82, .68, .54, .40, .30, .22, .18, .12];
const at = (c: number[], h: number) => { const a = ((Math.floor(h) % 24) + 24) % 24; return lerp(c[a], c[(a + 1) % 24], h - Math.floor(h)); };
export interface Clock { hour: number; /** 0 Sunday … 6 Saturday. */ day: number; rain: number; snow: number }
const weekend = (c: Clock) => c.day === 0 || c.day === 6;
/** Share of the daily peak on the roads, 0..1. */
export const carDensity = (c: Clock): number => clamp(at(weekend(c) ? CAR_WE : CAR_WD, c.hour) * (c.day === 0 ? .8 : c.day === 5 && c.hour > 15 ? 1.05 : 1) * (1 + .06 * c.rain - .25 * c.snow), 0, 1.1);
export const footDensity = (c: Clock): number => clamp(at(weekend(c) ? FOOT_WE : FOOT_WD, c.hour) * (c.day === 0 ? .85 : 1) * (1 - .45 * c.rain - .2 * c.snow), 0, 1.1);
/** Share of occupied residential bays. */
export const bayFill = (c: Clock): number => weekend(c) ? .78 : lerp(.52, .86, clamp(Math.abs(((c.hour + 24 - 13) % 24) - 12) < 6 ? 1 : Math.abs(c.hour - 13) / 6 - .4, 0, 1));
/** Tram line 8: minutes between departures (6–7.5 by day, longer early, late and on Sundays), 0 = no service. */
export const tramHeadway = (c: Clock): number => { const h = c.hour; if (h >= .6 && h < 5) return 0; if (h < 6 || h >= 20 || h < .6) return 10; return c.day === 0 ? 10 : h < 9 || (h >= 15 && h < 19) ? 6 : 7.5; };
export const busHeadway = (line: string, c: Clock): number => { const h = c.hour; if (h >= .4 && h < 5.5) return 0; return h < 6.5 || h >= 20 || c.day === 0 ? 30 : line === '27' ? 15 : 20; };
