"""Facade modules. Local frame: x along the facade (centred), y from finished floor, z outward, 0 = outer face of the wall. lod 0 near, 1 middle, 2 far."""
import json, math, os, numpy as np
from kit import *
W, H, SL = 3.5208, 2.72, .20  # bay, storey, slab thickness
CON, SMO, WAS, PLA, PNT, MET = 'concrete_board', 'concrete_smooth', 'washed_concrete', 'plaster', 'paint', 'metal'
FR = '#e9e7e0'; DK = '#3c3f42'; STEEL = '#8d9194'
_LY = ROOT + '/ref/ready/textures/layers.json'; MEAN = {k: np.array(v['mean']) for k, v in json.load(open(_LY if os.path.exists(_LY) else ROOT + '/public/textures/layers.json')).items()}
def T(c, mat): """Tint that gives colour c (sRGB) after multiplication with the mean of the layer."""; return np.clip(lin(c) / MEAN[mat], 0, 1)
# estate palette, read from photographs (docs/REFERENZ_ORT.md)
BAND, CREAM, BLUE, POST, TAUPE, FILL, LIFT, FOOT, BASE, YELLOW = '#dcd9d0', '#e0dbd0', '#55708c', '#4c5454', '#8f776c', '#a9aca6', '#b39b80', '#8a837c', '#74756a', '#dcc690'
HS = H - SL  # clear storey height; the blue line sits below the parapet of the next storey
PAR, TOP = .90, 2.32  # upper edge of the parapet, upper edge of the opening
def wall(m, x0, x1, y0, y1, z, holes, mat, t=.18, lod=0, rev=None, **k):
    """Wall front at z with rectangular holes [(x0,y0,x1,y1)], and reveals of depth t behind it."""
    xs = sorted({x0, x1, *[h[0] for h in holes], *[h[2] for h in holes]}); ys = sorted({y0, y1, *[h[1] for h in holes], *[h[3] for h in holes]})
    for i in range(len(xs) - 1):
        run = None
        for j in range(len(ys) - 1):
            cx, cy = (xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2
            if any(h[0] < cx < h[2] and h[1] < cy < h[3] for h in holes): continue
            a, b, c, d = xs[i], ys[j], xs[i + 1], ys[j + 1]; m.quad((a, b, z), (c, b, z), (c, d, z), (a, d, z), mat, uv=[[a, b], [c, b], [c, d], [a, d]], **k)
    rk = dict(k); rk['tint'] = rev or k.get('tint', (1, 1, 1))
    for a, b, c, d in holes:
        m.quad((a, b, z), (a, b, z - t), (a, d, z - t), (a, d, z), mat, **{**rk}) if False else None
        m.quad((a, b, z - t), (a, b, z), (a, d, z), (a, d, z - t), mat, **rk); m.quad((c, b, z), (c, b, z - t), (c, d, z - t), (c, d, z), mat, **rk)
        m.quad((a, d, z), (c, d, z), (c, d, z - t), (a, d, z - t), mat, **rk)
        if b > y0 + 1e-3: m.quad((a, b, z - t), (c, b, z - t), (c, b, z), (a, b, z), mat, **rk)
def window(m, x0, y0, x1, y1, z, lod=0, panes=(1,), col=FR, blind=True, door=False, sill=True, idx=0, mat=PNT, handle=True):
    """Frame set into a hole; z = front of the frame. panes = relative widths. Glass shows a mapped room, blind runs in front of it."""
    f, s, d = .055, .052, .06; col = dict(tint=col)
    gz = z - .03
    if lod >= 2: m.quad((x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), PNT, uv=[[x0, y0], [x1, y0], [x1, y1], [x0, y1]], kind=ROOM, p1=1, p2=idx)
    else:
        r = 0
        def fr(a, b, c, e, zz, dd, rr=r): m.box(a, b, zz - dd, c, e, zz, mat, r=rr, faces='xXyYZ' if lod == 0 else 'XxyYZ', **col)
        if lod == 0:
            fr(x0, y0, x0 + f, y1, z, d); fr(x1 - f, y0, x1, y1, z, d); fr(x0 + f, y1 - f, x1 - f, y1, z, d); fr(x0 + f, y0, x1 - f, y0 + f, z, d)
        w = (x1 - x0) / sum(panes); x = x0
        for i, p in enumerate(panes):
            a, b = x, x + p * w; x = b; A = a + (f * .55 if i == 0 else 0); B_ = b - (f * .55 if i == len(panes) - 1 else 0); Y0, Y1 = y0 + f * .55, y1 - f * .55; zz = z + .014; kick = .0 if not door else .12
            if lod == 0:
                fr(A, Y0, A + s, Y1, zz, d); fr(B_ - s, Y0, B_, Y1, zz, d); fr(A + s, Y1 - s, B_ - s, Y1, zz, d); fr(A + s, Y0, B_ - s, Y0 + s + kick, zz, d)
                if handle and (i == 0 or door): hx = B_ - s * .5 if i % 2 == 0 else A + s * .5; hy = (Y0 + 1.02) if door else (Y0 + Y1) / 2; m.box(hx - .011, hy - .01, zz, hx + .011, hy + .11, zz + .035, MET, r=0, faces='xXYyZ', tint='#c9cbcc')
            else:
                for q in ((a, y0, a + .06, y1), (b - .06, y0, b, y1), (a + .06, y1 - .06, b - .06, y1), (a + .06, y0, b - .06, y0 + .06 + kick)): m.quad((q[0], q[1], z), (q[2], q[1], z), (q[2], q[3], z), (q[0], q[3], z), PNT, **col)
            e = s if lod == 0 else .05; g = (A + e - .004, Y0 + e + kick - .004, B_ - e + .004, Y1 - e + .004); m.quad((g[0], g[1], gz), (g[2], g[1], gz), (g[2], g[3], gz), (g[0], g[3], gz), PNT, uv=[[g[0], g[1]], [g[2], g[1]], [g[2], g[3]], [g[0], g[3]]], kind=ROOM, p1=0, p2=idx)
    if blind and lod < 2:
        zb = z + .045; h = y1 - y0
        m.add([[x0 + .02, y0, zb], [x1 - .02, y0, zb], [x1 - .02, y1, zb], [x0 + .02, y1, zb]], [[0, 0, 1]] * 4, [[x0, h], [x1, h], [x1, 0], [x0, 0]], [[0, 1, 2], [0, 2, 3]], PNT, kind=BLIND, p1=int(h * 50), p2=idx)
        if lod == 0:
            for x in (x0 + .012, x1 - .012): m.box(x - .012, y0, z + .02, x + .012, y1, z + .062, MET, r=0, faces='xXZ', tint='#b7b8b6')
    if sill and not door: m.box(x0 - .03, y0 - .035, z - .02, x1 + .03, y0 - .002, z + (.24 if lod < 2 else .2), PNT, r=0, faces='xXyYZ' if lod == 0 else 'YZ', tint='#a9a9a5')
def rail_rods(m, x0, x1, y0, y1, z, col, lod, gap=.12):
    m.bar([(x0, y1, z), (x1, y1, z)], .045, .03, PNT, tint=col); m.bar([(x0, y0 + .06, z), (x1, y0 + .06, z)], .035, .012, PNT, tint=col)
    n = int((x1 - x0) / gap)
    if lod == 0:
        for i in range(n): x = x0 + (i + .5) * (x1 - x0) / n; m.box(x - .006, y0 + .06, z - .006, x + .006, y1 - .01, z + .006, PNT, r=0, faces='xXzZ', tint=col)
    for x in (x0 + .03, x1 - .03): m.box(x - .02, y0 - .1, z - .02, x + .02, y1, z + .02, PNT, r=.003 if lod == 0 else 0, faces='xXzZ', tint=col)
def slab(m, D, lod, mat=SMO, drip=True, back=-.3, front=.0, **k):
    """Floor slab of the storey (top y=0) from the wall out to z=D."""
    m.box(-W / 2, -SL, back, W / 2, 0, D + front, mat, r=.01 if lod == 0 else 0, faces='yYZ', **k)
def awning(m, x0, x1, y, z, L_=1.9, lod=0, drop=.42):
    a = math.radians(24); dy, dz = -math.sin(a), math.cos(a); n = [0, dz, -dy]
    if lod == 0: m.tube([(x0, y, z), (x1, y, z)], .05, PNT, n=10, tint='#dcd9d0'); 
    for sgn in (1, -1):
        P = [[x0 + .05, y - .02, z], [x1 - .05, y - .02, z], [x1 - .05, y - .02 + dy * L_, z + dz * L_], [x0 + .05, y - .02 + dy * L_, z + dz * L_]]; m.add(P, [[v * sgn for v in n]] * 4, [[x0, 0], [x1, 0], [x1, L_], [x0, L_]], [[0, 2, 1], [0, 3, 2]] if sgn > 0 else [[0, 1, 2], [0, 2, 3]], 'fabric', kind=AWNING)
        if lod < 2:
            e = [0, y - .02 + dy * L_, z + dz * L_]; P = [[x0 + .05, e[1] - .2, e[2]], [x1 - .05, e[1] - .2, e[2]], [x1 - .05, e[1], e[2]], [x0 + .05, e[1], e[2]]]; m.add(P, [[0, 0, sgn]] * 4, [[x0, L_], [x1, L_], [x1, L_], [x0, L_]], [[0, 1, 2], [0, 2, 3]] if sgn > 0 else [[0, 2, 1], [0, 3, 2]], 'fabric', kind=AWNING)
def band(m, z, lod, slit=False, board=True, col=BAND, blue=True, y1=PAR, t=.10, back_=True):
    """Parapet band in front of the slab, board under the opening, blue line under the next band. z = outer face."""
    w2 = W / 2; c = T(col, PLA); m.quad((-w2, -SL - .05, z), (w2, -SL - .05, z), (w2, y1, z), (-w2, y1, z), PLA, uv=[[-w2, -SL], [w2, -SL], [w2, y1], [-w2, y1]], tint=c, p1=1)
    if lod < 2:
        m.quad((-w2, y1, z), (w2, y1, z), (w2, y1, z - t), (-w2, y1, z - t), PLA, tint=c, p1=1)
        if back_: m.quad((w2, 0, z - t), (-w2, 0, z - t), (-w2, y1, z - t), (w2, y1, z - t), PLA, tint=c * .92, p1=1)
    if lod == 0: m.quad((w2 - .012, -SL - .05, z + .002), (w2, -SL - .05, z + .002), (w2, y1, z + .002), (w2 - .012, y1, z + .002), 'rubber', tint='#55544f')
    if board and lod < 2: m.box(-w2, y1 - .05, z, w2, y1, z + .14, PNT, r=0, faces='yYZ', tint=T('#d5d5cf', PNT), p1=1)
    if slit: m.quad((-1.0, .70, z + .003), (1.0, .70, z + .003), (1.0, .80, z + .003), (-1.0, .80, z + .003), 'rubber', tint='#1f1d1c')
    if blue:
        if lod < 2: m.box(-w2, TOP, z - .10, w2, HS - .05, z + .012, PNT, r=0, faces='yzZ', tint=T(BLUE, PNT))
        else: m.quad((-w2, TOP, z), (w2, TOP, z), (w2, HS - .05, z), (-w2, HS - .05, z), PNT, tint=T(BLUE, PNT))
def deck(m, D, lod):
    """Walking surface and ceiling of a recessed storey."""
    w2 = W / 2; m.quad((-w2, .004, D), (w2, .004, D), (w2, .004, 0), (-w2, .004, 0), SMO, uv=[[-w2, D], [w2, D], [w2, 0], [-w2, 0]], tint='#a9a59c'); m.quad((-w2, HS, 0), (w2, HS, 0), (w2, HS, D), (-w2, HS, D), PLA, tint=T('#b9b7b0', PLA))
def loggia(lod=0, deep=False, open_=False):
    """Recessed balcony, symmetric: light cheeks, living room glazing behind, closed parapet. open_: wall comes from the interior package."""
    m = Mesh(); D = 3.3 if deep else 1.6; w2 = W / 2; c = T(BAND, PLA); wc = T('#a59a90', PLA)
    if lod == 2:
        band(m, D, 2)
        if not open_: m.quad((-w2, -SL, .0), (w2, -SL, .0), (w2, HS, .0), (-w2, HS, .0), PNT, uv=[[-w2, -SL], [w2, -SL], [w2, HS], [-w2, HS]], kind=ROOM, p1=1, p2=1)
        for x in (-w2, w2 - .07): m.quad((x, PAR, D), (x + .07, PAR, D), (x + .07, TOP, D), (x, TOP, D), PLA, tint=c, p1=1)
        for x in (-w2, w2):  # cheeks and ceiling: without them an oblique look from afar goes straight through the house
            q = [(x, PAR, 0), (x, PAR, D), (x, HS, D), (x, HS, 0)]; m.quad(*(q if x > 0 else q[::-1]), PLA, tint=c, ao=.6, p1=1)
        m.quad((-w2, HS, 0), (w2, HS, 0), (w2, HS, D), (-w2, HS, D), PLA, tint=T('#b9b7b0', PLA), ao=.5); return m
    if not open_:
        ho = [(-1.34, .02, -.42, 2.28), (-.42, .55, 1.34, 2.28)]; wall(m, -w2, w2, -SL, HS, 0, ho, PLA, lod=lod, tint=wc, p1=1)
        window(m, *ho[0], -.1, lod, (1,), FR, door=True, idx=0); window(m, *ho[1], -.1, lod, (1.1, .9), FR, idx=1)
    deck(m, D, lod)
    for s in (-1, 1):
        x = s * (w2 - .07); q = [(x, 0, 0), (x, 0, D), (x, HS, D), (x, HS, 0)]; m.quad(*(q if s > 0 else q[::-1]), PLA, tint=c, p1=1); a, b = sorted((x, s * w2)); m.quad((a, PAR, D), (b, PAR, D), (b, TOP, D), (a, TOP, D), PLA, tint=c, p1=1)
    band(m, D, lod); return m
def win(lod=0):
    """Flat facade bay between the loggias; z = 0 is the outer face of the band. Triple window with roller blind, dark posts at both ends."""
    m = Mesh(); w2 = W / 2; z = -.07; p = .13; band(m, 0, lod, back_=False)
    x0, x1 = -1.34, 1.34
    if lod == 2:
        m.quad((-w2, PAR, z), (w2, PAR, z), (w2, TOP, z), (-w2, TOP, z), PNT, tint=T(FILL, PNT), p1=1); m.quad((x0, PAR + .03, z + .01), (x1, PAR + .03, z + .01), (x1, TOP, z + .01), (x0, TOP, z + .01), PNT, uv=[[x0, PAR], [x1, PAR], [x1, TOP], [x0, TOP]], kind=ROOM, p1=1, p2=2); return m
    for a, b, c in ((-w2, -w2 + p, POST), (-w2 + p, x0, FILL), (x1, w2 - p, FILL), (w2 - p, w2, POST)): m.quad((a, PAR, z), (b, PAR, z), (b, TOP, z), (a, TOP, z), PNT, tint=T(c, PNT), p1=1)
    window(m, x0, PAR + .02, x1, TOP, z, lod, (1, 1, 1), FR, idx=2, sill=False); back(m, -SL, HS, -.34); return m
def gallery(lod=0, v=0):
    """Access side: recessed taupe wall, closed light parapet; v 0 flat door and kitchen window, slit in the parapet and blue column, v 1 two windows."""
    m = Mesh(); D = 1.4; w2 = W / 2; wc = T(TAUPE, PLA); ho = [(-1.3, .02, -.38, 2.12), (.1, .95, 1.4, 2.12)] if v == 0 else [(-1.3, .95, .1, 2.12), (.75, 1.35, 1.3, 2.12)]; zf = D + .08
    band(m, zf, lod, slit=v == 0, board=False, blue=False, y1=.95, t=.08)
    if lod == 2:
        m.quad((-w2, -SL, 0), (w2, -SL, 0), (w2, HS, 0), (-w2, HS, 0), PLA, tint=wc, p1=1); a = ho[v]
        for i, a in enumerate(ho):
            if v == 0 and i == 0: m.quad((a[0], a[1], .02), (a[2], a[1], .02), (a[2], a[3], .02), (a[0], a[3], .02), PNT, kind=ACCENT, p1=1)
            else: m.quad((a[0], a[1], .02), (a[2], a[1], .02), (a[2], a[3], .02), (a[0], a[3], .02), PNT, uv=[[a[0], a[1]], [a[2], a[1]], [a[2], a[3]], [a[0], a[3]]], kind=ROOM, p1=1, p2=3 + i)
        return m
    wall(m, -w2, w2, -SL, HS, 0, ho, PLA, lod=lod, tint=wc, p1=1); deck(m, D, lod)
    if v == 0:
        x0, y0, x1, y1 = ho[0]; z = -.08; m.quad((x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), PNT, kind=ACCENT, p1=1)
        if lod == 0:
            for q in ((x0, y0, x0 + .07, y1), (x1 - .07, y0, x1, y1), (x0 + .07, y1 - .07, x1 - .07, y1)): m.box(*q[:2], z, *q[2:], z + .04, PNT, r=0, faces='xXyZ', tint=T('#dedad0', PNT))
            hx = x1 - .17; m.box(hx - .12, 1.05, z + .01, hx + .02, 1.075, z + .06, MET, r=0, faces='xXyYZ'); m.box(x1 + .06, 1.32, 0, x1 + .15, 1.43, .015, PNT, r=0, faces='xXyYZ', tint='#e9e6dd'); m.box((x0 + x1) / 2 - .12, 1.02, z + .01, (x0 + x1) / 2 + .12, 1.06, z + .018, MET, r=0, faces='YZ'); m.quad((x0 + .1, .012, .5), (x1 - .1, .012, .5), (x1 - .1, .012, .08), (x0 + .1, .012, .08), 'rubber', tint='#4a4038')
        window(m, *ho[1], -.1, lod, (1, 1), FR, idx=2); m.tube([(-w2, .95, D + .04), (-w2, HS - .05, D + .04)], .032, PNT, n=6 if lod == 0 else 3, tint=T('#4f6f96', PNT), cap=False); m.box(-.3, HS - .06, .25, .3, HS, .37, PNT, r=0, faces='xXyzZ', tint='#f2efe6', kind=LAMP)
    else: window(m, *ho[0], -.1, lod, (1, 1), FR, idx=3); window(m, *ho[1], -.1, lod, (1,), FR, idx=4, blind=False)
    return m
def tbal(lod=0):
    """Point block balcony: slim light frame, lower panel, dark slit, upper board."""
    m = Mesh(); D = 1.6; w2 = W / 2; c = T(CREAM, PLA); f = .09
    def fr(y0, y1, x0=-w2, x1=w2): m.quad((x0, y0, D), (x1, y0, D), (x1, y1, D), (x0, y1, D), PLA, uv=[[x0, y0], [x1, y0], [x1, y1], [x0, y1]], tint=c, p1=1)
    fr(-SL - .05, .50)
    if lod < 2: m.box(-w2 + f, .60, D - .04, w2 - f, .92, D - .005, PNT, r=0, faces='yYzZ', tint=T(CREAM, PNT), p1=1)
    else: fr(.60, .92)
    for s in (-1, 1): a, b = sorted((s * w2, s * (w2 - f))); fr(.50, HS, a, b)
    if lod == 2: m.quad((-w2, -SL, .0), (w2, -SL, .0), (w2, HS, .0), (-w2, HS, .0), PNT, uv=[[-w2, -SL], [w2, -SL], [w2, HS], [-w2, HS]], kind=ROOM, p1=1, p2=1); return m
    m.quad((w2, 0, D - .08), (-w2, 0, D - .08), (-w2, .50, D - .08), (w2, .50, D - .08), PLA, tint=c, p1=1); m.quad((-w2, .5, D), (w2, .5, D), (w2, .5, D - .08), (-w2, .5, D - .08), PLA, tint=c, p1=1)
    ho = [(-1.34, .02, -.42, 2.28), (-.42, .55, 1.34, 2.28)]; wall(m, -w2, w2, -SL, HS, 0, ho, PLA, lod=lod, tint=T('#a8a29a', PLA), p1=1); window(m, *ho[0], -.1, lod, (1,), FR, door=True, idx=0); window(m, *ho[1], -.1, lod, (1.1, .9), FR, idx=1); deck(m, D, lod)
    for s in (-1, 1): x = s * (w2 - .05); q = [(x, 0, 0), (x, 0, D), (x, HS, D), (x, HS, 0)]; m.quad(*(q if s > 0 else q[::-1]), PLA, tint=c, p1=1)
    return m
def cloth():
    """Sun blind of plain cloth, steep, hung in the opening: y = 0 at the lintel, z = 0 at the facade plane. Length through the y scale."""
    m = Mesh(); w = W / 2 - .12; P = [(-w, -.02, -.06), (w, -.02, -.06), (w, -.72, .34), (-w, -.72, .34)]; n = np.array([0, .5, .87]); V = [(-w, -.72, .34), (w, -.72, .34), (w, -.86, .34), (-w, -.86, .34)]
    for s in (1, -1): I = [[0, 2, 1], [0, 3, 2]] if s > 0 else [[0, 1, 2], [0, 2, 3]]; m.add(P, [n * s] * 4, [[0, 0], [2 * w, 0], [2 * w, .8], [0, .8]], I, 'fabric', kind=ACCENT, p1=1); m.add(V, [[0, 0, s]] * 4, [[0, .8], [2 * w, .8], [2 * w, .95], [0, .95]], I, 'fabric', kind=ACCENT, p1=1)
    return m
def hall(lod=0, side=1):
    """House entrance at the foot of a lift tower, z = 0 is the tower wall, the facade of the slab lies at x = side * 3.35. Yellow canopy on round posts, wind screen, glazed double door, board with bells and letter boxes."""
    m = Mesh(); s = side; y = T(YELLOW, PNT); n = 10 if lod == 0 else 5; X = lambda a, b: sorted((s * a, s * b)); x0, x1 = X(-4.1, 3.3)
    m.box(x0, 2.45, -.0, x1, 2.75, 4.1, PNT, r=0, faces='xXyYZ', tint=y, p1=1)
    for a, z in ((-3.2, 3.6), (.1, 3.6), (2.9, 3.6)): m.tube([(s * a, -.1, z), (s * a, 2.46, z)], .05, PNT, n=n, tint=T('#8f9494', PNT), cap=False)
    a, b = X(3.12, 3.24); m.box(a, 0, .5, b, 2.3, 3.6, PNT, r=0, faces='xXYzZ', tint=y, p1=1)
    d = [-1.0, 0, .9, 2.2]; z = .03; m.quad((d[0], 0, z), (d[2], 0, z), (d[2], d[3], z), (d[0], d[3], z), PNT, uv=[[0, 0], [1.9, 0], [1.9, 2.2], [0, 2.2]], kind=GLASS, p2=20)
    for q in ((d[0], 0, d[0] + .08, d[3]), (d[2] - .08, 0, d[2], d[3]), (d[0], d[3] - .08, d[2], d[3]), (-.13, 0, .03, d[3]), (d[0], 0, d[2], .16), (d[0], .98, d[2], 1.06)): m.box(*q[:2], 0, *q[2:], .07, PNT, r=0, faces='xXyYZ' if lod == 0 else 'Z', tint='#e6e5df')
    a, b = X(-2.75, -1.55); m.box(a, 1.0, 0, b, 1.72, .12, PNT, r=0, faces='xXyYZ', tint='#b9bcbb'); k = .124
    if lod == 0:
        for r in range(3):
            for c in range(8): u = a + .05 + c * .1; v = 1.08 + r * .13; m.quad((u, v, k), (u + .085, v, k), (u + .085, v + .11, k), (u, v + .11, k), MET, tint='#d9dbda'); m.quad((u + .01, v + .08, k + .002), (u + .075, v + .08, k + .002), (u + .075, v + .092, k + .002), (u + .01, v + .092, k + .002), 'rubber', tint='#161616')
        for r in range(8): v = 1.07 + r * .072; m.quad((b - .27, v, k), (b - .1, v, k), (b - .1, v + .05, k), (b - .27, v + .05, k), PNT, tint='#f0f0ec'); m.quad((b - .08, v + .01, k), (b - .05, v + .01, k), (b - .05, v + .04, k), (b - .08, v + .04, k), 'rubber', tint='#333333')
    for a in (-2.95, 1.35): m.push(s * a, 2.02, 0, rx=math.pi / 2); m.lathe([[.13, 0], [.13, .05], [.08, .09], [0, .1]], PNT, n=n, tint='#f4efe2', kind=LAMP); m.pop()
    a, b = X(-3.5, -1.6)
    c = [(a, 2.49, 4.106), (b, 2.49, 4.106), (b, 2.49 + .25, 4.106), (a, 2.49 + .25, 4.106)]; m.add(c, [[0, 0, 1]] * 4, [[0, 0], [1, 0], [1, 1], [0, 1]], [[0, 1, 2], [0, 2, 3]], 'metal', kind=SIGN, p1=1, p2=8)
    return m
def shop(lod=0, v=0):
    """Ground floor of the centre: v0 shop window, v1 rendered wall with high window, v2 garage door, v3 glazed double door."""
    m = Mesh(); w2 = W / 2; h = 2.72; r = .006 if lod == 0 else 0
    if v == 0: holes = [(-w2 + .12, .35, w2 - .12, 2.35)]
    if v == 1: holes = [(-1.2, 1.55, 1.2, 2.25)]
    if v == 2: holes = [(-1.35, 0.02, 1.35, 2.25)]
    if v == 3: holes = [(-.95, .0, .95, 2.35)]
    wall(m, -w2, w2, -SL, h - SL, 0, holes, SMO if v in (0, 3) else PLA, t=.2, lod=lod, tint='#cfcac0' if v in (0, 3) else '#e3dfd5', p1=1); a, b, c, d = holes[0]; back(m, -SL, h - SL, -.42)
    if v == 2:
        m.box(a, b, -.2, c, d, -.16, PNT, r=0, faces='Z', kind=ACCENT, p1=2)
        if lod == 0:
            for i in range(5): y = b + i * (d - b) / 5; m.box(a + .01, y + .008, -.16, c - .01, y + (d - b) / 5 - .008, -.145, PNT, r=.008, faces='xXyYZ', kind=ACCENT, p1=2)
            m.box(-.07, .95, -.145, .07, 1.0, -.1, MET, r=.008)
    else: window(m, a, b, c, d, -.11, lod, (1, 1) if v != 1 else (1, 1, 1), '#55595c', blind=False, door=v == 3, idx=14 + v)
    if v == 0:
        m.box(-w2, 2.42, 0, w2, 2.52, .9, SMO, r=.01 if lod == 0 else 0, faces='xXyYZ', tint='#c4bfb4')
    return m
def front(lod=0, v=0):
    """Shop front below the concrete canopy of the centre (docs/REFERENZ_ORT.md): cream frames between light piers. v0 panel, large panes, transoms, v1 the same with a double door, v2 dark open passage, v3 rendered wall with a high window."""
    m = Mesh(); w2 = W / 2; h = 2.72; cr = T('#efeadd', PNT); pier = '#dcd9cf'; x0, x1 = -w2 + .2, w2 - .2; top = 2.58
    if v == 3: wall(m, -w2, w2, -SL, h, 0, [(x0, 1.15, x1, 2.3)], PLA, t=.16, lod=lod, tint=pier, p1=1); window(m, x0, 1.15, x1, 2.3, -.08, lod, (1, 1, 1, 1, 1), cr, blind=False, idx=23); back(m, -SL, h, -.42); return m
    hole = [(x0, .0 if v else .06, x1, top)]; wall(m, -w2, w2, -SL, h, 0, hole, PLA, t=.16 if v != 2 else .3, lod=lod, tint=pier, p1=1)
    if v == 2:
        D = -3.2; dk = T('#8b867b', PLA); m.quad((x0, 0, 0), (x0, 0, D), (x0, top, D), (x0, top, 0), PLA, tint=dk); m.quad((x1, 0, D), (x1, 0, 0), (x1, top, 0), (x1, top, D), PLA, tint=dk); m.quad((x0, 0, 0), (x1, 0, 0), (x1, 0, D), (x0, 0, D), SMO, tint='#8d897f'); m.quad((x0, top, D), (x1, top, D), (x1, top, 0), (x0, top, 0), PLA, tint=dk)
        window(m, x0, .0, x1, top, D + .05, max(lod, 1), (1, 1), cr, blind=False, door=True, idx=21); m.box(-.5, top - .05, -1.9, .5, top - .01, -1.7, PNT, r=0, faces='y', tint='#fff0d8', kind=LAMP); return m
    z = -.07; yb, yt = .52, 1.96
    if lod < 2: window(m, x0, yt, x1, top, z, lod, (1, 1, 1), cr, blind=False, sill=False, idx=19 + v, handle=False)
    else: window(m, x0, yb if v == 0 else .06, x1, top, z, 2, (1, 1, 1), cr, blind=False, idx=19 + v)
    if v == 0:
        m.quad((x0, .06, z), (x1, .06, z), (x1, yb, z), (x0, yb, z), PNT, tint=T('#c9c6bd', PNT), p1=1)
        if lod < 2: window(m, x0, yb, x1, yt, z, lod, (1, 1, 1), cr, blind=False, sill=False, idx=19, handle=False)
    elif lod < 2: window(m, x0, .0, x0 + 1.0, yt, z, lod, (1,), cr, blind=False, sill=False, idx=20, handle=False); window(m, x0 + 1.0, .0, x1, yt, z, lod, (1, 1), cr, blind=False, door=True, idx=20)
    back(m, -SL, h, -.42); return m
def back(m, y0, y1, z):
    """Dark plane behind a module; closes joints and slits."""
    w2 = W / 2 + .03; m.quad((-w2, y0, z), (w2, y0, z), (w2, y1, z), (-w2, y1, z), 'rubber', tint='#2b2a28')
def panelwin(lod=0, v=0):
    """Precast wall panel with a window; v 0 wide, 1 kitchen and bath, 2 narrow, 3 blind panel, 4 french window."""
    m = Mesh(); w2 = W / 2; g = .008; y0, y1 = -SL, H - SL; holes = {0: [(-1.05, .85, 1.05, 2.22)], 1: [(-1.35, .95, .1, 2.22), (.75, 1.3, 1.35, 2.22)], 2: [(-.55, .85, .55, 2.22)], 3: [], 4: [(-.95, .04, .95, 2.26)]}[v]
    wall(m, -w2 + g, w2 - g, y0 + g, y1 - g, 0, holes, PLA, t=.17, lod=lod, tint=T('#cfccc4', PLA), p1=1)
    if lod == 0:  # open joints between the panels
        for a in ((-w2, y0, -w2 + g, y1), (w2 - g, y0, w2, y1), (-w2 + g, y0, w2 - g, y0 + g), (-w2 + g, y1 - g, w2 - g, y1)): m.quad((a[0], a[1], -.018), (a[2], a[1], -.018), (a[2], a[3], -.018), (a[0], a[3], -.018), 'rubber', tint='#4b4944')
    else: m.quad((-w2, y0, -.018), (w2, y0, -.018), (w2, y1, -.018), (-w2, y1, -.018), 'rubber', tint='#4b4944') if lod == 1 and not holes else None
    for i, h in enumerate(holes): window(m, *h, -.1, lod, (1, 1) if h[2] - h[0] > 1.3 else (1,), idx=i + 5, door=v == 4, blind=h[1] < 1.2)
    back(m, y0 - .03, y1 + .03, -.34)
    if v == 4 and lod < 2: rail_rods(m, -.98, .98, .0, 1.0, .05, '#6f7477', lod)
    return m
def small_balcony(lod=0):
    """Projecting balcony of the low blocks."""
    m = Mesh(); w2 = W / 2; D = 1.7; m.box(-w2, -.18, 0, w2, 0, D, SMO, r=.01 if lod == 0 else 0, faces='xXyYZ', tint='#d6d2c8'); c = '#d9d4c8'
    for q in ((-w2, D - .07, w2, D), (-w2, 0, -w2 + .07, D - .07), (w2 - .07, 0, w2, D - .07)): m.box(q[0], -.18, q[1], q[2], .78, q[3], SMO, r=.01 if lod == 0 else 0, tint=c, p1=1)
    if lod < 2: m.tube([(-w2 + .035, .95, 0), (-w2 + .035, .95, D - .035), (w2 - .035, .95, D - .035), (w2 - .035, .95, 0)], .02, PNT, n=8 if lod == 0 else 4, tint='#70757a')
    awning(m, -w2 + .15, w2 - .15, 2.36, .1, 1.7, lod); return m
def cellar(lod=0, v=0):
    """Ground storey 2.28 m: v0 cellar window, v1 steel door, v2 louvred bike room, v3 glazed hall."""
    m = Mesh(); w2 = W / 2; h = 2.28 - SL; t = T('#8a7262', PLA); holes = {0: [(-.75, 1.3, .75, 1.85)], 1: [(-.5, .0, .5, 2.02)], 2: [(-1.4, .25, 1.4, 1.95)], 3: [(-1.5, .05, 1.5, 2.02)]}[v]
    wall(m, -w2, w2, -.6, h, 0, holes, PLA, t=.2, lod=lod, tint=t, p1=1); back(m, -.6, h + .45, -.52); z = -.14; a, b, c, d = holes[0]
    if v == 0:
        window(m, a, b, c, d, z, lod, (1, 1), '#8b8f90', blind=False, idx=9)
        if lod == 0: [m.box(x - .007, b, -.05, x + .007, d, -.036, PNT, r=0, faces='xXzZ', tint='#6f7477') for x in np.linspace(a + .1, c - .1, 12)]
    elif v == 1:
        m.box(a, b, z - .05, c, d, z, PNT, r=.004 if lod == 0 else 0, faces='Z', tint='#77807f')
        if lod == 0:
            m.box(a, b, z, a + .05, d, z + .03, PNT, r=.004, tint='#8b918f'); m.box(c - .05, b, z, c, d, z + .03, PNT, r=.004, tint='#8b918f'); m.box(a, d - .05, z, c, d, z + .03, PNT, r=.004, tint='#8b918f'); hx = c - .13; m.box(hx - .018, .92, z, hx + .018, 1.14, z + .008, MET, r=.002); m.tube([(hx, 1.05, z), (hx, 1.05, z + .055), (hx - .12, 1.05, z + .055)], .01, MET, n=8)
            for y in np.arange(.25, .75, .05): m.box(a + .18, y, z, c - .18, y + .03, z + .012, PNT, r=.003, faces='yYZ', tint='#6c7473')
    elif v == 2:
        m.box(a, b, z - .3, c, d, z - .3, PNT, r=0, faces='Z', tint='#141414')
        if lod < 2:
            for x in np.linspace(a, c, 3): m.box(x - .025, b, z - .03, x + .025, d, z + .02, PNT, r=.004 if lod == 0 else 0, tint='#7b8081')
            n = 24 if lod == 0 else 8
            for i in range(n): y = b + (i + .5) * (d - b) / n; m.push(0, y, z, rx=.6); m.box(a, -.004, -.03, c, .004, .03, PNT, r=0, faces='yYzZ', tint='#8b9091'); m.pop()
    else: window(m, a, b, c, d, z, lod, (1, 1, 1), '#6a6f70', blind=False, door=True, idx=10)
    return m
def roofedge(lod=0, D=0):
    """Top edge: fascia in sheet metal, gravel stop and gutter outlet."""
    m = Mesh(); w2 = W / 2; r = .006 if lod == 0 else 0
    m.box(-w2, -.20, -.4, w2, .12, .06, SMO, r=r, faces='yYzZ', tint='#cfcbc1'); m.box(-w2, .10, -.3, w2, .46, .10, PNT, r=r, faces='yYzZ', tint='#a9a8a2')
    if lod == 0: m.box(-w2, .44, -.32, w2, .475, .125, MET, r=.004, faces='yYzZ', tint='#c4c5c4'); m.box(-.01, .11, .1, .01, .44, .112, MET, r=0, faces='xXZ', tint='#b0b0ae')
    return m
def door_entry(lod=0, v=0):
    """House entrance leaf for context buildings, 1.1 x 2.1 m with light and number field. v: 0 glazed, 1 wood."""
    m = Mesh(); a, c = -.55, .55; d = 2.1
    for q in ((a - .09, 0, a, d + .09), (c, 0, c + .09, d + .09), (a, d, c, d + .09)): m.box(q[0], q[1], -.02, q[2], q[3], .035, PNT, r=.006 if lod == 0 else 0, faces='xXyYZ', tint='#8d8a84' if v == 0 else '#d8d4ca')
    if v == 0:
        window(m, a, 0, c, d, .01, min(lod, 1), (1,), '#5b6063', blind=False, door=True, idx=12, handle=False)
        if lod == 0: m.tube([(a + .13, .75, .03), (a + .13, .75, .075), (a + .13, 1.45, .075), (a + .13, 1.45, .03)], .014, MET, n=8)
    else:
        m.box(a, 0, -.02, c, d, .01, 'wood', r=0, faces='Z', kind=ACCENT, p1=1); window(m, a + .3, 1.15, c - .3, 1.8, .025, min(lod, 1), (1,), '#8a7a66', blind=False, idx=13, sill=False, handle=False)
        if lod == 0: m.box(a + .09, .9, .01, a + .13, 1.12, .018, MET, r=.003); m.tube([(a + .11, 1.02, .018), (a + .11, 1.02, .06), (a + .23, 1.02, .06)], .009, MET, n=8)
    m.box(a - .5, d + .28, -.02, c + .5, d + .36, 1.05, SMO, r=.012 if lod == 0 else 0, faces='xXyYZ', tint='#b9b5ab'); m.box(a - .2, -.14, 0, c + .2, 0.0, .6, SMO, r=.01 if lod == 0 else 0, tint='#b0aca2')
    if lod == 0: m.box(c + .2, 1.9, 0, c + .36, 2.02, .09, PNT, r=.02, tint='#f4f0e4', kind=LAMP); m.box(c + .2, 1.15, 0, c + .34, 1.4, .02, MET, r=.004); [m.box(c + .23, 1.18 + i * .05, .02, c + .31, 1.205 + i * .05, .024, PNT, r=.002, tint='#f4f4f0') for i in range(4)]
    return m
def clutter(v):
    """Everyday things that show above the closed parapet (near only). z = 0 is the facade plane, y = 0 the floor."""
    m = Mesh(); r = np.random.default_rng(3 + v)
    def leaf(p, s_, c):
        n = r.normal(0, 1, 3) + [0, 1, .8]; n /= np.linalg.norm(n); u = np.cross(n, [1, .2, 0]); u /= np.linalg.norm(u); w = np.cross(n, u); P = [p + u * s_, p + w * s_ * .6, p - u * s_, p - w * s_ * .6]
        for q in (1, -1): m.add(P, [n * q] * 4, [[0, 0]] * 4, [[0, 1, 2], [0, 2, 3]] if q > 0 else [[0, 2, 1], [0, 3, 2]], 'fabric', tint=c)
    if v == 0:  # geranium boxes on the board
        for x in (-1.15, .15): m.box(x, .90, -.02, x + .95, 1.06, .15, PNT, r=0, faces='xXzZ', tint='#7c4a35'); [leaf(np.array([x + r.uniform(.03, .92), 1.06 + r.uniform(0, .22), .07 + r.normal(0, .07)]), r.uniform(.05, .09), '#c9303a' if i % 3 == 0 else '#e07f9a' if i % 7 == 0 else ('#4f7032', '#3f5c29', '#67863f')[i % 3]) for i in range(34)]
    if v == 1:  # tall plant and folded parasol
        for x, k in ((-1.0, 30), (-.55, 16)): [leaf(np.array([x + r.normal(0, .17), r.uniform(.8, 1.75), -.45 + r.normal(0, .15)]), r.uniform(.08, .14), ('#4f6b2f', '#64823a', '#3d5627')[i % 3]) for i in range(k)]
        m.push(1.1, 0, -.5); m.lathe([[.02, .5], [.02, 1.0], [.07, 1.05], [.085, 1.35], [.05, 1.95], [.012, 2.05]], 'fabric', n=7, tint='#d8c89e'); m.pop()
    if v == 2:  # washing on a line under the ceiling
        m.tube([(-1.6, 2.02, -.5), (1.6, 2.02, -.5)], .006, MET, n=3, cap=False, tint='#dddddd')
        for i, c in enumerate(('#e9e9e6', '#41557a', '#b9473f', '#dcd6c8', '#7f93a6', '#e6e3da')): x = -1.45 + i * .48; h = r.uniform(.5, .95); w = r.uniform(.3, .42); [m.add([[x, 2.02, -.5], [x + w, 2.02, -.5], [x + w - .02, 2.02 - h, -.47], [x + .02, 2.02 - h * .97, -.47]], [[0, .1, q]] * 4, [[0, 0], [w, 0], [w, h], [0, h]], [[0, 2, 1], [0, 3, 2]] if q > 0 else [[0, 1, 2], [0, 2, 3]], 'fabric', tint=c) for q in (1, -1)]
    if v == 3:  # reed screen in one corner, flag over the parapet, dish
        m.box(-1.66, .90, -.1, -.75, 1.75, -.07, 'wood', r=0, faces='XYzZ', tint='#e0bd84'); w = .95; x = .1; m.quad((x, -.02, .016), (x + w, -.02, .016), (x + w, .86, .016), (x, .86, .016), 'fabric', tint='#c9202a'); m.quad((x + w * .40, .13, .019), (x + w * .60, .13, .019), (x + w * .60, .71, .019), (x + w * .40, .71, .019), 'fabric', tint='#f4f4f0'); m.quad((x + w * .2, .33, .018), (x + w * .8, .33, .018), (x + w * .8, .52, .018), (x + w * .2, .52, .018), 'fabric', tint='#f4f4f0')
        m.push(1.42, 1.3, .02, ry=.4, rx=1.2); m.lathe([[0, 0], [.2, .03], [.33, .11], [.32, .115], [.19, .04], [0, .01]], PNT, n=10, tint='#d5d5d2'); m.pop(); m.tube([(1.42, .9, .02), (1.42, 1.32, .02)], .015, MET, n=4)
    return m
REG = {}
def reg(name, f, lods=3): REG[name] = [f(i) for i in range(lods)]
def build():
    reg('log', lambda i: loggia(i)); reg('logr', lambda i: loggia(i, True)); reg('logx', lambda i: loggia(i, True, True)); reg('win', win); reg('tbal', tbal)
    for v, n in enumerate('ab'): reg(f'gal_{n}', lambda i: gallery(i, v)); reg(f'hall_{n}', lambda i: hall(i, 1 - 2 * v), 2)
    for v in range(4): reg(f'pan_{v}', lambda i: panelwin(i, v))
    for v in range(4): reg(f'cel_{v}', lambda i: cellar(i, v), 2); reg(f'shop_{v}', lambda i: shop(i, v), 2)
    for v in range(4): reg(f'front_{v}', lambda i: front(i, v), 2)
    reg('balc', small_balcony); reg('entry_0', lambda i: door_entry(i, 0), 2); reg('entry_1', lambda i: door_entry(i, 1), 2); REG['cloth'] = [cloth()]
    for v in range(4): REG[f'clut_{v}'] = [clutter(v)]
    return REG
if __name__ == '__main__':
    for n, l in build().items(): print(n, [tris(m) for m in l])
