"""City bus and articulated low-floor tram (own designs).  python bigveh.py bus|tram  ->  test-out/vehicle/<id>_raw.glb"""
import sys, time, numpy as np
from surf import *; from prims import *; from glb import Glb
import materials, textures
OUT = os.path.abspath(os.path.dirname(os.path.abspath(__file__)) + '/../..') + '/test-out/vehicle/'; RED = (.42, .010, .014); inf = 9.
A_ = lambda *a: (lambda x, y, z: np.minimum.reduce([np.broadcast_to(f(x, y, z), np.shape(x)) for f in a if f is not None]))
O_ = lambda *a: (lambda x, y, z: np.maximum.reduce([np.broadcast_to(f(x, y, z), np.shape(x)) for f in a if f is not None]))
N_ = lambda *a: (lambda x, y, z: -np.maximum.reduce([np.broadcast_to(f(x, y, z), np.shape(x)) for f in a if f is not None]))
shr = lambda f, e: (lambda x, y, z: f(x, y, z) - e)
rr = lambda a0, a1, b0, b1, r: region(fillet([(a0, b0, r), (a1, b0, r), (a1, b1, r), (a0, b1, r)], 6))

class Section:
    """one rigid body shell. ends: dict(kind='nose'|'flat'|'gang', z). All coordinates local to the node; z forward, right side is x<0"""
    def __init__(s, g, node, P):
        s.g, s.node, s.P = g, node, P; s.hw, s.H, s.yb = P['hw'], P['H'], P['yb']; s.z0, s.z1 = P['z0'], P['z1']; s.F = s.field
    def field(s, x, y, z):
        P = s.P; ax = np.abs(x); u = ax / s.hw; t = np.clip((y - 1.15) / (s.H - 1.15), 0, 1.3); b = np.clip((.75 - y) / .5, 0, 1.5)
        side = ax - (s.hw - P.get('tumble', .07)*t**2 - .035*b**2); roof = (y - (s.H - .055*u**2)) * 1.; f = smax(side, roof, P.get('kr', .34)); f = smax(f, s.yb - y, .05)
        for sg, e, ze in ((1, P['front'], s.z1), (-1, P['rear'], s.z0)):
            if e['kind'] == 'gang': f = smax(f, (z - ze)*sg, .02); continue
            v = np.maximum(y - e.get('yk', 1.0), 0); w = np.maximum(e.get('yk', 1.0) - y, 0); nose = e.get('cx2', .08)*u**2 + e.get('cx4', .16)*u**6 + e.get('rake', .12)*v + e.get('rake2', .03)*v**2 + e.get('chin', .10)*w**2
            f = smax(f, ((z - ze)*sg + nose) * e.get('sl', .97), e.get('k', .20))
        return f
    def add(s, mat, m, sym=False, node=None): s.g.add(node or s.node, mat, both(m) if sym else m) if m is not None and len(m.F) else None
    def part(s, cond, mat, r=.003, depth=.02, off=0., node=None, base=None, edge=True): s.add(mat, panel(base or s.full, s.F, cond, r, depth, off, edge=edge), node=node)
    def side(s, reg, sx=0): return lambda x, y, z: np.where((np.abs(x) > .55) & ((x*sx > 0) if sx else True), reg(z, y), -inf)
    def front(s, reg, sg=1): zc = (s.z1 - .95) if sg > 0 else (s.z0 + .95); return lambda x, y, z: np.where((z - zc)*sg > 0, reg(np.abs(x), y), -inf)
    def rayz(s, x, y, off=0., sg=1): x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float)); return ray(lambda *p: s.F(*p) + off, np.stack([x, y, np.full(x.shape, (s.z1 if sg > 0 else s.z0) + sg*.15)], -1), np.array([0, 0, -sg*1.]), 1.2, 160)
    def rayx(s, z, y, off=0., sx=1): z, y = np.broadcast_arrays(np.asarray(z, float), np.asarray(y, float)); return ray(lambda *p: s.F(*p) + off, np.stack([np.full(z.shape, sx*1.5), y, z], -1), np.array([-sx*1., 0, 0]), .8, 90)
    def shell(s, dep, h): return both(extract(lambda *p: s.F(*p) + dep, (0, s.yb - .05, s.z0 - .05), (s.hw + .05, s.H + .05, s.z1 + .05), h))
    def recess(s, cond, dep, mat, wall='black_trim'):
        Fo = lambda *p: s.F(*p) + dep; s.add(mat, panel(s.sh2, Fo, cond, edge=False, off=-(dep - .03) if dep != .03 else 0)); e = clip(s.full, cond, s.F)
        if len(e.F): e.N = normals(s.F, e.V); w = lip(e, e.N, .0005, dep, 1); w.N = -w.N; w.F = w.F[:, ::-1]; s.add(wall, w)
    def build(s):
        P, F = s.P, s.F; h = P.get('h', .030); s.full = both(extract(F, (0, s.yb - .05, s.z0 - .05), (s.hw + .05, s.H + .05, s.z1 + .05), h)); s.sh2 = s.shell(.03, h*1.3)
        yw0, yw1 = P['win']; band = s.side(region(fillet([(P['band'][0], yw0 - .05, .06), (P['band'][1], yw0 - .05, .06), (P['band'][1], yw1 + .05, .06), (P['band'][0], yw1 + .05, .06)], 6)))
        arches = [lambda x, y, z, a=a: np.where(np.abs(x) > .55, a[1] - np.hypot(z - a[0], y - P['axle_y']), -inf) for a in P.get('arches', [])]
        doors = [(n, z0, z1) for n, z0, z1 in P.get('doors', [])]; dy0, dy1 = P.get('dy', (.33, 2.48)); dreg = [s.side(rr(a, b, dy0, dy1, .05), -1) for _, a, b in doors]; dall = O_(*dreg) if dreg else None
        ends = []; ew = []
        for sg, e in ((1, P['front']), (-1, P['rear'])):
            if e['kind'] == 'gang': continue
            for k in ('screen', 'head', 'mask'):
                if k in e: c = s.front(region(e[k]), sg); ends.append(c); (ew.append((c, e, k, sg)))
            for k in ('lamp', 'lamp2'):
                if k in e: ends.append(s.front(region(e[k]), sg))
        low = lambda x, y, z: P.get('skirt', s.yb + .10) - y
        seams = [s.side(lambda z, y, q=q: np.minimum(.0035 - np.abs(z - q), 1.0 - y)) for q in P.get('seams', [])] + [s.side(lambda z, y: np.minimum(.003 - np.abs(y - P.get('seam_y', 1.0)), 9.))] + [lambda x, y, z: np.where((np.abs(x) > s.hw - .22), .004 - np.abs(y - (s.H - .20)), -inf)]
        opens = O_(band, dall, *ends, *arches) if (dall or ends or arches) else band
        gang = lambda x, y, z: np.maximum(np.where(P['front']['kind'] == 'gang', z - s.z1 + .035, -9.), np.where(P['rear']['kind'] == 'gang', s.z0 + .035 - z, -9.))
        s.part(A_(N_(opens, low, *seams, gang), ), 'paint', depth=.03); s.part(A_(low, N_(*arches, *([dall] if dall else []), gang) if True else None), 'black_trim', depth=.02)
        if 'stripe' in P: pass
        # dark backing with openings for everything transparent
        m = panel(s.sh2, lambda *p: F(*p) + .03, A_(N_(shr(band, .0), *([dall] if dall else []), *ends, *arches, gang)), edge=False); s.add('dark', m)
        # window band: frame in black gloss, individual panes
        panes = []; ps = P['panes']
        for a, b, sx in ps: panes.append((s.side(rr(a, b, yw0, yw1, .07), sx), sx))
        ap = O_(*[p for p, _ in panes]); s.part(A_(band, N_(ap, *([dall] if dall else []))), 'black_gloss', off=-.001, depth=.05)
        for p, _ in panes: s.part(shr(A_(p, N_(*([dall] if dall else [lambda x, y, z: np.full(np.shape(x), -9.)]))), .003), 'glass', r=.0015, depth=.006, off=-.003)
        for a, b, sx in ps:                                     # tilting top windows: thin bar
            if b - a < 1.0: continue
            for q in ((1, -1) if sx == 0 else (sx,)):
                if dall is not None and q < 0 and any(a < d1 and b > d0 for _, d0, d1 in doors): continue
                zz = np.linspace(a + .03, b - .03, 8); s.add('black_trim', sweep(s.rayx(zz, yw1 - .33, .002, q), rrect(.022, .010, .003), up=(0, 1, 0)))
        # doors: two leaves each
        for n, a, b in doors:
            mid = (a + b) / 2
            for nm, z0, z1 in ((n + 'F', mid + .004, b - .006), (n + 'B', a + .006, mid - .004)):
                zc, yc = (z0 + z1)/2, 1.3; nd = s.g.node('TDOOR_' + nm, tuple(s.rayx([zc], yc, 0, -1)[0]), s.node); leaf = s.side(rr(z0, z1, dy0 + .006, dy1 - .006, .03), -1); gl = s.side(rr(z0 + .065, z1 - .065, dy0 + .17, dy1 - .08, .05), -1)
                s.part(A_(leaf, N_(gl)), P.get('doormat', 'paint'), node=nd, depth=.04); s.part(shr(gl, .002), 'glass', node=nd, r=.0015, depth=.008, off=-.003); m = panel(s.sh2, lambda *p: F(*p) + .03, A_(leaf, N_(gl)), edge=False); m2 = Mesh(m.V, m.F[:, ::-1], -m.N); s.add('black_trim', m2, node=nd)
                yy = np.linspace(.95, 1.55, 6); ze = (z0 + .10) if nm[-1] == 'F' else (z1 - .10); p = s.rayx(ze, yy, .09, -1); s.add('chrome', tube(p, .014, 8), node=nd)
            p = s.rayx(np.linspace(a, b, 5), dy0 - .012, .0, -1); s.add('satin', sweep(p, rrect(.05, .012, .003), up=(0, 1, 0)))
        # ends
        for c, e, k, sg in ew:
            others = [q for q, _, kk, sgg in ew if sgg == sg and kk != k and k == 'mask']
            if k == 'screen': s.part(shr(c, .004), 'glass' if e.get('clear', True) else 'glass_dark', r=.002, depth=.006, off=-.003); m = panel(s.full, F, A_(c, lambda x, y, z, c=c: .05 - c(x, y, z)), edge=False, off=-.005); s.add('black_gloss', m)
            elif k == 'head': s.part(shr(c, .004), 'glass', r=.002, depth=.006, off=-.003)
            else: s.part(shr(A_(c, N_(*others, *[s.front(region(e[q]), sg) for q in ('lamp', 'lamp2') if q in e])) if others else c, .003), 'black_gloss', r=.002, depth=.03)
        for sg, e in ((1, P['front']), (-1, P['rear'])):
            if e['kind'] != 'gang': s.lamps(e, sg)
            else: s.bellows(sg)
        s.arches_(P); s.roof(P); s.interior(P, band, dall, ends, panes, doors, ew)
    def lamps(s, e, sg):
        for k in ('lamp', 'lamp2'):
            if k not in e: continue
            c = s.front(region(e[k]), sg); red = k == 'lamp2' or sg < 0; s.part(shr(c, .002), 'lens_red' if red else 'lens', r=.0015, depth=.008); s.recess(c, .06, 'black_trim', 'black_gloss')
        sy = lambda mat, m: s.add(mat, m, True)
        for (x, y, r) in e.get('mod', []):
            for q in (1, -1):
                p = s.rayz([q*x], y, .045, sg)[0]; R = rot('y', -90*sg); s.add('satin', lathe([(r*1.02, -.02), (r*1.1, .010), (r*1.2, .012), (r*1.24, -.03)], 24, sharp=30).xf(R, p)); s.add('light_head', lathe([(r, 0), (r*.8, .010), (r*.4, .017), (.0002, .019)], 24, sharp=60).xf(R, p))
        for mat, xs, ys in e.get('strips', []):
            t = np.linspace(0, 1, 16); x = np.interp(t, np.linspace(0, 1, len(xs)), xs); y = np.interp(t, np.linspace(0, 1, len(ys)), ys)
            for q in (1, -1): p = s.rayz(q*x, y, .022, sg); m = sweep(p, rrect(.018, .016, .004), up=(0, 1, 0) if abs(ys[0] - ys[-1]) < .12 else (1, 0, 0)); s.add('light_blink_' + ('l' if q > 0 else 'r') if mat == 'blink' else mat, m)
        if 'wipers' in e:
            for (x0, y0), (x1, y1) in e['wipers']:
                x = np.linspace(x0, x1, 16); y = np.linspace(y0, y1, 16); p = s.rayz(x, y, 0, sg); n = normals(s.F, p); s.add('black_trim', sweep(p + n*.035, rrect(.022, .012, .004), up=(0, 1, 0))); k = slice(5, 16); d = np.array([(y1 - y0), -(x1 - x0)]); xa = np.linspace(x1, x1, 2); q = np.linspace(-.42, .30, 14); u = np.array([x1 - x0, y1 - y0]); u = u/np.hypot(*u); pb = s.rayz(x1 + u[0]*q - .0, y1 + u[1]*q, 0, sg); nb = normals(s.F, pb); s.add('rubber', sweep(pb + nb*.014, rrect(.016, .022, .004), up=(0, 1, 0)))
        if 'plate' in e:
            px, y, W, Hh = e['plate']; uv = (0., .5059, .8213, .9375) if sg > 0 else (0., 0., 1., .4395); z = s.rayz([px], y, 0, sg)[0, 2] + sg*.022; xs = np.linspace(-W/2, W/2, 2) * sg; P_ = np.array([[[px + a, y + b, z] for b in (Hh/2, -Hh/2)] for a in xs]); m = patch(P_); m.UV = np.c_[uv[0] + m.UV[:, 0]*(uv[2] - uv[0]), uv[1] + m.UV[:, 1]*(uv[3] - uv[1])]
            if (m.N[:, 2]*sg).sum() < 0: m.F = m.F[:, ::-1]; m.N = -m.N
            s.add('plate', m); s.add('black_trim', solid(lambda X, Y, Z: rbox(X, Y, Z, (px, y, z - sg*.012), (W/2 + .012, Hh/2 + .012, .010), .004), (px - W/2 - .03, y - Hh/2 - .03, z - .05), (px + W/2 + .03, y + Hh/2 + .03, z + .05), .012))
        if 'dest' in e:                                        # matrix display behind the glass
            x0, y0, y1 = e['dest']; z = min(s.rayz([0], y1, 0, sg)[0, 2]*sg, s.rayz([x0], y1, 0, sg)[0, 2]*sg)*sg - sg*.05; m = patch(np.array([[[a*sg, b, z] for b in (y1, y0)] for a in (-x0, x0)]))
            if (m.N[:, 2]*sg).sum() < 0: m.F = m.F[:, ::-1]; m.N = -m.N
            s.add('display_dest', m); s.add('dark', solid(lambda X, Y, Z: rbox(X, Y, Z, (0, (y0+y1)/2, z - sg*.07), (x0 + .05, (y1-y0)/2 + .05, .06), .01), (-x0 - .1, y0 - .1, z - sg*.07 - .1), (x0 + .1, y1 + .1, z - sg*.07 + .1), .03))
    def bellows(s, sg):
        ze = s.z1 if sg > 0 else s.z0; n = 15; L = s.P['gap']; Z = ze - sg*.03 + sg*np.linspace(0, L + .05, n); hw, y0, y1 = s.hw - .13, .42, s.H - .28; prof = fillet([(-hw, y0, .12), (hw, y0, .12), (hw, y1, .22), (-hw, y1, .22)], 6); c = prof.mean(0); G = []
        for i, z in enumerate(Z): k = .035 if i % 2 else 0.; q = prof - c; d = q / np.linalg.norm(q, axis=1, keepdims=True); G.append(np.c_[c + q - d*k, np.full(len(q), z)])
        G = np.array(G); G = np.concatenate([G, G[:, :1]], 1); m = patch(G, False)
        V = np.repeat(m.V[m.F].reshape(-1, 3), 1, 0); f = np.arange(len(V)).reshape(-1, 3); fn = np.cross(V[f[:, 1]] - V[f[:, 0]], V[f[:, 2]] - V[f[:, 0]]); fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12; o = V[f].mean(1) - np.array([0, c[1], 0]); fl = (fn[:, 0]*o[:, 0] + fn[:, 1]*o[:, 1]) < 0; f[fl] = f[fl][:, ::-1]; fn[fl] *= -1
        a = Mesh(V, f, np.repeat(fn, 3, 0)); s.add('rubber', a); s.add('rubber', Mesh(V, f[:, ::-1], -np.repeat(fn, 3, 0)))
        ring = np.c_[prof*1.03 - c*.03, np.full(len(prof), ze - sg*.02)]; s.add('black_trim', sweep(ring, rrect(.10, .05, .01), closed=True, up=(0, 0, 1)))
        m = clip(s.full, lambda x, y, z: .036 - np.abs(z - ze), s.F); m.N = normals(s.F, m.V); s.add('black_trim', m)
    def arches_(s, P):
        for za, R in P.get('arches', []):
            a = np.linspace(-.35, np.pi + .35, 48); y, z = P['axle_y'] + R*np.sin(a), za + R*np.cos(a); ok = y > s.yb + .01
            for sx in (1, -1):
                p = s.rayx(z[ok], y[ok], .012, sx); s.add('black_trim', tube(p, .014, 8)); xi = np.linspace(.62, 1, 4)
                G = np.stack([np.stack([p[:, 0]*t, p[:, 1], p[:, 2]], -1) for t in xi]); m = patch(G, False); inn = np.stack([0*m.V[:, 0], P['axle_y'] - m.V[:, 1], za - m.V[:, 2]], 1)
                if (m.N*inn).sum() < 0: m.F = m.F[:, ::-1]; m.N = -m.N
                s.add('dark', m)
    def roof(s, P):
        for z, L, W, Hh in P.get('pods', []):
            s.add(P.get('podmat', 'interior_light'), solid(lambda x, y, zz: smax(rbox(x, y, zz, (0, s.H + Hh/2 - .05, z), (W/2, Hh/2, L/2), .07), (np.abs(x) - W/2 + .35*(y - s.H)), .05), (-W/2 - .05, s.H - .15, z - L/2 - .05), (W/2 + .05, s.H + Hh + .05, z + L/2 + .05), .035))
            for k in np.linspace(-L/2 + .25, L/2 - .25, max(2, int(L/.28))):
                for q in (1, -1): s.add('black_trim', solid(lambda x, y, zz: rbox(x, y, zz, (q*(W/2 - .06), s.H + Hh*.45, z + k), (.055, Hh*.20, .075), .01), (q*(W/2 - .06) - .09, s.H, z + k - .1), (q*(W/2 - .06) + .09, s.H + Hh, z + k + .1), .025))
    def interior(s, P, band, dall, ends, panes, doors, ew):
        dep = .07; Fi = lambda *p: s.F(*p) + dep; sh = s.shell(dep, .045); ap = O_(*[p for p, _ in panes]); scr = [c for c, e, k, sg in ew if k == 'head' or e.get('clear', True)]; wh = [lambda x, y, z, a=a: np.where(np.abs(x) > .58, a[1] + .025 - np.hypot(z - a[0], y - P['axle_y']), -inf) for a in P.get('arches', [])]; fy = P['floor']
        gang = lambda x, y, z: np.maximum(np.where(P['front']['kind'] == 'gang', np.minimum(z - s.z1 + .12, np.minimum(1.0 - np.abs(x), 2.9 - y)), -9.), np.where(P['rear']['kind'] == 'gang', np.minimum(s.z0 + .12 - z, np.minimum(1.0 - np.abs(x), 2.9 - y)), -9.))
        m = panel(sh, Fi, A_(N_(shr(ap, -.02), *([shr(dall, -.03)] if dall else []), *[shr(c, -.02) for c in scr], *wh, gang), lambda x, y, z: y - fy + .01), edge=False)
        for mat, q in split(Fi, m, [(lambda x, y, z: .95 - y, 'interior_metal'), (None, 'interior_light')]).items(): q.F = q.F[:, ::-1]; q.N = -q.N; s.add('interior_soft' if mat == 'interior_metal' else mat, q)
        s.add('interior_carpet', solid(lambda x, y, z: np.maximum.reduce([Fi(x, y + .0, z), np.abs(y - fy + .03) - .03, *[w(x, y, z) for w in wh]]), (-s.hw, fy - .1, s.z0), (s.hw, fy + .08, s.z1), .028))
        zz = np.linspace(s.z0 + .5, s.z1 - 1.6, 12)
        for q in (.42, -.42): s.add('interior_led', sweep(np.c_[np.full(12, q), np.full(12, s.H - .17), zz], rrect(.10, .02, .006), up=(0, 1, 0)))
        seat = s.seat()
        for (x, z, back, lift) in P['seats']: c = seat if back > 0 else seat.__class__ and {k: m.xf(rot('y', 180)) for k, m in seat.items()}; [s.add(k, m.moved((x, fy + lift, z))) for k, m in c.items()]
        for (x, z) in P['poles']: s.add('chrome', tube(np.array([[x, fy, z], [x, 1.2, z], [x, s.H - .12, z]]), .017, 10))
        for q in (.55, -.55): s.add('chrome', tube(np.c_[np.full(6, q), np.full(6, 2.05), np.linspace(s.z0 + .7, s.z1 - 2.0, 6)], .016, 8))
        for za, R in P.get('arches', []):
            for q in (1, -1): s.add('interior_soft', solid(lambda x, y, z: np.maximum(rbox(x, y, z, (q*(s.hw - .30), fy + .24, za), (.27, .36, R + .07), .04), R + .02 - np.hypot(z - za, y - P['axle_y'])), (q*(s.hw - .30) - .36, fy - .1, za - R - .12), (q*(s.hw - .30) + .36, fy + .6, za + R + .12), .05))
        if 'cab' in P:
            zc = P['cab']; hw = s.hw - .10; s.add('interior_dash', solid(lambda x, y, z: smax(smax(rbox(x, y, z, (.05, .86, zc + .55), (hw - .12, .30, .34), .08), s.F(x, y, z) + .10, .04), -(np.hypot(x - .55, (z - zc + .0)) - .36), .06), (-hw, .5, zc + .05), (hw, 1.25, zc + 1.0), .035))
            ring = np.linspace(0, 2*np.pi, 40, endpoint=False); R = rot('x', -62); s.add('interior_leather', tube(np.c_[.225*np.cos(ring), .225*np.sin(ring), 0*ring] @ R.T + np.array([.55, 1.16, zc + .12]), .014, 10, closed=True)) if P.get('wheelcab', True) else None
            s.add('interior_leather', solid(lambda x, y, z: smin(rbox(x, y, z, (.55, fy + .50, zc - .42), (.24, .07, .24), .05), smin(rbox(x, y, z, (.55, fy + .88, zc - .68), (.23, .36, .055), .05), rbox(x, y, z, (.55, fy + 1.36, zc - .70), (.13, .09, .05), .04), .03), .06), (.2, fy + .3, zc - .85), (.9, fy + 1.55, zc - .1), .03)); s.add('dark', solid(lambda x, y, z: rbox(x, y, z, (.55, fy + .22, zc - .42), (.14, .24, .16), .03), (.3, fy - .05, zc - .65), (.8, fy + .5, zc - .2), .04))
            s.add('interior_soft', solid(lambda x, y, z: np.maximum(np.maximum(np.abs(z - zc + .98) - .02, np.maximum(fy - y, y - 1.75)), np.maximum(-x - .02 + 0*x, Fi(x, y, z) + .02)), (-.1, fy - .05, zc - 1.1), (s.hw, 1.8, zc - .9), .02))
            s.g.node('A_SEAT' if s.node == 'BODY' else 'A_DRIVER', (.55, fy + .56, zc - .42), s.node)
    def seat(s):
        if hasattr(Section, '_seat'): return Section._seat
        f = solid(lambda x, y, z: smin(rbox(x, y, z, (0, .43, .02), (.205, .035, .20), .03), smax(rbox(x, y, z - .12*(y - .45), (0, .76, -.20), (.20, .33, .030), .028), -9., .01), .05), (-.26, .36, -.34), (.26, 1.14, .27), .028); b = solid(lambda x, y, z: rbox(x, y, z - .12*(y - .45), (0, .75, -.235), (.212, .35, .014), .012), (-.27, .36, -.40), (.27, 1.15, -.1), .03)
        leg = join([tube(np.array([[q, 0, -.02], [q, .2, -.02], [q, .41, -.02]]), .018, 8) for q in (-.14, .14)]); Section._seat = dict(interior_fabric=f, interior_soft=b, interior_metal=leg); return Section._seat

