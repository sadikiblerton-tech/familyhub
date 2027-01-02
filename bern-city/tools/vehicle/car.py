"""Builds a complete car (body panels, lamps, trim, cabin, wheels) from a Body field and a design dict."""
import numpy as np
from surf import *
from prims import *
from body import Body
from glb import Glb
import materials, textures

inf = 9.
class Car:
    def __init__(s, D):
        s.D = D; s.B = B = Body(**D['body']); s.F = B; s.g = Glb(); s.g.mats = materials.table(D.get('paint', materials.PAINT)); s.q = D.get('q', 1.)
        T = textures.OUT; s.g.tex = dict(tire_c=T+'tire_c.png', tire_n=T+'tire_n.png', plate=T+D.get('plate', 'plate')+'.png', fabric_n=T+'fabric_n.png', grain_n=T+'grain_n.png')
        s.g.mats['tire'] = materials.M((1, 1, 1), 0, .88, bt='tire_c', nt='tire_n'); s.g.mats['plate'] = materials.M((1, 1, 1), 0, .35, bt='plate')
        s.reg = {k: region(v) for k, v in D['side'].items()}; s.freg = {k: region(v) for k, v in D['front'].items()}; s.rreg = {k: region(v) for k, v in D['rear'].items()}; s.treg = {k: region(v) for k, v in D['plan'].items()}
        s.nodes()
    def nodes(s):
        D, B, g = s.D, s.B, s.g; g.node('BODY')
        hz = D['hinge']
        for nm, sx in (('L', 1), ('R', -1)):
            g.node('DOOR_F'+nm, (sx*hz['F'][0], hz['F'][1], hz['F'][2]), 'BODY')
            if 'R' in hz: g.node('DOOR_R'+nm, (sx*hz['R'][0], hz['R'][1], hz['R'][2]), 'BODY')
        g.node('TRUNK', hz['T'], 'BODY'); g.node('HOOD', hz['H'], 'BODY')
        for nm, sx, z in (('FL', 1, B.zf), ('FR', -1, B.zf), ('RL', 1, B.zr), ('RR', -1, B.zr)):
            g.node('HUB_'+nm, (sx*D['track'], B.R, z)); g.node('WHEEL_'+nm, (sx*D['track'], B.R, z))
    # ---- helpers
    def surf(s, x, y, z, off=0.): return (lambda *p: s.F(*p) + off)
    def corner(s, sgn): return s.D['lampc'][0 if sgn > 0 else 1]
    def arc(s, x, z, front=True):
        """unrolled horizontal coordinate around the front/rear corner: 0 at ax=c, grows outwards to the side"""
        cx, cz, rho = s.corner(1 if front else -1); ax = np.abs(x); dz = (z - cz) * (1 if front else -1)
        a = np.arctan2(np.maximum(ax - cx, 0), np.maximum(dz, 1e-4)); a = np.where(dz <= 0, np.pi/2 - np.clip(dz, -3, 0) / rho, a); return np.where(ax < cx, ax - cx, rho * a)
    def arcpt(s, w, y, off=0., front=True):
        """point on F=-off for unrolled coordinate w"""
        cx, cz, rho = s.corner(1 if front else -1); w, y = np.broadcast_arrays(np.asarray(w, float), np.asarray(y, float)); sg = 1 if front else -1
        a = np.clip(w / rho, 0, np.pi/2); past = np.maximum(w - rho*np.pi/2, 0)
        O = np.stack([np.where(w < 0, cx + w, cx), y, cz - sg*past], -1); D = np.stack([np.where(w < 0, 0, np.sin(a)), 0*y, sg*np.cos(a)], -1)
        return ray(lambda *p: s.F(*p) + off, O + D * 1.3, -D.reshape(-1, 3), 1.3, 110)
    def sidept(s, z, y, off=0.): z, y = np.broadcast_arrays(z, y); return ray(lambda *p: s.F(*p) + off, np.stack([np.full(np.shape(z), 1.2), y, z], -1), np.array([-1., 0, 0]), 1.1, 90)
    def add(s, node, mat, m, both_=False):
        if m is None: return
        s.g.add(node, mat, both(m) if both_ else m)
    def part(s, base, cond, node, mat, r=.0022, depth=.014, off=0., edge=True):
        if mat != 'paint' or not edge: m = panel(base, s.F, cond, r, depth, off, edge=edge); s.add(node, mat, m); return m
        # painted panels: the wall inside the shut line is a separate material so that the gap can be darkened while closed
        m = clip(base, lambda x, y, z: cond(x, y, z) - r, s.F); m.N = normals(s.F, m.V) if len(m.V) else np.zeros((0, 3))
        if not len(m.F): return m
        if off: m.V = m.V + m.N * off
        s.add(node, mat, join([m, lip(m, m.N, r, 0, 3, wall=False)])); s.add(node, 'jamb', lip(m, m.N, r, depth, 3, only_wall=True)); return m

    def build(s):
        D, B, F = s.D, s.B, s.F; h = D.get('h', .012); zm = B.zf
        half = extract(F, (0, .1, D['ext'][0]), (1.02, D['ext'][2], D['ext'][1]), h); full = both(half); s.full = full
        R, FR, RR, PL = s.reg, s.freg, s.rreg, s.treg
        arch = lambda x, y, z: np.where(np.abs(x) > .5, np.minimum(np.hypot(z - B.zf, y - B.yw), np.hypot(z - B.zr, y - B.yw)) - B.arch, inf)
        s.arch = arch
        side = lambda k: memo(lambda x, y, z: np.where(np.abs(x) > .42, R[k](z, y), -inf))
        sd = {k: side(k) for k in R}
        frontz = lambda f: memo(lambda x, y, z: np.where(z > D['split'][1], f(x, y, z), -inf)); rearz = lambda f: memo(lambda x, y, z: np.where(z < D['split'][0], f(x, y, z), -inf))
        hoodd = frontz(lambda x, y, z: np.minimum(PL['hood'](np.abs(x), z), (y - D['hoodcut'](np.abs(x)))*.9)); hoodd_ = hoodd
        wsd = memo(lambda x, y, z: np.where((z > D['split'][2]) & (y > D['cowl_y']), FR['ws'](np.abs(x), y), -inf))
        cowl = memo(lambda x, y, z: np.where((z > D['split'][2]) & (y > D['cowl_y'] - .12), np.minimum(PL['cowl'](np.abs(x), z), FR['ws_bottom'](np.abs(x), y)), -inf))
        tg = rearz(lambda x, y, z: np.minimum(RR['tailgate'](np.abs(x), y), D['tg_z'] - z)); rg = rearz(lambda x, y, z: RR['glass'](np.abs(x), y))
        hl = frontz(lambda x, y, z: FR['lamp'](s.arc(x, z), y)); tl = rearz(lambda x, y, z: RR['lamp'](s.arc(x, z, False), y))
        gr = frontz(lambda x, y, z: np.where(np.abs(x) < .78, FR['grille'](np.abs(x), y), -inf)); itk = frontz(lambda x, y, z: np.where(y < .6, FR['intake'](np.abs(x), y), -inf)); vent = frontz(lambda x, y, z: FR['vent'](s.arc(x, z), y)) if 'vent' in FR else None
        pr = rearz(lambda x, y, z: np.where(y < 1.2, RR['platebay'](np.abs(x), y), -inf)) if 'platebay' in RR else None
        fl = memo(lambda x, y, z: np.where(x * D['fuel_side'] > .5, R['fuel'](z, y), -inf))
        low = lambda x, y, z: s.D['low'](z) - y                                 # black lower trim
        sun = memo(lambda x, y, z: np.where(y > 1.25, PL['pano'](np.abs(x), z), -inf)) if 'pano' in PL else None
        clad = D.get('clad', 0.); low0 = low; low = (lambda x, y, z: np.maximum(low0(x, y, z), np.where((np.abs(x) > .6) & (y < .95), clad - arch(x, y, z), -9.))) if clad else low0
        rfix = D.get('rear_fixed'); grooves = [region(D['slide'])] if 'slide' in D else []; dlo = sd['dlo']; doors = ['doorF'] + (['doorR'] if 'doorR' in R else []); G = .002
        N_ = lambda *a: (lambda x, y, z: np.minimum.reduce([-f(x, y, z) for f in a if f is not None]))
        A_ = lambda *a: (lambda x, y, z: np.minimum.reduce([f(x, y, z) for f in a if f is not None]))
        shr = lambda f, e: (lambda x, y, z: f(x, y, z) - e)
        # ---- exterior panels
        front_open = [hl, gr, itk, vent]
        groove = (lambda x, y, z: np.minimum.reduce([np.where(np.abs(x) > .7, np.abs(q(z, y)) - .0035, 9.) for q in grooves])) if grooves else None
        bodyc = A_(groove, N_(rg if rfix else None, *[sd[k] for k in doors], hoodd, wsd, cowl, tg, hl, gr, itk, vent, tl, fl, dlo, low, sun), arch); bl = D.get('belt', 1.); wall = lambda V: np.where(np.abs(dlo(*V.T)) < .012, .004, .034 + .044*step(bl + .03, bl - .05, V[:, 1])); s.part(full, shr(bodyc, G), 'BODY', 'paint', depth=.05 if not D.get('interior', True) else wall)
        s.part(full, shr(A_(low, arch, N_(itk, vent, hl, tl, hoodd, tg, *[sd[k] for k in doors])), .0005), 'BODY', 'black_trim', depth=.02)
        s.part(full, shr(A_(hoodd, N_(hl, gr, cowl)), G), 'HOOD', 'paint', depth=.022)
        s.part(full, shr(A_(tg, N_(rg, tl, pr)), G), 'TRUNK', 'paint', depth=.03)
        for k in doors:
            for nm, sx in (('L', 1), ('R', -1)):
                node = ('DOOR_F' if k == 'doorF' else 'DOOR_R') + nm; sidec = lambda x, y, z, sx=sx: np.where(x*sx > .3, inf, -inf)
                s.part(full, shr(A_(sd[k], N_(dlo, low if clad else None), sidec), G), node, 'paint', depth=wall)
                if clad: s.part(full, shr(A_(sd[k], low, sidec), G), node, 'black_trim', depth=.03)
        # the black frame keeps an even width all around: measured square to the edge of the opening, not straight down
        for k in [q for q in sd if q.startswith('g_')]: sd[k] = (lambda f: memo(lambda x, y, z: np.minimum(f(x, y, z), dlo(x, y, z) - .0165)))(sd[k])
        # glazing: black frame flush with the body, glass slightly recessed
        glasses = [k for k in R if k.startswith('g_')]
        for k in glasses:
            own = {'F': 'DOOR_F', 'R': 'DOOR_R', 'Q': None}[k[2]]
            for nm, sx in (('L', 1), ('R', -1)):
                sidec = lambda x, y, z, sx=sx: np.where(x*sx > .3, inf, -inf); s.part(full, shr(A_(sd[k], sidec), .001), own + nm if own else 'BODY', D.get('gmat', {}).get(k, 'glass'), r=.001, depth=.004, off=-.0045)
        for k in doors + [None]:
            for nm, sx in (('L', 1), ('R', -1)):
                sidec = lambda x, y, z, sx=sx: np.where(x*sx > .3, inf, -inf); reg = sd[k] if k else N_(*[sd[d] for d in doors])
                s.part(full, shr(A_(dlo, reg, N_(*[sd[q] for q in glasses]), sidec), G if k else .0008), (('DOOR_F' if k == 'doorF' else 'DOOR_R') + nm) if k else 'BODY', 'black_gloss', r=.0015, depth=.03, off=-.0012)
        s.part(full, shr(wsd, .003), 'BODY', 'glass', off=-.002, edge=False); s.part(full, shr(A_(cowl, N_(hoodd, wsd)), .002), 'BODY', 'black_trim', depth=.03, off=-.006)
        rgc = rg if rfix else A_(tg, rg); rgn = 'BODY' if rfix else 'TRUNK'; s.part(full, shr(rgc, .0015), rgn, 'glass_dark' if D.get('privacy') else 'glass', off=-.002, edge=False)
        # black ceramic frit band behind the glass edges
        for c, n in ((wsd, 'BODY'), (rgc, rgn)):
            m = panel(full, F, A_(shr(c, .003), lambda x, y, z, c=c: (.032 if c is wsd else .058) - c(x, y, z)), edge=False, off=-.0055); s.add(n, 'black_gloss', m); q = Mesh(m.V - m.N*.003, m.F[:, ::-1], -m.N); s.add(n, 'black_trim', q)
            e = clip(full, shr(c, .002), F); e.N = normals(F, e.V); w = lip(e, e.N, .0005, .040, 1); w.N = -w.N; w.F = w.F[:, ::-1]; s.add(n, 'black_trim', w)      # reveal between glass and pillar trim
        if 'pano' in PL and sun: s.part(full, shr(sun, .002), 'BODY', 'black_gloss', r=.0015, depth=.012, off=-.001)
        s.part(full, shr(fl, .0015), 'BODY', 'paint', depth=.012)
        # ---- front: recessed bezels, slats, lamps
        def recess(cond, dep, mat, node='BODY', wall='black_trim', gap=.0015):
            Fo = lambda *p: F(*p) + dep; b = panel(s.shell(dep, h*1.3), Fo, cond, edge=False); s.add(node, mat, b)
            e = clip(full, shr(cond, 0.), F); 
            if len(e.F): e.N = normals(F, e.V); w = lip(e, e.N, .0005, dep, 1); w.N = -w.N; w.F = w.F[:, ::-1]; s.add(node, wall, w)
        s.recess = recess
        recess(gr, .045, 'dark', wall='black_gloss'); recess(itk, .075, 'dark')
        if vent: recess(vent, .05, 'black_trim')
        s.grilles(); s.headlamp(full, hl, recess); s.taillamp(full, tl, tg, recess, A_, N_, shr)
        if pr: recess(pr, .014, 'paint', node='TRUNK' if D.get('plate_on_trunk', True) else 'BODY', wall='paint')
        s.details(); s.liner(full, A_, N_, shr, sd, doors, arch, wsd, tg, rg, dlo, hl, tl, gr, itk, vent, hoodd); s.wheels()
        if D.get('interior', True): s.cabin(sd, doors, glasses, wsd, tg, rg, A_, N_, shr)
        return s.g
    _sh = None
    def shell(s, dep, h):
        """cached offset surface F=-dep (full car)"""
        s._sh = s._sh or {}; k = round(dep, 4)
        if k not in s._sh: s._sh[k] = both(extract(lambda *p: s.F(*p) + dep, (0, .1, s.D['ext'][0]), (1.02, s.D['ext'][2], s.D['ext'][1]), h))
        return s._sh[k]
    def grilles(s):
        D = s.D
        def slats(key, ys, prof, off, mat):
            P = D['front'][key]
            for y in ys:
                # horizontal extent of the region at this height
                xs = np.linspace(0, .85, 400); ins = s.freg[key](xs, np.full(400, y)) > .004
                if not ins.any(): continue
                xa, xb = xs[ins].min(), xs[ins].max(); x = np.linspace(-xb, xb, 41) if xa < .01 else np.linspace(xa, xb, 21)
                O = np.stack([x, np.full_like(x, y), np.full_like(x, s.D['ext'][1])], -1); p = ray(lambda *q: s.F(*q) + off, O, np.array([0, 0, -1.]), .9, 120); m = sweep(p, prof, up=(0, 1, 0)); s.add('BODY', mat, m, xa >= .01)
        slats('grille', D['gr_y'], rrect(.022, .0045, .002), .020, 'satin'); slats('intake', D['it_y'], rrect(.03, .010, .004), .035, 'black_trim')
        for x in np.arange(-.48, .49, .12):
            y = np.array([a for a in np.linspace(.2, .6, 60) if s.freg['intake'](np.array([abs(x)]), np.array([a]))[0] > .002])
            if len(y) < 4: continue
            y = np.linspace(y[0], y[-1], 8); p = ray(lambda *q: s.F(*q) + .045, np.stack([np.full(8, x), y, np.full(8, s.D['ext'][1])], -1), np.array([0, 0, -1.]), .9, 120); s.add('BODY', 'black_trim', sweep(p, rrect(.02, .007, .003), up=(1, 0, 0)))
    def headlamp(s, full, hl, recess):
        D = s.D; s.part(full, lambda *p: hl(*p) - .0015, 'BODY', 'lens', r=.001, depth=.006); recess(hl, .07, 'black_trim', wall='black_gloss')
        L = D['hl']; w = np.linspace(*L['drl_w'], 40); y = L['drl_y'](w); p = s.arcpt(w, y, .016); m = sweep(p, rrect(.010, .0075, .003), up=(0, 1, 0)); s.add('BODY', 'light_drl', m, True)
        if 'drl2' in L: w = np.linspace(*L['drl2'][0], 12); s.add('BODY', 'light_drl', sweep(s.arcpt(w, L['drl2'][1](w), .016), rrect(.010, .0075, .003), up=(0, 1, 0)), True)
        w = np.linspace(*L['bl_w'], 30); m = sweep(s.arcpt(w, L['bl_y'](w), .020), rrect(.012, .009, .003), up=(0, 1, 0)); s.g.add('BODY', 'light_blink_l', m); s.g.add('BODY', 'light_blink_r', m.mirrored())
        p = s.arcpt(w, L['bl_y'](w) - .010, .030); s.add('BODY', 'satin', sweep(p, rrect(.04, .003, .001), up=(0, 1, 0)), True)
        for (wm, ym, r) in L['mod']:                       # LED projector modules: bezel, reflector ring, lens
            c = s.arcpt(np.array([wm]), np.array([ym]), .045)[0]; 
            s.add('BODY', 'satin', lathe([(r*1.02, -.02), (r*1.12, .012), (r*1.22, .014), (r*1.24, .008), (r*1.24, -.03)], 28, sharp=30).xf(rot('y', -90), c), True)
            s.add('BODY', 'light_head', lathe([(r*1.0, .0), (r*.9, .0075), (r*.7, .013), (r*.4, .018), (.0002, .0195)], 28, sharp=60).xf(rot('y', -90), c), True)
            hx = solid(lambda x, y, z: smax(smax(np.abs(x - c[0]) - r*1.75, np.abs(y - c[1]) - r*1.30, .012), np.maximum(z - c[2] - .006, c[2] - .05 - z), .006), c - .08, c + .08, .006); s.add('BODY', 'black_gloss', hx, True)
    def taillamp(s, full, tl, tg, recess, A_, N_, shr):
        D = s.D
        s.part(full, shr(A_(tl, N_(tg)), .0015), 'BODY', 'lens_red', r=.001, depth=.006); s.part(full, shr(A_(tl, tg), .002), 'TRUNK', 'lens_red', r=.001, depth=.006)
        recess(A_(tl, N_(tg)), .05, 'black_trim', wall='black_gloss'); recess(A_(tl, tg), .05, 'black_trim', 'TRUNK', wall='black_gloss')
        L = D['tl']
        def strip(w0, w1, yf, mat, prof, off=.016, n=36, node=None):
            """split at the tailgate cut so each half moves with its panel"""
            w = np.linspace(w0, w1, n); p = s.arcpt(w, yf(w), off, False); tin = tg(*p.T) > .004; tout = tg(*p.T) < -.004
            for msk, nd in ((tin, 'TRUNK'), (tout, 'BODY')):
                if msk.sum() > 1:
                    m = sweep(p[msk], prof, up=(0, 1, 0)) ; 
                    if mat == 'blink': s.g.add(nd, 'light_blink_l', m); s.g.add(nd, 'light_blink_r', m.mirrored())
                    else: s.add(nd, mat, m, True)
        P = rrect(.008, .007, .003)
        for a, b, yf in L['tail']: strip(a, b, yf, 'light_tail', P)
        for a, b, yf in L['brake']: strip(a, b, yf, 'light_brake', rrect(.010, .016, .004), .022)
        for a, b, yf in L['blink']: strip(a, b, yf, 'blink', rrect(.010, .010, .003), .022)
        for a, b, yf in L['rev']: strip(a, b, yf, 'light_reverse', rrect(.010, .010, .003), .022, 12)
        # fine vertical optics inside the lamp give depth under the lens
        a, b = L['fin']; w = np.arange(a, b, .011)
        for wi in w:
            ys = np.linspace(.3, 1.3, 400); ins = s.rreg['lamp'](np.full(400, wi), ys) > .006
            if ins.sum() < 4: continue
            y = np.linspace(ys[ins].min(), ys[ins].max(), 4); p = s.arcpt(np.full(4, wi), y, .036, False); nd = 'TRUNK' if tg(*p.mean(0)[:, None])[0] > 0 else 'BODY'; s.add(nd, 'reflector', sweep(p, rrect(.006, .002, .0008, 1), up=(1, 0, 0) if wi < .25 else (0, 0, 1), caps=False), True)
    def liner(s, full, A_, N_, shr, sd, doors, arch, wsd, tg, rg, dlo, hl, tl, gr, itk, vent, hoodd):
        """dark backing under the skin (blocks light through shut lines), wheel houses, underfloor"""
        D, B, F = s.D, s.B, s.F; dep = .028; Fo = lambda *p: F(*p) + dep; b = s.shell(dep, .03)
        opens = [shr(c, -.006) for c in (wsd, rg, dlo, hl, tl, gr, itk, vent) if c]; c = A_(N_(*opens, *[shr(sd[k], .012) for k in doors], shr(tg, .012)), lambda *p: arch(*p) - .025); m = panel(b, Fo, c, edge=False); s.add('BODY', 'dark', m)
        # inner faces of pillars and window frames (seen from the cabin; the outer skin is single sided)
        if D.get('interior', True):
            gl = [sd[k] for k in s.reg if k.startswith('g_')]; yb = D.get('belt', 1.0) - .03; keep = A_(lambda x, y, z: y - yb, N_(*[shr(q, .007) for q in gl], shr(wsd, .016), shr(rg, .010)))
            bf = s.shell(dep, .012)      # fine grid: the coarse backing shell left a ragged, dashed edge along the A-pillar
            def back(cond, node): q = panel(bf, Fo, cond, edge=False); q.F = q.F[:, ::-1]; q.N = -q.N; s.add(node, 'interior_soft', q)
            back(A_(keep, N_(*[sd[k] for k in doors], tg)), 'BODY'); back(A_(keep, tg), 'TRUNK')
            for k in doors:
                for nm, sx in (('L', 1), ('R', -1)): back(A_(keep, shr(sd[k], -.016), lambda x, y, z, sx=sx: np.where(x*sx > .3, inf, -inf)), ('DOOR_F' if k == 'doorF' else 'DOOR_R') + nm)
        # front opening backs
        for zc in (B.zf, B.zr):
            r = B.arch + .022; a = np.linspace(-.25, np.pi + .25, 30); xs = np.linspace(.60, .875, 5)
            P = np.stack([np.stack([np.minimum(np.full(30, x), ray_x(F, B.yw + r*np.sin(a), zc + r*np.cos(a)) - .004), B.yw + r*np.sin(a), zc + r*np.cos(a)], -1) for x in xs]); m = patch(P, False); inward = np.stack([0*m.V[:, 0], B.yw - m.V[:, 1], zc - m.V[:, 2]], 1)
            if (m.N * inward).sum() < 0: m.F = m.F[:, ::-1]; m.N = -m.N
            s.add('BODY', 'dark', m, True)
            pts = np.stack([np.full(31, .60), np.r_[B.yw + r*np.sin(a), B.yw], np.r_[zc + r*np.cos(a), zc]], -1); f = np.array([(i, i+1, 30) for i in range(29)]); m = Mesh(pts, f, np.tile([1., 0, 0], (31, 1)))
            if (facet_normals(m) * m.N).sum() < 0: m.F = m.F[:, ::-1]
            s.add('BODY', 'dark', m, True)
            # rolled inner arch edge
            a = np.linspace(0., np.pi, 48) if 0 else np.linspace(-.35, np.pi + .35, 60); y, z = B.yw + (B.arch + .003)*np.sin(a), zc + (B.arch + .003)*np.cos(a); ok = (y > np.maximum(.19, D['low'](z) - .05)); p = s.sidept(z[ok], y[ok], .010); s.add('BODY', 'black_trim', tube(p, .006, 8), True)
    def details(s):
        D, F, B = s.D, s.F, s.B
        # mirrors
        mz, my, mx = D['mirror']; sc = D.get('mirror_s', 1.)
        for nm, sx in (('L', 1), ('R', -1)):
            base = s.sidept(np.array([mz + .035]), np.array([my - .045]))[0]; n = 'MIRROR_' + nm; c = np.array([base[0] + mx, my + .035, mz]); piv = np.array([base[0] + .02, my, mz + .03]); s.g.node(n, piv * [sx, 1, 1], 'DOOR_F' + nm)
            def FM(x, y, z):
                X, Y, Z = (x - c[0]) / sc, (y - c[1]) / sc, (z - c[2]) / sc
                f = rbox(X + .25*Y*np.clip(X, 0, 1), Y - .10*X, Z - .016 + 1.5*np.maximum(X + .03, 0)**2 + 1.6*np.maximum(Y, -.02)**2, (0, 0, .0), (.112, .066 - .10*np.clip(X, 0, .12)*.9, .052), .050); f = smax(f, -(Z + .030), .006); f = smax(f, (X*.35 - Y - .078), .02); return f * sc
            fld = lambda x, y, z: smin(FM(x, y, z), cap(x, y, z, (base[0] - .03, my - .045, mz + .035), (c[0] - .06*sc, my + .0, mz + .012), .017), .03)
            m = solid(fld, c - [.22, .14, .12], c + [.16, .13, .13], .007)
            pr = split(fld, m, [(lambda x, y, z: np.minimum(.016 - (z - c[2] + .030*sc) , .05), 'black_trim'), (lambda x, y, z: (c[1] - .030*sc) - y, 'black_gloss'), (None, 'paint')])
            glass = patch(np.array([[[c[0] + a*.098*sc, c[1] - .002 + b*.060*sc + .006*a*sc, c[2] - .0315*sc] for b in np.linspace(-1, 1, 9)] for a in np.linspace(-1, 1, 9)]) , True)
            e = region(fillet([(-.098*sc, -.060*sc, .03*sc), (.098*sc, -.055*sc, .035*sc), (.098*sc, .062*sc, .04*sc), (-.098*sc, .060*sc, .03*sc)])); glass = clip(glass_grid(c, sc), lambda x, y, z: e(x - c[0], y - c[1])); glass.N = np.tile([0, 0, -1.], (len(glass.V), 1)); glass.UV = np.c_[(glass.V[:, 0] - c[0]) / (.2*sc) + .5, (glass.V[:, 1] - c[1]) / (.13*sc) + .5]
            if (facet_normals(glass) * glass.N).sum() < 0: glass.F = glass.F[:, ::-1]
            bl = tube(np.array([[c[0] + t*.095*sc, c[1] - .028*sc + .01*t, c[2] + (.068 - .035*t*t*(1.2 if t > 0 else .6))*sc] for t in np.linspace(-.5, 1, 14)]), .0035, 6)
            for k, q in list(pr.items()) + [('mirror', glass), ('light_blink_' + nm.lower(), bl)]: s.g.add(n, k, q if sx > 0 else q.mirrored())
        # door handles: recessed cup is in the body field, grip bar spans it
        for node, zc, yc in D['handles']:
            z = np.linspace(-.098, .098, 24); base = s.sidept(np.array([zc - .09, zc + .09]), np.array([yc, yc])); out = np.interp(z, [-.09, .09], base[:, 0])
            P = np.stack([out + .018 * (1 - np.abs(z / .098) ** 5) - .004, yc + 0*z + .004, zc + z], -1); m = sweep(P, rrect(.013, .026, .006), up=(0, 1, 0))
            for nm, sx in (('L', 1), ('R', -1)): s.g.add(node + nm, D.get('handle_mat', 'paint'), m if sx > 0 else m.mirrored())
            if node == 'DOOR_F': s.g.node('A_HANDLE_OUT', P[12] + [0.006, 0, 0], 'DOOR_FL')
        # window-line trim
        if 'beltline' in D:
            z = np.linspace(*D['beltline']['z'], 90); p = s.sidept(z, D['beltline']['y'](z), -.001)
            for (za, zb, nd) in D['beltline']['seg']:
                q = p[(z > za + .003) & (z < zb - .003)]; m = sweep(q, rrect(.011, .006, .0025), up=(1, 0, 0))      # outward as reference: does not twist where the line runs down the A-pillar
                for nm, sx in (('L', 1), ('R', -1)): s.g.add(nd + nm if nd else 'BODY', D.get('belt_mat', 'satin'), m if sx > 0 else m.mirrored())
        # roof rails
        if 'rails' in D:
            z0, z1, yoff, xin = D['rails']; z = np.linspace(z0, z1, 44); yd = np.array([roof_pt(F, xin(zz), zz) for zz in z]); t = (z - z0) / (z1 - z0); lift = .034 * (1 - np.abs(2*t - 1) ** 14); P = np.stack([xin(z), yd - .006 + lift, z], -1); s.add('BODY', D.get('rail_mat', 'satin'), sweep(P, rrect(.026, .020, .008), up=(0, 1, 0), scale=.5 + .5*(1 - np.abs(2*t - 1)**10)), True)
            for tt in (.34, .66): zz = z0 + (z1 - z0)*tt; x0 = float(xin(zz)); y0 = roof_pt(F, x0, zz); s.add('BODY', D.get('rail_mat', 'satin'), solid(lambda x, y, z_: rbox(x, y, z_, (x0, y0 + .012, zz), (.010, .024, .04), .009), (x0-.03, y0-.03, zz-.06), (x0+.03, y0+.06, zz+.06), .006), True)
        if 'spoiler' in D:
            S = D['spoiler']; zt = S['z']; yr = lambda x, z: B.yr(np.maximum(z, zt + .10)) - B.rc*(np.abs(x)/.55)**2 - S.get('drop', .10)*np.maximum(zt + .10 - z, 0)
            def sp(x, y, z):
                ax = np.abs(x); d = yr(x, z) + .0015 - y; f = smax(np.maximum(-d, d - .030 - .25*np.maximum(z - zt, 0)), zt + S['cur']*ax**2 - z + .4*np.maximum(d - .012, 0), .010); return smax(smax(f, ax - S['w'] + .18*np.maximum(d, 0), .02), np.minimum(z - zt - S['len'], 9), .004)
            add = lambda mat, c: s.add('TRUNK', mat, c); m = solid(sp, (-S['w'] - .03, yr(0, zt) - .14, zt - .02), (S['w'] + .03, yr(0, zt + S['len']) + .03, zt + S['len'] + .02), .0095)
            for k, p in split(sp, m, [(lambda x, y, z: np.where(z < zt + .05, yr(x, z) - .021 - y, -.05), 'black_trim'), (None, 'paint')]).items(): add(k, p)
            x = np.linspace(-.17, .17, 15); add('light_brake', sweep(np.stack([x, yr(x, np.full(15, zt)) - .016, zt + S['cur']*x**2 + .004], -1), rrect(.012, .008, .002), up=(0, 1, 0)))
        if 'reflectors' in D:
            w0, w1, y = D['reflectors']; w = np.linspace(w0, w1, 16); s.add('BODY', 'light_reflex', sweep(s.arcpt(w, np.full(16, y), -.001, False), rrect(.006, .022, .002), up=(0, 1, 0)), True)
        # antenna fin
        if 'fin' in D:
            z0 = D['fin']; y0 = roof_pt(F, 0, z0); f = lambda x, y, z: smax(np.hypot(x*3.2, np.maximum(0, 0)) - .030*np.clip(1 - (y - y0)/.085, .15, 1) - .01*np.clip((z-z0+.02)/.1, 0, 1), np.maximum((y - y0) - .062 + .95*np.maximum(z - z0 + .045, 0) + 1.5*np.maximum(-(z - z0 + .06), 0), np.maximum(z - z0 - .065, -(z - z0) - .085)), .016)*.5; s.add('BODY', 'paint', solid(f, (-.05, y0 - .012, z0 - .12), (.05, y0 + .10, z0 + .11), .005))
        # wipers
        for nm, (a, b) in D['wipers'].items():
            n = 'WIPER_' + nm; f = lambda q: np.array(ray(F, np.array([[q[0], 2.2, q[1]]]), np.array([0, -1., 0]), 1.6, 200)[0]); A = f(a); E = f(b); s.g.node(n, A, 'BODY'); pts = np.array([f((A[0]*(1-t) + E[0]*t, A[2]*(1-t) + E[2]*t)) for t in np.linspace(0, 1, 16)]); nr = normals(F, pts); t = np.linspace(0, 1, 16)
            s.add(n, 'black_trim', sweep(pts + nr * (.022 + .010*np.sin(t*np.pi))[:, None], rrect(.016, .007, .003), up=(0, 1, 0), scale=1 - .5*t)); d = (E - A) / np.linalg.norm(E - A); L = .30 if nm == 'L' else .22; C = E - d*.02
            q = np.array([f((C[0] + d[0]*u, C[2] + d[2]*u)) for u in np.linspace(-L, L*.75, 20)]); qn = normals(F, q); s.add(n, 'black_trim', sweep(q + qn*.014, rrect(.012, .012, .004), up=qn[10])); s.add(n, 'rubber', sweep(q + qn*.004, rrect(.004, .010, .001, 1), up=qn[10])); s.add(n, 'black_trim', lathe([(.013, -.03), (.014, .012), (.010, .024), (.0001, .025)], 16, sharp=40).xf(rot('z', 65), A))
        if 'rwiper' in D:
            (x0, y0), (x1, y1) = D['rwiper']; x = np.linspace(x0, x1, 14); y = np.linspace(y0, y1, 14); p = ray(F, np.stack([x, y, np.full(14, D['ext'][0] - .1)], -1), np.array([0, 0, 1.]), 1., 150); nr = normals(F, p); s.add('TRUNK', 'black_trim', sweep(p + nr*.02, rrect(.018, .010, .004), up=(0, 1, 0), scale=np.linspace(1.3, .6, 14))); s.add('TRUNK', 'rubber', sweep(p[4:] + nr[4:]*.006, rrect(.014, .008, .002, 1), up=(0, 1, 0)))
        # plates
        pf, prr = D['plates']
        for (px, y, W, H, tilt), nd, uv, sg in ((pf, 'BODY', (0., .5059, .8213, .9375), 1), (prr, 'TRUNK' if D.get('plate_on_trunk', True) else 'BODY', (0., 0., 1., .4395), -1)):
            g = np.array([[[a*W/2, b*H/2] for b in np.linspace(-1, 1, 3)] for a in np.linspace(-1, 1, 5)]); O = np.array([[px, y, D['ext'][1] if sg > 0 else D['ext'][0]]]); zc = ray(F, O, np.array([0, 0, -sg*1.]), .9, 200)[0][2]; c = np.array([px, y, zc + sg*(.006 if sg > 0 or 'twin_rear' in D else -.006)])
            poly = fillet([(-W/2, -H/2, .008), (W/2, -H/2, .008), (W/2, H/2, .008), (-W/2, H/2, .008)], 4); k = len(poly); ang = np.radians(tilt); ty, tz = np.cos(ang), np.sin(ang) * sg
            def at(q, d): return np.c_[q[:, 0]*sg, q[:, 1]*ty, -q[:, 1]*tz + sg*d] + c
            V = np.r_[at(poly, .0016), at(np.zeros((1, 2)), .0016)]; Fc = np.array([(i, (i+1) % k, k) for i in range(k)]); uvp = np.r_[poly, np.zeros((1, 2))]; U = np.c_[uv[0] + (uv[2]-uv[0])*(uvp[:, 0]/W + .5), uv[3] + (uv[1]-uv[3])*(uvp[:, 1]/H + .5)]
            N = np.tile([0, tz*sg, ty*sg], (k+1, 1)); m = Mesh(V, Fc, N, U)
            if (facet_normals(m)*N).sum() < 0: m.F = m.F[:, ::-1]
            s.g.add(nd, 'plate', m); hold = [(a*1.03, b*1.10) for a, b in poly]; s.add(nd, 'black_trim', sweep(np.array([c + [0, tz*sg*-.014, -sg*ty*.014], c + [0, 0, sg*.0006]]), np.array(hold), up=(0, ty, -tz)))
            if sg < 0:                 # plate lamp + tailgate handle
                s.add(nd, 'black_trim', solid(lambda X, Y, Z: rbox(X, Y, Z, (px, y + H/2 + .030, zc + .002), (W/2*.62, .012, .016), .008), (px - W/2, y + H/2, zc - .05), (px + W/2, y + H/2 + .06, zc + .05), .007)); s.g.node('A_TRUNK_HANDLE', (0, y + H/2 + .02, zc - .012), 'TRUNK')
        # badge, exhaust trim, tow cover, sensors
        for sx in (-.52, -.20, .20, .52):
            for y, sg in D.get('pdc', ((.545, 1), (.50, -1))):
                p = ray(F, np.array([[sx, y, D['ext'][1] if sg > 0 else D['ext'][0]]]), np.array([0, 0, -sg*1.]), 1., 200); n = normals(F, p)[0]; R = basis(n); s.add('BODY', 'black_trim', lathe([(.0115, -.004), (.0115, .0008), (.0095, .0014), (.0001, .0014)], 16, sharp=40).xf(R, p[0]))
        if 'badge' in D:
            for txt, x, y, hgt, sg in D['badge']: s.add('TRUNK' if sg < 0 else 'HOOD', 'chrome', text_on(F, txt, x, y, hgt, sg, D['ext']))
        if 'emblem' in D:
            for (y, r, sg) in D['emblem']:
                p = ray(F, np.array([[0, y, D['ext'][1] if sg > 0 else D['ext'][0]]]), np.array([0, 0, -sg*1.]), 1., 200); n = normals(F, p)[0]; R = basis(n); nd = 'TRUNK' if sg < 0 else 'BODY'; s.add(nd, 'black_gloss', lathe([(r, -.01), (r, .002), (r*.9, .004), (.0001, .005)], 32, sharp=40).xf(R, p[0] - n*D.get('emb_in', 0)))
                # fictional mark: two mirrored arcs
                for q in (1, -1): a = np.linspace(-.9, 1.25, 16); arc_ = np.stack([np.full(16, .005), r*.62*np.sin(a), q*(r*.62*np.cos(a) - r*.20)], -1); s.add(nd, 'chrome', tube(arc_ @ R.T + p[0] - n*D.get('emb_in', 0), r*.075, 8))
        if D.get('exhaust'):
            x0, y0 = D['exhaust']; z0 = D['ext'][0]; p = ray(F, np.array([[x0, y0 + .1, z0]]), np.array([0, 0, 1.]), 1., 200)[0]
            s.add('BODY', 'satin', sweep(np.array([[x0, y0, p[2] + .16], [x0, y0, p[2] + .035]]), rrect(.075, .045, .022), up=(0, 1, 0), caps=False)); s.add('BODY', 'dark', sweep(np.array([[x0, y0, p[2] + .16], [x0, y0, p[2] + .036]]), rrect(.071, .041, .020), up=(0, 1, 0), caps=True).xf(np.eye(3)))
    def wheels(s):
        D, B = s.D, s.B; w = wheel(B.R, D['tw'], D['rimr'], **D['wheel']); cal = caliper(D['rimr']); R180 = np.diag([-1., 1, -1]); t = D['track']
        for nm, sx, z in (('FL', 1, B.zf), ('FR', -1, B.zf), ('RL', 1, B.zr), ('RR', -1, B.zr)):
            c = (sx*t, B.R, z)
            for k, m in w.items(): s.g.add('WHEEL_'+nm, k, (m if sx > 0 else m.xf(R180)).moved(c))
            s.g.add('HUB_'+nm, 'caliper', (cal if sx > 0 else cal.mirrored()).moved(c)); ax_ = lathe([(.03, -.03), (.03, -.35), (.02, -.36), (.0001, -.36)][::-1], 12); s.g.add('HUB_'+nm, 'dark', (ax_ if sx > 0 else ax_.mirrored()).moved(c))
    def cabin(s, *a):
        import interior; interior.build(s, *a)

