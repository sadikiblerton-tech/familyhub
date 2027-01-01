"""Rasterise the classified swissSURFACE3D point cloud -> raw/lidar.npz, raw/ground.npy (x,y,h,intensity of ground points).
Layers 0.5 m: gint (mean intensity of single-return ground points; near infrared, so free of cast shadow), gint_any (all last returns), gcnt, vmax (highest vegetation
return, LN02), vcnt, bcnt, othmax (unclassified/other). Also vegetation points thinned to a 0.25 m max grid `veg25`."""
import io, os, sys, zipfile, glob, numpy as np, laspy
R = os.path.dirname(os.path.abspath(__file__)) + '/../../raw/'
E0, N1 = 2595500, 1200150; NX, NY = 2200, 2000
G = {k: np.zeros((NY, NX), 'f8') for k in ('isum', 'gcnt', 'i1', 'c1', 'vcnt', 'bcnt')}
vmax = np.full((NY, NX), -1e9, 'f4'); oth = vmax.copy(); v25 = np.full((NY * 2, NX * 2), -1e9, 'f4'); cls = {}; gnd = []; oc = []
for f in sorted(glob.glob(R + 'swisssurface3d_*.las.zip')):
    z = zipfile.ZipFile(f)
    with laspy.open(io.BytesIO(z.read(z.namelist()[0]))) as L:
        print(f[-35:], L.header.version, L.header.point_format.id, L.header.point_count, L.header.creation_date)
        for p in L.chunk_iterator(4_000_000):
            x, y, h = np.asarray(p.x), np.asarray(p.y), np.asarray(p.z, 'f4'); c = np.asarray(p.classification); I = np.asarray(p.intensity, 'f4')
            for a, n in zip(*np.unique(c, return_counts=True)): cls[int(a)] = cls.get(int(a), 0) + int(n)
            i, j = ((x - E0) * 2).astype(int), ((N1 - y) * 2).astype(int); ok = (i >= 0) & (i < NX) & (j >= 0) & (j < NY); k = j * NX + i
            last = np.asarray(p.return_number) == np.asarray(p.number_of_returns)
            m = ok & (c == 2) & last; G['isum'].ravel()[:] += np.bincount(k[m], I[m], NX * NY); G['gcnt'].ravel()[:] += np.bincount(k[m], minlength=NX * NY)
            m1 = m & (np.asarray(p.number_of_returns) == 1); G['i1'].ravel()[:] += np.bincount(k[m1], I[m1], NX * NY); G['c1'].ravel()[:] += np.bincount(k[m1], minlength=NX * NY)
            gnd.append(np.stack([x[m] - E0, N1 - y[m], h[m] - 550, I[m]], 1).astype('f4'))
            m = ok & (c == 3); G['vcnt'].ravel()[:] += np.bincount(k[m], minlength=NX * NY); np.maximum.at(vmax.ravel(), k[m], h[m])
            k2 = ((N1 - y[m]) * 4).astype(int) * NX * 2 + ((x[m] - E0) * 4).astype(int); np.maximum.at(v25.ravel(), k2, h[m])
            m = ok & (c == 6); G['bcnt'].ravel()[:] += np.bincount(k[m], minlength=NX * NY)
            m = ok & (c == 1); oc.append(np.stack([x[m] - E0, N1 - y[m], h[m] - 550], 1).astype('f4')); m = ok & ~np.isin(c, (2, 3, 6)); np.maximum.at(oth.ravel(), k[m], h[m])
print('classes', cls)
gi = np.where(G['gcnt'] > 0, G['isum'] / np.maximum(G['gcnt'], 1), np.nan).astype('f4')
gi1 = np.where(G['c1'] > 0, G['i1'] / np.maximum(G['c1'], 1), np.nan).astype('f4')
np.save(R + 'other.npy', np.concatenate(oc)); np.save(R + 'ground.npy', np.concatenate(gnd))
np.savez_compressed(R + 'lidar.npz', gint=gi1, gint_any=gi, gcnt=G['gcnt'].astype('u2'), vcnt=G['vcnt'].astype('u2'), bcnt=G['bcnt'].astype('u2'), vmax=vmax, oth=oth, v25=v25)
from PIL import Image
q = np.nanpercentile(gi, (2, 98)); Image.fromarray((np.clip((np.nan_to_num(gi) - q[0]) / (q[1] - q[0]), 0, 1) * 255).astype('u1')).save(R + '../test-out/geo/gint.png'); print(q)
