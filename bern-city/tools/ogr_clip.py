"""Clip swissBUILDINGS3D 3.0 (ESRI file geodatabase, TIN / MultiSurface Z geometry) to a box.
pyogrio/fiona refuse these geometry types, so the GDAL library bundled with pyogrio is driven through ctypes.
Usage: ogr_clip.py <in.gdb> <layer> <out.jsonl> xmin ymin xmax ymax   (LV95)
Each output line: {"props": {...}, "wkt": "TIN Z (...)"}"""
import ctypes as C, glob, json, os, sys, pyogrio
L = C.CDLL(glob.glob(os.path.dirname(pyogrio.__file__) + '/../pyogrio.libs/libgdal*')[0])
P, S, I, D = C.c_void_p, C.c_char_p, C.c_int, C.c_double
def f(n, r, *a): x = getattr(L, n); x.restype = r; x.argtypes = a; return x
f('GDALAllRegister', None)()
ds = f('GDALOpenEx', P, S, C.c_uint, P, P, P)(sys.argv[1].encode(), 4, None, None, None); assert ds
ly = f('GDALDatasetGetLayerByName', P, P, S)(ds, sys.argv[2].encode()); assert ly, 'layer'
f('OGR_L_SetSpatialFilterRect', None, P, D, D, D, D)(ly, *map(float, sys.argv[4:8]))
df = f('OGR_L_GetLayerDefn', P, P)(ly); nf = f('OGR_FD_GetFieldCount', I, P)(df)
gfd, nm = f('OGR_FD_GetFieldDefn', P, P, I), f('OGR_Fld_GetNameRef', S, P)
names = [nm(gfd(df, i)).decode() for i in range(nf)]
nxt, isset, gs, gg = f('OGR_L_GetNextFeature', P, P), f('OGR_F_IsFieldSetAndNotNull', I, P, I), f('OGR_F_GetFieldAsString', S, P, I), f('OGR_F_GetGeometryRef', P, P)
wkt, free, dest = f('OGR_G_ExportToIsoWkt', I, P, C.POINTER(C.c_void_p)), f('VSIFree', None, P), f('OGR_F_Destroy', None, P)
n = 0
with open(sys.argv[3], 'w') as o:
    while (ft := nxt(ly)):
        p = {names[i]: gs(ft, i).decode('utf8', 'replace') for i in range(nf) if isset(ft, i)}
        b = C.c_void_p(); g = gg(ft)
        if g: wkt(g, C.byref(b)); w = C.string_at(b).decode(); free(b)
        else: w = None
        o.write(json.dumps({'props': p, 'wkt': w}, ensure_ascii=False) + '\n'); n += 1; dest(ft)
print(sys.argv[2], n)
