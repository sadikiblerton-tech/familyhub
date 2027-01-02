"""Core buildings from real outlines and LiDAR heights: module placements plus unique geometry; context buildings from the swissBUILDINGS3D shells."""
import json, math, struct, numpy as np
from shapely.geometry import Polygon, Point, LineString
from shapely.strtree import STRtree
from kit import *
import roofs as ROOFS
import modules as M
W, H, SL = M.W, M.H, M.SL; T = M.T
WD = ROOT + '/public/world/'; BL = json.load(open(WD + 'buildings.json')); B = {b['id']: b for b in BL}; ENT = json.load(open(WD + 'entrances.json')); PT = np.load(ROOT + '/test-out/city/bpts.npy')
PLACE = {}; rng = np.random.default_rng(7)
TONE = {}  # facade tint per building
DOOR = ['#c9c2b4', '#bfb9ad', '#cbbfae', '#b9b6ad']
ORANGE, OCHRE = ['#d2521f', '#cf4a1a', '#d65f24'], ['#c39a5e', '#cba368', '#b98f52']
def cloth_col(p): return rng.choice(ORANGE if rng.random() < p else OCHRE)
def put(name, x, y, z, ry, sx=1, sy=1, tone=(1, 1, 1), acc='#808080', seed=None):
    PLACE.setdefault(name, []).append([x, y, z, ry, sx, sy, rng.random() if seed is None else seed, *lin(acc), *tone])
class Frame:
    """u,v building frame in the plane: origin o, unit vectors U, V (x,z)."""
    def __init__(s, o, U, V): s.o, s.U, s.V = (np.array(a, 'f8') for a in (o, U, V))
    def w(s, u, v): return s.o + s.U * u + s.V * v
    def inv(s, p): d = np.asarray(p, 'f8') - s.o; return np.stack([d @ s.U, d @ s.V], -1)
def run(fr, a, b, y, fn, n=None, tone=(1, 1, 1), floors=1, h=H, acc=None, clut=0, cloth=0, orange=.35):
    """Bays along the line a->b (u,v), outside on the right hand side when walking a->b in x right / z down."""
    p, q = fr.w(*a), fr.w(*b); d = q - p; L_ = np.hypot(*d); d /= L_; nrm = np.array([-d[1], d[0]]); n = n or max(1, round(L_ / W)); sx = L_ / n / W; ry = math.atan2(nrm[0], nrm[1])
    # module +x must equal the walking direction seen from outside: x axis = (cos ry, -sin ry)
    xa = np.array([math.cos(ry), -math.sin(ry)]); fl = xa @ d < 0
    for f in range(floors):
        for i in range(n):
            name = fn(i, f, n)
            if name is None: continue
            j = n - 1 - i if fl else i; c = p + d * ((i + .5) * L_ / n); k = .965 + .07 * rng.random(); t = tuple(v * k for v in tone); put(name, c[0], y + f * h, c[1], ry, sx, h / H, t, acc(i, f) if acc else '#808080')
            if name not in DEPTH or (not clut and not cloth): continue
            g = c + nrm * DEPTH[name] * sx; u = rng.random()
            if u < cloth: put('cloth', g[0], y + f * h + M.TOP * h / H, g[1], ry, 1, rng.choice([.45, .8, 1., 1.15]), (1, 1, 1), cloth_col(orange))
            if rng.random() < clut: put(f'clut_{rng.integers(4)}', g[0], y + f * h, g[1], ry, 1, 1)
DEPTH = {'log': 1.6, 'logr': 3.3, 'logx': 3.3, 'tbal': 1.6}
def sheet(m, fr, a, b, y0, y1, mat, tint, off=0, **k):
    """Plain wall quad from a to b (u,v), outside on the right hand side like run(); off = distance in front of that line. Inside Loc."""
    a, b = np.array(a, 'f8'), np.array(b, 'f8'); d = b - a; L_ = np.hypot(*d)
    if L_ < .01: return np.zeros(2)
    d /= L_; n = np.array([-d[1], d[0]])
    if np.linalg.det(np.array([fr.U, fr.V])) < 0: n = -n
    a, b = a + n * off, b + n * off; F = [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]]; nn = [n[0], 0, n[1]]; f = np.cross(np.subtract(F[1], F[0]), np.subtract(F[3], F[0])); m.add(F, [nn] * 4, [[0, y0], [L_, y0], [L_, y1], [0, y1]], [[0, 1, 2], [0, 2, 3]] if f @ nn > 0 else [[0, 2, 1], [0, 3, 2]], mat, tint=tint, **k); return n
def crown(m, fr, a, b, y0, y1, tint, off=0):
    """Closed band above the top storey with a sheet metal cap."""
    n = sheet(m, fr, a, b, y0, y1 - .02, 'plaster', tint, off, p1=1); sheet(m, fr, a, b, y1 - .12, y1 + .02, 'metal', '#c4c5c4', off + .04); a, b = np.array(a) + n * (off + .04), np.array(b) + n * (off + .04); P = [[a[0], y1 + .02, a[1]], [b[0], y1 + .02, b[1]], [*(b - n * .45)[:1], y1 + .02, (b - n * .45)[1]], [(a - n * .45)[0], y1 + .02, (a - n * .45)[1]]]; f = np.cross(np.subtract(P[1], P[0]), np.subtract(P[3], P[0]))[1]; m.add(P, [[0, 1, 0]] * 4, [[0, 0], [1, 0], [1, 1], [0, 1]], [[0, 1, 2], [0, 2, 3]] if f > 0 else [[0, 2, 1], [0, 3, 2]], 'metal', tint='#b9bbba')
def plinth(m, fr, a, b, y0, y1, off=0, step=2, skip=()):
    """Base storey: plain grey wall with small cellar windows every second bay."""
    sheet(m, fr, a, b, y0, y1, 'plaster', T(M.BASE, 'plaster'), off, p1=1); a, b = np.array(a, 'f8'), np.array(b, 'f8'); L_ = np.hypot(*(b - a)); d = (b - a) / L_; n = max(1, round(L_ / W)); y = y1 - .62
    for i in range(0, n, step):
        c = a + d * (i + .5) * L_ / n
        if any(abs(c[1] - v) < 4.5 for v in skip): continue
        for w, h, o, mt, t in ((.34, .20, .004, 'paint', '#b9bab6'), (.29, .15, .008, 'rubber', '#15171a')): sheet(m, fr, c - d * w, c + d * w, y - h + .2, y + h + .2, mt, t, off + o)
def frame_of(ring):
    r = np.array(ring, 'f8'); e = np.diff(np.vstack([r, r[:1]]), axis=0); l = np.hypot(*e.T); V = e[l.argmax()] / l.max()
    if abs(V[1]) > abs(V[0]): V = V * np.sign(V[1]); U = np.array([V[1], -V[0]])
    else: V = V * np.sign(V[0]); U = np.array([-V[1], V[0]])
    f = Frame(r[0], U, V); q = f.inv(r); f.o = f.w(*q.min(0)); return f
def mrot(fr): return math.atan2(fr.V[0], fr.V[1])
class Loc:
    """Mesh builder in a building frame: x=u, z=v when U is the clockwise normal; otherwise mirrored through a matrix."""
    def __init__(s, m, fr): s.m = m; m.stack.append(m.M); A = np.eye(4); A[[0, 2], 0] = fr.U; A[[0, 2], 2] = fr.V; A[0, 3], A[2, 3] = fr.o; m.M = m.M @ A
    def done(s): s.m.M = s.m.stack.pop()
def roof_top(fr, u0, u1, v0, v1, pct=96):
    q = fr.inv(PT[:, :2]); m = (q[:, 0] > u0) & (q[:, 0] < u1) & (q[:, 1] > v0) & (q[:, 1] < v1) & (PT[:, 2] > 12); return float(np.percentile(PT[m, 2], pct))
