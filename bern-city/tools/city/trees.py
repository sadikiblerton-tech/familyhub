"""Trees, shrubs, hedges: branches as tubes, foliage as textured cards; far level as rendered sprites (public/textures/trees.webp).
Writes test-out/city/glb/veg.glb, public/models/props/{veg.bin,veg.json}, public/textures/ground.png."""
import json, math, os, sys, numpy as np, cv2
from PIL import Image
from kit import *
WD = ROOT + '/public/world/'
LEAF, EVER, SPRITE = 14, 15, 16; ATL = np.asarray(Image.open(ROOT + '/public/textures/leaves.webp')).astype('f4'); C = 512
# name: cell twig, cell mass, H, crown radius, crown base (share of H), widest point, top shape, branches, droop, colour
SP = {'linden': (0, 7, 11, 3.6, .28, .42, .9, 15, .05, '#ffffff'), 'maple': (1, 15, 12, 4.4, .28, .48, .8, 15, .0, '#ffffff'), 'birch': (2, 8, 13, 3.0, .24, .38, 1.1, 17, .45, '#ffffff'), 'beech': (11, 6, 13, 4.6, .26, .45, .7, 17, .02, '#ffffff'), 'poplar': (3, 12, 16, 1.7, .08, .40, 1.2, 22, -.9, '#ffffff'), 'spruce': (4, 4, 17, 3.1, .05, .06, 1.0, 0, .30, '#ffffff'), 'pine': (5, 5, 13, 3.3, .42, .62, .7, 13, .05, '#ffffff'), 'shrub': (11, 9, 1.6, 1.0, .0, .45, .6, 7, .0, '#ffffff'), 'hedge': (11, 6, 1, .5, 0, .5, 1, 0, 0, '#ffffff')}
def cellrect(c): return (c % 4) / 4 + .002, 1 - (c // 4 + 1) / 4 + .002, .246, .246
TWIN = {0: (0, 10), 4: (4, 13)}  # cells with a second drawing
def card(m, p, out, up, s, cell, cen, rad, ao, r, kind, bend=.18, asp=1.0, nb=.72):
    """Card whose stem end sits at p, growing along `up`, facing `out`; two triangles pairs folded along the middle."""
    cell = TWIN[cell][int(r.integers(2))] if cell in TWIN else cell; up = up / np.linalg.norm(up); x = np.cross(up, out); x /= np.linalg.norm(x) + 1e-9; n = np.cross(x, up); u, v, w, h = cellrect(cell); fl = r.random() < .5; P, N, U = [], [], []
    for iy in (0, 1):
        for ix in (0, .5, 1):
            q = p + x * (ix - .5) * s * asp + up * iy * s + n * ((-bend if ix != .5 else 0) + (-.12 if iy else 0)) * s * .5; e = (q - cen) / rad; e = e / (np.linalg.norm(e) + 1e-6); nn = e * nb + n * (1 - nb) * (1 if n @ e > 0 else -1); nn[1] += .12; P.append(q); N.append(nn / np.linalg.norm(nn)); U.append((u + w * (1 - ix if fl else ix), v + h * iy))
    a = [min(1, max(.25, ao(np.array(q)))) for q in P]; k = m.n; m.add(P, N, U, [[0, 1, 4], [0, 4, 3], [1, 2, 5], [1, 5, 4]], 'bark', kind=kind, p1=int(120 + 100 * r.random()), p2=int(r.integers(255)), tint=np.array([1, 1, 1]) * r.uniform(.86, 1.0)); m.C[-1][:, 3] = a
def profile(t, widest, top):
    """Relative crown radius at height share t of the crown."""
    return (max(0, t / widest) ** .55 if t < widest else max(0, 1 - ((t - widest) / (1 - widest)) ** (1.6 * top)) ** .62)
def tree(name, lod):
    cell, mass, H, R, b0, widest, top, nb, droop, _ = SP[name]; r = np.random.default_rng(abs(hash(name)) % 1000 if False else sum(map(ord, name))); m = Mesh(); ever = name in ('spruce', 'pine'); kind = EVER if ever else LEAF; yb = b0 * H; cen = np.array([0, yb + (H - yb) * .45, 0]); rad = np.array([R, (H - yb) * .55, R])
    def ao(q): e = (q - cen) / rad; d = np.linalg.norm(e); return .32 + .68 * min(1, d) ** 2 * (.72 + .28 * np.clip(e[1] + .6, 0, 1))
    tint = '#ffffff' if name != 'birch' else '#e9e6df'; bark = 'bark' if name != 'birch' else 'plaster'; r0 = {'shrub': .03, 'birch': .11, 'poplar': .2, 'spruce': .19}.get(name, .17); sway = lambda y: np.array([math.sin(y * .5 + 1) * .12, 0, math.cos(y * .43) * .12]) * (y / H) * (0 if name == 'spruce' else 1)
    pts = [np.array([0, y, 0]) + sway(y) for y in ([-.15, .25, *np.linspace(.9, H * .93, 7 if lod == 0 else 3)])]; rr = [r0 * 1.5, r0 * 1.12, *(r0 * np.linspace(1, .12, len(pts) - 2))]; ns = 9 if lod == 0 else 5
    def limb(pts, rad_, ns, mat=bark):
        P, N, U, I = [], [], [], []; pts = np.array(pts); d = np.gradient(pts, axis=0); L_ = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
        for i, (p, t, q) in enumerate(zip(pts, d, rad_)):
            t = t / np.linalg.norm(t); x = np.cross(t, [0, 0, 1] if abs(t[2]) < .9 else [1, 0, 0]); x /= np.linalg.norm(x); y = np.cross(t, x)
            for j in range(ns + 1): a = j / ns * 2 * math.pi; n = x * math.cos(a) + y * math.sin(a); P.append(p + n * q * (1 + .10 * math.sin(3 * a + i) if i < 2 and lod == 0 else 1)); N.append(n); U.append((a / (2 * math.pi) * max(.45, round(rad_[0] * 6.28 / .45) * .45), L_[i]))
            if i: a0 = (i - 1) * (ns + 1); [I.extend([[a0 + j, a0 + j + 1, a0 + ns + 2 + j], [a0 + j, a0 + ns + 2 + j, a0 + ns + 1 + j]]) for j in range(ns)]
        I = np.array(I); P = np.array(P); N = np.array(N); f = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); I = I if (f * N[I[:, 0]]).sum() > 0 else I[:, ::-1]; m.add(P, N, U, I, mat, tint=tint); m.C[-1][:, 3] = [ao(p) if p[1] > yb else .85 for p in P]
    if name != 'shrub': limb(pts, rr, ns)
    if name == 'spruce':
        tiers = 27 if lod == 0 else 17
        for i in range(tiers):
            t = i / (tiers - 1); y = H * (.07 + .88 * t ** .92); R_ = R * (1 - t) ** .85 * 1.0 + .25; k = (8 if lod == 0 else 6) if t < .7 else 5
            for j in range(k):
                a = j / k * 6.283 + i * 1.3 + r.uniform(-.2, .2); o = np.array([math.cos(a), 0, math.sin(a)]); L_ = R_ * r.uniform(.8, 1.12); up = o + np.array([0, r.uniform(-.95, -.35) + .7 * t, 0]); nrm = np.array([0, 1, 0]) + o * r.uniform(.3, .9); p0 = np.array([0, y, 0]) + o * .05
                if L_ < (1.3 if lod else .9): card(m, p0, nrm, up, L_, cell, cen, rad, ao, r, kind, bend=-.35, asp=(1.0 if lod == 0 else 1.5) if t < .85 else .8, nb=.45); continue
                ud = up / np.linalg.norm(up); sd = np.cross(ud, [0, 1, 0]); sd /= np.linalg.norm(sd); nq = max(2, int(L_ / .62)) if lod == 0 else 2; lod or limb([p0, p0 + ud * L_ * .5, p0 + ud * L_ * .92], [.035, .022, .008], 3)
                for q in range(nq):
                    f = (q + .6) / nq; s_ = (.95 - .30 * f) * (.8 + .1 * L_) * r.uniform(.85, 1.1) if lod == 0 else L_ * .62 * r.uniform(.9, 1.1)
                    for sg in ((1, -1) if q < nq - 1 else (0,)): d = ud * (.75 if sg else 1) + sd * sg * r.uniform(.6, .95) + np.array([0, r.uniform(-.35, .05), 0]); card(m, p0 + ud * L_ * (f * .92 - .12), nrm + r.normal(0, .18, 3), d, s_, cell, cen, rad, ao, r, kind, bend=-.3, asp=.9, nb=.5)
        card(m, np.array([0, H * .90, 0]), np.array([0, 0, 1.]), np.array([0, 1., 0]), H * .11, cell, cen, rad, ao, r, kind, asp=.5); card(m, np.array([0, H * .90, 0]), np.array([1., 0, 0]), np.array([0, 1., 0]), H * .11, cell, cen, rad, ao, r, kind, asp=.5); return m
    ga = 2.39996; cs = {'linden': 1.25, 'maple': 1.45, 'birch': 1.15, 'beech': 1.35, 'poplar': 1.05, 'pine': 1.15, 'shrub': .74}[name] * (1 if lod == 0 else 1.5)
    for i in range(nb):
        t = (i + .5) / nb; y0 = yb + (H * .92 - yb) * t * .86 if name != 'shrub' else .02; a = i * ga + r.uniform(-.3, .3); tc = np.clip(t + .12, 0, .98); rc = R * profile(tc, widest, top); o = np.array([math.cos(a), 0, math.sin(a)]); tip = np.array([0, yb + (H - yb) * tc, 0]) + o * rc * .88 + sway(y0); base = np.array([0, y0, 0]) + sway(y0)
        if name == 'shrub': tip = np.array([0, H * r.uniform(.5, .85), 0]) + o * R * r.uniform(.3, .75)
        if droop < 0: tip[1] = min(H * .96, y0 + rc * 2.2)
        mid = (base + tip) / 2 + np.array([0, (.10 if droop >= 0 else -.1) * rc, 0]); P = [(1 - s) ** 2 * base + 2 * s * (1 - s) * mid + s * s * tip for s in np.linspace(0, 1, 5 if lod == 0 else 3)]; w = r0 * .48 * (1 - t * .62)
        limb(P, np.linspace(w, w * .18, len(P)), 5 if lod == 0 else 3)
        if lod == 0 and name != 'shrub':
            for s in (.38, .52, .66, .8, .92):
                q = (1 - s) ** 2 * base + 2 * s * (1 - s) * mid + s * s * tip
                for sg in (1, -1): d = np.cross([0, 1, 0], o) * sg * .8 + o * .6 + np.array([0, .35 - droop, 0]); e = q + d / np.linalg.norm(d) * rc * .42 * r.uniform(.7, 1.1); limb([q, (q + e) / 2 + np.array([0, .06, 0]), e], [w * .35, w * .25, w * .1], 3)
    n = {'linden': 430, 'maple': 470, 'birch': 400, 'beech': 480, 'poplar': 330, 'pine': 330, 'shrub': 52}[name]; n = n if lod == 0 else int(n * .30)
    for i in range(n):  # cards fill the outer shell, denser on top
        t = (i + .5) / n; t = t ** .9; a = i * ga; rc = R * profile(t, widest, top); q = .60 + .42 * r.random() ** .6 if i % 6 else r.uniform(.15, .55); lump = 1 + .13 * math.sin(a * 3 + t * 9) + .09 * math.sin(a * 5 - t * 14); o = np.array([math.cos(a), 0, math.sin(a)]); p = np.array([0, yb + (H - yb) * t, 0]) + o * rc * q * lump * .86; e = (p - cen) / rad; e /= np.linalg.norm(e) + 1e-9
        if name == 'pine': up = np.array([0, .9, 0]) + o * .5
        else: up = e * .55 + np.array([0, .55 - droop * 1.9, 0]) + r.normal(0, .42, 3)
        out = e + r.normal(0, .8 if lod == 0 else .5, 3); s = cs * r.uniform(.7, 1.2); p = p - up / np.linalg.norm(up) * s * .45; p[1] = max(p[1], .02 if name == 'shrub' else yb + .30 * s * max(0, -up[1] / np.linalg.norm(up)) + .1); card(m, p, out, up, s, cell if lod == 0 or name in ('pine',) else mass, cen, rad, ao, r, kind, nb=.82 if lod == 0 else .93)
    return m
