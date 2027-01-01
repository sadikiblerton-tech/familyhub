"""Cloth atlas: packing of pattern pieces, baked folds, seams, pockets, zips and wear."""
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter
from geom import *
from body import ID, NAMES
from skin import height_to_normal, enc_normal, to8


def pack(rects, pad=.006):
    """rects: list of (w,h) metres. Returns positions and the side length of the square that fits."""
    order = sorted(range(len(rects)), key=lambda i: -rects[i][1])
    def fit(S):
        pos = [None] * len(rects); x = y = h = 0
        shelves = []
        for i in order:
            w, hh = rects[i][0] + pad, rects[i][1] + pad
            for s in shelves:
                if hh <= s[1] and s[2] + w <= S: pos[i] = (s[2], s[0]); s[2] += w; break
                # second row inside a tall shelf
                done = False
                for c in s[3]:
                    if w <= c[2] and hh <= c[1] - c[3]: pos[i] = (c[0], s[0] + c[3]); c[3] += hh; done = True; break
                if done: break
            else:
                top = sum(s[1] for s in shelves)
                if top + hh > S or w > S: return None
                shelves.append([top, hh, w, []]); pos[i] = (0, top)
            s = shelves[-1]
            for s in shelves:
                if pos[i][1] == s[0] and hh < s[1] - .03: s[3].append([pos[i][0], s[1], w, hh])
        return pos
    lo, hi = .1, 12
    for _ in range(30):
        m = (lo + hi) / 2
        if fit(m): hi = m
        else: lo = m
    return fit(hi), hi


def sd_poly(x, y, poly):
    """Signed distance (negative inside) to a polygon."""
    d = np.full(x.shape, 1e9, np.float32); ins = np.zeros(x.shape, bool); n = len(poly)
    for i in range(n):
        ax, ay = poly[i]; bx, by = poly[(i + 1) % n]; ex, ey = bx - ax, by - ay
        t = np.clip(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey), 0, 1)
        d = np.minimum(d, (x - ax - t * ex)**2 + (y - ay - t * ey)**2)
        if ay != by: ins ^= ((ay > y) != (by > y)) & (x < (bx - ax) * (y - ay) / (by - ay) + ax)
    return np.where(ins, -np.sqrt(d), np.sqrt(d))


def line(d, w): return np.exp(-(d / w)**2)


