"""Trees, shrubs and hedges. Crowns are made of lobes: every lobe carries leaf masses from the foliage atlas (tools/city/foliage.py) on its outside and a dark closed core inside, which hides everything behind it.
Three levels: @0 near, @1 middle, far trees as pictures (public/textures/vegetation.ktx2, made by pack_veg.mjs). Shadows come from two crown discs per tree, built in src/world/vegetation.ts.
Writes test-out/city/glb/veg.glb, ref/ready/textures/vegetation.png, public/models/props/{veg.bin,veg.json}, public/textures/ground.png.
Usage: python tools/city/trees.py [model | place]; then node tools/city/pack_veg.mjs"""
import json, math, os, sys, numpy as np, cv2
from PIL import Image
from kit import *
L.update(bark_pine=21, bark_cherry=22, foliage=23, meadow=24, forest_floor=25)
WD = ROOT + '/public/world/'; RDY = ROOT + '/ref/ready/textures/'
CORE_E, CORE_D, LEAF, EVER, EPUFF = 11, 12, 14, 15, 16  # closed cores (evergreen, deciduous), leaf masses, fixed evergreen cards, evergreen masses
# cell of the atlas, height, crown radius, crown base (share of H), lobes, lobe radius (share of R), cards per lobe near / middle, card size (share of lobe radius), bark, trunk radius
SP = {'linden': dict(c=0, H=12, R=3.9, b=.24, n=14, l=.40, k=(14, 5), s=1.38, bark='bark', r=.19, tint='#d8d2c6'),
      'maple': dict(c=1, H=12.5, R=4.7, b=.24, n=15, l=.37, k=(14, 5), s=1.38, bark='bark', r=.22, tint='#cfc8bc'),
      'plane': dict(c=2, H=13, R=4.8, b=.30, n=13, l=.37, k=(14, 5), s=1.40, bark='bark_cherry', r=.21, tint='#ffffff', bb=1),
      'birch': dict(c=3, H=13, R=2.9, b=.28, n=14, l=.42, k=(14, 5), s=1.45, bark='bark_cherry', r=.12, tint='#ffffff', bb=2, droop=.8),
      'poplar': dict(c=9, H=17, R=1.7, b=.07, n=12, l=.66, k=(14, 5), s=1.38, bark='bark', r=.24, tint='#c9c4b8'),
      'spruce': dict(c=4, H=17, R=2.9, b=.07, n=0, l=0, k=(0, 0), s=1, bark='bark', r=.19, tint='#b9a594'),
      'pine': dict(c=5, H=14, R=3.5, b=.50, n=12, l=.33, k=(14, 5), s=1.55, bark='bark_pine', r=.20, tint='#ffffff'),
      'shrub': dict(c=6, H=1.5, R=1.0, b=0, n=4, l=.58, k=(13, 4), s=.80, bark='bark', r=.03, tint='#ffffff')}
def unit(v): return v / (np.linalg.norm(v) + 1e-9)
def frame(n, up): x = unit(np.cross(up, n)); return x, np.cross(n, x)
HEX = [(math.cos(a), math.sin(a)) for a in np.radians([0, 60, 120, 180, 240, 300])]
def card(m, c, n, s, cell, ao, r, kind):
    """Leaf mass: six-sided picture that the shader turns to the camera. All corners lie in the centre, the texture coordinate gives the corner, the first data byte the size in steps of 5 cm, the normal the side of the crown."""
    u0, v0 = (cell % 4) / 4, 1 - (cell // 4 + 1) / 4; h = int(r.integers(255)); m.add([c] * 6, [n] * 6, [(u0 + .125 + a * .1235, v0 + .125 + b * .1235) for a, b in HEX], [[0, 1, 2], [0, 2, 3], [0, 3, 5], [3, 4, 5]], 'foliage', kind=kind, p1=int(110 + 110 * r.random()), p2=h, tint=np.ones(3) * r.uniform(.80, 1.0)); m.C[-1][:, 3] = ao(np.array(c)); m.D[-1][:, 0] = min(255, round(s * 20))
UPR = np.array([0, 1., 1e-3])
def octa(m, c, rad, kind, shade, r, sub=False):
    """Closed core of a lobe: octahedron with leaf texture."""
    V = np.array([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], 'f8'); a = r.uniform(0, 1.5); R_ = np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]]); F = [[0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0], [0, 4, 3], [4, 1, 3], [1, 5, 3], [5, 0, 3]]; V = V @ R_.T
    P, N, U, I = [], [], [], []
    for f in F:
        t = V[f]; g = unit(np.cross(t[1] - t[0], t[2] - t[0])); w = -1 if g @ t.mean(0) < 0 else 1; o = len(P)
        for q in t: p = c + q * rad; P.append(p); N.append(q); U.append((p[0] + p[2] * .7, p[1] + p[2] * .3))
        I.append([o, o + 1, o + 2] if w > 0 else [o, o + 2, o + 1])
    m.add(P, N, U, I, 'foliage', kind=kind, tint=np.ones(3) * shade, p2=128); m.C[-1][:, 3] = [.55 + .25 * max(0, n[1]) for n in N]
