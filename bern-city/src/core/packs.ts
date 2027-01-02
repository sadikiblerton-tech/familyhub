// Delivery in a few large files: every asset request is answered from downloaded packs (Blob slices, so the browser may keep them on disk).
// Groups: 'start' is needed before the first picture, the others follow on demand or in the background.
import { inflateSync } from 'three/examples/jsm/libs/fflate.module.js';

export type PackGroup = 'start' | 'people' | 'flat' | 'later';
interface Index { packs: { file: string; size: number; group?: PackGroup }[]; files: Record<string, [pack: number, offset: number, length: number, type: string, raw?: number, grid?: [nx: number, step: number]]> }
type Entry = { pack: number; offset: number; length: number; type: string; raw: number; grid?: [nx: number, step: number] };
const files = new Map<string, Entry>(), data: (Blob | undefined)[] = [], made = new Map<string, Blob>(), urls = new Map<string, string>(), groups = new Map<string, Promise<void>>();
let ix: Index | null = null, real: typeof fetch = (...a) => window.fetch(...a);
const key = (u: string) => u.split(/[?#]/)[0];
const blob = (e: Entry) => data[e.pack]?.slice(e.offset, e.offset + e.length, e.type);
/** Object URL for <img> based loaders (pictures are stored as they are). */
export function imageUrl(href: string): string { const e = files.get(key(href)), b = e && !e.raw ? blob(e) : undefined; if (!b) return href; let u = urls.get(href); if (!u) urls.set(href, u = URL.createObjectURL(b)); return u; }
/** The same for a file whose group may still be missing: starts that download and waits for it. */
export async function loadedImageUrl(href: string): Promise<string> { const e = files.get(key(href)); if (e && !data[e.pack]) await loadGroup(ix!.packs[e.pack].group ?? 'start'); return imageUrl(href); }
/** True once all files of a group are on the device (or when the game runs without packs). */
export const has = (g: PackGroup) => !ix || ix.packs.every((p, i) => (p.group ?? 'start') !== g || !!data[i]);
/** Bytes of a group. */
export const sizeOf = (g: PackGroup) => ix?.packs.reduce((a, p) => a + ((p.group ?? 'start') === g ? p.size : 0), 0) ?? 0;

async function one(i: number, add: (n: number) => void) {
  const P = ix!.packs[i]; for (let t = 0; ; t++) { let mine = 0; try {
    const q = await real(new URL('packs/' + P.file, document.baseURI)); if (!q.ok || !q.body) throw new Error(`Download ${q.status}`);
    const rd = q.body.getReader(), parts: Blob[] = []; let part: Uint8Array<ArrayBuffer>[] = [], n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; part.push(value as Uint8Array<ArrayBuffer>); n += value.length; mine += value.length; if (n > 4e6) { parts.push(new Blob(part)); part = []; n = 0; } add(value.length); }
    if (mine !== P.size) throw new Error('Download unvollständig'); parts.push(new Blob(part)); data[i] = new Blob(parts); return;
  } catch (e) { add(-mine); if (t >= 3) throw e; await new Promise((f) => setTimeout(f, 1000 * (t + 1))); } }
}
const shown = new Map<string, Set<(f: number, label: string) => void>>();
/** Downloads a group once; later calls join the running download. */
export function loadGroup(g: PackGroup, progress?: (f: number, label: string) => void, parallel = 2): Promise<void> {
  if (!ix) return Promise.resolve(); let set = shown.get(g); if (!set) shown.set(g, set = new Set()); if (progress) set.add(progress); let p = groups.get(g);
  if (!p) {
    const queue = ix.packs.map((_, i) => i).filter((i) => (ix!.packs[i].group ?? 'start') === g), total = sizeOf(g); let got = 0;
    const add = (n: number) => { got += n; for (const f of set!) f(got / total, `Download ${(got / 1e6).toFixed(0)} von ${(total / 1e6).toFixed(0)} MB`); };
    p = Promise.all(Array.from({ length: parallel }, async () => { for (let i = queue.shift(); i !== undefined; i = queue.shift()) await one(i, add); })).then(() => {}); p.catch(() => groups.delete(g)); groups.set(g, p);
  }
  return p;
}
const unpack = async (b: Blob): Promise<BodyInit> => typeof DecompressionStream === 'function' ? new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer() : inflateSync(new Uint8Array(await b.arrayBuffer())) as Uint8Array<ArrayBuffer>;
/** Terrain heights, stored as second differences (pack.py). */
function heights(buf: ArrayBuffer | Uint8Array<ArrayBuffer>, [nx, step]: [number, number]): ArrayBuffer {
  const b = new Uint8Array(buf as ArrayBuffer), n = b.length / 4, q = new Int32Array(n), out = new Float32Array(n);
  for (let i = 0; i < n; i++) { const z = b[i] | b[i + n] << 8 | b[i + 2 * n] << 16 | b[i + 3 * n] << 24; q[i] = (z >>> 1) ^ -(z & 1); }
  for (let i = nx; i < n; i++) q[i] += q[i - nx]; for (let i = 0; i < n; i++) { if (i % nx) q[i] += q[i - 1]; out[i] = q[i] * step; } return out.buffer;
}

export async function loadPacks(progress: (f: number, label: string) => void): Promise<void> {
  real = window.fetch.bind(window); const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
  const r = await real(new URL('packs/index.json', document.baseURI)); if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) return; ix = await r.json() as Index;
  for (const [name, [pack, offset, length, type, raw, grid]] of Object.entries(ix.files)) files.set(new URL(name, document.baseURI).href, { pack, offset, length, type, raw: raw ?? 0, grid });
  URL.createObjectURL = (b: Blob | MediaSource) => { const u = create(b); if (b instanceof Blob) made.set(u, b); return u; };
  URL.revokeObjectURL = (u: string) => { made.delete(u); revoke(u); };
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = input instanceof Request ? input.url : String(input instanceof URL ? input.href : new URL(input, document.baseURI).href), e = files.get(key(u)), m = made.get(u); if (!e) return m ? new Response(m, { headers: { 'content-type': m.type || 'application/octet-stream', 'content-length': String(m.size) } }) : real(input, init);
    // A file of a group that is not here yet starts that download and waits for it.
    if (!data[e.pack]) await loadGroup(ix!.packs[e.pack].group ?? 'start'); const b = blob(e)!;
    return new Response(e.grid ? heights(await unpack(b) as ArrayBuffer, e.grid) : e.raw ? await unpack(b) : b, { status: 200, headers: { 'content-type': e.type, 'content-length': String(e.grid ? e.raw : e.raw || e.length) } });
  };
  await loadGroup('start', progress);
}
