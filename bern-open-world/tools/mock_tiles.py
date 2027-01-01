# Builds a tiny 3D Tiles test set (two 30 m pillars at known LV95 points) to verify the ECEF -> game alignment
# of the Google mode independently (pyproj) without needing a Google key.  Output: test-out/mock/
import json, struct, sys, numpy as np
from pyproj import Transformer
out = sys.argv[1]
tr = Transformer.from_crs(2056, 4978, always_xy=True)      # LV95 + ellipsoidal height -> ECEF
tw = Transformer.from_crs(2056, 4979, always_xy=True)
def enu(E, N, h):
    lon, lat, _ = tw.transform(E, N, h); la, lo = np.radians(lat), np.radians(lon)
    e = [-np.sin(lo), np.cos(lo), 0]; n = [-np.sin(la) * np.cos(lo), -np.sin(la) * np.sin(lo), np.cos(la)]; u = [np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)]
    P = tr.transform(E, N, h)
    return [*e, 0, *n, 0, *u, 0, *P, 1]                     # column-major: local x east, y north, z up
# glb: box 10 x 30 x 10 m, glTF is y-up (the renderer turns it to z-up)
v = [(x, y, z) for x in (-5, 5) for y in (0, 30) for z in (-5, 5)]
idx = [0,1,3, 0,3,2, 4,6,7, 4,7,5, 0,4,5, 0,5,1, 2,3,7, 2,7,6, 1,5,7, 1,7,3, 0,2,6, 0,6,4]
vb = b''.join(struct.pack('<3f', *p) for p in v); ib = struct.pack('<36H', *idx)
g = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0}],
     "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "indices": 1, "material": 0}]}],
     "materials": [{"pbrMetallicRoughness": {"baseColorFactor": [1, 0.1, 0.1, 1]}, "extensions": {"KHR_materials_unlit": {}}}], "extensionsUsed": ["KHR_materials_unlit"],
     "accessors": [{"bufferView": 0, "componentType": 5126, "count": 8, "type": "VEC3", "min": [-5, 0, -5], "max": [5, 30, 5]}, {"bufferView": 1, "componentType": 5123, "count": 36, "type": "SCALAR"}],
     "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": 96}, {"buffer": 0, "byteOffset": 96, "byteLength": 72}], "buffers": [{"byteLength": 168}]}
js = json.dumps(g).encode(); js += b' ' * (-len(js) % 4); bin_ = vb + ib
open(out + '/box.glb', 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(bin_)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(bin_), b'BIN\0') + bin_)
pts = [(2600600, 1199500, 480), (2600800, 1199600, 500)]   # game (0, 0, 0) and (200, 20, -100)
kids = [{"transform": enu(E, N, h + 49.6), "boundingVolume": {"box": [0, 0, 15, 5, 0, 0, 0, 5, 0, 0, 0, 15]}, "geometricError": 0, "content": {"uri": "box.glb"}} for E, N, h in pts]
P = tr.transform(2600700, 1199550, 540)
json.dump({"asset": {"version": "1.0"}, "geometricError": 500, "root": {"boundingVolume": {"sphere": [*P, 400]}, "geometricError": 500, "refine": "ADD", "children": kids}}, open(out + '/tileset.json', 'w'))
print('ok')