def hedge(lod):
    """One metre of clipped hedge, 1 m high and 0.8 m deep."""
    m = Mesh(); r = np.random.default_rng(3); m.box(-.5, 0, -.27, .5, .86, .27, 'soil', r=0, tint='#3c4a26', faces='yYzZ' if False else 'XxYzZ'); m.C = [np.concatenate([c[:, :3], np.full((len(c), 1), .5)], 1) for c in m.C]; k = 46 if lod == 0 else 12; cen, rad = np.array([0, .3, 0]), np.array([1.2, .6, .5]); ao = lambda q: .45 + .55 * min(1, max(q[1], 0) + .1)
    for i in range(k):
        f = i % 5; x = (i + .5) / k * 1.0 - .5 + r.uniform(-.1, .1); s = .40 if lod == 0 else .62
        if f < 2: p, o = np.array([x, r.uniform(.02, .68), .31]), np.array([0, .15, 1.])
        elif f < 4: p, o = np.array([x, r.uniform(.02, .68), -.31]), np.array([0, .15, -1.])
        else: p, o = np.array([x, .86, r.uniform(-.2, .2) - s / 2]), np.array([0, 1., .0])
        up = np.array([0, 1., 0]) + r.normal(0, .25, 3) if f < 4 else np.array([r.normal(0, .3), .05, 1.]); card(m, p, o + r.normal(0, .18, 3), up, s, 6, cen, rad, ao, r, LEAF, nb=.35)
    return m
