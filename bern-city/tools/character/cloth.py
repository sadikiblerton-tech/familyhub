"""Runs Blender's cloth solver on a garment that was offset from the body surface."""
import bpy, numpy as np, time


def _obj(name, v, f):
    me = bpy.data.meshes.new(name)
    fs = [list(dict.fromkeys(map(int, q))) for q in f]
    me.from_pydata(np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).tolist(), [], fs)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return o


def simulate(v, f, colliders, pin, grow=(.02, .06), frames=45, stiff=12, bend=.4, mass=.35, thick=.004, pressure=0.0, quality=8, goal=.9, selfcol=False,
             gravity=1.0):
    """pin: per-vertex 0..1 goal weight. Returns simulated vertices (same order)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.frame_start = 1; s.frame_end = frames; s.render.fps = 30
    for i, (cv, cf) in enumerate(colliders):
        c = _obj(f'col{i}', cv, cf); m = c.modifiers.new('c', 'COLLISION')
        c.collision.thickness_outer = thick; c.collision.cloth_friction = 12
    o = _obj('cloth', v, f)
    g = o.vertex_groups.new(name='pin')
    for w in np.unique(np.round(pin, 2)):
        if w > 0: g.add(np.nonzero(np.round(pin, 2) == w)[0].tolist(), float(w), 'REPLACE')
    # Larger rest shape (mostly lengthwise) makes the fabric buckle into folds.
    gx, gy = grow
    o.shape_key_add(name='Basis'); k = o.shape_key_add(name='rest'); k.value = 0
    rv = np.stack([v[:, 0] * (1 + gx), -v[:, 2] * (1 + gx), v[:, 1] * (1 + gy)], 1)
    k.data.foreach_set('co', rv.ravel())
    m = o.modifiers.new('cl', 'CLOTH'); cs = m.settings
    cs.quality = quality; cs.mass = mass
    cs.tension_stiffness = stiff; cs.compression_stiffness = stiff; cs.shear_stiffness = stiff * .5; cs.bending_stiffness = bend
    cs.tension_damping = cs.compression_damping = 8; cs.shear_damping = 8; cs.bending_damping = .6; cs.air_damping = 3
    cs.vertex_group_mass = 'pin'; cs.pin_stiffness = goal
    cs.rest_shape_key = k
    cs.effector_weights.gravity = gravity
    m.collision_settings.collision_quality = 3; m.collision_settings.distance_min = .003
    m.collision_settings.use_self_collision = selfcol; m.collision_settings.self_distance_min = .003
    m.point_cache.frame_start = 1; m.point_cache.frame_end = frames
    t = time.time()
    for fr in range(1, frames + 1): s.frame_set(fr)
    dg = bpy.context.evaluated_depsgraph_get(); ev = o.evaluated_get(dg)
    c = np.zeros(len(v) * 3); ev.data.vertices.foreach_get('co', c); c = c.reshape(-1, 3)
    print(f'cloth {len(v)} verts {frames} frames {time.time()-t:.1f}s move={np.abs(np.stack([c[:,0],c[:,2],-c[:,1]],1)-v).mean():.4f}')
    return np.stack([c[:, 0], c[:, 2], -c[:, 1]], 1)
