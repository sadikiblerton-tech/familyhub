"""Fittings used in several rooms: doors, windows, radiators, handles, switches, lamps, plants, books."""
import numpy as np, math
from lib import *
from scene import *
from scipy.ndimage import gaussian_filter1d
R=np.random.default_rng(42)
STEEL=dict(rough=.28,metal=1); SATIN=C(188,188,186); BRASS=C(196,160,104); CHROME=C(222,222,224)
def lever(side=1,tint=SATIN):
    """Door lever at the origin: plate on z=0 facing +z, grip towards -x*side."""
    d=-side; g=tube(bend([(0,0,0),(0,0,.052),(d*.125,0,.052)],.016,7),.0095,14); ros=cyl(.026,.008,28,.0025,'z').move(0,0,.004); key=join(cyl(.026,.008,28,.0025,'z').move(0,-.085,.004),rbox(.004,.018,.003,.001).move(0,-.087,.008))
    return [g,cyl(.0095,.004,14,.0015,'x').move(d*.126,0,.052),ros],[key]
def door(S,name,wall,at,lo,hi,y,height=2.06,hinge='lo',inner=1,leaf=C(240,239,234),mat='plain',thick=.12,frame=True,parent=None,label=None,glass=False,node=None,clos=False,handle=SATIN,leafrough=.38,frame_node=None,frame_tint=None,leaf_t=.042,uvmat=None):
    """Hinged door in a wall. wall 'x': wall plane normal to x at `at` (centre), opening lo..hi along z; 'z' analogous.
    hinge: which jamb. inner: +1/-1 side of the wall into which the leaf opens. Frame is added to frame_node, leaf to node `name`."""
    F=frame_node or 'FLAT'; w=hi-lo; ft=frame_tint if frame_tint is not None else C(238,237,232)
    def P(a,h,n): return (at+n,h,a) if wall=='x' else (a,h,at+n)
    face=inner*thick/2
    # steel frame: wraps the wall edge, 55 mm face, with a rebate
    if frame:
        for s in(-1,1):
            n=s*(thick/2); prof=[(0,0),(.055,0),(.055,.010),(.049,.014),(.004,.014),(0,.010)]
            path=[P(lo,y,n),P(lo,y+height,n),P(hi,y+height,n),P(hi,y,n)]; out=np.array(P(0,0,s))-np.array(P(0,0,0)); m=sweep([(a,b) for a,b in prof],path,up=out)
            b0,b1=m.bounds(); 
            if (b1-b0)[2 if wall=='x' else 0]<w+.05: m=sweep([(-a,b) for a,b in prof][::-1],path,up=out)
            S.add(F,'plain',m,ft,.35)
        for a,sg in((lo,1),(hi,-1)): # jamb linings with stop
            S.add(F,'plain',jamb(P,a,sg,y,height,thick),ft,.35)
        q=[P(lo,y+height,-thick/2),P(hi,y+height,-thick/2),P(hi,y+height,thick/2),P(lo,y+height,thick/2)]; S.add(F,'plain',face4(q,(0,-1,0)),ft,.35)
    hx=lo if hinge=='lo' else hi; dirn=1 if hinge=='lo' else -1; g=.004; piv=P(hx+dirn*g,y,face-inner*.0); N=S.node(name,piv,parent)
    lw=w-2*g; c=(hx+dirn*(g+lw/2)); nn=face-inner*leaf_t/2
    a0,a1=c-lw/2,c+lw/2; X=lambda n0,n1:(sorted((at+n0,at+n1))) 
    def lb(a0,a1,h0,h1,n0,n1,r=.003): 
        q=X(n0,n1); return box(q[0],q[1],h0,h1,a0,a1,r,1) if wall=='x' else box(a0,a1,h0,h1,q[0],q[1],r,1)
    if glass:
        f=.085; parts=[lb(a0,a0+f,y+.006,y+height-g,face-inner*leaf_t,face),lb(a1-f,a1,y+.006,y+height-g,face-inner*leaf_t,face),lb(a0+f,a1-f,y+height-g-f,y+height-g,face-inner*leaf_t,face),lb(a0+f,a1-f,y+.006,y+.006+f*1.4,face-inner*leaf_t,face)]; S.add(name,'plain',parts,leaf,leafrough); gp=[P(a0+f,y+.1,nn),P(a1-f,y+.1,nn),P(a1-f,y+height-g-f,nn),P(a0+f,y+height-g-f,nn)]; S.add(name,'glass',face4(gp,np.array(P(0,0,1))-np.array(P(0,0,0))),(1,1,1),.03)
    else: 
        m=lb(a0,a1,y+.006,y+height-g,face-inner*leaf_t,face)
        if mat=='oak': m.uv=m.uv[:,::-1] if False else m.uv
        S.add(name,mat,m,leaf,leafrough)
    # handle 70 mm from the free edge, both sides
    hd=c+dirn*(lw/2-.065); hy=y+1.05; 
    for sd in(1,-1):
        n=face if sd*inner>0 else face-inner*leaf_t; base=P(hd,hy,n); gp,ky=lever(1)
        for i,m in enumerate(gp+ky):
            # local: grip towards -x; place so that the grip points to the hinge; +z outwards
            M=m.copy(); ou=np.array(P(0,0,1),float)-np.array(P(0,0,0)); ou=ou*sd*1. if True else ou; al=np.array(P(1,0,0),float)-np.array(P(0,0,0)); ax=al*dirn; up=np.array([0,1,0.]); B=np.stack([ax,up,ou],1); M.p=M.p@B.T+base; M.n=M.n@B.T
            if np.linalg.det(B)<0: M.f=M.f[:,::-1]
            tgt=name if i>=2 else name+'_H'
            if i<2: S.node(name+'_H',P(hd,hy,nn),name)
            S.add(tgt,'plain',M,handle,**STEEL)
    for h in(.22,height-.24): S.add(name,'plain',cyl(.0075,.085,14,.002).move(*P(hx+dirn*.002,y+h,face+inner*.006)),SATIN,**STEEL)
    S.node(name).extras.update(kind='door',sign=float((1 if wall=='x' else -1)*dirn*inner*(1)),width=w,label=label or name,hinge=[float(v) for v in piv],center=[float(v) for v in P(c,y,0)],normal=[float(v) for v in (np.array(P(0,0,inner))-np.array(P(0,0,0)))],handleOut=[float(v) for v in P(hd-dirn*.06,hy,(face+inner*.052))],handleIn=[float(v) for v in P(hd-dirn*.06,hy,(face-inner*(leaf_t+.052)))],wall=wall,thick=thick,height=height,leaf=leaf_t)
