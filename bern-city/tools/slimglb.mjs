// Packs the vertex data of all GLB files below a folder more tightly; pack.py runs it on dist/, the files in public/ stay as they are.
// node tools/slimglb.mjs dist
// Nothing is lost except: float positions and texture coordinates are rounded to MM / UV below, normals of the flat to 8 bit octahedral,
// baked vertex light of the flat to steps of 2 of 255.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { MeshoptEncoder as E, MeshoptDecoder as D } from 'meshoptimizer';
await Promise.all([E.ready, D.ready]);
const ROOT = path.resolve(process.argv[2] ?? 'dist'), X = 'EXT_meshopt_compression', size = (b) => zlib.deflateRawSync(b, { level: 6 }).length; let before = 0, after = 0, worst = 0;
/** Largest position error in metres that is allowed per file. */
const limit = (f) => (/interior/.test(f) ? 0.00025 : 0.00005);
for (const f of fs.readdirSync(ROOT, { recursive: true }).filter((n) => n.endsWith('.glb')).sort()) {
  const p = path.join(ROOT, f), b = fs.readFileSync(p), jl = b.readUInt32LE(12), J = JSON.parse(b.subarray(20, 20 + jl)), bin = b.subarray(28 + jl), flat = /models\/interior\//.test(f.replaceAll('\\', '/')); if (!J.extensionsUsed?.includes(X)) continue;
  const use = new Map(); for (const m of J.meshes ?? []) for (const q of m.primitives) for (const [set, tag] of [[q.attributes, ''], ...(q.targets ?? []).map((t) => [t, 'T'])]) for (const [k, a] of Object.entries(set)) { const A = J.accessors[a]; if (A.bufferView !== undefined) use.set(A.bufferView, [...(use.get(A.bufferView) ?? []), { k: tag + k, t: A.componentType, n: A.type, norm: A.normalized, off: A.byteOffset ?? 0 }]); }
  const out = []; let at = 0; const put = (d) => { while (at % 4) { out.push(Buffer.alloc(1)); at++; } const o = at; out.push(Buffer.from(d)); at += d.length; return o; };
  J.bufferViews.forEach((v, i) => {
    const e = v.extensions?.[X]; if (!e) { if (v.buffer === 0) { const o = v.byteOffset ?? 0; v.byteOffset = put(bin.subarray(o, o + v.byteLength)); } return; }
    const src = bin.subarray(e.byteOffset ?? 0, (e.byteOffset ?? 0) + e.byteLength); let best = src, mode = e.filter;
    if (e.mode === 'ATTRIBUTES') {
      const n = e.count, s = e.byteStride, raw = new Uint8Array(n * s); D.decodeGltfBuffer(raw, n, s, src, e.mode); let small = size(src);
      const tryIt = (data, filter) => { const c = E.encodeVertexBufferLevel(data, n, s, 2, 1), z = size(c); if (z < small) { small = z; best = c; mode = filter; } }; tryIt(raw, e.filter);
      const u = use.get(i) ?? [], one = u.length && u.every((a) => a.off === 0) ? u : [], all = (g) => one.length > 0 && one.every(g);
      if (!e.filter && all((a) => a.t === 5126 && (a.k === 'POSITION' || a.k.startsWith('TEXCOORD')))) {
        const pos = one[0].k === 'POSITION', F = new Float32Array(raw.buffer), lim = pos ? limit(f) : 1 / 16384;
        for (let bits = 10; bits < 24; bits++) {
          const q = E.encodeFilterExp(F, n, s, bits, pos ? 'SharedVector' : 'SharedComponent'), I = new Int32Array(q.buffer, q.byteOffset, F.length); let err = 0; for (let k = 0; k < F.length; k++) { const g = (I[k] << 8 >> 8) * 2 ** (I[k] >> 24); err = Math.max(err, Math.abs(g - F[k])); }
          if (err <= lim) { const was = small; tryIt(q, 'EXPONENTIAL'); if (small < was && pos) worst = Math.max(worst, err); break; }
        }
      } else if (flat && !e.filter && s === 4 && all((a) => a.k === 'NORMAL' && a.t === 5120)) {
        const B = new Int8Array(raw.buffer), F = new Float32Array(n * 4); for (let k = 0; k < n; k++) { const l = Math.hypot(B[k * 4], B[k * 4 + 1], B[k * 4 + 2]) || 1; for (let c = 0; c < 3; c++) F[k * 4 + c] = B[k * 4 + c] / l; } tryIt(E.encodeFilterOct(F, n, 4, 8), 'OCTAHEDRAL');
      } else if (flat && !e.filter && s === 4 && all((a) => /^_LIT/.test(a.k) && a.t === 5121)) tryIt(raw.map((x) => Math.min(255, Math.round(x / 2) * 2)), undefined);
    }
    e.byteOffset = put(best); e.byteLength = best.length; if (mode) e.filter = mode; else delete e.filter;
  });
  while (at % 4) { out.push(Buffer.alloc(1)); at++; }
  J.buffers[0].byteLength = at; let j = Buffer.from(JSON.stringify(J)); j = Buffer.concat([j, Buffer.alloc((4 - j.length % 4) % 4, 32)]); const head = Buffer.alloc(20), h2 = Buffer.alloc(8); head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + j.length + at, 8); head.writeUInt32LE(j.length, 12); head.writeUInt32LE(0x4e4f534a, 16); h2.writeUInt32LE(at, 0); h2.writeUInt32LE(0x004e4942, 4);
  const o = Buffer.concat([head, j, h2, ...out]), a = size(b), z = size(o); before += a; after += Math.min(a, z); if (z < a) fs.writeFileSync(p, o); if (process.argv[3]) console.log(f, (a / 1e6).toFixed(2), '->', (z / 1e6).toFixed(2));
}
console.log('GLB verdichtet', (before / 1e6).toFixed(1), '->', (after / 1e6).toFixed(1), 'MB, grösster Lagefehler', (worst * 1000).toFixed(2), 'mm');