def limb(m, pts, rad, ns, mat, tint, ao, p1=0, flare=False):
    P, N, U, I = [], [], [], []; pts = np.array(pts, 'f8'); d = np.gradient(pts, axis=0); L_ = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]); nu = max(.45, round(rad[0] * 6.28 / .45) * .45)
    for i, (p, t, q) in enumerate(zip(pts, d, rad)):
        t = unit(t); x = unit(np.cross(t, [0, 0, 1] if abs(t[2]) < .9 else [1, 0, 0])); y = np.cross(t, x)
        for j in range(ns + 1): a = j / ns * 2 * math.pi; n = x * math.cos(a) + y * math.sin(a); k = 1 + (.22 * max(0, math.sin(2.5 * a + .4)) if flare and i == 0 else 0); P.append(p + n * q * k); N.append(n); U.append((a / (2 * math.pi) * nu, L_[i]))
        if i: a0 = (i - 1) * (ns + 1); [I.extend([[a0 + j, a0 + j + 1, a0 + ns + 2 + j], [a0 + j, a0 + ns + 2 + j, a0 + ns + 1 + j]]) for j in range(ns)]
    I, P, N = np.array(I), np.array(P), np.array(N); f = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); I = I if (f * N[I[:, 0]]).sum() > 0 else I[:, ::-1]; m.add(P, N, U, I, mat, tint=tint, p1=p1, p2=128); m.C[-1][:, 3] = [ao(p) for p in P]
def profile(t, kind):
    """Relative crown radius at height share t."""
    if kind == 'poplar': return min(1, (t / .25) ** .5) * (1 - max(0, (t - .55) / .45) ** 1.7) ** .7
    return max(.05, 1 - ((t - .42) / (.46 if t < .42 else .60)) ** 2) ** .5
def lobes(name, r):
    s = SP[name]; H, R, n, yb = s['H'], s['R'], s['n'], s['b'] * s['H']; rl = s['l'] * R; out = []
    if name == 'shrub': return [(np.array([math.cos(i * 2.4) * .42, .52 + .30 * (i == 3) + r.uniform(-.06, .08), math.sin(i * 2.4) * .42]) * (1 if i < 3 else np.array([.2, 1, .2])), np.array([.60, .55, .60]) * r.uniform(.85, 1.1)) for i in range(n)]
    for i in range(n):
        t = (i + .5) / n; a = i * 2.39996 + r.uniform(-.25, .25); y = yb + rl * .62 + (H - yb - rl * 1.35) * t ** .92; q = R * profile(t, name); rr = rl * r.uniform(.66, 1.20) * (.86 if t > .85 else 1); o = max(0, q - rr * .92) * (r.uniform(.74, 1.20) if t < .93 else .1) if name != 'poplar' else q * r.uniform(.04, .20)
        if name == 'pine': o *= r.uniform(.8, 1.3); y += r.uniform(-.5, .5) * rl; rv = np.array([rr * 1.25, rr * .66, rr * 1.25]) * r.uniform(.72, 1.1)
        elif name == 'birch': rv = np.array([rr * .92, rr * 1.25, rr * .92])
        else: rv = np.array([rr, rr * .88, rr])
        out.append((np.array([math.cos(a) * o, y, math.sin(a) * o]), rv))
    return out
def tree(name, lod):
    s = SP[name]; H, R = s['H'], s['R']; yb = s['b'] * H; r = np.random.default_rng(sum(map(ord, name))); m = Mesh(); near = lod == 0; ever = name in ('spruce', 'pine'); kind = EPUFF if ever else LEAF; cen = np.array([0, yb + (H - yb) * .46, 0]); ext = np.array([R, (H - yb) * .56, R]); bb = s.get('bb', 0)
    def ao(q): e = (q - cen) / ext; d = min(1.1, np.linalg.norm(e)); return float(np.clip((.46 + .54 * d ** 2.0) * (.80 + .20 * np.clip(e[1] + .7, 0, 1)), .36, 1))
    wood = lambda q: .9 if q[1] < yb else .55
    if name == 'spruce': return spruce(m, s, near, r, ao, wood)
    LB = lobes(name, r); sway = lambda y: np.array([math.sin(y * .45 + 1) * .16, 0, math.cos(y * .38) * .16]) * (y / H)
    if name not in ('birch', 'pine'):
        for c, rv in LB: octa(m, c * np.array([.90, 1, .90]), rv * (.50 if near else .70), CORE_D, .50, r)
    if name == 'pine' and not near:
        for c, rv in LB: octa(m, c, rv * .6, CORE_E, .75, r)
    if name != 'shrub':
        top = H * (.90 if name != 'pine' else .93); ys = [-.15, .30, *np.linspace(1.1, top, 6 if near else 3)]; rr = [s['r'] * 1.42, s['r'] * 1.10, *(s['r'] * np.linspace(1, .14, len(ys) - 2))]; limb(m, [np.array([0, y, 0]) + sway(y) for y in ys], rr, 10 if near else 5, s['bark'], s['tint'], wood, bb, True)
        if name == 'pine': m.C[-1][:, :3] *= np.clip(1 - (m.P[-1][:, 1:2] / H - .25) * np.array([[-.0, .55, .95]]), .25, 1)  # upper trunk reddish
        for i, (c, rv) in enumerate(LB):
            if not near and i % 2: continue
            y0 = max(yb * .82, c[1] - np.hypot(c[0], c[2]) * (.75 if name != 'poplar' else 2.0) - .2); b0 = np.array([0, y0, 0]) + sway(y0); e = c - np.array([0, rv[1] * .25, 0]); md = (b0 + e) / 2 + np.array([0, -.10 if name != 'pine' else .1, 0]) * np.hypot(c[0], c[2]); w = s['r'] * .42 * (1 - .55 * y0 / H); ts = np.linspace(0, 1, 4 if near else 2); pt = [(1 - t) ** 2 * b0 + 2 * t * (1 - t) * md + t * t * e for t in ts]; limb(m, pt, w * np.linspace(1, .35, len(pt)), 5 if near else 3, s['bark'], s['tint'], wood, bb)
            if near:
                for j in range(3): d = unit(np.array([math.cos(j * 1.7 + i), r.uniform(.1, .8), math.sin(j * 1.7 + i)])) * rv * .95; q = pt[2] if j % 2 else pt[3]; limb(m, [q, q + d], [w * .32, w * .07], 3, s['bark'], s['tint'], wood, bb)
    k = s['k'][lod]; g = 2.39996; ND = 120
    for i, (c, rv) in enumerate(LB):
        rm = float(rv.mean()); oc = unit((c - cen) / ext); inner = [(d, q) for j, (d, q) in enumerate(LB) if j != i]; kk = k + (1 if name != 'shrub' and i == len(LB) - 1 else 0); done = 0
        cd = []
        for t in range(ND):  # directions that lead outwards and not into a neighbouring lobe
            yy = 1 - 2 * (t + .5) / ND; a = t * g + i; d = np.array([math.sqrt(1 - yy * yy) * math.cos(a), yy, math.sqrt(1 - yy * yy) * math.sin(a)]); p = c + d * rv * .80; w = max(0, -.10 - d @ oc) * 3 + sum(max(0, .80 - np.linalg.norm((p - q0) / q1)) for q0, q1 in inner) * 2; cd.append((d, p, w))
        pick = []
        for _ in range(kk): pick.append(max(range(ND), key=lambda j: min([np.linalg.norm(cd[j][0] - cd[q][0]) for q in pick] + [1.2 + .5 * (cd[j][0] @ oc)]) - cd[j][2]))
        for j in pick:
            d, p, _ = cd[j]; p = c + d * rv * (r.uniform(.62, 1.02) if name != 'shrub' else r.uniform(.66, .90))
            if name == 'shrub' and p[1] < .18: p[1] = .18 + .1 * r.random()
            n = unit(unit(d + np.array([0, .10, 0])) * .62 + unit((p - cen) / ext) * .5); card(m, p, n, rm * s['s'] * ((.56 if near else .76) if name != 'shrub' else (.70 if near else .98)) * r.uniform(.78, 1.18), s['c'], ao, r, kind)
    return m
