"""Skin atlas and procedural skin maps (albedo, normal, ORM) evaluated on the 3D surface."""
import numpy as np
from PIL import Image, ImageDraw
import mh
from geom import *
from body import ID, NAMES


def islands(b):
    import scipy.sparse as sp
    from scipy.sparse.csgraph import connected_components
    m = b.fgrp == 'body'; f = b.fuv[m]; n = len(b.vt)
    M = sp.csr_matrix((np.ones(len(f) * 4), (np.repeat(f[:, 0], 4), f.ravel())), (n, n))
    l = connected_components(M, False)[1][f[:, 0]]
    c = b.vt[f].mean(1)
    out = {}
    for k in np.unique(l):
        q = l == k; u = b.vt[f[q]].reshape(-1, 2); x = u.mean(0)
        nm = ('head' if x[0] > .78 and x[1] > .3 else 'mouth' if x[0] > .75 else 'torso' if q.sum() > 3500 else
              'eye_r' if x[0] < .08 and x[1] > .5 else 'eye_l' if x[1] > .5 else
              'hand_r' if .36 < x[0] < .56 else 'hand_l' if x[0] > .56 else 'foot_r' if x[0] < .2 else 'foot_l')
        out[nm] = np.nonzero(m)[0][q]
    return out


def density_warp(uv, pos, w, axis, nb=64):
    """Monotone 1D remap that gives every uv column the texel density it needs."""
    c = uv.mean(1)[:, axis]; lo, hi = uv[..., axis].min(), uv[..., axis].max()
    e = np.abs(uv - np.roll(uv, -1, 1))[..., axis]; L = np.linalg.norm(pos - np.roll(pos, -1, 1), axis=2)
    k = e.argmax(1); r = np.arange(len(uv)); st = L[r, k] / np.maximum(e[r, k], 1e-5) * w
    b = np.clip(((c - lo) / (hi - lo) * nb).astype(int), 0, nb - 1)
    d = np.zeros(nb)
    for i in range(nb):
        q = b == i; d[i] = np.percentile(st[q], 88) if q.any() else 0
    for _ in range(4): d = (np.roll(d, 1) + 2 * d + np.roll(d, -1)) / 4 if False else np.convolve(np.pad(d, 1, 'edge'), [.25, .5, .25], 'valid')
    cum = np.r_[0, np.cumsum(d)]; cum /= cum[-1]
    return np.interp(uv[..., axis], np.linspace(lo, hi, nb + 1), cum)


def face_uv(B, rects, isl):
    """rects: name -> (x0,y0,x1,y1, rot) in 0..1, v up. Returns face ids and per-corner atlas uv."""
    b = B.base; ids, out = [], []
    for nm, (x0, y0, x1, y1, rot, mask) in rects.items():
        f = isl[nm]
        if mask is not None: f = f[mask[f]]
        if not len(f): continue
        uv = b.vt[b.fuv[f]]; P = B.v[b.f[f]]
        w = np.ones(len(f))
        if nm == 'head':
            c = P.mean(1); e = B.J[ID['eye_l']]
            w = 1 + 1.3 * np.exp(-((c[:, 1] - e[1] + .025) / .05)**2) * sstep(e[2] - .055, e[2] - .02, c[:, 2])
        u = density_warp(uv, P, w, 0); v = density_warp(uv, P, w, 1)
        if rot == 1: u, v = v, 1 - u
        if rot == -1: u, v = 1 - v, u
        out.append(np.stack([x0 + u * (x1 - x0), y0 + v * (y1 - y0)], -1)); ids.append(f)
    return np.concatenate(ids), np.concatenate(out)


_mask = {}


def mask_tex(name, uv):
    if name not in _mask:
        _mask[name] = np.asarray(Image.open(f'{mh.DATA}/textures/mpfb_{name}.jpg').convert('L'), np.float32) / 255
    m = _mask[name]; h, w = m.shape
    x = np.clip(uv[..., 0] * w - .5, 0, w - 1.01); y = np.clip((1 - uv[..., 1]) * h - .5, 0, h - 1.01)
    xi, yi = x.astype(int), y.astype(int); fx, fy = x - xi, y - yi
    return (m[yi, xi] * (1 - fx) + m[yi, xi + 1] * fx) * (1 - fy) + (m[yi + 1, xi] * (1 - fx) + m[yi + 1, xi + 1] * fx) * fy


