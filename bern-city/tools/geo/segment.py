"""Ground cover segmentation at 0.25 m -> raw/segment.npz: cls (0 soft, 1 sealed), psealed, shrub height, canopy height, bright/gravel score.
Sealed/soft is a logistic model on shadow-free LiDAR intensity plus ortho colour (colour is only trusted in lit pixels), trained on
OSM road axes versus OSM grass areas."""
from common import *
from shapely.geometry import LineString, Polygon
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import PolynomialFeatures
from rasterio.enums import Resampling
GS = .25; W_, H_ = int(1100 / GS), int(1000 / GS)
def ortho25():
    with rasterio.open(RAW + 'ortho50.tif') as d: a = d.read(out_shape=(3, H_, W_), resampling=Resampling.bilinear).astype('f4')
    with rasterio.open(RAW + 'ortho10.tif') as d: b = d.read(out_shape=(3, 2200, 2800), resampling=Resampling.average).astype('f4')
    x, z = g(2595700, 1199900); i, j = int((x - CTX[0]) / GS), int((z - CTX[1]) / GS); a[:, j:j + 2200, i:i + 2800] = b
    return a
def blur(a, s): return gaussian_filter(a.astype('f4'), s)
def features():
    a = np.load(RAW + 'ground.npy', mmap_mode='r'); I = np.zeros(W_ * H_, 'f4'); C = I.copy()
    k = np.clip((a[:, 1] / GS).astype(int), 0, H_ - 1) * W_ + np.clip((a[:, 0] / GS).astype(int), 0, W_ - 1); v = np.minimum(a[:, 3], 25)
    I = np.bincount(k, v, W_ * H_).reshape(H_, W_); C = np.bincount(k, minlength=W_ * H_).reshape(H_, W_)
    I2, C2 = blur(I, 1.3), blur(C, 1.3); I6, C6 = blur(I, 6), blur(C, 6); i = np.where(C2 > .12, I2 / np.maximum(C2, 1e-6), I6 / np.maximum(C6, 1e-6)); dens = C2
    o = ortho25(); o = np.stack([blur(c, .8) for c in o]); L = o.mean(0); gr = (2 * o[1] - o[0] - o[2]) / (o.sum(0) + 12); wb = (o[0] - o[2]) / (o.sum(0) + 12)
    lit = np.clip((L - 55) / 30, 0, 1); return i, gr * lit, wb * lit, L * lit / 128, lit, dens, L, o
if __name__ == '__main__':
    i, gr, wb, br, lit, dens, L, o = features(); N, W, R = osm(); S, V = [], []
    for w, (r, t) in W.items():
        p = way_pts(r)
        if t.get('highway') in ('residential', 'tertiary', 'living_street', 'service') and not t.get('tunnel') and not t.get('bridge') and not t.get('covered') and len(p) > 1: S.append(LineString(p).buffer(1.3, cap_style=2))
        if (t.get('landuse') in ('grass', 'meadow') or t.get('surface') == 'grass') and len(p) > 3: V.append(Polygon(p).buffer(-1.5))
    s, v = rasterize(S, GS) > 0, rasterize(V, GS) > 0; b = rasterize([Polygon(q['ring'], q['holes']).buffer(.6) for q in load('buildings.json')], GS) > 0
    v &= ~s & ~b; s &= ~b; rg = np.random.default_rng(1); q = [rg.choice(np.flatnonzero(m), 60000) for m in (s, v)]; ix = np.concatenate(q); y = np.r_[np.ones(60000), np.zeros(60000)]
    F = np.stack([i, gr, wb, br, lit], -1).reshape(-1, 5); mu, sd = F[ix].mean(0), F[ix].std(0); print('intensity', [np.percentile(i.ravel()[a], (5, 25, 50, 75, 95)).round(1) for a in q], 'green', [np.percentile(gr.ravel()[a], (5, 50, 95)).round(3) for a in q])
    P = PolynomialFeatures(2); X = P.fit_transform((F[ix] - mu) / sd); m = LogisticRegression(C=1, max_iter=500)
    for it in range(3):                                            # trim label noise (OSM offsets, trees over roads)
        m.fit(X, y); pr = m.predict_proba(X)[:, 1]; keep = np.abs(pr - y) < .8; print('acc', ((pr > .5) == y).mean().round(4), 'kept', keep.mean().round(3)); X, y = X[keep], y[keep]
    ps = np.concatenate([m.predict_proba(P.transform((F[k:k + 2_000_000] - mu) / sd))[:, 1] for k in range(0, len(F), 2_000_000)]).reshape(H_, W_).astype('f4')
    z = np.load(RAW + 'lidar.npz'); v25 = z['v25']; D = np.repeat(np.repeat(dtm(), 2, 0), 2, 1); vh = np.where(v25 > 0, v25 - H0 - D, 0).astype('f4'); vh[(vh > 60) | (vh < 0)] = 0
    np.savez(RAW + 'segment.npz', psealed=ps, vh=vh, int=i.astype('f4'), green=gr.astype('f4'), warm=wb.astype('f4'), L=L.astype('f4'), lit=lit.astype('f4'), ortho=np.clip(o, 0, 255).astype('u1'))
    from PIL import Image
    Image.fromarray((ps * 255).astype('u1')).crop((1100, 1200, 3200, 2900)).save(TMP + 'psealed.png')
    u = np.zeros((H_, W_, 3), 'u1'); u[(vh > .25) & (vh < 3)] = (255, 160, 0); u[vh >= 3] = (0, 160, 0); Image.fromarray(u).crop((1100, 1200, 3200, 2900)).save(TMP + 'veg.png')