def sprite(m, H, R, bare):
    """Orthographic picture of a model: cards composited back to front, ambient occlusion baked in."""
    S = 512; W = max(H * 1.04, R * 2.3); px = lambda p: np.stack([(p[:, 0] / W + .5) * S, S - 2 - p[:, 1] / W * S], 1); im = np.zeros((S, S, 4), 'f4'); P, N, U, Co, D, I = m.arrays(); T = P[I]; order = np.argsort(T[:, :, 2].mean(1)); bark = np.array([78, 68, 56], 'f4')
    for k in order:
        t = I[k]; q = px(P[t]).astype('f4'); x0, y0 = np.floor(q.min(0)).astype(int) - 1; x1, y1 = np.ceil(q.max(0)).astype(int) + 2; x0, y0, x1, y1 = max(0, x0), max(0, y0), min(S, x1), min(S, y1)
        if x1 <= x0 or y1 <= y0: continue
        o = np.array([x0, y0], 'f4'); mask = np.zeros((y1 - y0, x1 - x0), 'u1'); cv2.fillConvexPoly(mask, np.round((q - o) * 16).astype('i4'), 1, cv2.LINE_8, 4); sh = (Co[t, :3].mean() * Co[t, 3].mean()) ** .8
        if D[t[0], 1] in (LEAF, EVER):
            if bare and D[t[0], 1] == LEAF: continue
            uv = np.stack([U[t, 0] * C * 4, (1 - U[t, 1]) * C * 4], 1).astype('f4'); A = cv2.getAffineTransform(q - o, uv); a0 = uv.min(0).astype(int) - 2; sub = ATL[max(0, a0[1]):a0[1] + C + 6, max(0, a0[0]):a0[0] + C + 6]; A[:, 2] -= np.maximum(a0, 0); sub = cv2.resize(sub, None, fx=.25, fy=.25, interpolation=cv2.INTER_AREA); A *= .25; w = cv2.warpAffine(sub, A, (x1 - x0, y1 - y0), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP); al = np.clip((w[..., 3:] / 255 - .25) * 2, 0, 1) * mask[..., None]; c = w[..., :3] * sh
        else: al = mask[..., None].astype('f4'); c = np.broadcast_to(bark * (1.9 if m is not None and D[t[0], 0] == L['plaster'] else 1) * (.55 + .45 * sh), (*mask.shape, 3))
        r_ = im[y0:y1, x0:x1]; r_[..., :3] = r_[..., :3] * (1 - al) + c * al; r_[..., 3:] = r_[..., 3:] * (1 - al) + al
    return im, W
