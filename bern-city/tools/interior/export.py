"""scene.pkl + bakes -> test-out/interior/raw.{json,bin}, lightmap PNGs, colliders and anchors. python tools/interior/export.py [--nobake]"""
import numpy as np, pickle, json, os, sys, math
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import arch; BS=arch.BS
ROOT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..'); OUT=ROOT+'/test-out/interior'; PUB=ROOT+'/public/models/interior'
LAY=('sky','sun','lamp'); SCALE=dict(sky=1.,sun=1.,lamp=4.); ROOMS=['bed','living','kitchen','bath','office','hall','core','garage','lift','ext']
BOX={**{k:arch.ROOMS[k] for k in('bed','living','kitchen','bath','office','hall')}}; BOX['hall2']=arch.ROOMS['halln']
def roomid(p,n,name):
    if name.startswith('LIFT') : return np.full(len(p),8)
    if name.startswith(('EXT','PORCH','BALC','D_ENTRY','RAMP')): return np.full(len(p),9)
    if name.startswith('GARAGE') or name.startswith('GDOOR'): return np.full(len(p),7)
    if name.startswith(('CORE','CDOOR','LDOOR','D_LOBBY','D_GARAGE')): return np.full(len(p),6)
    q=p+n*.04; r=np.full(len(p),5); best=np.full(len(p),1e9)
    for k,(x0,x1,z0,z1) in BOX.items():
        i=5 if k=='hall2' else ROOMS.index(k); dx=np.maximum(np.maximum(x0-q[:,0],q[:,0]-x1),0); dz=np.maximum(np.maximum(z0-q[:,2],q[:,2]-z1),0); d=np.hypot(dx,dz); w=d<best-1e-9; r[w]=i; best[w]=d[w]
    r[(q[:,2]>65.0)]=6; return r
def smooth(v,f,bad,it=3):
    """Fills vertices hidden inside other geometry from their neighbours, then one light smoothing pass."""
    n=len(v); E=np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]); E=np.concatenate([E,E[:,::-1]]); ok=~bad
    for _ in range(40):
        if ok.all(): break
        m=ok[E[:,1]]&~ok[E[:,0]]; 
        if not m.any(): break
        w=np.bincount(E[m,0],minlength=n); s=np.stack([np.bincount(E[m,0],v[E[m,1],k],minlength=n) for k in range(v.shape[1])],1); g=w>0; v[g]=s[g]/w[g,None]; ok[g]=True
    return v
