"""Far terrain: swissALTI3D 2 m COG tiles, overview 1 (4 m), block-averaged to 20 m. Threaded, resumable.
fetch_raw.py dtmfar merged 156 remote tiles serially at full resolution and timed out; this reads the COG overview
of each tile in parallel and caches it. Output raw/dtm20_far.tif (EPSG:2056, LN02). Re-run until "missing 0"."""
import json, os, sys, time, urllib.request, numpy as np, rasterio
from concurrent.futures import ThreadPoolExecutor
from rasterio.transform import from_origin
B = 'https://data.geo.admin.ch/'; R = os.path.dirname(os.path.abspath(__file__)) + '/../../raw/'
E0, N0, E1, N1, S = 2586, 1190, 2606, 1210, 20            # km tiles, 20 x 20 km, 20 m cells
cache = R + 'far_cache/'; os.makedirs(cache, exist_ok=True)
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif', GDAL_HTTP_TIMEOUT='25', GDAL_HTTP_MAX_RETRY='3')
t0 = time.time(); idx = cache + 'index.json'
if not os.path.exists(idx):
    its, u = {}, B + 'api/stac/v0.9/collections/ch.swisstopo.swissalti3d/items?bbox=7.24,46.85,7.54,47.06&limit=100'
    while u:
        d = json.load(urllib.request.urlopen(u, timeout=60))
        u = next((l['href'] for l in d['links'] if l['rel'] == 'next'), None)
        for f in d['features']:
            _, y, k = f['id'].split('_')
            if y > its.get(k, '0'): its[k] = y
    json.dump(its, open(idx, 'w'))
its = json.load(open(idx))
keys = [f'{e}-{n}' for e in range(E0, E1) for n in range(N0, N1)]
def get(k):
    o = cache + k + '.npy'
    if os.path.exists(o) or k not in its or time.time() - t0 > 80: return
    i = f'swissalti3d_{its[k]}_{k}'
    try:
        with rasterio.open(f'/vsicurl/{B}ch.swisstopo.swissalti3d/{i}/{i}_2_2056_5728.tif', overview_level=0) as s: a = s.read(1)
        a = np.where(a < -100, np.nan, a); np.save(o, a.reshape(50, a.shape[0] // 50, 50, a.shape[1] // 50).mean((1, 3)).astype('f4'))
    except Exception as e: print(k, e)
with ThreadPoolExecutor(24) as ex: list(ex.map(get, keys))
n = (E1 - E0) * 50; A = np.full(((N1 - N0) * 50, n), np.nan, 'f4'); miss = 0
for k in keys:
    e, m = map(int, k.split('-')); o = cache + k + '.npy'
    if os.path.exists(o): A[(N1 - 1 - m) * 50:(N1 - m) * 50, (e - E0) * 50:(e - E0 + 1) * 50] = np.load(o)
    else: miss += 1
print('tiles', len(keys), 'missing', miss, 'range', np.nanmin(A), np.nanmax(A), f'{time.time()-t0:.0f}s')
with rasterio.open(R + 'dtm20_far.tif', 'w', driver='GTiff', height=A.shape[0], width=n, count=1, dtype='float32', crs='EPSG:2056', transform=from_origin(E0 * 1000, N1 * 1000, S, S), compress='deflate', nodata=np.nan) as o: o.write(A, 1)
