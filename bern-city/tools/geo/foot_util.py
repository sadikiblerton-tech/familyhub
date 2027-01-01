import math, numpy as np
from shapely.geometry import Polygon
def bay_rect(b, L=None, w=None):
    L, w = L or b['len'], w or b['wid']; f = np.array([math.sin(b['heading']), math.cos(b['heading'])]); s = np.array([f[1], -f[0]]); c = np.array([b['x'], b['z']])
    return Polygon([c + f * a * L / 2 + s * d * w / 2 for a, d in ((1, 1), (1, -1), (-1, -1), (-1, 1))])
