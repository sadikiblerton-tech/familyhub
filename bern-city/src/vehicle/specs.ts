// Vehicle data: geometry (matches the GLB files), masses, drivetrain, suspension. SI units.
import type { Surface } from '../core/types';

export type CarKind = 'kombi' | 'hatch' | 'sedan' | 'suv' | 'van' | 'bus';
export interface CarSpec {
  kind: CarKind; name: string; file: string;
  length: number; width: number; height: number; mass: number;
  /** Axle positions, half track, tyre radius (model space). */
  zf: number; zr: number; track: number; radius: number;
  /** Centre of gravity (y up, z forward of the model origin). */
  cg: { y: number; z: number };
  inertia: [number, number, number];
  susp: { fFront: number; fRear: number; zeta: number; travel: number; arbF: number; arbR: number };
  drive: 'fwd' | 'rwd' | 'awd';
  /** Combustion torque curve [rpm, Nm], electric machine limits, combined power cap (W). */
  engine: { curve: [number, number][]; idle: number; max: number; emTorque: number; emPower: number; cap: number };
  gears: number[]; final: number; reverse: number; shiftUp: number;
  steerMax: number; brakeMax: number; brakeFront: number; mu: number; cda: number; roll: number;
  /** Chassis collision hull half width, and [y, z] outline points. */
  hull: [number, number, number][];
}
const box = (w: number, L0: number, L1: number, h: number, belt: number, r0: number, r1: number): [number, number, number][] => {
  const o: [number, number, number][] = [];
  for (const s of [1, -1]) o.push([s * (w - .06), .24, L1 - .12], [s * (w - .22), .30, L1], [s * (w - .22), .62, L1 - .04], [s * (w - .04), .30, .9], [s * (w - .04), .30, L0 + .5], [s * (w - .08), .30, L0 + .06],
    [s * (w - .04), belt - .1, L1 - 1.0], [s * (w - .04), belt - .08, L0 + .15], [s * .56, h - .03, r1], [s * .56, h - .05, r0]);
  return o;
};
const petrolHybrid = { curve: [[800, 95], [1500, 122], [2500, 136], [3600, 142], [4400, 140], [5200, 130], [6000, 112], [6400, 90]] as [number, number][], idle: 900, max: 6200, emTorque: 163, emPower: 53000, cap: 88000 };
export const SPECS: Record<CarKind, CarSpec> = {
  kombi: { kind: 'kombi', name: 'Alvera Kombi Hybrid', file: 'kombi', length: 4.65, width: 1.79, height: 1.46, mass: 1455, zf: 1.32, zr: -1.32, track: .772, radius: .318, cg: { y: .54, z: .16 }, inertia: [2350, 2550, 560],
    susp: { fFront: 1.28, fRear: 1.42, zeta: .36, travel: .085, arbF: 15000, arbR: 9000 }, drive: 'fwd', engine: petrolHybrid, gears: [3.55, 2.12, 1.45, 1.08, .86, .70], final: 3.9, reverse: 3.4, shiftUp: 5900, steerMax: .62, brakeMax: 15500, brakeFront: .68, mu: 1.06, cda: .66, roll: .011, hull: box(.895, -2.40, 2.25, 1.46, 1.0, -2.0, .15) },
  hatch: { kind: 'hatch', name: 'Alvera Mica', file: 'hatch', length: 4.06, width: 1.75, height: 1.47, mass: 1180, zf: 1.27, zr: -1.27, track: .755, radius: .308, cg: { y: .53, z: .18 }, inertia: [1600, 1750, 460],
    susp: { fFront: 1.35, fRear: 1.5, zeta: .36, travel: .08, arbF: 17000, arbR: 12000 }, drive: 'fwd', engine: { curve: [[800, 90], [1500, 160], [3500, 172], [5000, 150], [6200, 115]], idle: 850, max: 6200, emTorque: 0, emPower: 0, cap: 74000 }, gears: [3.77, 2.05, 1.32, 1.0, .82, .68], final: 3.9, reverse: 3.5, shiftUp: 5600, steerMax: .64, brakeMax: 12500, brakeFront: .68, mu: 1.03, cda: .63, roll: .011, hull: box(.875, -2.0, 2.03, 1.47, 1.0, -1.6, .15) },
  sedan: { kind: 'sedan', name: 'Norvia Linea', file: 'sedan', length: 4.78, width: 1.84, height: 1.44, mass: 1620, zf: 1.42, zr: -1.42, track: .795, radius: .330, cg: { y: .53, z: .05 }, inertia: [2700, 2900, 600],
    susp: { fFront: 1.25, fRear: 1.35, zeta: .38, travel: .085, arbF: 24000, arbR: 17000 }, drive: 'rwd', engine: { curve: [[800, 180], [1500, 300], [4200, 310], [5500, 260], [6500, 200]], idle: 750, max: 6400, emTorque: 0, emPower: 0, cap: 140000 }, gears: [4.7, 3.1, 2.1, 1.67, 1.28, 1.0, .84, .67], final: 2.9, reverse: 3.4, shiftUp: 5700, steerMax: .64, brakeMax: 17500, brakeFront: .62, mu: 1.07, cda: .60, roll: .010, hull: box(.92, -2.38, 2.40, 1.44, 1.0, -1.2, .1) },
  suv: { kind: 'suv', name: 'Norvia Terra', file: 'suv', length: 4.70, width: 1.89, height: 1.67, mass: 1840, zf: 1.37, zr: -1.37, track: .810, radius: .362, cg: { y: .66, z: .08 }, inertia: [3100, 3200, 780],
    susp: { fFront: 1.3, fRear: 1.4, zeta: .40, travel: .10, arbF: 33000, arbR: 24000 }, drive: 'awd', engine: { curve: [[800, 190], [1600, 330], [3800, 340], [5000, 270], [6000, 190]], idle: 750, max: 6000, emTorque: 0, emPower: 0, cap: 145000 }, gears: [4.7, 3.1, 2.1, 1.67, 1.28, 1.0, .84, .67], final: 3.4, reverse: 3.4, shiftUp: 5300, steerMax: .62, brakeMax: 20000, brakeFront: .64, mu: 1.02, cda: .82, roll: .012, hull: box(.945, -2.33, 2.37, 1.67, 1.14, -1.95, .1) },
  van: { kind: 'van', name: 'Alvera Cargo', file: 'van', length: 5.30, width: 2.02, height: 2.20, mass: 2250, zf: 1.72, zr: -1.72, track: .87, radius: .345, cg: { y: .78, z: .10 }, inertia: [5200, 5400, 1500],
    susp: { fFront: 1.4, fRear: 1.6, zeta: .42, travel: .10, arbF: 48000, arbR: 30000 }, drive: 'fwd', engine: { curve: [[800, 200], [1500, 340], [2800, 340], [3800, 260], [4400, 160]], idle: 800, max: 4300, emTorque: 0, emPower: 0, cap: 103000 }, gears: [4.0, 2.2, 1.4, 1.0, .78, .64], final: 4.1, reverse: 3.8, shiftUp: 3700, steerMax: .66, brakeMax: 23000, brakeFront: .64, mu: .95, cda: 1.35, roll: .013, hull: box(1.0, -2.68, 2.62, 2.20, 1.25, -2.5, .9) },
  bus: { kind: 'bus', name: 'Stadtbus 12 m', file: 'bus', length: 12.0, width: 2.55, height: 3.05, mass: 13500, zf: 2.95, zr: -2.95, track: 1.08, radius: .478, cg: { y: 1.05, z: -.5 }, inertia: [165000, 168000, 16000],
    susp: { fFront: 1.15, fRear: 1.2, zeta: .45, travel: .11, arbF: 260000, arbR: 260000 }, drive: 'rwd', engine: { curve: [[600, 900], [1100, 1300], [1700, 1250], [2200, 950], [2500, 500]], idle: 600, max: 2400, emTorque: 0, emPower: 0, cap: 220000 }, gears: [3.43, 2.01, 1.42, 1.0, .83, .59], final: 5.7, reverse: 4.8, shiftUp: 2000, steerMax: .80, brakeMax: 105000, brakeFront: .45, mu: .85, cda: 4.9, roll: .008, hull: [[1.25, .35, 5.6], [-1.25, .35, 5.6], [1.25, .35, -5.9], [-1.25, .35, -5.9], [1.1, .5, 5.95], [-1.1, .5, 5.95], [1.2, 3.0, 5.7], [-1.2, 3.0, 5.7], [1.2, 3.0, -5.9], [-1.2, 3.0, -5.9]] },
};
/** Peak friction multiplier dry / soaked / snow covered, rolling resistance multiplier, roughness amplitude (m). */
export const GRIP: Record<Surface, { dry: number; wet: number; snow: number; roll: number; rough: number }> = {
  asphalt: { dry: 1, wet: .74, snow: .30, roll: 1, rough: .0006 }, concrete: { dry: .97, wet: .72, snow: .30, roll: 1, rough: .0008 }, sidewalk: { dry: .94, wet: .70, snow: .28, roll: 1.1, rough: .0015 },
  cobble: { dry: .84, wet: .56, snow: .25, roll: 1.5, rough: .0055 }, gravel: { dry: .62, wet: .56, snow: .28, roll: 2.6, rough: .006 }, grass: { dry: .55, wet: .36, snow: .24, roll: 5, rough: .009 },
  wood: { dry: .8, wet: .45, snow: .25, roll: 1, rough: .003 }, tile: { dry: .8, wet: .45, snow: .25, roll: 1, rough: .001 }, carpet: { dry: .8, wet: .6, snow: .3, roll: 2, rough: .001 }, metal: { dry: .7, wet: .38, snow: .2, roll: 1, rough: .001 },
  water: { dry: .25, wet: .25, snow: .2, roll: 14, rough: .004 }, snow: { dry: .32, wet: .26, snow: .28, roll: 3, rough: .004 },
};
