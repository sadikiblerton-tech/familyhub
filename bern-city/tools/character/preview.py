"""Small Cycles preview helper used while building characters (not part of the game)."""
import bpy, numpy as np, math
from mathutils import Matrix, Vector
Y2Z = Matrix(((1,0,0,0),(0,0,-1,0),(0,1,0,0),(0,0,0,1)))

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.preferences.addon_enable(module='cycles')
    s = bpy.context.scene
    s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.samples = 24
    s.cycles.use_denoising = True
    s.view_settings.view_transform = 'AgX'
    s.view_settings.look = 'AgX - Medium High Contrast' if False else 'None'
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (.62, .72, .85, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = .75
    for n, e, a, c in (('key', 3.4, (50, 0, 35), (1, .95, .88)), ('rim', 1.2, (60, 0, 200), (.8, .9, 1))):
        l = bpy.data.lights.new(n, 'SUN'); l.energy = e; l.angle = .05; l.color = c
        o = bpy.data.objects.new(n, l); o.rotation_euler = [math.radians(x) for x in a]; s.collection.objects.link(o)
    return s

def ground():
    bpy.ops.mesh.primitive_plane_add(size=40)
    o = bpy.context.object
    m = bpy.data.materials.new('g'); m.use_nodes = True
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (.32, .32, .32, 1)
    o.data.materials.append(m)

def mesh(name, v, f, mat=None, smooth=True):
    """v in game coordinates (y up)."""
    me = bpy.data.meshes.new(name)
    vv = np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)
    me.from_pydata(vv.tolist(), [], [list(map(int, x)) for x in f])
    if smooth: me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    if mat: me.materials.append(mat)
    return o

def mat(name, col, rough=.5, **kw):
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*col, 1); p.inputs['Roughness'].default_value = rough
    for k, x in kw.items(): p.inputs[k].default_value = x
    return m

def shoot(path, eye, target, lens=50, res=(600, 900), samples=None):
    """eye/target in game coordinates."""
    s = bpy.context.scene
    c = s.camera
    if not c:
        c = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(c); s.camera = c
    c.data.lens = lens; c.data.clip_start = .01
    e = Vector((eye[0], -eye[2], eye[1])); t = Vector((target[0], -target[2], target[1]))
    c.location = e; c.rotation_euler = (t - e).to_track_quat('-Z', 'Y').to_euler()
    s.render.resolution_x, s.render.resolution_y = res
    if samples: s.cycles.samples = samples
    s.render.filepath = path; s.render.image_settings.file_format = 'PNG'
    bpy.ops.render.render(write_still=True)