class Canvas:
    """Accumulates all garments of one person into a single atlas."""
    def __init__(s, size):
        s.size = size; s.items = []; s.alb = np.zeros((size, size, 3), np.float32); s.nrm = np.zeros((size, size, 3), np.float32); s.nrm[..., 2] = 1
        s.orm = np.zeros((size, size, 3), np.float32); s.orm[..., 0] = 1; s.orm[..., 1] = .9; s.mask = np.zeros((size, size), bool)

    def add(s, game, fine, painter, scale=1.0, ao=None, seam=None):
        """game/fine: same surface at two levels with identical metric uv; piece id in .mat."""
        s.items.append(dict(game=game, fine=fine, paint=painter, scale=scale, ao=ao, seam=seam))

    def layout(s):
        R = []; K = []
        for it in s.items:
            for k in np.unique(it['game'].mat):
                u = np.concatenate([m.uv[m.mat == k].reshape(-1, 2) for m in (it['game'], it['fine'])])
                lo, hi = u.min(0), u.max(0); R.append(((hi - lo) * it['scale']).tolist()); K.append((it, k, lo))
        pos, S = pack(R); s.S = S
        for (it, k, lo), p in zip(K, pos):
            for nm in ('game', 'fine'):
                m = it[nm]; q = m.mat == k
                if it.get('a' + nm) is None: it['a' + nm] = np.zeros_like(m.uv)
                it['a' + nm][q] = ((m.uv[q] - lo) * it['scale'] + np.array(p) + .003) / S
        print(f'cloth atlas: {len(R)} pieces, {S:.2f} m side, {S / s.size * 1000:.2f} mm/texel, fill {sum(a*b for a,b in R)/S**2:.2f}')

    def bake(s):
        s.layout()
        for it in s.items:
            g, f = it['game'], it['fine']; N = s.size
            cg, tg = g.tris(); cf, tf = f.tris(); ng = g.calc_normals(); nf = f.calc_normals()
            A = adjacency(f.f, len(f.v)); cav = ((A @ f.v - f.v) * nf).sum(1); cav = smooth_attr(f.f, cav, 2)
            extra = [cav[:, None], (it['ao'] if it['ao'] is not None else np.ones(len(f.v)))[:, None]]
            names = [k for k in f.attrs if f.attrs[k].ndim == 2]; dims = [f.attrs[k].shape[1] for k in names]
            X = np.concatenate(extra + [f.attrs[k] for k in names], 1)
            pid = f.mat[cf[:, 0, 0]]
            R = raster(it['agame'][cg[..., 0], cg[..., 1]], dict(p=g.v[tg], n=ng[tg]), N)
            F = raster(it['afine'][cf[..., 0], cf[..., 1]], dict(p=f.v[tf], n=nf[tf], x=X[tf], m=np.stack([f.uv[cf[..., 0], cf[..., 1]][..., 0], f.uv[cf[..., 0], cf[..., 1]][..., 1], np.repeat(pid[:, None], 3, 1)], -1)), N)
            M = R['mask'] & F['mask']
            n = unit(R['n']); p = R['p']
            T = np.zeros_like(p); T[:, 1:-1] = p[:, 2:] - p[:, :-2]
            from scipy.ndimage import binary_erosion
            ok = binary_erosion(M, iterations=2)
            T = np.where(ok[..., None], T, 0); T = unit(T - n * (T * n).sum(-1, keepdims=True)); Bt = np.cross(n, T)
            V = np.zeros_like(p); V[1:-1] = p[:-2] - p[2:]
            Bt = Bt * np.sign((Bt * V).sum(-1, keepdims=True) + 1e-12)
            nh = unit(F['n']); ts = np.stack([(nh * T).sum(-1), (nh * Bt).sum(-1), np.maximum((nh * n).sum(-1), .15)], -1)
            ts = np.where(ok[..., None] & (np.abs(T).sum(-1, keepdims=True) > 0), ts, [0, 0, 1.])
            # where the fine cloth folds over itself the two levels disagree: fall back to the smooth surface instead of a black blotch
            from scipy.ndimage import gaussian_filter, binary_dilation
            bad = binary_dilation(ok & ((nh * n).sum(-1) < .62), iterations=3); fl = np.clip(gaussian_filter(bad.astype(np.float32), 3) * 1.6, 0, 1)[..., None]; ts = unit(ts * (1 - fl) + np.array([0, 0, 1.]) * fl)
            # distance to the edge of the pattern piece
            lab = np.where(M, F['m'][..., 2] + 1, 0).round()
            edge = np.zeros((N, N), bool)
            for ax in (0, 1):
                d = np.diff(lab, axis=ax) != 0
                if ax == 0: edge[1:] |= d; edge[:-1] |= d
                else: edge[:, 1:] |= d; edge[:, :-1] |= d
            seam = distance_transform_edt(~edge) * (s.S / N) / it['scale']
            at = {}; o = 2
            for k, d in zip(names, dims): at[k] = F['x'][..., o:o + d]; o += d
            c = dict(p=F['p'], mu=F['m'][..., 0], mv=F['m'][..., 1], piece=F['m'][..., 2].round().astype(int), seam=seam, cav=F['x'][..., 0], ao=F['x'][..., 1], at=at, texel=s.S / N / it['scale'], n=nh)
            if it['seam']: c['seam'] = it['seam'](c)
            r = it['paint'](c)
            h = r['h']; dn = height_to_normal(h, F['p'], M)
            out = unit(np.stack([ts[..., 0] + dn[..., 0] * ts[..., 2], ts[..., 1] + dn[..., 1] * ts[..., 2], ts[..., 2]], -1))
            al = r['al'] * (1 - .38 * (1 - np.clip(c['ao'], 0, 1)))[..., None]
            s.alb[M] = al[M]; s.nrm[M] = out[M]; s.mask |= M
            s.orm[M] = np.stack([np.clip(c['ao'], 0, 1), np.clip(r['ro'], .05, 1), r.get('me', np.zeros_like(h))], -1)[M]
            it['game'].uv = it['agame']
        M = s.mask
        return dict(albedo=to8(dilate(s.alb, M)), normal=enc_normal(dilate(s.nrm, M)), orm=to8(dilate(s.orm, M)))


# ------------------------------------------------------------------------------------------------ painters
def col(c, shape): return np.ones((*shape, 3), np.float32) * np.array(c, np.float32)


