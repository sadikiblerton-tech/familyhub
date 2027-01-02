"""Bakes ambient occlusion, writes GLBs: public/models/props/modules.glb, public/world/buildings_tiles/*.glb inputs, instances.bin, physics.json, site.json.
Run after buildings.py, ground.py (and props.py, trees.py); then node tools/city/pack.mjs."""
import json, pickle, sys, time, hashlib, os, numpy as np
from kit import *
import modules as M
TMP = ROOT + '/test-out/city/'; RAW = TMP + 'glb/'; os.makedirs(RAW, exist_ok=True)
def bake(mesh, ctx=(), n=40, rad=2.2, floor=.28):
    """Hemisphere occlusion per vertex; ctx = offsets of neighbouring copies."""
    import bpy; from mathutils.bvhtree import BVHTree; from mathutils import Vector
    P, N, U, C, D, I = mesh.arrays(); Ps = [P] + [P + np.array(o) for o in ctx]; V = np.concatenate(Ps); F = np.concatenate([I + i * len(P) for i in range(len(Ps))]); k = ~np.isin(D[I[:, 0], 1], (AWNING, BLIND)); kk = np.concatenate([k] * len(Ps)); t = BVHTree.FromPolygons(V.tolist(), F[kk].tolist())
    r = np.random.default_rng(1); u = (np.arange(n) + .5) / n; ph = np.arange(n) * 2.39996; d0 = np.stack([np.sqrt(u) * np.cos(ph), np.sqrt(u) * np.sin(ph), np.sqrt(1 - u)], 1); ce = np.zeros_like(P); w = np.zeros(len(P)); tc = P[I].mean(1); 
    for j in range(3): np.add.at(ce, I[:, j], tc); np.add.at(w, I[:, j], 1)
    ce /= np.maximum(w, 1)[:, None]; q = P + np.clip(ce - P, -.12, .12) * .25 + N * .006; key = np.concatenate([np.round(q * 200), np.round(N * 20)], 1).astype(int); _, f, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); out = np.zeros(len(f)); inv = inv.ravel()
    for a, i in enumerate(f):
        z = N[i]; x = np.cross(z, [0, 1, 0] if abs(z[1]) < .9 else [1, 0, 0]); x /= np.linalg.norm(x) + 1e-9; y = np.cross(z, x); R_ = np.stack([x, y, z]); dd = d0 @ R_; o = Vector(q[i]); s = 0.
        for v in dd:
            h = t.ray_cast(o, Vector(v), rad)[3]
            if h is not None: s += 1 - (h / rad) ** .7
        out[a] = 1 - s / n
    ao = np.clip(out[inv], floor, 1); keep = np.isin(D[:, 1], (20, 21)) ; C = C.copy(); C[:, 3] *= ao; return P, N, U, C, D, I
def cached(name, mesh, ctx, **k):
    a = mesh.arrays(); h = hashlib.md5(b''.join(x.tobytes() for x in a) + repr((ctx, k)).encode()).hexdigest(); p = TMP + f'ao_{name}.pkl'
    if os.path.exists(p):
        o = pickle.load(open(p, 'rb'))
        if o[0] == h: return o[1]
    r = bake(mesh, ctx, **k); pickle.dump((h, r), open(p, 'wb')); return r
