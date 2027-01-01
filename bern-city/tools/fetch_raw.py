"""Download the official raw data of the quarter into raw/ (git-ignored). LV95 / LN02. Re-runnable."""
import json, os, sys, urllib.request, numpy as np, rasterio
from rasterio.merge import merge
B = 'https://data.geo.admin.ch/'; R = os.path.dirname(__file__) + '/../raw/'
K = ['2595-1199', '2595-1200', '2596-1199', '2596-1200']
CORE, WIDE = (2595700, 1199350, 2596400, 1199900), (2595500, 1199150, 2596600, 1200150)
def ras(coll, pat, box, out, **kw):
    src = [rasterio.open(f'/vsicurl/{B}{coll}/' + pat.format(k=k)) for k in K]
    a, tr = merge(src, bounds=box, **kw); p = src[0].profile
    with rasterio.open(R + out, 'w', driver='GTiff', height=a.shape[1], width=a.shape[2], count=a.shape[0], dtype=a.dtype, crs='EPSG:2056', transform=tr, compress='deflate') as d: d.write(a)
    print(out, a.shape, float(np.nanmin(a[a > -9000] if a.dtype.kind == 'f' else a)), float(a.max()))
def url(coll, f): 
    o = R + f.split('/')[-1]
    if not os.path.exists(o): urllib.request.urlretrieve(f'{B}{coll}/{f}', o)
    print(o, os.path.getsize(o))
w = sys.argv[1]
if w == 'ortho': ras('ch.swisstopo.swissimage-dop10', 'swissimage-dop10_2024_{k}/swissimage-dop10_2024_{k}_0.1_2056.tif', CORE, 'ortho10.tif')
if w == 'orthowide': ras('ch.swisstopo.swissimage-dop10', 'swissimage-dop10_2024_{k}/swissimage-dop10_2024_{k}_0.1_2056.tif', WIDE, 'ortho50.tif', res=0.5)
if w == 'dtm': ras('ch.swisstopo.swissalti3d', 'swissalti3d_2025_{k}/swissalti3d_2025_{k}_0.5_2056_5728.tif', WIDE, 'dtm05.tif')
if w == 'dsm': ras('ch.swisstopo.swisssurface3d-raster', 'swisssurface3d-raster_2023_{k}/swisssurface3d-raster_2023_{k}_0.5_2056_5728.tif', WIDE, 'dsm05.tif')
if w == 'dtmfar':
    K = [f'{e}-{n}' for e in range(2590, 2603) for n in range(1194, 1206)]
    its, u = {}, B + 'api/stac/v0.9/collections/ch.swisstopo.swissalti3d/items?bbox=7.305,46.895,7.475,47.005&limit=100'
    while u:
        d = json.load(urllib.request.urlopen(u)); u = next((l['href'] for l in d['links'] if l['rel'] == 'next'), None)
        for f in d['features']:
            _, y, k = f['id'].split('_')
            if k in K and y > its.get(k, '0'): its[k] = y
    src = [rasterio.open(f'/vsicurl/{B}ch.swisstopo.swissalti3d/swissalti3d_{y}_{k}/swissalti3d_{y}_{k}_2_2056_5728.tif') for k, y in its.items()]
    a, tr = merge(src, bounds=(2590000, 1194000, 2603000, 1206000), res=20, nodata=-9999)
    with rasterio.open(R + 'dtm20_far.tif', 'w', driver='GTiff', height=a.shape[1], width=a.shape[2], count=1, dtype='float32', crs='EPSG:2056', transform=tr, compress='deflate', nodata=-9999) as o: o.write(a.astype('float32'))
    print('far', a.shape, len(its))
if w == 'las':
    for k in K[:1] + K[2:3]: url('ch.swisstopo.swisssurface3d', f'swisssurface3d_2023_{k}/swisssurface3d_2023_{k}_2056_5728.las.zip')
if w == 'osm':
    for i, b in enumerate([(7.378, 46.9425, 7.3855, 46.9535), (7.3855, 46.9425, 7.3935, 46.9535)]): urllib.request.urlretrieve('https://api.openstreetmap.org/api/0.6/map?bbox=%s,%s,%s,%s' % b, R + f'osm_{i}.xml'); print(i, os.path.getsize(R + f'osm_{i}.xml'))
