"""Facade modules. Local frame: x along the facade (centred), y from finished floor, z outward, 0 = outer face of the wall. lod 0 near, 1 middle, 2 far."""
import math, numpy as np
from kit import *
W, H, SL = 3.5208, 2.72, .20  # bay, storey, slab thickness
CON, SMO, WAS, PLA, PNT, MET = 'concrete_board', 'concrete_smooth', 'washed_concrete', 'plaster', 'paint', 'metal'
FR = '#e9e7e0'; DK = '#3c3f42'; STEEL = '#8d9194'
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
        r = .004 if lod == 0 else 0; fc = 'XYZxy' if lod == 0 else 'Z'
        def fr(a, b, c, e, zz, dd, rr=r): m.box(a, b, zz - dd, c, e, zz, mat, r=rr, faces='xXyYZ' if lod == 0 else 'XxyYZ', **col)
        if lod == 0:
            fr(x0, y0, x0 + f, y1, z, d); fr(x1 - f, y0, x1, y1, z, d); fr(x0 + f, y1 - f, x1 - f, y1, z, d); fr(x0 + f, y0, x1 - f, y0 + f, z, d)
        w = (x1 - x0) / sum(panes); x = x0
        for i, p in enumerate(panes):
            a, b = x, x + p * w; x = b; A = a + (f * .55 if i == 0 else 0); B_ = b - (f * .55 if i == len(panes) - 1 else 0); Y0, Y1 = y0 + f * .55, y1 - f * .55; zz = z + .014; kick = .0 if not door else .12
            if lod == 0:
                fr(A, Y0, A + s, Y1, zz, d); fr(B_ - s, Y0, B_, Y1, zz, d); fr(A + s, Y1 - s, B_ - s, Y1, zz, d); fr(A + s, Y0, B_ - s, Y0 + s + kick, zz, d)
                if handle and (i == 0 or door): hx = B_ - s * .5 if i % 2 == 0 else A + s * .5; hy = (Y0 + 1.02) if door else (Y0 + Y1) / 2; m.box(hx - .013, hy - .05, zz, hx + .013, hy + .05, zz + .008, MET, r=.003, tint='#c9cbcc'); m.box(hx - .009, hy - .004, zz + .03, hx + .009, hy + .11, zz + .042, MET, r=.004, tint='#c9cbcc'); m.box(hx - .008, hy - .004, zz, hx + .008, hy + .012, zz + .04, MET, r=.003, tint='#c9cbcc')
            else:
                for q in ((a, y0, a + .06, y1), (b - .06, y0, b, y1), (a + .06, y1 - .06, b - .06, y1), (a + .06, y0, b - .06, y0 + .06 + kick)): m.quad((q[0], q[1], z), (q[2], q[1], z), (q[2], q[3], z), (q[0], q[3], z), PNT, **col)
            e = s if lod == 0 else .05; g = (A + e - .004, Y0 + e + kick - .004, B_ - e + .004, Y1 - e + .004); m.quad((g[0], g[1], gz), (g[2], g[1], gz), (g[2], g[3], gz), (g[0], g[3], gz), PNT, uv=[[g[0], g[1]], [g[2], g[1]], [g[2], g[3]], [g[0], g[3]]], kind=ROOM, p1=0, p2=idx)
            if lod == 0:  # rubber gasket
                for q in ((g[0], g[1], g[0] + .008, g[3]), (g[2] - .008, g[1], g[2], g[3]), (g[0], g[3] - .008, g[2], g[3]), (g[0], g[1], g[2], g[1] + .008)): m.quad((q[0], q[1], gz + .002), (q[2], q[1], gz + .002), (q[2], q[3], gz + .002), (q[0], q[3], gz + .002), 'rubber', tint='#1a1a1a')
    if blind and lod < 2:
        zb = z + .045; h = y1 - y0
        m.add([[x0 + .02, y0, zb], [x1 - .02, y0, zb], [x1 - .02, y1, zb], [x0 + .02, y1, zb]], [[0, 0, 1]] * 4, [[x0, h], [x1, h], [x1, 0], [x0, 0]], [[0, 1, 2], [0, 2, 3]], PNT, kind=BLIND, p1=int(h * 50), p2=idx)
        if lod == 0:
            for x in (x0 + .012, x1 - .012): m.box(x - .012, y0, z + .02, x + .012, y1, z + .062, MET, r=.002, faces='xXZ', tint='#b7b8b6')
    if sill and not door: m.box(x0 - .03, y0 - .035, z - .02, x1 + .03, y0 - .002, z + (.24 if lod < 2 else .2), MET if lod == 0 else PNT, r=.004 if lod == 0 else 0, faces='xXyYZ', tint='#a9a9a5')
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
def loggia(lod=0, left=True, renov=False, open_=False):
    """Garden side bay: recessed balcony in front of living room glazing. left: partition wall on the left axis."""
    m = Mesh(); D = 3.3 if renov else 1.6; r = .012 if lod == 0 else 0; w2 = W / 2; top = H - SL
    fc = '#d9d4c8' if not renov else '#c9c4b8'; wc = '#e6e2d8' if not renov else '#b9b2a4'
    # wall with balcony door and wide window
    s = 1 if left else -1; d0, d1 = sorted((s * (-w2 + .42), s * (-w2 + 1.32))); a0, a1 = sorted((s * (-w2 + 1.32), s * (w2 - .34))); hole = [(min(d0, a0), .02, max(d1, a1), 2.3)] if lod == 2 else [(d0, .02, d1, 2.3), (a0, .55 if not renov else .02, a1, 2.3)]
    col = FR if not renov else '#4a4540'
    if not open_: wall(m, -w2, w2, 0, top, 0, hole, PLA if not renov else 'wood', lod=lod, tint=wc, p1=0 if renov else 1)
    if open_: pass
    else: back(m, -SL, top + .05, -.34)
    if open_: pass
    elif lod == 2: window(m, *hole[0], -.1, 2, idx=1)
    else:
        window(m, d0, .02, d1, 2.3, -.1, lod, (1,), col, door=True, idx=0); window(m, a0, hole[1][1], a1, 2.3, -.1, lod, (1.15, .85) if not renov else (1, 1), col, sill=not renov, idx=1, door=renov)
    slab(m, D, lod, tint='#d6d2c8', p1=0)
    if lod == 0: m.quad((-w2, .004, 0), (w2, .004, 0), (w2, .004, D - .12), (-w2, .004, D - .12), 'pavers' if renov else SMO, uv=[[-w2, 0], [w2, 0], [w2, D], [-w2, D]], tint='#a9a39a')
    if left:  # party wall
        m.box(-w2 - .09, 0, 0, -w2 + .09, top, D - .03, CON if not renov else SMO, r=r, faces='xXZ', tint='#d9d5cb', p1=1)
        if lod == 0 and not renov: m.tube([(-w2 + .14, 0, D - .22), (-w2 + .14, top, D - .22)], .04, PNT, n=10, tint='#a7a59e', cap=False)
    g = .012
    if not renov:
        # precast parapet, 8 cm, hung in front of the slab; coloured rail on top
        m.box(-w2 + g, -.30, D, w2 - g, .70, D + .085, WAS, r=.012 if lod == 0 else 0, faces='xXyYzZ', tint=fc, p1=1)
        if lod < 2:
            m.tube([(-w2 + .1, .93, D + .03), (w2 - .1, .93, D + .03)], .022, PNT, n=10 if lod == 0 else 4, tint='#7f8486')
            for x in (-1.25, 0, 1.25): m.box(x - .02, .68, D + .02, x + .02, .93, D + .035, PNT, r=0, faces='xXzZ', tint='#7f8486')
            if lod == 0:
                for x in (-w2 + .35, w2 - .35): m.tube([(x, .0, D + .02), (x, .03, D + .13)], .014, MET, n=8)
    else:
        m.box(-w2, -.28, D, w2, .06, D + .05, PNT, r=.004 if lod == 0 else 0, faces='yYzZ', tint='#8f8a80')
        if lod < 2: rail_rods(m, -w2 + .02, w2 - .02, .05, 1.02, D + .02, '#5b5852', lod)
        else: m.quad((-w2, .05, D), (w2, .05, D), (w2, 1.02, D), (-w2, 1.02, D), PNT, tint='#6b6862')
        if left: m.box(-w2 - .11, 0, D - .28, -w2 + .11, top, D, SMO, r=r, faces='xXzZ', tint='#cfcac0')
    awning(m, -w2 + .16, w2 - .16, top - .07, .12 if not renov else D - 1.9, 1.75 if not renov else 2.1, lod)
    return m
