"""terrain.bin (1 m, whole context), terrain_lo.bin (5 m) and far.bin (20 m, 20 x 20 km)."""
from common import *
from scipy.ndimage import gaussian_filter
def write(n, a, q=128): a = (np.round(np.asarray(a) * q) / q).astype('<f4'); a.tofile(OUT + n); print(n, a.shape, a.min(), a.max(), a.nbytes // 1024, 'KB')
D = gaussian_filter(dtm(), .6)                                     # 0.3 m sigma: band-limit the 0.5 m grid before 1 m sampling
def grid(step): x = np.arange(CTX[0], CTX[2] + 1e-6, step); z = np.arange(CTX[1], CTX[3] + 1e-6, step); X, Z = np.meshgrid(x, z); return X, Z
X, Z = grid(1); T = sample(D, X, Z); write('terrain.bin', T)
X5, Z5 = grid(5); T5 = sample(gaussian_filter(dtm(), 4), X5, Z5); write('terrain_lo.bin', T5)
with rasterio.open(RAW + 'dtm20_far.tif') as d: F = d.read(1).astype('f8') - H0; b = d.bounds
# Pixel centres -> grid nodes at x = b.left+10+20i. Keep real heights, including inside the context (renderer cuts the hole).
fx0, fz0 = g(b.left + 10, b.top - 10); assert not np.isnan(F).any(); write('far.bin', F, 16)
META = {'terrain': {'file': 'terrain.bin', 'x0': CTX[0], 'z0': CTX[1], 'step': 1, 'nx': T.shape[1], 'nz': T.shape[0]},
        'terrainLo': {'file': 'terrain_lo.bin', 'x0': CTX[0], 'z0': CTX[1], 'step': 5, 'nx': T5.shape[1], 'nz': T5.shape[0]},
        'far': {'file': 'far.bin', 'x0': fx0, 'z0': fz0, 'step': 20, 'nx': F.shape[1], 'nz': F.shape[0]}}
json.dump(META, open(TMP + 'terrain_meta.json', 'w'))
