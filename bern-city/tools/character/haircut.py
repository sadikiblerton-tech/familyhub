"""A short cut, combed back, for the figure of the player: cards that start on the painted scalp and follow the skull at a given height."""
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree
from body import ID
from geom import Mesh, unit, sstep
from hair import strand_texture


def cards(P, top=880, side=420, seed=11):
    """Returns the mesh and the picture of the strands."""
    rng = np.random.default_rng(seed); J, v, tr, uv, W = P['J'], P['v'], P['tr'], P['uv'], P['W']; eye = (J[ID['eye_l']] + J[ID['eye_r']]) / 2
    base = np.power(P['tex']['head', 'color'][..., :3] / 255., 2.2) @ np.array([.2126, .7152, .0722]); H = base.shape[0]; base = gaussian_filter(base, H / 256)
    hf = np.where(P['head'] & ~P['eye'])[0]; a = v[tr[hf]]; area = np.linalg.norm(np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]), axis=1); N = 60000; t = rng.choice(len(hf), N, p=area / area.sum()); r = rng.random((N, 2)); f = r.sum(1) > 1; r[f] = 1 - r[f]; b = np.column_stack([1 - r.sum(1), r])
    nn = P['whole'].normals_override; p = (a[t] * b[:, :, None]).sum(1); n = unit((nn[tr[hf]][t] * b[:, :, None]).sum(1)); q = (uv[hf][t] * b[:, :, None]).sum(1) % 1; dark = map_coordinates(base, [(1 - q[:, 1]) * H, q[:, 0] * H], order=1, mode='nearest'); rel = p - eye
    isle = (dark < .085) & (n[:, 1] > -.5) & ((rel[:, 1] > .042) | ((rel[:, 2] < -.062) & (rel[:, 1] > -.045)))
    S, SN = p[isle], n[isle]; tree = cKDTree(S); print('Kopfhaut', isle.sum(), S.min(0).round(3), S.max(0).round(3), 'Auge', eye.round(3)); whole = cKDTree(p)
    crown = S[:, 1].max(); up = lambda x: sstep(crown - .062, crown - .034, x[:, 1]) * sstep(eye[2] - .175, eye[2] - .13, x[:, 2])   # 1 on top, 0 at the sides and the nape
    def pick(w, k):
        i = rng.choice(len(S), min(int((w > 0).sum()), k * 14), replace=False, p=w / w.sum()); out = []; t_ = cKDTree(S[i]); alive = np.ones(len(i), bool)
        R = np.sqrt(len(i) / k) * np.median(t_.query(S[i], 2)[0][:, 1]) * 1.05
        for j in range(len(i)):
            if alive[j]: out.append(i[j]); alive[t_.query_ball_point(S[i[j]], R)] = False
        return np.array(out[:k])
    def smooth(x, k=40):
        d, j = whole.query(x, k); w = np.exp(-(d / .012) ** 2)[..., None]; w /= w.sum(1, keepdims=True); m = unit((n[j] * w).sum(1)); c = (p[j] * w).sum(1); return x - m * ((x - c) * m).sum(1, keepdims=True), m
    V, F, U, WW = [], [], [], []; z0 = S[:, 2].max()
    def grow(i, seg, length, height, width, tiles, back):
        x, m = S[i].copy(), SN[i]; L = length(x) * rng.uniform(.8, 1.15, len(i)); hh = height(x) * rng.uniform(.25, 1.0, len(i)) ** .8; wd = width * rng.uniform(.8, 1.25, len(i)); sway = rng.normal(0, .10, len(i)); rows = []
        for k in range(seg + 1):
            s = k / seg; y, m = smooth(x); lift = hh * (sstep(0, .45, s) * (1 - .28 * s ** 2)) + .0006; d = back(y); d = d - m * (d * m).sum(1, keepdims=True); d = unit(d); side_ = unit(np.cross(m, d)); d = unit(d + side_ * sway[:, None] * (1 + s)); side_ = unit(np.cross(m, d)); c = y + m * lift[:, None]; w = (wd * (1 - .45 * s ** 2) / 2)[:, None]; roll = m * (np.sign(sway) * .25)[:, None]
            rows.append(np.stack([c - (side_ + roll) * w, c + (side_ + roll) * w], 1)); x = y + d * (L / seg)[:, None]
        R = np.stack(rows, 1); o = sum(len(q_) for q_ in V); m_ = len(i); V.append(R.reshape(-1, 3)); tl = rng.choice(tiles, m_); fl = rng.random(m_) < .5
        for k in range(seg):
            at = o + np.arange(m_) * (seg + 1) * 2 + k * 2; F.append(np.stack([at, at + 1, at + 3, at + 2], 1)); u0, u1 = (tl + .03) / 8, (tl + .97) / 8; u0, u1 = np.where(fl, u1, u0), np.where(fl, u0, u1); v0, v1 = 1 - k / seg * .98 - .01, 1 - (k + 1) / seg * .98 - .01
            U.append(np.stack([np.stack([u0, np.full(m_, v0)], 1), np.stack([u1, np.full(m_, v0)], 1), np.stack([u1, np.full(m_, v1)], 1), np.stack([u0, np.full(m_, v1)], 1)], 1))
    front = lambda x: sstep(z0 - .075, z0 - .01, x[:, 2]); u_ = up(S)
    grow(pick(.02 + sstep(.15, .5, u_), top), 3, lambda x: .030 + .026 * front(x), lambda x: (.005 + .012 * front(x)) * (.35 + .65 * up(x)) + .003, .0095, [1, 2, 3, 4, 5, 6], lambda x: np.stack([x[:, 0] * 1.5, np.full(len(x), .05), np.full(len(x), -1.)], 1))
    grow(pick(sstep(.02, .2, u_) * sstep(.9, .5, u_), side), 1, lambda x: .011 + .012 * up(x), lambda x: .0010 + .003 * up(x), .009, [4, 5, 6], lambda x: np.stack([np.zeros(len(x)), np.full(len(x), -.30), np.full(len(x), -1.)], 1))
    V, F, U = np.concatenate(V), np.concatenate(F), np.concatenate(U); WW = np.zeros((len(V), W.shape[1])); WW[:, ID['head']] = 1
    print('Haare: Karten', len(F))
    st = strand_texture(1024, 4, (.20, .165, .145), 0., 1.5).astype('f4')
    # every strand leaves the skin at its own place: no straight edge along the hairline, and gaps between the strands towards the tip
    y = (np.arange(1024) / 1024)[:, None]; c_ = gaussian_filter(rng.normal(0, 1, 1024), 2.2); c_ = .5 + c_ / c_.std() * .28; g_ = gaussian_filter(rng.normal(0, 1, (1024, 1024)), (60, 2.4)); g_ /= g_.std(); root = sstep(0, .05, y - np.clip(c_, 0, 1)[None] * .16); st[:, :896, 3] *= (root * np.clip(1.25 + .8 * g_ - .7 * y, 0, 1))[:, :896]; st[..., :3] *= (.62 + .5 * y)[..., None]; st = np.clip(st, 0, 255).astype('u1')
    # locks: groups of strands lighter and darker than their neighbours
    lk = gaussian_filter(rng.normal(0, 1, 1024), 5); st = st.astype('f4'); st[..., :3] *= np.clip(1 + .38 * lk / lk.std(), .45, 1.9)[None, :, None]; return Mesh(V, F, U, WW), np.clip(st, 0, 255).astype('u1')