def height_to_normal(h, pos, mask, strength=1.0):
    """h in metres on the texel grid, pos (H,W,3) for the metric. Tangent space, +Y up (glTF)."""
    def grad(a, ax):
        g = np.zeros_like(a); s1 = [slice(None)] * a.ndim; s0 = list(s1); c = list(s1)
        s1[ax] = slice(2, None); s0[ax] = slice(None, -2); c[ax] = slice(1, -1)
        g[tuple(c)] = (a[tuple(s1)] - a[tuple(s0)]) / 2
        return g
    from scipy.ndimage import binary_erosion
    dx = np.linalg.norm(grad(pos, 1), axis=2); dy = np.linalg.norm(grad(pos, 0), axis=2)
    ok = binary_erosion(mask, iterations=2)
    dx = np.clip(dx, 2e-5, .01); dy = np.clip(dy, 2e-5, .01)
    gx = np.where(ok, grad(h, 1) / dx, 0) * strength; gy = np.where(ok, grad(h, 0) / dy, 0) * strength
    return unit(np.stack([-gx, gy, np.ones_like(gx)], -1).astype(np.float32))


def enc_normal(n):
    return np.clip(np.round((n * .5 + .5) * 255), 0, 255).astype(np.uint8)


def to8(a):
    return np.clip(np.round(a * 255), 0, 255).astype(np.uint8)


def ao_field(v, f, pts, nrm, rays=40, dist=.25, seed=1):
    """Ambient occlusion at points against a mesh."""
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    fs = [list(dict.fromkeys(q)) for q in f.tolist()]
    t = BVHTree.FromPolygons(v.tolist(), fs)
    rng = np.random.default_rng(seed); d = unit(rng.normal(size=(rays, 3)))
    out = np.zeros(len(pts))
    for i in range(len(pts)):
        n = nrm[i]; o = Vector((pts[i] + n * .0025).tolist()); h = 0; w = 0
        for r in d:
            c = float(r @ n)
            if c < 0: r = -r; c = -c
            c += .15
            hit = t.ray_cast(o, Vector(r.tolist()), dist); w += c
            if hit[0] is None: h += c
            else: h += c * min(1, hit[3] / dist)**.6 * .9
        out[i] = h / w
    return out


class Look:
    """Appearance parameters of a person."""
    def __init__(s, **k):
        s.tone = (.755, .585, .500); s.age = 32; s.hair = (.16, .105, .07); s.beard = .5; s.brow = 1.0; s.lips = (.66, .42, .385)
        s.red = 1.0; s.freckle = .3; s.iris = (.30, .38, .40); s.seed = 1; s.hairline = None; s.grey = 0; s.makeup = 0
        s.__dict__.update(k)