def valley_roof(m, u0, u1, v0, v1, y, dip=.62, over=.05, lay='corrugated', tint='#d6d4ce'):
    """Two shallow planes sloping to a central gutter, ribs run down the slope."""
    c = (u0 + u1) / 2; g = .22
    for a, b, ya, yb in ((u0 - over, c - g, y, y - dip), (c + g, u1 + over, y - dip, y)):
        P = [[a, ya, v0], [b, yb, v0], [b, yb, v1], [a, ya, v1]]; m.add(P, [[(ya - yb) / (b - a), 1, 0]] * 4, [[v0, a], [v0, b], [v1, b], [v1, a]], [[0, 2, 1], [0, 3, 2]], lay, tint=tint)
    m.quad((c - g, y - dip - .1, v1), (c + g, y - dip - .1, v1), (c + g, y - dip - .1, v0), (c - g, y - dip - .1, v0), 'metal', tint='#b9bcbd')
    for s in (-1, 1): m.quad(*(((c + s * g, y - dip - .1, v0), (c + s * g, y - dip - .1, v1), (c + s * g, y - dip + .02, v1), (c + s * g, y - dip + .02, v0)) if s < 0 else ((c + g, y - dip - .1, v1), (c + g, y - dip - .1, v0), (c + g, y - dip + .02, v0), (c + g, y - dip + .02, v1))), 'metal', tint='#a9acad')
    for v in np.arange(v0 + 7, v1 - 3, 14.1):
        m.box(c - 1.0, y - dip - .05, v - .35, c - .35, y - dip + .85, v + .35, 'metal', r=.02, tint='#a7aaab'); m.box(c - 1.05, y - dip + .85, v - .4, c - .3, y - dip + .93, v + .4, 'metal', r=.015, tint='#9a9d9e'); m.push(c + .9, y - dip, v + 1.2); m.lathe([[.06, 0], [.06, .7], [.1, .72], [.1, .8], [0, .82]], 'metal', n=12); m.pop()
def gable(m, fr, a, b, y0, floors, yf, h=H, wins=True, tint=None, blue=True):
    """Closed end wall: smooth storey high panels, fine joints, blue line per storey, one column of windows."""
    t = T('#d8d5cb', 'plaster') if tint is None else tint; a, b = np.array(a, 'f8'), np.array(b, 'f8'); L_ = np.hypot(*(b - a)); d = (b - a) / L_; u0, u1 = a + d * (L_ * .5 - .7), a + d * (L_ * .5 + .7); top = yf + floors * h - SL - .05
    sheet(m, fr, a, b, y0, yf - SL - .05, 'plaster', T(M.BASE, 'plaster'), p1=1)
    for f in range(floors):
        p = yf - SL - .05 + f * h; r = .97 + .05 * rng.random()
        if not wins: sheet(m, fr, a, b, p, p + h, 'plaster', t * r, p1=1)
        else:
            for c, e, q0, q1 in ((a, u0, p, p + h), (u1, b, p, p + h), (u0, u1, p, p + 1.15), (u0, u1, p + 2.6, p + h)): sheet(m, fr, c, e, q0, q1, 'plaster', t * r, p1=1)
            sheet(m, fr, u0, u1, p + 1.15, p + 2.6, 'paint', T('#e4e3dc', 'paint'), -.08); mid = (u0 + u1) / 2
            for c, e in ((u0 + d * .07, mid - d * .04), (mid + d * .04, u1 - d * .07)): sheet(m, fr, c, e, p + 1.23, p + 2.52, 'paint', '#ffffff', -.075, kind=GLASS, p2=20)
        sheet(m, fr, a, b, p + h - .02 if not blue else p + h - .17, p + h, 'rubber' if not blue else 'paint', '#8d8b84' if not blue else T(M.BLUE, 'paint'), .006)
def lift_tower(m, fr, u0, u1, v0, v1, y0, yf, floors, top, dark=False, north=True, h=H):
    """Lift and stair shaft on the access side: smooth beige panels of two storeys, darker foot of 5 m, staggered square windows on the entrance side."""
    c, f0 = (T('#5a5b5b', 'plaster'), T('#484a4b', 'plaster')) if dark else (T(M.LIFT, 'plaster'), T(M.FOOT, 'plaster')); ye = y0 + .8 + 5.0; js = [ye] + [y for y in np.arange(ye + 2 * h, top - 1.5, 2 * h)]
    for k, (a, b) in enumerate((((u1, v0), (u0, v0)), ((u1, v1), (u1, v0)), ((u0, v1), (u1, v1)))):  # outside on the right, see sheet()
        sheet(m, fr, a, b, y0, ye, 'plaster', f0, p1=1); sheet(m, fr, a, b, ye, top, 'plaster', c, p1=1)
        for y in js: sheet(m, fr, a, b, y - .012, y + .012, 'rubber', '#3a3632', .004)
        if k == (0 if north else 2):
            for f in range(1, floors):
                for i in (0, 1): u = u1 - 1.1 - i * .95; y = yf + f * h + .55 + i * .55; q = [(u - .26, a[1]), (u + .26, a[1])]; q = q[::-1] if k == 0 else q; sheet(m, fr, *q, y, y + .52, 'paint', '#c9c8c2', .004); q = [(u - .21, a[1]), (u + .21, a[1])]; q = q[::-1] if k == 0 else q; sheet(m, fr, *q, y + .05, y + .47, 'rubber', '#1b1f23', .007)
    m.box(u0 - .02, top - .02, v0 - .03, u1 + .04, top + .14, v1 + .03, 'metal', r=0, faces='xXYzZ', tint='#a8aaa8')
SITE = json.load(open(ROOT + '/public/models/interior/site.json'))  # start building: layout of the interior package is binding (docs/handoff/00-ENTSCHEID-b485.md)
SLABS = {'b212': (2, 'n'), 'b283': (2, 'n'), 'b382': (2, 'n'), 'b485': (2, 'n'), 'b211': (1, 'h'), 'b285': (1, 'h'), 'b383': (1, 'h'), 'b479': (1, 'h')}
ACCESS = []  # (x,z,heading,y,name,addr) finished entrances for mail boxes, signs and physics
WALLS = []   # physics: ((x0,z0),(x1,z1),y0,y1)
DECKS = []   # physics: galleries and balconies, oriented boxes
def open_wall(wl, u, ops, L_, ya, yb):
    """Wall colliders with rectangular gaps: columns between the jambs, each with its free height intervals."""
    vs = sorted({0., L_, *[o['s0'] for o in ops], *[o['s1'] for o in ops]})
    for a, c in zip(vs[:-1], vs[1:]):
        y = ya
        for o in sorted((o for o in ops if o['s0'] < (a + c) / 2 < o['s1']), key=lambda o: o['y0']):
            if o['y0'] - y > .05: wl((u, a), (u, c), y, o['y0'])
            y = o['y1']
        if yb - y > .05: wl((u, a), (u, c), y, yb)
