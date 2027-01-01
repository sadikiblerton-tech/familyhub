// Allocation-free quaternion and vector helpers on flat arrays (x,y,z,w order).
export type Arr = Float32Array | Float64Array | number[];
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const sstep = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const damp = (a: number, b: number, tau: number, dt: number) => b + (a - b) * Math.exp(-dt / Math.max(1e-4, tau));
export const fract = (x: number) => x - Math.floor(x);

/** out = a * b */
export function qmul(o: Arr, oi: number, a: Arr, ai: number, b: Arr, bi: number) {
  const ax = a[ai], ay = a[ai + 1], az = a[ai + 2], aw = a[ai + 3], bx = b[bi], by = b[bi + 1], bz = b[bi + 2], bw = b[bi + 3];
  o[oi] = aw * bx + ax * bw + ay * bz - az * by; o[oi + 1] = aw * by - ax * bz + ay * bw + az * bx; o[oi + 2] = aw * bz + ax * by - ay * bx + az * bw; o[oi + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
/** out = conj(a) * b */
export function qinvmul(o: Arr, oi: number, a: Arr, ai: number, b: Arr, bi: number) {
  const ax = -a[ai], ay = -a[ai + 1], az = -a[ai + 2], aw = a[ai + 3], bx = b[bi], by = b[bi + 1], bz = b[bi + 2], bw = b[bi + 3];
  o[oi] = aw * bx + ax * bw + ay * bz - az * by; o[oi + 1] = aw * by - ax * bz + ay * bw + az * bx; o[oi + 2] = aw * bz + ax * by - ay * bx + az * bw; o[oi + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
/** Rotates v by q into o. */
export function qrot(o: Arr, oi: number, q: Arr, qi: number, x: number, y: number, z: number) {
  const a = q[qi], b = q[qi + 1], c = q[qi + 2], w = q[qi + 3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  o[oi] = x + w * tx + b * tz - c * ty; o[oi + 1] = y + w * ty + c * tx - a * tz; o[oi + 2] = z + w * tz + a * ty - b * tx;
}
export function qaxis(o: Arr, oi: number, x: number, y: number, z: number, ang: number) {
  const l = Math.hypot(x, y, z) || 1, s = Math.sin(ang / 2) / l; o[oi] = x * s; o[oi + 1] = y * s; o[oi + 2] = z * s; o[oi + 3] = Math.cos(ang / 2);
}
/** Normalised lerp towards b with the short way round; result in o. */
export function qnlerp(o: Arr, oi: number, a: Arr, ai: number, b: Arr, bi: number, t: number) {
  const d = a[ai] * b[bi] + a[ai + 1] * b[bi + 1] + a[ai + 2] * b[bi + 2] + a[ai + 3] * b[bi + 3], s = d < 0 ? -t : t, u = 1 - t;
  const x = a[ai] * u + b[bi] * s, y = a[ai + 1] * u + b[bi + 1] * s, z = a[ai + 2] * u + b[bi + 2] * s, w = a[ai + 3] * u + b[bi + 3] * s, l = 1 / (Math.sqrt(x * x + y * y + z * z + w * w) || 1);
  o[oi] = x * l; o[oi + 1] = y * l; o[oi + 2] = z * l; o[oi + 3] = w * l;
}
/** Shortest rotation from unit a to unit b. */
export function qfromto(o: Arr, oi: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
  let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, w = 1 + ax * bx + ay * by + az * bz;
  if (w < 1e-6) { x = Math.abs(ax) > 0.9 ? 0 : 1; y = Math.abs(ax) > 0.9 ? 1 : 0; z = 0; w = 0; }
  const l = 1 / Math.hypot(x, y, z, w); o[oi] = x * l; o[oi + 1] = y * l; o[oi + 2] = z * l; o[oi + 3] = w * l;
}
/** Quaternion of a matrix given by three orthonormal columns. */
export function qcols(o: Arr, oi: number, xx: number, xy: number, xz: number, yx: number, yy: number, yz: number, zx: number, zy: number, zz: number) {
  const t = xx + yy + zz; let x, y, z, w, s;
  if (t > 0) { s = Math.sqrt(t + 1) * 2; w = s / 4; x = (yz - zy) / s; y = (zx - xz) / s; z = (xy - yx) / s; }
  else if (xx > yy && xx > zz) { s = Math.sqrt(1 + xx - yy - zz) * 2; w = (yz - zy) / s; x = s / 4; y = (yx + xy) / s; z = (zx + xz) / s; }
  else if (yy > zz) { s = Math.sqrt(1 + yy - xx - zz) * 2; w = (zx - xz) / s; x = (yx + xy) / s; y = s / 4; z = (zy + yz) / s; }
  else { s = Math.sqrt(1 + zz - xx - yy) * 2; w = (xy - yx) / s; x = (zx + xz) / s; y = (zy + yz) / s; z = s / 4; }
  o[oi] = x; o[oi + 1] = y; o[oi + 2] = z; o[oi + 3] = w;
}
const A = new Float64Array(9), B = new Float64Array(9);
function frame(m: Float64Array, a: Arr, ai: number, p: Arr, pi: number) {
  let l = Math.hypot(a[ai], a[ai + 1], a[ai + 2]) || 1; const x = a[ai] / l, y = a[ai + 1] / l, z = a[ai + 2] / l, d = p[pi] * x + p[pi + 1] * y + p[pi + 2] * z;
  let u = p[pi] - x * d, v = p[pi + 1] - y * d, w = p[pi + 2] - z * d; l = Math.hypot(u, v, w) || 1; u /= l; v /= l; w /= l;
  m[0] = x; m[1] = y; m[2] = z; m[3] = u; m[4] = v; m[5] = w; m[6] = y * w - z * v; m[7] = z * u - x * w; m[8] = x * v - y * u;
}
/** Rotation taking the (direction, pole) pair a/ap to b/bp. */
export function qaim(o: Arr, oi: number, a: Arr, ai: number, ap: Arr, api: number, b: Arr, bi: number, bp: Arr, bpi: number) {
  frame(A, a, ai, ap, api); frame(B, b, bi, bp, bpi);
  const c = (i: number, j: number) => B[i] * A[j] + B[3 + i] * A[3 + j] + B[6 + i] * A[6 + j];
  qcols(o, oi, c(0, 0), c(1, 0), c(2, 0), c(0, 1), c(1, 1), c(2, 1), c(0, 2), c(1, 2), c(2, 2));
}
