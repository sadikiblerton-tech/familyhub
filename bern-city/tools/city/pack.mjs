// Quantises and meshopt-compresses the raw GLBs of export.py. Usage: node tools/city/pack.mjs [name ...]
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'; import { quantize, reorder, prune } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer'; import { readdirSync, statSync, mkdirSync } from 'node:fs'; import { resolve, dirname } from 'node:path';
const root = resolve(dirname(new URL(import.meta.url).pathname), '../..'), src = root + '/test-out/city/glb/', want = process.argv.slice(2); await MeshoptEncoder.ready; await MeshoptDecoder.ready; await MeshoptSimplifier.ready; let hi = 0, lo = 0;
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
  // Distant version of every ground mesh: at most 5 cm off, own compact vertices.
  if (tile) for (const node of d.getRoot().listNodes()) { const m = node.getMesh(); if (!m || !/^ground_/.test(m.getName())) continue;
    const low = d.createMesh(m.getName().replace('ground', 'groundlow'));
    for (const p of m.listPrimitives()) {
      const P = Float32Array.from(p.getAttribute('POSITION').getArray()), I = Uint32Array.from(p.getIndices().getArray()), [R] = MeshoptSimplifier.simplify(I, P, 3, Math.floor(I.length * .04 / 3) * 3, .05, ['ErrorAbsolute']); hi += I.length / 3; lo += R.length / 3;
      const map = new Map(), old = [], ix = Uint32Array.from(R, (a) => { let b = map.get(a); if (b === undefined) { map.set(a, b = old.length); old.push(a); } return b; }), q = d.createPrimitive().setMaterial(p.getMaterial()).setIndices(d.createAccessor().setType('SCALAR').setArray(ix).setBuffer(d.getRoot().listBuffers()[0]));
      for (const s of p.listSemantics()) { const A = p.getAttribute(s), n = A.getElementSize(), src = A.getArray(), arr = new src.constructor(old.length * n); old.forEach((a, k) => { for (let c = 0; c < n; c++) arr[k * n + c] = src[a * n + c]; }); q.setAttribute(s, d.createAccessor().setType(A.getType()).setNormalized(A.getNormalized()).setArray(arr).setBuffer(d.getRoot().listBuffers()[0])); }
      low.addPrimitive(q);
    }
    d.getRoot().listScenes()[0].addChild(d.createNode(low.getName()).setMesh(low).setMatrix(node.getWorldMatrix()));
  }
  await d.transform(prune({ keepAttributes: true }), reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: tile ? 16 : 14, quantizeNormal: 8, quantizeTexcoord: 14, quantizeColor: 8 }));
  d.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const out = tile ? `/public/world/buildings_tiles/${f}` : `/public/models/props/${f}`; await io.write(root + out, d); const s = statSync(root + out).size; sum += s; console.log(out, (s / 1024).toFixed(0), 'KB');
}
if (hi) console.log('ground triangles', hi, 'far', lo);
console.log('total', (sum / 1048576).toFixed(1), 'MB');