def site_facades(m, fr, EW, L_, F1, H, yg, y0, tint, tone, dr, WU):
    """b485: gallery flats at the north end, balcony flats beside the inner staircase at s 65.1-68.1, plain walls with exact openings where the interior package takes over."""
    K = SITE['flatLevel']; flat = (55.25, 65.1); stair = (65.1, 68.1); r = dict(floors=8, h=H)
    run(fr, (0, 0), (0, flat[0]), F1, lambda i, f, n: 'logr' if i % 4 < 2 else None, 16, tone, clut=.3, cloth=.4, **r); run(fr, (WU, 0), (WU, flat[0]), F1, lambda i, f, n: None if i % 4 < 2 else 'win', 16, tone, **r)
    run(fr, (0, flat[0]), (0, flat[1]), F1, lambda i, f, n: 'logx' if f == K else 'logr', 3, tone, **r)
    run(fr, (0, flat[1]), (0, L_), F1, lambda i, f, n: 'logr' if i in (2, 3) else None, 6, tone, clut=.3, cloth=.4, **r); run(fr, (WU, flat[1]), (WU, L_), F1, lambda i, f, n: None if i in (2, 3) else 'win', 6, tone, **r)
    run(fr, (EW, L_), (EW, stair[1]), F1, lambda i, f, n: None if i in (1, 2) else 'log', 5, tone, clut=.3, cloth=.4, **r); run(fr, (EW + 1.6, L_), (EW + 1.6, stair[1]), F1, lambda i, f, n: 'win' if i in (1, 2) else None, 5, tone, **r)
    run(fr, (EW, flat[1]), (EW, flat[0]), F1, lambda i, f, n: None if f == K else 'log', 3, tone, clut=.3, cloth=.4, **r)
    run(fr, (EW, flat[0]), (EW, 0), F1, lambda i, f, n: 'gal_' + 'ab'[i % 2], 16, tone, acc=lambda i, f: dr, **r)
    Lc = Loc(m, fr); ops = SITE['openings']; yK = F1 + K * H; top = F1 + 8 * H
    def face(side, a, c, ya, yb, mat='plaster'):
        """Plain wall between s=a and s=c with the openings of that side cut out exactly."""
        e = side == 'E'; o = [(x['s0'], x['y0'], x['s1'], x['y1']) for x in ops if x['side'] == side and a - .01 <= x['s0'] and x['s1'] <= c + .01 and x['y0'] < yb and x['y1'] > ya]; mid = (a + c) / 2
        m.push(EW if e else 0, 0, mid, ry=math.pi / 2 if e else -math.pi / 2); k = -1 if e else 1; M.wall(m, a - mid if not e else mid - c, c - mid if not e else mid - a, ya, yb, 0, [(min(k * (p - mid), k * (q - mid)), u, max(k * (p - mid), k * (q - mid)), v) for p, u, q, v in o], mat, t=.01, tint=tint, p1=1)
        for x in ops:  # view blocker behind the openings, visible from outside only: the interior is not drawn from there
            if x['id'] != 'D_LOBBY' and (x['s0'], x['y0'], x['s1'], x['y1']) in o: h0, h1 = sorted((k * (x['s0'] - mid), k * (x['s1'] - mid))); h0 -= .25; h1 += .25; u, v = x['y0'] - .2, x['y1'] + .2; oy = yK if 'STAIR' not in x['id'] else u; m.quad((h0, u, -.33), (h1, u, -.33), (h1, v, -.33), (h0, v, -.33), 'paint', uv=[[h0, u - oy], [h1, u - oy], [h1, v - oy], [h0, v - oy]], kind=GLASS, p2=20)
        m.pop()
    face('E', *flat, yK - SL, yK + H - SL); face('W', *flat, yK - SL, yK + H - SL)
    lv = [y0, F1 - SL] + [F1 + (f + 1) * H - SL for f in range(8)]
    cut = [y0, 10.9] + [10.9 + H * (f + 1) for f in range(7)] + [32.3 - .45]  # joints between the stair windows
    for a, c in zip(cut[:-1], cut[1:]): face('E', *stair, a + .006, c - .006)
    for a in cut[1:-1]:  # sealed joints, both windings because the frame may be mirrored
        J = [(EW - .025, a - .05, stair[0] + .01), (EW - .025, a + .05, stair[0] + .01), (EW - .025, a + .05, stair[1] - .01), (EW - .025, a - .05, stair[1] - .01)]; m.quad(*J, 'rubber', tint='#45433e'); m.quad(*J[::-1], 'rubber', tint='#45433e')
    for a, c in ((0, stair[0]), (stair[1], L_)): face('E', a, c, top - SL, 32.3 - .45)
    face('W', 0, L_, top - SL, 32.3 - .45)
    for f in range(8):
        y = F1 + f * H
        for v in (flat[0], stair[0], stair[1]):
            if not (f == K and v == stair[0]): m.box(EW, y - (SL if f < K or v != flat[0] else SL), v - .06, EW + 1.62, y + H - SL, v + .06, 'plaster', r=0, tint=T(M.BAND, 'plaster'), p1=1)
    # ceiling and lintel above the balcony of the flat: the modules of this storey are left out, and with them the slab over the head
    yc = yK + H - SL; t_ = T('#c9c6bd', 'plaster'); u1 = EW + 1.6; m.add([(EW, yc, flat[0]), (u1, yc, flat[0]), (u1, yc, flat[1]), (EW, yc, flat[1])], [[0, -1, 0]] * 4, [[0, 0], [1.6, 0], [1.6, 9.85], [0, 9.85]], [[0, 1, 2], [0, 2, 3]] if np.cross([1.6, 0, 0], [1.6, 0, 9.85])[1] < 0 else [[0, 2, 1], [0, 3, 2]], 'plaster', tint=t_, p1=1)
    sheet(m, fr, (u1, flat[1]), (u1, flat[0]), yc - .16, yc + .01, 'paint', T(M.BLUE, 'paint'), -.02); sheet(m, fr, (u1, flat[0]), (u1, flat[1]), yc - .16, yc + .01, 'plaster', t_, .06)
    Lc.done()
