"""Assembles the scene, packs the lightmap charts and writes test-out/interior/scene.pkl. python tools/interior/build.py"""
import numpy as np, os, sys, pickle, json, math, time
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from lib import *; from scene import *; import arch, furn, parts
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../test-out/interior'); FY=arch.FY
def shell(S,P,mat,tint,thick,uvs=None):
    """Closed textile body around a grid of centre points (u along axis 0, v along axis 1)."""
    m=surf(P); n=m.n.reshape(P.shape); nu,nv=P.shape[:2]; U,V=np.meshgrid(np.linspace(-1,1,nu),np.linspace(-1,1,nv),indexing='ij'); e=np.clip((1-np.maximum(abs(U),abs(V)))*12,0,1)**.5; t=(thick*.5*e+.0015)[...,None]; up=1 if n[...,1].mean()>0 else -1; a,b=P+n*up*t,P-n*up*t
    for G,s in((a,1),(b,-1)):
        q=surf(G); 
        if (q.n.reshape(P.shape)*n).sum()*up*s<0: q=Mesh(q.p,-q.n,q.uv,q.f[:,::-1])
        S.add('FLAT',mat,q,tint,.9)
def textiles(S):
    from scipy.ndimage import gaussian_filter, map_coordinates
    d=S.duvet; cx,top,z0,z1=d['cx'],d['top'],d['z0'],d['z1']; rg=np.random.default_rng(5); nu,nv=92,120; W,L=2.28,2.42; u=np.linspace(-.5,.5,nu)*W; t=np.linspace(0,L,nv); A,T=np.meshgrid(u,t,indexing='ij')
    def noise(sc,ax=(1,1),seed=0): g=gaussian_filter(np.random.default_rng(seed).standard_normal((nu*2,nv*2)),(sc*ax[0],sc*ax[1]))[nu//2:nu//2+nu,nv//2:nv//2+nv]; return g/g.std()
    warp=noise(9,(1,1),1)*.10; fold=.50+.42*np.clip((.55-A/W)/1.05,0,1)**1.6+.02*noise(8,(1,.2),2); fl=.40; r=.030 # fold line behind the headboard side, flap length
    hb=.80; ax=np.abs(A); dx=np.maximum(0,ax-hb); q=T-fl; arc=np.pi*r
    z=np.where(q<0,fold-q*-1*-1+0*q,0.); z=np.where(q<0,fold+(-q),np.where(q<arc,fold-r*np.sin(np.clip(q,0,arc)/r),fold+(q-arc))); lift=np.where(q<0,2*r,np.where(q<arc,r+r*np.cos(np.clip(q,0,arc)/r),0.))
    zl=z1-z0; dz=np.maximum(0,z-zl-.01); drop=np.sqrt(dx**2+dz**2); rc=.07; yd=np.where(drop<rc,drop**2/(2*rc),drop-rc/2); X=np.sign(A)*(np.minimum(ax,hb)+np.minimum(dx,rc)*.62+.02*(dx>0)+dx*.06); Z=np.minimum(z,zl+.01)+np.minimum(dz,rc)*.62+dz*.05
    # creases: ridges of warped noise, puffed chambers, and vertical folds on the overhang
    ph=(A*1.5+T*.9)*5+warp*26; ri=(1-np.abs(np.sin(ph)))**2.2*np.clip(noise(10,(1,1),3)*.5+.5,0,1); ri2=(1-np.abs(np.sin((A*.7-T*1.7)*6+warp*30)))**2.5*np.clip(noise(9,(1,1),4)*.5+.3,0,1); puff=.5+.5*np.sin(A*PI*2/.42)*np.sin(T*PI*2/.44); h=.036+.040*ri+.030*ri2+.012*puff+.012*noise(7,(1,1),6)+.005*noise(2.2,(1,1),7); hang=np.clip(drop/.25,0,1); side=.018*hang*np.sin(T*17+warp*30)
    Y=top+h*(1-hang*.6)+lift*1.9-yd; X=X+np.sign(A)*np.where(dx>0,np.abs(side)+h*hang*.9,0)+warp*.05; Z=Z+np.where(dz>0,.02*hang*np.sin(A*15+warp*25)+h*hang*.9,0); Y=np.maximum(Y,top-.43)
    P=np.stack([cx+X,Y,z0+Z],-1); P=np.stack([gaussian_filter(P[...,k],.7,mode='nearest') for k in range(3)],-1); shell(S,P,'linen',C(252,249,241),.030)
    # woollen throw across the sofa arm with a short fringe
    th=S.throw; zb=th['zb']; y=FY; path=bend([(9.915,y+.20,0),(9.905,y+.55,0),(9.87,y+.668,0),(9.75,y+.700,0),(9.625,y+.665,0),(9.595,y+.53,0),(9.46,y+.475,0),(9.20,y+.468,0)],.05,5); s=np.r_[0,np.cumsum(np.linalg.norm(np.diff(path,axis=0),axis=1))]; tt=np.linspace(0,s[-1],70); pc=np.stack([np.interp(tt,s,path[:,k]) for k in range(3)],1); w=np.linspace(0,1,26); G=np.zeros((26,70,3)); q=np.random.default_rng(9).uniform(0,6,5)
    for i,wi in enumerate(w): f=.010*np.sin(wi*19+q[0]+tt*1.5)+.006*np.sin(wi*33+q[1]-tt*2); k=np.gradient(pc,axis=0); k/=np.linalg.norm(k,axis=1,keepdims=True); nr=np.stack([k[:,1],-k[:,0],0*tt],1); G[i]=pc+nr*(f+.012)[:,None]; G[i,:,2]=zb+.50+wi*.46+.015*np.sin(tt*5+q[2])*(1-wi)+.02*np.sin(tt*3.1+q[3])*wi
    o=G[13]+0; 
    if (G[:,35,1]).mean()<y+.68: G[...,1]+=.0
    shell(S,G,'knit',C(178,116,82),.009); fr=[tube([G[i,0],G[i,0]+[.004*np.sin(i*2.),-.03,0],G[i,0]+[.006*np.sin(i*3.),-.065,.004*np.cos(i*5.)]],.0022,5) for i in range(26)]; S.add('FLAT','knit',fr,C(178,116,82),.95)
def compose():
    S=Scene(); arch.flat(S); arch.core_typ(S); arch.core_ends(S); arch.lift(S); arch.garage(S); arch.ramp(S); arch.porch(S)
    for f in(furn.bedroom,furn.living,furn.kitchen,furn.bathroom,furn.office,furn.hall,furn.balcony,furn.colliders): f(S)
    textiles(S)
    for m in S.nodes['FLAT'].parts['leaf']:  # leaves and twigs must not pass through the walls
        if m.p[:,2].max()<66: m.p[:,2]=np.clip(m.p[:,2],55.37,64.95); m.p[:,0]=np.clip(m.p[:,0],.37,11.15)
    for m in S.nodes['FLAT'].parts['plain']:
        w=(m.p[:,2]>65.0)&((m.p[:,0]>6.0)|(m.p[:,0]<4.8)); m.p[w,2]=64.95
    for k,b in enumerate(S.bays): S.anchor(f"bay_{b['no']}",b['x'],b['y'],b['z'],math.pi/2 if b['side']=='w' else -math.pi/2,free=b['no'] in(4,5,6))
    b=S.bays[4]; S.anchor('player_car',13.75,b['y'],b['z'],math.pi/2,bay=5); S.anchor('spawn',7.92,FY,56.62,-math.pi/2)
    S.anchor('garage_door',19.2,arch.GY,53.9,0); S.anchor('road',28.4,7.74,13.5,math.pi)
    return S
GROUPA=lambda n:0 if n in('FLAT',) or n.startswith(('D_','W_')) else 1
def pack(S,size=2048,pad=3):
    """Shelf packing of chart rectangles, one atlas per group."""
    for g in(0,1):
        ch=[c for c in S.charts if GROUPA(c['node'])==g]
        def tryd(d):
            it=[(max(4,int(math.ceil(c['lu']*c['dens']*d)))+2*pad,max(4,int(math.ceil(c['lv']*c['dens']*d)))+2*pad,c) for c in ch]; it=[((h,w,c,1) if h>w else (w,h,c,0)) for w,h,c in it]; it.sort(key=lambda q:(-q[1],-q[0])); x=y=sh=0; o=[]
            for w,h,c,r in it:
                if w>size: return None
                if x+w>size: x=0;y+=sh;sh=0
                if y+h>size: return None
                o.append((x,y,w,h,c,r)); x+=w; sh=max(sh,h)
            return o
        lo,hi=5,400
        for _ in range(22):
            m=(lo+hi)/2
            if tryd(m): lo=m
            else: hi=m
        for x,y,w,h,c,r in tryd(lo): c.update(x=x+pad,y=y+pad,w=w-2*pad,h=h-2*pad,r=r)
        print('atlas',g,'charts',len(ch),'texels per metre',round(lo,1),'area m2',round(sum(c['lu']*c['lv'] for c in ch)))
    for n in S.nodes.values():
        for mat,m in n.lm:
            c=S.charts[m.chart]; l=m.l[:,::-1] if c['r'] else m.l; m.l2=np.stack([(c['x']+.5+l[:,0]*(c['w']-1))/size,(c['y']+.5+l[:,1]*(c['h']-1))/size],1)
def subdivide(q,L):
    """Splits long edges (conforming) so that vertex light can follow gradients."""
    K=('p','n','uv','c','pbr')
    for _ in range(7):
        f=q['f']; P=q['p']; E=np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]); ln=np.linalg.norm(P[E[:,0]]-P[E[:,1]],axis=1); k=np.sort(E,1); n=len(P); key=k[:,0].astype('i8')*n+k[:,1]; lg=ln>L; wid=np.unique(np.round(P*20000).astype('i8'),axis=0,return_inverse=True)[1].ravel(); kw=np.sort(wid[E],1); kw=kw[:,0].astype('i8')*n+kw[:,1]
        if not lg.any(): break
        n0=len(f)
        # only the longest edge of each triangle is split per pass: keeps triangles well shaped
        T=len(f); l3=ln.reshape(3,T); mx=l3.argmax(0); sel=np.zeros((3,T),bool); area=np.linalg.norm(np.cross(P[f[:,1]]-P[f[:,0]],P[f[:,2]]-P[f[:,0]]),axis=1); sel[mx,np.arange(T)]=(l3[mx,np.arange(T)]>L)&(area/np.maximum(l3.max(0),1e-9)>.05); mk=np.isin(kw,np.unique(kw[sel.ravel()]))  # welded by position: no cracks along hard edges
        if not mk.any(): break
        uq=np.unique(key[mk]); mark=mk.reshape(3,T); mid=(n+np.searchsorted(uq,key)).reshape(3,T)
        a=np.stack([uq//n,uq%n],1).astype(int); new={x:(q[x][a[:,0]]+q[x][a[:,1]])/2 for x in K}; nn=new['n']; new['n']=nn/np.maximum(np.linalg.norm(nn,axis=1,keepdims=True),1e-9); c=mark.sum(0); o=[f[c==0]]
        for r in range(3): # rotate so that the pattern starts at edge r
            A,B_,C_=f[:,r],f[:,(r+1)%3],f[:,(r+2)%3]; m0,m1,m2=mark[r],mark[(r+1)%3],mark[(r+2)%3]; d0,d1=mid[r],mid[(r+1)%3]
            w=(c==1)&m0; o+=[np.stack([A,d0,C_],1)[w],np.stack([d0,B_,C_],1)[w]]; w=(c==2)&m0&m1; o+=[np.stack([d0,B_,d1],1)[w],np.stack([A,d0,d1],1)[w],np.stack([A,d1,C_],1)[w]]
        w=c==3; d0,d1,d2=mid; o+=[np.stack([f[:,0],d0,d2],1)[w],np.stack([d0,f[:,1],d1],1)[w],np.stack([d2,d1,f[:,2]],1)[w],np.stack([d0,d1,d2],1)[w]]; q={**{x:np.concatenate([q[x],new[x]]) for x in K},'f':np.concatenate(o)}
    return q
NOSUB=('print','emit','glass','mirror','decal')
def dump(S):
    R={}
    for n in S.nodes.values():
        d=dict(pivot=n.pivot,parent=n.parent,extras=n.extras,parts={},lm={})
        for mat,l in n.parts.items():
            m=join(l); d['parts'][mat]=dict(p=m.p,n=m.n,uv=m.uv,c=m.c,pbr=np.concatenate([q.pbr for q in l]),f=m.f)
            if mat not in NOSUB: d['parts'][mat]=subdivide(d['parts'][mat],.34 if GROUPA(n.name)==0 else .8)
        by={}
        for mat,m in n.lm: by.setdefault(mat,[]).append(m)
        for mat,l in by.items(): m=join(l); d['lm'][mat]=dict(p=m.p,n=m.n,uv=m.uv,c=m.c,pbr=np.concatenate([q.pbr for q in l]),l=np.concatenate([q.l2 for q in l]),f=m.f)
        R[n.name]=d
    return dict(nodes=R,col=S.col,anchors=S.anchors,lamps=S.lamps,charts=S.charts)
if __name__=='__main__':
    t=time.time(); S=compose(); pack(S); D=dump(S); pickle.dump(D,open(f'{OUT}/scene.pkl','wb')); tot=0
    for k,d in D['nodes'].items():
        c={m:len(q['f']) for m,q in d['parts'].items()}; n=sum(c.values())+sum(len(q['f']) for q in d['lm'].values()); tot+=n
        if n>3000: print(k,n,dict(sorted(c.items(),key=lambda a:-a[1])[:9]))
    bad=[(k,m) for k,d in D['nodes'].items() for m,q in {**d['parts'],**d['lm']}.items() if not np.isfinite(q['p']).all() or not np.isfinite(q['n']).all() or not np.isfinite(q['uv']).all()]
    print('total tris',tot,'nodes',len(D['nodes']),'lamps',len(D['lamps']),'colliders',len(D['col']),'nan',bad,round(time.time()-t,1),'s')