def main():
    nodes, info = [], {}; names = list(SP); atlas = np.zeros((2048, 2048, 4), 'u1')
    for i, n in enumerate(names):
        H, R = SP[n][2], SP[n][3]; l0, l1 = (hedge(0), hedge(1)) if n == 'hedge' else (tree(n, 0), tree(n, 1)); nodes += [(f'{n}@0', l0, None), (f'{n}@1', l1, None)]; info[n] = dict(H=H, R=R); print(n, tris(l0), tris(l1), flush=True)
        if n in ('hedge', 'shrub'): continue
        for j, bare in enumerate((False, True)):
            im, W = sprite(l0, H, R, bare); rgb, al = im[..., :3], im[..., 3:]; acc, w = rgb.copy(), al.copy()
            for s in (2, 8, 40): k = np.clip(1 - w, 0, 1); acc += cv2.GaussianBlur(rgb, (0, 0), s) * k; w += cv2.GaussianBlur(al, (0, 0), s)[..., None] * k
            y, x = i // 4 + 2 * j, i % 4; atlas[y * 512:(y + 1) * 512, x * 512:(x + 1) * 512] = np.concatenate([np.clip(acc / np.maximum(w, 1e-3), 0, 255), al * 255], -1).astype('u1')
        m = Mesh(); y, x = i // 4, i % 4; u, v = x / 4, 1 - (y + 1) / 4; q = [(-W / 2, 0, 0), (W / 2, 0, 0), (W / 2, W, 0), (-W / 2, W, 0)]; m.add(q, [[0, 0, 1]] * 4, [[u, v], [u + .25, v], [u + .25, v + .25], [u, v + .25]], [[0, 1, 2], [0, 2, 3]], 'bark', kind=SPRITE, p1=int(SP[n][4] * 200), p2=int(n in ('spruce', 'pine'))); nodes.append((f'{n}@2', m, None))
    Image.fromarray(atlas).save(ROOT + '/public/textures/trees.webp', quality=82, exact=True, method=5); b = atlas[..., :3] * (atlas[..., 3:] / 255.) + 225 * (1 - atlas[..., 3:] / 255.); Image.fromarray(b.astype('u1')).resize((1300, 1300)).save(ROOT + '/test-out/city/trees.jpg'); os.makedirs(ROOT + '/test-out/city/glb', exist_ok=True); write_glb(ROOT + '/test-out/city/glb/veg.glb', nodes)
