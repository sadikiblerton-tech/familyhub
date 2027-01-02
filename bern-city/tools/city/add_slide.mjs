// Adds the tower with the slide on the sand corner of the playground to an existing export (props.py places it in a full run).
// Usage: node tools/city/add_slide.mjs <ground height>
import { readFileSync, writeFileSync } from 'node:fs';
const P = 'public/models/props/instances', X = 121.0, Z = -52.7, RY = 1.62, y = Number(process.argv[2]), S = 13;
if (!Number.isFinite(y)) throw new Error('ground height missing');
const j = JSON.parse(readFileSync(P + '.json', 'utf8')), b = readFileSync(P + '.bin'), d = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), i = j.sets.findIndex((s) => s[0] === 'slide'), s = j.sets[i], end = (s[1] + s[2]) * S;
for (let k = s[1]; k < s[1] + s[2]; k++) if (Math.hypot(d[k * S] - X, d[k * S + 2] - Z) < 1) { console.log('already there'); process.exit(0); }
const row = d.slice(s[1] * S, (s[1] + 1) * S); row.set([X, y, Z, RY]); const o = new Float32Array(d.length + S); o.set(d.subarray(0, end)); o.set(row, end); o.set(d.subarray(end), end + S);
s[2]++; for (const q of j.sets) if (q !== s && q[1] >= end / S) q[1]++; writeFileSync(P + '.json', JSON.stringify(j)); writeFileSync(P + '.bin', Buffer.from(o.buffer)); console.log('slide added', s);