def slab_building(m, glass, bid):
    b = B[bid]; fr = frame_of(b['ring']); fr.o = fr.w(.2, .3); q = fr.inv(b['ring']); site = bid == 'b485'; ren = bid in ('b382', 'b485'); head = SLABS[bid][1] == 'h'; H = SITE['storey'] if site else M.H
    if site: fr = Frame(SITE['origin'], SITE['v'], SITE['u']); q = fr.inv(b['ring'])
    yg = b['yg']; EW = 11.53 if site else 11.5; GE = 12.9; Lh = {'b211': 44.6, 'b285': 72.7, 'b383': 58.6, 'b479': 44.6}.get(bid); LT = {'b212': 98.6, 'b283': 98.7, 'b382': 84.5, 'b485': 84.5, 'b211': 56.8, 'b285': 84.9, 'b383': 71.0, 'b479': 56.8}[bid]; L_ = Lh or LT
    top = 32.3 if site else roof_top(fr, 1, 11, 4, L_ - 4); F1 = SITE['level0'] if site else top - 22.95; k_ = {'b212': 1.0, 'b283': .97, 'b382': 1.02, 'b485': 1.0, 'b211': 1.02, 'b285': .96, 'b383': .99, 'b479': .97}[bid]; tone = (k_, k_, k_); tint = T(M.BAND, 'plaster') * k_
    n = round(L_ / W); sx = L_ / n / W; y0 = yg - 2.2; dr = DOOR[int(bid[1:]) % 4]; GF = EW + 1.48; wu = -3.3 if ren else 0; log = 'logr' if ren else 'log'; or_ = 1. if bid == 'b382' else .35; ph = {'b382': 1}.get(bid, 0)
    LB = lambda i: (i + ph) % 4 < 2 if not (bid == 'b382' and i == 0) else False  # rhythm two loggias, two windows; single window at the south end of number 39
    if not site:  # walking south->north keeps the garden (west) on the right hand side
        u_ = DEPTH[log] * sx + wu; run(fr, (u_, 0), (u_, L_), F1, lambda i, f, n: log if LB(i) else None, n, tone, 8, clut=.28, cloth=.5 if bid == 'b382' else .38, orange=or_); run(fr, (wu, 0), (wu, L_), F1, lambda i, f, n: None if LB(i) else 'win', n, tone, 8)
        run(fr, (EW, L_), (EW, 0), F1, lambda i, f, n: 'gal_' + 'ab'[i % 2], n, tone, 8, acc=lambda i, f: dr)
    else: site_facades(m, fr, EW, L_, F1, H, yg, y0, tint, tone, dr, wu)
    towers = [(q[:, 1][(q[:, 0] > 15)])]; tv = sorted(towers[0]); tw = []
    for v in tv:
        if not tw or v - tw[-1][0] > 5: tw.append([v, v])
        tw[-1][1] = max(tw[-1][1], v)
    if site: tw = [[15.74, 18.83]]
    Lc = Loc(m, fr); yb = F1 - SL - .05; yt = top; eo = .08
    # base storey, end walls, closed band at the roof
    plinth(m, fr, (wu, 0), (wu, L_), y0, yb)
    for p_, q_ in (((EW, L_), (EW, 68.1)), ((EW, 65.1), (EW, 0))) if site else (((EW, L_), (EW, 0)),): plinth(m, fr, p_, q_, y0, yb, skip=[(a + c) / 2 for a, c in tw])
    ends = [((GF, 0), (wu, 0))] + ([((wu, L_), (GF, L_))] if not head else [])
    for p_, q_ in ends:
        gable(m, fr, p_, q_, y0, 8, F1, H)
        v = p_[1]; s_ = .1 if v == 0 else -.1; g = ((EW, v + s_), (GF - .08, v + s_))
        sheet(m, fr, *(g if v == 0 else g[::-1]), F1, F1 + 8 * H, 'plaster', T(M.BAND, 'plaster'), p1=1)
    yr = F1 + 8 * H - SL - .05; t_ = tint
    crown(m, fr, (wu, 0), (wu, L_), yr, yt, t_); crown(m, fr, (GF, L_), (GF, 0), yr, yt, t_)
    for p_, q_ in ends: crown(m, fr, p_, q_, yr, yt, t_)
    valley_roof(m, wu + .1, GF - .1, .1, L_ - .1, yt - .05, .55)
    for i, (a, c) in enumerate(tw): lift_tower(m, fr, GE, 19.6, a, c, y0, F1, 8, yt + .2, bid == 'b382', north=i == 0, h=H)
    Lc.done()
    if head: head_block(m, fr, bid, q, L_, LT, y0, yg, F1, yt, tint, tone)
    for i, (a, c) in enumerate(tw):
        d_ = -fr.V if i == 0 else fr.V; w = fr.w((GE + 19.6) / 2, a if i == 0 else c); ry = math.atan2(d_[0], d_[1]); xa = np.array([math.cos(ry), -math.sin(ry)]); s_ = 1 if xa @ fr.U < 0 else -1; no = str(b.get('addr') or SITE['address'].split(',')[0]).split()[-1]
        u, v, w_, _ = SG[f'nr:{"Nord" if i == 0 else "Süd"} {no}']; PLACE.setdefault('hall_a' if s_ > 0 else 'hall_b', []).append([w[0], yg, w[1], ry, 1, 1, rng.random(), u, v, w_, 1, 1, 1])
        g_ = lambda lx, lz: (w[0] + xa[0] * s_ * lx + d_[0] * lz, w[1] + xa[1] * s_ * lx + d_[1] * lz)
        for p_, q_ in [((k - .05, 3.6), (k + .05, 3.6)) for k in (-3.2, .1, 2.9)] + [((k, 3.55), (k, 3.65)) for k in (-3.2, .1, 2.9)] + [((3.18, .5), (3.18, 3.6))]: WALLS.append([*map(float, (*g_(*p_), *g_(*q_), yg - .5, yg + 2.4))])
        ACCESS.append(dict(x=w[0], z=w[1], y=yg, heading=ry, building=bid, addr=b.get('addr') if i == 0 and not site else None, kind='slab', side=int(s_)))
    if site: w = fr.w(19.58, 66.6); ACCESS.append(dict(x=w[0], z=w[1], y=SITE['entryY'], heading=math.atan2(fr.U[0], fr.U[1]), building=bid, addr=SITE['address'].split(',')[0], kind='interior'))  # porch, letter boxes and bells come from the interior package
    # physics
    def box_(u0, u1, v0, v1, ya, yb): c = fr.w((u0 + u1) / 2, (v0 + v1) / 2); DECKS.append([*map(float, (c[0], (ya + yb) / 2, c[1], (u1 - u0) / 2, (yb - ya) / 2, (v1 - v0) / 2)), math.atan2(fr.V[0], fr.V[1])])
    def wl(a, c, ya, yb): p, q_ = fr.w(*a), fr.w(*c); WALLS.append([*map(float, (*p, *q_, ya, yb))])
    for f in range(8):
        y = F1 + f * H; [box_(EW, GE + (.28 if a_ > 50 else .08), a_, c_, y - SL, y) for a_, c_ in (((0, 55.25), (55.25, 65.1), (68.1, L_)) if site else ((0, L_),)) if not (site and f == SITE['flatLevel'] and a_ == 55.25)]; box_(wu, 1.6 if not ren else 0, 0, L_, y - SL, y)
        segs = []; v = 0
        for a, c in tw: segs.append((v, a)); v = c
        segs.append((v, L_))
        if site: segs = [(0, tw[0][0]), (tw[0][1], 55.25), (68.1, L_)] + ([(55.25, 65.1)] if f != SITE['flatLevel'] else [])
        for a, c in segs: box_(GE + (.2 if site and a > 50 else 0), GE + (.28 if site and a > 50 else .08), a, c, y, y + 1.05)
        box_(wu - .08, wu, 0, L_, y, y + .95)
    wl((wu, 0), (wu, L_), yg - 3, F1)
    for u in (0 if ren else 1.6, EW):
        if site: open_wall(wl, u, [o for o in SITE['openings'] if (o['side'] == 'E') == (u == EW)], L_, yg - .6 if u == EW else yg - 3, yt)
        else: wl((u, 0), (u, L_), yg - 3, yt)
    if site: wl((wu, 0), (GE, 0), yg - .6, yt)
    else: wl((wu, 0), (GE, 0), y0 - 2, yt)
    wl((wu, L_), (GE, L_), yg - .6 if site else y0 - 2, yt)
    for i, (a, c) in enumerate(tw):
        wl((GE, a), (19.6, a), yg - 1, yt); wl((GE, c), (19.6, c), yg - 1, yt)
        wl((19.6, a), (19.6, c), yg - 1, yt)
def head_block(m, fr, bid, q, L_, LT, y0, yg, F1, yt, tint, tone):
    """Wider south end with loggias to the south."""
    UE = 15.9; n = 4; sx = UE / n / W; vl = LT + 1.65; dl = vl - 1.6 * sx; side = lambda s: (lambda i, f, n: 'win' if (i + s) % 3 else 'pan_3')
    run(fr, (0, L_), (0, vl), F1, side(0), None, tone, 8); run(fr, (UE, vl), (UE, L_), F1, side(1), None, tone, 8); run(fr, (UE, L_), (12.98, L_), F1, lambda i, f, n: 'pan_3', 1, tone, 8)
    run(fr, (0, dl), (UE, dl), F1, lambda i, f, n: 'log', n, tone, 8, clut=.28, cloth=.4)
    Lc = Loc(m, fr); t = T(M.BAND, 'plaster') * tone[0]; yb = F1 - SL - .05; yr = F1 + 8 * H - SL - .05
    for a, c in (((0, L_), (0, vl)), ((0, vl), (UE, vl)), ((UE, vl), (UE, L_)), ((UE, L_), (11.5, L_))): plinth(m, fr, a, c, y0, yb)
    for a, c in (((0, L_), (0, vl)), ((0, vl), (UE, vl)), ((UE, vl), (UE, L_)), ((UE, L_), (12.98, L_))): crown(m, fr, a, c, yr, yt, t)
    m.quad((0, yt - .1, vl), (UE, yt - .1, vl), (UE, yt - .1, L_), (0, yt - .1, L_), 'gravel', uv=[[0, vl], [UE, vl], [UE, L_], [0, L_]], tint='#d0cbc2')
    m.box(5.5, yt - .1, L_ + 2, 9.5, yt + 2.6, L_ + 8.5, 'plaster', r=0, faces='xXzZ', tint=t, p1=1); m.box(5.4, yt + 2.6, L_ + 1.9, 9.6, yt + 2.75, L_ + 8.6, 'metal', r=0)
    Lc.done()
    for a, c in (((0, L_), (0, vl)), ((0, vl), (UE, vl)), ((UE, vl), (UE, L_)), ((UE, L_), (11.5, L_))): p, q_ = fr.w(*a), fr.w(*c); WALLS.append([*map(float, (*p, *q_, yg - 2, yt))])
