"""Cabin: trim shell, door cards, dashboard, steering wheel, seats, console, pedals, belts, mirrors, anchors."""
import numpy as np
from surf import *
from prims import *

def rgrid(c, hw, hh, n, up, uvflip=False, bow=0.):
    """flat or slightly bowed quad facing n; UV (0,0)=top-left as seen from the front"""
    n = np.asarray(n, float) / np.linalg.norm(n); up = np.asarray(up, float); up -= (up @ n)*n; up /= np.linalg.norm(up); r = np.cross(up, n)
    a = np.linspace(-1, 1, 9); b = np.linspace(-1, 1, 3); V, U = [], []
    for i in a:
        for j in b: V.append(np.array(c) + r*i*hw + up*j*hh - n*bow*i*i); U.append(((i+1)/2, (1-j)/2))
    F = []
    for i in range(8):
        for j in range(2): q = i*3 + j; F += [(q, q+3, q+4), (q, q+4, q+1)]
    m = Mesh(V, F, np.tile(n, (27, 1)), np.array(U))
    if (facet_normals(m)*m.N).sum() < 0: m.F = m.F[:, ::-1]
    return m

def seat(h=.009, w=1.):
    """front seat around the H-point (y up, z forward)"""
    parts = {}; c12, s12 = np.cos(np.radians(11)), np.sin(np.radians(11)); cb, sb = np.cos(np.radians(23)), np.sin(np.radians(23))
    def loc(x, y, z):
        zc, yc = (z - .08)*c12 + (y + .135)*s12, (y + .135)*c12 - (z - .08)*s12           # cushion frame
        v, u = (y + .07)*cb - (z + .10)*sb, (z + .10)*cb + (y + .07)*sb                      # back frame: v up the back, u forward
        return zc, yc, v, u
    def F(x, y, z):
        zc, yc, v, u = loc(x, y, z); ax = np.abs(x)
        cu = rbox(x, yc, zc, (0, .0, .03), (.245, .070, .275), .055) + .014*np.exp(-(x/.12)**2)*step(.3, .1, np.abs(zc - .02))
        cu = smin(cu, cap(ax, yc, zc, (.205, .045, -.20), (.200, .030, .24), .048), .05); cu = smax(cu, zc - .30 + .25*(yc + .03)**2*8 + .25*ax*ax, .05)
        wv = .215 + .02*np.exp(-((v - .28)/.2)**2) - .055*step(.45, .66, v)
        bk = smax(smax(ax - wv, np.abs(u - .0 - .035*np.sin(np.clip(v, 0, .6)*5.)) - .062, .07), np.maximum(v - .635, -v - .02), .07)*.97 + .012*np.exp(-(x/.11)**2)*np.where(u > 0, 1, 0)*step(0, .1, v)*step(.6, .5, v)
        bk = smin(bk, cap(ax, v, u, (.195, .10, .07), (.165, .50, .055), .047), .05)
        hr = smax(rbox(x, v, u, (0, .755, .030), (.135, .085, .046), .042), np.abs(u - .030 - .25*x*x) - .046, .03)
        f = smin(smin(cu, bk, .03), hr, .002)
        g = lambda d, a=.0045, s=.0045: a*np.exp(-(d/s)**2)                                   # stitched grooves
        cusheen = (yc > 0) & (v < .10); back = (u > 0) & (v > .08) & (v < .66)
        f = f + np.where(cusheen, g(ax - .142) + np.where(ax < .142, g(zc - .18) + g(zc - .04) + g(zc + .10), 0), 0) + np.where(back, g(ax - .135) + np.where(ax < .135, g(v - .22) + g(v - .36) + g(v - .50), 0), 0)
        return f
    m = solid(F, (-.30, -.26, -.50), (.30, .88, .46), h)
    def center(x, y, z): zc, yc, v, u = loc(x, y, z); return np.where((v > .09) & (u > .0) & (v < .62), .135 - np.abs(x), np.where((yc > .01) & (v < .09) & (zc < .255), .142 - np.abs(x), -.05))
    def stitch(x, y, z): zc, yc, v, u = loc(x, y, z); return np.where((v > .09) & (u > .0) & (v < .62), .0016 - np.abs(np.abs(x) - .1425), np.where((yc > .01) & (v < .09) & (zc < .255), .0016 - np.abs(np.abs(x) - .1495), -.05))
    for k, q in split(F, m, [(stitch, 'seam'), (center, 'interior_fabric'), (None, 'interior_leather')]).items(): parts[k] = q
    P = lambda v, u: np.array([0, -.07 + v*cb + u*sb, -.10 - v*sb + u*cb])
    parts['interior_metal'] = join([tube([P(.58, .02) + [sx*.055, 0, 0], P(.72, .03) + [sx*.055, 0, 0]], .006, 10) for sx in (-1, 1)])
    b = lambda x, y, z: smax(rbox(x, y, z, (0, -.215, .05), (.20, .045, .25), .03), -rbox(x, y, z, (0, -.26, .05), (.14, .05, .5), .02), .02); parts['black_trim'] = join([solid(b, (-.24, -.28, -.25), (.24, -.15, .34), .012), *[sweep([(sx*.18, -.222, -.28), (sx*.18, -.222, .36)], rrect(.035, .022, .005), up=(0, 1, 0)) for sx in (-1, 1)], solid(lambda x, y, z: rbox(x, y, z, (.262, -.12, .06), (.022, .05, .20), .02), (.22, -.19, -.18), (.30, -.05, .30), .01)])
    return parts
