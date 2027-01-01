"""Renders 8 furnished rooms (3.4 x 2.5 x 4.5 m) into public/textures/rooms.jpg for interior mapping.
Pinhole camera 3.0 m in front of the window plane, image border = window plane border. Atlas 4 x 2."""
import bpy, math, os, sys, random, numpy as np
bpy.ops.preferences.addon_enable(module='cycles'); ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..')
W, H, D, CAM = 3.4, 2.5, 4.5, 3.0; TW, TH = 512, 376
def mat(c, rough=.7, em=0, met=0, noise=0):
    m = bpy.data.materials.new('m'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; c = tuple(int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)); l = tuple(v ** 2.2 for v in c) + (1,); b.inputs['Base Color'].default_value = l; b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = met
    if em: b.inputs['Emission Color'].default_value = l; b.inputs['Emission Strength'].default_value = em
    if noise:
        n = m.node_tree.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = noise; r = m.node_tree.nodes.new('ShaderNodeMixRGB'); r.blend_type = 'MULTIPLY'; r.inputs[0].default_value = .6; r.inputs[1].default_value = l; m.node_tree.links.new(n.outputs['Color'], r.inputs[2]); m.node_tree.links.new(r.outputs[0], b.inputs['Base Color'])
    return m
# x right, y depth (into the room, positive), z up
def box(x0, y0, z0, x1, y1, z1, m, bev=.01):
    bpy.ops.mesh.primitive_cube_add(size=1, location=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)); o = bpy.context.object; o.scale = (x1 - x0, y1 - y0, z1 - z0); bpy.ops.object.transform_apply(scale=True); o.data.materials.append(m)
    if bev: b = o.modifiers.new('b', 'BEVEL'); b.width = bev; b.segments = 3
    for p in o.data.polygons: p.use_smooth = False
    return o
def cyl(x, y, z0, z1, r, m, r2=None): bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r if r2 is None else r2, depth=z1 - z0, location=(x, y, (z0 + z1) / 2), vertices=32); o = bpy.context.object; o.data.materials.append(m); bpy.ops.object.shade_smooth(); return o
def plant(x, y, s, rng):
    cyl(x, y, 0, .3 * s, .13 * s, mat('#8f8a80')); g = [mat('#3f6a35', .5), mat('#56803f', .5)]
    for i in range(40):
        a = rng.random() * 6.28; r = rng.random() * .32 * s; bpy.ops.mesh.primitive_plane_add(size=.16 * s, location=(x + math.cos(a) * r, y + math.sin(a) * r, .4 * s + rng.random() * .8 * s), rotation=(rng.random() * 2, rng.random() * 2, a)); o = bpy.context.object; o.scale = (.5, 1.3, 1); o.data.materials.append(g[i % 2])