def spruce(m, s, near, r, ao, wood):
    """Whorls of hanging boughs around a dark inner cone."""
    H, R = s['H'], s['R']; yb = s['b'] * H; nc = 7; P, N, U, I = [], [], [], []
    for j in range(nc + 1): a = j / nc * 6.2832; n = np.array([math.cos(a), .35, math.sin(a)]); P += [(n[0] * R * .36, yb + .5, n[2] * R * .36), (0, H * .80, 0)]; N += [n, n]; U += [(j * .7, 0), (j * .7, H)]
    for j in range(nc): I.append([j * 2, j * 2 + 1, j * 2 + 2])
    m.add(P, N, U, I, 'foliage', kind=CORE_E, tint=(.24, .30, .34), p2=128); m.C[-1][:, 3] = .45
    limb(m, [(0, -.15, 0), (0, .4, 0), (0, H * .5, 0), (0, H * .97, 0)], [s['r'] * 1.4, s['r'], s['r'] * .6, .02], 8 if near else 4, 'bark', s['tint'], wood, 0, True)
    nt = 21 if near else 11; cell = s['c']; u0, v0 = (cell % 4) / 4, 1 - (cell // 4 + 1) / 4
    def bough(b0, o, ln, w, dr, curl, ao, hang):
        """Strip of two bent segments; `hang` lets its sides fall like a curtain."""
        sd = np.array([-o[2], 0, o[0]]); Pq, Nq, Uq = [], [], []; q = b0.copy(); ts = (0, .5, 1) if near else (0, 1)
        for i, f in enumerate(ts):
            if i: a = dr + curl * (f - .25); q = q + unit(o + np.array([0, a, 0])) * ln * (ts[i] - ts[i - 1])
            for g, zz in ((-1, -hang), (0, 0), (1, -hang)): Pq.append(q + sd * w * g + np.array([0, zz * w, 0])); Nq.append(unit(o * .70 + np.array([0, .52, 0]) + sd * g * .55)); Uq.append((u0 + .125 + g * .122, v0 + .004 + f * .242))
        I = [t for i in range(len(ts) - 1) for t in ([i * 3, i * 3 + 1, i * 3 + 4], [i * 3, i * 3 + 4, i * 3 + 3], [i * 3 + 1, i * 3 + 2, i * 3 + 5], [i * 3 + 1, i * 3 + 5, i * 3 + 4])]
        m.add(Pq, Nq, Uq, I, 'foliage', kind=EVER, p1=int(60 + 60 * r.random()), p2=int(r.integers(255)), tint=np.ones(3) * r.uniform(.74, 1.06)); m.C[-1][:, 3] = np.interp(np.repeat(ts, 3), [0, 1], ao)
    for i in range(nt):
        t = i / (nt - 1); y = yb + (H * .95 - yb) * t ** .90; Rr = R * (1 - t) ** .86 * (1 + .12 * math.sin(i * 2.1)) + .22; k = (8 if near else 6) if t < .5 else (6 if near else 5) if t < .85 else 4
        for j in range(k):
            a = (j + .5 * (i % 2)) / k * 6.2832 + r.uniform(-.34, .34); o = np.array([math.cos(a), 0, math.sin(a)]); ln = Rr * r.uniform(.62, 1.22) * 1.06; dr = -.26 - .30 * (1 - t) + .8 * max(0, t - .6); w = max(.30, ln * (.36 if near else .66)) * r.uniform(.9, 1.15); yj = r.uniform(-.85, .85) * (H - yb) / nt * (1 - .6 * t); b0 = np.array([0, max(.5, y + .12 * ln + yj), 0]) + o * ln * .06; bough(b0, o, ln, w, dr, .55 if near else 0, (.42, 1), .30)
            if near and t < .9:
                for sg in (-1, 1):  # side shoots, hanging
                    f = r.uniform(.30, .62); a2 = a + sg * r.uniform(.55, .95); l2 = ln * r.uniform(.42, .58); bough(b0 + unit(o + np.array([0, dr, 0])) * ln * f, np.array([math.cos(a2), 0, math.sin(a2)]), l2, l2 * .40, dr - .35, .2, (.55, .95), .5)
    for q in (0, 1.05, 2.1): x = np.array([math.cos(q), 0, math.sin(q)]); hh = H * .10; m.add([x * -.28 + (0, H * .90, 0), x * .28 + (0, H * .90, 0), x * .28 + (0, H * .90 + hh, 0), x * -.28 + (0, H * .90 + hh, 0)], [[x[2], .5, -x[0]]] * 4, [(u0 + .07, v0 + .06), (u0 + .18, v0 + .06), (u0 + .18, v0 + .245), (u0 + .07, v0 + .245)], [[0, 1, 2], [0, 2, 3]], 'foliage', kind=EVER, p1=60, p2=200)
    return m
def hedge(lod):
    """One metre of clipped hedge: closed body with the leaf tile, near level with loose leaves on the upper edges."""
    m = Mesh(); r = np.random.default_rng(3); d, b = .33, .10; pr = [(-d - .03, -.05), (-d, .5), (-d, 1 - b), (-d + b, 1.0), (d - b, 1.0), (d, 1 - b), (d, .5), (d + .03, -.05)]; nm = [(-1, -.05), (-1, .05), (-.85, .55), (-.4, .92), (.4, .92), (.85, .55), (1, .05), (1, -.05)]; l = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(np.array(pr), axis=0).T))]); P, N, U = [], [], []
    for (z, y), (nz, ny), v in zip(pr, nm, l): P += [(-.5, y, z), (.5, y, z)]; N += [(0, ny, nz)] * 2; U += [(0, v), (1, v)]
    I = []; [I.extend([[2 * i, 2 * i + 1, 2 * i + 3], [2 * i, 2 * i + 3, 2 * i + 2]]) for i in range(len(pr) - 1)]; I = np.array(I); f = np.cross(np.array(P)[I[:, 1]] - np.array(P)[I[:, 0]], np.array(P)[I[:, 2]] - np.array(P)[I[:, 0]]); I = I if (f * np.array(N)[I[:, 0]]).sum() > 0 else I[:, ::-1]; m.add(P, N, U, I, 'foliage', kind=CORE_E, p2=128, p1=1); m.C[-1][:, 3] = [.45 + .55 * min(1, max(0, p[1]) * 1.3) for p in P]
    for s in (-1, 1): Q = [(s * .5, -.05, -d), (s * .5, -.05, d), (s * .5, 1 - b, d), (s * .5, 1.0, 0), (s * .5, 1 - b, -d)]; J = [[0, 1, 2], [0, 2, 4], [4, 2, 3]]; m.add(Q, [(s, .1, 0)] * 5, [(p[2], p[1]) for p in Q], J if s < 0 else [q[::-1] for q in J], 'foliage', kind=CORE_E, p2=128, p1=1); m.C[-1][:, 3] = [.45 + .55 * min(1, max(0, p[1]) * 1.3) for p in Q]
    if lod == 0:
        u0, v0 = .5, .5
        for i in range(7):  # fringe standing out of the surface
            x = (i + .5) / 7 - .5; z = (-d + .04, d - .04, 0)[i % 3]; w = .24; y = (.90, .90, .97)[i % 3]; h = .15; a = r.uniform(-.25, .25); tx = np.array([math.cos(a), 0, math.sin(a)]) * w; nn = (0, .75, (-.6, .6, 0)[i % 3]); u = u0 + .04 + .11 * r.random(); m.add([np.array([x, y, z]) - tx, np.array([x, y, z]) + tx, np.array([x, y + h, z * 1.16]) + tx, np.array([x, y + h, z * 1.16]) - tx], [nn] * 4, [(u, v0 + .165), (u + .07, v0 + .165), (u + .07, v0 + .245), (u, v0 + .245)], [[0, 1, 2], [0, 2, 3]], 'foliage', kind=EVER, p1=60, p2=int(r.integers(255)))
    return m