def hair_region(B, p, look, ext=0.):
    """Scalp coverage 0..1 (hairline) for points p, in units of this head."""
    e = (B.J[ID['eye_l']] + B.J[ID['eye_r']]) / 2; top = B.headtop
    H = top - e[1]; x = np.abs(p[..., 0]); y = p[..., 1] - e[1]; z = p[..., 2] - e[2]
    w = .078 * H / .115
    hl = look.hairline or {}
    front = hl.get('front', .60) * H; temple = hl.get('temple', .012)
    # forehead line: higher at the temples recess, then drops to the sideburn
    yl = front + temple * np.exp(-((x - .048) / .016)**2) - .25 * (x / .05)**2 * .010
    wob = .0035 * noise3(np.stack([p[..., 0], p[..., 1], p[..., 2]], -1), 160, 5) + .002 * noise3(p, 420, 6)
    f = sstep(-.004, .007, y - yl + wob)                                  # frontal part
    side = sstep(-.052, -.060, z + wob - .010 * sstep(0, -.03, y) + .012 * sstep(.030, .06, y) * -1)  # behind the temple line
    ear_z = -.085
    nape = -hl.get('nape', .078) - ext      # ext: the painted stubble runs out below the last cards
    low = sstep(nape - .008 - ext * .8, nape + .014, y + wob * 2 - .012 * np.minimum((x / .045)**2, 1.5))          # the neckline is rounded towards the ears
    # clear around and in front of the ear except the sideburn
    burn = np.exp(-((z + .070) / .007)**2) * sstep(-hl.get('burn', .030), -hl.get('burn', .030) + .012, y)
    behind = sstep(-.100, -.108, z + wob) * low
    above = sstep(.016, .026, y + wob) * side
    r = np.maximum(np.maximum(f * sstep(-.9, 1, 1.0 + 0 * y), above), np.maximum(behind, burn))
    earc = np.exp(-(((z + .088) / .020)**2 + ((y + .012) / .034)**2)**2) * sstep(.066 * H / .115, .072 * H / .115, x)
    r = r * (1 - sstep(.35, .6, earc))
    return np.clip(r, 0, 1) * (p[..., 1] > e[1] - .12)


def landmarks(B):
    """Heights of nose tip and lip line."""
    b = B.base; f = b.f[b.fgrp == 'body']; u = b.vt[b.fuv[b.fgrp == 'body']]
    L = mask_tex('lips', u) > .6; p = B.v[f[L]]
    my = p[p[:, 2] > np.percentile(p[:, 2], 60)][:, 1]; my = (my.min() + my.max()) / 2
    e = B.J[ID['eye_l']]; v = B.v[np.unique(f)]; q = v[(np.abs(v[:, 0]) < .01) & (v[:, 1] < e[1] - .015) & (v[:, 1] > my + .012)]
    return q[q[:, 2].argmax(), 1], my