def base_cloth(c, color, var=.06, seed=0, melange=0.):
    p = c['p']; sh = p.shape[:2]; a = col(color, sh)
    m = fbm(p, 9, 3, seed); f = fbm(np.stack([c['mu'] * 1, c['mv'], c['piece'] * 1.7], -1), 420, 2, seed + 3)
    wear = np.clip(-c['cav'] * 900, -1, 1)         # ridges lighter, valleys darker
    a *= (1 + var * m + .05 * f + .10 * wear)[..., None]
    if melange:
        k = fbm(np.stack([c['mu'] * 6, c['mv'], c['piece'] * 3.1], -1), 230, 2, seed + 5); a *= (1 + melange * k)[..., None]
    h = 2.5e-5 * f
    return a, h, wear


def stitch(c, d, off, al, h, color, w=.0011, pitch=.0042, strength=.8):
    """Dashed top-stitching at distance `off` from a distance field d."""
    l = line(d - off, max(w, c['texel'] * .7)); dash = .5 + .5 * np.sign(np.sin(2 * np.pi * (c['mu'] * .7 + c['mv']) / max(pitch, c['texel'] * 3)) + .35)
    k = (l * (.35 + .65 * dash) * strength)[..., None]
    return al * (1 - k) + np.array(color) * k, h + l * dash * 1.2e-4 - line(d - off, w * 2.2) * 1.2e-4


def paint_jacket(B, J, color=(.20, .235, .28), zip_y=None, rib=(.055, .05), pockets=True, rib_color=None, fabric='twill', hood=False, metal=(.55, .55, .56), button=False):
    def f(c):
        al, h, wear = base_cloth(c, color, .05, 11, .05)
        p = c['p']; at = c['at']; dh, dc = at['dhem'][..., 0], at['dcuff'][..., 0]
        sh = c['seam']; sleeve = at['arm'][..., 0]
        # rib knit at hem and cuffs
        rk = np.maximum(sstep(rib[0] + .002, rib[0] - .002, dh) * (dh < 1), sstep(rib[1] + .002, rib[1] - .002, dc) * (dc < 1)) if rib else 0 * h
        ribs = np.sin(2 * np.pi * c['mu'] / max(.0055, 3.2 * c['texel']))
        rc = np.array(rib_color or [x * .72 for x in color])
        al = al * (1 - rk[..., None]) + (rc * (1 + .22 * ribs[..., None])) * rk[..., None]; h = h + rk * 5e-4 * ribs
        if rib:
            for d, r in ((dh, rib[0]), (dc, rib[1])): h -= 6e-4 * line(d - r, .0022); al = al * (1 - .45 * line(d - r, .0016))[..., None]
        out = 1 - rk
        # seams between pattern pieces
        h -= 5e-4 * line(sh, .0022) * out; al = al * (1 - .42 * line(sh, .0014) * out)[..., None]
        tc = [min(1, x * 1.55 + .05) for x in color]
        al, h = stitch(c, sh, .0055, al, h * 1, tc, strength=.5 * 1)
        h += 1.5e-4 * sstep(.0075, .004, sh) * out
        front = (c['n'][..., 2] > .1) & (sleeve < .4)
        if zip_y:
            x = np.abs(p[..., 0]); z = (p[..., 1] < zip_y + .004) & front & (c['piece'] == 0)
            k = z * sstep(.0060, .0050, x); teeth = .5 + .5 * np.sin(2 * np.pi * p[..., 1] / max(.0035, 3 * c['texel']))
            al = al * (1 - k[..., None]) + (np.array(metal) * (.35 + .5 * teeth[..., None])) * k[..., None]
            h = h + k * (3e-4 * teeth - 2e-4) + z * 9e-4 * np.exp(-((x - .0145) / .0085)**4) * 1.0
            al, h = stitch(c, x + 9 * ~z, .0215, al, h, tc, strength=.5)
            me = k * .8
        else: me = 0 * h
        if button:
            x = p[..., 0]; z = front & (c['piece'] == 0); h += z * 6e-4 * sstep(.018, .016, np.abs(x)); al, h = stitch(c, np.abs(np.abs(x) - .0165) + 9 * ~z, .0, al, h, tc, strength=.5)
            by = (p[..., 1] - 1.0) / .085; d = np.hypot(x, (by - np.round(by)) * .085) + 9 * ~z
            k = sstep(.0062, .0054, d)[..., None]; al = al * (1 - k) + np.array([.80, .78, .73]) * (.85 + .15 * sstep(.002, .004, d))[..., None] * k; h += 9e-4 * k[..., 0]
        if pockets:
            ph = B.J[ID['pelvis'], 1]; x = np.abs(p[..., 0])
            a = np.array([.098, ph + .135]); b = np.array([.142, ph + .005]); e = (b - a) / np.linalg.norm(b - a); q = np.stack([x - a[0], p[..., 1] - a[1]], -1)
            s_ = q @ e; t_ = q @ np.array([-e[1], e[0]]); L = np.linalg.norm(b - a); d = np.maximum(np.abs(s_ - L / 2) - L / 2, np.abs(t_) - .0085) + 9 * ~front
            h += 7e-4 * sstep(.001, -.0015, d) - 6e-4 * line(d, .0016); al = al * (1 - .4 * line(d, .0013))[..., None]
            k = sstep(.0016, .0006, np.abs(t_)) * (d < -.002); al = al * (1 - .75 * k)[..., None]; h -= 5e-4 * k
            al, h = stitch(c, np.abs(d), .0045, al, h, tc, strength=.5)
        ro = .82 + .05 * wear
        return dict(al=np.clip(al, .01, 1), h=h, ro=ro, me=me)
    return f