def main(nobake=False):
    D=pickle.load(open(OUT+'/scene.pkl','rb')); L={}
    from bake import GROUP,INNER
    if not nobake:
        for g in(0,1):
            idx=pickle.load(open(f'{OUT}/bake_idx_{g}_vtx.pkl','rb')); a=[np.load(f'{OUT}/bake_{l}_{g}_vtx.npy') for l in LAY]
            # the lamp layer also contains the inner door leaves, the daylight layers do not
            o2=0
            for k,kd,mat,o,n in idx:
                if k.startswith(INNER): continue
                L[k,mat]=[a[0][o2:o2+n],a[1][o2:o2+n],a[2][o:o+n]]; o2+=n
            assert o2==len(a[0])==len(a[1]),(g,o2,len(a[0]))
            if g==0:
                idx=pickle.load(open(f'{OUT}/bake_idx_0_door.pkl','rb')); a=[np.load(f'{OUT}/bake_{l}_0_door.npy') for l in LAY]
                for k,kd,mat,o,n in idx: L[k,mat]=[q[o:o+n] for q in a]
    REF={}
    def patch(k,q,v,rid,bad):
        """Light for surfaces that the bake saw in another state: wardrobe interior (doors were closed), inner side of the garage door panels."""
        P,Nn=q['p'],q['n']
        if k=='FLAT' or k.startswith('W_DOOR'):
            if k=='FLAT' and 'bed' not in REF: w=(rid==0)&~bad; REF['bed']=np.median(v[w],0)
            m=(P[:,0]>6.765)&(P[:,0]<7.335)&(P[:,2]>55.375)&(P[:,2]<57.935)&(P[:,1]>22.53)&(P[:,1]<24.765) if k=='FLAT' else Nn[:,0]<-.3
            f=(.16+.55*np.clip((P[:,0]-6.76)/.58,0,1))*(1-.4*np.clip((P[:,1]-22.5)/2.3,0,1)) if k=='FLAT' else np.full(len(P),.55)
            v=np.where(m[:,None],np.maximum(v,REF['bed'][None]*f[:,None]),v)
        if k.startswith('GDOOR'):
            m=P[:,2]>53.866; w=m&(Nn[:,2]>.9)
            if w.any(): v=np.where(m[:,None],np.median(v[w],0)[None],v)
        return v
    buf=bytearray(); J=dict(nodes=[]); AVG={}
    def put(a): o=len(buf); buf.extend(a.tobytes()); buf.extend(b'\0'*(-len(buf)%4)); return [o,a.size]
    for k,d in D['nodes'].items():
        nd=dict(name=k,pivot=[float(v) for v in d['pivot']],parent=d['parent'],extras=d['extras'],prims=[])
        for kind in('parts','lm'):
            for mat,q in d[kind].items():
                p=q['p']-d['pivot']; n=len(p); rid=roomid(q['p'],q['n'],k); pr=dict(mat=mat,lm=kind=='lm',n=n,atlas=GROUP(k))
                enc=lambda x,g=255:np.clip(np.round(x*g),0,g).astype('u1')
                pr['pos']=put(p.astype('f4')); pr['nrm']=put(q['n'].astype('f4')); pr['uv']=put(q['uv'].astype('f4')); pr['idx']=put(q['f'].astype('u4'))
                tint=np.c_[enc(np.sqrt(np.clip(q['c'],0,1))),np.zeros(n,'u1')]; e=np.round(q['pbr'][:,2]*16); pr['pbr']=put(np.c_[enc(q['pbr'][:,0]),enc(q['pbr'][:,1]),(e*8).astype('u1'),(rid*16).astype('u1')])
                if kind=='lm': pr['uv1']=put(q['l'].astype('f4'))
                elif (k,mat) in L:
                    v=np.concatenate([np.maximum(a.astype('f8'),0)/SCALE[l] for a,l in zip(L[k,mat],LAY)],1); bad=v.sum(1)<.0012; v=smooth(v,q['f'],bad); v=patch(k,q,v,rid,bad); [AVG.setdefault(ROOMS[i],[]).append(v[(rid==i)&~bad]) for i in np.unique(rid) if not k.startswith(('GDOOR','EXT','PORCH'))]; s=enc(np.sqrt(np.clip(v,0,1))); pr['lit']=put(np.c_[s[:,0:3],s[:,3]]); pr['lit2']=put(np.c_[s[:,4:6],s[:,6:8]]); tint[:,3]=s[:,8]
                pr['tint']=put(tint)
                nd['prims'].append(pr)
        J['nodes'].append(nd)
    open(OUT+'/raw.bin','wb').write(buf); J['rooms']=ROOMS; J['scale']=SCALE; json.dump(J,open(OUT+'/raw.json','w'))
    # boxes, slopes and anchors; building frame -> world is done at run time with `site`
    col=[]
    r=lambda v:round(float(v),4)
    for c in D['col']:
        if 'ramp' in c: col.append(dict(r=[r(v) for v in c['ramp']],s=c['s']))
        elif 'ramp2' in c: col.append(dict(r2=[r(v) for v in c['ramp2']],s=c['s']))
        else: col.append(dict(c=[r(v) for v in c['c']],h=[r(v) for v in c['h']],s=c['s'],**({'f':1} if not c['cam'] else {}),**({'rot':r(c['rot'])} if c.get('rot') else {}),**({'tag':c['tag']} if c.get('tag') else {})))
    json.dump(dict(colliders=col,lamps=[dict(g=l['group'],p=[r(v) for v in l['pos']]) for l in D['lamps']],rooms={k:[r(x) for x in v] for k,v in {**BOX}.items()},light={k:{l:[r(x) for x in np.concatenate(v).mean(0)[i*3:i*3+3]*SCALE[l]] for i,l in enumerate(LAY)} for k,v in AVG.items() if sum(map(len,v))}),open(PUB+'/colliders.json','w'),separators=(',',':'))
    A={}; ca,sa=math.cos(BS.ROT),math.sin(BS.ROT); O=BS.O
    def W(p): x,y_,z=p; return [round(O[0]+x*ca+z*sa,4),round(y_,4),round(O[1]-x*sa+z*ca,4)]
    for k,a in D['anchors'].items():
        q=dict(pos=W(a['p']),heading=round((a['h']+BS.ROT+math.pi)%(2*math.pi)-math.pi,5),local=[r(v) for v in a['p']])
        for f,v in a.items():
            if f in('p','h'): continue
            q[f]=W(v) if f in('stand','sitEdge','cup') else round((v+BS.ROT+math.pi)%(2*math.pi)-math.pi,5) if f.endswith('Heading') else v
        A[k]=q
    for k,d in D['nodes'].items():
        e=d['extras']
        if e.get('kind')=='door': A['door_'+k[2:].lower()]=dict(node=k,pos=W(e['center']),label=e['label'],hinge=W(e['hinge']),width=r(e['width']),handle=W(e['handleIn']),handleOuter=W(e['handleOut']),note='handle = side away from the opening direction')
    json.dump(dict(note='World coordinates (x east, y up = m a.s.l. - 550, z south), heading in rad: forward = (sin h, 0, cos h). "local" = building frame, see site.json. Generated by tools/interior/export.py',origin=O,rotationY=BS.ROT,anchors=A),open(PUB+'/anchors.json','w'),indent=1)
    print('raw',round(len(buf)/1e6,1),'MB; colliders',len(col),'anchors',len(A))
if __name__=='__main__': main('--nobake' in sys.argv)