def glb():
    g = Glb(); g.mats = materials.table(RED); T = textures.OUT; g.tex = dict(tire_c=T+'tire_c.png', tire_n=T+'tire_n.png', plate=T+'plate_bus.png', fabric_n=T+'fabric_n.png', grain_n=T+'grain_n.png')
    g.mats['paint'] = materials.M(RED, 0, .36, cc=1.); g.mats['tire'] = materials.M((1, 1, 1), 0, .88, bt='tire_c', nt='tire_n'); g.mats['plate'] = materials.M((1, 1, 1), 0, .35, bt='plate'); g.mats['display_dest'] = materials.M((.01, .01, .01), 0, .3, em=(.8, .45, .1)); return g
fr = lambda *p: fillet(list(p), 8)
def mirror_arm(s, x, y, z, dz, big=1.):
    """hanging rear-view mirror on a bent arm"""
    for q in (1, -1):
        p = smooth_path([(q*x, y, z), (q*(x + .10), y + .06, z + dz*.7), (q*(x + .19), y - .03, z + dz), (q*(x + .20), y - .16, z + dz)], 16); s.add('black_trim', tube(p, .018, 10)); c = np.array([q*(x + .20), y - .36, z + dz]); s.add('black_gloss', solid(lambda X, Y, Z: rbox(X, Y, Z, c, (.115, .215, .055), .045), c - .26, c + .26, .018)); m = patch(np.array([[[c[0] + a, c[1] + b, c[2] - .0565] for b in (.17, -.17)] for a in (-.088, .088)]), False)
        if m.N[0, 2] > 0: m.F = m.F[:, ::-1]; m.N = -m.N
        s.add('mirror', m)