def face4(q,n,uv=None):
    q=np.array(q,float); f=[[0,1,2],[0,2,3]]; n=np.array(n,float); g=np.cross(q[1]-q[0],q[2]-q[0])
    if g@n<0: f=[[0,2,1],[0,3,2]]
    e1=np.linalg.norm(q[1]-q[0]);e2=np.linalg.norm(q[3]-q[0]); return Mesh(q,np.tile(n/np.linalg.norm(n),(4,1)),uv if uv is not None else [[0,0],[e1,0],[e1,e2],[0,e2]],f)
def jamb(P,a,sg,y,h,th):
    n=np.array(P(sg,0,0),float)-np.array(P(0,0,0)); return face4([P(a,y,-th/2),P(a,y,th/2),P(a,y+h,th/2),P(a,y+h,-th/2)],n)
CELL=lambda i,j,w=1,h=1:(i/8,1-(j+3+h)/8,(i+w)/8,1-(j+3)/8) # u0,v0(bottom),u1,v1 in atlas, 256 px cells
def pic(S,node,o,u,v,cell,rough=.5,tint=(1,1,1),emit=0):
    """Atlas picture on a rectangle, o = lower left as seen from the front."""
    m=quad(o,u,v,1 if True else 1,1); a,b,c,d=cell; m.uv=np.array([[a,b],[a,d],[c,b],[c,d]]); S.add(node,'print',m,tint,rough,0,emit); return m
