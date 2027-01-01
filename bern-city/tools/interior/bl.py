"""Blender side: loads scene.pkl into bpy, materials for previews and bakes."""
import bpy, numpy as np, pickle, os, math
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../test-out/interior'); TEX=OUT+'/tex/'
TEXTURED=dict(floor_oak=1,oak=.7,plaster=.6,linen=.9,knit=1,rug=1,tile_floor=.8,tile_wall=1,terrazzo=.5,concrete=.8,epoxy=.6,ramp=1,steel=.4,leather=1,stone=.3)
def reset(samples=32,size=(960,540)):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.preferences.addon_enable(module='cycles'); s=bpy.context.scene; s.render.engine='CYCLES'; c=s.cycles; c.device='CPU'; c.samples=samples; c.use_denoising=True; c.max_bounces=7; c.diffuse_bounces=5; c.glossy_bounces=3; c.transparent_max_bounces=10; c.caustics_reflective=c.caustics_refractive=False; c.sample_clamp_indirect=6; s.render.resolution_x,s.render.resolution_y=size; s.view_settings.view_transform='AgX'; s.render.threads_mode='FIXED'; s.render.threads=4; return s
IMG={}
def img(f,data):
    k=(f,data)
    if k not in IMG: i=bpy.data.images.load(TEX+f); i.colorspace_settings.name='Non-Color' if data else 'sRGB'; IMG[k]=i
    return IMG[k]
def material(name):
    if name in bpy.data.materials: return bpy.data.materials[name]
    m=bpy.data.materials.new(name); m.use_nodes=True; t=m.node_tree; N=t.nodes; L=t.links; b=N['Principled BSDF']; col=N.new('ShaderNodeAttribute'); col.attribute_name='col'; pbr=N.new('ShaderNodeAttribute'); pbr.attribute_name='pbr'; sep=N.new('ShaderNodeSeparateXYZ'); L.new(pbr.outputs['Vector'],sep.inputs[0])
    def tex(f,data): i=N.new('ShaderNodeTexImage'); i.image=img(f,data); return i
    if name in TEXTURED:
        mx=N.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='MULTIPLY'; mx.inputs[0].default_value=1; L.new(tex(name+'_c.png',False).outputs[0],mx.inputs[6]); L.new(col.outputs['Color'],mx.inputs[7]); L.new(mx.outputs[2],b.inputs['Base Color']); nm=N.new('ShaderNodeNormalMap'); nm.inputs[0].default_value=TEXTURED[name]; L.new(tex(name+'_n.png',True).outputs[0],nm.inputs[1]); L.new(nm.outputs[0],b.inputs['Normal']); s=N.new('ShaderNodeSeparateColor'); L.new(tex(name+'_o.png',True).outputs[0],s.inputs[0]); L.new(s.outputs[1],b.inputs['Roughness']); L.new(s.outputs[2],b.inputs['Metallic'])
    elif name in('print','decal'):
        mx=N.new('ShaderNodeMix'); mx.data_type='RGBA'; mx.blend_type='MULTIPLY'; mx.inputs[0].default_value=1; i=tex('print_c.png',False); L.new(i.outputs[0],mx.inputs[6]); L.new(col.outputs['Color'],mx.inputs[7]); L.new(mx.outputs[2],b.inputs['Base Color']); L.new(sep.outputs[0],b.inputs['Roughness']); e=N.new('ShaderNodeMath'); e.operation='GREATER_THAN'; e.inputs[1].default_value=.5; L.new(sep.outputs[2],e.inputs[0]); L.new(mx.outputs[2],b.inputs['Emission Color']); L.new(e.outputs[0],b.inputs['Emission Strength'])
        if name=='decal': L.new(i.outputs[0],b.inputs['Alpha'])
    elif name=='emit': L.new(col.outputs['Color'],b.inputs['Base Color']); L.new(col.outputs['Color'],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=EMIT[0]
    elif name=='glass':
        N.remove(b); g=N.new('ShaderNodeBsdfGlossy'); g.inputs['Roughness'].default_value=.01; tr=N.new('ShaderNodeBsdfTransparent'); f=N.new('ShaderNodeFresnel'); mx=N.new('ShaderNodeMixShader'); lp=N.new('ShaderNodeLightPath'); mm=N.new('ShaderNodeMath'); mm.operation='MULTIPLY'; L.new(f.outputs[0],mm.inputs[0]); L.new(lp.outputs['Is Camera Ray'],mm.inputs[1]); L.new(mm.outputs[0],mx.inputs[0]); L.new(tr.outputs[0],mx.inputs[1]); L.new(g.outputs[0],mx.inputs[2]); L.new(mx.outputs[0],N['Material Output'].inputs[0])
    elif name=='mirror': b.inputs['Base Color'].default_value=(.9,.9,.9,1); b.inputs['Metallic'].default_value=1; b.inputs['Roughness'].default_value=.01
    elif name=='sheer':
        N.remove(b); d=N.new('ShaderNodeBsdfDiffuse'); tl=N.new('ShaderNodeBsdfTranslucent'); tr=N.new('ShaderNodeBsdfTransparent'); a=N.new('ShaderNodeMixShader'); c=N.new('ShaderNodeMixShader'); L.new(col.outputs['Color'],d.inputs[0]); L.new(col.outputs['Color'],tl.inputs[0]); a.inputs[0].default_value=.5; L.new(d.outputs[0],a.inputs[1]); L.new(tl.outputs[0],a.inputs[2]); c.inputs[0].default_value=.5; L.new(tr.outputs[0],c.inputs[1]); L.new(a.outputs[0],c.inputs[2]); L.new(c.outputs[0],N['Material Output'].inputs[0])
    else:
        L.new(col.outputs['Color'],b.inputs['Base Color']); L.new(sep.outputs[0],b.inputs['Roughness']); L.new(sep.outputs[1],b.inputs['Metallic'])
        if name=='frost': b.inputs['Roughness'].default_value=.5
    return m
EMIT=[4.0]
def mesh(name,q,mats=None,lm=False):
    P=q['p'][:,[0,2,1]]*[1,-1,1]; Nn=q['n'][:,[0,2,1]]*[1,-1,1]; F=q['f']; me=bpy.data.meshes.new(name); me.vertices.add(len(P)); me.vertices.foreach_set('co',P.astype('f4').ravel()); me.loops.add(F.size); me.loops.foreach_set('vertex_index',F.astype('i4').ravel()); me.polygons.add(len(F)); me.polygons.foreach_set('loop_start',np.arange(0,F.size,3,dtype='i4')); me.update(calc_edges=True)
    li=F.ravel(); u=me.uv_layers.new(name='uv'); u.data.foreach_set('uv',q['uv'][li].astype('f4').ravel())
    if lm: l=me.uv_layers.new(name='lm'); l.data.foreach_set('uv',q['l'][li].astype('f4').ravel())
    a=me.color_attributes.new('col','FLOAT_COLOR','POINT'); a.data.foreach_set('color',np.c_[q['c'],np.ones(len(P))].astype('f4').ravel()); a=me.attributes.new('pbr','FLOAT_VECTOR','POINT'); a.data.foreach_set('vector',q['pbr'].astype('f4').ravel())
    me.polygons.foreach_set('use_smooth',np.ones(len(F),bool)); me.normals_split_custom_set_from_vertices(Nn.astype('f4')); me.validate(clean_customdata=False); o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o); return o