def paint_knit(B, color, var=.05, neck=.022, hem=.022, stripes=None, print_=None, gauge=0, melange=.1, seed=5):
    """T-shirt, pullover, hoodie."""
    def f(c):
        al, h, wear = base_cloth(c, color, var, seed, melange); p = c['p']; at = c['at']; sh = c['seam']
        if stripes:
            k = sstep(.45, .55, .5 + .5 * np.sin(2 * np.pi * p[..., 1] / stripes[1]))[..., None]; al = al * (1 - k) + np.array(stripes[0]) * k * (al / np.array(color)).mean(-1, keepdims=True)
        if gauge:
            w = max(gauge, 3.2 * c['texel']); u = c['mu'] / w; v = c['mv'] / w
            kn = np.sin(2 * np.pi * u) * .6 + .4 * np.sin(2 * np.pi * (v + .35 * np.abs(np.sin(np.pi * u)))); h += 3.5e-4 * kn; al *= (1 + .10 * kn)[..., None]
        dn, dh, dc = at['dneck'][..., 0], at['dhem'][..., 0], at['dcuff'][..., 0]
        h -= 3.5e-4 * line(sh, .002); al = al * (1 - .30 * line(sh, .0012))[..., None]
        k = sstep(neck + .001, neck - .001, dn) if neck else 0 * h; rb = np.sin(2 * np.pi * c['mu'] / max(.004, 3 * c['texel']))
        if neck: h += k * (5e-4 + 1.5e-4 * rb) - 5e-4 * line(dn - neck, .0016); al = al * (1 - .35 * line(dn - neck, .0012))[..., None] * (1 + .07 * rb * k)[..., None]
        for d in (dh, dc): al, h = stitch(c, d, hem, al, h, [x * .8 for x in color], strength=.6); h += 1.5e-4 * sstep(hem + .002, hem, d)
        if print_:
            x, y = p[..., 0], p[..., 1] - print_[1]; fr = (c['n'][..., 2] > .2)
            q = print_[2](x, y) * fr; al = al * (1 - q[..., None]) + np.array(print_[0]) * q[..., None]
        return dict(al=np.clip(al, .01, 1), h=h, ro=.88 + .04 * wear)
    return f


