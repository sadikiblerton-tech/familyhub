"""Street furniture models and their placement. Writes test-out/city/props.pkl = (models, placements, unique tile meshes). Front of every model is +z."""
import json, math, pickle, os, sys, numpy as np
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union
from shapely.strtree import STRtree
from kit import *
WD = ROOT + '/public/world/'
import ground as GR
SG = json.load(open(ROOT + '/test-out/city/signs.json')); CHAIN, SIGNAL = 12, 13
OF = np.load(ROOT + '/test-out/city/offs.npy').astype('f4') / 1000; T = GR.T; SO = lambda x, z: GR.bil(OF, x, z, GR.G, .5); GY = lambda x, z: float(T(x, z)) + float(SO(x, z))
P, REG, EX = {}, {}, {}; rng = np.random.default_rng(11)
FENCE = []  # thin colliders of fences and low walls
def put(n, x, z, h, acc='#ffffff', y=None, tone=(1, 1, 1), sy=1, s=1): P.setdefault(n, []).append([x, GY(x, z) if y is None else y, z, h, s, sy, float(rng.random()), *(lin(acc) if isinstance(acc, str) else acc), *tone])
def ex(x, z): return EX.setdefault((int((x - GR.X0) // 256), int((z - GR.Z0) // 256)), Mesh())
def M_(): return Mesh()
def reg(n, *l): REG[n] = list(l)
def sq(m, x0, y0, x1, y1, z, name=None, p1=0, back=False, asp=1, lit=0):
    """Printed rectangle facing +z (or -z); name = atlas entry, else taken from the instance."""
    if name: u, v, w, h = SG[name]; uv = [[u, v], [u + w, v], [u + w, v + h], [u, v + h]]; p = 2 if lit else 0; p2 = 0
    else: uv = [[0, 0], [1, 0], [1, 1], [0, 1]]; p = 3 if back else 1; p2 = int(round(asp * 64))
    c = [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)]; I = [[0, 1, 2], [0, 2, 3]]
    if back: I = [t[::-1] for t in I]
    m.add(c, [[0, 0, -1 if back else 1]] * 4, uv, I, 'metal', kind=SIGN, p1=p, p2=p2)
def post(m, h, r=.03, x=0, z=0, tint='#9a9c9c'): m.tube([(x, -.1, z), (x, h, z)], r, 'metal', n=10, tint=tint); m.lathe([[r + .035, 0], [r + .03, .012], [r + .002, .03]], 'metal', n=12) if x == 0 and z == 0 else None
def models():
    for name, H, arm in (('lamp', 7.6, 1.1), ('lampp', 4.05, 0)):
        L = []
        for lod in range(2):
            m = M_(); n = 14 if lod == 0 else 6
            m.lathe([[.085, -.1], [.085, 1.15], [.07, 1.2], [.045, H], [0, H + .01]], 'metal', n=n, tint='#8f9497')
            if lod == 0: m.box(-.045, .55, .078, .045, .95, .088, 'metal', r=.004, tint='#7b8083'); m.lathe([[.14, 0], [.13, .02], [.088, .04]], 'metal', n=14)
            if arm: m.tube([(0, H - .12, 0), (0, H - .02, .18), (0, H + .05, arm - .25)], .03, 'metal', n=8 if lod == 0 else 4, tint='#8f9497'); z0, z1, y = arm - .3, arm + .38, H + .04
            else:
                m.lathe([[.06, 4.02], [.13, 4.05], [.275, 4.47], [.275, 4.48]], 'paint', n=n, tint='#efe6cf', kind=LAMP); m.lathe([[.275, 4.47], [.31, 4.47], [.31, 4.52], [.05, 4.58], [0, 4.58]], 'metal', n=n, tint='#3b3f43'); L.append(m); continue
            w = .15 if arm else .24
            if lod == 0: m.prism([[-w, z0], [w, z0], [w * .8, z1], [-w * .8, z1]], y, y + .075, 'metal', r=.015, tint='#4a4e52'); [m.box(-w * .6, y + .07, z, w * .6, y + .1, z + .012, 'metal', r=.002, tint='#4a4e52') for z in np.linspace(z0 + .1, z0 + .35, 5)]
            else: m.box(-w, y, z0, w, y + .08, z1, 'metal', r=0, tint='#4a4e52')
            m.box(-w * .75, y - .006, z0 + .06, w * .75, y + .002, z1 - .05, 'paint', r=0, tint='#ffe2b8', kind=LAMP); L.append(m)
        reg(name, *L)
    L = []
    for lod in range(2):  # bench: cast legs, wooden slats
        m = M_(); rr = .006 if lod == 0 else 0
        for x in (-.72, .72): m.sweep([(x - .025, 0, 0), (x + .025, 0, 0)], [[.24, 0], [.19, 0], [.15, .36], [-.17, .36], [-.23, .0], [-.28, 0], [-.25, .40], [-.34, .84], [-.30, .85], [-.20, .43], [.21, .41]][::-1], 'metal', smooth=False, tint='#3b3f42')
        for i in range(5): z = .17 - i * .092; m.box(-.95, .415, z - .038, .95, .45, z + .038, 'wood', r=rr, tint='#dcae7e')
        for i in range(3): m.push(0, .53 + i * .115, -.265 - i * .03); m.box(-.95, -.045, -.0, .95, .045, .03, 'wood', r=rr, tint='#dcae7e'); m.pop()
        L.append(m)
    reg('bench', *L)
    m = M_(); m.lathe([[.19, .12], [.215, .14], [.215, .86], [.19, .9], [.05, .92], [0, .92]], 'metal', n=20, tint='#55605c'); post(m, 1.05, .03, 0, -.25); m.box(-.12, .66, .17, .12, .78, .222, 'rubber', r=.01, tint='#101111'); m.box(-.05, .3, -.25, .05, .35, -.18, 'metal', r=.005); sq(m, -.08, .42, .08, .47, .2165, 'kehricht'); reg('bin', m)
    m = M_(); m.lathe([[.16, 0], [.16, .05], [.11, .07], [.1, .62], [.125, .64], [.125, .7], [.1, .72], [.1, .84], [.07, .92], [.03, .95], [.03, 1.0], [0, 1.0]], 'metal', n=18, tint='#c02a20', kind=ACCENT)
    for a in (0, math.pi / 2, -math.pi / 2): m.push(0, .74 if a else .5, 0, ry=a); m.tube([(0, 0, .08), (0, 0, .17)], .045, 'metal', n=12, kind=ACCENT); m.tube([(0, 0, .17), (0, 0, .195)], .055, 'metal', n=8); m.pop()
    reg('hydrant', m)
    m = M_(); m.lathe([[.055, -.1], [.055, .84], [.05, .87], [.03, .89], [0, .895]], 'metal', n=14, tint='#4a4f52'); m.lathe([[.057, .70], [.057, .78]], 'paint', n=14, tint='#eeeeea'); reg('bollard', m)
    m = M_(); [m.tube([(x, 0, -.35), (x, .62, -.3), (x, .78, -.2), (x, .78, .2), (x, .62, .3), (x, 0, .35)], .022, 'metal', n=8, tint='#a2a5a5') for x in (-1.5, -.75, 0, .75, 1.5)]; reg('rack', m)
    for k in range(3): bike(k)
    m = M_(); [m.tube([(x, -.1, 0), (x, 2.5, 0)], .03, 'metal', n=8) for x in (0,)]; sq(m, -.3, 1.95, .3, 2.55, .034, asp=1); sq(m, -.3, 1.95, .3, 2.55, .031, asp=1, back=True); m.lathe([[.033, 2.5], [.02, 2.53], [0, 2.535]], 'metal', n=8); reg('sign1', m)
    m = M_(); m.tube([(0, -.1, 0), (0, 2.5, 0)], .03, 'metal', n=8); sq(m, -.3, 1.78, .3, 2.55, .034, asp=144 / 112); sq(m, -.3, 1.78, .3, 2.55, .031, asp=144 / 112, back=True); reg('sign2', m)
    m = M_(); m.tube([(0, -.1, 0), (0, 2.7, 0)], .03, 'metal', n=8); sq(m, -.45, 1.95, .45, 2.74, .034, asp=.875); sq(m, -.45, 1.95, .45, 2.74, .031, asp=.875, back=True); reg('sign3', m)
    m = M_(); m.tube([(0, -.1, 0), (0, 2.62, 0)], .028, 'metal', n=8); m.box(0.02, 2.32, -.008, 1.0, 2.535, .008, 'metal', r=.002, tint='#cfd0cf'); sq(m, .03, 2.325, .99, 2.53, .0095); sq(m, .03, 2.325, .99, 2.53, .0095, asp=1); m2 = M_(); reg('street', street_plate())
    m = M_(); m.box(-.14, -.105, 0, .14, .105, .006, 'metal', r=.001); sq(m, -.135, -.1, .135, .1, .0075, asp=.75); reg('number', m)
    m = M_(); m.box(-.17, -.42, 0, .17, .42, .022, 'metal', r=.006, tint='#b9bbbc'); sq(m, -.155, -.39, .155, .39, .0235, 'bells'); reg('bells', m)
    m = M_()  # letter boxes with two compartments each, Swiss size
    for x in (-.95, .95): m.box(x - .025, 0, -.2, x + .025, 1.5, -.1, 'metal', r=.004, tint='#8e9193')
    m.box(-1.02, 1.5, -.28, 1.02, 1.54, .24, 'metal', r=.006, tint='#70757a')
    for r in range(3):
        for c in range(5):
            x0, y0 = -1.0 + c * .4, .42 + r * .355; m.box(x0 + .005, y0, -.2, x0 + .395, y0 + .345, .16, 'metal', r=.005, tint='#c2c5c6'); m.box(x0 + .02, y0 + .255, .158, x0 + .38, y0 + .33, .168, 'metal', r=.003, tint='#a9adaf'); m.box(x0 + .07, y0 + .30, .166, x0 + .33, y0 + .318, .172, 'rubber', r=0, tint='#0c0c0c'); m.box(x0 + .02, y0 + .012, .158, x0 + .38, y0 + .245, .166, 'metal', r=.003, tint='#b6babb'); m.box(x0 + .05, y0 + .2, .165, x0 + .2, y0 + .228, .1685, 'paint', r=0, tint='#eeeeea'); m.tube([(x0 + .345, y0 + .2, .165), (x0 + .345, y0 + .2, .173)], .01, 'metal', n=8, tint='#55585a')
    m1 = M_(); m1.box(-1, .42, -.2, 1, 1.49, .168, 'metal', r=0, tint='#b6babb'); m1.box(-1.02, 1.5, -.28, 1.02, 1.54, .24, 'metal', r=0, tint='#70757a'); reg('mailbox', m, m1)
    m = M_(); m.box(-.3, .55, -.2, .3, 1.45, .2, 'paint', r=.03, tint='#f0b800'); m.box(-.22, 1.2, .195, .22, 1.24, .206, 'rubber', r=0, tint='#111111'); m.box(-.24, 1.25, .19, .24, 1.28, .24, 'paint', r=.006, tint='#e0aa00'); m.box(-.14, .8, .197, .14, 1.02, .204, 'paint', r=.002, tint='#f4f4ee'); [m.box(x - .03, 0, -.05, x + .03, .56, .05, 'metal', r=.005) for x in (-.2, .2)]; sq(m, -.13, .9, .13, .98, .2055, 'post'); reg('postbox', m)
    for nm, tt, lab in (('cont_glas', '#3d6b55', 'glas'), ('cont_met', '#6c7378', 'metall')):
        m = M_(); m.prism([[-.75, -.65], [.75, -.65], [.75, .65], [-.75, .65]], .08, 1.35, 'paint', r=.05, tint=tt); m.prism([[-.72, -.62], [.72, -.62], [.72, .62], [-.72, .62]], 1.35, 1.6, 'paint', r=.18, tint=tt); m.box(-.76, 0, -.66, .76, .1, .66, 'metal', r=.01, tint='#444444'); [m.tube([(x, 1.2, .645), (x, 1.2, .67)], .095, 'rubber', n=16, tint='#0b0b0b') for x in (-.35, .35)]; sq(m, -.4, .62, .4, .86, .6525, lab); [m.tube([(x, 1.55, 0), (x, 1.75, 0), (x + .2, 1.75, 0), (x + .2, 1.55, 0)], .02, 'metal', n=6) for x in (-.1,)]; reg(nm, m)
    m = M_()  # 800 l waste container
    m.prism([[-.66, -.34], [.66, -.34], [.66, .34], [-.66, .34]], .22, 1.1, 'paint', r=0, kind=ACCENT); [m.box(x - .02, .24, .335, x + .02, 1.08, .36, 'paint', r=.004, tint='#525b5f') for x in np.linspace(-.5, .5, 5)]; m.sweep([(-.68, 0, 0), (.68, 0, 0)], [[.38, 1.1], [.38, 1.14], [.2, 1.27], [-.2, 1.3], [-.37, 1.24], [-.37, 1.1]], 'paint', smooth=False, tint='#4c555a')
    for x in (-.52, .52):
        for z in (-.26, .26): m.push(x, .1, z); m.tube([(-.025, 0, 0), (.025, 0, 0)], .1, 'rubber', n=14, tint='#151515'); m.pop(); m.box(x - .05, .17, z - .04, x + .05, .23, z + .04, 'metal', r=0)
    m.tube([(-.66, .95, .38), (.66, .95, .38)], .016, 'metal', n=6); m1 = M_(); m1.box(-.67, .1, -.36, .67, 1.25, .36, 'paint', r=.0, kind=ACCENT); reg('dumpster', m, m1)
    shelter(); flagpole(); playground(); signal(); mast(); small()
def street_plate():
    m = M_(); m.tube([(0, -.1, 0), (0, 2.62, 0)], .028, 'metal', n=8); u = [[0, 0], [1, 0], [1, 1], [0, 1]]; m.box(.02, 2.345, -.007, 1.1, 2.56, .007, 'metal', r=.002, tint='#cfd0cf'); c = [(.03, 2.355, .0085), (1.09, 2.355, .0085), (1.09, 2.55, .0085), (.03, 2.55, .0085)]
    m.add(c, [[0, 0, 1]] * 4, u, [[0, 1, 2], [0, 2, 3]], 'metal', kind=SIGN, p1=4); c = [(1.09, 2.355, -.0085), (.03, 2.355, -.0085), (.03, 2.55, -.0085), (1.09, 2.55, -.0085)]; m.add(c, [[0, 0, -1]] * 4, u, [[0, 1, 2], [0, 2, 3]], 'metal', kind=SIGN, p1=4); return m
def bike(k):
    m = M_(); R = .34; fr = dict(kind=ACCENT)
    for z in (-.52, .52):
        m.push(0, R, z); a = np.linspace(0, 2 * math.pi, 25); m.sweep([(0, math.cos(t) * (R - .018), math.sin(t) * (R - .018)) for t in a[:-1]], [[.018 * math.cos(b), .018 * math.sin(b)] for b in np.linspace(0, 2 * math.pi, 7)[:-1]], 'rubber', closed=True, tint='#161616', up=(1, 0, 0)); m.sweep([(0, math.cos(t) * (R - .042), math.sin(t) * (R - .042)) for t in a[:-1]], [[-.009, -.006], [.009, -.006], [.009, .006], [-.009, .006]], 'metal', closed=True, smooth=False, up=(1, 0, 0))
        for i in range(14): t = i / 14 * 2 * math.pi; m.tube([((-1) ** i * .018, 0, 0), (0, math.cos(t) * (R - .045), math.sin(t) * (R - .045))], .0014, 'metal', n=3, cap=False)
        m.tube([(-.05, 0, 0), (.05, 0, 0)], .016, 'metal', n=8); m.pop()
    bb, hd, st, rw, fw = (0, .29, -.08), (0, .78, .36), (0, .78, -.24), (0, R, -.52), (0, R, .52)
    low = k == 1; top = (0, .50, -.16) if low else st
    m.tube([bb, (0, .70, .385)], .018, 'metal', n=8, **fr); m.tube([hd, top], .015, 'metal', n=8, **fr); m.tube([bb, (0, .86, -.265)], .016, 'metal', n=8, **fr); m.tube([(0, .66, .40), (0, .84, .335)], .019, 'metal', n=8, **fr)
    for s in (-1, 1): m.tube([bb, (s * .05, R, -.52)], .009, 'metal', n=6, **fr); m.tube([st, (s * .05, R, -.52)], .008, 'metal', n=6, **fr); m.tube([(0, .68, .395), (s * .05, .62, .42), (s * .05, R, .52)], .011, 'metal', n=6, **fr)
    m.tube([(0, .84, .335), (0, 1.0, .30)], .012, 'metal', n=6); m.tube([(-.28, 1.03, .17), (-.2, 1.02, .28), (0, 1.0, .31), (.2, 1.02, .28), (.28, 1.03, .17)], .011, 'metal', n=6); [m.tube([(s * .28, 1.03, .17), (s * .30, 1.03, .08)], .016, 'rubber', n=7, tint='#1a1a1a') for s in (-1, 1)]
    m.push(0, .9, -.27); m.prism([[-.07, -.12], [.07, -.12], [.03, .05], [.018, .15], [-.018, .15], [-.03, .05]], 0, .05, 'rubber', r=.015, tint='#1c1a19'); m.pop(); m.tube([(.05, .29, -.08), (.06, .29, -.08)], .09, 'metal', n=18, tint='#4a4a4a'); m.tube([(.065, .29, -.08), (.075, .14, -.03)], .009, 'metal', n=5); m.tube([(-.065, .29, -.08), (-.075, .44, -.13)], .009, 'metal', n=5)
    for z0, a0, a1 in ((-.52, -.3, 2.3), (.52, -.9, .9)): m.sweep([(0, R + math.cos(t) * .375, z0 - math.sin(t) * .375) for t in np.linspace(a0, a1, 10)], [[-.026, 0], [-.02, .01], [.02, .01], [.026, 0]], 'paint', smooth=False, tint='#202224', up=(1, 0, 0)) if k != 2 else None
    if k == 1: m.box(-.16, .92, .42, .16, 1.1, .66, 'wood', r=.01, tint='#c79c6c')
    if k != 2: m.box(-.07, .74, -.78, .07, .755, -.38, 'metal', r=.004, tint='#333333')
    m1 = M_(); [m1.box(-.012, R - .33, z - .3, .012, R + .3, z + .3, 'rubber', r=0, tint='#555555') for z in ()]; m1.tube([bb, hd], .02, 'metal', n=4, **fr); m1.tube([hd, st], .02, 'metal', n=4, **fr); m1.tube([bb, st], .02, 'metal', n=4, **fr)
    for z in (-.52, .52): m1.sweep([(0, R + math.cos(t) * .31, z + math.sin(t) * .31) for t in np.linspace(0, 2 * math.pi, 11)[:-1]], [[-.015, -.02], [.015, -.02], [.015, .02], [-.015, .02]], 'rubber', closed=True, smooth=False, tint='#161616', up=(1, 0, 0))
    m1.tube([(-.28, 1.02, .2), (.28, 1.02, .2)], .015, 'rubber', n=4, tint='#222222'); reg(f'bike{k}', m, m1)
def shelter():
    m = M_(); W, D_ = 6.9, 1.75
    for x in (-W / 2 + .1, 0, W / 2 - .1): m.bar([(x, 0, -D_ / 2), (x, 2.45, -D_ / 2)], .09, .09, 'metal', r=.006, tint='#5a6166')
    for x in (-W / 2 + .1, W / 2 - .1): m.bar([(x, 2.3, -D_ / 2), (x, 2.42, D_ / 2 + .2)], .08, .1, 'metal', r=.006, tint='#5a6166')
    m.sweep([(-W / 2 - .15, 2.45, 0), (W / 2 + .15, 2.45, 0)], [[-D_ / 2 - .2, 0], [D_ / 2 + .35, .1], [D_ / 2 + .35, .2], [-D_ / 2 - .2, .1]], 'metal', smooth=False, tint='#8f9ba3')
    # clear panes: this material cannot be see-through, so only their edges and the etched bands that warn birds are modelled
    for i in range(5):
        x = -W / 2 + .2 + i * 1.31
        for e in (x, x + 1.225): m.box(e, .22, -D_ / 2 - .006, e + .015, 2.2, -D_ / 2 + .004, 'paint', r=0, faces='xXzZ', tint='#9fb4b0')
        for y in (.95, 1.10, 1.25, 1.60): m.box(x + .02, y, -D_ / 2 - .002, x + 1.22, y + .022, -D_ / 2, 'paint', r=0, faces='zZ', tint='#dfe6e4')
    for s in (-1, 1):
        x = s * (W / 2 - .1); [m.box(x - .005, .22, z, x + .005, 2.2, z + .015, 'paint', r=0, faces='xXzZ', tint='#9fb4b0') for z in (-D_ / 2 + .08, D_ / 2 - .365)]; [m.box(x - .002, y, -D_ / 2 + .1, x + .002, y + .022, D_ / 2 - .36, 'paint', r=0, faces='xX', tint='#dfe6e4') for y in (.95, 1.10, 1.25, 1.60)]
    for y in (.18, 2.22): m.bar([(-W / 2 + .1, y, -D_ / 2), (W / 2 - .1, y, -D_ / 2)], .04, .05, 'metal', r=.004, tint='#5a6166')
    for i in range(4): m.box(-1.9, .44, -.5 + i * .1, .9, .475, -.42 + i * .1, 'wood', r=.005, tint='#cfa274')
    for x in (-1.6, .6): m.bar([(x, .42, -.72), (x, .42, -.12)], .05, .04, 'metal', r=.003); m.bar([(x, 0, -.3), (x, .42, -.3)], .05, .05, 'metal', r=.003)
    m.box(1.35, .75, -D_ / 2 + .01, 2.35, 2.05, -D_ / 2 + .05, 'metal', r=.006, tint='#4a4f53'); sq(m, 1.40, .80, 1.84, 2.0 - .54, -D_ / 2 + .052, 'netmap'); sq(m, 1.86, .80, 2.31, 1.475, -D_ / 2 + .052, 'timetable'); sq(m, 1.42, 1.5, 1.80, 2.02, -D_ / 2 + .052, 'poster1')
    m.box(-W / 2 + .03, .3, -.55, -W / 2 + .17, 2.15, .55, 'metal', r=.01, tint='#4a4f53'); m.push(-W / 2 + .1, 0, 0, ry=math.pi / 2); sq(m, -.5, .42, .5, 1.9, .075, 'poster0', lit=1); m.pop(); m.push(-W / 2 + .1, 0, 0, ry=-math.pi / 2); sq(m, -.5, .42, .5, 1.9, .075, 'poster2', lit=1); m.pop()
    m.box(-1.2, 2.42, .2, 1.2, 2.435, .26, 'paint', r=0, tint='#fff0d8', kind=LAMP)
    m1 = M_(); m1.box(-W / 2 - .15, 2.46, -D_ / 2 - .2, W / 2 + .15, 2.6, D_ / 2 + .35, 'metal', r=0, tint='#6a7075'); [m1.box(-W / 2 + .2, y, -D_ / 2 - .003, W / 2 - .2, y + .03, -D_ / 2, 'paint', r=0, faces='zZ', tint='#dfe6e4') for y in (1.1, 1.6)]; m1.box(-W / 2 + .03, .3, -.55, -W / 2 + .17, 2.15, .55, 'metal', r=0, tint='#8a6a50'); [m1.box(x - .05, 0, -D_ / 2 - .05, x + .05, 2.45, -D_ / 2 + .05, 'metal', r=0, tint='#5a6166') for x in (-W / 2 + .1, 0, W / 2 - .1)]; m1.box(-1.9, .42, -.5, .9, .47, -.12, 'wood', r=0, tint='#cfa274'); reg('shelter', m, m1)
    m = M_(); m.tube([(0, 0, 0), (0, 3.0, 0)], .04, 'metal', n=10, tint='#5a6166'); m.box(.04, 2.35, -.02, .94, 2.9, .02, 'metal', r=.004, tint='#4a4f53'); u, v, w, h = SG['halt8']; 
    sq(m, .05, 2.37, .93, 2.88, .0215, 'halt8'); m.push(.98, 0, 0, ry=math.pi); sq(m, .05, 2.37, .93, 2.88, .0215, 'halt8'); m.pop(); m.box(-.22, 1.05, .035, .22, 1.72, .06, 'metal', r=.004, tint='#4a4f53'); sq(m, -.2, 1.07, .2, 1.67, .0615, 'timetable'); reg('stop8', m)
    m = M_(); m.tube([(0, 0, 0), (0, 3.0, 0)], .04, 'metal', n=10, tint='#5a6166'); m.box(.04, 2.35, -.02, .94, 2.9, .02, 'metal', r=.004, tint='#4a4f53'); sq(m, .05, 2.37, .93, 2.88, .0215, 'halt27'); m.push(.98, 0, 0, ry=math.pi); sq(m, .05, 2.37, .93, 2.88, .0215, 'halt27'); m.pop(); m.box(-.22, 1.05, .035, .22, 1.72, .06, 'metal', r=.004, tint='#4a4f53'); sq(m, -.2, 1.07, .2, 1.67, .0615, 'timetable'); reg('stop27', m)
def flagpole():
    m = M_(); m.tube([(0, -.3, 0), (0, 5, 0), (0, 10.0, 0)], .055, 'metal', n=8, tint='#cfd4d6'); m.push(0, 10.0, 0); m.lathe([[.06, 0], [.07, .05], [.0, .10]], 'metal', n=8, tint='#cfd4d6'); m.pop(); m.tube([(.075, 1.2, 0), (.075, 9.9, 0)], .006, 'paint', n=3, cap=False, tint='#e6e6e2'); m.box(.05, 1.1, -.03, .11, 1.3, .03, 'metal', r=0); m.lathe([[.16, -.05], [.16, .03], [.0, .04]], 'concrete_smooth', n=10); reg('flagpole', m)
def playground():
    m = M_()  # tower with slide, ladder and roof
    for x in (-.6, .6):
        for z in (-.6, .6): m.tube([(x, 0, z), (x, 2.9, z)], .055, 'wood', n=10, tint='#d9b286')
    for i in range(9): m.box(-.62 + i * .14, 1.42, -.62, -.49 + i * .14, 1.46, .62, 'wood', r=.004, tint='#cfa677')
    m.add([(-.8, 2.75, -.8), (.8, 2.75, -.8), (.8, 3.35, 0), (-.8, 3.35, 0)], [[0, .8, -.6]] * 4, [[0, 0], [1.6, 0], [1.6, 1], [0, 1]], [[0, 2, 1], [0, 3, 2]], 'wood', tint='#c0543a'); m.add([(-.8, 2.75, .8), (.8, 2.75, .8), (.8, 3.35, 0), (-.8, 3.35, 0)], [[0, .8, .6]] * 4, [[0, 0], [1.6, 0], [1.6, 1], [0, 1]], [[0, 1, 2], [0, 2, 3]], 'wood', tint='#c0543a')
    m.add([(-.8, 2.74, -.8), (.8, 2.74, -.8), (.8, 3.34, 0), (-.8, 3.34, 0), (-.8, 2.74, .8), (.8, 2.74, .8)], [[0, -1, 0]] * 6, [[0, 0], [1.6, 0], [1.6, 1], [0, 1], [0, 0], [1.6, 0]], [[0, 1, 2], [0, 2, 3], [4, 2, 5], [4, 3, 2]], 'wood', tint='#a0482f')
    for x in (-.62, .62): m.box(x - .015, 1.5, -.55, x + .015, 2.15, .55, 'paint', r=.01, tint='#e7b23c')
    pr = [[-.26, .2], [-.24, .2], [-.24, .02], [.24, .02], [.24, .2], [.26, .2], [.26, 0], [-.26, 0]][::-1]; m.sweep([(0, 1.46, .6), (0, 1.40, .9), (0, .45, 2.5), (0, .3, 2.9), (0, .28, 3.3)], pr, 'metal', smooth=False, tint='#d5d8d9'); m.tube([(-.2, .0, 2.8), (-.2, .35, 2.8)], .025, 'metal'); m.tube([(.2, .0, 2.8), (.2, .35, 2.8)], .025, 'metal')
    for y in np.arange(.28, 1.4, .28): m.tube([(-.35, y, -.62 - (1.42 - y) * .35), (.35, y, -.62 - (1.42 - y) * .35)], .02, 'metal', n=8)
    for x in (-.35, .35): m.tube([(x, 0, -1.12), (x, 1.46, -.6)], .028, 'metal', n=8)
    reg('slide', m)
    m = M_(); [m.tube([(x, 0, z), (x * .97, 2.35, 0)], .05, 'metal', n=10, tint='#4f7fa8') for x in (-1.9, 1.9) for z in (-.9, .9)]; m.tube([(-1.95, 2.35, 0), (1.95, 2.35, 0)], .05, 'metal', n=10, tint='#4f7fa8')
    for x in (-.85, .85): [m.tube([(x + s * .22, 2.32, 0), (x + s * .22, .5, 0)], .006, 'metal', n=5) for s in (-1, 1)]; m.box(x - .24, .46, -.09, x + .24, .5, .09, 'rubber', r=.01, tint='#1b1b1b')
    reg('swing', m)
    m = M_(); m.prism([[-.75, -1.37], [.75, -1.37], [.75, 1.37], [-.75, 1.37]], .7, .76, 'concrete_smooth', r=.01, bottom=True, tint='#8fa093'); m.box(-.3, 0, -.9, .3, .7, -.6, 'concrete_smooth', r=.02); m.box(-.3, 0, .6, .3, .7, .9, 'concrete_smooth', r=.02); m.box(-.78, .76, -.006, .78, .91, .006, 'metal', r=0); reg('pingpong', m)
    m = M_(); [m.box(-.9, .72, z - .07, .9, .76, z + .07, 'wood', r=.005, tint='#d0a577') for z in (-.3, -.15, 0, .15, .3)]; [m.box(-.9, .43, z - .13, .9, .47, z + .13, 'wood', r=.005, tint='#d0a577') for z in (-.72, .72)]; [(m.bar([(x, 0, -.6), (x, .72, -.25)], .05, .05, 'metal'), m.bar([(x, 0, .6), (x, .72, .25)], .05, .05, 'metal'), m.bar([(x, .42, -.8), (x, .42, .8)], .05, .05, 'metal')) for x in (-.65, .65)]; reg('table', m)
    m = M_(); m.tube([(0, 0, 0), (0, .35, 0)], .05, 'metal', n=8); m.sweep([(-.05, 0, 0), (.05, 0, 0)], [[-.35, .45], [-.3, .75], [-.15, .68], [.1, .66], [.25, .92], [.4, .88], [.36, .5], [.1, .38], [-.2, .38]], 'paint', smooth=False, tint='#c9573c'); m.tube([(-.18, .78, .2), (.18, .78, .2)], .014, 'metal', n=6); reg('springer', m)
def signal():
    m = M_(); m.tube([(0, 0, 0), (0, 3.3, 0)], .055, 'metal', n=12, tint='#8f9497'); m.box(-.15, 2.35, .05, .15, 3.25, .22, 'paint', r=.03, tint='#1c1e1f')
    for i, (c, t) in enumerate((('#ff2a18', 1), ('#ffb000', 2), ('#20ff90', 3))):
        y = 3.07 - i * .285; m.push(0, y, .222); a = np.linspace(0, 2 * math.pi, 17)[:-1]; m.add([(0, 0, 0)] + [(math.cos(t_) * .1, math.sin(t_) * .1, 0) for t_ in a], [[0, 0, 1]] * 17, [[0, 0]] * 17, [[0, i_ + 1, (i_ + 1) % 16 + 1] for i_ in range(16)], 'paint', tint=c, kind=SIGNAL, p1=t); m.sweep([(math.cos(t_) * .108, math.sin(t_) * .108, 0) for t_ in np.linspace(-.3, math.pi + .3, 12)], [[-.003, 0], [.003, 0], [.003, .13], [-.003, .13]], 'paint', smooth=False, tint='#16181a', up=(0, 0, 1)); m.pop()
    m.box(-.05, 1.0, .05, .05, 1.16, .12, 'paint', r=.01, tint='#e5b31c'); reg('signal', m)
def mast():
    L = []
    for lod in range(2):
        m = M_(); n = 12 if lod == 0 else 5; m.lathe([[.13, 0], [.12, 4], [.095, 7.2], [0, 7.22]], 'metal', n=n, tint='#7f8688'); m.lathe([[.24, 0], [.24, .1], [.14, .14]], 'concrete_smooth', n=n)
        m.tube([(0, 6.25, 0), (0, 6.35, 3.25)], .03, 'metal', n=8 if lod == 0 else 4, tint='#7f8688'); m.tube([(0, 7.1, 0), (0, 6.36, 2.2)], .01, 'metal', n=4)
        if lod == 0: [m.lathe([[.02, 6.18 + i * .03], [.045, 6.19 + i * .03], [.02, 6.2 + i * .03]], 'paint', n=8, tint='#7a3b28') for i in range(0)]; m.tube([(0, 6.0, 1.6), (0, 6.05, 3.25)], .012, 'metal', n=5); m.tube([(0, 6.33, 1.6), (0, 5.72, 1.62)], .012, 'metal', n=5); [m.push(0, 6.25, .2 + i * .05) or m.tube([(0, 0, -.01), (0, 0, .01)], .05, 'paint', n=10, tint='#6e3a28') or m.pop() for i in range(5)]
        L.append(m)
    reg('mast', *L)
def small():
    m = M_(); m.lathe([[0, .006], [.30, .006], [.30, .003], [.31, .003], [.31, .008], [.34, .008], [.345, 0]][::-1], 'metal', n=28, tint='#4a4845'); [m.box(-.24 if abs(i) < 4 else -.14, .006, i * .055 - .009, .24 if abs(i) < 4 else .14, .010, i * .055 + .009, 'metal', r=0, tint='#56534f') for i in range(-4, 5)]; reg('manhole', m)
    m = M_(); m.box(-.25, -.02, -.25, .25, .003, .25, 'rubber', r=0, tint='#0a0a0a'); [m.box(x - .009, .0, -.23, x + .009, .012, .23, 'metal', r=0, tint='#4f4c49') for x in np.linspace(-.21, .21, 10)]; [m.box(*b, 'metal', r=0, tint='#4f4c49') for b in ((-.26, 0, -.26, .26, .013, -.225), (-.26, 0, .225, .26, .013, .26), (-.26, 0, -.26, -.225, .013, .26), (.225, 0, -.26, .26, .013, .26))]; reg('gully', m)
    m = M_(); m.box(-.55, .0, -.17, .55, .12, .17, 'concrete_smooth', r=.01); m.box(-.53, .12, -.16, .53, 1.22, .16, 'paint', r=.015, tint='#8d9690'); m.box(-.55, 1.22, -.18, .55, 1.26, .18, 'paint', r=.01, tint='#7c857f'); m.box(-.004, .16, .158, .004, 1.18, .164, 'rubber', r=0, tint='#222222'); [m.box(.06, .25 + i * .03, .158, .4, .262 + i * .03, .165, 'paint', r=0, tint='#7c857f') for i in range(6)]; m.box(.03, .7, .16, .05, .82, .185, 'metal', r=.004); reg('cabinet', m)
    m = M_(); [m.tube([(x, 0, 0), (x, 1.9, 0)], .035, 'metal', n=8, tint='#5a6166') for x in (-.62, .62)]; m.box(-.66, .8, -.03, .66, 1.9, .03, 'metal', r=.006, tint='#4a4f53'); sq(m, -.6, .84, .6, 1.86, .0315, 'info'); reg('board', m)
    m = M_(); m.box(-.45, 0, -.4, .45, 1.83, .4, 'paint', r=.02, tint='#3a4750'); m.box(-.38, .55, .395, .2, 1.7, .41, 'paint', r=0, kind=GLASS); m.box(.25, .9, .395, .4, 1.3, .412, 'metal', r=.004); reg('vending', m)
    m = M_(); m.tube([(0, 0, 0), (0, .95, 0)], .07, 'metal', n=12, tint='#c0392b'); m.bar([(0, .9, 0), (4.2, .9, 0)], .06, .1, 'paint', r=.005, tint='#eceae4'); [m.box(.5 + i * .8, .845, -.034, .9 + i * .8, .955, .034, 'paint', r=0, tint='#c4261e') for i in range(5)]; reg('barrier', m)
    m = M_(); q = [[math.cos(a) * 1.5, math.sin(a) * 1.5] for a in np.linspace(0, 2 * math.pi, 9)[:-1]]; q2 = [[a * .84, b * .84] for a, b in q]; m.prism(q, 0, .62, 'concrete_smooth', holes=[q2], r=.03); m.prism(q2, 0, .5, 'paint', r=0, side=False, tint='#3c5050', kind=11); m.box(-.14, 0, -.14, .14, 1.35, .14, 'concrete_smooth', r=.02); m.tube([(0, 1.15, .14), (0, 1.15, .36), (0, 1.1, .4)], .02, 'metal', n=8); reg('fountain', m)
    m = M_(); [m.box(-1.25, -.14, z - .11, 1.25, .0, z + .11, 'concrete_smooth', r=.01, tint='#a59f94') for z in (0,)]; m1 = M_(); m1.box(-1.25, -.14, -.11, 1.25, 0, .11, 'concrete_smooth', r=0, faces='YzZ', tint='#a59f94'); reg('sleeper', m, m1)
def nearest(lines, x, z):
    q = Point(x, z); i = min(range(len(lines)), key=lambda k: lines[k].distance(q)); l = lines[i]; s = l.project(q); a, b = np.array(l.interpolate(max(0, s - .5)).coords[0]), np.array(l.interpolate(min(l.length, s + .5)).coords[0]); d = (b - a) / (np.hypot(*(b - a)) + 1e-9); return i, l.distance(q), np.array(l.interpolate(s).coords[0]), d
def rect(n): return [SG[n][0], SG[n][1], SG[n][2]]
def place():
    F = json.load(open(WD + 'furniture.json')); R = GR.R; rd = [r for r in R['roads'] if not r.get('tunnel')]; RL = [LineString([(p[0], p[2]) for p in r['pts']]) for r in rd]; low = GR.raster([l for l in GR.LC if GR.LOW(l) and l['kind'] != 'rail'], 1); BP = [Polygon(b['ring']).buffer(0) for b in json.load(open(WD + 'buildings.json'))]; import shapely; BT = shapely.STRtree(BP)
    def isl(x, z): return low[int(np.clip((z - GR.Z0) * 4, 0, GR.NZ - 1)), int(np.clip((x - GR.X0) * 4, 0, GR.NX - 1))] > 0
    def free(x, z, r=.3, road=True): q = Point(x, z).buffer(r); return GR.X0 + 2 < x < 558 and GR.Z0 + 2 < z < 478 and not len(BT.query(q, 'intersects')) and not (road and isl(x, z)) and not GR.NOGO.contains(Point(x, z))
    def off_road(x, z, h=None):
        """Moves a point out of the carriageway to the nearest free ground."""
        if free(x, z): return x, z
        for r in np.arange(.4, 6, .4):
            for a in np.arange(0, 6.28, .4):
                if free(x + math.cos(a) * r, z + math.sin(a) * r): return x + math.cos(a) * r, z + math.sin(a) * r
        return None
    for f in F['points']:
        if 111 < f['x'] < 156 and -73 < f['z'] < -54 and f['kind'] not in ('lamp',) or f['kind'] == 'fountain' and (math.hypot(f['x'] + 45, f['z'] + 3.5) < 9 or math.hypot(f['x'] - 225.6, f['z'] + 7.4) < 9): continue
        k, x, z, h = f['kind'], f['x'], f['z'], f.get('heading', 0); i, d, c, t = nearest(RL, x, z); toroad = math.atan2(c[0] - x, c[1] - z)
        if k == 'lamp':
            q = off_road(x, z); 
            if q is None: continue
            x, z = q; drv = rd[i]['class'] not in ('footway', 'path', 'pedestrian', 'steps', 'cycleway'); put('lamp' if drv and d < 9 else 'lampp', x, z, toroad)
        elif k in ('catenary_mast', 'shelter'): continue
        else:
            nm = {'post_box': 'postbox', 'barrier_gate': 'barrier', 'bicycle_parking': 'rack', 'recycling': 'cont_glas'}.get(k, k)
            if k == 'playground': nm = {'slide': 'slide', 'swing': 'swing', 'springy': 'springer'}.get(f.get('type'), 'swing')
            if k == 'table': nm = 'pingpong' if 'ping' in str(f) or 'tennis' in str(f) else 'table'
            if nm != 'barrier' and nm != 'hydrant':
                q = off_road(x, z); 
                if q is None: continue
                x, z = q
            put(nm, x, z, h, acc='#c42a20' if rng.random() < .6 else '#2f6fae') if nm == 'hydrant' else put(nm, x, z, h)
            if nm == 'cont_glas': put('cont_met', x + math.cos(h) * 1.7, z - math.sin(h) * 1.7, h)
            if nm == 'rack': [put(f'bike{rng.integers(3)}', x + math.cos(h) * o, z - math.sin(h) * o, h + rng.normal(0, .06) + (math.pi if rng.random() < .4 else 0), acc=rng.choice(['#1d2a44', '#7d1f22', '#2a2c2e', '#c8ccc9', '#1f5b46', '#c9731f'])) for o in np.arange(-1.3, 1.5, .42) if rng.random() < .7]
    FENCE.extend(GR.PGR.build(ex, put, GY))
    put('slide', 121.0, -52.7, 1.62)  # on the sand corner; the aerial photo does not show the exact place
    # tram stop Tscharnergut: platforms south and north of the track
    for sx, sz, hd in ((134.56, -124.48, -.112), (122.36, -134.58, -.116 + math.pi)): put('shelter', sx, sz, hd + math.pi if False else hd + math.pi); 
    for s in R['stops']:
        if 'heading' not in s: continue
        h = s['heading']; n = np.array([-math.cos(h), math.sin(h)]); q = np.array([s['x'], s['z']]) + n * (2.0 if s['mode'] == 'tram' else 2.6)
        q = off_road(*q) if s['mode'] != 'tram' else q
        if q is None: continue
        put('stop8' if s['mode'] == 'tram' else 'stop27', q[0], q[1], h + math.pi / 2)
        if not (100 < s['x'] < 160 and s['mode'] == 'tram'): w = off_road(q[0] + n[0] * 1.2 + math.sin(h) * -5.6, q[1] + n[1] * 1.2 - math.cos(h) * 5.6); w is not None and free(*w, 2.2) and put('shelter', w[0], w[1], math.atan2(-n[0], -n[1]))
    for x, z in ((139.5, -125.2), (117.4, -134.9)): put('bin', x, z, 0); 
    put('bench', 143.5, -124.2, -.112 + math.pi); put('bench', 113.2, -136.0, -.116)
    # main path: three flagpoles on the lawn (place read from the photograph, not surveyed), bicycles under the shelter of the water play
    for x, z in ((9.5, -14.4), (5.2, -13.2), (.9, -12.0)): put('flagpole', x, z, 1.2)
    for i in range(9):
        x, z = -37.2 + i * 3.3, -105.0 - i * .642; put('rack', x, z, .19, y=7.16); [put(f'bike{rng.integers(3)}', x + .982 * o, z - .191 * o, .19 + rng.normal(0, .06), y=7.16, acc=rng.choice(['#1d2a44', '#7d1f22', '#2a2c2e', '#c8ccc9', '#1f5b46'])) for o in np.arange(-1.2, 1.3, .5) if rng.random() < .62]
    # signs at crossings, give way lines, zones, street names
    for c in R['crossings']:
        if not c.get('marked'): continue
        a, b = np.array(c['pts'][0])[[0, 2]], np.array(c['pts'][-1])[[0, 2]]; d = (b - a) / np.hypot(*(b - a)); n = np.array([-d[1], d[0]])
        for e, s in ((a, -1), (b, 1)):
            for w in (c.get('width', 4) / 2 + .7,):
                q = e + d * s * .55 + n * s * w * -1
                if free(*q, .1): put('sign1', *q, math.atan2(-n[0] * s, -n[1] * s), acc=rect('crossing'))
    used = []
    for l in R['lanes']:
        if l.get('junction') or l.get('yield') not in ('giveway',): continue
        p = np.array(l['pts'])[:, [0, 2]]; e = p[-1]; d = p[-1] - p[-2]; d = d / (np.hypot(*d) + 1e-9); r = np.array([-d[1], d[0]]); q = e - d * 1.2 + r * (l['width'] / 2 + .6)
        if free(*q, .1) and all(np.hypot(*(q - u)) > 4 for u in used): used.append(q); put('sign3', *q, math.atan2(-d[0], -d[1]), acc=rect('yield'))
    names = {}
    for i, r in enumerate(rd):
        if r.get('name') and r['class'] not in ('footway', 'path'): names.setdefault(r['name'], []).append(i)
    for n, ids in names.items():
        ends = []
        for i in ids:
            for a, b in ((RL[i].coords[0], RL[i].coords[1]), (RL[i].coords[-1], RL[i].coords[-2])):
                a, b = np.array(a), np.array(b); oth = [j for j, r in enumerate(rd) if r.get('name') and r['name'] != n and RL[j].distance(Point(a)) < 1.5]
                if oth: ends.append((a, (b - a) / (np.hypot(*(b - a)) + 1e-9), i, oth[0]))
        for a, d, i, j in ends:
            r_ = np.array([-d[1], d[0]])
            for s in (1, -1):
                q = a + d * (rd[j]['width'] / 2 + 1.8) + r_ * s * (rd[i]['width'] / 2 + 1.0)
                if free(*q, .25) and all(np.hypot(*(q - u)) > 9 for u in used): used.append(q); u, v, w, h = SG['st:' + n]; put('street', *q, math.atan2(r_[0], r_[1]) * 1 + (0 if s > 0 else math.pi), acc=(u, v, w)); break
        for a, d, i, j in ends[:3]:
            sp = rd[i].get('maxspeed')
            if sp == 30 and rd[j].get('maxspeed', 50) >= 50: r_ = np.array([-d[1], d[0]]); q = a + d * (rd[j]['width'] / 2 + 6) - r_ * (rd[i]['width'] / 2 + .7); free(*q, .1) and put('sign2', *q, math.atan2(-d[0], -d[1]), acc=rect('zone30'))
    pk = [b for b in R['parking'] if b['kind'] == 'parallel']
    for b in pk[::9]:
        h = b['heading']; r_ = np.array([-math.cos(h), math.sin(h)]); q = np.array([b['x'], b['z']]) + r_ * (b['wid'] / 2 + .5); free(*q, .1) and put('sign2', *q, h + math.pi, acc=rect('blauezone'))
    for b in [b for b in R['parking'] if b['kind'] != 'parallel'][::23]:
        h = b['heading']; f_ = np.array([math.sin(h), math.cos(h)])
        for s in (1, -1):
            q = np.array([b['x'], b['z']]) + f_ * s * (b['len'] / 2 + .6)
            if free(*q, .1): put('sign1', *q, h + (math.pi if s > 0 else 0), acc=rect('parking')); break
    # covers in the road
    for i, r in enumerate(rd):
        if r['class'] in ('footway', 'path', 'steps', 'pedestrian', 'track') or RL[i].length < 10 or r.get('bridge'): continue
        L_ = RL[i]; w = r['width']
        for s in np.arange(rng.uniform(4, 20), L_.length - 2, 31): q = np.array(L_.interpolate(s).coords[0]); e = np.array(L_.interpolate(s + .5).coords[0]); d = (e - q) / (np.hypot(*(e - q)) + 1e-9); n = np.array([-d[1], d[0]]); q = q + n * rng.uniform(-.25, .25) * w; isl(*q) and put('manhole', *q, rng.uniform(0, 6), y=float(T(*q)) + .002)
        for s in np.arange(rng.uniform(4, 16), L_.length - 2, 24):
            q = np.array(L_.interpolate(s).coords[0]); e = np.array(L_.interpolate(s + .5).coords[0]); d = (e - q) / (np.hypot(*(e - q)) + 1e-9); n = np.array([-d[1], d[0]]) * (1 if rng.random() < .5 else -1)
            for o in np.arange(w / 2 - 1, w / 2 + 2.5, .1):
                if not isl(*(q + n * o)): g = q + n * (o - .40); isl(*g) and put('gully', *g, math.atan2(n[0], n[1]), y=float(T(*g)) + .002); break
    # entrances: house number, bells, letter boxes, waste containers, bicycles
    AC = pickle.load(open(ROOT + '/test-out/city/buildings.pkl', 'rb'))[3]; AC = [a for a in AC if a.get('kind') != 'interior']
    for a in AC:
        h = a['heading']; f_ = np.array([math.sin(h), math.cos(h)]); s_ = np.array([f_[1], -f_[0]]); o = np.array([a['x'], a['z']]); big = a['kind'] in ('slab', 'tower'); y = a['y'] + (.12 if not big else .1)
        hall = a['kind'] == 'slab'
        if a.get('addr') and not hall:
            k = 'no:' + str(a['addr']).split()[-1]; q = o + f_ * (.03 if not big else .12) + s_ * (1.0 if not big else 1.35)
            if k in SG: put('number', *q, h, acc=rect(k), y=y + 1.95)
        if not hall and (big or a['kind'] == 'door' and abs(a['x']) < 300 and abs(a['z']) < 240 and a.get('addr')):
            q = o + f_ * (.03 if not big else .12) + s_ * (1.0 if not big else 1.35); put('bells', *q, h, y=y + 1.35, sy=1 if big else .6)
        if big:
            sl_ = -a.get('side', 1) if hall else 0
            for sd in (1, -1) if not hall else ():
                q = o + f_ * 1.1 + s_ * sd * 3.4
                if free(*q, .7, road=False): put('mailbox', *q, h); break
            for sd in (-1, 1) if not hall else (sl_,):
                q = o + f_ * (2.0 if not hall else 1.0) + s_ * sd * (7.5 if not hall else 5.6)
                if free(*q, 1.1, road=False): [put('dumpster', *(q + s_ * i * 1.5), h + rng.normal(0, .03), acc='#9e2f2b' if i == 2 else '#5b6468') for i in range(3)]; break
            q = o + f_ * (3.2 if not hall else 5.6) - s_ * (5.0 if not hall else 0)
            if free(*q, 1.2): put('rack', *q, h); [put(f'bike{rng.integers(3)}', *(q + s_ * u), h + rng.normal(0, .07), acc=rng.choice(['#1d2a44', '#7d1f22', '#2a2c2e', '#c8ccc9', '#1f5b46'])) for u in np.arange(-1.35, 1.5, .5) if rng.random() < .75]
    for s in R['signals']: q = off_road(s['x'], s['z']); q is not None and put('signal', *q, s['heading'], acc=(1 if s['type'] == 'signal' else 0, 0, 0))
    for x, z, h in ((199, -28, 2.9), (108, -128.3, 3.0)): free(x, z) and put('board', x, z, h)
    for i in range(0, 40): x, z = rng.uniform(-240, 240), rng.uniform(-190, 190); j, d, c, t = nearest(RL, x, z); q = c + (np.array([x, z]) - c) / (d + 1e-6) * (rd[j]['width'] / 2 + 1.1); free(*q, .6) and put('cabinet', *q, math.atan2(*(c - q)))
    # extra benches and bins on the lawns beside paths, lamps where the survey has none
    for i, r in enumerate(rd):
        if r['class'] not in ('footway', 'path', 'pedestrian', 'service', 'residential'): continue
        L_ = RL[i]; foot = r['class'] in ('footway', 'path', 'pedestrian')
        for s in np.arange(9, L_.length - 4, 34):
            q = np.array(L_.interpolate(s).coords[0]); e = np.array(L_.interpolate(s + .5).coords[0]); d = (e - q) / (np.hypot(*(e - q)) + 1e-9); n = np.array([-d[1], d[0]]); 
            if not (abs(q[0]) < 260 and abs(q[1]) < 215): continue
            if all(math.hypot(a[0] - q[0], a[2] - q[1]) > 21 for a in P.get('lampp', []) + P.get('lamp', [])):
                for sd in (1, -1):
                    w = q + n * sd * (r['width'] / 2 + .7)
                    if free(*w, .4): put('lampp' if foot else 'lamp', *w, math.atan2(-n[0] * sd, -n[1] * sd)); break
            if foot and rng.random() < .3:
                w = q + d * 5 + n * (r['width'] / 2 + .8); 
                if free(*w, 1.0) and all(math.hypot(a[0] - w[0], a[2] - w[1]) > 8 for a in P['bench']): put('bench', *w, math.atan2(-n[0], -n[1])); rng.random() < .5 and free(*(w + d * 1.6), .3) and put('bin', *(w + d * 1.6), math.atan2(-n[0], -n[1]))
    # catenary: masts outside both tracks, contact wire at 5.7 m
    tr = {t['id']: LineString([(p[0], p[2]) for p in t['pts']]) for t in R['tram']}; A, B_ = tr['tram8a'], tr['tram8b']
    for tid, t in (('a', A), ('b', B_)):
        oth = B_ if tid == 'a' else A; s = np.arange(6, t.length, 28); hold = []
        for v in s:
            q = np.array(t.interpolate(v).coords[0]); e = np.array(t.interpolate(v + .5).coords[0]); d = (e - q) / (np.hypot(*(e - q)) + 1e-9); n = np.array([-d[1], d[0]]); o = np.array(oth.interpolate(oth.project(Point(q))).coords[0]); n = -n if (o - q) @ n > 0 else n; ms = q + n * 2.75
            if not (GR.X0 < q[0] < 560): continue
            hold.append((q, v))
            if not len(BT.query(Point(ms).buffer(.3), 'intersects')): put('mast', *ms, math.atan2(-n[0], -n[1]), y=float(T(*ms)))
        for (p, v0), (q, v1) in zip(hold[:-1], hold[1:]):
            for hh, sag, rr, step in ((5.72, .03, .006, 4), (6.33, .45, .005, 3)):
                W = []
                for u in np.arange(v0, v1 + .01, (v1 - v0) / 8): c = np.array(t.interpolate(u).coords[0]); f = (u - v0) / (v1 - v0); W.append((c[0], float(T(*p)) * (1 - f) + float(T(*q)) * f + hh - 4 * sag * f * (1 - f), c[1]))
                ex(p[0], p[1]).tube(W, rr * 1.6, 'metal', n=4, cap=False, tint='#4a4038')
    for a in pickle.load(open(ROOT + '/test-out/city/ground.pkl', 'rb'))[3]: put('sleeper', a[0], a[2], a[3], y=a[1] + .09)
    # a fence or wall never closes a mapped foot path: gap of 1.9 m at every crossing, half a metre of air beside a path
    NF = [(n[0], n[2]) for n in R['foot']['nodes']]; FE = [LineString([NF[e[0]], NF[e[1]]]) for e in R['foot']['edges'] if NF[e[0]] != NF[e[1]]]; FT = STRtree(FE); gaps = 0
    for l in F['lines']:
        p = np.array(l['pts'])[:, [0, 2]]; h = l.get('h') or 1.2
        if l['kind'] == 'hedge' or LineString(p).intersects(GR.NOGO) and len(p) < 3: continue
        fl = LineString(p); cut = unary_union([FE[c].buffer(.95 if FE[c].intersects(fl) else .48) for c in FT.query(fl.buffer(.5))]); rest = fl.difference(cut); gaps += rest.length < fl.length - .01
        for part in getattr(rest, 'geoms', [rest]):
            if part.length < .4: continue
            p = np.array(part.coords)
            q = GR.resample(p, 2.5); m = ex(*q[0]); FENCE.extend([*map(float, (*a, *b, min(GY(*a), GY(*b)) - .2, max(GY(*a), GY(*b)) + h))] for a, b in zip(q[:-1], q[1:]) if abs(a[0]) < 420 and not LineString([a, b]).intersects(GR.NOGO))
            if l['kind'] == 'fence':
                l_ = 0
                for a, b in zip(q[:-1], q[1:]):
                    if LineString([a, b]).intersects(GR.NOGO): l_ += np.hypot(*(b - a)); continue
                    ya, yb = GY(*a), GY(*b); m = ex(*a); m.tube([(a[0], ya - .1, a[1]), (a[0], ya + h, a[1])], .024, 'metal', n=7, tint='#4f6157'); L_ = np.hypot(*(b - a)); nn = np.array([-(b - a)[1], 0, (b - a)[0]]) / L_
                    for sg in (1, -1): m.add([(a[0], ya + .03, a[1]), (b[0], yb + .03, b[1]), (b[0], yb + h, b[1]), (a[0], ya + h, a[1])], [nn * -sg] * 4, [[l_, 0], [l_ + L_, 0], [l_ + L_, h], [l_, h]], [[0, 1, 2], [0, 2, 3]] if sg < 0 else [[0, 2, 1], [0, 3, 2]], 'metal', kind=CHAIN, tint='#5f7267')
                    m.tube([(a[0], ya + h, a[1]), (b[0], yb + h, b[1])], .014, 'metal', n=5, cap=False, tint='#4f6157'); l_ += L_
            else:
                for a, b in zip(q[:-1], q[1:]):
                    if LineString([a, b]).intersects(GR.NOGO): continue
                    ya, yb = min(float(T(*a)), GY(*a)), min(float(T(*b)), GY(*b)); m = ex(*a); m.bar([(a[0], ya + h / 2 - .2, a[1]), (b[0], yb + h / 2 - .2, b[1])], .24, h + .4, 'concrete_board', r=.012, tint='#c4bfb4', p1=1)
    print('fence lines opened for foot paths', gaps)
if __name__ == '__main__':
    import landmarks; LW = landmarks.build(ex, GY, SG); print('landmarks', sum(map(tris, EX.values())), 'walls', len(LW)); models(); print('models', len(REG), {k: [tris(x) for x in v] for k, v in REG.items()}, flush=True); place(); P.update({k: [a for a in v if not GR.NOGO.contains(Point(a[0], a[2]))] for k, v in P.items()}); print({k: len(v) for k, v in P.items()}, 'extra', sum(map(tris, EX.values()))); LW = LW + FENCE; print('fence walls', len(FENCE)); pickle.dump((REG, P, EX, LW), open(ROOT + '/test-out/city/props.pkl', 'wb'))
