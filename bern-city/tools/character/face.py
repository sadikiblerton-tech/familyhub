"""Puts the face of a photo on the player. The photo and the result stay out of the repository (private/, git-ignored).

python tools/character/face.py <rocketbox folder> <photo> x0,y0,x1,y1   (box around the head)   -> test-out/character/raw/player.glb
"""
import os, subprocess, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import gaussian_filter, map_coordinates
import rocketbox as RB
from body import ID
from geom import dilate, raster as raster_, sstep

raster = lambda uv, vals, size: raster_(uv, dict(a=vals), size)['a']
HERE = os.path.dirname(os.path.abspath(__file__)); FACEPY = os.environ.get('FACEPY', '/home/user/venv-face/bin/python'); TMP = RB.ROOT + '/private/'; os.makedirs(TMP, exist_ok=True)
LIPS = [61, 291, 0, 17, 13, 14, 37, 267, 84, 314, 78, 308]


def landmarks(img, out, box=None): subprocess.run([FACEPY, HERE + '/landmarks.py', img, out] + ([box] if box else []), check=True, capture_output=True); return np.load(out)


def front(P, size=1400):
    """Front view of the head without perspective: picture and, per pixel, nothing else is needed since x and y are the position."""
    v, tr = P['v'], P['tr']; ey = P['J'][ID['eye_l'], 1]; c = np.array([0, ey - .02]); S = .34; z = v[tr][:, :, 2].mean(1); nrm = np.cross(v[tr[:, 1]] - v[tr[:, 0]], v[tr[:, 2]] - v[tr[:, 0]])[:, 2]; keep = P['head'] & (nrm > 0); o = np.where(keep)[0][np.argsort(z[keep])]
    q = (v[tr[o]][:, :, :2] - c) / S + .5; vals = np.concatenate([P['uv'][o]], 2); a = raster(q, vals, size); t = P['tex']['head', 'color'][..., :3] / 255.; H = t.shape[0]; im = np.stack([map_coordinates(t[..., k], [(1 - a[..., 1]) * H, a[..., 0] * H], order=1, mode='nearest') for k in range(3)], 2)
    im = np.where((np.abs(a[..., :2]).sum(2) > 0)[..., None], im, .5); return im, c, S