def sprite(m, H, R, bare, S=(512, 1024), W=None):
    """Orthographic picture of a model, parts composited back to front, seen against an even sky; returns premultiplied rgba."""
    SX, SY = S; k0 = min((SY - 6) / (H * 1.02), SX / (R * 2.56)); W = SX / k0 if W is None else W; px = lambda p: np.stack([(p[:, 0] * k0 + SX / 2), SY - 3 - p[:, 1] * k0], 1); im = np.zeros((SY, SX, 4), 'f4'); P, N, U, Co, D, I = m.arrays(); P = P.copy(); pf = (D[:, 1] == LEAF) | (D[:, 1] == EPUFF); uu = ((U * 4) % 1 - .5) / .494; an = D[:, 3] * .1713; sz = D[:, 0] / 20 * pf; P[:, 0] += (uu[:, 0] * np.cos(an) - uu[:, 1] * np.sin(an)) * sz; P[:, 1] += (uu[:, 0] * np.sin(an) + uu[:, 1] * np.cos(an)) * sz; I = I[~(pf[I[:, 0]] & (N[I[:, 0], 2] < -.3))]; T = P[I]; order = np.argsort(T[:, :, 2].mean(1)); TL = np.asarray(Image.open(RDY + 'foliage_albedo.jpg').resize((256, 256), Image.LANCZOS)).astype('f4'); BK = {n: np.asarray(Image.open(RDY + n + '_albedo.jpg').resize((32, 32), Image.BOX)).astype('f4').mean((0, 1)) for n in ('bark', 'bark_cherry', 'bark_pine')}
    for k in order:
        t = I[k]; q = px(P[t]).astype('f4'); x0, y0 = np.floor(q.min(0)).astype(int) - 1; x1, y1 = np.ceil(q.max(0)).astype(int) + 2; x0, y0, x1, y1 = max(0, x0), max(0, y0), min(SX, x1), min(SY, y1); kd = D[t[0], 1]
        if x1 <= x0 or y1 <= y0 or bare and kd in (LEAF, CORE_D): continue
        o = np.array([x0, y0], 'f4'); mask = np.zeros((y1 - y0, x1 - x0), 'u1'); cv2.fillConvexPoly(mask, np.round((q - o) * 16).astype('i4'), 1, cv2.LINE_8, 4); nz = N[t].mean(0); sh = float((Co[t, :3].mean() * (.45 + .55 * Co[t, 3].mean())) ** .8 * (.80 + .36 * nz[1]))
        if kd in (LEAF, EVER, EPUFF):
            uv = np.stack([U[t, 0] * 2048, (1 - U[t, 1]) * 2048], 1).astype('f4')
            e1, e2 = q[1] - q[0], q[2] - q[0]
            if abs(e1[0] * e2[1] - e1[1] * e2[0]) < 1: continue
            a0 = uv.min(0).astype(int) - 2; a0 = np.maximum(a0, 0); sub = ATL[a0[1]:a0[1] + 520, a0[0]:a0[0] + 520]; f = .25; sub = cv2.resize(sub, None, fx=f, fy=f, interpolation=cv2.INTER_AREA); A = cv2.getAffineTransform((q - o).astype('f4'), ((uv - a0) * f).astype('f4')); w = cv2.warpAffine(sub, A.astype('f4'), (x1 - x0, y1 - y0), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP); al = np.clip((w[..., 3:] / 255 - .25) * 2, 0, 1) * mask[..., None]; c = w[..., :3] * sh
        elif kd in (CORE_E, CORE_D): al = mask[..., None].astype('f4'); gy, gx = np.mgrid[y0:y1, x0:x1]; c = TL[(gy * 3) % 256, (gx * 3) % 256] * Co[t, :3].mean(0) * .55
        else: al = mask[..., None].astype('f4'); n = next(k_ for k_, v_ in L.items() if v_ == D[t[0], 0]); b = D[t[0], 2]; c = np.broadcast_to((BK[n] * (1.55 if b == 1 else 1) if b < 2 else np.array([190, 186, 178.])) * np.sqrt(Co[t, :3].mean(0)) * (.5 + .5 * sh) * (.85 + .25 * abs(nz[0])), (*mask.shape, 3))
        r_ = im[y0:y1, x0:x1]; r_[..., :3] = r_[..., :3] * (1 - al) + c * al; r_[..., 3:] = r_[..., 3:] * (1 - al) + al
    return cv2.resize(im, (SX // 2, SY // 2), interpolation=cv2.INTER_AREA), W
def bleed(im):
    rgb, al = im[..., :3], im[..., 3]; acc, w = rgb.copy(), al.copy()
    for s in (2, 8, 40): k = np.clip(1 - w, 0, 1); acc += cv2.GaussianBlur(rgb, (0, 0), s) * k[..., None]; w += cv2.GaussianBlur(al, (0, 0), s) * k
    return np.concatenate([np.clip(acc / np.maximum(w, 1e-3)[..., None], 0, 255), al[..., None] * 255], -1)
def main():
    """Far pictures: 8 columns of 256 x 512 px, upper row summer, lower row winter; last column two shrubs."""
    global ATL; ATL = np.asarray(Image.open(RDY + 'foliage.png')).astype('f4'); nodes, info = [], []; A = np.zeros((1024, 2048, 4), 'f4'); col = 0
    for n, s in SP.items():
        l0, l1 = tree(n, 0), tree(n, 1); nodes += [(f'{n}@0', l0, None), (f'{n}@1', l1, None)]; print(n, tris(l0), tris(l1), flush=True)
        if n == 'shrub':
            im, _ = sprite(l0, 2.55, 1.0, False, (512, 512)); A[256:512, 1792:2048] = bleed(im); A[0:256, 1792:2048] = bleed(im) * np.array([1.35, 1.12, 1.25, 1]); A[768:1024, 1792:2048] = bleed(im) * np.array([.75, .62, .6, .9]); A[512:768, 1792:2048] = A[768:1024, 1792:2048]; info.append([n, 7, round(2.55 * 1.02 * 256 / 253, 3), 1]); continue
        for j, bare in enumerate((False, True)): im, W = sprite(l0, s['H'], s['R'], bare); A[j * 512:(j + 1) * 512, col * 256:(col + 1) * 256] = bleed(im)
        info.append([n, col, round(W, 3), int(n in ('spruce', 'pine'))]); col += 1
    for i in (0, 1): nodes.append((f'hedge@{i}', hedge(i), None)); print('hedge', tris(nodes[-1][1]))
    A = np.clip(A, 0, 255).astype('u1'); Image.fromarray(A).save(RDY + 'vegetation.png'); b = A[..., :3] * (A[..., 3:] / 255.) + np.array([150, 185, 225]) * (1 - A[..., 3:] / 255.); os.makedirs(ROOT + '/test-out/city/glb', exist_ok=True); Image.fromarray(b.astype('u1')).save(ROOT + '/test-out/city/trees.jpg'); write_glb(ROOT + '/test-out/city/glb/veg.glb', nodes)
    json.dump(dict(far=info, species={n: dict(H=s['H'], R=s['R'], base=s['b'], trunk=s['r']) for n, s in SP.items()}), open(ROOT + '/test-out/city/veg_info.json', 'w'))
def place():
    import ground as GR; from shapely.geometry import Polygon, Point; import shapely; OF = np.load(ROOT + '/test-out/city/offs.npy').astype('f4') / 1000; GY = lambda x, z: float(GR.T(x, z)) + float(GR.bil(OF, x, z, GR.G, .5)); r = np.random.default_rng(9); PL = {n: [] for n in [*SP, 'hedge']}; BP = [Polygon(b['ring']).buffer(0) for b in json.load(open(WD + 'buildings.json'))]; BT = shapely.STRtree(BP); low = GR.raster([l for l in GR.LC if GR.LOW(l)], 1)
    free = lambda x, z: math.hypot(x + 45, z + 3.5) < 9 or 110 < x < 156 and -72 < z < -46 or 200 < x < 240 and -30 < z < 8  # playground, square, sculpture: see docs/NOTIZ_WELT.md
    def add(n, x, z, H, R, ry=None, cell=0):
        if n == 'shrub' and free(x, z) or 118 < x < 132 and -69 < z < -59: return  # climbing net
        if n == 'spruce' and 95 < x < 160 and -142 < z < -118: n = 'linden'
        k = SP[n]; t = r.uniform(.88, 1.26); y = r.uniform(-.08, .12); PL[n].append([x, GY(x, z), z, r.uniform(0, 6.28) if ry is None else ry, R / k['R'], H / k['H'], r.random(), cell, 0, 0, t * (1 + y), t, t * (1 - y)])
    HARD = lambda l: l['kind'] in ('rail', 'water') or l['kind'] == 'concrete' and l.get('sub') == 'platform' or l['kind'] == 'asphalt' and l.get('sub') in ('road', 'service'); hard = GR.raster([l for l in GR.LC if HARD(l)], 1); near_road = cv2.dilate(GR.raster([l for l in GR.LC if l['kind'] == 'asphalt' and l.get('sub') == 'road'], 1), np.ones((25, 25), 'u1')); on = lambda a, x, z: a[int(np.clip((z - GR.Z0) * 4, 0, GR.NZ - 1)), int(np.clip((x - GR.X0) * 4, 0, GR.NX - 1))] > 0; lost = 0; cnt = {}
    for t in json.load(open(WD + 'trees.json')):
        k = t['kind']; h, cr = t['h'], t['crownR']; x, z = t['x'], t['z']; q = (x * .731 + z * .417) % 1; core = abs(x) < 300 and abs(z) < 250; ra = h / max(cr, .5)
        # No tree stands on the carriageway, a platform or the rails: the survey gives the crown centre, the trunk may be up to 2.5 m beside it.
        if on(hard, x, z):
            c = [(x + d * math.cos(a), z + d * math.sin(a)) for d in (.8, 1.6, 2.5) for a in np.arange(0, 6.28, .785)]; c = [p for p in c if not on(hard, *p)]
            if not c: lost += 1; continue
            x, z = c[0]
        # Species after the photos of the estate: pines and spruces, large maples, limes, planes along the streets and at the school, few birches.
        street = on(near_road, x, z); n = 'poplar' if k == 'columnar' else ('pine' if (q < .62 if core else q < .25) and ra < 5.2 else 'spruce') if k == 'conifer' else 'shrub' if h < 3 else 'birch' if ra > 4.6 else 'plane' if street and q < .6 else 'maple' if q < .40 else 'linden' if q < .74 else 'birch' if q < .82 and cr < 3.6 else 'plane' if q < .88 and core else 'maple'
        cr = float(np.clip(cr, h * .15, h * .42)) if n not in ('poplar', 'spruce') else float(np.clip(cr, h * .09, h * .20))
        if len(BT.query(Point(x, z).buffer(.35), 'intersects')) or GR.NOGO.contains(Point(x, z)): continue
        add(n, x, z, h, cr, cell=int(q * 97) % 3 if n == 'shrub' else 0); cnt[n] = cnt.get(n, 0) + 1
    print('trees', cnt, 'left out on hard ground', lost)
    for l in GR.LC:  # planted beds; the one beside the water play has irises (landmarks.py)
        if l['kind'] != 'bed' or Polygon(l['ring']).buffer(0).distance(Point(-36.5, -92.5)) < .2: continue
        p = Polygon(l['ring'], [h for h in (l.get('holes') or []) if len(h) > 3]).buffer(-.35); 
        if p.is_empty: continue
        x0, z0, x1, z1 = p.bounds; c = p.centroid; core = abs(c.x) < 300 and abs(c.y) < 250
        if lawnbed(l): n = int(p.area * .012)  # open lawn under trees: only a few groups
        else: n = int(min(260, p.area * (.34 if core else .05)))
        k = int(r.integers(3)); left = n; had = len(PL['shrub'])
        while left > 0:  # groups of one kind
            x, z = r.uniform(x0, x1), r.uniform(z0, z1); left -= 1
            if not p.contains(Point(x, z)): continue
            k = int(r.integers(3)) if r.random() < .4 else k
            for g in range(int(r.integers(2, 6))):
                u, v = x + r.normal(0, .75), z + r.normal(0, .75); left -= 1
                if p.contains(Point(u, v)) and not on(hard, u, v) and not len(BT.query(Point(u, v).buffer(.5), 'intersects')): h = r.uniform(.7, 1.6); add('shrub', u, v, h, h * r.uniform(.62, .85), cell=k)
        if core and len(PL['shrub']) == had and not lawnbed(l) and p.area < 12: q = p.representative_point(); h = r.uniform(.9, 1.5); on(hard, q.x, q.y) or add('shrub', q.x, q.y, h, h * .8, cell=k)  # a small bed is never bare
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
                kk = int(r.integers(3))
                for g in range(int(r.integers(2, 5))):
                    p = a + d * (s + g * 1.15) + n * r.uniform(.8, 1.3)
                    if s + g * 1.15 < L_ - 1 and isg(*p) and not len(BT.query(Point(p).buffer(.35), 'intersects')): h = r.uniform(.7, 1.3); add('shrub', *p, h, h * r.uniform(.62, .80), cell=kk)
                s += r.uniform(14, 34)
    # Clipped round shrubs and loose groups on the lawns near buildings and paths, as on the photographs. Own random numbers: nothing else moves.
    keep_r, r = r, np.random.default_rng(31); made = []; soft = GR.raster([l for l in GR.LC if l['kind'] == 'grass'], 1)
    for b in B:
        if not b['core'] or b['kind'] in ('garage', 'other', 'row') or b['area'] < 150: continue
        pg = Polygon(b['ring']).buffer(0); ol = pg.buffer(3.2, join_style=2).exterior; s = r.uniform(3, 12)
        while s < ol.length:
            c = ol.interpolate(s); s += r.uniform(17, 30); big = r.random() < .45; kk = int(r.integers(3)); n_ = 1 if big else int(r.integers(2, 4))
            for g in range(n_):
                x, z = c.x + (0 if big else r.normal(0, .8)), c.y + (0 if big else r.normal(0, .8)); h = r.uniform(1.9, 2.8) if big else r.uniform(.8, 1.5)
                if all(isg(x + u * .9, z + v * .9) for u in (-1, 0, 1) for v in (-1, 0, 1)) and not len(BT.query(Point(x, z).buffer(1.1), 'intersects')) and all(math.hypot(x - a[0], z - a[1]) > 1.2 for a in made[-12:]): add('shrub', x, z, h, h * (.56 if big else r.uniform(.62, .8)), cell=kk); made.append((x, z))
    print('additional shrubs', len(made)); r = keep_r
    F = json.load(open(WD + 'furniture.json'))
    for l in F['lines']:
        if l['kind'] != 'hedge': continue
        q = GR.resample(np.array(l['pts'])[:, [0, 2]], .95)
        for a, e in zip(q[:-1], q[1:]): c = (a + e) / 2; d = e - a; PL['hedge'].append([c[0], GY(*c), c[1], math.atan2(-d[1], d[0]), 1, (l.get('h') or 1.3), r.random(), 0, 0, 0, 1, 1, 1])
    # clipped hedge on the south side of the main path, line read from the aerial picture (x 9..23), 1.7 m high after the photograph
    q = GR.resample(np.array([[8.6, -3.5], [14, -4.1], [23.5, -6.2]]), .95)
    for a, e in zip(q[:-1], q[1:]): c = (a + e) / 2; d = e - a; PL['hedge'].append([c[0], GY(*c), c[1], math.atan2(-d[1], d[0]), 1, 1.7, r.random(), 0, 0, 0, 1, 1, 1])
    for b in B:  # gardens of row houses
        if b['kind'] != 'row' or not (-420 < b['ring'][0][0] < 420): continue
        p = Polygon(b['ring']); rc = np.array(p.minimum_rotated_rectangle.exterior.coords); a, e, f = rc[0], rc[1], rc[2]; d1, d2 = e - a, f - e
        if np.hypot(*d1) < np.hypot(*d2): a, e, d1 = e, f, d2
        n = np.array([d1[1], -d1[0]]) / np.hypot(*d1); cen = np.array(p.centroid.coords[0]); w = min(np.hypot(*(rc[1] - rc[0])), np.hypot(*(rc[2] - rc[1]))); n = n if n[1] > 0 else -n; A, E = cen - d1 / 2 + n * (w / 2 + 7), cen + d1 / 2 + n * (w / 2 + 7); q = GR.resample(np.array([A - n * 6, A, E, E - n * 6]), .95); 
        for a, e in zip(q[:-1], q[1:]):
            c = (a + e) / 2; d = e - a
            if isg(*c) and not isl(*c) and not len(BT.query(Point(c).buffer(.5), 'intersects')): PL['hedge'].append([c[0], GY(*c), c[1], math.atan2(-d[1], d[0]), 1, 1.25, r.random(), 0, 0, 0, 1, 1, 1])
    for k_, v_ in PL.items(): PL[k_] = [a for a in v_ if not GR.NOGO.buffer(.5).contains(Point(a[0], a[2]))]
    # Mapped foot paths stay passable: hedges open where a path crosses, trunks standing in a path move to its edge.
    from shapely.geometry import LineString; RF = json.load(open(WD + 'roads.json'))['foot']; NF = [(n[0], n[2]) for n in RF['nodes']]; FE = [LineString([NF[e[0]], NF[e[1]]]) for e in RF['edges'] if NF[e[0]] != NF[e[1]]]; FT = shapely.STRtree(FE); opened = moved = 0
    def near(g, d): i = FT.query(g.buffer(d)); return min(((FE[j].distance(g), int(j)) for j in i), default=(9, -1))
    for k_, v_ in PL.items():
        if k_ == 'hedge':
            keep = [a for a in v_ if near(LineString([(a[0] - .5 * math.cos(a[3]), a[2] + .5 * math.sin(a[3])), (a[0] + .5 * math.cos(a[3]), a[2] - .5 * math.sin(a[3]))]), 1)[0] > .62]; opened += len(v_) - len(keep); PL[k_] = keep
        elif k_ != 'shrub':
            for a in v_:
                for _ in range(3):
                    p = Point(a[0], a[2]); d, j = near(p, 1)
                    if d >= .75: break
                    (x0, z0), (x1, z1) = FE[j].coords; L_ = math.hypot(x1 - x0, z1 - z0); nx, nz = -(z1 - z0) / L_, (x1 - x0) / L_; sd = 1 if (a[0] - x0) * nx + (a[2] - z0) * nz >= 0 else -1
                    c = next(((a[0] + nx * sd * e * q, a[2] + nz * sd * e * q) for q in (.9 - d, .9 + d) for e in (1, -1) if not on(hard, a[0] + nx * sd * e * q, a[2] + nz * sd * e * q) and near(Point(a[0] + nx * sd * e * q, a[2] + nz * sd * e * q), 1)[0] >= .75), None)
                    if c is None: break
                    a[0], a[2] = c; a[1] = GY(*c); moved += 1; break
    print('foot paths: hedge pieces left out', opened, 'trunks moved', moved)
    import far as FA
    for x, y, z in zip(*FA.belt()):
        n = ('linden', 'spruce', 'maple', 'linden')[int(r.integers(4))]; h = r.uniform(16, 27); k = SP[n]; PL[n].append([x, y - .5, z, 0, h * r.uniform(.24, .34) / k['R'] if n != 'spruce' else h * .17 / k['R'], h / k['H'], r.random(), 0, 0, 0, *([r.uniform(.72, 1.0)] * 3)])
    o = 0; head, buf = [], []
    for n, v in PL.items():
        if not v: continue
        a = np.array(v, '<f4'); buf.append(a); head.append([n, o, len(a), 2 if n in ('hedge', 'shrub') else 3]); o += len(a)
    np.concatenate(buf).tofile(ROOT + '/public/models/props/veg.bin'); json.dump(dict(sets=head, **json.load(open(ROOT + '/test-out/city/veg_info.json'))), open(ROOT + '/public/models/props/veg.json', 'w')); print(head)
    # R signed distance to the lawn edge (128 = edge, 2 cm per step, inside positive), G ground offset in half millimetres, B buildings; 0.5 m.
    # Large beds under trees inside the estate count as lawn, as in the photos; round each trunk a worn disc stays open.
    from scipy import ndimage as ndi; bld = GR.raster([dict(ring=b['ring']) for b in B], 1); gl = GR.raster([l for l in GR.LC if l['kind'] == 'grass' or l['kind'] == 'rail' and l.get('sub') == 'tram' or l['kind'] == 'bed' and lawnbed(l)], 1); gl[bld > 0] = 0
    for n in SP:
        if n == 'shrub': continue
        for a in PL[n]:
            if GR.X0 < a[0] < GR.X0 + GR.NXM and GR.Z0 < a[2] < GR.Z0 + GR.NZM: cv2.circle(gl, tuple(int(round(v)) for v in GR.px([[a[0], a[2]]])[0]), int((SP[n]['r'] * a[4] * 1.5 + .22) * GR.G * 16), 0, -1, cv2.LINE_8, 4)
    sd = (ndi.distance_transform_edt(gl) - ndi.distance_transform_edt(gl == 0)) / GR.G; sd = cv2.GaussianBlur(sd.astype('f4'), (0, 0), .8); gr = np.clip(128 + cv2.resize(sd, (2200, 2000), interpolation=cv2.INTER_AREA) * 50, 60, 196).astype('u1')
    raised = np.where(GR.raster([l for l in GR.LC if GR.LOW(l)], 1) > 0, 0, OF); of = np.clip(cv2.resize(raised.astype('f4'), (2200, 2000), interpolation=cv2.INTER_NEAREST) * 2000, 0, 255).astype('u1'); bm = cv2.resize(bld * 255, (2200, 2000), interpolation=cv2.INTER_AREA); Image.fromarray(np.stack([gr, of, bm], -1)).save(ROOT + '/public/textures/ground.png', optimize=True); print('ground.png', os.path.getsize(ROOT + '/public/textures/ground.png') // 1024, 'KB')
def lawnbed(l):
    from shapely.geometry import Polygon; p = Polygon(l['ring']); c = p.centroid; return l.get('sub') == 'wood' and p.area > 45 and abs(c.x) < 300 and abs(c.y) < 250
if __name__ == '__main__':
    if 'place' not in sys.argv: main()
    if 'model' not in sys.argv: place()
