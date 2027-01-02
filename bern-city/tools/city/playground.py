"""The playground between the slab blocks, traced from the SWISSIMAGE aerial photo (10 cm): poured light surface with a curved outline,
paved yard, sand corner, low terracotta walls with round holes (colour and shape after the photograph, see docs/REFERENZ_ORT.md), rope structure, trampolines, train, tables. Heights are not in the survey data and are estimated."""
import json, math, numpy as np
from shapely.geometry import Polygon, LineString, Point
from shapely.ops import unary_union
from kit import *
import modules as MD
PX = lambda l: np.array(l, 'f8') / 16 + (95, -85)          # pixels of the traced crop, 16 per metre, to world x, z
def curve(p, closed=True, n=6):
    """Catmull-Rom through the traced points."""
    p = np.asarray(p, 'f8'); k = len(p); out = []
    for i in range(k if closed else k - 1):
        g = (lambda j: p[j % k]) if closed else (lambda j: p[min(max(j, 0), k - 1)]); a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2)
        for t in np.arange(n) / n: out.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    if not closed: out.append(p[-1])
    return np.array(out)
NORTH = PX([(265, 405), (255, 360), (258, 315), (275, 275), (310, 245), (355, 222), (400, 212), (440, 209), (480, 215), (520, 235), (560, 260), (600, 280), (640, 296), (690, 306), (740, 306), (790, 298), (840, 288), (890, 286), (930, 298), (950, 325), (962, 360), (962, 395), (953, 418)])
SOUTH = PX([(940, 440), (925, 465), (912, 476), (880, 482), (840, 494), (790, 501), (740, 499), (690, 487), (640, 468), (600, 453), (560, 447), (520, 450), (480, 462), (450, 478), (415, 484), (370, 472), (325, 458), (290, 430)])
POUR = Polygon(curve(np.concatenate([NORTH, SOUTH]), n=4)).buffer(0)
WEST = PX([(450, 495), (500, 515), (540, 560), (565, 590), (590, 625), (620, 665), (650, 695), (690, 718)]); EAST = PX([(953, 418), (925, 470), (907, 530), (903, 600), (882, 668)])
YARD = Polygon(np.concatenate([PX([(415, 470)]), curve(WEST, False), PX([(780, 719), (870, 719)]), curve(EAST, False)[::-1], PX([(900, 440), (700, 440), (560, 430), (480, 440)])])).buffer(0).difference(POUR)
SAND = Polygon(curve(PX([(330, 468), (415, 486), (455, 497), (500, 515), (540, 560), (562, 590), (520, 588), (470, 560), (420, 552), (360, 560), (335, 520)]), n=4)).buffer(0).difference(POUR).difference(YARD)
PATH_ = (([(912, 128), (890, 160), (862, 196), (810, 212), (740, 212), (680, 216), (645, 240), (628, 292)], 1.5), ([(290, 815), (480, 776), (700, 742), (900, 712), (1040, 694)], 2.3), ([(300, 870), (290, 800)], 2.0))
PATHS_L = unary_union([LineString(curve(PX(l), False)) for l, _ in PATH_]); PATHS = unary_union([LineString(curve(PX(l), False)).buffer(w / 2, cap_style=2) for l, w in PATH_]).difference(unary_union([POUR, YARD]))
AREA = Polygon(PX([(70, 228), (470, 155), (912, 75), (950, 300), (1030, 700), (1035, 720), (290, 830), (150, 830)])).buffer(0)
def patch(LC):
    """Replaces the single paved blob of the survey by the real surfaces. Result is disjoint again."""
    parts = [('playground', 'poured', POUR), ('asphalt', 'yardplay', YARD), ('gravel', 'playsand', SAND), ('asphalt', 'path', PATHS)]; mine = unary_union([p for _, _, p in parts]).buffer(.001); out = []
    poly = lambda l: Polygon(l['ring'], [h for h in (l.get('holes') or []) if len(h) > 3]).buffer(0)
    def push(l, g):
        for q in getattr(g, 'geoms', [g]):
            if q.geom_type == 'Polygon' and q.area > .05: out.append({**l, 'ring': [list(c) for c in q.exterior.coords], 'holes': [[list(c) for c in h.coords] for h in q.interiors]})
    for l in LC:
        if l['kind'] == 'hedge' or len(l['ring']) < 4: out.append(l); continue
        p = poly(l)
        if not p.intersects(AREA) and not p.intersects(mine): out.append(l); continue
        if l['kind'] == 'playground' and p.intersection(AREA).area > .5 * p.area: l = dict(kind='grass', sub=None); push(l, p.difference(mine))
        elif l['kind'] in ('grass', 'bed') or l.get('sub') in ('path', 'yard'): push(l, p.difference(mine))
        else: push(l, p)
    used = unary_union([poly(l) for l in out if len(l['ring']) > 3 and l['kind'] not in ('grass', 'bed', 'hedge') and poly(l).intersects(mine)])
    for k, s, p in parts: push(dict(kind=k, sub=s), p.difference(used.buffer(.001)))
    return out