def window(S,node,wall,x_out,x_in,lo,hi,y0,y1,panes,sill=True,handle=True,ext='EXT',outtint=ANTH,intint=WHITE,reveal=True,floor_y=None):
    """Triple glazed window in an x-normal wall. panes: list of (width share, kind) kind 'fix'|'turn'|'door'. Glass plane 12 cm behind the outer face."""
    s=1 if x_in<x_out else -1; xg=x_out-s*.14; W=hi-lo; fr=.05; z=lo; n_in=-s
    def bx(z0,z1,a,b,d0,d1,t,r=.004,node=ext): q=sorted((xg+s*d0,xg+s*d1)); S.add(node,'plain',box(q[0],q[1],a,b,z0,z1,r),t,.42)
    for d0,d1,t in((.0,.045,outtint),(-.045,0,intint)):
        bx(lo,lo+fr,y0,y1,d0,d1,t); bx(hi-fr,hi,y0,y1,d0,d1,t); bx(lo+fr,hi-fr,y1-fr,y1,d0,d1,t); bx(lo+fr,hi-fr,y0,y0+fr*(.6 if panes[0][1]=='door' or any(k=='door' for _,k in panes) else 1),d0,d1,t)
    z=lo+fr; tot=sum(p[0] for p in panes); iw=W-2*fr
    for i,(sh,kind) in enumerate(panes):
        w=iw*sh/tot; a,b=z,z+w; z=b
        if i<len(panes)-1:
            for d0,d1,t in((.0,.045,outtint),(-.045,0,intint)): bx(b-fr/2,b+fr/2,y0,y1,d0,d1,t)
        if kind=='door': continue
        e=.045 if kind=='turn' else .0; a+=fr*.5*(i>0); b-=fr*.5*(i<len(panes)-1); lo_y=y0+fr*.6; hi_y=y1-fr
        if e:
            for d0,d1,t in((-.06,.02,intint),(.02,.05,outtint)):
                bx(a,a+e,lo_y,hi_y,d0,d1,t); bx(b-e,b,lo_y,hi_y,d0,d1,t); bx(a+e,b-e,hi_y-e,hi_y,d0,d1,t); bx(a+e,b-e,lo_y,lo_y+e,d0,d1,t)
            if handle: 
                hz=b-e/2; hx=xg-s*.06; S.add(ext,'plain',[rbox(.008,.07,.026,.003).move(hx-s*.004,(lo_y+hi_y)/2,hz),tube(bend([(hx,(lo_y+hi_y)/2+.01,hz),(hx-s*.045,(lo_y+hi_y)/2+.01,hz),(hx-s*.045,(lo_y+hi_y)/2-.115,hz)],.014),.0075,12)],SATIN,**STEEL)
        g=face4([(xg,lo_y+e*.8,a+e*.8),(xg,lo_y+e*.8,b-e*.8),(xg,hi_y-e*.8,b-e*.8),(xg,hi_y-e*.8,a+e*.8)],(s,0,0)); S.add(ext+'_GLASS','glass',g,(1,1,1),.02)
        for dd in(-.012,.012): # spacer bars give the glass visible depth
            q=[(xg+dd,lo_y+e,a+e),(xg+dd,lo_y+e,b-e),(xg+dd,hi_y-e,b-e),(xg+dd,hi_y-e,a+e)]; S.add(ext,'plain',tube(q,.004,6,closed=True),C(70,72,74),.4,.6)
