"""Numpy mesh kit. Coordinates: x = t (east), y = up, z = s (south), metres; counter-clockwise = front.
A Mesh has per-vertex pos, nrm, uv (metres; the texture scale is applied per material) and triangles."""
import numpy as np, math
PI=math.pi
class Mesh:
    def __init__(s,p,n,uv,f): s.p=np.asarray(p,float).reshape(-1,3); s.n=np.asarray(n,float).reshape(-1,3); s.uv=np.asarray(uv,float).reshape(-1,2); s.f=np.asarray(f,int).reshape(-1,3); s.c=None
    def copy(s): m=Mesh(s.p.copy(),s.n.copy(),s.uv.copy(),s.f.copy()); m.c=None if s.c is None else s.c.copy(); return m
    def move(s,x=0,y=0,z=0): s.p=s.p+[x,y,z]; return s
    def scale(s,x,y=None,z=None):
        if y is None: y=z=x
        k=np.array([x,y,z],float); s.p=s.p*k; s.n=norm(s.n/k)
        if np.prod(k)<0: s.f=s.f[:,::-1]
        return s
    def rot(s,ax,deg):
        a=math.radians(deg); c,d=math.cos(a),math.sin(a); R={'x':[[1,0,0],[0,c,-d],[0,d,c]],'y':[[c,0,d],[0,1,0],[-d,0,c]],'z':[[c,-d,0],[d,c,0],[0,0,1]]}[ax]; R=np.array(R); s.p=s.p@R.T; s.n=s.n@R.T; return s
    def warp(s,fn,smooth=True):
        """Moves vertices by fn(p)->p and recomputes normals by finite differences (keeps hard edges of the source normals)."""
        e=1e-3; t1=np.cross(s.n,np.where(abs(s.n[:,1:2])<.9,[[0,1,0]],[[1,0,0]])); t1=norm(t1); t2=np.cross(s.n,t1); q=fn(s.p); a=fn(s.p+t1*e)-fn(s.p-t1*e); b=fn(s.p+t2*e)-fn(s.p-t2*e); n=norm(np.cross(a,b)); s.p=q; s.n=n; return s
    def tint(s,rgb): s.c=np.broadcast_to(np.asarray(rgb,float),(len(s.p),3)).copy(); return s
    def uvs(s,su=1,sv=None,ou=0,ov=0,swap=False): s.uv=(s.uv[:,::-1] if swap else s.uv)*[su,sv or su]+[ou,ov]; return s
    def bounds(s): return s.p.min(0),s.p.max(0)
def norm(v): return v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-12)
def join(*ms):
    ms=[m for m in (ms[0] if len(ms)==1 and isinstance(ms[0],(list,tuple)) else ms) if m is not None and len(m.f)]; o=0; f=[]
    for m in ms: f.append(m.f+o); o+=len(m.p)
    r=Mesh(np.concatenate([m.p for m in ms]),np.concatenate([m.n for m in ms]),np.concatenate([m.uv for m in ms]),np.concatenate(f))
    if any(m.c is not None for m in ms): r.c=np.concatenate([m.c if m.c is not None else np.ones((len(m.p),3)) for m in ms])
    return r
def gridfaces(nu,nv,flip=False):
    i=np.arange((nu-1)*(nv-1)); a=i//(nv-1)*nv+i%(nv-1); b=a+nv; q=np.stack([a,b,b+1,a,b+1,a+1],1).reshape(-1,3); return q[:,::-1] if flip else q
def smooth_normals(p,f,weld=True):
    key=np.round(p*2e4).astype(np.int64); _,inv=np.unique(key,axis=0,return_inverse=True) if weld else (0,np.arange(len(p))); inv=inv.reshape(-1); fn=np.cross(p[f[:,1]]-p[f[:,0]],p[f[:,2]]-p[f[:,0]]); n=np.zeros((inv.max()+1,3)); [np.add.at(n,inv[f[:,k]],fn) for k in range(3)]; return norm(n)[inv]
def surf(P,closed_u=False,closed_v=False,flip=False,uv=None):
    """Smooth surface from a (nu,nv,3) grid. uv defaults to arc length."""
    P=np.asarray(P,float); nu,nv=P.shape[:2]; f=gridfaces(nu,nv,flip)
    if uv is None:
        du=np.linalg.norm(np.diff(P,axis=0),axis=2).mean(1); dv=np.linalg.norm(np.diff(P,axis=1),axis=2).max(0); u=np.concatenate([[0],np.cumsum(du)]); v=np.concatenate([[0],np.cumsum(dv)]); uv=np.stack(np.meshgrid(u,v,indexing='ij'),-1)
    p=P.reshape(-1,3); return Mesh(p,smooth_normals(p,f),uv,f)