def edit_face(P, photo, box):
    im, c, S = front(P); N = im.shape[0]; f = TMP + 'front.png'; Image.fromarray((np.clip(im * 1.15, 0, 1) * 255).astype('u1')).save(f); la = landmarks(f, TMP + 'front.npy'); A = np.stack([(la[:, 0] / N - .5) * S + c[0], (.5 - la[:, 1] / N) * S + c[1]], 1)
    lp = landmarks(photo, TMP + 'photo.npy', box); Ph = np.asarray(Image.open(photo).convert('RGB'), 'f4') / 255.; B = lp[:, :2] * [1, -1]
    # photo to metres: rotation, scale and shift that fit best over the whole face, width and height alike
    a0, b0 = A.mean(0), B.mean(0); U, D_, Vt = np.linalg.svd((A - a0).T @ (B - b0)); Rt = U @ Vt; k = D_.sum() / ((B - b0) ** 2).sum(); W = (B - b0) @ Rt.T * k + a0; W[:, 0] -= W[:, 0].mean() - A[:, 0].mean()
    sym = lambda q: q
    d = W - A
    # a face is not exactly frontal in a snapshot: use the mean of left and right for the shape
    from scipy.spatial import cKDTree
    m = cKDTree(A).query(A * [-1, 1])[1]; d = (d + d[m] * [-1, 1]) / 2; print('Abweichung der Gesichtspunkte cm: im Mittel %.2f, hoechstens %.2f' % (np.linalg.norm(d, axis=1).mean() * 100, np.linalg.norm(d, axis=1).max() * 100))
    ring = np.array([[np.cos(t) * .125, np.sin(t) * .165] for t in np.linspace(0, 2 * np.pi, 40, endpoint=False)]) + [0, A[:, 1].mean() + .01]
    warp = RBFInterpolator(np.r_[A, ring], np.r_[d * .9, np.zeros((40, 2))], smoothing=2e-5, kernel='thin_plate_spline')
    v = P['v']; ez = P['J'][ID['eye_l'], 2]; hw = P['W'][:, [ID['head'], ID['eye_l'], ID['eye_r'], ID['neck_01']]].sum(1); near = (hw > .3) & (v[:, 2] > ez - .11); q = v[near]; dd = warp(q[:, :2]) * (sstep(ez - .10, ez - .035, q[:, 2]) * hw[near])[:, None]; eyeW = P['W'][near][:, [ID['eye_l'], ID['eye_r']]]
    for j, s in enumerate(('eye_l', 'eye_r')):
        i = ID[s]; w = eyeW[:, j] > .5; mv = warp(P['J'][i][None, :2])[0]; dd[w] = mv; P['J'][i, :2] += mv
    v0 = v.copy(); v[near, :2] += dd; P['whole'].v = v; P['whole'].normals_override = P['whole'].normals_override
    # ---- colour
    T = P['tex']['head', 'color']; H = T.shape[0]; h = P['head'] & ~P['eye']; uvt = P['uv'][h]; val = np.concatenate([v0[P['tr'][h]], P['whole'].normals_override[P['tr'][h]]], 2); r = raster(uvt, val, H); pos = r
    have = np.abs(pos[..., :3]).sum(2) > 0; px, py, pz, nz = pos[..., 0], pos[..., 1], pos[..., 2], pos[..., 5]; inv = RBFInterpolator(A, lp[:, :2], smoothing=1e-3, kernel='thin_plate_spline', neighbors=60); oval = A[[10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]]
    cx, cy = oval[:, 0].mean(), oval[:, 1].mean(); ang = np.arctan2(py - cy, px - cx); oa = np.arctan2(oval[:, 1] - cy, oval[:, 0] - cx); o = np.argsort(oa); rad = np.interp(ang, np.r_[oa[o][-1] - 2 * np.pi, oa[o], oa[o][0] + 2 * np.pi], np.hypot(oval[:, 0] - cx, oval[:, 1] - cy)[np.r_[o[-1], o, o[0]]]); rel = np.hypot(px - cx, py - cy) / rad
    mask = have & (rel < 1.12) & (pz > ez - .075) & (nz > -.05); ys, xs = np.where(mask); pt = np.zeros((H, H, 2)); step = inv(np.stack([px[mask], py[mask]], 1)); pt[mask] = step
    col = np.zeros((H, H, 3), 'f4'); col[mask] = np.stack([map_coordinates(Ph[..., k], [step[:, 1], step[:, 0]], order=3, mode='nearest') for k in range(3)], 1).clip(0, 1); lin = lambda a: np.power(np.clip(a, 0, 1), 2.2); col = lin(col); base = lin(T[..., :3] / 255.)
    w3 = lambda a, s: gaussian_filter(a * mask[..., None], (s, s, 0)) / (gaussian_filter(mask.astype('f4'), s)[..., None] + 1e-4)
    # the side turned away from the light takes the other half of the face; texture coordinates are mirror images of each other
    lum = lambda a: a @ np.array([.2126, .7152, .0722]); L = lum(col); left, right = np.median(L[mask & (px < -.02) & (rel < .8)]), np.median(L[mask & (px > .02) & (rel < .8)]); dark = 1 if right < left else -1; print('Helligkeit der Gesichtshaelften %.3f %.3f' % (left, right)); flip = col[:, ::-1]; fm = mask & mask[:, ::-1]
    t = np.where(fm, sstep(-.013, -.002, px * dark), 0)[..., None]; own = col * np.clip(lum(w3(flip, H / 60)) / (lum(w3(col, H / 60)) + 1e-3), .6, 3.5)[..., None]; col = col * (1 - t) + (flip * .97 + own * .03) * t
    # remaining large-scale light: level it against the evenly lit original, in brightness only, and leave the beard alone
    skin = mask & (rel < .85) & (py > A[1, 1]) ; gain = np.median(base[skin], 0) / np.median(col[skin], 0); print('Farbabgleich', gain.round(2)); g2 = gain * .78 + gain.mean() * .22; col = np.clip(col * g2, 0, 1)
    nose = (sstep(.018, .009, np.abs(px)) * sstep(A[61, 1] + .016, A[61, 1] + .024, py) * sstep(A[168, 1] + .02, A[168, 1] + .004, py) * mask)[..., None]; nb = base * (np.median(col[skin], 0) / np.median(base[skin], 0)); col = col * (1 - .8 * nose) + nb * .8 * nose
    up = sstep(A[1, 1] - .012, A[1, 1] + .01, py); ratio = lum(w3(base, H / 24)) / (lum(w3(col, H / 24)) + 1e-3); col *= (1 + (np.clip(ratio, .7, 1.5) - 1) * up * .6)[..., None]
    hi = sstep(1.04, .84, rel) * sstep(-.02, .25, nz); hair = A[10, 1]; fade = np.where(py > hair - .022, sstep(hair + .004, hair - .016, py), 1); alpha = np.where(mask, hi * fade, 0); alpha = gaussian_filter(alpha, H / 400) * have
    # skin tone outside of the face follows the photo, hair gets the darker shade of the photo
    b2 = base.copy(); sk = (base[..., 0] > base[..., 2] * 1.45) & (lum(base) > .10); tone = np.median(col[skin], 0) / np.median(base[skin], 0); sm = gaussian_filter(sk.astype('f4'), H / 300)[..., None]; b2 *= 1 + (tone - 1) * sm; hm = gaussian_filter(((lum(base) < .075) & have & (py > A[152, 1] + .03)).astype('f4'), H / 300)[..., None]; b2 *= 1 - .55 * hm
    # beard shadow under the jaw continues what the photo shows along the chin
    jaw = mask & (rel > .86) & (rel < .97) & (py < A[61, 1] - .01); bc = np.median(col[jaw], 0); under = have & (py < A[61, 1] + .005) & (py > A[152, 1] - .012) & (rel > .9) & (pz > ez - .075); bw = gaussian_filter((under * sstep(1.45, 1.0, rel)).astype('f4'), H / 120)[..., None] * have[..., None]; n = np.random.default_rng(3).normal(0, 1, (H, H)); n = gaussian_filter(n, .8); n = 1 + .22 * n[..., None] / n.std() * .6; b2 = b2 * (1 - bw * .45) + bc * n * bw * .45
    band = have & (pz > ez - .085); side = (sstep(.74, .90, rel) * sstep(1.22, 1.02, rel) * sstep(A[61, 1] + .030, A[61, 1] - .012, py) * band).astype('f4'); side = gaussian_filter(side, H / 250)[..., None]; streak = np.random.default_rng(5).normal(0, 1, (H, H)); streak = gaussian_filter(streak, (1.6, .7)); streak = np.clip(.5 + streak / streak.std() * .55, 0, 1)[..., None]; out = b2 * (1 - alpha[..., None]) + col * alpha[..., None]; out = out * (1 - side * (.30 + .42 * streak)) + bc * .35 * side * .25; out = np.clip(out, 0, 1) ** (1 / 2.2); T = T.copy(); T[..., :3] = np.where(have[..., None], out * 255, T[..., :3]).astype('u1'); P['tone'] = tone
    eyebox = T[int(.84 * H):].copy(); T[..., :3] = dilate(T[..., :3], have | (np.mgrid[0:H, 0:H][0] > .6 * H)); T[int(.84 * H):] = eyebox
    # eyes: brown, whites in the shade of the lids
    e = P['uv'][P['eye']].reshape(-1, 2); a, b = e.min(0), e.max(0); x0, x1 = (np.array([a[0], b[0]]) * H).astype(int); y0, y1 = ((1 - np.array([b[1], a[1]])) * H).astype(int); E = T[y0:y1, x0:x1, :3].astype('f4'); s_ = E.max(2) - E.min(2); yy, xx = np.mgrid[0:E.shape[0], 0:E.shape[1]]; dk = E.mean(2) < 60; yc, xc = np.median(yy[dk & (E[..., 0] < E[..., 2] * 1.5)]), np.median(xx[dk & (E[..., 0] < E[..., 2] * 1.5)]); R = np.hypot(yy - yc, xx - xc) / E.shape[0]; P['iris'] = (xc, yc); iw = sstep(.19, .15, R)[..., None]; lumE = E.mean(2, keepdims=True); E = E * (1 - iw) + np.clip(lumE * np.array([.62, .40, .26]), 0, 255) * iw; T[y0:y1, x0:x1, :3] = E.astype('u1')
    P['tex']['head', 'color'] = T; nm = P['tex']['head', 'normal'].astype('f4'); flat = np.array([128, 128, 255.]); nm[..., :3] = nm[..., :3] * (1 - alpha[..., None] * .35) + flat * alpha[..., None] * .35; P['tex']['head', 'normal'] = nm.astype('u1')
    Image.fromarray(T[..., :3]).save(TMP + 'head.png')