def paint_jeans(B, top, color=(.20, .27, .385), fade=.5, chino=False, thread=(.62, .42, .20)):
    def f(c):
        p = c['p']; al, h, wear = base_cloth(c, color, .05, 21, 0 if chino else .10); sh = c['seam']
        y = p[..., 1]; yk = B.J[ID['calf_l'], 1]; yh = B.J[ID['thigh_l'], 1]; xl = np.abs(p[..., 0]); hx = B.J[ID['thigh_l'], 0]
        front = np.isin(c['piece'], (0, 2)); back = ~front
        if not chino:
            fd = np.exp(-((y - (yh - .17)) / .13)**2 - ((xl - hx) / .045)**2) * front + .65 * np.exp(-((y - yk) / .05)**2 - ((xl - hx) / .04)**2) * front + .5 * np.exp(-((y - (yh - .10)) / .08)**2 - ((xl - hx * .85) / .05)**2) * back
            slub = noise3(np.stack([c['mu'] * 1, c['mv'] * .06, c['piece'] * 2.3], -1), 700, 7)
            li = np.array([.56, .63, .70]); k = np.clip(fade * fd + .16 * fade * np.clip(wear, 0, 1) + .05 * slub, 0, .9)[..., None]; al = al * (1 - k) + li * k
            # whiskers
            wq = noise3(np.stack([xl * 2, (y - .55 * xl) * 16, np.sign(p[..., 0])], -1), 3.2, 9); wm = front * np.exp(-((y - (yh - .045)) / .05)**2) * sstep(.02, .06, xl)
            al = al * (1 - (.35 * fade * wm * sstep(.15, .5, wq))[..., None]) + li * (.35 * fade * wm * sstep(.15, .5, wq))[..., None]
            tw = np.sin(2 * np.pi * (c['mu'] + c['mv']) / max(.0021, 2.6 * c['texel'])); h += 4e-5 * tw; al *= (1 + .035 * tw)[..., None]
        pk = 1 + .5 * noise3(np.stack([c['mv'] * 1, sh * 2, c['piece'] * 1.], -1), 150, 4)
        tc = thread if not chino else [x * .85 for x in color]; st = .75 if not chino else .4
        h -= 5e-4 * line(sh, .002); h += 3.5e-4 * sstep(.011, .008, sh) * pk; al *= (1 - .5 * line(sh, .0013))[..., None]
        if not chino: al = al * (1 + .25 * fade * line(sh - .0045, .003) * (pk - .6))[..., None]
        al, h = stitch(c, sh, .0032, al, h, tc, strength=st)
        if not chino: al, h = stitch(c, sh, .0088, al, h, tc, strength=st)
        dh = c['at']['dhem'][..., 0]; al, h = stitch(c, dh, .015, al, h, tc, strength=st); h += 4e-4 * sstep(.016, .014, dh)
        dt = c['at']['dtop'][..., 0]; al, h = stitch(c, dt, .038, al, h, tc, strength=st); al, h = stitch(c, dt, .003, al, h, tc, strength=st); h += 5e-4 * sstep(.040, .037, dt); al *= (1 - .4 * line(dt - .039, .0012))[..., None]
        # back pockets
        py = top - .085; w = .066; cx = .078
        for sg in (-1, 1):
            d = sd_poly(p[..., 0] - sg * cx, y - py, [(-w, 0), (w, 0), (w * .88, -.115), (0, -.142), (-w * .88, -.115)]) + 9 * ~back
            h += 8e-4 * sstep(.001, -.001, d) - 4e-4 * line(d, .0015); al *= (1 - .45 * line(d, .0012))[..., None]
            al, h = stitch(c, np.abs(d) + 9 * (d > 0), .0025, al, h, tc, strength=st); al, h = stitch(c, np.abs(d) + 9 * (d > 0), .008, al, h, tc, strength=st * .9)
        # front pocket opening: arc from the waistband to the side seam, fly stitching
        r = np.hypot(xl - .168, y - (top - .035)) ; d = np.abs(r - .082) + 9 * ~(front & (y < top - .036))
        h -= 6e-4 * line(d, .0017); al *= (1 - .5 * line(d, .0014))[..., None]; al, h = stitch(c, d + 9 * (r < .082), .0035, al, h, tc, strength=st); al, h = stitch(c, d + 9 * (r < .082), .0095, al, h, tc, strength=st)
        fx = p[..., 0]; fy = top - .04 - y; L = .15; d = np.where(fy < L - .035, np.abs(fx - .034), np.abs(np.hypot(fx * 1.0 + .001, np.maximum(fy - (L - .035), 0)) - .035)) + 9 * ~(front & (fx > 0) & (fy > 0) & (fy < L))
        al, h = stitch(c, d, .0, al, h, tc, strength=st)
        return dict(al=np.clip(al, .01, 1), h=h, ro=.90 + .03 * wear)
    return f