AX=[(0,1,2),(1,2,0),(2,0,1)]
def rbox(dx,dy,dz,r=.004,seg=1,div=(1,1,1),grain=None,rnd=None):
    """Rounded box centred at the origin. `grain` 0/1/2: axis along which texture u runs. `div` subdivides flat parts."""
    h=np.array([dx,dy,dz])/2; r=min(r,h.min()*.98); inn=h-r; P=[];N=[];T=[];F=[];o=0; a=np.linspace(0,PI/2,2*seg+1)[1:] if False else None
    t=np.tan(np.linspace(-PI/4,PI/4,2*seg+1)) # cube-sphere spacing
    off=np.zeros(2) if rnd is None else rnd.random(2)*7
    for ax in range(3):
        i,j,k=AX[ax]
        def line(q):
            n=div[q]; c=np.linspace(-inn[q],inn[q],n+1); half=(t[seg:]) ; lo=np.stack([np.full(seg,-inn[q]),-half[1:][::-1]],1); hi=np.stack([np.full(seg,inn[q]),half[1:]],1); mid=np.stack([c,np.zeros(n+1)],1); return np.concatenate([lo,mid,hi])
        A,B=line(j),line(k); nu,nv=len(A),len(B)
        for sg in(-1,1):
            d=np.zeros((nu,nv,3)); d[...,i]=sg; d[...,j]=A[:,None,1]; d[...,k]=B[None,:,1]; d=norm(d); c=np.zeros((nu,nv,3)); c[...,i]=sg*inn[i]; c[...,j]=A[:,None,0]; c[...,k]=B[None,:,0]; p=(c+d*r).reshape(-1,3)
            g=grain if grain is not None else int(np.argmax(h)); u,w=(j,k)
            if g==k: u,w=k,j
            T.append(np.stack([p[:,u]+off[0]+ax*.37,p[:,w]+off[1]+sg*.21],1)); P.append(p); N.append(d.reshape(-1,3)); F.append(gridfaces(nu,nv,sg<0)+o); o+=nu*nv
    return Mesh(np.concatenate(P),np.concatenate(N),np.concatenate(T),np.concatenate(F))
def box(x0,x1,y0,y1,z0,z1,r=.004,seg=1,div=(1,1,1),grain=None,rnd=None): return rbox(x1-x0,y1-y0,z1-z0,r,seg,div,grain,rnd).move((x0+x1)/2,(y0+y1)/2,(z0+z1)/2)
def lathe(prof,n=24,a0=0,a1=360,sharp=35):
    """Rotates (radius,y) points around y; profile corners sharper than `sharp` degrees get split normals."""
    P=np.asarray(prof,float); ang=np.radians(np.linspace(a0,a1,n+1)); d=np.diff(P,axis=0); L=np.maximum(np.linalg.norm(d,axis=1),1e-9); sn=np.stack([d[:,1],-d[:,0]],1)/L[:,None]; arc=np.concatenate([[0],np.cumsum(L)]); rows=[]
    for i in range(len(P)):
        if i==0: rows.append((i,sn[0]))
        elif i==len(P)-1: rows.append((i,sn[-1]))
        else:
            c=sn[i-1]@sn[i]
            if c<math.cos(math.radians(sharp)): rows+= [(i,sn[i-1]),(i,sn[i])]
            else: m=sn[i-1]+sn[i]; rows.append((i,m/np.linalg.norm(m)))
    p=[];nn=[];uv=[];R=max(P[:,0].max(),1e-3)
    for i,nm in rows: p.append(np.stack([P[i,0]*np.sin(ang),np.full(n+1,P[i,1]),P[i,0]*np.cos(ang)],1)); nn.append(np.stack([nm[0]*np.sin(ang),np.full(n+1,nm[1]),nm[0]*np.cos(ang)],1)); uv.append(np.stack([ang*R,np.full(n+1,arc[i])],1))
    F=[]
    for k in range(len(rows)-1):
        if rows[k][0]==rows[k+1][0]: continue
        a=k*(n+1)+np.arange(n); b=a+n+1
        if P[rows[k][0],0]>1e-7: F.append(np.stack([a,a+1,b+1],1))
        if P[rows[k+1][0],0]>1e-7: F.append(np.stack([a,b+1,b],1))
    return Mesh(np.concatenate(p),np.concatenate(nn),np.concatenate(uv),np.concatenate(F))
