"""Ground photo tiles. ortho/core_<c>_<r>.jpg (100 m tiles, 1024 px, 9.8 cm), ortho/context.jpg (0.5 m) and ortho/lowfreq.jpg (0.5 m colour map
with cast shadows, parked cars, tree crowns, roofs and roof lean removed: each pixel is the edge-aware local mean of clean, lit pixels of the
same ground class)."""
from common import *
import cv2, glob
from PIL import Image
os.makedirs(OUT + 'ortho', exist_ok=True); [os.remove(f) for f in glob.glob(OUT + 'ortho/*')]; meta = []
def put(a, n, q): Image.fromarray(a).save(OUT + 'ortho/' + n, quality=q, subsampling=2, optimize=True, progressive=True); return os.path.getsize(OUT + 'ortho/' + n)
tot = 0
with rasterio.open(RAW + 'ortho10.tif') as d:
    for r in range(4):
        for c in range(5):
            x0, z0 = CORE[0] + c * 100, CORE[1] + r * 100; a = d.read(window=rasterio.windows.from_bounds(x0 + E0, N0 - z0 - 100, x0 + 100 + E0, N0 - z0, d.transform), out_shape=(3, 1024, 1024), resampling=rasterio.enums.Resampling.lanczos).transpose(1, 2, 0); n = f'core_{c}_{r}.jpg'; tot += put(a, n, 74); meta.append({'file': 'ortho/' + n, 'role': 'core', 'x0': x0, 'z0': z0, 'x1': x0 + 100, 'z1': z0 + 100, 'mpp': .0977})
with rasterio.open(RAW + 'ortho50.tif') as d: a = d.read().transpose(1, 2, 0)
tot += put(a, 'context.jpg', 78); meta.append({'file': 'ortho/context.jpg', 'role': 'context', 'x0': CTX[0], 'z0': CTX[1], 'x1': CTX[2], 'z1': CTX[3], 'mpp': .5})
# --- low frequency colour map -----------------------------------------------------------------------------------
seg = np.load(RAW + 'segment.npz'); O = cv2.resize(seg['ortho'].transpose(1, 2, 0), (2200, 2000), interpolation=cv2.INTER_AREA).astype('f4'); vh = cv2.resize(seg['vh'], (2200, 2000), interpolation=cv2.INTER_AREA); m = np.array(Image.open(OUT + 'groundmask.png')); m = m[1::2, 1::2]
from shapely.geometry import Polygon
from shapely import affinity
B = load('buildings.json'); lean = []                         # SWISSIMAGE is no true orthophoto: roofs lean away from the flight line by up to ~0.12 m per m height
for b in B:
    p = Polygon(b['ring']).buffer(1.2); h = b['top'] - b['y0']; lean += [affinity.translate(p, dx, dz) for dx, dz in ((0, 0), (.1 * h, 0), (-.1 * h, 0), (0, .12 * h), (0, -.06 * h))] if h > 9 else [p]
bm = rasterize(lean) > 0; L = O.mean(2); from foot_util import bay_rect
bays = rasterize([bay_rect(b).buffer(.5) for b in json.load(open(TMP + 'parking.json')) if b['occupied']]) > 0
# class-relative brightness flags shadow and glare / cars
bad = bm | (cv2.dilate((vh > 1.2).astype('u1'), np.ones((3, 3), 'u1')) > 0) | bays | (L < 52); out = np.zeros_like(O); W8 = np.zeros(L.shape, 'f4')
med = {}
for k in np.unique(m):
    if k == 0: continue
    s = (m == k); ok = s & ~bad
    if ok.sum() < 200: ok = s
    c = np.median(O[ok], 0); med[k] = c; l = L[ok]; lo, hi = np.percentile(l, (18, 93)) if k in (1, 2, 6, 11, 3) else np.percentile(l, (12, 97)); ok &= (L > lo) & (L < hi); sat = O.max(2) - O.min(2)
    if k in (1, 2, 6): ok &= sat < 42
    acc, w = np.zeros_like(O), np.full(L.shape, 1e-6, 'f4')
    for sg, wt in ((1.2, 1.), (4, .06), (14, .004), (50, .0003)):                                 # fall back to wider support where clean pixels are rare
        g_ = cv2.GaussianBlur(ok.astype('f4'), (0, 0), sg); acc += wt * cv2.GaussianBlur(O * ok[..., None], (0, 0), sg); w += wt * g_
    est = (acc + c * 1e-5) / (w[..., None] + 1e-5); f = cv2.GaussianBlur(s.astype('f4'), (0, 0), .7); out += est * f[..., None]; W8 += f
g0 = np.median(O[~bad], 0); out = np.where(W8[..., None] > .02, out / np.maximum(W8[..., None], .02), 0)
hole = (W8 <= .02).astype('u1'); out = cv2.inpaint(np.clip(out, 0, 255).astype('u1'), hole, 4, cv2.INPAINT_TELEA) if hole.mean() < .02 else out
from scipy.ndimage import distance_transform_edt
far = cv2.erode(hole, np.ones((3, 3), 'u1')) > 0; ix = distance_transform_edt(hole > 0, return_distances=False, return_indices=True); fl = out[ix[0], ix[1]]; fl = cv2.GaussianBlur(fl.astype('f4'), (0, 0), 4); out = np.where(hole[..., None] > 0, fl, out)     # building interiors: nearest ground colour, never black
tot += put(np.clip(out, 0, 255).astype('u1'), 'lowfreq.jpg', 88); meta.append({'file': 'ortho/lowfreq.jpg', 'role': 'lowfreq', 'x0': CTX[0], 'z0': CTX[1], 'x1': CTX[2], 'z1': CTX[3], 'mpp': .5})
json.dump(meta, open(TMP + 'ortho_meta.json', 'w')); print('ortho total MB', round(tot / 1e6, 2), 'class medians', {int(k): v.round().astype(int).tolist() for k, v in med.items()})