def pantograph(s, z0, top=5.55):
    """single-arm pantograph, raised to the contact wire"""
    H = s.H; T = lambda pts, r, m='satin': s.add(m, tube(np.array(pts, float), r, 10)); k = (top + H)/2 + .05
    for q in (.42, -.42): T([(q, H + .06, z0 - .55), (q, H + .06, z0), (q, H + .06, z0 + .55)], .03, 'black_trim'); [s.add('caliper', lathe([(.0001, 0), (.05, 0), (.05, .02), (.03, .03), (.05, .05), (.03, .07), (.05, .09), (.0001, .10)], 14).xf(rot('z', 90), (q, H - .04, z0 + d))) for d in (-.45, .45)]
    for d in (-.5, .5): T([(-.45, H + .08, z0 + d), (0, H + .08, z0 + d), (.45, H + .08, z0 + d)], .025, 'black_trim')
    knee = (0, k, z0 - 1.05); T([(0, H + .14, z0 + .45), (0, (H + .14 + k)/2, z0 - .3), knee], .042); T([(.06, H + .12, z0 + .15), (.05, (H + .12 + k)/2, z0 - .45), (.04, k - .12, z0 - 1.05)], .016)
    for q in (1, -1): T([(q*.03, k, z0 - 1.05), (q*.20, (k + top)/2, z0 - .45), (q*.36, top - .10, z0 + .12)], .022)
    T([(-.42, top - .10, z0 + .12), (0, top - .10, z0 + .12), (.42, top - .10, z0 + .12)], .018)
    for d in (-.14, .14):
        x = np.linspace(-.85, .85, 24); y = top - .02 - .22*np.clip((np.abs(x) - .58)/.27, 0, 1)**1.6; s.add('dark', sweep(np.c_[x, y, np.full(24, z0 + .12 + d)], rrect(.035, .022, .005), up=(0, 1, 0)))
    for q in (.38, -.38): T([(q, top - .05, z0 - .02), (q, top - .10, z0 + .12), (q, top - .05, z0 + .26)], .010)