SG = json.load(open(ROOT + '/test-out/city/signs.json'))
TOWERS = {'b193': 0, 'b252': 0, 'b346': 0, 'b432': 0, 'b544': 1}
def tower(m, bid):
    """20 storey point block: U = south. North side with two shafts, south side with the balcony front."""
    b = B[bid]; fr = frame_of(b['ring']); q = fr.inv(b['ring']); big = bid == 'b544'; yg = b['yg']; N_, S_ = (4.45, 15.9) if big else (3.5, 14.9); L_ = 27.8 if big else 33.8; cores = [(8.0, 10.8)] if big else [(8.35, 11.1), (24.35, 27.1)]
    top = roof_top(fr, N_ + 1, S_ - 1, 2, L_ - 2, 98); F1 = top - 55.5 if not big else 64.0 - 55.5 + 1.9; nf = 20 if not big else 19; F1 = top - .05 - .75 - nf * H + 0 if big else F1; k_ = {'b193': 1.02, 'b252': .97, 'b346': 1.0, 'b432': .98, 'b544': 1.03}[bid]; tone = (k_, k_, k_); tint = T(M.CREAM, 'plaster') * k_; y0 = yg - .8; hs = (F1 - yg) / 2.28
    b0 = 4.5 if not big else .0
    # south: closed bay with window, then balconies; wall plane S_
    run(fr, (S_, 0), (S_, L_), F1, (lambda i, f, n: None), 1)
    if not big: run(fr, (S_, 0), (S_, b0), F1, lambda i, f, n: 'pan_0', 1, tone, nf)
    run(fr, (S_, b0), (S_, L_), F1, lambda i, f, n: 'tbal', 8, tone, nf, clut=.12, cloth=.3 if not big else .05, orange=.35)
    # north between the shafts
    cuts = [0] + [v for c in cores for v in c] + [L_]
    for i in range(0, len(cuts), 2):
        a, c = cuts[i], cuts[i + 1]; n = max(1, round((c - a) / 3.3)); run(fr, (N_, c), (N_, a), F1, lambda i, f, n: f'pan_{[1, 2, 1, 0][i % 4]}', n, tone, nf)
    for v, d in ((0, 1), (L_, -1)):  # narrow sides: windows in the middle bay, panels else
        p, q_ = ((N_, 0), (S_, 0)) if d > 0 else ((S_, L_), (N_, L_)); p, q_ = p, q_; run(fr, *( ((N_, v), (S_, v)) if v == 0 else ((S_, v), (N_, v))), F1, lambda i, f, n: ['pan_3', 'pan_2', 'pan_3'][i % 3], 3, tone, nf)
    # ground storey
    for a, c, k in (((S_, 0), (S_, L_), (0, 2, 3, 1)), ((N_, 0), (S_, 0), (1, 0, 0, 2)), ((S_, L_), (N_, L_), (0, 2, 0, 1)), *[((N_, cuts[i + 1]), (N_, cuts[i]), (3, 2, 1, 0)) for i in range(0, len(cuts), 2)]):
        k0 = {n: len(v) for n, v in PLACE.items()}; run(fr, a, c, yg, lambda i, f, n: f'cel_{k[i % 4]}', None, (1, 1, 1))
        for n, v in PLACE.items():
            for it in v[k0.get(n, 0):]: it[5] = hs
    Lc = Loc(m, fr); det = np.linalg.det(np.array([fr.U, fr.V])) < 0
    yb = F1 + nf * H; yr = yb - SL - .05; sb = S_ + 1.6 * (L_ - b0) / 8 / W
    for a, c in (((S_, 0), (S_, b0)), ((sb, b0), (sb, L_)), ((sb, L_), (N_, L_)), ((N_, L_), (N_, 0)), ((N_, 0), (S_, 0))) + ((((S_, b0), (sb, b0)),) if b0 else ()):
        if np.hypot(a[0] - c[0], a[1] - c[1]) > .01: crown(m, fr, a, c, yr, top, tint)
    valley_roof(m, N_ + .1, S_, .1, L_ - .1, top - .05, .55)
    m.quad((S_ - .1, top - .05, L_), (sb, top - .05, L_), (sb, top - .05, b0), (S_ - .1, top - .05, b0), 'metal', tint='#b4b6b5')
    for v, a, c in ((b0, (S_, b0), (sb, b0)), (L_, (sb, L_), (S_, L_))): sheet(m, fr, *((c, a) if v == b0 else (a, c)), F1 - SL - .05, yr, 'plaster', tint, .002, p1=1)
    sheet(m, fr, (sb, b0), (sb, L_), F1 - SL - .35, F1 - SL - .05, 'plaster', T(M.TAUPE, 'plaster'), p1=1); m.quad((S_, F1 - SL - .05, b0), (sb, F1 - SL - .05, b0), (sb, F1 - SL - .05, L_), (S_, F1 - SL - .05, L_), 'plaster', tint=T('#a9a59c', 'plaster'))
    for a, c in cores:  # shafts, closed on three sides with one glazed strip towards the north
        ct = top + 1.7
        for f in range(-1, nf + 1):
            p = F1 - SL + f * H if f >= 0 else y0; q2 = F1 - SL + (f + 1) * H if f >= 0 else F1 - SL
            if f == nf: q2 = ct
            g = .008
            for (s0, s1, e, nn, ho) in (('u', a, None, -1, 0), ('u', c, None, 1, 0)):
                F = [[0, p + g, s1], [N_, p + g, s1], [N_, q2 - g, s1], [0, q2 - g, s1]]; I = [[0, 1, 2], [0, 2, 3]] if nn > 0 else [[0, 2, 1], [0, 3, 2]]; t = lin(tint) * (.95 + .07 * rng.random()); m.add(F, [[0, 0, nn]] * 4, [[x[0], x[1]] for x in F], I if True else I, 'plaster', tint=t, p1=1)
            # north end
            m.push(0, 0, (a + c) / 2, ry=-math.pi / 2); w = (c - a) / 2; ho = [(-.55, p + .55, .55, p + 2.35)] if 0 <= f < nf else [(-.62, yg, .62, yg + 2.1)] if f < 0 else []
            M.wall(m, -w, w, p + g, q2 - g, 0, ho, 'plaster', t=.16, tint=tint, p1=1)
            for h in ho:
                M.window(m, *h, -.1, 1, (1,), '#63686a', blind=False, door=f < 0, sill=f >= 0, idx=20, handle=False)
            m.pop()
        m.box(-.06, ct - .02, a - .06, N_ + 2.5, ct + .16, c + .06, 'metal', r=.01, tint='#aeb0af'); m.box(N_ - .1, top - .4, a, N_ + 2.4, ct, c, 'plaster', r=.01, faces='XzZ', tint=tint, p1=1)
    c0, c1 = (5.2, 15) if big else (6.8, 27.5); cy = F1 - .52
    if cy < yg + 2.3: cy = yg + 2.35
    m.box(-4.9, cy, c0, N_ - .0, cy + .22, c1, 'plaster', r=0, faces='xyYzZ', tint=T('#cfcabf', 'plaster')); m.box(-4.75, cy + .22, c0 + .15, N_ - .1, cy + .26, c1 - .15, 'gravel', r=0, faces='Y', tint='#c2bdb3')
    for v in np.linspace(c0 + .6, c1 - .6, 4 if big else 6): m.push(-4.3, yg, v); m.lathe([[.12, -.4], [.12, cy - yg]], 'concrete_smooth', n=18, tint='#bfbab0'); m.pop()
    for v in np.linspace(c0 + 2, c1 - 2, 5): m.push(-2, cy - .07, v); m.lathe([[0, 0], [.12, 0], [.14, .03], [.14, .07]], 'paint', n=18, kind=LAMP, tint='#fff6e4'); m.pop()
    Lc.done()
    for i, (a, c) in enumerate(cores): w = fr.w(0, (a + c) / 2); ACCESS.append(dict(x=w[0], z=w[1], y=yg, heading=math.atan2(-fr.U[0], -fr.U[1]), building=bid, addr=b.get('addr') if i == 0 else None, kind='tower'))
    R = [(S_, 0), (S_, L_), (N_, L_)] + [p for a, c in reversed(cores) for p in ((N_, c), (0, c), (0, a), (N_, a))] + [(N_, 0), (S_, 0)]
    for a, c in zip(R[:-1], R[1:]): p, q_ = fr.w(*a), fr.w(*c); WALLS.append([*map(float, (*p, *q_, yg - 2, top))])
TREE = STRtree([Polygon(b['ring']).buffer(0) for b in BL])
def neighbour(x, z, own, y):
    for i in TREE.query(Point(x, z)):
        b = BL[i]
        if b['id'] != own and not b.get('open') and b['eave'] > y and TREE.geometries[i].contains(Point(x, z)): return True
    return False
