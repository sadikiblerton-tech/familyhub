"""Measure carriageway edges from LiDAR ground returns: points are stacked along each road section and the cross profile is
searched for the kerb step (height) and, as fallback, the asphalt -> grass change of the near-infrared intensity."""
from common import *
from scipy.spatial import cKDTree
class Ground:
    def __init__(s):
        a = np.load(RAW + 'ground.npy', mmap_mode='r'); s.x = np.array(a[:, 0]) + CTX[0]; s.z = np.array(a[:, 1]) + CTX[1]; s.h = np.array(a[:, 2]); s.i = np.array(a[:, 3])
        c = s.cell(s.x, s.z); o = np.argsort(c, kind='stable'); s.x, s.z, s.h, s.i = s.x[o], s.z[o], s.h[o], s.i[o]; s.st = np.searchsorted(c[o], np.arange(1101 * 1001 + 1))
    def cell(s, x, z): return np.clip((z - CTX[1]).astype(int), 0, 1000) * 1101 + np.clip((x - CTX[0]).astype(int), 0, 1100)
    def near(s, p, r):
        """Indices of points within ~r of polyline samples p."""
        k = int(np.ceil(r)); g_ = np.arange(-k, k + 1); gx, gz = np.meshgrid(g_, g_); q = p[::max(1, int(1.5 / max(.1, np.hypot(*(p[1] - p[0])[:2]))))]
        c = np.unique(s.cell((q[:, 0, None] + gx.ravel()).ravel(), (q[:, 1, None] + gz.ravel()).ravel())); return np.concatenate([np.arange(s.st[i], s.st[i + 1]) for i in c] or [np.zeros(0, int)])
def profile_edges(G, pts, tmin=1.6, tmax=7.5, win=10.):
    """-> list of (s, left_edge, right_edge, how_l, how_r) ; edges are signed t, right positive, nan = not found."""
    p = resample(pts, .5); 
    if len(p) < 6: return []
    ix = G.near(p, tmax + 1.5); 
    if len(ix) < 200: return []
    t = np.gradient(p[:, :2], axis=0); t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]; d, k = cKDTree(p[:, :2]).query(np.stack([G.x[ix], G.z[ix]], 1)); dx, dz = G.x[ix] - p[k, 0], G.z[ix] - p[k, 1]
    lat = -dx * t[k, 1] + dz * t[k, 0]; s = k * .5; ok = (np.abs(dx * t[k, 0] + dz * t[k, 1]) < .6) & (np.abs(lat) < tmax + 1.4); ix, lat, s = ix[ok], lat[ok], s[ok]; L = (len(p) - 1) * .5
    # longitudinal grade removed with the centre strip
    c = np.abs(lat) < 1.5; 
    if c.sum() < 50: return []
    ss = np.arange(0, L + .01, 1.); cen = np.array([np.median(G.h[ix][c][np.abs(s[c] - q) < 1.5]) if (np.abs(s[c] - q) < 1.5).sum() > 3 else np.nan for q in ss]); m = ~np.isnan(cen); h = G.h[ix] - np.interp(s, ss[m], cen[m]); I = G.i[ix]
    b = np.arange(-tmax - 1.4, tmax + 1.41, .1); nb = len(b) - 1; out = []
    for a in np.arange(0, max(L - win, 0) + .01, win / 2):
        w = (s >= a) & (s <= a + win); j = ((lat[w] - b[0]) / .1).astype(int); j = np.clip(j, 0, nb - 1); n = np.bincount(j, minlength=nb); H = np.bincount(j, h[w], nb) / np.maximum(n, 1); J = np.bincount(j, I[w], nb) / np.maximum(n, 1); bc = (b[:-1] + b[1:]) / 2
        v = n > 1
        if v.sum() < nb * .4: continue
        H, J = np.interp(bc, bc[v], H[v]), np.interp(bc, bc[v], J[v]); r = [a + win / 2]; how = []
        for sg in (-1, 1):
            tt = np.arange(.3, tmax + 1.2, .1); y = np.interp(sg * tt, bc, H); q = np.interp(sg * tt, bc, J); road_i = np.median(q[:12]); e, hw = np.nan, ''
            f = np.polyfit(tt[tt < 1.8], y[tt < 1.8], 1); 
            for u in range(int((tmin - .3) * 10), len(tt) - 6):
                st = y[u + 2:u + 6].mean() - y[max(0, u - 5):u - 1].mean() - np.clip(f[0], -.06, .06) * .7
                if st > .045:
                    u2 = u + int(np.argmax([y[v_ + 2:v_ + 5].mean() - y[max(0, v_ - 4):v_ - 1].mean() for v_ in range(u, min(u + 4, len(tt) - 6))])); e, hw = tt[u2], 'kerb'; break
                if q[u + 1:u + 6].mean() > max(road_i + 2.6, road_i * 1.45) and q[u + 1:u + 6].min() > road_i * 1.2: e, hw = tt[u], 'veg'; break
            r.append(sg * e); how.append(hw)
        out.append(tuple(r + how))
    return out
if __name__ == '__main__':
    G = Ground(); N, W, R = osm()
    for i, (r, t) in W.items():
        if t.get('highway') in ('tertiary', 'residential', 'primary', 'unclassified', 'living_street', 'service'):
            p = [q for q in way_pts(r) if CTX[0] < q[0] < CTX[2] and CTX[1] < q[1] < CTX[3]]
            if len(p) < 2 or not any(abs(a) < 300 and abs(b) < 260 for a, b in p): continue
            e = profile_edges(G, p)
            if e: l = [-a[1] for a in e]; q = [a[2] for a in e]; print(i, t['highway'], t.get('name', t.get('service')), 'L %.1f [%.1f %.1f] R %.1f [%.1f %.1f]' % (*np.nanpercentile(l, (50, 20, 80)), *np.nanpercentile(q, (50, 20, 80))), len(e), [a[3][:1] for a in e].count('k'), [a[4][:1] for a in e].count('k'), t.get('width'), t.get('lanes'), t.get('oneway'), t.get('sidewalk', t.get('sidewalk:both')))