def paint(B, uvF, faces, size, look, ao_mesh=None, detail=1.0, ao_rays=32):
    """Returns dict(albedo, normal, orm) uint8 images and the texel mask."""
    b = B.base; m = Mesh(B.v, b.f[faces], uvF, B.W); nrm_all = Mesh(B.v, b.f[b.fgrp == 'body']).calc_normals()
    c, t = m.tris()
    ao = np.ones(len(B.v)); u = np.unique(b.f[faces])
    if ao_mesh is not None: ao[u] = ao_field(ao_mesh[0], ao_mesh[1], B.v[u], nrm_all[u], ao_rays, .16)
    mhuv = b.vt[b.fuv[faces]]
    hw = B.W[:, [i for i, n in enumerate(NAMES) if n.startswith(('hand', 'thumb', 'index', 'middle', 'ring', 'pinky'))]].sum(1)
    arm = B.W[:, [i for i, n in enumerate(NAMES) if n.startswith(('upperarm', 'lowerarm'))]].sum(1)
    R = raster(uvF[c[..., 0], c[..., 1]], dict(p=B.v[t], n=nrm_all[t], mh=mhuv[c[..., 0], c[..., 1]], a=np.stack([ao, hw, arm], 1)[t]), size)
    M = R['mask']; p = R['p']; n = unit(R['n']); mu = R['mh']; AO = R['a'][..., 0]; hand = R['a'][..., 1]
    isface = (hand < .2) & (p[..., 1] > B.J[ID['neck_01'], 1] - .06)
    e = (B.J[ID['eye_l']] + B.J[ID['eye_r']]) / 2; ex = B.J[ID['eye_l'], 0]
    X = np.abs(p[..., 0]); Y = p[..., 1] - e[1]; Z = p[..., 2] - e[2]
    hs = (B.headtop - e[1]) / .115
    fr = sstep(-.055, -.015, Z)
    g = lambda x, y, sx, sy: np.exp(-((X - x * hs) / (sx * hs))**2 - ((Y - y * hs) / (sy * hs))**2) * fr
    lips = sstep(.35, .75, mask_tex('lips', mu)); ears = mask_tex('ears', mu); nails = sstep(.5, .9, mask_tex('fingernails', mu)) * hand
    sd = look.seed * 101
    mot = fbm(p, 28, 3, sd); mot2 = fbm(p, 130, 3, sd + 7); fine = fbm(p, 900, 2, sd + 9)
    al = np.ones(p.shape, np.float32) * np.array(look.tone, np.float32)
    al *= (1 + .045 * mot + .035 * mot2 + .03 * fine)[..., None]
    mulred = lambda k, c: 1 + np.clip(k, 0, 1)[..., None] * (np.array(c, np.float32) - 1)
    nose_y, mouth_y = landmarks(B); nose_y = (nose_y - e[1]) / hs; mouth_y = (mouth_y - e[1]) / hs
    blood = (.8 * g(.040, -.034, .020, .018) + .8 * g(0, nose_y, .016, .014) + .35 * g(0, mouth_y - .035, .02, .012) + .7 * ears + .25 * g(ex / hs, .012, .018, .008)) * min(look.red, 1.05)
    blood = blood * (1 + .5 * mot2)
    al *= mulred(blood * .75, (1.0, .80, .79))
    al *= mulred(hand * (.35 + .5 * np.clip(mot2, 0, 1)), (1.0, .90, .88))
    al *= mulred(g(0, .045, .05, .022) * .5, (1.02, 1.02, .97))
    al *= mulred(g(ex / hs, -.016, .017, .007) * (.35 + .01 * look.age), (.86, .80, .86))      # below the eyes
    al *= mulred(g(ex / hs - .016, -.002, .005, .005) * .5, (.90, .78, .76))                    # inner corner
    # freckles and moles
    d, r = worley(p, 330, sd + 3); al *= mulred(sstep(.20, .08, d) * (r > 1 - .25 * look.freckle) * (.4 + .6 * sstep(-.2, .4, mot)), (.90, .84, .80))
    d, r = worley(p, 42, sd + 4); al *= mulred(sstep(.055, .03, d) * (r > .86), (.55, .42, .38))
    if look.age > 55:
        d, r = worley(p, 95, sd + 5); al *= mulred(sstep(.35, .15, d + .1 * mot2) * (r > .88) * .38, (.84, .74, .66))
    # lips
    lc = np.array(look.lips, np.float32); ly = p[..., 1]
    la = lc * (1 + .07 * mot2 + .05 * noise3(p * [1, .25, 1], 1300, sd + 11))[..., None]
    al = al * (1 - lips[..., None]) + la * lips[..., None]
    al *= mulred(np.exp(-((Y / hs - mouth_y) / .0017)**2) * (X < .026 * hs) * fr * .7, (.55, .38, .38))
    # beard
    hair = np.array(look.hair, np.float32)
    jaw = sstep(-.046, -.060, Y / hs - .9 * np.maximum(X / hs - .030, 0) * 1.1 + .004 * mot) * isface
    mst = g(0, mouth_y + .016, .024, .0075)
    brd = np.clip(np.maximum(jaw * (1 - .0 * lips), mst), 0, 1) * (1 - lips) * sstep(-.128, -.112, Y / hs + .25 * Z) * (1 - sstep(.0, .5, ears)) * sstep(-.085, -.070, Z)
    brd = np.maximum(brd, sstep(-.083, -.074, Z) * sstep(-.056, -.066, Z) * sstep(-.055, -.045, Y / hs) * sstep(.0, -.01, Y / hs) * (1 - sstep(.1, .5, ears)) * isface * .9)
    brd *= (1 - .55 * g(.018, mouth_y - .012, .008, .007))
    if look.beard > 0:
        q = p * [1, .62, 1]; d, r = worley(q, 1500, sd + 21); d2, r2 = worley(q, 1250, sd + 23)
        dots = np.maximum(sstep(.48, .15, d) * (r > .15) * (.5 + .5 * r), sstep(.48, .15, d2) * (r2 > .2) * (.5 + .5 * r2))
        al *= mulred(brd * (.62 + .15 * mot2) * min(1, look.beard * 1.1), (.76, .78, .83))
        k = (brd * dots * min(1, .35 + look.beard * .75) * sstep(0, .3, brd * look.beard + .1))[..., None] * .55
        al = al * (1 - k) + hair * 1.1 * k
    # scalp below the hair
    sc = hair_region(B, p, look, .007) * isface if look.hairline != 'bald' else 0 * X
    d, r = worley(p, 1000, sd + 31); k = (sc * (.62 + .38 * sstep(.5, .2, d)) * (.92 if not look.grey else .7))[..., None]
    al = al * (1 - k) + (hair * .80 + .02) * k
    # nails
    al = al * (1 - .6 * nails[..., None]) + np.array(look.tone) * [1.04, .94, .93] * .6 * nails[..., None]
    al *= (1 - .42 * (1 - np.clip(AO, 0, 1)**1.0))[..., None] * mulred(1 - np.clip(AO, 0, 1), (1.03, .97, .96))
    t_ = (X / hs - .010) / .046; cy, th = brow_line(t_, hs, look)
    k = (np.exp(-((Y - cy) / np.maximum(th * .95, 1e-4))**2) * (t_ > -.06) * (t_ < 1.03) * fr * .34)[..., None]; al = al * (1 - k) + hair * k
    # strokes: brows and short hairs across the hairline
    img = Image.fromarray(to8(dilate(al, M) if False else al)).convert('RGB')
    strokes(B, m, img, look, size)
    al = np.asarray(img, np.float32) / 255
    # ---- relief (metres)
    d, _ = worley(p, 850, sd + 41); d2, _ = worley(p, 1500, sd + 42)
    porek = .55 + 1.1 * g(.030, -.030, .024, .022) + .9 * g(0, nose_y + .01, .016, .024) + .3 * g(0, .045, .05, .02)
    h = -2.6e-5 * sstep(.45, .1, d) * porek - 1.0e-5 * sstep(.5, .1, d2) + 1.6e-5 * fbm(p, 1500, 2, sd + 43) + 3e-5 * fbm(p, 420, 2, sd + 44)
    ag = np.clip((look.age - 22) / 45, 0, 1.3)
    q = p * [1, 1, 1]; wv = Y / hs + .004 * noise3(p, 45, sd + 45)
    fl = sum(np.exp(-((wv - y0) / .0011)**2) * a for y0, a in ((.034, .8), (.042, 1), (.050, .9), (.057, .5))) * np.exp(-(X / (.036 * hs))**4) * fr
    h = h - 1.5e-4 * ag * fl * (.7 + .5 * mot2)
    # crow's feet
    cx, cy = X - (ex + .017 * hs), Y - .001; an = np.arctan2(cy, cx); rr = np.hypot(cx, cy)
    cf = np.maximum(0, np.cos(an * 9 + 1.5 * mot2))**6 * sstep(.004, .010, rr) * sstep(.030, .016, rr) * (cx > 0) * fr
    h -= 1.3e-4 * ag * cf
    ue = np.exp(-((Y / hs + .0135 + .25 * (X / hs - ex / hs)**2 / .02) / .0011)**2) * np.exp(-((X - ex) / .015)**2) * fr
    h -= 1.1e-4 * (.3 + ag) * ue
    h -= 2.2e-4 * ag * np.exp(-((X / hs - (.021 + .45 * (-.036 - Y / hs))) / .0016)**2) * sstep(-.072, -.062, Y / hs) * sstep(-.036, -.044, Y / hs) * fr
    h += lips * (-5e-5 * np.abs(np.sin(p[..., 0] * 2600 + 3 * mot2)) + 2e-5 * fine)
    # finger creases
    for s in 'lr':
        for f in ('thumb', 'index', 'middle', 'ring', 'pinky'):
            for kk in (2, 3):
                j = B.J[ID[f'{f}_0{kk}_{s}']]; ax = unit(j - B.J[ID[f'{f}_0{kk-1}_{s}']])
                r2 = ((p - j)**2).sum(-1); w = np.exp(-r2 / .010**2) * hand
                if w.max() < .05: continue
                x = (p - j) @ ax
                h -= 1.0e-4 * w * (np.exp(-(x / .0007)**2) + .8 * np.exp(-((x - .0026) / .0006)**2) + .8 * np.exp(-((x + .0026) / .0006)**2))
                al *= mulred(w * .35, (1.0, .88, .86))
    h += brd * look.beard * 2.5e-5 * sstep(.5, .15, worley(p, 950, sd + 21)[0]) * 1.5
    nm = height_to_normal(h * detail, p, M)
    ro = .54 + .05 * sstep(.45, .1, d) * porek - .10 * g(0, .0, .018, .05) - .07 * g(0, .045, .045, .02) - .05 * g(.035, -.025, .02, .015) + .05 * mot2 + .03 * fine
    ro = ro * (1 - lips) + .40 * lips; ro = ro * (1 - nails) + .32 * nails; ro += .10 * brd * look.beard + .08 * hand * (1 - nails) + .2 * sc
    orm = np.stack([np.clip(AO, 0, 1), np.clip(ro, .25, 1), np.zeros_like(ro)], -1)
    return dict(albedo=to8(dilate(al, M)), normal=enc_normal(dilate(nm, M)), orm=to8(dilate(orm, M)), mask=M)