def bench(W=.63, h=.012):
    parts = {}; cb, sb = np.cos(np.radians(25)), np.sin(np.radians(25))
    def loc(x, y, z): return (y + .06)*cb - (z + .12)*sb, (z + .12)*cb + (y + .06)*sb
    def F(x, y, z):
        v, u = loc(x, y, z); ax = np.abs(x); ox = np.abs(ax - .33)
        cu = rbox(x, y + .05*(z)*-1*.6, z, (0, -.13, .08), (W, .075, .27), .05) + .012*np.exp(-(ox/.14)**2)
        bk = rbox(x, v, u, (0, .29, .0), (W - .02, .31, .075), .05) + .014*np.exp(-(ox/.13)**2)*np.where(u > 0, 1, 0)
        hr = np.minimum(rbox(ax, v, u, (.35, .69, .02), (.125, .075, .042), .038), rbox(x, v, u, (0, .655, .02), (.11, .05, .038), .034)); f = smin(smin(cu, bk, .03), hr, .002)
        g = lambda d: .0045*np.exp(-(d/.006)**2); return f + g(ox - .15) + np.where(u > .0, g(x - .12)*np.where(v > .05, 1.2, 0), 0) + np.where(ox < .15, np.where(v > .1, g(v - .2) + g(v - .34) + g(v - .48), g(z - .05) + g(z - .2)), 0)
    m = solid(F, (-W - .05, -.26, -.52), (W + .05, .78, .42), h)
    def center(x, y, z): v, u = loc(x, y, z); return np.where((u > .0) & (v < .56), .15 - np.abs(np.abs(x) - .33), -.05)
    return split(F, m, [(center, 'interior_fabric'), (None, 'interior_leather')])

