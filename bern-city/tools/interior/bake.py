"""Cycles light bakes. python tools/interior/bake.py <layer> <group> <lm|vtx> [samples]   layer: sky|sun|lamp  group: 0 flat, 1 core/garage/exterior
Result: test-out/interior/bake_<layer>_<group>_<kind>.npy  (value 1 = irradiance PI; i.e. radiance of a white diffuser)."""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import bl,bpy,numpy as np,time,math
MEAN=dict(floor_oak=(.515,.363,.219),oak=(.553,.381,.219),plaster=(.80,.80,.80),linen=(.67,.665,.65),knit=(.63,.62,.605),rug=(.54,.52,.50),tile_floor=(.44,.41,.357),tile_wall=(.80,.81,.79),terrazzo=(.49,.465,.414),concrete=(.44,.43,.40),epoxy=(.21,.22,.22),ramp=(.28,.27,.25),steel=(.5,.5,.5),leather=(.68,.68,.68),stone=(.67,.64,.59),print=(.55,.53,.5),decal=(.3,.3,.3),mirror=(.75,.75,.75),frost=(.7,.7,.7))
GROUP=lambda n:0 if n=='FLAT' or n.startswith(('D_BED','D_OFF','D_BATH','D_BALC','D_FLAT','W_','MUG','PHONE','TV','MONITOR')) else 1
INNER=('D_BED','D_OFF','D_BATH')
def concat(D,sel,kinds):
    P=[];N=[];C=[];F=[];Lm=[];o=0;idx=[]
    for k,d in D['nodes'].items():
        if not sel(k): continue
        for kind in kinds:
            for mat,q in d[kind].items():
                if mat in('glass',) : continue
                c=q['c']*np.array(MEAN.get(mat,(1,1,1))); c=np.where(q['pbr'][:,1:2]>.5,np.minimum(c,.5),c); idx.append((k,kind,mat,o,len(q['p']))); P.append(q['p']);N.append(q['n']);C.append(c);F.append(q['f']+o);Lm.append(q['l'] if 'l' in q else q['uv']); o+=len(q['p'])
    n=len(P) and o
    if not n: return None
    return dict(p=np.concatenate(P),n=np.concatenate(N),c=np.concatenate(C),uv=np.zeros((o,2)),l=np.concatenate(Lm),pbr=np.zeros((o,3)),f=np.concatenate(F)),idx
def simple(name,img=None,trans=0):
    m=bpy.data.materials.new(name); m.use_nodes=True; t=m.node_tree; N=t.nodes; N.clear(); d=N.new('ShaderNodeBsdfDiffuse'); a=N.new('ShaderNodeAttribute'); a.attribute_name='col'; o=N.new('ShaderNodeOutputMaterial'); t.links.new(a.outputs['Color'],d.inputs[0]); sh=d.outputs[0]
    if trans: tl=N.new('ShaderNodeBsdfTranslucent'); tr=N.new('ShaderNodeBsdfTransparent'); x=N.new('ShaderNodeMixShader'); y=N.new('ShaderNodeMixShader'); x.inputs[0].default_value=.5; y.inputs[0].default_value=1-trans; t.links.new(a.outputs['Color'],tl.inputs[0]); t.links.new(sh,x.inputs[1]); t.links.new(tl.outputs[0],x.inputs[2]); t.links.new(tr.outputs[0],y.inputs[1]); t.links.new(x.outputs[0],y.inputs[2]); sh=y.outputs[0]
    t.links.new(sh,o.inputs[0])
    if img: i=N.new('ShaderNodeTexImage'); i.image=img; u=N.new('ShaderNodeUVMap'); u.uv_map='lm'; t.links.new(u.outputs[0],i.inputs[0]); N.active=i; i.select=True
    return m
def occluders():
    """Hull of the building around the modelled parts, the ground and the neighbour balcony."""
    import scene as sc, arch; BS=arch.BS; S=sc.Scene(); O='OCC'; g=sc.C(118,126,92); w=sc.C(205,202,194); op=[o for o in BS.SITE['openings']]
    he=[(o['s0'],o['s1'],o['y0']-4,o['y1']-4) for o in op if o['side']=='E']; hw=[(84.5-o['s1'],84.5-o['s0'],o['y0']-4,o['y1']-4) for o in op if o['side']=='W']
    S.rect(O,'plain',(11.53,6.7,84.5),(0,0,-84.5),(0,25.3,0),[(84.5-b,84.5-a,c-2.7,d-2.7) for a,b,c,d in he],w); S.rect(O,'plain',(0,4,0),(0,0,84.5),(0,28,0),[(84.5-b,84.5-a,c,d) for a,b,c,d in hw],w); S.rect(O,'plain',(0,32,0),(11.53,0,0),(0,0,84.5),(),w)
    for s in(0,84.5): S.rect(O,'plain',(0,4,s),(11.53,0,0),(0,28,0),(),w)
    r=BS.RAMP
    S.rect(O,'plain',(-80,7.78,-80),(0,0,260),(200,0,0),[(80,164.5,80-.05,80+11.55),(80+26,80+53.9,80+17.0,80+21.4),(80+65.2,80+68.1,91.4,99.6)],g)
    y=arch.FY-.02+arch.ST
    for k in(-1,1,2): yy=arch.FY-.02+k*arch.ST; S.add(O,'plain',sc.box(11.54,12.95,yy-.18,yy,59.45,65.1,.002),sc.C(220,217,210)); S.add(O,'plain',sc.box(12.88,12.95,yy,yy+1,59.45,65.1,.002),sc.C(220,217,210))
    S.add(O,'plain',sc.box(31,52,7,11.9,8,60,.01),sc.C(190,186,176)) # low shops opposite
    from build import dump
    for c in S.charts: c.update(x=0,y=0,w=1,h=1,r=0)
    for n in S.nodes.values():
        for mat,m in n.lm: m.l2=m.l
    d=dump(S)['nodes'][O]; d['lm']['plain']['pbr']=np.zeros((len(d['lm']['plain']['p']),3)); return d
