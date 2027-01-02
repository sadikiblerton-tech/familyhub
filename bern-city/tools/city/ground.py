"""Ground: landcover polygons draped over the 1 m terrain, raised kerbs, road markings, tracks, and the grime map."""
import json, math, sys, pickle, time, numpy as np, cv2, shapely
from shapely.geometry import Polygon, LineString, box as sbox, Point
from shapely.ops import unary_union
from scipy import ndimage as ndi
from PIL import Image
from kit import *
import modules as MD
WD = ROOT + '/public/world/'; X0, Z0 = -540, -520; NXM, NZM = 1100, 1000; TS = 128; G = 4; NX, NZ = NXM * G, NZM * G
g1 = np.fromfile(WD + 'terrain.bin', '<f4').reshape(1001, 1101).astype('f8'); R = json.load(open(WD + 'roads.json')); LC = json.load(open(WD + 'landcover.json'))
SITE_O = np.array([161.572, -89.443]); TH = .189922; SU = np.array([math.cos(TH), -math.sin(TH)]); SV = np.array([math.sin(TH), math.cos(TH)]); sw = lambda u, v: SITE_O + SU * u + SV * v
SITE = json.load(open(ROOT + '/public/models/interior/site.json')); RAMP = Polygon(SITE['terrainHole']).buffer(0); APRON = Polygon(SITE['apron']['ring']).buffer(0).difference(RAMP)  # layout of the interior package
NOGO = unary_union([RAMP, APRON, Polygon([sw(17, 10), sw(31, 10), sw(31, 27), sw(17, 27)])])  # no posts, hedges, trees, fences
def _cut_apron():
    k = unary_union([APRON, RAMP]); out = []
    for l in LC:
        if l['kind'] == 'hedge' or len(l['ring']) < 4: out.append(l); continue
        p = Polygon(l['ring'], [h for h in (l.get('holes') or []) if len(h) > 3]).buffer(0)
        if not p.intersects(k): out.append(l); continue
        for g in getattr(p.difference(k), 'geoms', [p.difference(k)]):
            if g.geom_type == 'Polygon' and g.area > .02: out.append({**l, 'ring': [list(c) for c in g.exterior.coords], 'holes': [[list(c) for c in h.coords] for h in g.interiors]})
    for g in getattr(APRON, 'geoms', [APRON]): out.append(dict(kind='asphalt', sub='service', ring=[list(c) for c in g.exterior.coords], holes=[]))
    return out
import playground as PGR
def _site(lc):
    """Corrections read from the aerial photograph: dry water play basin, square below the bell tower."""
    out = []
    for l in lc:
        if l['kind'] == 'water' and len(l['ring']) > 3:
            p = Polygon(l['ring'], [h for h in (l.get('holes') or []) if len(h) > 3]).buffer(0)
            if p.distance(Point(225.8, -7.2)) < 1: l = {**l, 'kind': 'cobble', 'sub': 'plaza'}
            if p.distance(Point(-25, -93.6)) < 1: l = {**l, 'kind': 'concrete', 'sub': 'pool'}
        out.append(l)
    return out
LC = PGR.patch(_site(_cut_apron())); CORE = (-290, -240, 290, 240)
def bil(a, x, z, s=1.0, off=0.0):
    i = np.clip((np.asarray(x) - X0) * s - off, 0, a.shape[1] - 1.001); j = np.clip((np.asarray(z) - Z0) * s - off, 0, a.shape[0] - 1.001); i0, j0 = i.astype(int), j.astype(int); f, g = i - i0, j - j0
    return (a[j0, i0] * (1 - f) + a[j0, i0 + 1] * f) * (1 - g) + (a[j0 + 1, i0] * (1 - f) + a[j0 + 1, i0 + 1] * f) * g
