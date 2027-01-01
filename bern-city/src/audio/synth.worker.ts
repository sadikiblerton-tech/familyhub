// Generates every buffer off the main thread during loading.
import { LOOPS, SHOTS } from './synth';
addEventListener('message', (e: MessageEvent<number>) => {
  const post = (k: string, d: Float32Array) => (self as unknown as Worker).postMessage([k, d], [d.buffer]);
  for (const n of Object.keys(SHOTS)) for (let v = 0; v < SHOTS[n][1]; v++) post(n + v, SHOTS[n][0](e.data, v));
  for (const n of Object.keys(LOOPS)) post(n + 0, LOOPS[n][0](e.data, 0));
  (self as unknown as Worker).postMessage(null);
});