def room(i):
    bpy.ops.wm.read_factory_settings(use_empty=True); rng = random.Random(i * 13 + 5); s = bpy.context.scene
    wallc = ['#e8e4da', '#dfe3e2', '#efe6d2', '#d8ddcf', '#e9dcd2', '#e6e6e6', '#d2dbe3', '#f0ead9'][i]; fl = ['#8a6444', '#a98660', '#6d4d35', '#b59a78', '#7b5a40', '#9a9a98', '#8f7253', '#a67f58'][i]; w = mat(wallc, .9); f = mat(fl, .45, noise=3); c = mat('#f2f0ea', .95); x = W / 2
    box(-x, 0, -.1, x, D, 0, f, 0); box(-x, 0, H, x, D, H + .1, c, 0); box(-x - .1, 0, 0, -x, D, H, w, 0); box(x, 0, 0, x + .1, D, H, w, 0); box(-x, D, 0, x, D + .1, H, w, 0); wh = mat('#f4f2ec', .5); box(-x, D - .02, 0, x, D, .07, wh, .003); box(-x, 0, 0, -x + .02, D, .07, wh, .003); box(x - .02, 0, 0, x, D, .07, wh, .003)
    dx = rng.choice([-1.1, 1.1, .9]); dm = mat(rng.choice(['#ece8df', '#a98a66', '#e6e2d8']), .5); box(dx - .5, D - .04, 0, dx + .5, D, 2.1, wh, .01); box(dx - .43, D - .06, 0, dx + .43, D - .03, 2.03, dm, .01)  # door
    oak = mat(rng.choice(['#9c7a55', '#c3a27b', '#5a4232', '#e5e1d8']), .5); dk = mat('#2a2c2f', .4); cu = ['#6b7686', '#8a5a4a', '#5f6e5c', '#b9a88c', '#4d5566', '#8f8d88', '#7a4f5a', '#c2b49a'][i]; so = mat(cu, .95); ks = [mat(k, .95) for k in ('#c9a24a', '#d8d2c6', '#a2483b', '#54718a')]
    kind = i % 4
    if kind in (0, 3):  # living room
        side = -1 if i % 2 == 0 else 1; q = lambda a, b: (min(a * side, b * side), max(a * side, b * side)); a, b = q(.75, 1.68); box(a, 1.2, .12, b, 3.3, .42, so, .05); a, b = q(1.45, 1.69); box(a, 1.2, .3, b, 3.3, .85, so, .07); [box(*((q(.75, 1.68)[0]), y, .12, q(.75, 1.68)[1], y + .2, .62), so, .05) for y in (1.1, 3.2)]
        for k in range(3): a, b = q(1.25, 1.45); o = box(a, 1.4 + k * .6, .42, b, 1.8 + k * .6, .8, ks[(i + k) % 4], .07)
        cyl(-.1 * side, 2.2, .36, .4, .42, oak); cyl(-.1 * side, 2.2, 0, .36, .03, dk); box(-1.0, 1.2, .003, 1.0, 3.4, .015, mat(['#a39a8a', '#7a3d35', '#c8c0b0', '#56606b'][(i // 2) % 4], .98, noise=25), .004)
        a, b = q(-1.68, -1.25); box(a, 1.3, .0, b, 3.0, .45, oak, .01); a, b = q(-1.5, -1.45); box(a, 1.55, .55, b, 2.75, 1.25, dk, .01); cyl(1.35 * side, 3.9, 0, 1.5, .012, dk); cyl(1.35 * side, 3.9, 1.45, 1.75, .2, mat('#f0e2c2', .9, 1.5), .13); plant(-1.3 * side, 3.8, 1.1, rng)
    if kind == 1:  # kitchen with table
        box(-1.69, 1.0, .1, -1.1, 4.3, .86, mat(['#e9e6de', '#aab6ac'][i // 4], .35), .006); box(-1.69, 1.0, .86, -1.07, 4.3, .9, mat('#4b4a48', .3), .006); box(-1.69, 1.0, 1.45, -1.33, 4.3, 2.15, mat(['#e9e6de', '#aab6ac'][i // 4], .35), .006); [box(-1.095, 1.02 + k * .6, .12, -1.085, 1.59 + k * .6, .84, mat('#dcd8ce', .35), .004) for k in range(5)]; box(.1, 1.6, .71, 1.5, 2.5, .745, oak, .01); [box(a, b, 0, a + .05, b + .05, .71, oak, .005) for a in (.15, 1.4) for b in (1.65, 2.4)]
        for a, b, d in ((.3, 1.1, 1), (1.0, 1.1, 1), (.3, 2.75, -1), (1.0, 2.75, -1)): box(a, b, .43, a + .4, b + .4, .47, dk, .01); y = b if d > 0 else b + .37; box(a, y, .47, a + .4, y + .03, .88, dk, .01); [box(a + u, b + v, 0, a + u + .03, b + v + .03, .43, dk, .004) for u in (.02, .35) for v in (.02, .35)]
        cyl(.8, 2.05, 1.55, 1.8, .24, mat(['#c8452f', '#e9e4d4'][i // 4], .5, .6), .05); cyl(.8, 2.05, 1.8, 2.5, .006, dk); cyl(.9, 2.0, .745, .83, .13, mat('#7f9db0', .3), .16)
    if kind == 2:  # bedroom / study
        box(-1.1, 2.3, .1, .7, 4.35, .32, oak, .02); box(-1.08, 2.32, .32, .68, 4.3, .52, mat('#f0eee8', .95), .07); box(-1.1, 2.28, .44, .7, 3.7, .6, so, .06); [box(-1.0 + k * .85, 3.8, .5, -.25 + k * .85, 4.25, .68, mat('#f3f1ec', .95), .07) for k in (0, 1)]; box(-1.15, 4.38, .1, .75, 4.45, 1.0, oak, .02); box(1.1, 1.6, 0, 1.69, 3.6, 2.15, mat('#dedad0', .5), .008); box(.9, 3.95, 0, 1.3, 4.35, .45, oak, .01); cyl(1.1, 4.15, .45, .8, .1, mat('#f4e6c6', .9, 2), .07); box(-1.69, .8, .7, -1.1, 2.0, .735, oak, .008); box(-1.6, 1.1, .78, -1.57, 1.7, 1.15, dk, .01)
    # shelf with books and pictures
    if kind != 1:
        sx = -1.0 if dx > 0 else .2
        if kind == 2: sx = None
        if sx is not None:
            box(sx, D - .32, 0, sx + .9, D - .02, 1.95, oak, .01)
            for k in range(5):
                z = .08 + k * .37; box(sx + .03, D - .33, z, sx + .87, D - .3, z + .32, dk, 0); xx = sx + .05
                while xx < sx + .8: t = rng.uniform(.018, .05); h = rng.uniform(.18, .29); box(xx, D - .36, z, xx + t, D - .31, z + h, mat(rng.choice(['#a53c32', '#d9cfb8', '#3c5570', '#55703f', '#c99a3a', '#e6e2da', '#2f3135']), .7), 0); xx += t + (rng.uniform(.05, .2) if rng.random() < .15 else .002)
    for k in range(rng.choice([1, 2])): y = rng.uniform(1.2, 3.0); s_ = rng.choice([-1, 1]); a = s_ * 1.695; box(min(a, a - s_ * .02), y, 1.3, max(a, a - s_ * .02), y + .6, 1.3 + rng.choice([.45, .8]), mat(rng.choice(['#c56b3c', '#3c6a86', '#d8c9a2', '#6a8a5a', '#8a3f4d']), .6, noise=6), .006)
    cyl(0, 2.2, 2.32, 2.46, .22, mat('#fff2d8', .9, 5), .2)
    for (n, loc, rot, sz, sy, e, col) in (('win', (0, -.3, 1.45), (math.radians(90), 0, 0), 3.0, 2.0, 95, (.93, .97, 1)), ('lamp', (0, 2.2, 2.25), (0, 0, 0), .5, .5, 42, (1, .84, .62))):
        l = bpy.data.lights.new(n, 'AREA'); l.shape = 'RECTANGLE'; l.size = sz; l.size_y = sy; l.energy = e; l.color = col; o = bpy.data.objects.new(n, l); o.location = loc; o.rotation_euler = rot; o.visible_camera = False; s.collection.objects.link(o)
    cd = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cd); co.location = (0, -CAM, H / 2); co.rotation_euler = (math.radians(90), 0, 0); cd.sensor_fit = 'HORIZONTAL'; cd.angle = 2 * math.atan(W / 2 / CAM); cd.clip_start = CAM - .02; s.collection.objects.link(co); s.camera = co
    s.render.engine = 'CYCLES'; s.cycles.samples = 48; s.cycles.use_denoising = True; s.render.resolution_x = TW; s.render.resolution_y = TH; s.view_settings.view_transform = 'AgX' if False else 'Standard'; s.view_settings.exposure = .1; s.render.image_settings.file_format = 'PNG'; s.render.filepath = ROOT + f'/test-out/city/room{i}.png'; bpy.ops.render.render(write_still=True)
if __name__ == '__main__':
    a = sys.argv[1:]
    if a and a[0] != 'pack': [room(int(i)) for i in a]
    else:
        import cv2; r = [cv2.imread(ROOT + f'/test-out/city/room{i}.png') for i in range(8)]; im = np.vstack([np.hstack(r[:4]), np.hstack(r[4:])]); cv2.imwrite(ROOT + '/public/textures/rooms.jpg', im, [cv2.IMWRITE_JPEG_QUALITY, 86]); print(im.shape)
