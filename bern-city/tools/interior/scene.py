"""Scene collector: parts by node and material, lightmapped rectangles, colliders, anchors, lamps."""
import numpy as np, math
from lib import *
# material -> texture tile size in metres (u,v); None: atlas/no texture
TILE=dict(floor_oak=(2.6,1.52),oak=(1.5,.75),plaster=(.5,.5),linen=(.24,.24),knit=(.30,.30),rug=(1,1),tile_floor=(1.2,1.2),tile_wall=(.60,.65),terrazzo=(.8,.8),concrete=(2,2),epoxy=(3,3),ramp=(1,1),steel=(.3,.3),leather=(.18,.18),stone=(1,1),print=None,plain=None,glass=None,frost=None,mirror=None,emit=None,sheer=(.24,.24),leaf=None,decal=None)
def C(r,g=None,b=None):
    if g is None: r,g,b=(r,)*3
    a=np.array([r,g,b],float)/255; return np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4)
WHITE=C(244,243,239); WALL=C(247,245,240); BLACK=C(28,28,30); ANTH=C(58,61,64); GREY=C(150,151,150)
class Node:
    def __init__(s,name,pivot=(0,0,0),parent=None,bake=True,extras=None): s.name=name; s.pivot=np.array(pivot,float); s.parent=parent; s.parts={}; s.lm=[]; s.extras=extras or {}; s.bake=bake
class Scene:
    def __init__(s): s.nodes={}; s.col=[]; s.anchors={}; s.lamps=[]; s.charts=[]
    def node(s,name,pivot=(0,0,0),parent=None,**k):
        if name not in s.nodes: s.nodes[name]=Node(name,pivot,parent,**k)
        return s.nodes[name]
    def add(s,node,mat,mesh,tint=None,rough=.5,metal=0.,emit=0):
        """World (building frame) coordinates; `tint` linear RGB multiplies the texture; rough/metal for 'plain'."""
        if isinstance(mesh,(list,tuple)): mesh=join(mesh)
        if mesh.c is None or tint is not None: mesh.tint(tint if tint is not None else (1,1,1))
        t=TILE[mat]
        if t: mesh.uv=mesh.uv/np.array(t)
        mesh.pbr=np.tile([rough,metal,emit/16.],(len(mesh.p),1)); s.node(node).parts.setdefault(mat,[]).append(mesh); return mesh
    def rect(s,node,mat,o,u,v,holes=(),tint=(1,1,1),rough=.6,uvo=None,rot=False,dens=1.,chart=None,back=False):
        """Lightmapped rectangle with rectangular holes (u0,u1,v0,v1 in metres). Front = u x v."""
        o,u,v=(np.asarray(a,float) for a in(o,u,v)); lu,lv=np.linalg.norm(u),np.linalg.norm(v); eu,ev=u/lu,v/lv; n=np.cross(eu,ev)
        k=dict(node=node,o=o,u=u,v=v,n=n,lu=lu,lv=lv,dens=dens) if chart is None else s.charts[chart]
        if chart is None: s.charts.append(k); chart=len(s.charts)-1
        # one grid for the whole wall: no T-junctions, and a small overlap at the outer border so that corners stay closed
        clean=lambda v,L: [x for i,x in enumerate(sorted({0.,float(L),*[round(min(max(a,0),L),6) for a in v]})) ]
        us=clean([a for h in holes for a in h[:2]],lu); vs=clean([a for h in holes for a in h[2:4]],lv); pcs=[]; e=.002 if node=='GARAGE' else .0007; X=lambda a,L: -e if a<=0 else L+e if a>=L-1e-9 else a
        for a,b in zip(us,us[1:]):
            for c,d in zip(vs,vs[1:]):
                if b-a<1e-5 or d-c<1e-5: continue
                x,y=(a+b)/2,(c+d)/2
                if any(h[0]<x<h[1] and h[2]<y<h[3] for h in holes): continue
                pcs.append((X(a,lu),X(b,lu),X(c,lv),X(d,lv)))
        ax=int(np.argmax(abs(n))); wu,wv=[(2,1),(0,2),(0,1)][ax]
        for a,b,c,d in pcs:
            p=np.array([o+eu*x+ev*y for x,y in((a,c),(b,c),(b,d),(a,d))]); uv=p[:,[wu,wv]] if uvo is None else p[:,[wu,wv]]-np.array(uvo); uv=uv[:,::-1] if rot else uv
            m=Mesh(p,np.tile(n,(4,1)),uv,[[0,1,2],[0,2,3]]); m.l=np.array([[a/lu,c/lv],[b/lu,c/lv],[b/lu,d/lv],[a/lu,d/lv]]); m.chart=chart; m.tint(tint); t=TILE[mat]
            if t: m.uv=m.uv/np.array(t)
            m.pbr=np.tile([rough,0,0],(4,1)); s.node(node).lm.append((mat,m))
        return chart
    def collide(s,x0,x1,y0,y1,z0,z1,surface='concrete',cam=True,rot=0,group=None,tag=None): s.col.append(dict(c=[(x0+x1)/2,(y0+y1)/2,(z0+z1)/2],h=[(x1-x0)/2,(y1-y0)/2,(z1-z0)/2],s=surface,cam=cam,rot=rot,tag=tag))
    def anchor(s,name,x,y,z,heading=0,**k): s.anchors[name]=dict(p=[x,y,z],h=heading,**k)
    def lamp(s,group,pos,size,power,kind='area',dir=(0,-1,0),temp=3000,vis=True): s.lamps.append(dict(group=group,pos=pos,size=size,power=power,kind=kind,dir=dir,temp=temp))