def gallery(lod=0, left=True, renov=False, open_=False):
    """Access side bay: gallery slab, railing, flat door and kitchen window; bath vent window."""
    m = Mesh(); D = 1.4; w2 = W / 2; top = H - SL; r = .01 if lod == 0 else 0; s = 1 if left else -1; wc = '#dfdbd0' if not renov else '#cfc8ba'
    if left: d = sorted((s * (-w2 + .32), s * (-w2 + 1.27))); k = sorted((s * (-w2 + 1.75), s * (w2 - .38))); holes = [(d[0], .02, d[1], 2.12), (k[0], .95, k[1], 2.12)]
    else: k = sorted((s * (-w2 + .38), s * (-w2 + 1.78))); b = sorted((s * (w2 - .95), s * (w2 - .4))); holes = [(k[0], .95, k[1], 2.12), (b[0], 1.35, b[1], 2.12)]
    if not open_: wall(m, -w2, w2, 0, top, 0, holes, PLA, lod=lod, tint=wc, p1=1)
    fc = FR if not renov else '#55504a'
    if open_: pass
    elif left:
        x0, y0, x1, y1 = holes[0]; z = -.1
        m.box(x0, y0, z - .05, x1, y1, z, PNT, r=0, faces='Z', kind=ACCENT, p1=1)
        if lod == 0:
            for q in ((x0, y0, x0 + .07, y1), (x1 - .07, y0, x1, y1), (x0 + .07, y1 - .07, x1 - .07, y1)): m.box(q[0], q[1], z - .03, q[2], q[3], z + .03, PNT, r=.005, faces='xXyYZ', tint='#8a8782')
            m.box(x0 + .1, y0 + .02, z, x1 - .1, y1 - .1, z + .012, PNT, r=.006, faces='xXyYZ', kind=ACCENT, p1=1)
            hx = x1 - .17; m.box(hx - .02, .95, z + .012, hx + .02, 1.18, z + .02, MET, r=.003); m.tube([(hx, 1.07, z + .02), (hx, 1.07, z + .06), (hx - .12, 1.07, z + .06)], .009, MET, n=8); m.lathe([[0, 0], [.014, 0], [.014, .012], [0, .012]], MET, n=12) if False else None
            m.lathe_at = None; m.push(x1 - .0, 1.35, 0); m.box(.1, -.05, 0, .18, .05, .018, PNT, r=.005, tint='#e9e6dd'); m.box(.12, -.02, .018, .16, .02, .024, MET, r=.004); m.pop()  # bell
            m.box((x0 + x1) / 2 - .11, 1.02, z + .012, (x0 + x1) / 2 + .11, 1.06, z + .02, MET, r=.003); m.tube([((x0 + x1) / 2, 1.5, z + .01), ((x0 + x1) / 2, 1.5, z + .022)], .012, MET, n=12)  # letter slot, spy hole
            m.box(x0 + .1, .005, .08, x1 - .1, .02, .55, 'rubber', r=.006, tint='#4a4038')  # door mat
        window(m, *holes[1], -.1, lod, (1, 1), fc, idx=2)
    else:
        window(m, *holes[0], -.1, lod, (1, 1), fc, idx=3); window(m, *holes[1], -.1, lod, (1,), fc, idx=4, blind=False)
    slab(m, D, lod, tint='#d2cec4', p1=0)
    if lod == 0:
        m.quad((-w2, .004, .0), (w2, .004, .0), (w2, .004, D - .1), (-w2, .004, D - .1), SMO, uv=[[-w2, 0], [w2, 0], [w2, D], [-w2, D]], tint='#918d85')
        m.box(-.3, top - .06, .25, .3, top, .37, PNT, r=.02, faces='xXyzZ', tint='#f2efe6', kind=LAMP)
    elif lod == 1: m.box(-.3, top - .06, .25, .3, top, .37, PNT, r=0, faces='xXyzZ', tint='#f2efe6', kind=LAMP)
    if left: m.box(-w2 - .09, 0, 0, -w2 + .09, top, .22, CON, r=r, faces='xXZ', tint='#d9d5cb', p1=1)
    if not renov:
        m.box(-w2 + .012, -.26, D, w2 - .012, .82, D + .08, SMO, r=.012 if lod == 0 else 0, faces='xXyYzZ', tint='#dedacf', p1=1)
        if lod < 2: m.tube([(-w2, 1.02, D + .04), (w2, 1.02, D + .04)], .024, PNT, n=10 if lod == 0 else 4, tint='#70757a', cap=False); [m.box(x - .018, .8, D + .03, x + .018, 1.02, D + .05, PNT, r=0, faces='xXzZ', tint='#70757a') for x in (-1.3, 0, 1.3)]
    else:
        m.box(-w2, -.24, D, w2, .05, D + .04, PNT, r=.004 if lod == 0 else 0, faces='yYzZ', tint='#8f8a80')
        if lod < 2: rail_rods(m, -w2, w2, .05, 1.05, D + .01, '#5b5852', lod)
        else: m.quad((-w2, .05, D), (w2, .05, D), (w2, 1.0, D), (-w2, 1.0, D), PNT, tint='#6b6862')
    if left: m.box(-w2 - .1, -SL, D - .16, -w2 + .1, top, D + .0, CON, r=r, faces='xXzZ', tint='#d2cec4')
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
def back(m, y0, y1, z):
    """Dark plane behind a module; closes joints and slits."""
    w2 = W / 2 + .03; m.quad((-w2, y0, z), (w2, y0, z), (w2, y1, z), (-w2, y1, z), 'rubber', tint='#2b2a28')
