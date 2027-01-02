"""Inputs of the city build: LiDAR points of the core (test-out/city/bpts.npy), stitched aerial image (core.jpg), DHM200 (dhm/)."""
import glob, io, json, os, zipfile, numpy as np, laspy
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))); OUT = ROOT + '/test-out/city/'; os.makedirs(OUT + 'glb', exist_ok=True); out = []
if not os.path.exists(OUT + 'bpts.npy'):
    for f in sorted(glob.glob(ROOT + '/raw/swisssurface3d_*1199*.las.zip')):
        z = zipfile.ZipFile(f)
        with laspy.open(io.BytesIO(z.read(z.namelist()[0]))) as L:
            for p in L.chunk_iterator(4000000):
                x, zz, h, c = np.asarray(p.x) - 2596040, 1199630 - np.asarray(p.y), np.asarray(p.z) - 550, np.asarray(p.classification); m = (abs(x) < 255) & (abs(zz) < 205) & np.isin(c, (1, 6)); out.append(np.stack([x[m], zz[m], h[m], c[m]], 1).astype('f4'))
    np.save(OUT + 'bpts.npy', np.concatenate(out))
if not os.path.exists(OUT + 'core.jpg'):
    im = Image.new('RGB', (5120, 4096))
    for o in json.load(open(ROOT + '/public/world/manifest.json'))['ortho']:
        if o['role'] == 'core': im.paste(Image.open(ROOT + '/public/world/' + o['file']), (int((o['x0'] + 250) / 100 * 1024), int((o['z0'] + 200) / 100 * 1024)))
    im.save(OUT + 'core.jpg', quality=92)
if not os.path.exists(OUT + 'dhm/DHM200.asc'): zipfile.ZipFile(ROOT + '/raw/dhm25.zip').extract('DHM200.asc', OUT + 'dhm')