def switch(S,node,o,out,n=1,socket=False):
    """Swiss style square switch; o centre on the wall, out = outward axis ('x',+-1) or ('z',+-1)."""
    a,s=out; ms=[rbox(.086,.086,.010,.003).move(0,0,.005)]
    if socket: 
        ms+=[rbox(.052,.040,.004,.006).move(0,0,.011)]; dark=[cyl(.0024,.002,10,.0003,'z').move(x,y,.0135) for x,y in((-.0095,0),(.0095,0),(0,-.005))]
    else: ms+=[rbox(.066/n-.002,.066,.006,.0015).rot('x',2.2).move(-.033+.066*(i+.5)/n,0,.012) for i in range(n)]; dark=[]
    def pl(m): return (m.rot('y',90*s) if a=='x' else (m if s>0 else m.rot('y',180))).move(*o)
    S.add(node,'plain',[pl(m) for m in ms],C(246,246,243),.32); 
    if dark: S.add(node,'plain',[pl(m) for m in dark],BLACK,.6)
def radiator(S,node,x,y,z0,z1,h=.5,side=-1,tint=WHITE):
    """Panel radiator on an x wall at x, body towards `side`."""
    L=z1-z0; n=int(L/.0333); d=.06; z=np.linspace(0,L,n*6+1); prof=.5+.5*np.cos(2*PI*z/(L/n)); prof=np.clip(prof*1.7-.35,0,1); xs=.006*prof
    for s2 in(1,0):
        G=np.stack([np.stack([side*(.03+d*s2+(xs if s2 else -xs)),np.full_like(z,yy),z],1) for yy in np.linspace(.02,h-.02,2)]); m=surf(G,uv=np.zeros((2,len(z),2))); 
        if (m.n[:,0]*side).mean()*(1 if s2 else -1)<0: m.f=m.f[:,::-1]; m.n=-m.n
        S.add(node,'plain',m.move(x,y,z0),tint,.32)
    q=sorted((x+side*.024,x+side*.096)); S.add(node,'plain',[box(q[0],q[1],y+h-.022,y+h,z0-.003,z1+.003,.005),box(q[0],q[1],y,y+.022,z0-.003,z1+.003,.005),box(q[0],q[1],y,y+h,z0-.006,z0+.004,.004),box(q[0],q[1],y,y+h,z1-.004,z1+.006,.004)],tint,.32)
    sl=int(L/.026); S.add(node,'plain',[rbox(.05,.004,.010,.001).move(x+side*.06,y+h+.0005,z0+.02+i*.026) for i in range(sl-1)],C(120,120,118),.5)
    vz=z1+.045; S.add(node,'plain',[cyl(.011,.05,16,.002,'z').move(x+side*.06,y+.06,z1+.02),lathe([(0,0),(.017,.002),(.020,.01),(.020,.055),(.016,.066),(0,.068)],20).rot('z',0).move(x+side*.06,y+.06,vz+.0),tube(bend([(x+side*.06,y+.06,vz),(x+side*.06,y-.11,vz)],.01),.008,10)],WHITE,.35)
def shade(r0,r1,h,n=40): 
    o=[(r0,0),(r1,h)]; return lathe([(r0,0),(r1,h),(r1-.003,h),(r0-.003,0),(r0,0)],n)
def book(S,node,x,y,z,w,h,d,k,axis='z',rot=0):
    """Upright book, spine towards -? : spine faces +x when axis 'z' (books side by side along z)."""
    b=box(-d/2,d/2-.004,.003,h-.003,-w/2+.002,w/2-.002,.001); S.add(node,'plain',b.rot('y',rot).move(x,y,z),C(232,226,212),.8)
    cov=BOOKC[k%len(BOOKC)]; parts=[box(-d/2-.002,d/2,0,h,-w/2,-w/2+.002,.0008),box(-d/2-.002,d/2,0,h,w/2-.002,w/2,.0008)]; S.add(node,'plain',[q.rot('y',rot).move(x,y,z) for q in parts],cov,.55)
    a=np.linspace(-PI/2,PI/2,5); G=np.stack([np.stack([d/2+.004*np.cos(a),np.full(5,yy),w/2*np.sin(a)],1) for yy in(0,h)]); u0=(k%64)/64; uv=np.stack([np.stack([u0+(1-np.linspace(0,1,5))/64*1.0,np.full(5,v)],1) for v in(.625+.001,.75-.001)]); m=surf(G,uv=uv)
    if m.n[:,0].mean()<0: m.f=m.f[:,::-1]; m.n=-m.n
    S.add(node,'print',m.rot('y',rot).move(x,y,z),(1,1,1),.55)
