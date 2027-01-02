"""Single objects of the Tscharnergut that exist once: bell tower, Marabut fountain, arcade of the shopping centre, pergola, coloured posts.
They go into the unique mesh of their tile (no extra draw calls). Own simplified models after photographs and the aerial picture, see docs/REFERENZ_ORT.md."""
import math, numpy as np
from kit import *
import modules as MD
T_ = MD.T; PI = math.pi
def ring(R, n, a0=0.): return [[math.cos(a) * R, math.sin(a) * R] for a in np.arange(n) / n * 2 * PI + a0]
def build(ex, GY, SG):
    WALLS = []
    def solid(x, z, hx, hz, h, ry=0., y=None):
        y = GY(x, z) if y is None else y; c, s = math.cos(ry), math.sin(ry); q = [(x + c * a + s * b, z - s * a + c * b) for a, b in ((-hx, -hz), (hx, -hz), (hx, hz), (-hx, hz))]
        for i in range(4): WALLS.append([*map(float, (*q[i], *q[(i + 1) % 4], y - .5, y + h))])
    def at(x, z, ry=0., y=None): m = ex(x, z); m.push(x, GY(x, z) if y is None else y, z, ry=ry); return m
    def pipe(m, a, b, r, tint, n=5, mat='paint', **k): m.tube([a, b], r, mat, n=n, cap=False, tint=tint, **k)
    def sign(m, name, x0, y0, x1, y1, z): u, v, w, h = SG[name]; m.add([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], [[0, 0, 1]] * 4, [[u, v], [u + w, v], [u + w, v + h], [u, v + h]], [[0, 1, 2], [0, 2, 3]], 'metal', kind=SIGN, p1=0)
    # --- bell tower: three silver tubes with zigzag braces, relief body, bells in rows, golden ball and star, hexagonal basin
    cx, cz = 225.6, -7.4; y0 = GY(cx, cz); m = at(cx, cz, .05, y0); hx = lambda R: ring(R, 6, .3)
    m.prism(hx(5.2), -.3, .45, 'concrete_smooth', holes=[hx(4.82)], r=0, tint=T_('#9a9a90', 'concrete_smooth')); m.prism(hx(4.82), 0, .30, 'paint', r=0, side=False, tint='#3c5050', kind=11); m.prism(hx(1.6), 0, .62, 'concrete_smooth', r=0, tint=T_('#8d8d84', 'concrete_smooth'))
    V = [np.array(p) - (cx, cz) for p in ((227.5, -6.9), (224.1, -6.2), (225.3, -9.5))]; top = [31.5, 28.9, 30.2]; sil = '#ffffff'; lev = [.8, 5.2, 10.1, 14.8, 19.7, 24.2, 28.9]
    for p, t in zip(V, top): m.tube([(p[0], .3, p[1]), (p[0], t, p[1])], .175, 'metal', n=10, tint=sil)
    c = sum(V) / 3; grey = '#dfe2e2'
    for k in range(3):  # open bays; on seven levels a flat sheet collar between two tubes: forked at the tubes, narrow in the middle
        a, b = V[k], V[(k + 1) % 3]; d = b - a; at_ = lambda t, y: (a[0] + d[0] * t, y, a[1] + d[1] * t)
        for i, y in enumerate(lev):
            up, dn = (.62, .62) if i else (.55, .45)
            m.bar([at_(.28, y), at_(.72, y)], .13, .34, 'metal', r=0, tint=grey)
            for t0, t1 in ((.03, .31), (.97, .69)): m.bar([at_(t0, y + up), at_(t1, y + .06)], .13, .22, 'metal', r=0, tint=grey); m.bar([at_(t0, y - dn), at_(t1, y - .06)], .13, .22, 'metal', r=0, tint=grey)
    for k in range(3):  # one large upright hexagon per side with a cut and raised angular line, salmon and pale green
        a, b = V[k], V[(k + 1) % 3]; d = b - a; l = np.hypot(*d); d /= l; n = np.array([d[1], -d[0]]); mid = (a + b) / 2; n = n if n @ (mid - c) > 0 else -n; hw, hh = l / 2 - .22, 2.1; cy = 7.62; col = T_('#c9796a' if k % 2 == 0 else '#b9cdbf', 'paint'); dark = '#2c2624' if k % 2 == 0 else '#39413c'
        w = lambda u, v, o: (mid[0] + d[0] * u * hw + n[0] * o, cy + v * hh, mid[1] + d[1] * u * hw + n[1] * o)
        def face(Q, o, tint, side=1):
            P = [w(u, v, o) for u, v in Q]; nn = np.array([n[0], 0, n[1]]) * side; I = [[0, i, i + 1] for i in range(1, len(Q) - 1)]; f = np.cross(np.subtract(P[1], P[0]), np.subtract(P[2], P[0])); I = I if f @ nn > 0 else [q[::-1] for q in I]; m.add(P, [nn] * len(P), [[u * hw, v * hh] for u, v in Q], I, 'paint', tint=tint)
        HX = [(0, 1), (1, .5), (1, -.5), (0, -1), (-1, -.5), (-1, .5)]; face(HX, .24, col); face(HX, -.30, col * .6, -1)
        for p, q in zip(HX, HX[1:] + HX[:1]):  # rim
            P = [w(*p, .24), w(*q, .24), w(*q, -.30), w(*p, -.30)]; f = np.cross(np.subtract(P[1], P[0]), np.subtract(P[2], P[0])); o = np.array([d[0] * (p[0] + q[0]), p[1] + q[1], d[1] * (p[0] + q[0])]); f = f / np.linalg.norm(f); s_ = f @ o > 0; m.add(P, [f if s_ else -f] * 4, [[0, 0], [2, 0], [2, .5], [0, .5]], [[0, 1, 2], [0, 2, 3]] if s_ else [[0, 2, 1], [0, 3, 2]], 'paint', tint=col * .82)
        mir = 1 if k % 2 == 0 else -1
        for L2, tt, wd, oo in (([(.48, .84), (-.42, .22)], dark, .05, .245), ([(.10, .44), (.38, .30)], dark, .05, .245), ([(-.95, -.02), (-.50, -.22)], dark, .05, .245), ([(-.42, -.22), (-.05, -.42), (.34, -.16)], dark, .05, .245), ([(.38, .30), (.38, -.16)], col * 1.0, .035, .285), ([(-.42, .22), (-.42, -.22)], col * 1.0, .035, .285)):
            for p, q in zip(L2[:-1], L2[1:]):
                p, q = np.array(p) * (mir, 1), np.array(q) * (mir, 1); e = (q - p) * (hw, hh); e = np.array([-e[1], e[0]]) / np.hypot(*e) * wd / np.array([hw, hh]); face([tuple(p - e), tuple(q - e), tuple(q + e), tuple(p + e)], oo, tt)
    pipe(m, (c[0], 18.0, c[1]), (c[0], 32.9, c[1]), .075, sil, 7, 'metal')  # inner mast carries bells, ball and star
    for k in range(3):  # eighteen bells in three upright rows of six, large below and small above
        u = (V[k] + V[(k + 1) % 3]) / 2 - c; u /= np.hypot(*u); u = u * .80
        for i in range(6):
            y = 20.05 + .72 * i - .018 * i * i; r = .40 - .045 * i; m.push(c[0] + u[0], y, c[1] + u[1]); m.lathe([[r, 0], [r * .93, r * .16], [r * .68, r * .55], [r * .56, r * 1.15], [r * .30, r * 1.38], [0, r * 1.42]], 'metal', n=10, tint='#4b4a3a'); m.lathe([[0, r * .1], [r * .9, r * .02]], 'metal', n=8, tint='#1c1b17'); m.pop()
            m.bar([(c[0], y + r * 1.5, c[1]), (c[0] + u[0] * 1.1, y + r * 1.5, c[1] + u[1] * 1.1)], .07, .09, 'metal', r=0, tint=grey)
    m.push(c[0], 26.6, c[1]); m.lathe([[.86 * math.sin(a), -.86 * math.cos(a)] for a in np.linspace(0, PI, 10)], 'paint', n=16, tint=T_('#c9982e', 'paint')); m.pop()
    sc = np.array([c[0], 34.0, c[1]]); gold = T_('#d8a233', 'paint'); D = [np.array(v, 'f8') for v in ((0, 1, 0), (.95, .32, 0), (-.95, .32, 0), (.59, -.72, .2), (-.59, -.72, -.2), (.3, .35, .9), (-.3, .35, -.9), (-.45, -.25, .85), (.45, -.25, -.85))]
    for q in D:  # solid star: nine long four-sided points
        q = q / np.linalg.norm(q); x = np.cross(q, [.3, .2, .9]); x /= np.linalg.norm(x); y_ = np.cross(q, x); tip = sc + q * 1.5; B4 = [sc + q * .22 + (x * math.cos(a) + y_ * math.sin(a)) * .24 for a in np.arange(4) * PI / 2]
        for i in range(4):
            P = [B4[i], B4[(i + 1) % 4], tip]; f = np.cross(P[1] - P[0], P[2] - P[0]); o = (P[0] + P[1]) / 2 - sc - q * .22; s_ = f @ o > 0; f = f / np.linalg.norm(f) * (1 if s_ else -1); m.add(P, [f] * 3, [[0, 0], [.3, 0], [.15, 1]], [[0, 1, 2]] if s_ else [[0, 2, 1]], 'paint', tint=gold * (.72 + .28 * (i % 2)))
    pipe(m, sc + (0, -1.5, 0), sc + (0, -.1, 0), .07, gold, 6)
    m.pop(); R6 = [(cx + math.cos(a) * 5.2, cz - math.sin(a) * 5.2) for a in -(np.arange(6) / 6 * 2 * PI + .3 - .05)]; WALLS.extend([*map(float, (*R6[i], *R6[(i + 1) % 6], y0 - .5, y0 + .45))] for i in range(6)); solid(cx, cz, 1.3, 1.3, 30)
    # --- Marabut fountain: fluted cube with round openings and a thick slab
    x, z = -45., -3.5; m = at(x, z, .19); c1 = T_('#3d3a33', 'concrete_board'); c2 = T_('#857f71', 'concrete_smooth'); c3 = T_('#5d564a', 'concrete_board'); R_ = .84; cy = 1.42; m.box(-1.75, -.25, -1.75, 1.75, .12, 1.75, 'concrete_smooth', r=0, faces='xXYzZ', tint=c1); m.box(-1.7, 2.62, -1.7, 1.7, 2.95, 1.7, 'concrete_smooth', r=0, tint=T_('#55524a', 'concrete_smooth'))
    for k in range(4):
        m.push(0, 0, 0, ry=k * PI / 2); n = 20; a = np.arange(n + 1) / n * 2 * PI + PI / 4; o = []
        for t in a: c_, s_ = math.cos(t), math.sin(t); f = 1 / max(abs(c_), abs(s_)); o.append((c_ * f * 1.5, cy + s_ * f * (1.2 if s_ > 0 else 1.3)))
        for i in range(n):
            t0, t1 = a[i], a[i + 1]; r0, r1 = [(math.cos(t) * 1.14, cy + math.sin(t) * 1.14) for t in (t0, t1)]; m.quad((*o[i], 1.5), (*o[i + 1], 1.5), (*r1, 1.5), (*r0, 1.5), 'concrete_smooth', tint=c1) if False else m.quad((*r0, 1.5), (*o[i], 1.5), (*o[i + 1], 1.5), (*r1, 1.5), 'concrete_smooth', tint=c1)
            for h_ in range(3):  # stepped rings, light where the water does not run
                ra, rb, za, zb = 1.14 - .10 * h_, 1.04 - .10 * h_, 1.5 - .08 * h_, 1.42 - .08 * h_; e0, e1, g0, g1 = [(math.cos(t) * q, cy + math.sin(t) * q) for q in (ra, rb) for t in (t0, t1)]; w_ = c2 * (.55 + .45 * (math.sin(t0) < .5)); m.quad((*g1, zb), (*g0, zb), (*g0, za), (*g1, za), 'concrete_smooth', tint=w_ * .8)
                m.quad((*g0, za), (*e0, za), (*e1, za), (*g1, za), 'concrete_smooth', tint=w_)
            q0, q1 = [(math.cos(t) * R_, cy + math.sin(t) * R_) for t in (t0, t1)]
            m.quad((*q1, 1.2), (*o[i + 1], 1.2), (*o[i], 1.2), (*q0, 1.2), 'concrete_smooth', tint=c1)
        for u in np.linspace(-1.44, 1.44, 13):
            e = math.sqrt(max(0, 1.17 ** 2 - u * u)); [m.box(u - .035, lo, 1.5, u + .035, hi, 1.54, 'concrete_smooth', r=0, faces='xXZ', tint=(c1, c3, c1, c1)[int((u + 2) * 7) % 4]) for lo, hi in (((.12, cy - e), (cy + e, 2.62)) if e > .2 else ((.12, 2.62),))]
        rr = np.random.default_rng(20 + k)
        for i in range(13):  # threads of water from the edge of the slab and in the upper half of the opening
            u = rr.uniform(-1.6, 1.6); z_ = 1.70; y1_ = 2.60; y0_ = rr.uniform(.14, 1.2); wd = rr.uniform(.002, .005); m.quad((u - wd, y0_, z_), (u + wd, y0_, z_), (u + wd, y1_, z_), (u - wd, y1_, z_), 'paint', tint='#8f9b9d')
        for i in range(12): u = rr.uniform(-.55, .55); y1_ = cy + math.sqrt(.84 ** 2 - u * u) - .01; wd = rr.uniform(.003, .007); y0_ = y1_ - rr.uniform(.15, .6); m.quad((u - wd, y0_, 1.24), (u + wd, y0_, 1.24), (u + wd, y1_, 1.24), (u - wd, y1_, 1.24), 'paint', tint='#a3b0b2')
        m.pop()
    m.prism(ring(1.28, 4, PI / 4), .12, .15, 'paint', r=0, side=False, tint='#2f3a38', kind=11); m.prism(ring(3.4, 20), -.5, .035, 'cobble', holes=[ring(1.8, 20)], r=0, tint='#b9b4a6'); m.pop(); solid(x, z, 1.5, 1.5, 3, .19)
    for i in range(7): a = i * .9; m = at(x + 3 + i * .85, z + 2.6 + .5 * math.sin(i), .2 * i); m.box(-.3, -.05, -.25, .3, .05, .25, 'concrete_smooth', r=0, faces='xXYzZ', tint=T_('#a5a196', 'concrete_smooth')); m.pop()
    # --- underground containers: grey plate with two rows of three inlets
    m = at(-43, -118, .19); m.box(-3, -.3, -2.5, 3, .03, 2.5, 'metal', r=0, faces='xXYzZ', tint='#8d9192')
    for i in range(3):
        for j, c_ in enumerate(('#4a5055', '#3d6b55')): u, v = (i - 1) * 1.9, (j - .5) * 2.3; m.box(u - .85, .03, v - 1.0, u + .85, .045, v + 1.0, 'metal', r=0, faces='Y', tint='#a4a8a9'); m.tube([(u, 0, v), (u, 1.0, v)], .30, 'paint', n=12, tint=T_(c_, 'paint')); m.push(u, 1.0, v); m.lathe([[.32, 0], [.32, .05], [.2, .18], [0, .2]], 'metal', n=12, tint='#b9bdbe'); m.pop(); m.box(u - .17, .62, v + .27, u + .17, .86, v + .315, 'rubber', r=0, tint='#101111')
    m.pop(); [solid(*(np.array([-43, -118]) + np.array([math.cos(.19) * u + math.sin(.19) * v, -math.sin(.19) * u + math.cos(.19) * v])), .28, .28, 1.2) for u in (-1.9, 0, 1.9) for v in (-1.15, 1.15)]
    # --- shopping centre: covered arcade on the side of the square, neutral shop signs
    a, b = np.array([195.2, 14.7]), np.array([240.9, 6.25]); d = (b - a) / np.hypot(*(b - a)); L_ = np.hypot(*(b - a)); n = np.array([d[1], -d[0]]); h = math.atan2(n[0], n[1]); o = (a + b) / 2; m = at(*(o + n * .0), h, 6.98); e0, e1 = -L_ / 2 - .9, L_ / 2 + .3; con = T_('#a9a69c', 'concrete_board')
    m.box(e0, 2.80, -.02, e1, 2.92, 1.55, 'plaster', r=0, faces='y', tint=T_('#8f8c84', 'plaster')); m.box(e0, 2.74, 1.5, e1, 3.52, 1.66, 'concrete_board', r=.012, faces='xXyYZz', tint=con, p1=1); m.box(e0, 3.30, 0, e1, 3.36, 1.5, 'gravel', r=0, faces='Y', tint='#a8a59b')  # continuous slab with a high, weathered edge
    for s in (e0, e1 - .16): m.box(s, 2.74, 0, s + .16, 3.52, 1.5, 'concrete_board', r=0, faces='xXyY', tint=con, p1=1)
    m.box(e0 - .02, 3.52, 1.47, e1 + .02, 3.55, 1.69, 'metal', r=0, faces='xXyYzZ', tint='#77756f')
    for i, nm in enumerate(('kiosk', 'apotheke', 'laden', 'baeck', 'coiffure')): u = (i - 2) * 8.4; w = 2.5 if nm != 'laden' else 3.3; g = w * 48 / 224; m.box(u - w / 2 - .05, 3.66 - g - .05, 1.66, u + w / 2 + .05, 3.71, 1.80, 'metal', r=0, faces='xXyYZz', tint='#8d8b86'); sign(m, 'sh:' + nm, u - w / 2, 3.66 - g, u + w / 2, 3.66, 1.81)
    for u in np.arange(-L_ / 2 + 2, L_ / 2, 4.2): m.box(u - .25, 2.785, .7, u + .25, 2.80, .95, 'paint', r=0, faces='y', tint='#fff0d8', kind=LAMP)
    for x0, r_ in ((2.4, 3.2),):  # small gable of glass over the passage
        y0, y1, z0, z1 = 3.50, 4.75, -7.0, -.9; C = [(x0 - r_, y0), (x0, y1), (x0 + r_, y0)]; gl = dict(tint=T_('#aebfc4', 'paint'))
        m.quad((C[0][0], y0, z1), (C[1][0], y1, z1), (C[1][0], y1, z0), (C[0][0], y0, z0), 'paint', **gl); m.quad((C[1][0], y1, z1), (C[2][0], y0, z1), (C[2][0], y0, z0), (C[1][0], y1, z0), 'paint', **gl); m.add([(*C[0], z1), (*C[2], z1), (*C[1], z1)], [[0, 0, 1]] * 3, [[0, 0], [2 * r_, 0], [r_, y1 - y0]], [[0, 1, 2]], 'paint', tint=T_('#9db0b6', 'paint'))
        for z in np.linspace(z1, z0, 5): m.bar([(C[0][0], y0 + .02, z), (C[1][0], y1 + .03, z)], .05, .06, 'paint', r=0, tint=T_('#e8e6df', 'paint')); m.bar([(C[1][0], y1 + .03, z), (C[2][0], y0 + .02, z)], .05, .06, 'paint', r=0, tint=T_('#e8e6df', 'paint'))
        m.bar([(C[1][0], y1 + .04, z1), (C[1][0], y1 + .04, z0)], .07, .07, 'paint', r=0, tint=T_('#e8e6df', 'paint')); m.bar([(C[0][0], y0, z1 + .02), (C[2][0], y0, z1 + .02)], .07, .07, 'paint', r=0, tint=T_('#e8e6df', 'paint'))
    m.pop()
    # --- water play: round wooden rail on posts and irises in the bed behind it (Wasserspiel_Tscharnergut_04)
    Q = [np.array(q) for q in ((-33.35, -86.3), (-34.0, -90.6), (-34.65, -94.9), (-35.0, -98.8))]; top = [GY(*q) + .62 for q in Q]; m = ex(*Q[0]); wd = T_('#a8957c', 'wood')
    for i in range(3):
        k = 3; P_ = [(*(Q[i] + (Q[i + 1] - Q[i]) * t),) for t in np.linspace(0, 1, k)]; yy = np.linspace(top[i], top[i + 1], k); m.tube([(p_[0], y_, p_[1]) for p_, y_ in zip(P_, yy)], .065, 'wood', n=8, tint=wd); WALLS.append([*map(float, (*Q[i], *Q[i + 1])), float(min(top[i], top[i + 1]) - 1), float(max(top[i], top[i + 1]) + .07)])
        for p_, y_ in list(zip(P_, yy))[:k - 1 if i < 2 else k]: m.tube([(p_[0], y_ - 1.0, p_[1]), (p_[0], y_ - .03, p_[1])], .055, 'wood', n=7, tint=T_('#6f5a47', 'wood'))
    r = np.random.default_rng(12); IR = ('#41592a', '#4f6a30', '#374e26', '#5b7238')
    for i in range(130):
        t = r.random(); c_ = Q[0] + (Q[3] - Q[0]) * t; x, z = c_[0] - r.uniform(.35, 2.5), c_[1]; y = GY(x, z); an = r.uniform(0, 6.283); dv = np.array([math.cos(an), 0, math.sin(an)]); sv = np.array([-dv[2], 0, dv[0]]) * r.uniform(.018, .030); h_ = r.uniform(.55, 1.05); o_ = np.array([x, y - .03, z]); md = o_ + dv * .08 + (0, h_ * .68, 0); tp = o_ + dv * r.uniform(.18, .46) + (0, h_, 0); nn = np.array([dv[0] * .5, .8, dv[2] * .5]); nn /= np.linalg.norm(nn); tt = T_(IR[i % 4], 'fabric')
        for q in (1, -1): m.add([o_ - sv, o_ + sv, md + sv, md - sv, tp], [nn] * 5, [[0, 0]] * 5, [[0, 1, 2], [0, 2, 3], [3, 2, 4]] if q > 0 else [[0, 2, 1], [0, 3, 2], [3, 4, 2]], 'fabric', tint=tt)
    # --- restaurant: pergola with cream cloth, rust red edge
    a, b = np.array([207.2, -29.1]), np.array([225.4, -32.65]); d = (b - a) / np.hypot(*(b - a)); L_ = np.hypot(*(b - a)); n = np.array([-d[1], d[0]]); n = n if n[1] > 0 else -n; h = math.atan2(n[0], n[1]); o = (a + b) / 2; m = at(*o, h); k = 6; w = L_ / k; rust = T_('#8c3a2a', 'paint')
    for i in range(k): u = -L_ / 2 + i * w + .05; P = [(u, 3.05, .1), (u + w - .1, 3.05, .1), (u + w - .1, 2.75, 3.3), (u, 2.75, 3.3)]; [m.add(P, [[0, s, .09 * s]] * 4, [[0, 0], [w, 0], [w, 3.2], [0, 3.2]], [[0, 2, 1], [0, 3, 2]] if s > 0 else [[0, 1, 2], [0, 2, 3]], 'fabric', tint=T_('#e6dfc8', 'fabric')) for s in (1, -1)]
    m.box(-L_ / 2, 2.62, 3.28, L_ / 2, 2.84, 3.36, 'paint', r=0, tint=rust)
    for i in range(k + 1): u = -L_ / 2 + i * w; q = np.clip(u, -L_ / 2 + .05, L_ / 2 - .05); m.box(q - .05, -.3, 3.2, q + .05, 2.7, 3.3, 'paint', r=0, faces='xXzZ', tint=T_('#2b2d30', 'paint')); m.bar([(q, 2.98, .0), (q, 2.68, 3.3)], .06, .1, 'paint', r=0, tint=T_('#2b2d30', 'paint')); e = (np.array([math.cos(h), -math.sin(h)]) * q + n * 3.25) + o; solid(*e, .06, .06, 2.7)
    sign(m, 'sh:resti', -1.6, 2.90, 1.6, 2.90 + 3.2 * 48 / 224, 3.36); m.box(-1.64, 2.84, 3.28, 1.64, 3.62, 3.35, 'paint', r=0, tint=T_('#2b2d30', 'paint')); m.pop()
    # --- coloured wooden posts beside the library, round planters on the square
    for i, (x, z) in enumerate(((232.6, -27.4), (233.5, -25.1), (234.1, -22.9), (234.0, -20.4), (235.0, -18.6), (235.4, -16.2), (236.2, -14.1), (236.6, -12.2))): c_ = ('#e0d36a', '#3f8fa8', '#b8392e', '#c8d860', '#d98a2b', '#9a9c9a')[i % 6]; h = 3.1 + (i * 7 % 5) * .42; m = at(x, z); m.tube([(0, -.3, 0), (0, h, 0)], .11, 'wood', n=8, tint='#ffffff') if False else m.tube([(0, -.3, 0), (.05 * ((i % 3) - 1), h, 0)], .11, 'paint', n=8, tint=T_(c_, 'paint')); m.pop(); solid(x, z, .1, .1, h)
    r = np.random.default_rng(4)
    for x, z in ((209.5, -16.5), (204.9, -12.0), (206.6, -3.5), (215.5, 2.5)):
        m = at(x, z); m.lathe([[.62, -.1], [.70, .50], [.58, .50], [.56, .42]], 'concrete_smooth', n=16, tint=T_('#aaa79c', 'concrete_smooth')); m.lathe([[.57, .44], [0, .47]], 'soil', n=12)
        for i in range(52):  # narrow bent blades and small heads rather than flat plates
            an = r.uniform(0, 6.283); rad = .44 * math.sqrt(r.random()); o_ = np.array([math.cos(an) * rad, .46, math.sin(an) * rad]); h_ = r.uniform(.18, .42); an2 = an + r.normal(0, .7); dv = np.array([math.cos(an2), 0, math.sin(an2)]); sv = np.array([-dv[2], 0, dv[0]]) * r.uniform(.016, .030); md = o_ + dv * .06 + (0, h_ * .62, 0); tp = o_ + dv * (.10 + .30 * r.random()) + (0, h_, 0); nn = np.array([dv[0] * -.3, .9, dv[2] * -.3]); nn /= np.linalg.norm(nn); col = ('#4f7032', '#3f5c29', '#67863f', '#557a3a')[i % 4]
            for q in (1, -1): m.add([o_ - sv * .6, o_ + sv * .6, md + sv, md - sv, tp], [nn * (1 if q > 0 else .6)] * 5, [[0, 0]] * 5, [[0, 1, 2], [0, 2, 3], [3, 2, 4]] if q > 0 else [[0, 2, 1], [0, 3, 2], [3, 4, 2]], 'fabric', tint=T_(col, 'fabric'))
            if i % 4 == 0: m.push(*tp); m.lathe([[.018, 0], [.036, .012], [.0, .03]], 'fabric', n=5, tint=T_('#d9b93a' if i % 8 else '#b8507a', 'fabric')); m.pop()
        m.pop(); solid(x, z, .55, .55, .5)
    return WALLS