def place():
    import ground as GR; from shapely.geometry import Polygon, Point; import shapely; OF = np.load(ROOT + '/test-out/city/offs.npy').astype('f4') / 1000; GY = lambda x, z: float(GR.T(x, z)) + float(GR.bil(OF, x, z, GR.G, .5)); r = np.random.default_rng(9); PL = {n: [] for n in SP}; BP = [Polygon(b['ring']).buffer(0) for b in json.load(open(WD + 'buildings.json'))]; BT = shapely.STRtree(BP); low = GR.raster([l for l in GR.LC if GR.LOW(l)], 1)
    def add(n, x, z, H, R, ry=None, sz=None): k = SP[n]; t = r.uniform(.82, 1.12); y = r.uniform(-.08, .1); PL[n].append([x, GY(x, z), z, r.uniform(0, 6.28) if ry is None else ry, R / k[3], H / k[2], r.random(), 0, 0, 0, t * (1 + y), t, t * (1 - y)])
    for t in json.load(open(WD + 'trees.json')):
        k = t['kind']; h, cr = t['h'], t['crownR']; q = (t['x'] * .731 + t['z'] * .417) % 1; n = 'poplar' if k == 'columnar' else ('spruce' if h / max(cr, .5) > 2.9 or q < .6 else 'pine') if k == 'conifer' else ('shrub' if h < 3 else 'birch' if h / max(cr, .5) > 4.2 or q < .14 else 'linden' if q < .45 else 'maple' if q < .74 else 'beech'); cr = np.clip(cr, h * .11, h * .46)
        if len(BT.query(Point(t['x'], t['z']).buffer(.35), 'intersects')) or GR.NOGO.contains(Point(t['x'], t['z'])): continue
        add(n, t['x'], t['z'], h, cr)
    for l in GR.LC:  # planted beds
        if l['kind'] != 'bed': continue
        p = Polygon(l['ring'], [h for h in (l.get('holes') or []) if len(h) > 3]).buffer(-.35); 
        if p.is_empty: continue
        x0, z0, x1, z1 = p.bounds; core = abs(x0) < 280 and abs(z0) < 230
        for _ in range(int(min(400, p.area * (.7 if core else .16)))):
            x, z = r.uniform(x0, x1) if x1 > x0 else x0, r.uniform(z0, z1)
            if p.contains(Point(x, z)) and not len(BT.query(Point(x, z).buffer(.3), 'intersects')): h = r.uniform(.5, 1.5); add('shrub', x, z, h, h * r.uniform(.55, .8))
    # foundation planting along the slabs and towers on the lawn side, hedges round the private gardens of the row houses
    B = json.load(open(WD + 'buildings.json')); isl = lambda x, z: low[int(np.clip((z - GR.Z0) * 4, 0, GR.NZ - 1)), int(np.clip((x - GR.X0) * 4, 0, GR.NX - 1))] > 0; grass = GR.raster([l for l in GR.LC if l['kind'] == 'grass'], 1); isg = lambda x, z: grass[int(np.clip((z - GR.Z0) * 4, 0, GR.NZ - 1)), int(np.clip((x - GR.X0) * 4, 0, GR.NX - 1))] > 0
    for b in B:
        if not b['core'] or b['kind'] in ('garage', 'other'): continue
        c = np.array(b['ring'] + [b['ring'][0]])
        for a, e in zip(c[:-1], c[1:]):
            d = e - a; L_ = np.hypot(*d)
            if L_ < 6: continue
            d /= L_; n = np.array([d[1], -d[0]]); n = n if not Polygon(b['ring']).contains(Point((a + e) / 2 + n * .5)) else -n; s = r.uniform(1, 9)
            while s < L_ - 1.5:
                for g in range(int(r.integers(2, 7))):
                    p = a + d * (s + g * .85) + n * r.uniform(.8, 1.3)
                    if s + g * .85 < L_ - 1 and isg(*p) and not len(BT.query(Point(p).buffer(.35), 'intersects')): h = r.uniform(.6, 1.35); add('shrub', *p, h, h * r.uniform(.55, .75))
                s += r.uniform(9, 24)
    F = json.load(open(WD + 'furniture.json'))
    for l in F['lines']:
        if l['kind'] != 'hedge': continue
        q = GR.resample(np.array(l['pts'])[:, [0, 2]], .95)
        for a, e in zip(q[:-1], q[1:]): c = (a + e) / 2; d = e - a; PL['hedge'].append([c[0], GY(*c), c[1], math.atan2(-d[1], d[0]), 1, (l.get('h') or 1.3), r.random(), 0, 0, 0, 1, 1, 1])
    for b in B:  # gardens of row houses
        if b['kind'] != 'row' or not (-420 < b['ring'][0][0] < 420): continue
        p = Polygon(b['ring']); rc = np.array(p.minimum_rotated_rectangle.exterior.coords); a, e, f = rc[0], rc[1], rc[2]; d1, d2 = e - a, f - e
        if np.hypot(*d1) < np.hypot(*d2): a, e, d1 = e, f, d2
        n = np.array([d1[1], -d1[0]]) / np.hypot(*d1); cen = np.array(p.centroid.coords[0]); w = min(np.hypot(*(rc[1] - rc[0])), np.hypot(*(rc[2] - rc[1]))); n = n if n[1] > 0 else -n; A, E = cen - d1 / 2 + n * (w / 2 + 7), cen + d1 / 2 + n * (w / 2 + 7); q = GR.resample(np.array([A - n * 6, A, E, E - n * 6]), .95); 
        for a, e in zip(q[:-1], q[1:]):
            c = (a + e) / 2; d = e - a
            if isg(*c) and not isl(*c) and not len(BT.query(Point(c).buffer(.5), 'intersects')): PL['hedge'].append([c[0], GY(*c), c[1], math.atan2(-d[1], d[0]), 1, 1.25, r.random(), 0, 0, 0, 1, 1, 1])
    for k_, v_ in PL.items(): PL[k_] = [a for a in v_ if not GR.NOGO.buffer(.5).contains(Point(a[0], a[2]))]
    import far as FA
    for x, y, z in zip(*FA.belt()):
        n = ('beech', 'spruce', 'maple', 'linden')[int(r.integers(4))]; h = r.uniform(16, 27); k = SP[n]; PL[n].append([x, y - .5, z, 0, h * r.uniform(.24, .34) / k[3] if n != 'spruce' else h * .2 / k[3], h / k[2], r.random(), 0, 0, 0, *([r.uniform(.72, 1.0)] * 3)])
    o = 0; head, buf = [], []
    for n, v in PL.items():
        if not v: continue
        a = np.array(v, '<f4'); buf.append(a); head.append([n, o, len(a), 2 if n in ('hedge', 'shrub') else 3]); o += len(a)
    np.concatenate(buf).tofile(ROOT + '/public/models/props/veg.bin'); json.dump(dict(sets=head), open(ROOT + '/public/models/props/veg.json', 'w')); print(head)
    # R lawn density, G ground offset in half millimetres; 0.5 m
    gr = cv2.resize(grass * 255, (2200, 2000), interpolation=cv2.INTER_AREA); raised = np.where(GR.raster([l for l in GR.LC if GR.LOW(l)], 1) > 0, 0, OF); of = np.clip(cv2.resize(raised.astype('f4'), (2200, 2000), interpolation=cv2.INTER_NEAREST) * 2000, 0, 255).astype('u1'); bm = GR.raster([dict(ring=b['ring']) for b in B], 255); bm = cv2.resize(bm, (2200, 2000), interpolation=cv2.INTER_AREA); Image.fromarray(np.stack([gr, of, bm], -1)).save(ROOT + '/public/textures/ground.png', optimize=True)
if __name__ == '__main__':
    if 'place' not in sys.argv: main()
    if 'model' not in sys.argv: place()