def paint_shoe(kind='sneaker', color=(.80, .79, .76), accent=(.36, .38, .41), sole=(.84, .83, .79), lace=(.86, .85, .82), sock=(.13, .13, .15), dirt=.5):
    def f(c):
        s_, t_ = c['at']['sh'][..., 0], c['at']['sh'][..., 1]; k = c['piece']; p = c['p']; sh = p.shape[:2]
        f1 = fbm(p, 60, 3, 3); f2 = fbm(p, 500, 2, 5); al = col(color, sh) * (1 + .04 * f1 + .03 * f2)[..., None]; h = 2e-5 * f2; ro = .52 + .1 * f1
        up = k == 0; th = np.abs(t_ - .5) * 2
        if kind == 'sneaker':
            d = s_ - (.80 - .05 * (1 - th)**2); tc = sstep(-.004, .004, d) * up; h -= 5e-4 * line(d * .28, .0012) * up; h += 3e-4 * tc
            es = np.abs(th - (.30 - .0 * s_)) * .07 + 9 * ~((s_ > .36) & (s_ < .745) & up); h -= 5e-4 * line(es, .0011); al *= (1 - .35 * line(es, .001))[..., None]
            tg = up & (th < .17) & (s_ > .36) & (s_ < .72); al = np.where(tg[..., None], np.array(accent) * (1 + .1 * f2[..., None]), al)
            q = sstep(.17, .155, s_ + .05 * (1 - th)) * up; al = al * (1 - q[..., None]) + np.array(accent) * q[..., None]; h += 4e-4 * q
            sw = np.abs((th - .78) - .55 * (s_ - .42)) * .09 + 9 * ~(up & (s_ > .25) & (s_ < .62)); al = al * (1 - sstep(.0062, .0052, sw)[..., None]) + np.array(accent) * sstep(.0062, .0052, sw)[..., None]; h += 3e-4 * sstep(.0065, .005, sw)
            ey = np.stack([(s_ - .455) / .0525, (th - .255)], -1); ed = np.hypot((ey[..., 0] - np.round(ey[..., 0])) * .0525 * .285, ey[..., 1] * .07) + 9 * ~(up & (s_ > .43) & (s_ < .69)); al *= (1 - .75 * sstep(.0022, .0014, ed))[..., None]
            pf = np.hypot((s_ * 46 - np.round(s_ * 46)) / 46 * .285, (t_ * 16 - np.round(t_ * 16)) / 16 * .1) + 9 * ~(up & (s_ > .83) & (s_ < .93) & (th < .45)); al *= (1 - .6 * sstep(.0014, .0007, pf))[..., None]; h -= 3e-4 * sstep(.0016, .0006, pf)
        else:
            d = s_ - .78; h -= 4e-4 * line(d * .28, .0011) * up; al *= (1 - .3 * line(d * .28, .001) * up)[..., None]; ro = ro - .14
            cr = noise3(np.stack([t_ * 3, s_ * 60, 0 * s_], -1), 1, 8) * np.exp(-((s_ - .70) / .05)**2); h += 2.5e-4 * cr * up
        inside = up & (((s_ - .225) / .145)**2 + (th / .40)**2 < 1); al = np.where(inside[..., None], np.array([.10, .10, .11]), al)
        so = k == 1; al = np.where(so[..., None], np.array(sole) * (1 + .03 * f1)[..., None], al); ro = np.where(so, .68, ro)
        h += so * (-5e-4 * line((t_ - .80) * .025, .0008) + 2e-4 * np.sin(2 * np.pi * s_ * 90) * (t_ < .2)); al *= (1 - .35 * line((t_ - .80) * .025, .0008) * so)[..., None]
        bt = so & (t_ < .02); al = np.where(bt[..., None], np.array([.20, .19, .18]), al); h += bt * 6e-4 * np.sign(np.sin(p[..., 2] * 700) * np.sin(p[..., 0] * 600))
        dd = dirt * np.clip((sstep(.035, .0, p[..., 1]) * .7 + .25 * sstep(.9, 1, s_)) * (1 + .9 * f1), 0, 1)[..., None]; al = al * (1 - .5 * dd) + np.array([.34, .31, .27]) * .5 * dd
        la = k == 2; al = np.where(la[..., None], np.array(lace) * (1 + .12 * np.sin(2 * np.pi * c['mv'] / .0024))[..., None], al); ro = np.where(la, .9, ro)
        kk = k == 3; rb = np.sin(2 * np.pi * c['mu'] / .004); al = np.where(kk[..., None], np.array(sock) * (1 + .15 * rb)[..., None], al); ro = np.where(kk, .95, ro); h += kk * 2e-4 * rb
        return dict(al=np.clip(al, .01, 1), h=h, ro=np.clip(ro, .2, 1))
    return f