def panelwin(lod=0, v=0):
    """Precast wall panel with a window; v 0 wide, 1 kitchen and bath, 2 narrow, 3 blind panel, 4 french window."""
    m = Mesh(); w2 = W / 2; g = .008; y0, y1 = -SL, H - SL; holes = {0: [(-1.05, .85, 1.05, 2.22)], 1: [(-1.35, .95, .1, 2.22), (.75, 1.3, 1.35, 2.22)], 2: [(-.55, .85, .55, 2.22)], 3: [], 4: [(-.95, .04, .95, 2.26)]}[v]
    wall(m, -w2 + g, w2 - g, y0 + g, y1 - g, 0, holes, WAS if v != 3 else WAS, t=.17, lod=lod, tint='#e2ddd2', p1=1)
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
    m = Mesh(); w2 = W / 2; h = 2.28 - SL; t = '#cfcabf'; holes = {0: [(-.75, 1.3, .75, 1.85)], 1: [(-.5, .0, .5, 2.02)], 2: [(-1.4, .25, 1.4, 1.95)], 3: [(-1.5, .05, 1.5, 2.02)]}[v]
    wall(m, -w2, w2, -.6, h, 0, holes, CON, t=.2, lod=lod, tint=t, p1=1); back(m, -.6, h + .45, -.52); z = -.14; a, b, c, d = holes[0]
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
    """Things people keep on balconies (near only). Origin on the floor at the wall."""
    m = Mesh(); pot = '#a5623f'
    def plant(x, z, s, n=26, seed=1, c=('#4f6b2f', '#64823a', '#3d5627')):
        r = np.random.default_rng(seed); m.push(x, 0, z, sc=s); m.lathe([[0, 0], [.1, 0], [.14, .22], [.155, .22], [.155, .25], [.13, .25], [.125, .2], [0, .2]], SMO, n=14, tint=pot)
        for i in range(n): a = r.random() * 6.28; L_ = r.uniform(.25, .6); b = r.uniform(.15, .9); p0 = np.array([0, .2, 0.]); d = np.array([math.cos(a), 0, math.sin(a)]); p1 = p0 + d * L_ * b * .5 + [0, L_ * .7, 0]; p2 = p0 + d * L_ * b + [0, L_ * (1 - b * .7), 0]; s_ = np.array([-d[2], 0, d[0]]) * .035; cc = c[i % 3]; nn = np.array([0, 1, 0]) + d * .5; P = [p0 - s_ * .3, p0 + s_ * .3, p1 + s_, p1 - s_, p2]; m.add(P + P, [nn] * 5 + [-nn] * 5, [[0, 0]] * 10, [[0, 1, 2], [0, 2, 3], [3, 2, 4], [6, 5, 7], [7, 5, 8], [7, 8, 9]], 'fabric', tint=cc)
        m.pop()
    def chair(x, z, ry, c='#e8e6e0'):
        m.push(x, 0, z, ry=ry)
        for sx in (-.22, .22): m.tube([(sx, 0, .24), (sx, .43, .2), (sx, .44, -.18), (sx, .86, -.3)], .011, MET, n=6); m.tube([(sx, 0, -.28), (sx, .43, -.16)], .011, MET, n=6)
        for i in range(5): m.box(-.22, .435, -.16 + i * .078, .22, .45, -.1 + i * .078, 'wood', r=.004, tint=c)
        for i in range(4): y = .55 + i * .08; m.push(0, y, -.215 - i * .024, rx=-.28); m.box(-.22, -.03, -.008, .22, .03, .008, 'wood', r=.004, tint=c); m.pop()
        m.pop()
    if v == 0: plant(-1.2, 1.2, 1.1, seed=1); plant(-.75, 1.28, .8, seed=2, c=('#6a7a3a', '#7d8c4a', '#556a30')); chair(.7, .8, 2.6); m.lathe([[0, 0], [.02, 0], [.02, .68], [.3, .69], [.3, .715], [0, .715]], MET, n=18) if False else None
    if v == 1:
        chair(-.9, .75, .5, '#b98d5a'); chair(1.05, .75, -.5, '#b98d5a'); m.push(.08, 0, .75); m.lathe([[.0, .02], [.2, .0], [.2, .02], [.022, .05], [.022, .69], [.3, .7], [.31, .712], [.3, .725], [0, .725]], PNT, n=20, tint='#e5e3dc'); m.pop(); m.push(.15, .725, .75); m.lathe([[0, 0], [.035, 0], [.04, .09], [.034, .09], [.03, .01], [0, .01]], PNT, n=12, tint='#c94f3a'); m.pop()
    if v == 2:  # drying rack
        m.push(.2, 0, .8)
        for s in (-1, 1): m.tube([(s * .5, 0, -.25), (s * .5, .9, .25)], .01, MET, n=6); m.tube([(s * .5, 0, .25), (s * .5, .9, -.25)], .01, MET, n=6)
        for z in np.linspace(-.25, .25, 6): m.tube([(-.5, .9, z), (.5, .9, z)], .004, MET, n=5)
        r = np.random.default_rng(5)
        for i, c in enumerate(('#e9e9e6', '#41557a', '#b9473f', '#dcd6c8', '#55606a', '#c9b27a')): x = -.42 + (i % 3) * .29; z = -.25 + (i // 3) * .3; h = r.uniform(.3, .55); [m.add([[x, .9, z + q * .012], [x + .26, .9, z + q * .012], [x + .25, .9 - h, z + q * .03], [x + .02, .9 - h * .97, z + q * .03]], [[0, .2, q]] * 4, [[0, 0], [.26, 0], [.26, h], [0, h]], [[0, 2, 1], [0, 3, 2]] if q > 0 else [[0, 1, 2], [0, 2, 3]], 'fabric', tint=c) for q in (1, -1)]
        m.pop(); plant(-1.3, 1.1, .9, seed=7)
    if v == 3:  # parasol folded, crates, box
        m.push(1.25, 0, 1.1); m.lathe([[0, 0], [.22, 0], [.22, .05], [.03, .07], [.03, .5], [.02, .5], [.02, 1.0], [.07, 1.05], [.085, 1.4], [.05, 2.05], [.012, 2.15], [0, 2.18]], 'fabric', n=14, tint='#c9b98f'); m.pop()
        m.box(-1.55, 0, .1, -.75, .55, .55, PNT, r=.02, tint='#6f7a73'); m.box(-1.57, .55, .08, -.73, .6, .57, PNT, r=.015, tint='#7d8880'); plant(-.3, 1.25, .9, seed=11); plant(.15, 1.28, 1.0, seed=12, c=('#7a5a6a', '#587038', '#466030'))
    if v == 4:  # flower boxes on the parapet, geraniums
        r = np.random.default_rng(3)
        for x in (-.85, .15):
            m.box(x, .72, 1.44, x + .8, .9, 1.6, PNT, r=.012, tint='#7c4a35')
            for i in range(70): p = np.array([x + r.uniform(.03, .77), .9 + r.uniform(0, .2), 1.52 + r.normal(0, .07)]); s_ = r.uniform(.02, .045); f = r.random() < .35; n = r.normal(0, 1, 3) + [0, 1, .8]; n /= np.linalg.norm(n); u = np.cross(n, [1, .2, 0]); u /= np.linalg.norm(u); w = np.cross(n, u); P = [p + (math.cos(t) * u + math.sin(t) * w) * s_ for t in np.arange(5) * 1.2566]; m.add(P + P, [n] * 5 + [-n] * 5, [[0, 0]] * 10, [[0, 1, 2], [0, 2, 3], [0, 3, 4], [5, 7, 6], [5, 8, 7], [5, 9, 8]], 'fabric', tint=('#c22f3a' if r.random() < .7 else '#e07f9a') if f else ('#4f7032', '#3f5c29', '#67863f')[i % 3])
    if v == 5:  # bicycle against the wall is too long for a balcony: satellite dish and broom
        m.push(-1.35, .95, 1.5, ry=.5, rx=-.35); m.lathe([[0, 0], [.15, .02], [.28, .07], [.34, .12], [.335, .125], [.27, .08], [.14, .03], [0, .01]], PNT, n=20, tint='#d5d5d2') ; m.pop(); m.tube([(-1.35, .9, 1.5), (-1.35, .95, 1.62), (-1.35, 1.25, 1.75)], .012, MET, n=6); m.tube([(1.4, .1, .1), (1.45, 1.5, .03)], .012, 'wood', n=6, tint='#c9a36a'); m.box(1.25, 0, .03, 1.55, .12, .1, 'fabric', r=.01, tint='#b04a3a'); chair(.3, .75, .1, '#4f6a7f')
    return m
REG = {}
def reg(name, f, lods=3): REG[name] = [f(i) for i in range(lods)]
def build():
    for l in (0, 1): n = 'ab'[1 - l]; reg(f'log_{n}', lambda i: loggia(i, bool(l))); reg(f'logr_{n}', lambda i: loggia(i, bool(l), True)); reg(f'gal_{n}', lambda i: gallery(i, bool(l))); reg(f'galr_{n}', lambda i: gallery(i, bool(l), True))
    for v in range(5): reg(f'pan_{v}', lambda i: panelwin(i, v))
    for v in range(4): reg(f'cel_{v}', lambda i: cellar(i, v), 2)
    for l in (0, 1): n = 'ab'[1 - l]; reg(f'logx_{n}', lambda i: loggia(i, bool(l), True, True)); reg(f'galx_{n}', lambda i: gallery(i, bool(l), True, True))
    for v in range(4): reg(f'shop_{v}', lambda i: shop(i, v), 2)
    reg('balc', small_balcony); reg('roofedge', roofedge, 2); reg('entry_0', lambda i: door_entry(i, 0), 2); reg('entry_1', lambda i: door_entry(i, 1), 2)
    for v in range(6): REG[f'clut_{v}'] = [clutter(v)]
    return REG
if __name__ == '__main__':
    for n, l in build().items(): print(n, [tris(m) for m in l])