def cyl(r,h,n=20,b=.002,axis='y',r2=None):
    """Cylinder with bevelled rims, centred."""
    r2=r if r2 is None else r2; b=min(b,h*.45,r*.5,max(r2,1e-3)*.5); m=lathe([(0,-h/2),(r-b,-h/2),(r-b*.29,-h/2+b*.29),(r,-h/2+b),(r2,h/2-b),(r2-b*.29,h/2-b*.29),(r2-b,h/2),(0,h/2)],n,sharp=50)
    return m if axis=='y' else m.rot('z',-90) if axis=='x' else m.rot('x',90)
def frames(path,closed=False,up=None):
    P=np.asarray(path,float); T=norm(np.gradient(P,axis=0)) if not closed else norm(np.roll(P,-1,0)-np.roll(P,1,0)); n=np.cross(T[0],up if up is not None else ([0,1,0] if abs(T[0,1])<.9 else [1,0,0])); n=n/np.linalg.norm(n); N=[]
    for t in T: n=n-t*(n@t); n=n/np.linalg.norm(n); N.append(n)
    N=np.array(N); return P,T,N,np.cross(T,N)
def tube(path,r,n=10,closed=False,cap=True,up=None):
    P,T,N,B=frames(path,closed,up); a=np.linspace(0,2*PI,n+1); r=np.atleast_1d(np.asarray(r,float)); r=np.interp(np.linspace(0,1,len(P)),np.linspace(0,1,len(r)),r); G=P[:,None]+r[:,None,None]*(N[:,None]*np.cos(a)[None,:,None]+B[:,None]*np.sin(a)[None,:,None])
    if closed: G=np.concatenate([G,G[:1]])
    m=surf(G,flip=True); c=(P.mean(0) if closed else None); ms=[m]
    # outward orientation check
    d=(m.p-np.repeat(np.concatenate([P,P[:1]]) if closed else P,n+1,0)); 
    if (d*m.n).sum()<0: m.f=m.f[:,::-1]; m.n=-m.n
    if cap and not closed:
        for e,s in((0,-1),(-1,1)):
            q=np.concatenate([[P[e]],G[e,:-1]]); k=np.arange(n); f=np.stack([np.zeros(n,int),1+k,1+(k+1)%n],1); nn=np.cross(q[f[0,1]]-q[0],q[f[0,2]]-q[0]); f=f if nn@(T[e]*s)>0 else f[:,::-1]; ms.append(Mesh(q,np.tile(T[e]*s,(n+1,1)),np.zeros((n+1,2)),f))
    return join(ms)
def bend(pts,r=.03,n=6):
    """Polyline with rounded corners."""
    P=[np.array(p,float) for p in pts]; out=[P[0]]
    for a,b,c in zip(P,P[1:],P[2:]):
        u=norm(a-b);v=norm(c-b); k=min(r,np.linalg.norm(a-b)*.49,np.linalg.norm(c-b)*.49); s,e=b+u*k,b+v*k
        for t in np.linspace(0,1,n+1): out.append((1-t)**2*s+2*t*(1-t)*b+t*t*e)
    out.append(P[-1]); return np.array(out)