def load(): return pickle.load(open(OUT+'/scene.pkl','rb'))
def populate(D,skip=()):
    O={}
    for k,d in D['nodes'].items():
        if any(k.startswith(s) for s in skip): continue
        for kind in('parts','lm'):
            for mat,q in d[kind].items(): o=mesh(f'{k}|{mat}|{kind}',q,lm=kind=='lm'); o.data.materials.append(material(mat)); O.setdefault(k,[]).append(o)
    return O
def sun(dirlocal,strength):
    """dirlocal = direction towards the sun in building axes (x,y up,z)."""
    from mathutils import Vector
    l=bpy.data.lights.new('sun','SUN'); l.energy=strength; l.angle=.0093; l.color=(1,.86,.70); o=bpy.data.objects.new('sun',l); bpy.context.scene.collection.objects.link(o); o.rotation_euler=Vector((dirlocal[0],-dirlocal[2],dirlocal[1])).to_track_quat('Z','Y').to_euler(); return o
def world(strength=1,ground=.35):
    w=bpy.data.worlds.new('w'); bpy.context.scene.world=w; w.use_nodes=True; t=w.node_tree; N=t.nodes; b=N['Background']; g=N.new('ShaderNodeTexCoord'); s=N.new('ShaderNodeSeparateXYZ'); r=N.new('ShaderNodeValToRGB'); mp=N.new('ShaderNodeMapRange'); t.links.new(g.outputs['Generated'],s.inputs[0]); t.links.new(s.outputs[2],mp.inputs[0]); mp.inputs[1].default_value=-1; mp.inputs[2].default_value=1; t.links.new(mp.outputs[0],r.inputs[0]); e=r.color_ramp.elements; e[0].position=.495; e[0].color=(.20*ground/.35,.22*ground/.35,.17*ground/.35,1); e[1].position=.505; e[1].color=(.82,.92,1.0,1); q=e.new(1.0); q.color=(.45,.68,1.05,1); t.links.new(r.outputs[0],b.inputs[0]); b.inputs[1].default_value=strength
def cam(pos,look,fov=72):
    from mathutils import Vector
    c=bpy.data.cameras.new('c'); c.angle=math.radians(fov); c.clip_start=.03; o=bpy.data.objects.new('c',c); bpy.context.scene.collection.objects.link(o); p=Vector((pos[0],-pos[2],pos[1])); q=Vector((look[0],-look[2],look[1])); o.location=p; o.rotation_euler=(p-q).to_track_quat('Z','Y').to_euler(); bpy.context.scene.camera=o; return o