def brow_line(t, hs, look):
    """Centre height and half thickness of the brow, t from the inner end (0) to the tail (1); nearly level at the inner end, or the face looks angry."""
    return (.0212 + .0060 * np.sin(np.clip(t, 0, 1) * np.pi * .66) - .0085 * np.clip(t - .62, 0, 1)) * hs, np.interp(t, [-.1, .08, .4, .75, 1.05], [.0014, .0036, .0041, .0029, .0006]) * hs * look.brow


def strokes(B, m, img, look, size):
    """Draws individual hairs (brows, hairline) through the local uv Jacobian."""
    rng = np.random.default_rng(look.seed + 5); dr = ImageDraw.Draw(img, 'RGBA')
    c, t = m.tris(); P = B.v[t]; U = m.uv[c[..., 0], c[..., 1]] * [size, -size] + [0, size]
    ctr = P.mean(1); e = (B.J[ID['eye_l']] + B.J[ID['eye_r']]) / 2; ex = B.J[ID['eye_l'], 0]
    hs = (B.headtop - e[1]) / .115; area = np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1) / 2
    X = np.abs(ctr[:, 0]); Y = ctr[:, 1] - e[1]; Z = ctr[:, 2] - e[2]
    hair = np.array(look.hair); w = max(1, round(size / 2048))
    def draw(sel, n, dfun, keep, L, col, a):
        ix = np.nonzero(sel)[0]
        if not len(ix): return
        pr = area[ix] / area[ix].sum(); T = rng.choice(ix, n, p=pr)
        r = rng.random((n, 2)); fl = r.sum(1) > 1; r[fl] = 1 - r[fl]
        for k in range(n):
            q = T[k]; p0 = P[q, 0]; E = np.stack([P[q, 1] - p0, P[q, 2] - p0], 1); p = p0 + E @ r[k]
            kv = keep(p)
            if rng.random() > kv: continue
            d = dfun(p); J = np.linalg.lstsq(E, d, rcond=None)[0]; uvE = np.stack([U[q, 1] - U[q, 0], U[q, 2] - U[q, 0]], 1)
            s = U[q, 0] + uvE @ r[k]; dv = uvE @ J
            l = L * rng.uniform(.6, 1.15); bend = rng.normal(0, .12); perp = np.array([-dv[1], dv[0]])
            pts = [tuple(s + dv * l * x + perp * l * bend * x * x) for x in (0, .33, .66, 1)]
            cc = np.clip(col * rng.uniform(.7, 1.35), 0, 1); cc = cc * (1 - look.grey * (rng.random() < .8)) + look.grey * .62 * (rng.random() < .8)
            dr.line(pts[:3], fill=(*[int(x * 255) for x in np.clip(cc, 0, 1)], int(a * 255)), width=w)
            dr.line(pts[2:], fill=(*[int(x * 255) for x in np.clip(cc, 0, 1)], int(a * 130)), width=w)
    def browc(x):   # centre line height and half thickness over |x|
        t = (x / hs - .010) / .046
        return brow_line(t, hs, look)
    def kb(p):
        x = abs(p[0]); cy, th = browc(x); t = (x / hs - .010) / .046
        return float(np.exp(-((p[1] - e[1] - cy) / max(th, 1e-4))**4)) * (1 if -.05 < t < 1.03 else 0)
    def db(p):
        s = np.sign(p[0]); t = np.clip((abs(p[0]) / hs - .010) / .046, 0, 1); cy, _ = browc(abs(p[0]))
        up = .95 * (1 - t)**1.5 - .40 * t - .6 * (p[1] - e[1] - cy) / .005 * t; return unit(np.array([s, up, -.5 * t]))
    sel = (Y > .008 * hs) & (Y < .045 * hs) & (X < .064 * hs) & (Z > -.05)
    draw(sel, int(7500 * size / 2048), db, kb, .0070 * hs, hair * .80, .62 if size > 1100 else .7)
    if look.hairline != 'bald':
        kh = lambda p: float(np.clip(.6 - 1.2 * abs(hair_region(B, np.array(p)[None], look)[0] - .5), 0, 1))
        dh = lambda p: unit(np.array([p[0] * 3, .35, -.8]) if p[1] - e[1] > .03 else np.array([0, -1., -.4]))
        sel = (Y > -.09) & (Y < .095 * hs) & (Z < .02)
        draw(sel, int(9000 * size / 2048), dh, kh, .008, hair, .6)