ENTB = {}
for e in ENT: ENTB.setdefault(e['building'], []).append(e)
def flat_building(m, b, style, floors, tint, base=None, parapet=.45, mix=None):
    """Any flat roofed building: bays on every facade of its real outline."""
    from shapely.geometry.polygon import orient
    pg = orient(Polygon(b['ring']).buffer(0).simplify(.12), -1); yg = b['yg']; eave = b['eave'] if b['eave'] - yg > 2.2 else b['top']; base = .15 if base is None else base; h = (eave - parapet - yg - base) / floors; c = np.array(pg.exterior.coords); tone = tuple(lin(tint) / lin('#cfccc4')); tint = T(tint, 'plaster'); fr = Frame((0, 0), (1, 0), (0, 1)); es = ENTB.get(b['id'], [])
    for a, d in zip(c[:-1], c[1:]):
        e = d - a; L_ = np.hypot(*e); 
        if L_ < .05: continue
        n = np.array([e[1], -e[0]]) / L_; mid = (a + d) / 2
        if (Point(*(mid + n * .1)).within(pg)): n = -n
        lo = min(yg, b['y0']) - .6; WALLS.append([*map(float, (*a, *d, lo, eave))])
        # walking direction with the outside on the right (x right, z down): right of d is (-dz, dx)
        p, q = (a, d) if np.dot((-e[1], e[0]), n) > 0 else (d, a); u = (q - p) / L_
        hide = [neighbour(*(p + u * L_ * t + n * .35), b['id'], yg + base + .5 * h) for t in (.2, .5, .8)]
        if all(hide): continue
        k = round(L_ / W)
        if L_ < 1.9 or sum(hide) >= 2:
            F = [[p[0], lo, p[1]], [q[0], lo, q[1]], [q[0], eave, q[1]], [p[0], eave, p[1]]]; nn = [n[0], 0, n[1]]; f = np.cross(np.subtract(F[1], F[0]), np.subtract(F[3], F[0])); m.add(F, [nn] * 4, [[0, lo], [L_, lo], [L_, eave], [0, eave]], [[0, 1, 2], [0, 2, 3]] if f @ nn > 0 else [[0, 2, 1], [0, 3, 2]], 'plaster', tint=tint, p1=1)
        else:
            k = max(1, k)
            def nm(i, f, n_, p=p, u=u, L_=L_):
                x = p + u * (i + .5) * L_ / n_
                if f == 0 and any(np.hypot(e_['x'] - x[0], e_['z'] - x[1]) < L_ / n_ * .5 + .9 for e_ in es): return 'pan_3' if style != 'shop' else 'shop_3'
                r = rng.random()
                if style == 'shop': return 'shop_0' if r < .55 else 'shop_1'
                if style == 'low': return 'shop_1' if r < .6 else 'pan_3'
                if style == 'garage': return 'shop_2' if L_ > 8 else 'pan_3'
                if style == 'school': return 'pan_0' if r < .8 else 'pan_2'
                if style == 'office': return 'pan_0'
                return f'pan_{[0, 1, 2, 0][(i * 3 + 1) % 4]}'
            run(fr, p, q, yg + base + SL * 0 + (.2 * h / H), nm, k, tone, floors, h)
            F = [[p[0], lo, p[1]], [q[0], lo, q[1]], [q[0], yg + base, q[1]], [p[0], yg + base, p[1]]]; nn = [n[0], 0, n[1]]; f = np.cross(np.subtract(F[1], F[0]), np.subtract(F[3], F[0])); I = [[0, 1, 2], [0, 2, 3]] if f @ nn > 0 else [[0, 2, 1], [0, 3, 2]]; m.add(F, [nn] * 4, [[0, lo], [L_, lo], [L_, yg + base], [0, yg + base]], I, 'plaster', tint=T('#a9a69d', 'plaster'), p1=1)
            ye = yg + base + floors * h; F = [[p[0], ye, p[1]], [q[0], ye, q[1]], [q[0], eave, q[1]], [p[0], eave, p[1]]]; m.add(F, [nn] * 4, [[0, ye], [L_, ye], [L_, eave], [0, eave]], I, 'plaster', tint=tint, p1=1)
    inner = pg.buffer(-.28, join_style=2); cov = ROOFS.classify(b) or ('gravel', '#cfcac0')
    m.flat(inner, eave - .18, cov[0], tint=cov[1]); rim = pg.buffer(.05, join_style=2).difference(inner); m.flat(rim, eave + .02, 'metal', tint='#a9abaa')
    for g in [pg.buffer(.05, join_style=2)]: cc = np.array(g.exterior.coords); m.prism(g.exterior.coords, eave - .22, eave + .02, 'metal', r=0, top=False, tint='#a4a6a5')
    for g in getattr(inner, 'geoms', [inner]):
        cc = np.array(g.exterior.coords)
        for a, d in zip(cc[:-1], cc[1:]): m.quad((a[0], eave - .18, a[1]), (d[0], eave - .18, d[1]), (d[0], eave + .02, d[1]), (a[0], eave + .02, a[1]), 'metal', tint='#9ea09f')
        if g.area > 60:
            x0, z0, x1, z1 = g.bounds
            for i in range(int(min(10, g.area / 60))):
                x, z = rng.uniform(x0, x1), rng.uniform(z0, z1)
                if g.buffer(-1.2).contains(Point(x, z)):
                    m.push(x, eave - .2, z, ry=rng.choice([0, .19]))
                    if i % 3 == 0 and style != 'garage': m.lathe([[.55, 0], [.55, .3], [.5, .34], [.42, .5], [.25, .62], [0, .66]], 'paint', n=20, tint='#e9ebea')
                    elif i % 3 == 1: m.box(-.3, 0, -.3, .3, .75, .3, 'metal', r=.02); m.box(-.36, .75, -.36, .36, .82, .36, 'metal', r=.01)
                    else: m.lathe([[.07, 0], [.07, .6], [.12, .62], [.12, .7], [0, .72]], 'metal', n=12)
                    m.pop()
    for e in es:
        if any(Point(e['x'], e['z']).distance(LineString(c)) < .6 for _ in (0,)): put(f'entry_{0 if b["kind"] != "row" else 1}', e['x'] + math.sin(e['heading']) * .05, yg + .12 if e['y'] < yg - .6 else e['y'] + .12, e['z'] + math.cos(e['heading']) * .05, e['heading'], 1, 1, (1, 1, 1), rng.choice(['#7a4a32', '#44566a', '#6b3a34', '#4b6350', '#8c7a5c'])); ACCESS.append(dict(x=e['x'], z=e['z'], y=e['y'], heading=e['heading'], building=b['id'], addr=e.get('addr'), kind='door'))
def decks():
    return DECKS
def canopy(m, b):
    """Open shelters: thin roof on a few steel posts, planted roof with a light edge."""
    pg = Polygon(b['ring']).buffer(0); y = b['eave']; m.prism(pg.exterior.coords, y - .26, y, 'concrete_smooth', r=0, bottom=True, tint=T('#aaa79c', 'concrete_smooth')); m.flat(pg.buffer(-.35), y + .02, 'gravel', tint=T('#8a5a42', 'gravel')); g = next((q for q in (pg.buffer(-k) for k in (.7, .3, .1, 0)) if not q.is_empty), pg); g = max(getattr(g, 'geoms', [g]), key=lambda a: a.area).exterior; n = max(4, int(g.length / 5.5))
    for i in range(n): p = g.interpolate(i / n, normalized=True); m.tube([(p.x, b['yg'] - .2, p.y), (p.x, y - .2, p.y)], .07, 'metal', n=8, tint='#6e7376')
def bike_shelter(m, b):
    """Long bicycle shelter beside the water play: thin flat roof, grey back wall towards the car park, open towards the lawn (docs/REFERENZ_ORT.md)."""
    a, e = np.array([-39.574, -107.121]), np.array([-9.618, -112.944]); L_ = np.hypot(*(e - a)); d = (e - a) / L_; D = 5.0; yg = b['yg']; y = yg + 2.55; c = a + d * L_ / 2 + np.array([-d[1], d[0]]) * D / 2; ry = math.atan2(-d[1], d[0]); m.push(c[0], 0, c[1], ry=ry); h = L_ / 2
    g = T('#8f918e', 'plaster'); m.box(-h, yg - .5, -D / 2, h, y, -D / 2 + .18, 'plaster', r=0, faces='xXzZ', tint=g, p1=1)
    for s in (-1, 1): x = s * (h - .09); m.box(x - .09, yg - .5, -D / 2, x + .09, y, -.3, 'plaster', r=0, faces='xXZ', tint=g, p1=1)
    m.box(-h - .25, y, -D / 2 - .2, h + .25, y + .2, D / 2 + .25, 'paint', r=0, tint=T('#b9b8b0', 'paint')); m.quad((-h, y + .21, D / 2), (h, y + .21, D / 2), (h, y + .21, -D / 2), (-h, y + .21, -D / 2), 'gravel', uv=[[0, D], [L_, D], [L_, 0], [0, 0]], tint='#b8a890')
    m.box(-h, yg - .4, -D / 2, h, yg + .03, D / 2, 'concrete_smooth', r=0, faces='xXZY', tint=T('#9a968c', 'concrete_smooth'))
    for x in np.linspace(-h + .3, h - .3, 9): m.tube([(x, yg, D / 2 - .15), (x, y, D / 2 - .15)], .05, 'metal', n=6, tint='#7c8184')
    m.pop(); w = lambda u, v: (float(c[0] + d[0] * u - d[1] * v), float(c[1] + d[1] * u + d[0] * v))
    WALLS.append([*w(-h, -D / 2 + .09), *w(h, -D / 2 + .09), yg - .5, y]); [WALLS.append([*w(s * (h - .09), -D / 2), *w(s * (h - .09), -.3), yg - .5, y]) for s in (-1, 1)]; DECKS.append([float(c[0]), yg - .18, float(c[1]), h, .21, D / 2, ry]); DECKS.append([float(c[0]), y + .1, float(c[1]), h + .2, .1, D / 2 + .2, ry])
