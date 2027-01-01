"""Cycles contact sheet of a built GLB: python render_glb.py file.glb out.png [views] [samples]"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, numpy as np, preview as P
from PIL import Image
src, out = sys.argv[1:3]; views = (sys.argv[3] if len(sys.argv) > 3 else 'front,side,back,face').split(','); spp = int(sys.argv[4]) if len(sys.argv) > 4 else 24
P.reset(); P.ground(); bpy.context.scene.cycles.samples = spp
bpy.ops.import_scene.gltf(filepath=src)
for o in list(bpy.data.objects):
    if o.type == 'MESH' and o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
for m in bpy.data.materials:
    if m.name.startswith('skin') and m.use_nodes:
        p = m.node_tree.nodes.get('Principled BSDF')
        if p: p.inputs['Subsurface Weight'].default_value = .0
for o in bpy.data.objects:
    if o.type == 'MESH' and o.data.shape_keys:
        for a in sys.argv[5:]:
            k, v = a.split('=')
            if k in o.data.shape_keys.key_blocks: o.data.shape_keys.key_blocks[k].value = float(v)
H = max((o.matrix_world @ v.co).z for o in bpy.data.objects if o.type == 'MESH' and o.name.startswith('skin') for v in o.data.vertices)
fy = H - .135
V = dict(front=((.9, 1.5, 3.9), (0, H * .51, 0), 60, (560, 1000)), side=((-3.9, 1.2, .9), (0, H * .51, 0), 60, (560, 1000)), back=((-1.4, 1.5, -3.7), (0, H * .51, 0), 60, (560, 1000)),
         face=((.22, fy + .03, .95), (0, fy, .05), 85, (640, 800)), faceside=((-.95, fy, .25), (0, fy, .02), 85, (800, 1000)), faceback=((.5, fy + .2, -.85), (0, fy, .02), 85, (800, 1000)), eyes=((.03, fy + .02, .62), (0, fy + .015, .1), 120, (1000, 560)),
         torso=((.5, 1.45, 1.6), (0, 1.2, 0), 60, (800, 1000)), legs=((-.8, .8, 1.9), (0, .5, 0), 60, (700, 1000)), hand=((.75, 1.0, .75), (.34, .86, .1), 90, (800, 1000)), feet=((.6, .35, .8), (0, .08, .06), 70, (900, 700)))
bpy.context.scene.render.resolution_percentage = int(os.environ.get('PCT', 100)); ims = []
for v in views:
    e, t, l, r = V[v]; f = f'{out}.{v}.png'; P.shoot(f, e, t, l, r); ims.append(Image.open(f).convert('RGB')); os.remove(f)
h = max(i.height for i in ims); W = Image.new('RGB', (sum(i.width for i in ims), h), 'white'); x = 0
for i in ims: W.paste(i, (x, 0)); x += i.width
W.save(out)