def bus():
    g = glb(); g.node('BODY'); R = .478; A = .575
    front = dict(kind='nose', yk=1.05, cx2=.10, cx4=.17, rake=.02, rake2=.055, chin=.16, k=.13, screen=fr((-2, 1.02), (.85, 1.02, .1), (1.13, 1.12, .10), (1.13, 2.50, .10), (-2, 2.50)), head=fr((-2, 2.535), (1.10, 2.535, .05), (1.06, 2.86, .12), (-2, 2.90)), mask=None, lamp=fr((.70, .60, .04), (1.16, .64, .05), (1.19, .90, .05), (.95, .88, .05), (.66, .76, .04)), mod=[(.80, .695, .040), (.92, .725, .040)],
        strips=[('light_drl', (.70, .95, 1.14), (.765, .865, .885)), ('blink', (1.02, 1.14), (.72, .74))], wipers=[((.62, 1.00), (.30, 1.55)), ((-.42, 1.00), (-.72, 1.55))], plate=(0, .47, .30, .08), dest=(.92, 2.60, 2.82))
    front.pop('mask'); rear = dict(kind='nose', yk=1.2, cx2=.03, cx4=.10, rake=.0, rake2=.02, chin=.05, k=.10, screen=fr((-2, 1.62), (.92, 1.62, .08), (.92, 2.45, .10), (-2, 2.45)), clear=False, head=fr((-2, 2.56), (.60, 2.56, .04), (.60, 2.80, .04), (-2, 2.80)), dest=(.42, 2.61, 2.75), lamp=fr((1.02, .85, .03), (1.17, .85, .03), (1.17, 1.52, .03), (1.02, 1.52, .03)), strips=[('light_tail', (1.055, 1.055), (.90, 1.47)), ('light_brake', (1.10, 1.10), (1.16, 1.46)), ('blink', (1.10, 1.10), (.99, 1.12)), ('light_reverse', (1.10, 1.10), (.89, .95))], plate=(0, .80, .50, .11))
    doors = [('1', 3.66, 4.92), ('2', -.62, .66), ('3', -4.94, -3.68)]; zs = [(3.56, 1.98), (1.90, .74), (.66, -.62), (-.70, -2.12), (-2.20, -3.60), (-3.68, -4.94)]
    P = dict(hw=1.275, H=3.05, yb=.27, z0=-6., z1=6., tumble=.05, kr=.26, front=front, rear=rear, axle_y=R, arches=[(2.95, A), (-2.95, A)], win=(1.02, 2.50), band=(-5.55, 5.58), skirt=.36, seam_y=.93, seams=[-5.3, -2.15, -1.4, .9, 1.7, 5.15], floor=.36, doors=doors, dy=(.345, 2.52),
        panes=[(b, a, 0) for a, b in zs] + [(3.66, 4.95, 0), (-5.50, -5.02, 0), (5.02, 5.50, 0)], pods=[(1.6, 2.3, 1.75, .26), (-2.6, 3.2, 1.75, .30)], podmat='paint', cab=4.95,
        seats=[(q*x, z, 1, l) for q in (1, -1) for x in (.50, .97) for z, l in ((2.55, .28), (1.55, 0), (-1.75, 0), (-2.65, .28), (-3.35, .28)) if not (q < 0 and -.7 < z < .7)] + [(x, z, 1, 0) for x in (.5, .97) for z in (.80, .05)] + [(x, -5.35, 1, .25) for x in (-.9, -.45, 0, .45, .9)], poles=[(.30, 3.4), (-.45, 3.6), (-.45, .78), (-.45, -.74), (.30, -1.2), (-.45, -3.6), (.30, -3.9), (.30, 1.1)])
    s = Section(g, 'BODY', P); s.build(); mirror_arm(s, 1.06, 2.74, 5.66, .36)
    w = wheel(R, .29, .292, 3, 10, h=.008); R180 = np.diag([-1., 1, -1])
    for nm, sx, z in (('FL', 1, 2.95), ('FR', -1, 2.95), ('RL', 1, -2.95), ('RR', -1, -2.95)):
        c = (sx*1.08, R, z); g.node('HUB_'+nm, c); g.node('WHEEL_'+nm, c); [g.add('WHEEL_'+nm, k, (m if sx > 0 else m.xf(R180)).moved(c)) for k, m in w.items()]; ax_ = lathe([(.06, -.03), (.06, -.9), (.0001, -.9)][::-1], 12); g.add('HUB_'+nm, 'dark', (ax_ if sx > 0 else ax_.mirrored()).moved(c))
    return g
