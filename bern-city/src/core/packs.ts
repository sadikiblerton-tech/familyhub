// Delivery in a few large files: every asset request is answered from downloaded packs (Blob slices, so the browser may keep them on disk).
interface Index { packs: { file: string; size: number }[]; files: Record<string, [number, number, number, string]> }
const blobs = new Map<string, Blob>(), made = new Map<string, Blob>(), urls = new Map<string, string>();
const key = (u: string) => u.split(/[?#]/)[0];
/** Object URL for <img> based loaders. */
export function imageUrl(href: string): string { const b = blobs.get(key(href)); if (!b) return href; let u = urls.get(href); if (!u) urls.set(href, u = URL.createObjectURL(b)); return u; }
export async function loadPacks(progress: (f: number, label: string) => void): Promise<void> {
  const real = window.fetch.bind(window), create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
  const r = await real(new URL('packs/index.json', document.baseURI)); if (!r.ok) return; const ix = await r.json() as Index, total = ix.packs.reduce((a, p) => a + p.size, 0); let got = 0;
  const data: Blob[] = []; const one = async (i: number) => {
    for (let t = 0; ; t++) { let mine = 0; try {
      const q = await real(new URL('packs/' + ix.packs[i].file, document.baseURI)); if (!q.ok || !q.body) throw new Error(`Download ${q.status}`);
      const rd = q.body.getReader(), parts: Blob[] = []; let part: Uint8Array<ArrayBuffer>[] = [], n = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; part.push(value as Uint8Array<ArrayBuffer>); n += value.length; mine += value.length; got += value.length; if (n > 4e6) { parts.push(new Blob(part)); part = []; n = 0; } progress(got / total, `Download ${(got / 1e6).toFixed(0)} von ${(total / 1e6).toFixed(0)} MB`); }
      if (mine !== ix.packs[i].size) throw new Error('Download unvollständig'); parts.push(new Blob(part)); data[i] = new Blob(parts); return;
    } catch (e) { got -= mine; if (t >= 3) throw e; await new Promise((f) => setTimeout(f, 1000 * (t + 1))); } }
  };
  const queue = ix.packs.map((_, i) => i); await Promise.all([0, 1].map(async () => { for (let i = queue.shift(); i !== undefined; i = queue.shift()) await one(i); }));
  for (const [name, [p, o, n, type]] of Object.entries(ix.files)) blobs.set(new URL(name, document.baseURI).href, data[p].slice(o, o + n, type));
  URL.createObjectURL = (b: Blob | MediaSource) => { const u = create(b); if (b instanceof Blob) made.set(u, b); return u; };
  URL.revokeObjectURL = (u: string) => { made.delete(u); revoke(u); };
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => { const u = input instanceof Request ? input.url : String(input instanceof URL ? input.href : new URL(input, document.baseURI).href), b = blobs.get(key(u)) ?? made.get(u); return b ? Promise.resolve(new Response(b, { status: 200, headers: { 'content-type': b.type || 'application/octet-stream', 'content-length': String(b.size) } })) : real(input, init); };
}
