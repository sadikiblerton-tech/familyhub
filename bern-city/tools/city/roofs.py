"""Roof cover and colour of every building, read from the aerial photo (raw/ortho10.tif, outside it ortho50.tif)."""
import json, sys, numpy as np, rasterio, cv2
from kit import ROOT
O = json.load(open(ROOT + '/public/world/manifest.json'))['origin']; E0, N0 = O['E'], O['N']
_D = [rasterio.open(ROOT + '/raw/' + f) for f in ('ortho10.tif', 'ortho50.tif')]
def sample(ring, holes=()):
    """Robust colour (sRGB 0..255) of the sunlit part of a roof, and its spread."""
    r = np.asarray(ring, 'f8')[:, :2]; x0, z0 = r.min(0); x1, z1 = r.max(0)
    for d, s in zip(_D, (5, 2)):
        b = d.bounds
        if x0 + E0 < b.left + 1 or x1 + E0 > b.right - 1 or N0 - z1 < b.bottom + 1 or N0 - z0 > b.top - 1: continue
        w, h = max(4, int((x1 - x0) * s)), max(4, int((z1 - z0) * s)); a = d.read(window=rasterio.windows.from_bounds(x0 + E0, N0 - z1, x1 + E0, N0 - z0, d.transform), out_shape=(3, h, w), resampling=rasterio.enums.Resampling.average).transpose(1, 2, 0).astype('f4')
        m = np.zeros((h, w), 'u1'); cv2.fillPoly(m, [np.round((r - (x0, z0)) * s).astype('i4')], 1); [cv2.fillPoly(m, [np.round((np.asarray(q)[:, :2] - (x0, z0)) * s).astype('i4')], 0) for q in holes]
        e = cv2.erode(m, np.ones((3, 3), 'u1'), iterations=max(1, int(min(1.2, min(x1 - x0, z1 - z0) * .15) * s)), borderValue=0); p = a[(e if e.sum() > 12 else m) > 0]
        if len(p) < 4: continue
        l = p.mean(1); q = p[(l >= np.percentile(l, 35)) & (l <= np.percentile(l, 90))]; return np.median(q, 0), float(l.std())
    return None, 0
def classify(b):
    """-> (layer, sRGB tint) for kit.py materials, or None when the photo says nothing."""
    c, sd = sample(b['ring'], [h for h in b.get('holes') or [] if len(h) > 3])
    if c is None: return None
    R, G, B = c; L = c.mean(); warm = R - B; green = 2 * G - R - B; pitched = b['roof'] == 'pitched' or b['roof'] == 'other' and b['kind'] in ('house', 'row')
    fit = lambda base, k=1.: '#%02x%02x%02x' % tuple(int(v) for v in np.clip(255 * np.clip(c * k / np.array(base), .2, 1.0), 40, 255))
    if green > 16 and not pitched: return 'grass', '#ffffff', c                     # green roof
    if warm > 34 and not pitched: return 'soil', fit((150, 118, 88), 1.05), c       # sedum and humus
    if warm > 22 and pitched: return 'roof_tiles', fit((186, 112, 84), 1.08), c     # clay tiles
    if pitched and b['kind'] in ('house', 'row') and L < 150: return 'roof_tiles', fit((186, 112, 84), .95), c
    if L > 185 and warm < 12 or B > R + 4: return 'corrugated', fit((205, 205, 205), 1.05), c   # sheet metal, blue-grey or bright
    return ('gravel', fit((172, 164, 152), 1.0), c) if not pitched else ('corrugated', fit((205, 205, 205), 1.0), c)
if __name__ == '__main__':
    import collections; B = json.load(open(ROOT + '/public/world/buildings.json')); N = collections.Counter()
    for b in B:
        q = classify(b); N[(b['roof'], q and q[0])] += 1
        if b['id'] in sys.argv: print(b['id'], b['kind'], b['roof'], q)
    print(N)