def eye_texture(look, size=512):
    """Polar iris in the centre: uv radius .5 = 90 degrees from the pupil axis (front hemisphere)."""
    y, x = np.mgrid[0:size, 0:size]; x = (x + .5) / size * 2 - 1; y = 1 - (y + .5) / size * 2
    r = np.hypot(x, y); a = np.arctan2(y, x); ir = .255; pu = .090
    P = lambda *q: np.stack(np.broadcast_arrays(*q), -1)
    vein = np.zeros_like(r)
    for k in range(3):
        nn = noise3(P(x + .2 * noise3(P(x, y, 0 * x), 5, k), y, 0 * x + k), 5 + 3 * k, 50 + k); vein += np.exp(-(nn / .03)**2) * (.5 / (k + 1))
    scl = np.array([.86, .83, .80]) * (1 - .10 * sstep(.35, .95, r))[..., None]
    scl = scl * (1 - (vein * sstep(.38, .9, r) * .16)[..., None] * np.array([.1, .55, .55]))
    scl = scl * (1 - sstep(.45, 1, np.abs(x))[..., None] * np.array([.04, .10, .12]))
    c = np.cos(a); s = np.sin(a); t = np.clip((r - pu) / (ir - pu), 0, 1)
    fib = fbm(P(c * 9, s * 9, t * .7), 1.6, 4, look.seed) ; fib2 = np.abs(noise3(P(c * 22, s * 22, t * .8), 1.3, 9))
    base = np.array(look.iris); inner = base * .7 + np.array([.34, .22, .10]) * .45
    kk = sstep(.55, .12, t + .25 * fib)[..., None]
    I = (base * (1 - kk) + inner * kk) * (1 + .75 * fib - .55 * fib2 + .25 * np.exp(-((t - .33) / .08)**2))[..., None]
    I *= (1 - .75 * sstep(.80, 1.0, t))[..., None]
    I *= (1 - .55 * sstep(.15, 1.0, y / ir))[..., None]      # shade of the upper lid and refraction
    I *= (1 + .35 * sstep(.1, .9, -y / ir) * sstep(.1, .6, t))[..., None]
    k = sstep(ir + .012, ir - .012, r)[..., None]; col = scl * (1 - k) + np.clip(I, 0, 1) * k
    k = sstep(pu + .008, pu - .008, r)[..., None]; col = col * (1 - k) + .012 * k
    return to8(np.clip(col, 0, 1))
