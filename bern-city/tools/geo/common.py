"""Shared helpers of the geo pipeline: coordinates, OSM parsing, rasters, JSON output."""
import json, os, re, sys, functools, numpy as np, rasterio, xml.etree.ElementTree as ET
from pyproj import Transformer
from scipy.ndimage import map_coordinates, gaussian_filter
ROOT = os.path.abspath(os.path.dirname(os.path.abspath(__file__)) + '/../..') + '/'
RAW, OUT, TMP = ROOT + 'raw/', ROOT + 'public/world/', ROOT + 'test-out/geo/'
os.makedirs(OUT, exist_ok=True); os.makedirs(TMP, exist_ok=True)
E0, N0, H0 = 2596040, 1199630, 550
CORE = (-250, -200, 250, 200); CTX = (-540, -520, 560, 480)          # x0 z0 x1 z1
_T = Transformer.from_crs(4326, 2056, always_xy=True)
def g(e, n): return e - E0, N0 - n

@functools.cache
def osm():
    """-> nodes {id:(x,z,tags)}, ways {id:(refs,tags)}, rels [(id,members,tags)], in game metres."""
    N, W, R = {}, {}, {}
    for i in (0, 1):
        for e in ET.parse(f'{RAW}osm_{i}.xml').getroot():
            t = {k.get('k'): k.get('v') for k in e.findall('tag')}
            if e.tag == 'node': N[e.get('id')] = (float(e.get('lon')), float(e.get('lat')), t)
            elif e.tag == 'way': W[e.get('id')] = ([n.get('ref') for n in e.findall('nd')], t)
            elif e.tag == 'relation': R[e.get('id')] = ([(m.get('type'), m.get('ref'), m.get('role')) for m in e.findall('member')], t)
    k = list(N); E, M = _T.transform([N[i][0] for i in k], [N[i][1] for i in k])
    return {i: (e - E0, N0 - m, N[i][2]) for i, e, m in zip(k, E, M)}, W, R
def way_pts(refs):
    N = osm()[0]; return [N[r][:2] for r in refs if r in N]

@functools.cache
def raster(name):
    """0.5 m raster on the context window, row 0 = north edge."""
    with rasterio.open(RAW + name) as d: a = d.read()
    return a[0] if a.shape[0] == 1 else a.transpose(1, 2, 0)
@functools.cache
def dtm(): return raster('dtm05.tif').astype('f8') - H0
@functools.cache
def dsm(): return raster('dsm05.tif').astype('f8') - H0
def sample(a, x, z, order=1):
    """Bilinear sample of a 0.5 m context raster (pixel centres)."""
    x, z = np.broadcast_arrays(np.asarray(x, float), np.asarray(z, float)); r = map_coordinates(a, [(z.ravel() - CTX[1]) * 2 - .5, (x.ravel() - CTX[0]) * 2 - .5], order=order, mode='nearest').reshape(x.shape)
    return r if r.ndim else float(r)
def ground(x, z):
    return sample(dtm(), x, z)
def rasterize(geoms, res=.5, box=CTX, values=None, dtype='uint8', all_touched=False):
    from rasterio.features import rasterize as r
    from rasterio.transform import from_origin
    w, h = int(round((box[2] - box[0]) / res)), int(round((box[3] - box[1]) / res))
    s = [(q, 1 if values is None else v) for q, v in zip(geoms, values or [1] * len(geoms)) if q is not None and not q.is_empty]
    t = rasterio.Affine(res, 0, box[0], 0, res, box[1])
    return r(s, (h, w), transform=t, dtype=dtype, all_touched=all_touched) if s else np.zeros((h, w), dtype)
def rnd(v, n=2):
    if isinstance(v, (list, tuple, np.ndarray)): return [rnd(q, n) for q in v]
    if isinstance(v, (float, np.floating)): r = round(float(v), n); return int(r) if r == int(r) else r
    return v
def save(name, d):
    with open(OUT + name, 'w') as f: json.dump(d, f, ensure_ascii=False, separators=(',', ':'))
    print('wrote', name, os.path.getsize(OUT + name) // 1024, 'KB')
def load(name): return json.load(open(OUT + name))
def polys(gm):
    """Flat list of polygons of any geometry."""
    if gm.is_empty: return []
    return [gm] if gm.geom_type == 'Polygon' else [q for s in getattr(gm, 'geoms', []) for q in polys(s)]
def lines(gm):
    if gm.is_empty: return []
    return [gm] if gm.geom_type in ('LineString', 'LinearRing') else [q for s in getattr(gm, 'geoms', []) for q in lines(s)]
def cw(ring):
    """Clockwise seen from above: E to the right, N up (= z down)."""
    p = np.asarray(ring, float)[:, :2]
    if np.allclose(p[0], p[-1]): p = p[:-1]
    x, n = p[:, 0], -p[:, 1]; area = (x * np.roll(n, -1) - np.roll(x, -1) * n).sum() / 2
    return p if area < 0 else p[::-1]
def resample(p, step, smooth=True):
    """Arc-length resampling; smooth = centripetal Catmull-Rom through the original vertices."""
    p = np.asarray(p, float); keep = np.r_[True, np.hypot(*np.diff(p[:, :2], axis=0).T) > .05]; keep[-1] = True; p = p[keep]
    if len(p) > 2 and smooth:
        q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]]); out = []
        for a, b, c, d in zip(q, q[1:], q[2:], q[3:]):
            L = np.hypot(*(c - b)[:2]); t1 = max(np.hypot(*(b - a)[:2]), .01) ** .5; t2 = t1 + max(L, .01) ** .5; t3 = t2 + max(np.hypot(*(d - c)[:2]), .01) ** .5
            for t in np.linspace(t1, t2, max(2, int(L / .5) + 1))[:-1]:
                A1 = (t1 - t) / t1 * a + t / t1 * b; A2 = (t2 - t) / (t2 - t1) * b + (t - t1) / (t2 - t1) * c; A3 = (t3 - t) / (t3 - t2) * c + (t - t2) / (t3 - t2) * d
                B1 = (t2 - t) / t2 * A1 + t / t2 * A2; B2 = (t3 - t) / (t3 - t1) * A2 + (t - t1) / (t3 - t1) * A3
                out.append((t2 - t) / (t2 - t1) * B1 + (t - t1) / (t2 - t1) * B2)
        p = np.array(out + [p[-1]])
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))]; n = max(1, int(round(s[-1] / step))); t = np.linspace(0, s[-1], n + 1)
    return np.stack([np.interp(t, s, p[:, i]) for i in range(p.shape[1])], 1)
def offset(p, d):
    """Lateral offset; positive d = to the right of travel (x east, z south: right of (dx,dz) is (-dz,dx))."""
    p = np.asarray(p, float); t = np.gradient(p[:, :2], axis=0); t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]
    r = p.copy(); r[:, 0] -= t[:, 1] * d; r[:, 1] += t[:, 0] * d; return r
def tris(wkt):
    """TIN / MultiPolygon Z WKT -> list of rings (n,3) in E,N,H."""
    return [np.array(r.replace(',', ' ').split(), float).reshape(-1, 3) for r in re.findall(r'\(([^()]+)\)', wkt)]