def shells(skip):
    """Context: real hulls with facade attributes (bay and storey coordinates) and tiled roofs with gutters."""
    f = open(WD + 'building_shells.glb', 'rb').read(); n = struct.unpack('<I', f[12:16])[0]; J = json.loads(f[20:20 + n]); bo = 20 + n + 8; out = {}
    def rd(i):
        a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; dt = {5125: '<u4', 5123: '<u2', 5126: '<f4'}[a['componentType']]; k = {'SCALAR': 1, 'VEC3': 3}[a['type']]; o = bo + v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride')
        if st and st != k * 4: return np.ndarray((a['count'], k), dt, f, o, (st, 4)).copy()
        return np.frombuffer(f, dt, a['count'] * k, o).reshape(-1, k).copy()
    for nd in J['nodes']:
        if 'mesh' not in nd: continue
        bid, part = nd['name'].split('_')
        if bid in skip: continue
        for p in J['meshes'][nd['mesh']]['primitives']: P = rd(p['attributes']['POSITION']).astype('f8'); I = rd(p['indices']).reshape(-1, 3).astype('i8'); out.setdefault(bid, {})[part] = (P, I)
    return out
FACADE = 10
WCOL = {'house': ['#e9e3d3', '#e6d9bd', '#dfd6c8', '#ece9e1', '#d9c9a8', '#e3cfae', '#cfd2c8', '#e8d8c4'], 'row': ['#e6e0d0', '#ddd2ba', '#e9e6dd', '#d4cbb9'], 'slab': ['#dad5ca', '#e1dccf', '#d3cfc6', '#e2d9c6', '#cfd3d2'], 'tower': ['#d6d2c8', '#dcd8cf'], 'commercial': ['#c9c8c4', '#d8d6d0', '#b9bcbd', '#cfc9bd', '#a9adb0'], 'other': ['#c9c4b8', '#b5b0a4'], 'garage': ['#cfcbc2'], 'school': ['#ddd8cb', '#e2dfd6'], 'church': ['#dcd6c8']}
RCOL = ['#ffffff', '#e0d2c8', '#c9b9ae', '#f0dccd', '#b5aaa4', '#9a8f8b']
SQ = ((np.array([194.1, 15.0]), np.array([224.6, 9.1]), 9, 10.5), (np.array([224.7, 9.5]), np.array([241.6, 6.2]), 5, 11.2)); YF = 6.98  # side of the shopping centre (b524) towards the square: line, bays, top
def shop_fronts(m):
    """Shop fronts below the canopy, which landmarks.py builds; the passage is open, so the collision wall goes round it."""
    w = []
    for e, (a, c, k, top) in enumerate(SQ):
        L_ = np.hypot(*(c - a)); u = (c - a) / L_; n = np.array([u[1], -u[0]]); ry = math.atan2(n[0], n[1]); pt = lambda s, d=0.: a + u * s * L_ / k + n * d; seg = lambda p, q: w.append([*map(float, (*p, *q, YF - 2, top))])
        for i in range(k): v = (0, 1, 0, 0, 1, 0, 2, 0, 3, 1, 0, 1, 0, 3)[i + e * 9]; x = pt(i + .5); put(f'front_{v}', x[0], YF, x[1], ry, L_ / k / W, 2.80 / H, seed=(i * .37 + e * .2) % 1)
        for ya, yb, t_ in ((YF - 2, YF - .18, '#a9a69d'), (YF + 2.76, top, '#c9c7bf')): m.add([[c[0], ya, c[1]], [a[0], ya, a[1]], [a[0], yb, a[1]], [c[0], yb, c[1]]], [[n[0], 0, n[1]]] * 4, [[0, ya], [L_, ya], [L_, yb], [0, yb]], [[0, 1, 2], [0, 2, 3]], 'plaster', tint=T(t_, 'plaster'), p1=1)
        if e == 0: P = [pt(0), pt(6.05), pt(6.05, -3.2), pt(6.95, -3.2), pt(6.95), pt(k)]
        else: P = [pt(0), pt(k)]
        if e == 0: q = pt(6.5, -1.6); DECKS.append([float(q[0]), YF - .18, float(q[1]), L_ / k / 2, .20, 1.75, math.atan2(-u[1], u[0])])  # floor of the passage: there is no terrain below the house
        [seg(p, q) for p, q in zip(P[:-1], P[1:])]
    return w