BOOKC=[C(*c) for c in((200,192,178),(52,66,82),(168,74,52),(228,222,210),(84,104,84),(40,42,46),(150,164,170),(186,140,110))]
def books(S,node,x,y,z0,z1,depth=.20,seed=0,rot=0,sx=1,hmax=.27,lean=True):
    """Row of books along z, spines facing sx*x."""
    r=np.random.default_rng(seed); z=z0
    while z<z1-.05:
        w=r.uniform(.016,.042); h=min(hmax,r.uniform(.18,.275)); d=depth*r.uniform(.72,1); 
        k=int(r.integers(64)); tmp=Scene(); book(tmp,'t',0,0,0,w,h,d,k)
        for mat,l in tmp.nodes['t'].parts.items():
            for m in l:
                if sx<0: m.rot('y',180)
                if lean and z>z1-.12: m.rot('x',0)
                m.move(x+sx*(-.0)+sx*(depth-d)*-.5,y,z+w/2); S.node(node).parts.setdefault(mat,[]).append(m)
        z+=w+.0008
def leafmesh(L,W,fold=.18,droop=.6,n=9,notch=0,seed=0):
    """Single leaf along +z from the origin, double sided by material."""
    t=np.linspace(0,1,n); w=W/2*np.sin(PI*t**.75)**.9; 
    if notch: w=w*(1-.55*notch*np.clip(np.sin(t*PI*7),0,1))
    a=-droop*t**1.3; z=np.concatenate([[0],np.cumsum(np.cos((a[1:]+a[:-1])/2))])*L/(n-1); y=np.concatenate([[0],np.cumsum(np.sin((a[1:]+a[:-1])/2))])*L/(n-1); k=np.linspace(-1,1,5); G=np.stack([np.stack([w*q,y+abs(q)*w*fold-.0*t,z],1) for q in k],1); return surf(G,uv=np.stack(np.meshgrid(t,k,indexing='ij'),-1))