def sweep(prof,path,closed=False,up=(0,1,0),caps=True):
    """Sweeps a closed 2D profile (a sideways, b along up) along a polyline with mitred corners and flat shaded profile edges."""
    P=np.asarray(path,float); Q=np.asarray(prof,float); m=len(P); U=np.array(up,float); seg=norm((np.roll(P,-1,0)-P) if closed else np.diff(P,axis=0)); off=[]
    for i in range(m):
        a=seg[i-1] if (closed or i>0) else seg[0]; b=seg[i] if (closed or i<m-1) else seg[-1]; sa,sb=np.cross(a,U),np.cross(b,U); s=norm(sa+sb); off.append(s/max(s@norm(sa),.2))
    G=P[:,None]+np.array(off)[:,None]*Q[None,:,:1]+U*Q[None,:,1:]; ms=[]; idx=list(range(m))+([0] if closed else []); L=0; area=.5*np.sum(Q[:,0]*np.roll(Q[:,1],-1)-np.roll(Q[:,0],-1)*Q[:,1])
    for a,b in zip(idx,idx[1:]):
        ln=np.linalg.norm(P[b]-P[a]); w=0
        for k in range(len(Q)):
            k2=(k+1)%len(Q); e=np.linalg.norm(Q[k2]-Q[k]); q=[G[a,k],G[b,k],G[b,k2],G[a,k2]]; n=np.cross(q[1]-q[0],q[3]-q[0]); n=n/max(np.linalg.norm(n),1e-12); f=[[0,1,2],[0,2,3]]; c=(P[a]+P[b])/2+np.array(off[a])*Q[:,0].mean()+U*Q[:,1].mean()
            if area<0: n=-n; f=[[0,2,1],[0,3,2]]
            ms.append(Mesh(q,[n]*4,[[L,w],[L+ln,w],[L+ln,w+e],[L,w+e]],f)); w+=e
        L+=ln
    if caps and not closed:
        for e,s in((0,-1),(m-1,1)):
            c=G[e].mean(0); q=np.concatenate([[c],G[e]]); k=np.arange(len(Q)); f=np.stack([np.zeros(len(Q),int),1+k,1+(k+1)%len(Q)],1); t=seg[0 if e==0 else -1]*s; nn=np.cross(q[1]-q[0],q[2]-q[0]); f=f if nn@t>0 else f[:,::-1]; ms.append(Mesh(q,np.tile(t,(len(q),1)),q[:,[0,1]],f))
    return join(ms)
def quad(o,u,v,nu=1,nv=1,uo=(0,0)):
    """Flat rectangle: corner o, edges u and v; front = u x v. uv in metres."""
    o,u,v=(np.asarray(a,float) for a in(o,u,v)); a=np.linspace(0,1,nu+1);b=np.linspace(0,1,nv+1); p=o+a[:,None,None]*u+b[None,:,None]*v; n=norm(np.cross(u,v)); uv=np.stack(np.meshgrid(a*np.linalg.norm(u)+uo[0],b*np.linalg.norm(v)+uo[1],indexing='ij'),-1); return Mesh(p,np.tile(n,((nu+1)*(nv+1),1)),uv,gridfaces(nu+1,nv+1))
def extrude(poly,h,r=.003):
    """Vertical prism of a convex-ish xz polygon with a small top chamfer."""
    Q=np.asarray(poly,float); c=Q.mean(0); A=.5*np.sum(Q[:,0]*np.roll(Q[:,1],-1)-np.roll(Q[:,0],-1)*Q[:,1]); Q=Q if A<0 else Q[::-1]; n=len(Q); ms=[]; d=norm(np.roll(Q,-1,0)-Q); nn=np.stack([-d[:,1],d[:,0]],1); inn=Q-norm(nn+np.roll(nn,1,0))*r
    L=0
    for k in range(n):
        a,b=Q[k],Q[(k+1)%n]; ia,ib=inn[k],inn[(k+1)%n]; e=np.linalg.norm(b-a); N=[-d[k,1],0,d[k,0]]; 
        for lo,hi,pa,pb,qa,qb,nv in((0,h-r,a,b,a,b,N),(h-r,h,a,b,ia,ib,norm(np.array(N)+[0,1,0]))):
            q=np.array([[pa[0],lo,pa[1]],[pb[0],lo,pb[1]],[qb[0],hi,qb[1]],[qa[0],hi,qa[1]]]); f=[[0,1,2],[0,2,3]]; g=np.cross(q[1]-q[0],q[2]-q[0]); f=f if g@np.array(nv)>0 else [[0,2,1],[0,3,2]]; ms.append(Mesh(q,[nv]*4,[[L,lo],[L+e,lo],[L+e,hi],[L,hi]],f))
        L+=e
    for y,R,s in((h,inn,1),(0,Q,-1)):
        q=np.stack([R[:,0],np.full(n,y),R[:,1]],1); k=np.arange(1,n-1); f=np.stack([np.zeros(n-2,int),k,k+1],1); g=np.cross(q[1]-q[0],q[2]-q[0]); f=f if g[1]*s>0 else f[:,::-1]; ms.append(Mesh(q,np.tile([0,s,0],(n,1)),R,f))
    return join(ms)