def tram():
    g = glb(); W2 = 1.2; HH = 3.45; GAP = .30; g.node('TRAM')
    nose = dict(kind='nose', yk=1.0, cx2=.24, cx4=.34, rake=.14, rake2=.16, chin=.35, k=.16, sl=.92, screen=fr((-2, 1.13), (.72, 1.13, .12), (1.01, 1.28, .12), (.93, 2.66, .16), (-2, 2.66)), head=fr((-2, 2.72), (.90, 2.72, .06), (.84, 2.98, .12), (-2, 3.02)), lamp=fr((.52, .80, .04), (.98, .88, .05), (1.02, 1.02, .04), (.80, 1.00, .05), (.50, .90, .03)), mod=[(.62, .868, .034), (.73, .892, .034)], strips=[('light_drl', (.54, .78, .98), (.905, .965, .990)), ('blink', (.84, .96), (.915, .935))], wipers=[((.12, 1.06), (.02, 1.72))], dest=(.66, 2.77, 2.93))
    tail = dict(kind='nose', yk=1.1, cx2=.14, cx4=.26, rake=.05, rake2=.07, chin=.25, k=.16, sl=.95, clear=True, screen=fr((-2, 1.25), (.70, 1.25, .10), (.98, 1.34, .12), (.94, 2.62, .15), (-2, 2.62)), head=fr((-2, 2.72), (.90, 2.72, .06), (.84, 2.98, .12), (-2, 3.02)), dest=(.66, 2.77, 2.93), lamp=fr((.62, .84, .04), (1.0, .88, .05), (1.02, 1.08, .04), (.62, 1.04, .04)), strips=[('light_tail', (.67, .97), (.995, 1.035)), ('light_brake', (.67, .84), (.90, .915)), ('blink', (.88, .97), (.925, .935))])
    gang = dict(kind='gang'); c0 = 15.75
    def sec(nm, centre, half, front, rear, doors, panes, seats, poles, bog, pods, band, cab=None):
        g.node(nm, (0, 0, c0 - centre), 'TRAM'); o = np.array([0, 0, c0 - centre]); gl = Glb(); gl.node(nm)
        P = dict(hw=W2, H=HH, yb=.13, z0=-half + (GAP if rear is gang else 0), z1=half - (GAP if front is gang else 0), gap=GAP, tumble=.09, kr=.30, front=front, rear=rear, win=(1.02, 2.58), band=band, skirt=.20, seam_y=.92, seams=[bog - 1.55, bog + 1.55], floor=.36, doors=doors, dy=(.30, 2.60), axle_y=.3, arches=[], panes=panes, pods=pods, podmat='satin', seats=seats, poles=poles, wheelcab=False)
        if cab: P['cab'] = cab
        s = Section(gl, nm, P); s.build()
        if nm == 'CAR_B': pantograph(s, 2.75)
        if nm == 'CAR_A': mirror_arm(s, .95, 2.30, 4.75, .25)
        w = lathe([(.12, .06), (.20, .05), (.255, .055), (.262, .065), (.30, .06), (.302, .0), (.300, -.045), (.325, -.055), (.325, -.075), (.25, -.08), (.12, -.06)][::-1], 48, sharp=30)
        for i, dz in enumerate((.9, -.9)):
            for q, sd in ((1, 'L'), (-1, 'R')): n = gl.node(f'WHEEL_{nm[-1]}{i+1}{sd}', (q*.50, .30, bog + dz), nm); gl.add(n, 'disc', (w if q > 0 else w.mirrored()).moved((q*.50, .30, bog + dz)))
        gl.add(nm, 'dark', solid(lambda x, y, z: rbox(x, y, z, (0, .34, bog), (.40, .12, 1.25), .05), (-.5, .15, bog - 1.35), (.5, .5, bog + 1.35), .05))
        for n, d in gl.nodes.items():
            if n != nm: g.node(n, d['pivot'] + o, nm, d['quat'], d['extras'])
        for n, mt, m in gl.parts: g.add(n, mt, m.moved(o))
    sts = lambda zs, xs=(.42, .88), l=0.: [(q*x, z, 1, l) for q in (1, -1) for x in xs for z in zs]
    sec('CAR_A', 5.6, 5.6, nose, gang, [('1', 1.02 - .0, 2.32 - .0 - .0)][:0] + [('1', -1.0, .32), ('2', -4.2, -2.88)], [(2.30, 3.95, 0), (.42, 2.20, 0), (-1.08, .32, 0), (-2.78, -1.18, 0), (-4.2, -2.88, 0), (-5.22, -4.30, 0)], [(x, z, 1, .22) for x in (.42, .88, -.42, -.88) for z in (2.6, 1.8, .95)] + [(x, z, 1, 0) for x in (.42, .88) for z in (-.2, -1.0, -1.8, -2.6, -3.5)] + [(x, -1.9, 1, 0) for x in (-.42, -.88)], [(-.3, .45), (-.3, -1.1), (-.3, -2.75), (-.3, -4.3), (.2, .4), (.2, -4.2)], 2.7, [(1.5, 3.2, 1.7, .28), (-2.9, 2.4, 1.7, .24)], (-5.26, 4.02), cab=3.95)
    sec('CAR_B', 15.75, 4.55, gang, gang, [('3', 1.85, 3.17), ('4', -3.17, -1.85)], [(3.27, 4.18, 0), (1.85, 3.17, 0), (.05, 1.75, 0), (-1.75, -.05, 0), (-3.17, -1.85, 0), (-4.18, -3.27, 0)], [(x, z, 1, .22) for x in (.42, .88, -.42, -.88) for z in (1.1, .3, -.5, -1.3)] + [(x, z, 1, 0) for x in (.42, .88) for z in (3.1, 2.2, -2.3, -3.2)], [(-.3, 1.75), (-.3, 3.27), (-.3, -1.75), (-.3, -3.27)], 0., [(-1.6, 3.6, 1.7, .30)], (-4.20, 4.20))
    sec('CAR_C', 25.9, 5.6, gang, tail, [('5', 2.88, 4.2), ('6', -.32, 1.0)], [(4.30, 5.22, 0), (2.88, 4.2, 0), (1.18, 2.78, 0), (-.32, 1.08, 0), (-2.20, -.42, 0), (-4.25, -2.30, 0)], [(x, z, 1, .22) for x in (.42, .88, -.42, -.88) for z in (-.95, -1.8, -2.6, -3.5)] + [(x, z, 1, 0) for x in (.42, .88) for z in (.3, 1.1, 1.9, 2.7, 3.6)] + [(x, 2.0, 1, 0) for x in (-.42, -.88)], [(-.3, -.45), (-.3, 1.1), (-.3, 2.75), (-.3, 4.3)], -2.7, [(-1.5, 3.2, 1.7, .28), (2.9, 2.4, 1.7, .24)], (-4.32, 5.26))
    return g
if __name__ == '__main__':
    for n in sys.argv[1].split(','): t = time.time(); g = dict(bus=bus, tram=tram)[n](); g.save(OUT + n + '_raw.glb'); print(n, g.tris(), 'tris raw', round(time.time() - t, 1), 's')