SNK=-82
def plant(S,node,x,y,z,kind='monstera',h=1.1,pot=.17,seed=1,pottint=C(214,206,194)):
    r=np.random.default_rng(seed); ph=pot*1.75; S.add(node,'plain',lathe([(0,0),(pot*.72,0),(pot*.76,.01),(pot,ph-.01),(pot,ph),(pot-.012,ph),(pot-.018,ph-.05),(0,ph-.05)],40,sharp=40).move(x,y,z),pottint,.62); s=surf(np.array([[[q*math.sin(a),ph-.045+.008*r.random(),q*math.cos(a)] for a in np.linspace(0,2*PI,17)] for q in np.linspace(.001,pot-.014,5)]));
    if s.n[:,1].mean()<0: s.f=s.f[:,::-1]; s.n=-s.n
    S.add(node,'plain',s.move(x,y,z),C(58,42,32),.95); lv=[];st=[]
    N={'monstera':15,'ficus':150,'olive':260,'snake':13}[kind]
    if kind in('ficus','olive'):
        trunk=np.array([[.02*math.sin(t*5),ph-.05+t*h*.62,.02*math.cos(t*4)-.02] for t in np.linspace(0,1,9)]); st.append(tube(trunk,np.linspace(.013,.008,9),8)); tips=[]
        for b in range(11):
            i=int(r.integers(4,9)); a=r.random()*2*PI; L=h*r.uniform(.22,.42); p0=trunk[i]; d=np.array([math.sin(a)*.62,.8,math.cos(a)*.62]); pts=np.array([p0+d*L*t+np.array([math.sin(a),0,math.cos(a)])*.10*t*t*L/.3 for t in np.linspace(0,1,7)]); st.append(tube(pts,np.linspace(.006,.0025,7),6)); tips.append(pts)
        for k in range(N):
            P=tips[k%len(tips)]; t=r.uniform(.15,1)*6; i=min(int(t),5); p=P[i]+(P[i+1]-P[i])*(t-i); L=(.095 if kind=='ficus' else .05)*r.uniform(.7,1.15); m=leafmesh(L,L*(.52 if kind=='ficus' else .24),.2,.5,6).rot('x',r.uniform(-50,15)).rot('y',r.random()*360).move(*p); lv.append(m.tint(C(58,92,52)*r.uniform(.75,1.35) if kind=='ficus' else C(112,126,96)*r.uniform(.8,1.25)))
    elif kind=='snake':
        for k in range(N):
            a=r.random()*360; L=h*r.uniform(.6,1); m=leafmesh(L,.07,.25,-.12,9).rot('x',SNK+r.uniform(-7,7)).rot('y',a).move(r.uniform(-.05,.05),ph-.05,r.uniform(-.05,.05)); lv.append(m.tint(C(74,104,70)*r.uniform(.8,1.2)))
    else:
        for k in range(N):
            a=k*2.4+r.uniform(-.3,.3); rr=r.uniform(.12,.42)*h*.9; top=h*(.45+.55*r.random()**.7); pts=bend([(0,ph-.06,0),(math.sin(a)*rr*.25,top*.75,math.cos(a)*rr*.25),(math.sin(a)*rr,top,math.cos(a)*rr)],.25,10); st.append(tube(pts,np.linspace(.007,.004,len(pts)),7)); L=r.uniform(.20,.34)*min(1.1,h); m=monst(L,r).rot('x',r.uniform(10,40)).rot('y',math.degrees(a)+r.uniform(-20,20)).move(*pts[-1]); lv.append(m.tint(C(52,88,50)*r.uniform(.75,1.4)))
    if st: S.add(node,'plain',[m.move(x,y,z) for m in st],C(92,92,58) if kind=='monstera' else C(104,84,64),.7)
    S.add(node,'leaf',join([m.move(x,y,z) for m in lv]),None,.38)
def monst(L,r):
    """Split leaf: heart-shaped outline with cuts towards the midrib."""
    n=61; a=np.linspace(-PI,PI,n); rad=L*.56*(1+.18*np.cos(a))*(1-.35*np.exp(-((abs(a)-PI)/.35)**2)); cut=np.clip(np.cos(a*9.0+.4),0,1)**4*(abs(a)>.35)*(abs(a)<2.7); q=np.array([0,.35,.62,.84,1.]); G=[]
    for t in q: rr=rad*t*(1-.42*cut*(t>.5)); xx=rr*np.sin(a); zz=rr*np.cos(a)+L*.42; G.append(np.stack([xx,-.22*(zz/L)**2*L-.28*abs(xx)**2/L+.02*L*np.sin(a*9)*t,zz],1))
    return surf(np.array(G),uv=np.zeros((5,n,2)),flip=True)
def drape(w,h,folds,depth,seed=0,n=None,top=.55,ny=10):
    """Hanging curtain in the xy plane (width along z), fabric folds vary along the height."""
    r=np.random.default_rng(seed); n=n or folds*8+1; z=np.linspace(0,1,n); ph=np.cumsum(1+.35*gaussian_filter1d(r.standard_normal(n),6)*3); ph=(ph-ph[0])/(ph[-1]-ph[0])*folds*2*PI; am=1+.5*gaussian_filter1d(r.standard_normal(n),9)*4; lo=gaussian_filter1d(r.standard_normal(n),10)*4; G=[]
    for v in np.linspace(0,1,ny): k=top+(1-top)*v**.6; G.append(np.stack([depth*k*(np.sin(ph+.5*lo*v)*am+.35*v*np.sin(2*ph+lo)),np.full(n,-v*h),z*w+.25*w/folds*.4*np.sin(2*ph)*k],1))
    G=np.array(G); return surf(G)
