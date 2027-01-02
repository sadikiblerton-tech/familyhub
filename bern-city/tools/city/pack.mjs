// Quantises and meshopt-compresses the raw GLBs of export.py. Usage: node tools/city/pack.mjs [name ...]
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'; import { quantize, reorder, prune } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer'; import { readdirSync, statSync, mkdirSync } from 'node:fs'; import { resolve, dirname } from 'node:path';
const root = resolve(dirname(new URL(import.meta.url).pathname), '../..'), src = root + '/test-out/city/glb/', want = process.argv.slice(2); await MeshoptEncoder.ready; await MeshoptDecoder.ready; await MeshoptSimplifier.ready; let raw = 0, hi = 0, lo = 0;
import { Logger } from '@gltf-transform/core';
const io = new NodeIO().setLogger(new Logger(Logger.Verbosity.ERROR)).registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder }); let sum = 0;
mkdirSync(root + '/public/world/buildings_tiles', { recursive: true });
for (const f of readdirSync(src).filter((f) => f.endsWith('.glb') && (!want.length || want.some((w) => f.startsWith(w))))) {
  const d = await io.read(src + f), tile = f.startsWith('tile');
  for (const m of d.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    const uv = p.getAttribute('TEXCOORD_0'), name = m.getName();
    if (/^ground/.test(name)) { uv.dispose(); continue; } // world position is the UV
    const a = uv.getArray(); uv.setArray(Float32Array.from(a, (v) => Math.round(v * 2048) / 2048));
  }
  const buf = d.getRoot().listBuffers()[0], compact = (p, R) => { // own compact vertices for a reduced index list
    const map = new Map(), old = [], ix = Uint32Array.from(R, (a) => { let b = map.get(a); if (b === undefined) { map.set(a, b = old.length); old.push(a); } return b; }), q = d.createPrimitive().setMaterial(p.getMaterial()).setIndices(d.createAccessor().setType('SCALAR').setArray(ix).setBuffer(buf));
    for (const s of p.listSemantics()) { const A = p.getAttribute(s), n = A.getElementSize(), src = A.getArray(), arr = new src.constructor(old.length * n); old.forEach((a, k) => { for (let c = 0; c < n; c++) arr[k * n + c] = src[a * n + c]; }); q.setAttribute(s, d.createAccessor().setType(A.getType()).setNormalized(A.getNormalized()).setArray(arr).setBuffer(buf)); }
    return q; };
  const weld = (p) => { // snaps to 1 cm and keeps one vertex per position, colour and layer, so that the cells become a connected surface
    const P = p.getAttribute('POSITION').getArray(), C = p.getAttribute('COLOR_0'), D = p.getAttribute('_DATA'), c = C.getArray(), n = C.getElementSize(), e = D.getArray(), k = D.getElementSize(), seen = new Map(), pos = new Map(), re = new Uint32Array(P.length / 3);
    for (let i = 0; i < re.length; i++) { const q = [0, 1, 2].map((j) => Math.round(P[i * 3 + j] * 100)).join(), f = pos.get(q); if (f === undefined) pos.set(q, i); else for (let j = 0; j < 3; j++) P[i * 3 + j] = P[f * 3 + j]; const w = [q, ...c.subarray(i * n, i * n + n), ...e.subarray(i * k, i * k + k)].join(), o = seen.get(w); if (o === undefined) seen.set(w, re[i] = i); else re[i] = o; }
    const I = p.getIndices().getArray(), out = []; for (let i = 0; i < I.length; i += 3) { const a = re[I[i]], b = re[I[i + 1]], c2 = re[I[i + 2]]; if (a !== b && b !== c2 && a !== c2) out.push(a, b, c2); } return Uint32Array.from(out); };
  // Flat ground needs few triangles: the near version stays within 9 mm of the survey. The distant one comes ready from ground.py.
  if (tile) for (const m of d.getRoot().listMeshes()) if (/^ground_/.test(m.getName())) for (const p of m.listPrimitives()) {
    const I = weld(p), P = Float32Array.from(p.getAttribute('POSITION').getArray()), [H] = MeshoptSimplifier.simplify(I, P, 3, 3, .009, ['ErrorAbsolute', 'LockBorder']); raw += I.length / 3; hi += H.length / 3; m.removePrimitive(p); m.addPrimitive(compact(p, H));
  } else if (/^groundlow_/.test(m.getName())) for (const p of m.listPrimitives()) { const I = weld(p), P = Float32Array.from(p.getAttribute('POSITION').getArray()), [H] = MeshoptSimplifier.simplify(I, P, 3, 3, .08, ['ErrorAbsolute', 'Prune']); lo += H.length / 3; m.removePrimitive(p); m.addPrimitive(compact(p, H)); }
  if (f === 'far.glb') for (const m of d.getRoot().listMeshes()) for (const p of m.listPrimitives()) { // hills: colour counts as much as shape
    const P = Float32Array.from(p.getAttribute('POSITION').getArray()), I = Uint32Array.from(p.getIndices().getArray()), C = p.getAttribute('COLOR_0'), n = C.getElementSize(), A = Float32Array.from(C.getArray(), C.getNormalized() ? (v) => v / 255 : (v) => v), [R] = MeshoptSimplifier.simplifyWithAttributes(I, P, 3, A, n, [14, 14, 14, 0].slice(0, n), null, 3, 5, ['ErrorAbsolute']); console.log('far', I.length / 3, R.length / 3); m.removePrimitive(p); m.addPrimitive(compact(p, R));
  }
  await d.transform(prune({ keepAttributes: true }), reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: tile ? 16 : 14, quantizeNormal: 8, quantizeTexcoord: 14, quantizeColor: 8 }));
  d.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const out = tile ? `/public/world/buildings_tiles/${f}` : `/public/models/props/${f}`; await io.write(root + out, d); const s = statSync(root + out).size; sum += s; console.log(out, (s / 1024).toFixed(0), 'KB');
}
if (hi) console.log('ground triangles', raw, 'near', hi, 'far', lo);
console.log('total', (sum / 1048576).toFixed(1), 'MB');