def neutral():
    w=bpy.data.worlds.new('w'); bpy.context.scene.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(1,1,1,1)
def main(layer,group,kind,spp):
    T=time.time(); s=bl.reset(spp,(64,64)); s.cycles.use_denoising=False; s.cycles.use_adaptive_sampling=False; s.cycles.max_bounces=s.cycles.diffuse_bounces=8; s.cycles.glossy_bounces=0; s.cycles.sample_clamp_indirect=12; D=bl.load(); size=1024 if kind=='lm' else 1024  # lightmaps are baked at half size and enlarged chart by chart in lm.py
    img=bpy.data.images.new('b',size,size,alpha=True,float_buffer=True); img.generated_color=(0,0,0,0); M=simple('m'); MI=simple('mi',img); MS=simple('ms',trans=.5)
    inst=('LIFT','LDOOR','CDOOR'); vis=lambda k:not(k.startswith(INNER) and layer!='lamp') and k!='CDOOR'
    tgt=None
    def obj(name,sel,kinds,mat):
        r=concat(D,sel,kinds)
        if r is None: return None,None
        q,i=r; o=bl.mesh(name,q,lm=True); o.data.materials.append(mat); return o,i
    # doors hidden from the other objects are baked in an own pass: kind 'door'
    is_t=(lambda k:GROUP(k)==group) if kind!='door' else (lambda k:k.startswith(INNER)); V=(lambda k:True if k!='CDOOR' else False) if kind=='door' else vis; kk='lm' if kind=='lm' else 'parts'; ok='parts' if kk=='lm' else 'lm'
    if kind!='door' and group==1 and kk=='parts': V=lambda k:vis(k) or k=='CDOOR'
    tgt,idx=obj('T',lambda k:is_t(k) and V(k),[kk],MI if kk=='lm' else M); obj('R1',lambda k:is_t(k) and V(k),[ok],M); obj('R2',lambda k:not is_t(k) and V(k) and k!='CDOOR',['parts','lm'],M)
    # sheers are translucent: give their faces a second material slot where they only act as receivers
    for o in [o for o in bpy.data.objects if o.type=='MESH']:
        rr=None
    oc=occluders()
    for kd in('parts','lm'):
        q=oc[kd]['plain']; o=bl.mesh('O'+kd,q); o.data.materials.append(M)
    for dk in(-1,1):
        r=concat(D,lambda k:k=='CORE_TYP',['parts','lm']); q=r[0]; q['p']=q['p']+[0,dk*2.66,0]; o=bl.mesh(f'typ{dk}',q); o.data.materials.append(M)
    sl=idx and [(i[3],i[4]) for i in idx if i[2]=='sheer']
    for o in bpy.data.objects:
        if o.type!='MESH' or o.name.startswith(('O','typ','TT')): continue
        # translucent slot for sheer vertices
        sel={'T':(lambda k:is_t(k) and V(k),[kk]),'R1':(lambda k:is_t(k) and V(k),[ok]),'R2':(lambda k:not is_t(k) and V(k) and k!='CDOOR',['parts','lm'])}[o.name]; ii=concat(D,*sel)[1]; o.data.materials.append(MS); lv=np.zeros(len(o.data.loops),'i4'); o.data.loops.foreach_get('vertex_index',lv); v0=lv[::3]; mi=np.zeros(len(v0),'i4')
        for k,_,mat,a,n in ii:
            if mat in('sheer','leaf','frost'): mi[(v0>=a)&(v0<a+n)]=1
        o.data.polygons.foreach_set('material_index',mi)
    if layer=='sky': neutral()
    elif layer=='sun': bl.sun((.953,.287,-.097),math.pi)   # a surface facing the sun receives value 1
    else:
        for l in D['lamps']:
            a=l['kind']=='area'; q=bpy.data.lights.new('l','AREA' if a else 'SPOT' if l['kind']=='spotdown' else 'POINT'); q.energy=l['power']*math.pi*.25*(1 if a else 1.0); q.color=bpy_bb(l['temp'])
            if a: sz=l['size']; q.shape='RECTANGLE' if isinstance(sz,tuple) else 'DISK'; q.size=sz[0] if isinstance(sz,tuple) else sz; q.size_y=sz[1] if isinstance(sz,tuple) else sz
            else: q.shadow_soft_size=l['size'] if not isinstance(l['size'],tuple) else .05
            if l['kind']=='spotdown': q.spot_size=math.radians(150); q.spot_blend=.9; q.energy*=1.4
            o=bpy.data.objects.new('l',q); s.collection.objects.link(o); p=l['pos']; o.location=(p[0],-p[2],p[1]-.02)
    bpy.ops.object.select_all(action='DESELECT'); tgt.select_set(True); bpy.context.view_layer.objects.active=tgt; pf={'INDIRECT'} if layer=='sun' else {'DIRECT','INDIRECT'}; print('setup',round(time.time()-T),flush=True)
    if kk=='lm':
        bpy.ops.object.bake(type='DIFFUSE',pass_filter=pf,margin=0,target='IMAGE_TEXTURES',uv_layer='lm',use_clear=True); a=np.zeros(size*size*4,'f4'); img.pixels.foreach_get(a); a=a.reshape(size,size,4)
    else:
        # one pixel per vertex: a tiny triangle just above the surface is the receiver
        r,_=concat(D,lambda k:is_t(k) and V(k),[kk]); p,n,f=r['p'],r['n'],r['f']; N=len(p); H=-(-N//size); ce=p[f].mean(1); w=np.bincount(f.ravel(),minlength=N); m=np.stack([np.bincount(f.ravel(),np.repeat(ce[:,k],3),minlength=N) for k in range(3)],1)/np.maximum(w,1)[:,None]; d=m-p; L=np.linalg.norm(d,axis=1,keepdims=True); q=p+d/np.maximum(L,1e-9)*np.minimum(.03,L*.3)+n*.0012
        h=np.where(abs(n[:,1:2])<.9,[[0,1.,0]],[[1.,0,0]]); t=np.cross(h,n); t/=np.maximum(np.linalg.norm(t,axis=1,keepdims=True),1e-9); bt=np.cross(n,t); e=4e-4; P=np.stack([q-t*e-bt*e*.6,q+t*e-bt*e*.6,q+bt*e],1).reshape(-1,3); i=np.arange(N); cx,cy=i%size,i//size; U=np.stack([np.stack([(cx+a_)/size,(cy+b_)/H],1) for a_,b_ in((.08,.08),(.92,.08),(.5,.96))],1).reshape(-1,2)
        im=bpy.data.images.new('v',size,H,alpha=True,float_buffer=True); im.generated_color=(0,0,0,0); mi=simple('mv',im); tt=bl.mesh('TT',dict(p=P,n=np.repeat(n,3,0),c=np.full((N*3,3),.5),uv=np.zeros((N*3,2)),l=U,pbr=np.zeros((N*3,3)),f=np.arange(N*3).reshape(-1,3)),lm=True); tt.data.materials.append(mi)
        for v_ in('diffuse','glossy','transmission','shadow'): setattr(tt,'visible_'+v_,False)
        bpy.ops.object.select_all(action='DESELECT'); tt.select_set(True); bpy.context.view_layer.objects.active=tt; bpy.ops.object.bake(type='DIFFUSE',pass_filter=pf,margin=0,target='IMAGE_TEXTURES',uv_layer='lm',use_clear=True); a=np.zeros(size*H*4,'f4'); im.pixels.foreach_get(a); a=a.reshape(-1,4)[:N,:3].copy()
        # noise: average with the neighbours that share the orientation
        E=np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]); E=np.concatenate([E,E[:,::-1]]); ww=np.clip((n[E[:,0]]*n[E[:,1]]).sum(1)-.8,0,.2)*5*np.exp(-np.linalg.norm(p[E[:,0]]-p[E[:,1]],axis=1)/.12)
        for _ in range(2): s0=np.bincount(E[:,0],ww,minlength=N)[:,None]; a=np.stack([a[:,k]+np.bincount(E[:,0],ww*a[E[:,1],k],minlength=N) for k in range(3)],1)/(1+s0)
        a=a.astype('f4')
    np.save(f'{bl.OUT}/bake_{layer}_{group}_{kind}.npy',a); import pickle; pickle.dump(idx,open(f'{bl.OUT}/bake_idx_{group}_{kind}.pkl','wb')); print(layer,group,kind,'mean',float(a[...,:3].mean()),'max',float(a[...,:3].max()),round(time.time()-T),'s',flush=True)
def bpy_bb(t):
    k={2700:(1,.66,.35),2900:(1,.69,.40),3000:(1,.71,.42),3200:(1,.74,.47),3500:(1,.78,.55),3800:(1,.82,.62),4000:(1,.85,.67)}[t]; l=.2126*k[0]+.7152*k[1]+.0722*k[2]; return tuple(v/l for v in k)
if __name__=='__main__': a=sys.argv; main(a[1],int(a[2]),a[3],int(a[4]) if len(a)>4 else 32)