Tb = lambda x, z: bil(g1, x, z)
def T(x, z):
    """Height of the rendered ground: cells of 2 m (core tiles) or 4 m, split along the diagonal. Same formula in src/world/index.ts."""
    x, z = np.asarray(x, 'f8'), np.asarray(z, 'f8'); tx, tz = X0 + np.floor((x - X0) / TS) * TS, Z0 + np.floor((z - Z0) / TS) * TS; c = np.where((tx + TS > CORE[0]) & (tx < CORE[2]) & (tz + TS > CORE[1]) & (tz < CORE[3]), 2, 4)
    a = np.clip(np.floor((x - X0) / c), 0, NXM // c - 1); b = np.clip(np.floor((z - Z0) / c), 0, NZM // c - 1); f, g = (x - X0) / c - a, (z - Z0) / c - b; i, j = (a * c).astype(int), (b * c).astype(int); c = c.astype(int)
    h00, h10, h01, h11 = g1[j, i], g1[j, i + c], g1[j + c, i], g1[j + c, i + c]; return np.where(f >= g, h00 + (h10 - h00) * f + (h11 - h10) * g, h00 + (h11 - h01) * f + (h01 - h00) * g)
def smooth_ring(r):
    """Rounds blunt corners of traced outlines. Depends only on the three neighbouring points, so shared borders stay shared."""
    p = np.asarray(r, 'f8')[:, :2]; p = p[:-1] if np.allclose(p[0], p[-1]) else p; p = p[np.hypot(*(p - np.roll(p, 1, 0)).T) > 1e-4]
    if len(p) < 4: return p
    a, b = np.roll(p, 1, 0) - p, np.roll(p, -1, 0) - p; la, lb = np.hypot(*a.T), np.hypot(*b.T); cs = np.clip(-(a * b).sum(1) / (la * lb), -1, 1); ang = np.degrees(np.arccos(cs)); cut = np.minimum(np.minimum(la, lb) * .46, 3.0); out = []
    for i in range(len(p)):
        if 5 < ang[i] < 72 and cut[i] > .12 and abs(p[i][0]) < 262 and abs(p[i][1]) < 212:
            A, B_ = p[i] + a[i] / la[i] * cut[i], p[i] + b[i] / lb[i] * cut[i]; out.append(A); ts = (.5,) if cut[i] < .6 or ang[i] < 16 else (.28, .72); 
            for t in ts: out.append((1 - t) ** 2 * A + 2 * t * (1 - t) * p[i] + t * t * B_)
            out.append(B_)
        else: out.append(p[i])
    return np.array(out)
LOW = lambda l: (l['kind'] == 'asphalt' and l.get('sub') in ('road', 'service', 'yard', 'parking')) or l['kind'] in ('water', 'rail')
def px(c): return np.round((np.asarray(c)[:, :2] - (X0, Z0)) * G * 16).astype('i4')
def raster(polys, val, img=None, dt='u1'):
    img = np.zeros((NZ, NX), dt) if img is None else img
    for p in polys:
        hs = [px(h)[:, None] for h in (p.get('holes') or []) if len(h) > 2]; cv2.fillPoly(img, [px(p['ring'])[:, None], *hs], val, cv2.LINE_8, 4)
    return img
def offsets():
    """Height of raised ground above the carriageway surface, filled outwards so that any point can be sampled."""
    low = raster([l for l in LC if LOW(l)], 1); bm = raster([dict(ring=b['ring']) for b in json.load(open(WD + 'buildings.json'))], 1); raised = (low == 0)
    kh = np.zeros((NZ, NX), 'f4'); km = np.ones((NZ, NX), 'u1')
    for k in R['kerbs']: p = np.array(k['pts']); cv2.polylines(km, [px(p)[:, None]], False, 0, 2, cv2.LINE_8, 4); cv2.polylines(kh, [px(p)[:, None]], False, float(k['h']), 2, cv2.LINE_8, 4)
    dk, ix = ndi.distance_transform_edt(km, return_indices=True); hk = kh[ix[0], ix[1]]; dk = dk / G; ds = ndi.distance_transform_edt(raised) / G
    dr = ndi.distance_transform_edt(raster([l for l in LC if l['kind'] == 'rail' or l['kind'] == 'asphalt' and l.get('sub') in ('road', 'service', 'parking')], 1) == 0) / G; base = np.where((dk < ds + .9) & (dr < ds + .5), hk, .012)  # kerb stones only along carriageways
    v = base + np.clip(ds * .07, 0, np.maximum(0, .10 - base)); v = np.where(raised, v, 0).astype('f4'); w = raised.astype('f4')
    for _ in range(2): v = np.where(raised, cv2.GaussianBlur(v, (0, 0), 1.6) / np.maximum(cv2.GaussianBlur(w, (0, 0), 1.6), 1e-3), 0)
    _, ix = ndi.distance_transform_edt(~raised, return_indices=True); return v[ix[0], ix[1]], low, bm
TT = MD.T
STY = {('asphalt', 'road'): ('asphalt', '#d6d8dc'), ('asphalt', 'service'): ('asphalt_old', '#e2e3e6'), ('asphalt', 'yard'): ('asphalt_old', '#ece9e4'), ('asphalt', 'parking'): ('asphalt_old', '#d2d4d8'), ('asphalt', 'path'): ('washed_concrete', TT('#736e65', 'washed_concrete')), ('sidewalk', None): ('asphalt', '#fffaf0'), ('cobble', 'path'): ('paving_blocks', '#ffffff'), ('cobble', 'plaza'): ('cobble', '#ffffff'), ('grass', None): ('grass', '#ffffff'), ('grass', 'pitch_grass'): ('grass', '#f2ffe6'), ('gravel', 'path'): ('gravel', '#ffffff'), ('gravel', 'sand'): ('soil', '#ffffff'), ('concrete', 'apron'): ('pavers', '#e9e6df'), ('concrete', 'platform'): ('pavers', '#f0ede6'), ('playground', 'paved'): ('gravel', '#f4f2ee'), ('playground', 'poured'): ('concrete_smooth', TT('#7f8588', 'concrete_smooth')), ('asphalt', 'yardplay'): ('asphalt_old', '#ece9e4'), ('gravel', 'playsand'): ('gravel', '#efdfc0'), ('concrete', 'pool'): ('concrete_smooth', TT('#7c7a72', 'concrete_smooth')), ('playground', 'basin'): ('concrete_smooth', '#d0d4d4'), ('sport', 'pitch_tartan'): ('rubber', '#8c4a3a'), ('sport', 'pitch_clay'): ('rubber', '#a5614a'), ('sport', 'pitch_unknown'): ('asphalt_old', '#ffffff'), ('rail', 'tram'): ('grass', '#e6dcc4'), ('rail', 'train'): ('ballast', '#ffffff'), ('water', None): ('paint', '#26362f')}
def style(l): return STY.get((l['kind'], l.get('sub'))) or STY.get((l['kind'], None)) or (('soil', '#ffffff') if l['kind'] == 'bed' else ('asphalt_old', '#ffffff'))
def build_mesh(OF):
    tiles = {}; t0 = time.time()
    SO = lambda x, z: bil(OF, x, z, G, .5)
    PL = []; bl = [Polygon(b['ring']).buffer(0) for b in json.load(open(WD + 'buildings.json'))]
    for q in shapely.coverage_simplify(np.array([Polygon(l['ring'], [h for h in (l.get('holes') or []) if len(h) > 3]).buffer(0) for l in LC]), .12):
        u = [Polygon(smooth_ring(g.exterior.coords), [smooth_ring(h.coords) for h in g.interiors if len(h.coords) > 4]).buffer(0) for g in getattr(q, 'geoms', [q]) if g.geom_type == 'Polygon' and len(g.exterior.coords) > 3]; PL.append(unary_union(u) if len(u) != 1 else u[0])
    tree = shapely.STRtree(PL); dom = sbox(X0, Z0, X0 + NXM, Z0 + NZM); done_ = [None] * len(PL)
    for i, p in enumerate(PL):  # no overlaps after rounding
        nb = [PL[j] for j in tree.query(p, 'intersects') if j < i]; done_[i] = p.difference(unary_union(nb)) if nb else p
    inner = [Polygon([sw(.05, .05), sw(11.5, .05), sw(11.5, 84.45), sw(.05, 84.45)]) if b['id'] == 'b485' else Polygon(b['ring']).buffer(0).buffer(-3.6 if b['kind'] in ('slab', 'tower') else -.35) for b in json.load(open(WD + 'buildings.json'))]  # outlines include overhanging balconies: the ground continues below them
    done_ = [p.buffer(-.012, join_style=2).buffer(.02, join_style=2) for p in done_]; gap = dom.difference(unary_union(PL + inner)).difference(RAMP).difference(Polygon(SITE['porch']['ring'])).buffer(.004); LL = [(l, p) for l, p in zip(LC, done_)] + [(dict(kind='bed', sub='gap'), g) for g in getattr(gap, 'geoms', [gap]) if g.area > .01 and not g.buffer(-.02).is_empty]
    global LOWU; LOWU = unary_union([p.buffer(.01) for l, p in LL if LOW(l) or l.get('sub') == 'gap' and p.area < .6]).buffer(.05).buffer(-.05); print('prepared', len(LL), round(time.time() - t0, 1), flush=True)
    for l, p in LL:
        if p.is_empty: continue
        mat, tint = style(l); low = LOW(l); ra, kind = lin(tint) if isinstance(tint, str) else tint, 0
        if l['kind'] == 'water': kind = 11
        if p.intersects(RAMP): p = p.difference(RAMP)
        x0, z0, x1, z1 = p.bounds; tone = .96 + .08 * ((hash((round(x0), round(z0))) % 100) / 100) if l['kind'] not in ('grass',) else 1
        for ti in range(int((x0 - X0) // TS), int((x1 - X0) // TS) + 1):
            for tj in range(int((z0 - Z0) // TS), int((z1 - Z0) // TS) + 1):
                tx, tz = X0 + ti * TS, Z0 + tj * TS; core = tx + TS > CORE[0] and tx < CORE[2] and tz + TS > CORE[1] and tz < CORE[3]; c = 2 if core else 4
                q = p if p.within(sbox(tx, tz, tx + TS, tz + TS)) else p.intersection(sbox(tx, tz, tx + TS, tz + TS))
                if q.is_empty or q.area < .002: continue
                a0, b0, a1, b1 = q.bounds; gi = np.arange(math.floor((a0 - tx) / c), math.ceil((a1 - tx) / c)); gj = np.arange(math.floor((b0 - tz) / c), math.ceil((b1 - tz) / c)); I, J = (a.ravel() for a in np.meshgrid(gi, gj)); cx, cz = tx + I * c, tz + J * c; B = shapely.box(cx, cz, cx + c, cz + c); shapely.prepare(q)
                full = shapely.contains_properly(q, B); part = shapely.intersects(q, B) & ~full; a_, b_ = cx[part], cz[part]; TR_ = np.concatenate([np.stack([np.stack([a_, a_ + c, a_ + c, a_], 1), np.stack([b_, b_, b_ + c, b_], 1)], -1), np.stack([np.stack([a_, a_ + c, a_, a_], 1), np.stack([b_, b_ + c, b_ + c, b_], 1)], -1)]).astype('f8'); m = tiles.setdefault((ti, tj), Mesh())
                def emit(V, F):
                    V = np.asarray(V); y = T(V[:, 0], V[:, 1]) + (0 if low else SO(V[:, 0], V[:, 1])); e = .5; n = np.stack([Tb(V[:, 0] - e, V[:, 1]) - Tb(V[:, 0] + e, V[:, 1]), np.full(len(V), 2 * e), Tb(V[:, 0], V[:, 1] - e) - Tb(V[:, 0], V[:, 1] + e)], 1); P = np.stack([V[:, 0], y, V[:, 1]], 1); F = np.asarray(F).reshape(-1, 3); f = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])[:, 1]; F = F.copy(); F[f < 0] = F[f < 0][:, ::-1]; m.add(P, n, V, F, mat, tint=ra * tone, kind=kind)
                if full.any(): a, b = cx[full], cz[full]; k = len(a); V = np.stack([np.stack([a, a + c, a + c, a], 1), np.stack([b, b, b + c, b + c], 1)], -1).reshape(-1, 2).astype('f8'); emit(V, (np.array([[0, 1, 2], [0, 2, 3]])[None] + np.arange(k)[:, None, None] * 4).reshape(-1, 3))
                BV, BF, bo = [], [], 0
                for g in shapely.get_parts(shapely.intersection(q, shapely.polygons(TR_)) if len(TR_) else []):
                    if g.geom_type == 'GeometryCollection': continue
                    if g.geom_type != 'Polygon' or g.area < 1.5e-3: continue
                    rs = [np.array(g.exterior.coords)[:-1]] + [np.array(h.coords)[:-1] for h in g.interiors]; V = np.vstack(rs); F = earcut.triangulate_float64(V, np.cumsum([len(r) for r in rs]).astype('u4')).reshape(-1, 3).astype('i8')
                    if len(F): BV.append(V); BF.append(F + bo); bo += len(V)
                if BV: emit(np.concatenate(BV), np.concatenate(BF))
    print('ground', len(tiles), sum(map(tris, tiles.values())), round(time.time() - t0, 1), flush=True); return tiles
def build_low(OF, low):
    """Distant ground: the same surfaces with simplified outlines on cells of 8 m, and a short skirt instead of kerbs."""
    SO = lambda x, z: bil(OF, x, z, G, .5); tiles = {}; L_ = [l for l in LC if len(l['ring']) > 3]; PL = list(shapely.coverage_simplify(np.array([Polygon(l['ring'], [h for h in (l.get('holes') or []) if len(h) > 3]).buffer(0) for l in L_]), .7)); dom = sbox(X0, Z0, X0 + NXM, Z0 + NZM); tree = shapely.STRtree(PL); dn = []
    for i, p in enumerate(PL): nb = [PL[j] for j in tree.query(p, 'intersects') if j < i]; dn.append((p.buffer(0).difference(unary_union(nb)) if nb else p.buffer(0)).buffer(-.03, join_style=2).buffer(.05, join_style=2))
    inner = [Polygon([sw(.05, .05), sw(11.5, .05), sw(11.5, 84.45), sw(.05, 84.45)]) if b['id'] == 'b485' else Polygon(b['ring']).buffer(0).buffer(-3.6 if b['kind'] in ('slab', 'tower') else -.35) for b in json.load(open(WD + 'buildings.json'))]; gap = dom.difference(unary_union(dn + inner)).difference(RAMP).difference(Polygon(SITE['porch']['ring'])).buffer(.01); LL = list(zip(L_, dn)) + [(dict(kind='bed', sub='gap'), g) for g in getattr(gap, 'geoms', [gap]) if g.area > .5]
    lo = lambda x, z: low[int(np.clip((z - Z0) * G, 0, NZ - 1)), int(np.clip((x - X0) * G, 0, NX - 1))]; c = 8
    for l, p in LL:
        if p.is_empty: continue
        mat, tint = style(l); lw = LOW(l); ra = lin(tint) if isinstance(tint, str) else tint; kind = 11 if l['kind'] == 'water' else 0; p = p.difference(RAMP) if p.intersects(RAMP) else p; x0, z0, x1, z1 = p.bounds
        for ti in range(int((x0 - X0) // TS), int((x1 - X0) // TS) + 1):
            for tj in range(int((z0 - Z0) // TS), int((z1 - Z0) // TS) + 1):
                tx, tz = X0 + ti * TS, Z0 + tj * TS; q = p.intersection(sbox(tx, tz, tx + TS, tz + TS))
                if q.area < .02: continue
                a0, b0, a1, b1 = q.bounds; gi, gj = np.arange(math.floor((a0 - tx) / c), math.ceil((a1 - tx) / c)), np.arange(math.floor((b0 - tz) / c), math.ceil((b1 - tz) / c)); I, J = (a.ravel() for a in np.meshgrid(gi, gj)); B = shapely.box(tx + I * c, tz + J * c, tx + I * c + c, tz + J * c + c); m = tiles.setdefault((ti, tj), Mesh())
                for g in shapely.get_parts(shapely.intersection(q, B)):
                    if g.geom_type != 'Polygon' or g.area < .02: continue
                    rs = [np.array(g.exterior.coords)[:-1]] + [np.array(h.coords)[:-1] for h in g.interiors]; V = np.vstack(rs); F = earcut.triangulate_float64(V, np.cumsum([len(r) for r in rs]).astype('u4')).reshape(-1, 3).astype('i8')
                    if not len(F): continue
                    y = T(V[:, 0], V[:, 1]) + (0 if lw else SO(V[:, 0], V[:, 1])); e = 2.; n = np.stack([Tb(V[:, 0] - e, V[:, 1]) - Tb(V[:, 0] + e, V[:, 1]), np.full(len(V), 2 * e), Tb(V[:, 0], V[:, 1] - e) - Tb(V[:, 0], V[:, 1] + e)], 1); P = np.stack([V[:, 0], y, V[:, 1]], 1); f = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])[:, 1]; F[f < 0] = F[f < 0][:, ::-1]; m.add(P, n, V, F, mat, tint=ra, kind=kind)
        if lw: continue
        for g in getattr(p, 'geoms', [p]):
            if g.geom_type != 'Polygon': continue
            for r in [g.exterior, *g.interiors]:
                q = np.array(r.coords); sg = 1 if r.is_ccw else -1
                for a, b in zip(q[:-1], q[1:]):
                    d = np.hypot(*(b - a))
                    if d < .4: continue
                    nn = np.array([b[1] - a[1], a[0] - b[0]]) / d; mid = (a + b) / 2
                    if not lo(*(mid + nn * .5)): nn = -nn
                    if not lo(*(mid + nn * .5)) or lo(*(mid - nn * .5)) or RAMP.contains(Point(*mid)): continue
                    k = max(1, int(d / 9)); t_ = tiles.get((int((mid[0] - X0) // TS), int((mid[1] - Z0) // TS)))
                    if t_ is None: continue
                    for i in range(k):
                        u, v = a + (b - a) * i / k, a + (b - a) * (i + 1) / k; yu, yv = float(T(*u)), float(T(*v)); F = [[u[0], yu - .1, u[1]], [v[0], yv - .1, v[1]], [v[0], yv + float(SO(*v)), v[1]], [u[0], yu + float(SO(*u)), u[1]]]; f = np.cross(np.subtract(F[1], F[0]), np.subtract(F[2], F[0])); ok = f[0] * nn[0] + f[2] * nn[1] > 0; t_.add(F, [[nn[0], .4, nn[1]]] * 4, [[0, 0]] * 4, [[0, 1, 2], [0, 2, 3]] if ok else [[0, 2, 1], [0, 3, 2]], 'concrete_smooth', tint='#c9c5bc')
    print('distant ground', sum(map(tris, tiles.values())), flush=True); return tiles
def resample(p, d):
    p = np.asarray(p, 'f8'); s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))]); n = max(1, round(s[-1] / d)); t = np.linspace(0, s[-1], n + 1); return np.stack([np.interp(t, s, p[:, k]) for k in range(p.shape[1])], 1)
def kerbs(tiles, OF, low):
    r = np.random.default_rng(5); SO = lambda x, z: bil(OF, x, z, G, .5); n = 0
    lo = lambda x, z: low[np.clip(((z - Z0) * G).astype(int), 0, NZ - 1), np.clip(((x - X0) * G).astype(int), 0, NX - 1)]
    edge = LOWU.boundary.difference(unary_union([Polygon(b['ring']).buffer(.12) for b in json.load(open(WD + 'buildings.json'))] + [sbox(X0 - 9, Z0 - 9, X0 + .5, Z0 + 2000), sbox(X0 - 9, Z0 - 9, X0 + 2000, Z0 + .5), sbox(X0 - 9, Z0 + NZM - .5, X0 + 2000, Z0 + NZM + 9), sbox(X0 + NXM - .5, Z0 - 9, X0 + NXM + 9, Z0 + 2000)])); edge = shapely.line_merge(edge)
    KB = unary_union([LineString(k['pts']).buffer(1.0) for k in R['kerbs'] if len(k['pts']) > 1]); shapely.prepare(KB); print('kerb length', round(edge.length))
    RD = unary_union([Polygon(l['ring'], [h for h in (l.get('holes') or []) if len(h) > 3]).buffer(0) for l in LC if l['kind'] == 'asphalt' and l.get('sub') in ('road', 'service', 'parking')]).buffer(.4); shapely.prepare(RD)
    for g in getattr(edge, 'geoms', [edge]):
        p = np.array(g.coords)
        if g.length < .2: continue
        core = np.any((np.abs(p[:, 0]) < 270) & (np.abs(p[:, 1]) < 220)); q = np.array(g.simplify(.05 if core else .2).coords); s_ = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))]); mx = 3.0 if core else 12.0; t = [0.]
        for a, b in zip(s_[:-1], s_[1:]): k_ = max(1, int(np.ceil((b - a) / mx))); t += list(a + (b - a) * np.arange(1, k_ + 1) / k_)
        real = core or KB.contains(Point(*q[len(q) // 2])); q = np.stack([np.interp(t, s_, q[:, 0]), np.interp(t, s_, q[:, 1])], 1); d = np.gradient(q, axis=0); d /= np.hypot(*d.T)[:, None] + 1e-9; nr = np.stack([-d[:, 1], d[:, 0]], 1); a = lo(*(q + nr * .3).T).mean(); b = lo(*(q - nr * .3).T).mean(); nr = nr * (-1 if a > b else 1); wid = .15
        for i in range(len(q) - 1):
            A, B = q[i], q[i + 1]; L_ = np.hypot(*(B - A)); 
            if L_ < .02: continue
            c = (A + B) / 2; t = tiles.get((int((c[0] - X0) // TS), int((c[1] - Z0) // TS))); 
            if t is None or RAMP.contains(Point(*c)): continue
            flush = not RD.contains(Point(*c))  # courts and park paths lie level with the lawn: no stone, only the edge of the surface
            g = 0; u = (B - A) / L_; nA, nB = nr[i], nr[i + 1]; A2, B2 = A + u * g, B - u * g; wd = .06 if flush else .15; e = .018; tone = lin('#b3afa6') * (.86 + .2 * r.random()); hh = []
            for P_, nq in ((A2, nA), (B2, nB)): yy = float(T(*P_)); h = max(float(SO(*(P_ + nq * .3))), .006); hh.append((yy, yy + h))
            N_ = np.array([nr[i][0], 0, nr[i][1]]); pr = [(-.0, -.12, -N_), (-.0, None, -N_), (e, 0, np.array([0, 1, 0]) * .7 - N_ * .7), (wd, 0, np.array([0, 1., 0]))]
            V, NN, U = [], [], []; l = i * 1.0
            for (P_, (yl, yh), s, nq) in ((A2, hh[0], 0, nA), (B2, hh[1], L_, nB)):
                e2 = min(e, (yh - yl) * .6)
                for off, y, nn in ((0, yl - .12, -N_), (0, yh + .004 - e2, -N_), (e2, yh + .004, [0, 1, 0]), (wd, yh + .004, [0, 1, 0]), (wd, yh - .05, [0, 1, 0])): w = P_ + nq * off; V.append([w[0], y, w[1]]); NN.append(nn); U.append([l * 1.3 + s, off + y * 1.0])
            F = []
            for j in (0, 1, 2) if core else (0, 2) if real else (0,): F += [[j, j + 1, j + 6], [j, j + 6, j + 5]]
            V = np.array(V); F = np.array(F); f = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); 
            if (f * np.array(NN)[F[:, 0]]).sum() < 0: F = F[:, ::-1]
            t.add(V, NN, U, F, 'washed_concrete' if flush else 'concrete_smooth', tint=TT('#736e65', 'washed_concrete') if flush else tone); n += 8
    print('kerbs', n)
def strip(m, pts, w, y, mat, tint, kind=0, p1=0, seg=1.0, lift=.012, u0=0):
    q = resample(pts, seg); d = np.gradient(q, axis=0); d /= np.hypot(*d.T)[:, None] + 1e-9; n = np.stack([-d[:, 1], d[:, 0]], 1) * w / 2; a, b = q + n, q - n; k = len(q); V = np.concatenate([a, b]); Y = y(V[:, 0], V[:, 1]) + lift; l = u0 + np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))]); U = np.concatenate([np.stack([np.zeros(k), l], 1), np.stack([np.full(k, w), l], 1)]); P = np.stack([V[:, 0], Y, V[:, 1]], 1); F = []
    for i in range(k - 1): F += [[i, i + 1, k + i + 1], [i, k + i + 1, k + i]]
    F = np.array(F); f = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])[:, 1]; F[f < 0] = F[f < 0][:, ::-1]; m.add(P, [[0, 1, 0]] * len(P), U, F, mat, tint=tint, kind=kind, p1=p1)