def edit_clothes(P):
    """Other colours for jacket, shirt, trousers and shoes, and quilting on the jacket."""
    T = P['tex']['body', 'color'].copy(); c = np.power(T[..., :3] / 255., 2.2); H = c.shape[0]; yy, xx = (np.mgrid[0:H, 0:H] + .5) / H; L = c @ np.array([.2126, .7152, .0722]); mean = lambda s: gaussian_filter(L, H / s) + 2e-3; rel = np.clip(L / mean(40), .4, 1.9); sat = (c.max(2) - c.min(2)) / (c.max(2) + 1e-3)
    hands, legs, shoe, shirt, coat = P['regions']
    def dye(m, rgb, k): c[m] = np.array(rgb) * (1 + (rel[m] - 1) * k)[:, None]
    dye(coat, (.0115, .0115, .0135), .35); dye(shirt, (.30, .25, .135), .55); dye(legs, (.27, .225, .12), .45); dye(shoe, (.55, .47, .43), .8); sole = shoe & (L < .02); c[sole] = np.array([.42, .39, .36]) * np.clip(.7 + .3 * rel[sole], .5, 1.2)[:, None]; c[hands] *= P['tone'] ** .8
    T[..., :3] = (np.clip(c, 0, 1) ** (1 / 2.2) * 255).astype('u1'); P['tex']['body', 'color'] = T
    bod = np.isin(P['mi'], np.unique(P['mi'][(P['W'][P['tr']][:, :, ID['thigh_l']] > .5).all(1)])); r = raster(P['uv'][bod], P['v'][P['tr'][bod]], H); pos = r; y = pos[..., 1]; nm = P['tex']['body', 'normal'].astype('f4'); w = (y / .085) % 1; puff = np.cos(np.pi * w) * np.abs(np.cos(np.pi * w)) ** .6; down = np.sign(np.gradient(y, axis=0)); m = gaussian_filter(coat.astype('f4'), 2) * (y > .5)
    nm[..., 1] = np.where(m > .5, 128 + (nm[..., 1] - 128) * .45 + puff * 62 * down * -1, nm[..., 1]); nm[..., 0] = np.where(m > .5, 128 + (nm[..., 0] - 128) * .45, nm[..., 0]); P['tex']['body', 'normal'] = np.clip(nm, 0, 255).astype('u1'); seam = np.exp(-(np.minimum(w, 1 - w) / .05) ** 2) * (m > .5); T[..., :3] = (T[..., :3] * (1 - .25 * seam[..., None])).astype('u1')
    s = P['tex']['body', 'specular']
    if s is not None: s = s.copy(); s[coat] = 95; P['tex']['body', 'specular'] = s
    Image.fromarray(T[..., :3]).save(TMP + 'cloth.png')


if __name__ == '__main__':
    src, photo, box = sys.argv[1:4]
    def edit(P): edit_face(P, photo, box); edit_clothes(P)
    RB.convert(src, 'Male_Adult_07', 'player', 2048, edit)