def main():
    t = time.time(); U, G, PLACE, ACCESS, WALLS, DECKS, SITE = pickle.load(open(TMP + 'buildings.pkl', 'rb')); REG = {k: dict(l=v, ctx='facade') for k, v in M.build().items()}
    if os.path.exists(TMP + 'props.pkl'):
        PR, PP, EXTRA, LW = pickle.load(open(TMP + 'props.pkl', 'rb')); REG.update({k: dict(l=v, ctx='prop') for k, v in PR.items()}); [PLACE.setdefault(k, []).extend(v) for k, v in PP.items()]
        WALLS = WALLS + LW
    else: EXTRA = {}
    nodes = []
    for n, v in REG.items():
        if n not in PLACE: continue
        fac = v['ctx'] == 'facade' and not n.startswith(('clut', 'entry', 'hall', 'cloth')); ctx = [(M.W, 0, 0), (-M.W, 0, 0), (0, M.H, 0), (0, -M.H, 0)] if fac and not n.startswith(('cel', 'roof')) else [(M.W, 0, 0), (-M.W, 0, 0)] if fac else []
        for i, m in enumerate(v['l']): nodes.append((f'{n}@{i}', cached(f'{n}_{i}', m, ctx, n=40 if i == 0 else 24), None))
    write_glb(RAW + 'modules.glb', nodes); print('modules', len(nodes), round(time.time() - t, 1), flush=True)
    names = [n for n in PLACE if n in REG]; buf = []; head = []; o = 0
    for n in names: a = np.array(PLACE[n], '<f4').reshape(-1, 13); buf.append(a); head.append([n, o, len(a), len(REG[n]['l'])]); o += len(a)
    os.makedirs(ROOT + '/public/models/props', exist_ok=True); np.concatenate(buf).tofile(ROOT + '/public/models/props/instances.bin'); json.dump(dict(stride=13, fields='x y z ry sx sy seed accR accG accB toneR toneG toneB', sets=head), open(ROOT + '/public/models/props/instances.json', 'w'), separators=(',', ':'))
    # tiles of 256 m
    tiles, D, TR, sl, LT = pickle.load(open(TMP + 'ground.pkl', 'rb')); T = {}
    for (i, j), m in tiles.items(): T.setdefault((i // 2, j // 2), {}).setdefault('ground', []).append((f'ground_{i}_{j}', m))
    for (i, j), m in LT.items(): T.setdefault((i // 2, j // 2), {}).setdefault('ground', []).append((f'groundlow_{i}_{j}', m))
    for k, m in D.items(): T.setdefault(k, {}).setdefault('decal', []).append((f'decal_{k[0]}_{k[1]}', m))
    for k, m in TR.items(): T.setdefault(k, {}).setdefault('track', []).append((f'track_{k[0]}_{k[1]}', m))
    for k, m in U.items():
        c, i, j = k.split('_'); i, j = int(i), int(j); i, j = max(i, 0), max(j, 0); T.setdefault((i // 2, j // 2) if c == 'c' else (i, j), {}).setdefault('build', []).append((f'build_{k}', m))
    for k, m in EXTRA.items(): T.setdefault(k, {}).setdefault('extra', []).append((f'extra_{k[0]}_{k[1]}', m))
    idx = []
    for (i, j), g in sorted(T.items()):
        if not (0 <= i < 5 and 0 <= j < 4): continue
        ns = []
        for kind in ('ground', 'decal', 'track', 'build', 'extra'):
            for n, m in g.get(kind, []):
                P, N, UV, C, Da, I = m.arrays()
                if kind in ('build', 'extra', 'track') and len(UV):  # wrap UVs so that 1/256 m steps fit 16 bit
                    pass
                ns.append((n, (P, N, UV, C, Da, I), None))
        write_glb(RAW + f'tile_{i}_{j}.glb', ns); idx.append([i, j])
    json.dump(dict(size=256, x0=-540, z0=-520, tiles=idx), open(ROOT + '/public/models/props/tiles.json', 'w'))
    json.dump(dict(walls=np.round(WALLS, 2).tolist(), decks=np.round(DECKS, 3).tolist(), access=[{k: (round(float(v), 3) if isinstance(v, (float, np.floating)) else v) for k, v in a.items()} for a in ACCESS], sleepers=np.round(sl, 2).tolist()), open(ROOT + '/public/models/props/physics.json', 'w'), separators=(',', ':'))
    print('tiles', len(idx), round(time.time() - t, 1), 's')
if __name__ == '__main__': main()