def glass_grid(c, sc):
    a = np.linspace(-.1, .1, 22) * sc; b = np.linspace(-.07, .07, 16) * sc; return patch(np.array([[[c[0] + u, c[1] + v, c[2] - .0315*sc] for v in b] for u in a]), False)
def roof_pt(F, x, z): return float(ray(F, np.array([[x, 3.6, z]]), np.array([0, -1., 0]), 2.9, 400)[0][1])
def basis(n):
    """rotation taking +x to n (for lathed buttons)"""
    n = np.asarray(n) / np.linalg.norm(n); u = np.array([0, 1., 0]) - n[1]*n; u /= np.linalg.norm(u); return np.stack([n, u, np.cross(n, u)], 1)
_font = None
def text_mesh(txt, h):
    import bpy
    global _font
    _font = _font or bpy.data.fonts.load('/usr/share/fonts/opentype/inter/Inter-SemiBold.otf'); c = bpy.data.curves.new('t', 'FONT'); c.body = txt; c.font = _font; c.size = h/.72; c.extrude = .0012; c.bevel_depth = .0004; c.bevel_resolution = 1; c.resolution_u = 3; c.space_character = 1.35; c.align_x = 'CENTER'; o = bpy.data.objects.new('t', c); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.update(); me = o.to_mesh(); me.calc_loop_triangles(); V = np.array([v.co[:] for v in me.vertices]); F = np.array([t.vertices[:] for t in me.loop_triangles]); bpy.data.objects.remove(o)
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-15; return Mesh(V[F].reshape(-1, 3), np.arange(len(F)*3).reshape(-1, 3), np.repeat(n, 3, 0))
def text_on(F, txt, x, y, h, sg, ext):
    m = text_mesh(txt, h); V = m.V.copy(); X = x + V[:, 0]*sg; Y = y + V[:, 1]; u = np.unique(np.round(X, 3)); z = ray(F, np.stack([u, np.full_like(u, y), np.full_like(u, ext[1] if sg > 0 else ext[0])], -1), np.array([0, 0, -sg*1.]), 1., 200)[:, 2]; m.V = np.c_[X, Y, np.interp(X, u, z) + sg*(V[:, 2] + .0012)]; m.N = m.N * [sg, 1, sg]; return m