ROPE, STEEL, RUBBER = '#2f3436', '#b7bcbf', '#1c1d1e'
def build(ex, put, GY):
    """Unique geometry on the tile meshes of props.py."""
    m = ex(132, -60); W = lambda x, y: PX([(x, y)])[0]; G = lambda q: GY(q[0], q[1])
    WALLS = []; terra = MD.T('#b4775c', 'concrete_smooth'); R_ = json.load(open(ROOT + '/public/world/roads.json')); N_ = [(n[0], n[2]) for n in R_['foot']['nodes']]; AR = AREA.buffer(20)
    feet = unary_union([PATHS_L] + [g for g in (LineString([N_[e[0]], N_[e[1]]]) for e in R_['foot']['edges'] if N_[e[0]] != N_[e[1]]) if g.intersects(AR)])
    def wall(line, h0, h1, w=.32, phase=0.):
        """Cast wall of terracotta concrete with round holes and sloping ends, height swinging between h0 and h1. Leaves a passage wherever a foot path crosses."""
        from ground import resample
        q = resample(line, .5); runs = [[]]
        for p in q:
            if feet.distance(Point(p)) < 1.15: runs[-1] and runs.append([])
            else: runs[-1].append(p)
        for q in runs:
            if len(q) < 5: continue
            q = np.array(q); k = len(q); d = np.gradient(q, axis=0); d /= np.hypot(*d.T)[:, None]; n = np.stack([-d[:, 1], d[:, 0]], 1); s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(q, axis=0).T))]); L = s[-1]
            h = h0 + (h1 - h0) * np.sin(s * .30 + phase) ** 2; h *= np.clip(.12 + np.minimum(s, L - s) / 1.1, 0, 1); y = np.array([G(p) for p in q]); A, B = q + n * w / 2, q - n * w / 2; b = .03
            def strip(P0, P1, N0, v0, v1):
                P, N, U = np.concatenate([P0, P1]), np.concatenate([N0, N0]), np.concatenate([np.stack([s, np.full(k, v0)], 1), np.stack([s, np.full(k, v1)], 1)]); i = np.arange(k - 1); I = np.concatenate([np.stack([i, i + 1, i + 1 + k], 1), np.stack([i, i + 1 + k, i + k], 1)])
                f = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); I = I if (f * N[I[:, 0]]).sum() > 0 else I[:, ::-1]; m.add(P, N, U, I, 'concrete_smooth', tint=terra)
            V = lambda p, e: np.stack([p[:, 0], e, p[:, 1]], 1); H = lambda v, up: np.stack([v[:, 0] * (1 - up), np.full(k, up), v[:, 1] * (1 - up)], 1); top = y + h
            for p, v in ((A, n), (B, -n)): strip(V(p, y - .2), V(p, top - b), H(v, 0), 0, .6); strip(V(p, top - b), V(p - v * b, top), H(v, .7) / math.hypot(.3, .7), .6, .65)
            strip(V(A - n * b, top), V(B + n * b, top), H(n, 1), .65, .95)
            for i in range(5, k - 5, 8):
                if h[i] < .44: continue
                e_ = (q[i + 1] - q[i]) / np.hypot(*(q[i + 1] - q[i])); d[i] = e_; n_ = np.array([-e_[1], e_[0]])
                for v in (n_, -n_):  # round hole, dark inside, seen from both faces
                    o = (q[i] + q[i + 1]) / 2 + v * (w / 2 + .006); nv = np.array([v[0], 0, v[1]]); C = [(o[0] + d[i, 0] * .16 * math.cos(t), y[i] + h[i] * .52 + .16 * math.sin(t), o[1] + d[i, 1] * .16 * math.cos(t)) for t in np.arange(12) / 12 * 2 * math.pi]; I = [[0, j, j + 1] for j in range(1, 11)]; f = np.cross(np.subtract(C[1], C[0]), np.subtract(C[2], C[0])); m.add(C, [nv] * 12, [[0, 0]] * 12, I if f @ nv > 0 else [j[::-1] for j in I], 'rubber', tint='#3a241c')
            for i in range(0, k - 1, 2): j = min(i + 2, k - 1); WALLS.append([*map(float, (*q[i], *q[j], min(y[i], y[j]) - .3, max(top[i], top[j])))])
    wall(curve(NORTH, False), .36, .62); wall(curve(WEST, False), .38, .66, phase=.8); wall(curve(EAST, False), .38, .60, phase=.4); wall(curve(PX([(325, 458), (370, 472), (415, 484)]), False), .34, .50)
    def solid(p, hx, hz, h, ry=0.):
        c, s_ = math.cos(ry), math.sin(ry); q = [(p[0] + c * a + s_ * b, p[1] - s_ * a + c * b) for a, b in ((-hx, -hz), (hx, -hz), (hx, hz), (-hx, hz))]; y = G(p)
        for i in range(4): WALLS.append([*map(float, (*q[i], *q[(i + 1) % 4], y - .5, y + h))])
    def rope(a, b, r=.011, sag=.04, tint=ROPE):
        a, b = np.array(a, 'f8'), np.array(b, 'f8'); m.tube([a + (b - a) * t - np.array([0, math.sin(math.pi * t) * sag, 0]) for t in (0, .33, .67, 1)], r, 'rubber', n=5, cap=False, tint=tint)
    at = lambda px_, h: (lambda q: np.array([q[0], G(q) + h, q[1]]))(W(*px_))
    # rope structure: tall mast, lower masts, ropes to ground anchors, nets between them
    top = at((455, 318), 6.2); m.tube([at((452, 322), -.1), top], .075, 'metal', n=14, tint=STEEL); mast = [((430, 345), 2.9), ((462, 372), 2.7), ((485, 268), 2.6), ((398, 292), 2.6), ((548, 285), 1.9), ((560, 343), 1.7), ((500, 352), 2.3)]
    solid(W(452, 322), .1, .1, 4); M = []
    for p_, h in mast: solid(W(*p_), .07, .07, 2)
    for p_, h in mast: a = at(p_, -.1); b = at((p_[0] + (455 - p_[0]) * .06, p_[1] + (322 - p_[1]) * .06), h); m.tube([a, b], .05, 'metal', n=12, tint=STEEL); m.lathe([[.055, 0], [.055, .03], [0, .05]], 'metal', n=10, tint=STEEL) if False else None; M.append(b); rope(top, b, .012, .1)
    for p_, j in (((428, 236), None), ((376, 300), 3), ((440, 238), None), ((395, 400), 0), ((462, 432), 1), ((474, 430), 1), ((500, 375), 6), ((525, 375), 6), ((500, 262), 2)):
        g = at(p_, .02); rope(top if j is None else M[j], g, .012, .02); m.tube([g, g + (0, .1, 0)], .04, 'metal', n=8, tint=STEEL)
    def net(c, nu, nv, sag=.18):
        """Rope net over four corners."""
        c = [np.array(v, 'f8') for v in c]; f = lambda u, v: (c[0] * (1 - u) + c[1] * u) * (1 - v) + (c[3] * (1 - u) + c[2] * u) * v - np.array([0, sag * 4 * u * (1 - u) * v * (1 - v) * 4, 0])
        for i in range(nu + 1): m.tube([f(i / nu, t) for t in np.linspace(0, 1, 5)], .010, 'rubber', n=4, cap=False, tint='#7a3b34')
        for i in range(nv + 1): m.tube([f(t, i / nv) for t in np.linspace(0, 1, 5)], .010, 'rubber', n=4, cap=False, tint='#7a3b34')
    net([M[3], M[2], M[0], at((400, 330), .6)], 9, 7); net([top - (0, 2.2, 0), M[2], at((440, 250), .25), at((425, 250), .25)], 5, 10, .1); net([M[0], M[1], at((462, 425), .2), at((415, 395), .3)], 7, 7); net([M[2], M[4], M[5], M[6]], 9, 7, .25)
    # climbing ball of ropes round the mast
    c0 = at((452, 322), 0)
    for k in range(3):
        r, y = (1.5, 1.35, .8)[k], (1.0, 1.9, 2.7)[k]; ring = [c0 + (math.cos(a) * r, y, math.sin(a) * r) for a in np.linspace(0, 2 * math.pi, 13)]
        for a, b in zip(ring[:-1], ring[1:]): rope(a, b, .012, .03, '#7a3b34')
        for a in ring[:-1:2]: rope(a, top - (0, 1.4, 0) if k == 2 else c0 + ((a - c0)[0] * (.9, .6)[k], (1.9, 2.7)[k], (a - c0)[2] * (.9, .6)[k]), .012, .02, '#7a3b34')
    # balance seesaw west of it
    a, b = at((310, 364), .25), at((372, 322), 1.15); d = (b - a) / np.linalg.norm(b - a); m.bar([a, b], .34, .07, 'rubber', r=.01, tint='#3b3f42'); q = at((368, 352), 0); [m.tube([q + (s * .25, -.1, 0), b], .04, 'metal', n=10, tint=STEEL) for s in (-1, 1)]; m.tube([a - (0, .4, 0), a], .04, 'metal', n=10, tint=STEEL)
    for p_ in ((608, 387), (585, 410), (638, 421)):  # trampolines flush with the surface
        q = W(*p_); m.push(q[0], G(q), q[1]); m.lathe([[.80, -.02], [.80, .018], [.77, .024], [.54, .024], [.53, .012]], 'rubber', n=32, tint='#d7b43a'); m.lathe([[.53, .012], [0, .006]], 'rubber', n=32, tint=RUBBER)
        for i in range(-5, 6): w_ = math.sqrt(max(0, .52 ** 2 - (i * .095) ** 2)); m.box(-w_, .012, i * .095 - .036, w_, .017, i * .095 + .036, 'rubber', r=0, tint='#26282a')
        m.pop()
    q = W(732, 364); solid(q, .8, .8, .8); m.push(q[0], G(q), q[1])  # roundabout with seats
    m.lathe([[.95, .06], [.97, .09], [.95, .12], [0, .125]], 'metal', n=36, tint='#9ea4a6'); m.lathe([[.06, .1], [.06, .78], [.2, .8], [.22, .83], [0, .85]], 'metal', n=18, tint=STEEL)
    for i in range(6): a = i * math.pi / 3; m.push(math.cos(a) * 1.02, 0, math.sin(a) * 1.02, ry=-a); m.box(-.20, .38, -.19, .18, .43, .19, 'rubber', r=.02, tint=RUBBER); m.bar([(.17, .4, 0), (.24, .82, 0)], .34, .035, 'rubber', r=.01, tint=RUBBER); m.tube([(-.3, .1, 0), (-.05, .38, 0)], .022, 'metal', n=8); m.pop()
    m.pop()
    def box_at(p0, p1, w): a, b = W(*p0), W(*p1); c = (a + b) / 2; d = b - a; return c, math.atan2(d[0], d[1]), np.hypot(*d), w
    def timber(z0, z1, x, y0, y1, tint): n = max(2, int((z1 - z0) / .14)); [m.box(x - .02, y0, z0 + (z1 - z0) * i / n + .004, x + .02, y1, z0 + (z1 - z0) * (i + 1) / n - .004, 'wood', r=.004, tint=tint) for i in range(n)]
    def wheels(zs, x): [(m.push(s * x, .17, z), m.tube([(-.03, 0, 0), (.03, 0, 0)], .17, 'rubber', n=18, tint=RUBBER), m.tube([(-.036, 0, 0), (.036, 0, 0)], .06, 'metal', n=10), m.pop()) for z in zs for s in (-1, 1)]
    # train: engine, two open wagons, crawl tube; colours after the photo
    c, h, L, w = box_at((760, 466), (806, 442), .9); solid(c, .5, L / 2, 1.7, h); m.push(c[0], G(c), c[1], ry=h); H = L / 2
    m.box(-.45, .2, -H, .45, .3, H, 'wood', r=.01, tint='#8a8f8a'); m.push(0, .78, 0); m.tube([(0, 0, -H + .25), (0, 0, .25)], .36, 'paint', n=22, tint='#45524e'); m.pop(); timber(.3, H, -.45, .3, 1.05, '#8d9a8f'); timber(.3, H, .45, .3, 1.05, '#8d9a8f'); m.prism([[-.56, .2], [.56, .2], [.56, H + .1], [-.56, H + .1]], 1.72, 1.78, 'wood', r=.01, bottom=True, tint='#59615c')
    [m.tube([(x, .3, z), (x, 1.73, z)], .035, 'metal', n=8, tint='#59615c') for x in (-.45, .45) for z in (.34, H - .05)]; m.push(0, 1.05, -H + .55); m.lathe([[.1, 0], [.1, .35], [.15, .5], [0, .5]], 'metal', n=14, tint='#c9402f'); m.pop(); m.push(0, 1.1, -.15); m.lathe([[.14, 0], [.13, .12], [0, .2]], 'metal', n=14, tint='#d8b02f'); m.pop(); wheels((-H + .4, 0, H - .35), .42); m.pop()
    for p0, p1, tn in (((824, 438), (844, 404), '#3f6650'), ((850, 402), (876, 364), '#d9b62e')):
        c, h, L, w = box_at(p0, p1, .9); H = L / 2; solid(c, .46, H, .75, h); m.push(c[0], G(c), c[1], ry=h); m.box(-.44, .22, -H, .44, .29, H, 'wood', r=.01, tint=tn); [timber(-H, H, x, .29, .74, tn) for x in (-.43, .43)]; [m.box(-.43, .29, z - .02, .43, .74, z + .02, 'wood', r=.005, tint=tn) for z in (-H, H)]; m.box(-.35, .44, -.12, .35, .48, .12, 'wood', r=.006, tint='#cfa677'); wheels((-H + .35, H - .35), .41); m.pop()
    c, h, L, w = box_at((888, 362), (932, 346), 1); H = L / 2; solid(c, .55, H, 1.1, h); m.push(c[0], G(c) + .56, c[1], ry=h); a = np.linspace(0, 2 * math.pi, 29)[:-1]; O, I = .55, .50; V = lambda r, z: np.stack([np.cos(a) * r, np.sin(a) * r, np.full(28, z)], 1); N = np.stack([np.cos(a), np.sin(a), a * 0], 1); R_ = np.arange(28); S = (R_ + 1) % 28
    for r, sg in ((O, 1), (I, -1)): F = np.concatenate([np.stack([R_, S, S + 28], 1), np.stack([R_, S + 28, R_ + 28], 1)]); m.add(np.concatenate([V(r, -H), V(r, H)]), np.concatenate([N, N]) * sg, np.stack([np.tile(a, 2), np.repeat([0, L], 28)], 1), F if sg > 0 else F[:, ::-1], 'paint', tint='#c8352b')
    for z in (-H, H): F = np.concatenate([np.stack([R_, S, S + 28], 1), np.stack([R_, S + 28, R_ + 28], 1)]); m.add(np.concatenate([V(I, z), V(O, z)]), [[0, 0, math.copysign(1, z)]] * 56, np.zeros((56, 2)), F if z < 0 else F[:, ::-1], 'paint', tint='#a82a22')
    m.pop(); c, h, L, w = box_at((566, 521), (658, 502), .7); solid(c, .33, L / 2, .45, h); m.push(c[0], G(c), c[1], ry=h); H = L / 2  # long bench
    [m.box(-.3, 0, z - .15, .3, .40, z + .15, 'concrete_smooth', r=.01) for z in (-H + .5, 0, H - .5)]; [m.box(x - .065, .40, -H, x + .065, .45, H, 'wood', r=.006, tint='#d9c3a0') for x in (-.28, -.14, 0, .14, .28)]; m.pop()
    q = W(855, 548); put('pingpong', *q, .06)
    for p_, h in (((762, 578), -.1), ((765, 645), -.1), ((714, 670), -.35)): put('table', *W(*p_), h + math.pi / 2)
    for p_, h in (((607, 797), math.pi - .12), ((792, 760), math.pi - .12), ((382, 660), 1.1)): put('bench', *W(*p_), h)
    put('bin', *W(905, 690), 0); q = W(537, 477); m.push(q[0], G(q), q[1]); m.lathe([[.42, 0], [.42, .34], [.38, .38], [0, .4]], 'concrete_smooth', n=18, tint='#9d9a92'); m.pop()
    return WALLS
