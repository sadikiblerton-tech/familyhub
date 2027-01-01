"""Cloth simulation in Blender for duvet and throw; results are cached as npz. python tools/interior/cloth.py"""
import bpy, numpy as np, os, math, sys
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../test-out/interior')
def sim(name,w,l,nx,nz,place,boxes,frames=110,thick=.03,stiff=12,seed=1,mass=.25,sub=1,self_c=True,pressure=0):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
    for c,h in boxes:
        bpy.ops.mesh.primitive_cube_add(size=2,location=c); o=bpy.context.object; o.scale=h; bpy.ops.object.transform_apply(location=False); m=o.modifiers.new('b','BEVEL'); m.width=.035; m.segments=3; o.modifiers.new('c','COLLISION'); o.collision.thickness_outer=.012; o.collision.cloth_friction=14
    U,V=np.meshgrid(np.linspace(0,1,nx),np.linspace(0,1,nz),indexing='ij'); P=place(U,V,np.random.default_rng(seed)).reshape(-1,3); f=[(i*nz+j,(i+1)*nz+j,(i+1)*nz+j+1,i*nz+j+1) for i in range(nx-1) for j in range(nz-1)]
    me=bpy.data.meshes.new(name); me.from_pydata(P.tolist(),[],f); o=bpy.data.objects.new(name,me); sc.collection.objects.link(o); 
    # rest shape is the flat cloth so that the squeezed start shape buckles into folds
    o.shape_key_add(name='Basis'); k=o.shape_key_add(name='rest'); R=np.stack([(U-.5)*w,np.zeros_like(U),(V-.5)*l],-1).reshape(-1,3); k.data.foreach_set('co',R.ravel()); k.value=0
    m=o.modifiers.new('cloth','CLOTH'); s=m.settings; s.quality=4; s.mass=mass; s.tension_stiffness=s.compression_stiffness=stiff; s.shear_stiffness=stiff*.6; s.bending_stiffness=.9; s.air_damping=2; s.rest_shape_key=o.data.shape_keys.key_blocks['rest']; c=m.collision_settings; c.use_self_collision=self_c; c.self_distance_min=.022; c.distance_min=.012; c.collision_quality=2
    m.point_cache.frame_end=frames; sc.frame_end=frames
    for fr in range(1,frames+1):
        sc.frame_set(fr)
        if fr%15==0: print(name,fr,flush=True)
    e=o.evaluated_get(bpy.context.evaluated_depsgraph_get()); q=np.zeros(len(P)*3); e.data.vertices.foreach_get('co',q); q=q.reshape(nx,nz,3); np.savez(f'{OUT}/cloth_{name}.npz',p=q); print(name,q.reshape(-1,3).min(0),q.reshape(-1,3).max(0),flush=True)
if __name__=='__main__':
    which=sys.argv[1:] or ['duvet','throw']
    # Blender axes: x = t, y = -s, z = up. Local zero: bed centre x, headboard z0, mattress top
    if 'duvet' in which:
        mat=[((0,-1.12,-.13),(.80,1.01,.13)),((0,-1.1,-.8),(3,3,.24))]
        def pl(U,V,r):
            # thrown open towards the far side: folded over itself along a diagonal, squeezed
            x=-.30+U*1.38+.10*V; y=-(.62+V*1.52); z=.10+.05*np.sin(U*9+V*3)+.04*np.sin(V*11-U*5)+.02*r.standard_normal(U.shape); k=np.clip((.24-V)/.24,0,1); y=y-k*.62*(1.0-.25*U); z=z+np.sin(np.clip(k*2,0,1)*math.pi/2)*.10+k*.04; x=x+.10*k; return np.stack([x,y,z],-1)
        sim('duvet',1.62,2.06,48,60,pl,mat,75)
    if 'throw' in which:
        # seat, back rest and arm of the sofa; origin = throw anchor at the back's top edge
        bx=[((0,.10,-.10),(.6,.10,.14)),((0,-.20,-.06),(.6,.12,.22)),((0,-.62,-.22),(.6,.42,.1)),((0,-.5,-.75),(3,3,.1))]
        def pt(U,V,r): return np.stack([-.24+U*.50+.03*V,.24-V*1.30,.26+.03*np.sin(U*14+V*4)+.01*r.standard_normal(U.shape)],-1)
        sim('throw',.75,1.6,30,62,pt,bx,75,mass=.2)