def steering(h=.0055):
    """wheel in its own plane: local z = axis towards the driver, x = left as seen by the driver? (car +x), y = up in the plane"""
    R, r = .182, .0155
    def rad(x, y): return np.hypot(x, y + .012*step(-.10, -.17, y)*0) + .016*step(-.13, -.19, y)*1.0
    def Ft(x, y, z):
        q = rad(x, y); th = np.arctan2(y, np.abs(x)); thick = r + .0035*np.exp(-((th - .32)/.22)**2); return np.hypot(q - R, z) - thick
    def Fs(x, y, z):
        q = np.hypot(x, y); ax = np.abs(x); hub = smax(smax(np.hypot(x*.92, y + .005) - .068, ax - .078, .02), np.abs(z - .004) - .026, .02)
        zz = z + .018*np.clip(q/R, 0, 1); sp = smax(smax(np.abs(y - .010 + .05*(ax - .07)*0) - .024 + .035*np.clip(ax - .07, 0, 1), np.abs(zz) - .012, .012), ax - R, .01)
        lo = smax(smax(ax - .020 - .25*np.clip(-y - .06, 0, 1)*.4, np.abs(zz) - .010, .01), np.maximum(y, -y - R + .012), .01); lo = smax(lo, -(smax(ax - .012, np.abs(y + .125) - .035, .01)), .006); return smin(smin(hub, sp, .025), lo, .02)
    F = lambda x, y, z: smin(Ft(x, y, z), Fs(x, y, z), .012); m = solid(F, (-.205, -.205, -.045), (.205, .205, .045), h)
    seam = lambda x, y, z: np.minimum(.0018 - np.abs(np.abs(np.arctan2(y, np.abs(x)) + .05) - .55)*R, .028 - np.abs(np.hypot(x, y) - R))
    out = split(F, m, [(seam, 'seam'), (lambda x, y, z: np.hypot(x, y) - R + .024, 'interior_leather'), (lambda x, y, z: np.minimum(np.hypot(x*.92, y + .005) - .070, z + .008), 'black_gloss'), (None, 'interior_soft')])
    bt = [solid(lambda x, y, z: rbox(x, y, z, (sx*(.100 + .022*(i % 2)), .018 - .017*(i//2), .011 - .018*.6), (.0085, .0065, .006), .003), (sx*.11 - .03, -.02, -.02), (sx*.11 + .03, .04, .03), .004) for sx in (-1, 1) for i in range(4)]
    out['black_trim'] = join(bt + [solid(lambda x, y, z: rbox(x, y, z, (sx*.115, .045, -.035), (.030, .035, .003), .003), (sx*.115 - .04, 0, -.05), (sx*.115 + .04, .09, -.02), .007) for sx in (-1, 1)])
    a = lambda q: np.linspace(-.9, 1.25, 14); out['chrome'] = join([tube(np.stack([q*(.021*np.cos(a(q)) - .0068), .021*np.sin(a(q)) - .003, np.full(14, .0305)], -1), .0022, 6) for q in (1, -1)]); return out

def order_loop(m, e):
    nx = dict(map(tuple, e)); best = []
    seen = set()
    for s0 in nx:
        if s0 in seen: continue
        L = [s0]; seen.add(s0); c = nx.get(s0)
        while c is not None and c not in seen: L.append(c); seen.add(c); c = nx.get(c)
        if len(L) > len(best): best = L
    return m.V[best]
def resample(P, d):
    p = np.r_[P, P[:1]]; t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]; n = int(t[-1]/d); u = np.linspace(0, t[-1], n + 1)[:-1]; q = np.stack([np.interp(u, t, p[:, i]) for i in range(3)], 1); return (np.roll(q, 1, 0) + 2*q + np.roll(q, -1, 0))/4
def build(C, sd, doors, glasses, wsd, tg, rg, A_, N_, shr):
    D, B, F, g = C.D, C.B, C.F, C.g; q = D.get('iq', 1.); fl0 = D['floor']; X, HY, HZ = D['seat']['front']; rz, ry = D['seat']['rear'] if D['seat'].get('rear') else (None, None); tfl, tz = D.get('trunk_floor', (.60, -1.34)); belt = D.get('belt', 1.0); van = D.get('van', False)
    add = C.add
    th = lambda y: .036 + .046*step(belt + .03, belt - .05, y)
    import copy; Fi = copy.copy(F); Fi.ubot = .45; Fi.hmin = -.05
    def cav(x, y, z):
        ax = np.abs(x); sidemask = step(.52, .70, ax)
        arm = .050*np.exp(-((y - (belt - .30))/.050)**4)*(np.exp(-((z - HZ - .22)/.34)**6) + (np.exp(-((z - rz - .16)/.28)**6) if rz else 0)); pock = .035*np.exp(-((y - .365)/.065)**4)*np.exp(-((z - HZ - .36)/.30)**6)
        up = .012*np.exp(-((y - belt + .09)/.05)**2)
        f = Fi(x, y, z) + th(y) + sidemask*(arm + pock + up)
        f = smax(f, F.lower(ax, y, z) + .034 - 3*step(F.ygb - .12, F.ygb - .01, y), .02)          # the cabin may not leave the lower body
        fl = fl0 + .115*np.exp(-(x/.13)**4)*step(D.get('fw', .95) - .1, D.get('fw', .95) - .35, z) + (tfl - fl0)*step(tz + .06, tz - .02, z)
        f = smax(f, fl - y, .05); f = smax(f, (z - D.get('fw', .96) + .45*np.maximum(.55 - y, 0)*.9)*.9, .05)
        if 'bulkhead' in D: f = smax(f, D['bulkhead'] - z, .03)
        for zw in (B.zf, B.zr): f = smax(f, -(smax(np.hypot(y - B.yw, z - zw) - B.arch - .045, .60 - ax, .04)), .04)
        return f
    C.cav = cav
    half = extract(cav, (0, .15, D['ext'][0] + .05), (1.02, D['ext'][2], D.get('fw', .96) + .06), .020 / q); full = both(half); full.F = full.F[:, ::-1]
    wins = [shr(sd[k], -.008) for k in glasses] + [shr(wsd, .030), shr(rg, .012)]
    def put(node, cond):
        m = clip(full, cond, cav)
        if not len(m.F): return
        rules = [(lambda x, y, z: y - belt - .012, 'interior_light'), (lambda x, y, z: fl0 + .03 - y, 'interior_carpet'), (lambda x, y, z: np.where((z < tz) & (y < tfl + .03), .01, -.01), 'interior_carpet')]
        arm = lambda x, y, z: np.where(np.abs(x) > .5, .055 - np.abs(y - (belt - .285)), -.1); deco = lambda x, y, z: np.where(np.abs(x) > .5, .011 - np.abs(y - (belt - .145)), -.1); lightl = lambda x, y, z: np.where(np.abs(x) > .5, .0025 - np.abs(y - (belt - .160)), -.1)
        if node.startswith('DOOR'): rules += [(lightl, 'interior_ambient'), (deco, 'interior_metal'), (arm, 'interior_leather')]
        for mat, p in split(cav, m, rules + [(None, 'interior_soft')]).items(): p.N = -p.N; g.add(node, mat, p)
    card = lambda x, y, z: np.minimum(np.abs(x) - .58, y - fl0 - .055)          # door cards end above the floor; the floor belongs to the body
    # above the belt the pillar lining reaches over the door cut: the strip beside the windscreen would otherwise be narrower than the grid and break into teeth
    up = lambda a, b: (lambda f: (lambda x, y, z: f(x, y, z) - a - b*step(belt, belt + .04, y)))
    put('BODY', A_(N_(*[A_(up(.006, .018)(sd[k]), shr(card, -.004)) for k in doors], *wins, shr(tg, .004)))); put('TRUNK', A_(shr(tg, .010), N_(*wins)))
    for k in doors:
        for nm, sx in (('L', 1), ('R', -1)): put(('DOOR_F' if k == 'doorF' else 'DOOR_R') + nm, A_(up(.012, .013)(sd[k]), card, N_(*wins), (lambda x, y, z: np.maximum(.69 + D.get('dash_z', 0.) - z, .90 - y)) if k == 'doorF' else None, lambda x, y, z, sx=sx: np.where(x*sx > .3, 9., -9.)))
    # rubber seal around each door aperture, following the real cut line
    for k in doors:
        m = clip(C.full, lambda x, y, z: np.where(x > .3, sd[k](x, y, z) + .004, -9.), F); loop = resample(order_loop(m, border(m)), .03); n = normals(F, loop); seal = tube(loop - n*.052, .0075, 7, closed=True)
        g.add('BODY', 'rubber', seal); g.add('BODY', 'rubber', seal.mirrored())
    inx = lambda y, z: float(ray(lambda *p: -cav(*p), np.array([[0., y, z]]), np.array([1., 0, 0]), 1.0, 200)[0][0])
    # door furniture
    for k, z0 in [('DOOR_F', HZ + .34)] + ([('DOOR_R', rz + .30)] if rz and 'doorR' in doors else []):
        y = belt - .205; x = inx(y, z0) ; lev = solid(lambda X_, Y, Z: smin(rbox(X_, Y, Z, (x - .012, y, z0), (.007, .010, .045), .006), smax(rbox(X_, Y, Z, (x + .004, y, z0), (.01, .024, .062), .012), -rbox(X_, Y, Z, (x - .006, y, z0), (.008, .017, .055), .008), .003), .002), (x - .04, y - .04, z0 - .08), (x + .03, y + .04, z0 + .08), .005); pr = lev
        sw = []; xs = inx(belt - .262, z0 - .10) 
        for i in range(4 if k == 'DOOR_F' else 1): cx, cz = xs - .030 + .018*(i % 2), z0 - .10 + .030*(i//2); yy = belt - .250 ; sw.append(solid(lambda X_, Y, Z: rbox(X_, Y, Z, (cx, yy, cz), (.007, .007, .011), .003), (cx-.015, yy-.015, cz-.018), (cx+.015, yy+.015, cz+.018), .004))
        xs2 = inx(.44, z0 + .06); spk = lathe([(.082, -.006), (.082, .003), (.078, .006), (.0001, .008)], 32, sharp=40).xf(rot('y', 180), (xs2 + .002, .46, z0 + .08))
        for nm, sx in (('L', 1), ('R', -1)):
            f = (lambda m: m) if sx > 0 else (lambda m: m.mirrored()); g.add(k + nm, 'chrome', f(pr)); [g.add(k + nm, 'black_gloss', f(a)) for a in sw]; g.add(k + nm, 'black_trim', f(spk))
        if k == 'DOOR_F': g.node('A_HANDLE_IN', (x - .02, y, z0), 'DOOR_FL'); g.node('A_PULL_IN', (inx(belt - .27, z0 - .2) - .01, belt - .26, z0 - .12), 'DOOR_FL')
    # ---- dashboard
    dz = D.get('dash_z', 0.); dy = belt - 1.0 + D.get('dash_y', 0.); DZ = lambda p: (p[0], p[1] + dy, p[2] + dz)
    def dash(x, y, z):
        y, z = y - dy, z - dz; ax = np.abs(x); z = z + .09*np.clip(ax - .25, 0, 1)**2*2.2; cx = np.exp(-((ax - 0)/.20)**4)
        top = rbox(x, y + .10*np.clip(z - .72, 0, 1)*0, z, (0, .895, .86), (.80, .052, .245), .045)
        mid = rbox(x, y, z, (0, .800, .90), (.80, .060, .220), .030); low = rbox(x, y - .25*(z - .8), z, (0, .66, .93), (.80, .13, .20), .06); cen = rbox(x, y, z, (0, .68, .80), (.125, .16, .18), .05)
        f = smin(smin(smin(top, mid, .02), low, .05), cen, .06)
        f = smax(f, -rbox(x, y, z, (0, .800, .69), (.9, .0155, .035), .008), .006)               # slim vent slot over the whole width
        f = smax(f, -rbox(x, y, z, (-.40, .675, .72), (.20, .0025, .05), .001), .002)             # glove box cut
        f = smax(f, -np.maximum(np.abs(np.abs(x + .40) - .20) - .0012, np.maximum(y - .675, .55 - y)) , .002)
        return smax(f, cav(x, y + dy, z + dz) + .0015 if 0 else cav(x, y + dy, z + dz - .0) + .0015, .004)
    m = solid(dash, (-.84, .45 + dy, .48 + dz), (.84, 1.02 + dy, 1.12 + dz), .012 / q)
    y_ = lambda y: y - dy
    rules = [(lambda x, y, z: np.minimum(.0165 - np.abs(y_(y) - .800), z - dz - .665 + .2*np.clip(np.abs(x) - .25, 0, 1)**2), 'black_gloss'), (lambda x, y, z: np.minimum(.0022 - np.abs(y_(y) - .8215), .85 - z + dz), 'interior_ambient'), (lambda x, y, z: np.minimum(.009 - np.abs(y_(y) - .834), .85 - z + dz), 'interior_metal'), (lambda x, y, z: np.where(y_(y) < .655, .01, -.01), 'interior_soft')]
    for k, p in split(dash, m, rules + [(None, 'interior_dash')]).items(): add('BODY', k, p)
    sh = lambda x: .09*np.clip(np.abs(x) - .25, 0, 1)**2*2.2
    for yv in (.794, .804): xs = np.linspace(-.70, .70, 41); add('BODY', 'black_trim', sweep(np.stack([xs, np.full(41, yv + dy), .674 + dz - sh(xs)], -1), rrect(.03, .0018, .0008, 1), up=(0, 1, 0)))
    for xv in list(np.arange(-.69, .70, .046)): add('BODY', 'black_trim', sweep([(xv, .788 + dy, .682 + dz - sh(xv)), (xv, .812 + dy, .682 + dz - sh(xv))], rrect(.022, .002, .0008, 1), up=(1, 0, 0), caps=False))
    for xv in (.60, .22, -.22, -.60): add('BODY', 'interior_metal', solid(lambda x, y, z: rbox(x, y, z, (xv, .799 + dy, .660 + dz - sh(xv)), (.010, .005, .008), .003), (xv-.02, .785 + dy, .64 + dz - sh(xv)), (xv+.02, .815 + dy, .68 + dz - sh(xv)), .004))
    # climate row, hazard button, start button
    for xv in (.085, -.085): add('BODY', 'black_gloss', lathe([(.021, -.02), (.021, .010), (.0185, .014), (.0001, .0145)], 28, sharp=35).xf(rot('y', 90), (xv, .742 + dy, .622 + dz))); add('BODY', 'interior_metal', lathe([(.0225, -.02), (.0225, .003), (.0212, .004)], 28, sharp=40).xf(rot('y', 90), (xv, .742 + dy, .622 + dz)))
    for i in range(5): xv = -.046 + i*.023; add('BODY', 'black_gloss', solid(lambda x, y, z: rbox(x, y, z, (xv, .742 + dy, .622 + dz), (.0095, .008, .008), .003), (xv-.016, .725 + dy, .60 + dz), (xv+.016, .76 + dy, .64 + dz), .0045))
    # digital cluster and centre screen: own nodes, canvas textures at runtime
    def display(node, c, hw, hh, tilt, yaw):
        R = rot('y', yaw) @ rot('x', tilt); nrm = R @ np.array([0, 0, -1.]); up = R @ np.array([0, 1., 0]); c = np.array(c)
        loc = lambda x, y, z: (np.stack([x - c[0], y - c[1], z - c[2]], -1) @ R)
        f = lambda x, y, z: (lambda p: rbox(p[..., 0], p[..., 1], p[..., 2], (0, 0, .007), (hw + .007, hh + .007, .0065), .0045))(loc(x, y, z)); e = np.array([hw + .03, hh + .04, .06]); add('BODY', 'black_gloss', solid(f, c - e, c + e, .006))
        g.node(node, c, 'BODY'); g.add(node, 'screen', rgrid(c + nrm*.0006, hw, hh, nrm, up)); return c
    cl = display('SCREEN_CLUSTER', DZ((X, .972, .585)), .145, .052, 12, 0); ce = display('SCREEN_CENTER', DZ((0, .935, .560)), .140, .083, 10, 6)
    add('BODY', 'black_trim', solid(lambda x, y, z: rbox(x, y, z, DZ((X, .935, .62)), (.10, .025, .04), .015), np.array(DZ((X, .935, .62))) - [.13, .05, .07], np.array(DZ((X, .935, .62))) + [.13, .05, .07], .01)); add('BODY', 'black_trim', solid(lambda x, y, z: rbox(x, y, z, DZ((0, .90, .61)), (.07, .035, .04), .015), np.array(DZ((0, .90, .61))) - [.1, .06, .07], np.array(DZ((0, .90, .61))) + [.1, .06, .07], .01))
    # steering wheel and column
    tilt = D.get('steer_tilt', 24); SC = np.array(D.get('steer', DZ((X, .862, .375)))); ax_ = np.array([0, np.sin(np.radians(tilt)), -np.cos(np.radians(tilt))]); up = np.array([0, np.cos(np.radians(tilt)), np.sin(np.radians(tilt))]); R = np.stack([np.cross(up, ax_), up, ax_], 1)
    g.node('STEER', SC, 'BODY', extras=dict(axis=ax_.tolist()))
    for k, p in steering(.0055 / q).items(): g.add('STEER', k, p.xf(R, SC))
    g.node('A_GRIP_L', SC + R @ np.array([.182*np.sign(R[0, 0]), .02, 0]), 'STEER'); g.node('A_GRIP_R', SC + R @ np.array([-.182*np.sign(R[0, 0]), .02, 0]), 'STEER')
    add('BODY', 'black_trim', solid(lambda x, y, z: smin(cap(x, y, z, SC - ax_*.05, SC - ax_*.26, .040), rbox(x, y, z, SC - ax_*.11, (.052, .045, .05), .03), .03), SC - ax_*.15 - .17, SC - ax_*.15 + .17, .010))
    for sx in (1, -1): a = SC - ax_*.085 + np.array([sx*.045, .015, 0]); b = a + np.array([sx*.135, .022, -.012]); add('BODY', 'black_trim', solid(lambda x, y, z: smin(cap(x, y, z, a, b, .0075), cap(x, y, z, b - (b - a)*.25, b, .0105), .01), np.minimum(a, b) - .02, np.maximum(a, b) + .02, .006)); add('BODY', 'interior_metal', tube([b - (b-a)*.30, b - (b-a)*.27], .0112, 12))
    # centre console with selector, cup holders and armrest
    top = D.get('console_y', .565)
    def cons(x, y, z):
        h_ = top - .03*step(.0, -.35, z*0) + .055*step(.28, .62, z); f = smax(smax(np.abs(x) - .105 + .02*np.clip(top - .1 - y, 0, 1), y - h_, .03), np.maximum(z - .72 - dz, -.30 + HZ - z), .05)
        f = smax(f, -np.minimum(np.hypot(x - .045, z - HZ - .30) - .037, np.hypot(x + .045, z - HZ - .30) - .037) if 0 else -smax(np.minimum(np.hypot(x, z - HZ - .27), np.hypot(x, z - HZ - .36)) - .038, top - .065 - y, .006), .004); f = smax(f, -rbox(x, y, z, (0, top + .07, HZ + .70), (.082, .06, .075), .02), .006); return smax(f, .30 - y, .01)
    m = solid(cons, (-.15, .28, HZ - .35), (.15, top + .09, .78 + dz), .011 / q)
    for k, p in split(cons, m, [(lambda x, y, z: np.where(np.abs(x) < .088, np.minimum(y - top + .012, z - HZ - .18), -.05), 'black_gloss'), (None, 'interior_dash')]).items(): add('BODY', k, p)
    add('BODY', 'interior_leather', solid(lambda x, y, z: rbox(x, y, z, (0, top + .045, HZ + .0), (.098, .030, .17), .025) + .003*np.exp(-((np.abs(x) - .075)/.004)**2), (-.13, top, HZ - .20), (.13, top + .1, HZ + .20), .009))
    gz = HZ + .47; add('BODY', 'interior_leather', solid(lambda x, y, z: smin(rbox(x, y - .15*(z - gz), z, (0, top + .060, gz), (.021, .016, .040), .015), rbox(x, y, z, (0, top + .025, gz + .004), (.012, .03, .016), .01), .015), (-.05, top - .02, gz - .07), (.05, top + .10, gz + .07), .006)); add('BODY', 'interior_metal', solid(lambda x, y, z: rbox(x, y, z, (0, top - .002, gz), (.036, .006, .062), .005), (-.05, top - .02, gz - .08), (.05, top + .02, gz + .08), .006))
    for i, zz in enumerate((gz + .085, gz - .085)): add('BODY', 'interior_metal', solid(lambda x, y, z: rbox(x, y, z, (.045, top + .001, zz), (.014, .004, .010), .003), (.02, top - .02, zz - .025), (.07, top + .02, zz + .025), .005))
    # pedals
    pz = D.get('fw', .96) - .175; 
    for nm, x0, w, hh, y0 in (('PEDAL_GAS', X - .125, .026, .085, fl0 + .135), ('PEDAL_BRAKE', X - .035, .042, .034, fl0 + .165)):
        piv = (x0, fl0 + (.02 if nm == 'PEDAL_GAS' else .36), pz + (.02 if nm == 'PEDAL_GAS' else .05)); g.node(nm, piv, 'BODY'); rr = rot('x', -28); c = np.array([x0, y0, pz])
        f = lambda x, y, z: (lambda p: rbox(p[..., 0], p[..., 1], p[..., 2], (0, 0, 0), (w, hh, .006), .005) + .0015*np.cos(p[..., 1]*2*np.pi/.014)*(p[..., 2] < 0))(np.stack([x - c[0], y - c[1], z - c[2]], -1) @ rr.T); g.add(nm, 'rubber' if nm == 'PEDAL_BRAKE' else 'interior_metal', solid(f, c - [w + .02, hh + .03, .07], c + [w + .02, hh + .03, .07], .006)); g.add(nm, 'black_trim', sweep([c + [0, 0, .008], (c + np.array(piv))/2 + [0, 0, .035], piv], rrect(.014, .008, .003, 1)))
    fr = np.array([X + .145, fl0 + .11, pz + .03]); add('BODY', 'rubber', solid(lambda x, y, z: (lambda p: rbox(p[..., 0], p[..., 1], p[..., 2], (0, 0, 0), (.036, .115, .010), .008))(np.stack([x - fr[0], y - fr[1], z - fr[2]], -1) @ rot('x', -35).T), fr - [.06, .14, .10], fr + [.06, .14, .10], .011))
    # seats
    for sx in (1, -1):
        for k, p in seat(.0095 / q).items(): add('BODY', k, p.moved((sx*X, HY, HZ)))
        bz = HZ - D.get('belt_dz', .17); P = [(y, inx(y, bz) - .012) for y in np.linspace(belt + .20, fl0 + .06, 14)]; add('BODY', 'belt', sweep([(sx*x, y, bz) for y, x in P], rrect(.046, .0016, .0006, 1), up=(1, 0, 0) if 1 else None)); y, x = P[0]
        add('BODY', 'black_trim', solid(lambda x_, y_, z_: rbox(x_, y_, z_, (sx*(x + .002), y + .01, bz), (.014, .030, .034), .012), (sx*x - .04, y - .05, bz - .05), (sx*x + .04, y + .07, bz + .05), .008)); add('BODY', 'interior_metal', solid(lambda x_, y_, z_: rbox(x_, y_, z_, (sx*(x - .004), y - .30, bz), (.004, .022, .020), .003), (sx*x - .03, y - .34, bz - .035), (sx*x + .03, y - .26, bz + .035), .005))
        if sx > 0: g.node('A_BELT', (x - .01, y - .30, bz), 'BODY')
        bx = X - .235; c = (sx*bx, HY - .04, HZ - .06); add('BODY', 'black_trim', solid(lambda x_, y_, z_: smin(rbox(x_, y_, z_, c, (.011, .035, .018), .008), cap(x_, y_, z_, c, (c[0], c[1] - .12, c[2] - .03), .008), .01), np.array(c) - [.03, .16, .07], np.array(c) + [.03, .05, .05], .007)); add('BODY', 'light_brake' if 0 else 'seam', solid(lambda x_, y_, z_: rbox(x_, y_, z_, (c[0], c[1] + .033, c[2]), (.006, .004, .009), .002), (c[0]-.02, c[1]+.02, c[2]-.02), (c[0]+.02, c[1]+.05, c[2]+.02), .005))
    g.node('A_BUCKLE', (X - .235, HY, HZ - .06), 'BODY')
    if rz:
        for k, p in bench(D.get('bench_w', .60), .013 / q).items(): add('BODY', k, p.moved((0, ry, rz)))
        if D.get('cargo_cover', True): add('BODY', 'interior_soft', solid(lambda x, y, z: smax(rbox(x, y, z, (0, belt - .035, (rz - .42 + D['tz_end'])/2), (.9, .008, abs(rz - .42 - D['tz_end'])/2), .006), cav(x, y, z) + .004, .004), (-.85, belt - .06, D['tz_end'] - .03), (.85, belt - .01, rz - .38), .012))
    # interior mirror, visors, dome light, grab handles
    rz0 = D.get('irm', (1.285, .300)); c = np.array([0, rz0[0], rz0[1]]); rr = rot('y', 10) @ rot('x', 6); g.node('MIRROR_C', c, 'BODY'); g.add('MIRROR_C', 'black_trim', solid(lambda x, y, z: smin((lambda p: smax(rbox(p[..., 0], p[..., 1], p[..., 2], (0, 0, .008), (.122, .034, .014), .012), np.abs(p[..., 0]) - .122, .02))(np.stack([x - c[0], y - c[1], z - c[2]], -1) @ rr), cap(x, y, z, c + [0, 0, .02], c + [0, .045, .085], .010), .01), c - [.15, .06, .06], c + [.15, .08, .12], .007))
    e = rrect(.232, .056, .022, 5); V = np.r_[np.c_[e, np.full(len(e), -.0068)], [[0, 0, -.0068]]]; k_ = len(e); m = Mesh(V @ rr.T + c, [(i, (i+1) % k_, k_) for i in range(k_)], np.tile(rr @ [0, 0, -1.], (k_+1, 1)), np.c_[V[:, 0]/.232 + .5, .5 - V[:, 1]/.056]); 
    if (facet_normals(m)*m.N).sum() < 0: m.F = m.F[:, ::-1]
    g.add('MIRROR_C', 'mirror', m)
    def rooft(x, z): return float(ray(lambda *p: -cav(*p), np.array([[x, belt + .05, z]]), np.array([0, 1., 0]), .9, 200)[0][1])
    vz = D.get('visor_z', .18)
    for sx in (1, -1): y0, y1 = rooft(.36, vz), rooft(.36, vz - .14); an = np.degrees(np.arctan2(y1 - y0, .14)); c = np.array([sx*.37, (y0 + y1)/2 - .018, vz - .07]); rr2 = rot('x', an); add('BODY', 'interior_light', solid(lambda x, y, z: (lambda p: rbox(p[..., 0], p[..., 1], p[..., 2], (0, 0, 0), (.17, .008, .075), .007))(np.stack([x - c[0], y - c[1], z - c[2]], -1) @ rr2), c - [.2, .07, .1], c + [.2, .07, .1], .010))
    y0 = rooft(0, vz - .22); add('BODY', 'black_trim', solid(lambda x, y, z: rbox(x, y, z, (0, y0 - .002, vz - .22), (.075, .012, .05), .01), (-.1, y0 - .03, vz - .30), (.1, y0 + .02, vz - .14), .009)); g.add('BODY', 'interior_led', rgrid((0, y0 - .0148, vz - .22), .05, .018, (0, -1, 0), (0, 0, 1.)))
    for zz in [HZ + .10] + ([rz + .12] if rz else []):
        for sx in (1, -1): yy = D.get('grab_y', belt + .315); x = inx(yy, zz); add('BODY', 'interior_light', tube(smooth_path([(sx*(x + .005), yy, zz - .10), (sx*(x - .030), yy - .012, zz - .075), (sx*(x - .036), yy - .014, zz), (sx*(x - .030), yy - .012, zz + .075), (sx*(x + .005), yy, zz + .10)], 18), .008, 8))
    # anchors
    for n, p in dict(A_SEAT=(X, HY, HZ), A_ENTRY=(D['body'].get('hw', .9) + .42, 0, HZ - .14), A_FOOT_L=(X + .12, fl0 + .05, pz - .07), A_FOOT_R=(X - .11, fl0 + .05, pz - .06), A_EYE=(X, HY + .645, HZ - .085), A_CAM_HOOD=(0, 1.05, 1.1), A_CAM_REAR=(0, .8, D['ext'][0] + .12), A_TRUNK=(0, 0, D['ext'][0] - .45)).items(): g.node(n, p, 'BODY')
