"""Cycles preview of a GLB: python render.py file.glb out_prefix view[,view] [w] [samples] [clay]"""
import sys, math, bpy, mathutils
glb, out, views = sys.argv[1:4]; W = int(sys.argv[4]) if len(sys.argv) > 4 else 960; S = int(sys.argv[5]) if len(sys.argv) > 5 else 32; MODE = sys.argv[6] if len(sys.argv) > 6 else ''
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.preferences.addon_enable(module='cycles')
bpy.ops.import_scene.gltf(filepath=glb); sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = S; sc.cycles.use_denoising = True
sc.cycles.max_bounces = 8; sc.cycles.transparent_max_bounces = 16; sc.render.threads_mode = 'FIXED'; sc.render.threads = 4
sc.render.resolution_x = W; sc.render.resolution_y = int(W * .56); sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast' ; sc.view_settings.exposure = .35
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; n = w.node_tree; g = n.nodes; bg = g['Background']
# overcast-bright sky with dark treeline/buildings near the horizon: shows reflections like a street would
tc = g.new('ShaderNodeTexCoord'); sep = g.new('ShaderNodeSeparateXYZ'); ramp = g.new('ShaderNodeValToRGB'); n.links.new(tc.outputs['Generated'], sep.inputs[0])
at = g.new('ShaderNodeMath'); at.operation = 'ARCTAN2'; n.links.new(sep.outputs[0], at.inputs[0]); n.links.new(sep.outputs[1], at.inputs[1])
noise = g.new('ShaderNodeTexNoise'); noise.noise_dimensions = '1D'; noise.inputs['Scale'].default_value = 3.; noise.inputs['Detail'].default_value = 3; n.links.new(at.outputs[0], noise.inputs['W'])
off = g.new('ShaderNodeMath'); off.operation = 'MULTIPLY_ADD'; off.inputs[1].default_value = -.16; off.inputs[2].default_value = .125; n.links.new(noise.outputs['Fac'] if 'Fac' in noise.outputs else noise.outputs[0], off.inputs[0])
add = g.new('ShaderNodeMath'); n.links.new(sep.outputs[2], add.inputs[0]); n.links.new(off.outputs[0], add.inputs[1]); n.links.new(add.outputs[0], ramp.inputs[0])
cr = ramp.color_ramp; cr.elements[0].position = 0.; cr.elements[0].color = (.10, .10, .09, 1); cr.elements[1].position = 1; cr.elements[1].color = (.42, .55, .80, 1)
for p, c in ((.075, (.09, .10, .07, 1)), (.10, (1.1, 1.15, 1.2, 1)), (.3, (.85, .95, 1.1, 1)), (.6, (.60, .74, .98, 1))): e = cr.elements.new(p); e.color = c
n.links.new(ramp.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = .9
sun = bpy.data.lights.new('s', 'SUN'); sun.energy = 3.2; sun.angle = .01; sun.color = (1, .95, .86); so = bpy.data.objects.new('s', sun); sc.collection.objects.link(so); so.rotation_euler = (math.radians(48), 0, math.radians(35))
bpy.ops.mesh.primitive_plane_add(size=200); pl = bpy.context.object; m = bpy.data.materials.new('ground'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (.12, .12, .118, 1); b.inputs['Roughness'].default_value = .8; pl.data.materials.append(m)
t = m.node_tree.nodes.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 400; r = m.node_tree.nodes.new('ShaderNodeMapRange'); r.inputs[3].default_value = .05; r.inputs[4].default_value = .2; m.node_tree.links.new(t.outputs[0], r.inputs[0]); m.node_tree.links.new(r.outputs[0], b.inputs['Base Color'])
for mt in bpy.data.materials:
    if not mt.use_nodes: continue
    p = mt.node_tree.nodes.get('Principled BSDF')
    if not p: continue
    if MODE.startswith('hl:') and mt.name == MODE[3:]: p.inputs['Emission Color'].default_value = (1, 0, 0, 1); p.inputs['Emission Strength'].default_value = 1
    if MODE == 'clay' and mt.name != 'ground':
        for l in list(mt.node_tree.links):
            if l.to_node == p: mt.node_tree.links.remove(l)
        p.inputs['Base Color'].default_value = (.45, .45, .45, 1); p.inputs['Metallic'].default_value = 0; p.inputs['Roughness'].default_value = .25; p.inputs['Alpha'].default_value = 1
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co; cam.clip_start = .02
# game coords (x left, y up, z forward) -> blender (x, -z, y)
def g2b(p): return mathutils.Vector((p[0], -p[2], p[1]))
V = dict(f34=((4.1, 1.65, 5.6), (0, .62, .25), 42), r34=((4.2, 1.7, -5.6), (0, .66, -.3), 42), side=((9, 1.3, 0), (0, .66, 0), 62), front=((0, 1.2, 8.5), (0, .66, 0), 70), rear=((0, 1.2, -8.5), (0, .68, 0), 70), top=((.01, 9, 0), (0, .6, 0), 60),
  flow=((2.2, .75, 4.6), (.1, .62, 1.2), 42), lamp=((1.7, .95, 3.35), (.62, .62, 2.0), 60), tail=((1.7, 1.2, -3.6), (.5, .8, -2.1), 52), wheel=((2.6, .6, 1.9), (.85, .34, 1.32), 70), door=((3.0, 1.35, .9), (.7, .8, .1), 48),
  int=((.37, 1.20, -.22), (.17, .93, .9), 20), int2=((.0, 1.22, -.55), (0, .85, .6), 18), intside=((2.4, 1.5, -.2), (.1, .8, .15), 40), seat=((1.5, 1.35, 1.0), (.3, .7, -.1), 30), dash=((.37, 1.17, -.15), (.37, .93, .6), 32), grille=((.6, .7, 4.2), (0, .5, 2.2), 65), rlow=((1.2, .6, -4.8), (0, .55, -2.2), 50), behind=((-3.2, 1.7, -7.2), (0, .7, 0), 40))
s = float(sys.argv[7]) if len(sys.argv) > 7 else 1
for v in views.split(','):
    if v[0] == '@': nm, rest = v[1:].split('='); q = [float(x) for x in rest.split('/')]; p, t, f = q[:3], q[3:6], q[6]
    else: nm = v; p, t, f = V[v]; p = tuple(c * s for c in p)
    co.location = g2b(p); d = g2b(t) - co.location; co.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler(); cam.lens = f
    sc.render.filepath = f'{out}_{nm}.png'; bpy.ops.render.render(write_still=True)