def shell_building(m, bid, parts, lodroof=True):
    b = B[bid]; r = np.random.default_rng(int(bid[1:])); kind = b['kind'] if b['kind'] in WCOL else 'other'; wc = lin(r.choice(WCOL[kind])); yg = b['yg']; hgt = b['eave'] - yg; lv = b.get('levels') or 0; 
    if b.get('open'): return canopy(m, b)
    sh = 2.85 if kind in ('house', 'row') else 2.8 if kind in ('slab', 'tower') else 3.6; nl = max(1, round((hgt - .25) / sh)); 
    if lv and abs(lv - nl) < 2: nl = int(lv)
    sh = np.clip((hgt - .25) / nl, 2.3, 6.3); win = hgt > 2.6 and b['kind'] not in ('garage', 'other') ; style = {'house': 0, 'row': 0, 'slab': 1, 'tower': 1, 'school': 2, 'commercial': 3, 'church': 4}.get(kind, 4); style = 4 if not win else style; bw = {0: 2.9, 1: 3.4, 2: 3.2, 3: 4.2, 4: 3}[style]
    if 'wall' in parts:
        P, I = parts['wall']; T = P[I]; n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); ar = np.linalg.norm(n, axis=1); ok = ar > 1e-6; T, n = T[ok], n[ok] / ar[ok, None]; key = np.round(np.arctan2(n[:, 0], n[:, 2]) * 30).astype(int); off = np.round((T.mean(1) * n).sum(1) * 2).astype(int); grp = {}
        for i, k in enumerate(zip(key, off)): grp.setdefault(k, []).append(i)
        for g in grp.values():
            t = T[g]; nn = n[g].mean(0); nn[1] = 0
            if bid == 'b524' and nn[2] < -.9 and t[..., 2].mean() < 15.1 and t[..., 0].mean() > 194.3: continue  # shop_fronts
            nn /= np.linalg.norm(nn) + 1e-9; ux = np.array([nn[2], 0, -nn[0]]); u = t @ ux; lo, hi = u.min(), u.max(); L_ = hi - lo; k = int(L_ / bw + .25)
            has = k >= 1 and win and L_ > 1.8; w = L_ / k if has else 1; U = np.stack([(u - lo) / w if has else u - lo, (t[..., 1] - yg - .25) / sh if has else t[..., 1]], -1).reshape(-1, 2); q = t.reshape(-1, 3); 
            m.add(q, [nn] * len(q), U, np.arange(len(q)).reshape(-1, 3), 'plaster' if style not in (2, 4) else 'concrete_smooth', tint=wc, kind=20 + min(nl, 60) if has else 0, p1=int(np.clip(w * 30, 1, 255)) if has else 1, p2=int(np.clip(sh * 30, 1, 255)) if has else 0, ao=(style * 40 + r.integers(0, 39)) / 255 if has else 1)
    if 'roof' in parts:
        P, I = parts['roof']; T = P[I]; n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); ar = np.linalg.norm(n, axis=1); ok = ar > 1e-6; T, n = T[ok], n[ok] / ar[ok, None]; n[n[:, 1] < 0] *= -1; cov = ROOFS.classify(b) or ('gravel' if b['roof'] == 'flat' else 'roof_tiles', r.choice(RCOL)); rc = lin(cov[1]); fl = cov if cov[0] != 'roof_tiles' else ('gravel', '#c9c4ba'); pit = cov[0] if cov[0] in ('roof_tiles', 'corrugated') else 'corrugated'; rc = rc if pit == cov[0] else lin('#b9bcc0'); E = {}
        for t, nn in zip(T, n):
            f = np.cross(t[1] - t[0], t[2] - t[0]); t = t if f @ nn > 0 else t[::-1]; flat = nn[1] > .985; 
            if flat: m.add(t, [nn] * 3, t[:, [0, 2]], [[0, 1, 2]], fl[0], tint=fl[1]); continue
            dn = np.array([nn[0], 0, nn[2]]); dn /= np.linalg.norm(dn) + 1e-9; sl = dn * nn[1] - np.array([0, 1, 0]) * np.hypot(nn[0], nn[2]); ac = np.cross(nn, sl); m.add(t, [nn] * 3, np.stack([t @ ac, -(t @ sl)], 1), [[0, 1, 2]], pit, tint=rc)
            for a, c in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])): ka, kc = tuple(np.round(a * 20).astype(int)), tuple(np.round(c * 20).astype(int)); kk = (min(ka, kc), max(ka, kc)); E.setdefault(kk, []).append((a, c, nn, sl, t.mean(0)))
        ridge = None
        for v in E.values():
            if len(v) == 1:
                a, c, nn, sl, ce = v[0]; L_ = np.linalg.norm(c - a)
                if L_ < 1.2: continue
                if abs(a[1] - c[1]) < .1 * L_ and a[1] < ce[1]:  # eaves gutter and fascia
                    o = np.array([nn[0], 0, nn[2]]); o /= np.linalg.norm(o) + 1e-9; p, q = a + o * .06 - (0, .05, 0), c + o * .06 - (0, .05, 0); m.sweep([p, q], [[-.07, 0], [-.06, -.055], [0, -.08], [.06, -.055], [.07, 0]], 'metal', cap=False, tint='#9aa09c')
                else: d = (c - a) / L_; m.bar([a - (0, .08, 0), c - (0, .08, 0)], .04, .2, 'wood', r=0, tint='#b8ab98')
            elif len(v) == 2 and v[0][2] @ v[1][2] < .9 and abs(v[0][0][1] - v[0][1][1]) < .2 and v[0][0][1] > v[0][4][1]:
                a, c = v[0][0], v[0][1]; L_ = np.linalg.norm(c - a)
                if L_ > 1: m.sweep([a, c], [[-.14, -.05], [.14, -.05], [.1, .05], [0, .08], [-.1, .05]], pit, cap=True, tint=rc * .9)
                if L_ > 4 and (ridge is None or L_ > ridge[0]): ridge = (L_, a, c)
        if ridge and kind in ('house', 'row', 'slab'):  # chimney near the ridge
            L_, a, c = ridge; p = a + (c - a) * r.uniform(.25, .75); m.push(*p, ry=math.atan2(c[0] - a[0], c[2] - a[2])); m.box(-.28, -1.2, -.4, .28, .95, .4, 'plaster', r=.02, tint='#c9c2b4'); m.box(-.34, .95, -.46, .34, 1.03, .46, 'concrete_smooth', r=.01); m.lathe([[.1, 1.0], [.1, 1.3], [.14, 1.32], [.14, 1.36], [0, 1.4]], 'metal', n=10); m.pop()
def build():
    U, G = {}, Mesh(); core = {}
    def tile(b): r = np.array(b['ring']).mean(0); s = 128 if b['core'] else 256; return f"{'c' if b['core'] else 'x'}_{int((r[0] + 540) // s)}_{int((r[1] + 520) // s)}"
    def T(b): return U.setdefault(tile(b), Mesh())
    done = set()
    for k in SLABS: slab_building(T(B[k]), G, k); done.add(k)
    for k in TOWERS: tower(T(B[k]), k); done.add(k)
    F = {**{k: ('block', 4, t, 1.9) for k, t in zip(('b438', 'b425', 'b408', 'b235', 'b250', 'b263', 'b324', 'b340', 'b358'), ('#ded8ca', '#ddd7c9', '#dfd9cb', '#e2dccb', '#e0dac9', '#e1dbcb', '#d9d5c9', '#dad6ca', '#d8d4c8'))}, **{b['id']: ('row', 2, '#d9d3c4', .1) for b in BL if b['core'] and b['kind'] == 'row' and b['roof'] == 'flat'}, 'b513': ('shop', 1, '#c9c5bb', .1), 'b510': ('low', 1, '#cfcabf', .1), 'b519': ('shop', 1, '#cdc8bc', .1), 'b541': ('school', 1, '#d2cec4', .1), 'b545': ('shop', 1, '#d0ccc2', .1), 'b555': ('low', 1, '#c9c4b9', .1), 'b446': ('school', 1, '#d6cdbb', .1), 'b411': ('school', 1, '#c9c2b2', .1), 'b322': ('school', 1, '#cbc5b6', .1), 'b343': ('low', 1, '#cfc9bb', .1), 'b403': ('garage', 1, '#c6c1b6', .05), 'b228': ('garage', 1, '#c6c1b6', .05), 'b201': ('low', 1, '#c8c3b8', .05), 'b404': ('low', 1, '#c8c3b8', .05), 'b323': ('low', 1, '#c8c3b8', .05), 'b278': ('block', 8, '#d8d3c6', .9), 'b526': ('office', 10, '#c9ccca', .6), 'b197': ('office', 3, '#cfccc4', .6)}
    for k, (st, n, t, ba) in F.items():
        if k in B: flat_building(T(B[k]), B[k], st, n, t, ba, parapet=.45 if st != 'low' and st != 'garage' else .3); done.add(k)
    bike_shelter(T(B['b316']), B['b316']); done.add('b316')
    # balconies of the 4 storey blocks: LiDAR shows them 1.7 m deep at both ends of the south side
    for k in ('b438', 'b425', 'b408', 'b235', 'b250', 'b263', 'b324', 'b340', 'b358'):
        b = B[k]; fr = frame_of(b['ring']); q = fr.inv(b['ring']); S_ = 10.38; yg = b['yg']; h = (b['eave'] - .45 - yg - 1.9) / 4
        for v in (2.0, 15.6):
            for f in range(4): w = fr.w(S_, v); put('balc', w[0], yg + 1.9 + (f) * h + .2 * h / H, w[1], math.atan2(fr.U[0], fr.U[1]), .98, h / H, (1, 1, 1), OCHRE[int(k[1:]) % 3])
    S = shells(done)
    for bid, parts in S.items():
        shell_building(T(B[bid]), bid, parts)
        b = B[bid]
        if b.get('open'): continue
        c = np.array(b['ring'] + [b['ring'][0]]); sq = bid == 'b524'; [WALLS.append([*map(float, (*a, *d, b['y0'] - 1, b['eave']))]) for a, d in zip(c[:-1], c[1:]) if np.hypot(*(d - a)) > .2 and not (sq and np.hypot(*(d - a)) > 16 and (a[1] + d[1]) / 2 < 13)]; sq and WALLS.extend(shop_fronts(T(B[bid])))
        for e in ENTB.get(bid, []):
            if e['kind'] != 'garage': put(f"entry_{0 if b['kind'] in ('slab', 'tower', 'commercial', 'school') else 1}", e['x'] + math.sin(e['heading']) * .05, e['y'] + .12, e['z'] + math.cos(e['heading']) * .05, e['heading'], 1, 1, (1, 1, 1), rng.choice(['#7a4a32', '#44566a', '#6b3a34', '#4b6350', '#8c7a5c'])); ACCESS.append(dict(x=e['x'], z=e['z'], y=e['y'], heading=e['heading'], building=bid, addr=e.get('addr'), kind='door'))
    return U, G
if __name__ == '__main__':
    import pickle, time; t = time.time(); U, G = build(); pickle.dump((U, G, PLACE, ACCESS, WALLS, DECKS, SITE), open(ROOT + '/test-out/city/buildings.pkl', 'wb'))
    print('unique tris', sum(tris(m) for m in U.values()), len(U), {k: tris(m) for k, m in U.items()}); print('instances', sum(map(len, PLACE.values())), {k: len(v) for k, v in PLACE.items()}); print('walls', len(WALLS), 'decks', len(DECKS), round(time.time() - t, 1), 's')