YELP = '#d9b93a'; YEL, WHI, BLU, RED = '#f2b61c', '#eeeeea', '#2f6fb5', '#c4473a'
def markings(OF, low):
    """Decals, one mesh per 256 m tile. kind WORN: abrasion by noise and by the grime map."""
    D = {}; r = np.random.default_rng(3); S = lambda x, z: T(x, z); SH = lambda x, z: T(x, z) + np.where(low[np.clip(((np.asarray(z) - Z0) * G).astype(int), 0, NZ - 1), np.clip(((np.asarray(x) - X0) * G).astype(int), 0, NX - 1)] > 0, 0, bil(OF, x, z, G, .5))
    def dm(p): return D.setdefault((int((p[0] - X0) // 256), int((p[1] - Z0) // 256)), Mesh())
    def line(pts, w, col, wear=90, **k): pts = np.array(pts, 'f8'); strip(dm(pts.mean(0)), pts, w, S, 'paint', col, WORN, wear, **k)
    def dash(pts, w, on, off, col, wear=100):
        q = np.array(pts, 'f8'); s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))]); at = lambda t: np.stack([np.interp(t, s, q[:, 0]), np.interp(t, s, q[:, 1])], -1); t = off / 2
        while t + on < s[-1]: line(at(np.linspace(t, t + on, max(2, int(on) + 1))), w, col, wear); t += on + off
    cross = []
    for c in R['crossings']:
        if not c.get('marked'): continue
        a, b = np.array(c['pts'][0])[[0, 2]], np.array(c['pts'][-1])[[0, 2]]; d = b - a; L_ = np.hypot(*d); d /= L_; n = np.array([-d[1], d[0]]); k = int((L_ - .3) // 1.0); w = max(3.0, min(4.0, c.get('width', 3.5))); o = (L_ - (k - .5)) / 2 if k else 0; cross.append(LineString([a, b]).buffer(w / 2 + 1))
        for i in range(k): m = a + d * (o + i + .25); line([m - n * w / 2, m + n * w / 2], .5, YEL, 70 + int(r.integers(50)))
    cu = unary_union(cross) if cross else Polygon(); junc = []
    for rd in R['roads']:
        if rd['class'] in ('tertiary', 'residential', 'secondary', 'primary', 'unclassified'): junc.append((rd['id'], LineString([(p[0], p[2]) for p in rd['pts']]), rd))
    for i, l, rd in junc:
        if rd['class'] == 'residential' or rd['width'] < 5.4 or rd.get('tunnel') or rd.get('bridge') and False or rd['oneway']: continue
        others = unary_union([o.buffer(w_['width'] / 2 + 1.5) for j, o, w_ in junc if j != i and o.distance(l) < 3 and (w_.get('name') != rd.get('name'))] + [cu]); q = l.difference(others)
        for s in getattr(q, 'geoms', [q]):
            if s.length > 7: dash(np.array(s.coords), .15, 3, 6, WHI, 110)
    for ln in R['lanes']:
        p = np.array(ln['pts'])[:, [0, 2]]
        if ln.get('yield') == 'giveway' and not ln.get('junction'):
            s = ln.get('signalS'); q = LineString(p); s = q.length - .3 if s is None else s; e = np.array(q.interpolate(s).coords[0]); f = np.array(q.interpolate(max(0, s - 1)).coords[0]); d = e - f
            if np.hypot(*d) < .2: continue
            d /= np.hypot(*d); n = np.array([-d[1], d[0]]); w = ln['width']; k = max(3, int(w / .75))
            for i in range(k):  # shark teeth point towards the arriving driver
                c = e + n * (-w / 2 + (i + .5) * w / k); tri = np.array([c + n * .25, c - n * .25, c - d * .7]); m = dm(c); P = np.stack([tri[:, 0], S(tri[:, 0], tri[:, 1]) + .012, tri[:, 1]], 1); F = np.array([[0, 1, 2]]); f_ = np.cross(P[1] - P[0], P[2] - P[0])[1]; m.add(P, [[0, 1, 0]] * 3, tri, F if f_ > 0 else F[:, ::-1], 'paint', tint=WHI, kind=WORN, p1=90)
        if ln.get('yield') == 'signal' and ln.get('signalS') is not None:
            q = LineString(p); s = ln['signalS']; e = np.array(q.interpolate(s).coords[0]); f = np.array(q.interpolate(max(0, s - 1)).coords[0]); d = (e - f) / (np.hypot(*(e - f)) + 1e-9); n = np.array([-d[1], d[0]]); line([e - n * ln['width'] / 2, e + n * ln['width'] / 2], .5, WHI, 80)
    # parking bays: colour read from the aerial photo
    im = Image.open(ROOT + '/test-out/city/core.jpg'); O = np.asarray(im).astype('f4'); cols = {}
    skip = set(); seen = []
    for i, b in enumerate(R['parking']):
        h = b['heading']; f = np.array([math.sin(h), math.cos(h)]); s = np.array([f[1], -f[0]]); c = np.array([b['x'], b['z']]); L_, W_ = b['len'] / 2, b['wid'] / 2; 
        if Polygon([c + s * W_ + f * L_, c - s * W_ + f * L_, c - s * W_ - f * L_, c + s * W_ - f * L_]).intersects(unary_union([RAMP, APRON])): continue
        side = [(c + s * W_ - f * L_, c + s * W_ + f * L_), (c - s * W_ - f * L_, c - s * W_ + f * L_)]; ends = [(side[0][1], side[1][1])]
        v = {'y': 0, 'b': 0, 'r': 0}
        if abs(c[0]) < 245 and abs(c[1]) < 195:
            for a, e in side:
                for t in np.linspace(.05, .95, 24):
                    for o in (-.3, -.15, 0, .15, .3): p = a + (e - a) * t + s * o; q = O[int((p[1] + 200) * 10.24), int((p[0] + 250) * 10.24)]; v['y'] += q[0] - q[2] > 45 and q[1] - q[2] > 25; v['b'] += q[2] - q[0] > 38 and q[2] > 90; v['r'] += q[0] - q[1] > 45 and q[0] - q[2] > 30
            cl = max(v, key=v.get); col = {'y': YEL, 'b': BLU, 'r': RED}[cl] if v[cl] > 7 else WHI
            if b['kind'] != 'parallel' and col != BLU: col = YELP
        else: col = YELP if b['kind'] == 'perpendicular' else BLU
        cols[col] = cols.get(col, 0) + 1
        for a, e in side + (ends if b['kind'] == 'parallel' else []):
            mid = (a + e) / 2
            if any(abs(mid[0] - q[0]) + abs(mid[1] - q[1]) < .5 for q in seen[-60:]): continue
            seen.append(mid); line([a, e], .12, col, 130)
    print('bays', cols)
    for s in R['stops']:  # yellow zigzag at bus stops
        if s['mode'] != 'bus' or 'heading' not in s or not s.get('platform'): continue
        h = s['heading']; f = np.array([math.sin(h), math.cos(h)]); n = np.array([-f[1], f[0]]); q = Point(s['x'], s['z']); i, l, rd = min(junc, key=lambda a: a[1].distance(q)); c = np.array(l.interpolate(l.project(q)).coords[0])
        if l.distance(q) > 9 or 90 < q.x < 165 and -145 < q.y < -112: continue
        c = c + n * (rd['width'] / 2 - 1.0)  # along the right hand edge, 6.08
        for k in range(-3, 3): a = c + f * k * 2.4; line([a - n * .6, a + f * 1.2 + n * .6], .12, YEL, 90); line([a + f * 1.2 + n * .6, a + f * 2.4 - n * .6], .12, YEL, 90)
    # square: narrow bands in the setts, 4.75 m apart, grey and red in turn
    def flat(pts, w, col, mat='paint', kind=WORN, wear=60, lift=.012): pts = np.array(pts, 'f8'); strip(dm(pts.mean(0)), pts, w, SH, mat, col, kind, wear, seg=2.0, lift=lift)
    sq_ = unary_union([Polygon(l['ring'], [h for h in (l.get('holes') or []) if len(h) > 3]).buffer(0) for l in LC if l['kind'] == 'cobble' and l.get('sub') == 'plaza' and l['ring'][0][0] < 300]).buffer(.02).difference(Point(225.6, -7.4).buffer(5.3)); d = np.array([5., 25.5]) / np.hypot(5, 25.5); n = np.array([d[1], -d[0]])
    for k in range(-3, 7):
        o = np.array([205.8, -24.]) + n * 4.75 * k; q = LineString([o - d * 30, o + d * 60]).intersection(sq_)
        for g in getattr(q, 'geoms', [q]):
            if g.length > 1: flat(g.coords, .25, TT('#5c4a43' if k % 2 == 0 else '#5a5b5e', 'concrete_smooth'), 'concrete_smooth', 0, 0, .006)
    # tram stop: white platform edges, chequered strips at the ramps, pale green cycle strips
    rail = unary_union([Polygon(l['ring'], [h for h in (l.get('holes') or []) if len(h) > 3]).buffer(0) for l in LC if l['kind'] == 'rail' and l.get('sub') == 'tram']); BX = sbox(99, -140, 156, -118)
    for l in LC:
        if l['kind'] != 'concrete' or l.get('sub') != 'platform' or not Polygon(l['ring']).buffer(0).intersects(BX): continue
        e = Polygon(l['ring']).buffer(0).buffer(-.2).boundary.intersection(rail.buffer(.75)).simplify(.1); e = shapely.line_merge(e)
        for g in getattr(e, 'geoms', [e]):
            if g.length > 2: flat(g.coords, .3, '#f1f1ec', wear=35)
    for cx, cz in ((96.6, -127.2), (156., -120.1)):
        for i in range(9):
            for j in range(2):
                if (i + j) % 2 == 0: x, z = cx + (j - .5) * .5, cz + i * .5; flat([(x, z), (x, z + .5)], .5, '#efefe9', wear=50)
    for a, b in (((78, -130.6), (96, -128.5)), ((157, -121.2), (176, -119.0))): flat([a, b], 1.8, '#a7b9a6', wear=90, lift=.008)
    # repair patches and service trenches
    for i, l, rd in [(x['id'], LineString([(p[0], p[2]) for p in x['pts']]), x) for x in R['roads'] if x.get('surface', 'asphalt') in ('asphalt', None)]:
        if rd.get('tunnel') or l.length < 12: continue
        for k in range(int(l.length / 26 + r.random())):
            s = r.uniform(3, l.length - 3); a = np.array(l.interpolate(s).coords[0]); b = np.array(l.interpolate(s + 1).coords[0]); d = (b - a) / (np.hypot(*(b - a)) + 1e-9); n = np.array([-d[1], d[0]]); w = rd['width']; typ = r.random(); tint = r.choice(['#8f8f92', '#b4b3b2', '#77777b', '#a19f9c'])
            if typ < .45: c = a + n * r.uniform(-w * .3, w * .3); L_, B_ = r.uniform(1.2, 4.5), r.uniform(.7, 1.6); pts = [c - d * L_ / 2, c + d * L_ / 2]
            elif typ < .7: pts = [a - n * (w / 2 - .1), a + n * (w / 2 - .1)]; B_ = r.uniform(.5, .9)
            else: e = np.array(l.interpolate(min(l.length, s + r.uniform(8, 22))).coords[0]); o = n * r.uniform(-w * .33, w * .33); pts = [a + o, e + o]; B_ = .55
            m = dm(np.mean(pts, 0)); strip(m, pts, B_, S, 'asphalt', tint, 0, 0, lift=.005); e_ = np.array(pts[1]) - pts[0]; e_ /= np.hypot(*e_); q = np.array([-e_[1], e_[0]]) * B_ / 2
            for sg in (1, -1): strip(m, [pts[0] + q * sg, pts[1] + q * sg], .035, S, 'rubber', '#262524', 0, 0, lift=.007)
    return D, [c for c in cross]
def grime(low, bm):
    """R wheel wear, G edge dirt and moisture, B leaf litter under trees; 0.5 m."""
    S_ = 2; w, h = NXM * S_, NZM * S_; A = np.zeros((h, w), 'f4'); p2 = lambda c: np.round((np.asarray(c) - (X0, Z0)) * S_ * 16).astype('i4')
    for l in R['lanes']:
        p = np.array(l['pts'])[:, [0, 2]]
        if len(p) < 2: continue
        d = np.gradient(p, axis=0); d /= np.hypot(*d.T)[:, None] + 1e-9; n = np.stack([-d[:, 1], d[:, 0]], 1)
        for o in (-.78, .78): t = np.zeros_like(A); cv2.polylines(A, [p2(p + n * o)[:, None]], False, 1.0, 1, cv2.LINE_AA, 4)
    A = cv2.GaussianBlur(A, (0, 0), .8); A = np.clip(A / .55, 0, 1); lw = cv2.resize(low, (w, h), interpolation=cv2.INTER_AREA).astype('f4'); lw = lw > .5; d = np.where(lw, ndi.distance_transform_edt(lw), 0) / S_; db = ndi.distance_transform_edt(~(cv2.resize(bm, (w, h), interpolation=cv2.INTER_NEAREST) > 0)) / S_; E = np.where(lw, np.exp(-d / .6), 0) * .9 + np.exp(-db / .7) * .6
    L_ = np.zeros((h, w), 'f4')
    for t in json.load(open(WD + 'trees.json')):
        if not (X0 < t['x'] < X0 + NXM and Z0 < t['z'] < Z0 + NZM): continue
        cv2.circle(L_, tuple(int(v) for v in p2([[t['x'], t['z']]])[0]), int(t['crownR'] * S_ * 16), 1.0, -1, cv2.LINE_AA, 4)
    L_ = cv2.GaussianBlur(L_, (0, 0), 3); im = np.stack([L_, np.clip(E, 0, 1), A], -1); cv2.imwrite(ROOT + '/public/textures/grime.jpg', (im * 255).astype('u1'), [cv2.IMWRITE_JPEG_QUALITY, 80])
def tracks():
    """Rails: tram metre gauge embedded in grass, mainline on ballast with sleepers (placed as instances)."""
    D = {}; sl = []
    def rail(pts, side, prof, tint):
        q = resample(pts, 3.0); d = np.gradient(q[:, [0, 2]], axis=0); d /= np.hypot(*d.T)[:, None] + 1e-9; n = np.stack([-d[:, 1], d[:, 0]], 1); P = np.stack([q[:, 0] + n[:, 0] * side, q[:, 1], q[:, 2] + n[:, 1] * side], 1)
        for i in range(0, len(P) - 1, 24):
            s = P[i:i + 25]; m = D.setdefault((int((s[0][0] - X0) // 256), int((s[0][2] - Z0) // 256)), Mesh()); m.sweep(s, prof, 'metal', cap=False, smooth=False, tint=tint)
    V = lambda h: [[-.035, h - .09], [.035, h - .09], [.035, h - .012], [.026, h], [-.026, h], [-.035, h - .012]]
    for t in R['tram']:
        if t['id'] in ('tram8a', 'tram8b'):
            p = np.array(t['pts']); p[:, 1] = T(p[:, 0], p[:, 2]); [rail(p, s, V(.045), '#8b8d90') for s in (-.535, .535)]
            for s in (-.535, .535):  # concrete bed strips beside the rails
                d = np.gradient(p[:, [0, 2]], axis=0); d /= np.hypot(*d.T)[:, None] + 1e-9; n = np.stack([-d[:, 1], d[:, 0]], 1); q = p[:, [0, 2]] + n * s
                for i in range(0, len(q) - 1, 20): c = q[i]; strip(D.setdefault((int((c[0] - X0) // 256), int((c[1] - Z0) // 256)), Mesh()), q[i:i + 21], .34, T, 'concrete_smooth', '#a5a197', seg=2.5, lift=.008)
    for t in R['rails']:
        p = np.array(t['pts'])
        if p[:, 1].min() < T(p[:, 0], p[:, 2]).min() - 3: continue
        p[:, 1] = T(p[:, 0], p[:, 2]); [rail(p, s, V(.2), '#7d756d') for s in (-.755, .755)]; q = resample(p, .6); d = np.gradient(q[:, [0, 2]], axis=0); sl += [[a[0], a[1], a[2], math.atan2(b[0], b[1])] for a, b in zip(q, d)]
    return D, sl
if __name__ == '__main__':
    t = time.time(); OF, low, bm = offsets(); print('offsets', round(time.time() - t, 1), flush=True); BP_ = ROOT + '/test-out/city/ground_base.pkl'
    if 'reuse' in sys.argv: tiles, LOWU = pickle.load(open(BP_, 'rb'))
    else: tiles = build_mesh(OF); pickle.dump((tiles, LOWU), open(BP_, 'wb'))
    LT = build_low(OF, low)
    kerbs(tiles, OF, low); D, cr = markings(OF, low); TR, sl = tracks(); 'grime' in sys.argv and grime(low, bm)
    np.save(ROOT + '/test-out/city/offs.npy', (OF * 1000).astype('i2')); pickle.dump((tiles, D, TR, sl, LT), open(ROOT + '/test-out/city/ground.pkl', 'wb')); print('decals', sum(map(tris, D.values())), 'tracks', sum(map(tris, TR.values())), 'sleepers', len(sl), round(time.time() - t, 1), 's')
