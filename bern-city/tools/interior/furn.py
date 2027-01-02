"""Furniture and household objects of the flat. All sizes in metres; y0 = finished floor."""
import numpy as np, math
from lib import *
from scene import *
from parts import *
from arch import FY,CH,XW,XE,ROOMS
F='FLAT'; y=FY; OAK=C(232,224,214); WAL=C(150,112,84); rg=np.random.default_rng(7)
def B(S,x0,x1,y0,y1,z0,z1,t=WHITE,r=.4,m=0,e=.004,mat='plain',seg=1,node=F,grain=None,div=(1,1,1)): return S.add(node,mat,box(x0,x1,y0,y1,z0,z1,e,seg,div,grain,rg),t,r,m)
def L(S,prof,x,yy,z,t,r=.4,m=0,n=28,mat='plain',node=F,sharp=35): return S.add(node,mat,lathe(prof,n,sharp=sharp).move(x,yy,z),t,r,m)
def T(S,pts,r,t,ro=.4,m=0,b=.02,n=12,mat='plain',node=F): return S.add(node,mat,tube(bend(pts,b) if b else np.array(pts,float),r,n),t,ro,m)
def vbook(S,x,yy,z,w,d,h,k,rot=0):
    """Book lying flat with cover."""
    p=[box(-w/2+.003,w/2-.003,.003,h-.003,-d/2+.003,d/2-.0,.001)]; c=[box(-w/2,w/2,0,.003,-d/2,d/2,.001),box(-w/2,w/2,h-.003,h,-d/2,d/2,.001),box(-w/2,-w/2+.003,0,h,-d/2,d/2,.001)]; S.add(F,'plain',[q.rot('y',rot).move(x,yy,z) for q in p],C(236,230,216),.8); S.add(F,'plain',[q.rot('y',rot).move(x,yy,z) for q in c],BOOKC[k%8],.5)
def cushion(w,h,d,r=.05,puff=.03,sag=0,seed=0,div=10,wr=.004):
    """Upholstered block with softly domed faces and slight wrinkles."""
    q=np.random.default_rng(seed); f=q.uniform(5,11,(6,3)); ph=q.uniform(0,6,6); H=np.array([w,h,d])/2; dv=lambda a:max(2,int(div*a/max(w,h,d)))
    def fn(p):
        u=p/H; b=(1-np.clip(abs(u),0,1)**2.6); o=p.copy()
        for a in range(3): i,j=[k for k in range(3) if k!=a]; o[:,a]+=np.sign(u[:,a])*np.clip(abs(u[:,a]),0,1)**3*puff*b[:,i]*b[:,j]*(1 if a!=1 else 1.25)
        o[:,1]-=sag*b[:,0]*b[:,2]; s=sum(np.sin(p@f[k]*1.3+ph[k]) for k in range(6))/6; return o+np.sign(u)*(s*wr)[:,None]*np.clip(abs(u),0,1)**2
    return rbox(w,h,d,r,2,(dv(w),dv(h),dv(d))).warp(fn)
def pillow(w,h,d,seed=0,n=22,crease=.006):
    """Scatter cushion/pillow lying in xz, thickness h: pinched corners, puffed centre."""
    q=np.random.default_rng(seed); a=np.linspace(-1,1,n); U,V=np.meshgrid(a,a,indexing='ij'); k=np.clip((1-abs(U)**3.2)*(1-abs(V)**3.2),0,1)**.55; px=U*w/2*(1-.075*(1-abs(V)**2)*abs(U)**2-.0); pz=V*d/2*(1-.075*(1-abs(U)**2)*abs(V)**2); c=sum(np.sin(U*q.uniform(4,10)+V*q.uniform(-9,9)+q.uniform(0,6)) for _ in range(5))*crease*(k**.5); ms=[]
    for s in(1,-1): G=np.stack([px,s*(h/2*k)+c*s*.6,pz],-1); m=surf(G,flip=s>0); m.f=m.f if (m.n[:,1]*s).sum()>0 else m.f[:,::-1]; m.n=m.n if (m.n[:,1]*s).sum()>0 else -m.n; ms.append(m)
    e=[(px[i,j],0,pz[i,j]) for i,j in [(i,0) for i in range(n)]+[(n-1,j) for j in range(1,n)]+[(i,n-1) for i in range(n-2,-1,-1)]+[(0,j) for j in range(n-2,0,-1)]]; ms.append(tube(e,.0045,6,closed=True)); return join(ms)
def garment(S,x,yy,z,kind,t,mat='linen',seed=0,node=F,rough=.9):
    """Clothes on a hanger; hook at (x,yy,z), plane along x, thickness along z."""
    q=np.random.default_rng(seed); n=49; a=np.linspace(0,2*PI,n); ln=dict(shirt=.78,coat=1.02,trousers=1.0,jacket=.72,dress=1.0)[kind]; v=np.linspace(0,1,16); G=[]
    w0,w1,dp=dict(shirt=(.23,.245,.022),coat=(.24,.27,.045),trousers=(.17,.19,.018),jacket=(.24,.26,.05),dress=(.17,.25,.03))[kind]; ph=q.uniform(0,6,4)
    for t_ in v:
        sh=min(1,t_/.10); hw=(.045+(w0-.045)*sh**.55) if kind!='trousers' else w0; hw=hw+(w1-w0)*t_; d=dp*(.35+.65*min(1,t_/.15)); drop=-ln*t_; fold=1+.45*t_*np.sin(a*5+ph[0]+2*t_)+.25*t_*np.sin(a*9+ph[1]); slope=-.055*(np.abs(np.cos(a)))*sh*(t_<.5)*(1-t_*2) if kind!='trousers' else np.zeros(n); G.append(np.stack([hw*np.cos(a)*(1+.02*np.sin(6*t_+ph[2])),drop-.055+slope,d*np.sin(a)*fold],1))
    m=surf(np.array(G)); c=m.p-m.p.mean(0); m=m if (c[:,[0,2]]*m.n[:,[0,2]]).sum()>0 else Mesh(m.p,-m.n,m.uv,m.f[:,::-1]); ms=[m]
    if kind in('shirt','coat','jacket'):
        for s in(-1,1):
            pts=np.array([[s*(w0-.02),-.10,0],[s*(w0+.03),-.28,.005*s],[s*(w0+.022),-.48,.012],[s*(w0+.012),-.66,.02]]); r_=dict(shirt=.045,coat=.062,jacket=.060)[kind]; k=tube(bend(pts,.1),np.linspace(r_,r_*.72,len(bend(pts,.1))),12); k.p[:,2]*=.55; ms.append(k)
        ms.append(tube([(.05*math.cos(b),-.045+.012*math.sin(b),.03*math.sin(b)) for b in np.linspace(0,2*PI,17)[:-1]],.014,8,closed=True))
    for k in ms: k.p[:,0]*=.80
    S.add(node,mat,[k.move(x,yy,z) for k in ms],t,rough); hk=[(0,.045,0)]; S.add(node,'plain',tube(bend([(-.0,-.02,0),(0,.03,0),(.022,.045,0),(.02,.068,0),(0,.072,0),(-.018,.060,0)],.015),.0022,6).move(x,yy-.035,z),C(170,170,168),.3,1)
    if kind!='trousers': S.add(node,'plain',tube(bend([(-.20,-.085,0),(0,-.02,0),(.20,-.085,0)],.05),.008,8).move(x,yy-.02,z),WAL,.5)
def shoe(S,x,yy,z,rot,t,sole=C(232,230,224),L_=.285):
    """Trainer: lofted sections."""
    s=np.linspace(0,1,15); G=[];n=17; a=np.linspace(0,PI,n)
    w=np.interp(s,[0,.15,.4,.7,.9,1],[.030,.038,.036,.048,.040,.012]); h=np.interp(s,[0,.08,.3,.45,.65,.85,1],[.075,.092,.088,.082,.058,.045,.022])
    for si,wi,hi in zip(s,w,h): G.append(np.stack([wi*np.cos(a)*(1-.18*np.sin(a)),.024+hi*np.sin(a)**.8,np.full(n,(si-.5)*L_)],1))
    m=surf(np.array(G)); m=m if m.n[:,1].sum()>0 else Mesh(m.p,-m.n,m.uv,m.f[:,::-1]); out=[(w_*1.10*s2,(si-.5)*L_*1.03) for s2,r_ in((1,zip(w,s)),(-1,list(zip(w,s))[::-1])) for w_,si in r_]; so=extrude(out,.026,.004); ms=[m]; col=[tube([(k_*.030,.108,-.085+.03*abs(k_)) for k_ in(-1,0,1)],.008,6)]; 
    S.add(F,'linen',[q.rot('y',rot).move(x,yy,z) for q in ms],t,.8); S.add(F,'plain',[so.rot('y',rot).move(x,yy,z)],sole,.6); S.add(F,'plain',[tube([(-.02,.094-.011*i,.005+i*.02),(.02,.094-.011*i,.005+i*.02)],.0028,5).rot('y',rot).move(x,yy,z) for i in range(5)],C(244,243,240),.8); S.add(F,'plain',[Mesh(*(lambda q:(q.p,q.n,q.uv,q.f))(cyl(.026,.004,16,.001))).scale(1,1,1.5).move(0,.099,-.085).rot('y',rot).move(x,yy,z)],C(30,30,32),.95)
def lampshade(S,x,yy,z,r0,r1,h,group,t=C(244,236,220),lid=8,power=9,lampid=None):
    m=lathe([(r0,0),(r1,h)],40); S.add(F,'emit',join(m,Mesh(m.p*[.985,1,.985],-m.n,m.uv,m.f[:,::-1])).move(x,yy,z),t,.9,0,lampid or lid); S.lamp(group,(x,yy+h*.45,z),max(r0,r1)*.7,power,'point',temp=2700)
# ------------------------------------------------------------------ rooms
def bedroom(S):
    bx0,bx1=8.32,9.98; z0=55.37; z1=57.52; cx=(bx0+bx1)/2; ck=C(206,196,182); base=.30
    B(S,bx0,bx1,y+.17,y+base,z0+.12,z1,OAK,mat='oak',e=.008); B(S,bx0+.06,bx1-.06,y+base-.02,y+base+.01,z0+.14,z1-.05,OAK,mat='oak')
    for x in(bx0+.12,bx1-.12):
        for z in(z0+.3,z1-.12): S.add(F,'oak',lathe([(0,0),(.015,0),(.026,.19),(0,.19)],18).move(x,y,z),OAK,.4)
    for i in range(3): w=(bx1-bx0+.16)/3; S.add(F,'knit',cushion(w-.006,.62,.11,.035,.022,seed=i,div=12).move(bx0-.08+w*(i+.5),y+.70,z0+.065),ck,.95)
    S.add(F,'linen',cushion(1.6,.22,2.0,.05,.012,seed=5,div=18,wr=.0035).move(cx,y+base+.115,z0+1.13),C(250,249,246),.9)
    top=y+base+.235
    S.add(F,'linen',pillow(.64,.17,.44,1).rot('x',-20).rot('y',3).move(8.74,top+.085,z0+.36),C(252,251,249),.9); S.add(F,'linen',pillow(.64,.17,.44,2).rot('x',-24).rot('y',-5).move(9.56,top+.095,z0+.36),C(252,251,249),.9); S.add(F,'linen',pillow(.60,.15,.42,3).rot('x',-52).rot('y',2).move(9.57,top+.20,z0+.25),C(176,184,172),.9)
    S.anchor('bed',8.73,top,z0+1.02,math.pi,pose='lie',note='hip point on the mattress, head towards -z (local)',sitEdge=[8.30,top-.01,z0+1.25],sitHeading=-math.pi/2,stand=[7.92,y,z0+1.25],standHeading=-math.pi/2)
    S.duvet=dict(cx=cx,top=top,z0=z0,z1=z1,bx0=bx0,bx1=bx1)
    # night stands
    for k,nx in enumerate((7.95,10.26)):
        w=.40; B(S,nx-w/2,nx+w/2,y+.18,y+.46,z0+.02,z0+.40,OAK,mat='oak',e=.006); B(S,nx-w/2+.012,nx+w/2-.012,y+.20,y+.44,z0+.395,z0+.412,OAK,mat='oak',e=.003); B(S,nx-.05,nx+.05,y+.437,y+.443,z0+.40,z0+.420,BLACK,.5)
        for dx in(-.16,.16):
            for dz in(.06,.34): S.add(F,'oak',lathe([(0,0),(.010,0),(.016,.18),(0,.18)],12).move(nx+dx,y,z0+dz),OAK,.4)
        ly=y+.46; L(S,[(0,0),(.065,0),(.07,.006),(.066,.014),(.012,.02),(.010,.05),(.045,.10),(.058,.15),(.045,.20),(.012,.235),(.008,.27),(0,.27)],nx+(.05 if k else -.06),ly,z0+.15,C(206,190,170) if k else C(206,190,170),.35); lampshade(S,nx+(.05 if k else -.06),ly+.24,z0+.15,.115,.085,.17,'bed',lid=9)
    S.add(F,'plain',rbox(.076,.008,.158,.0035,2).rot('y',12).move(8.06,y+.465,z0+.27),C(26,27,30),.25); q=quad((-.035,0,.074),(.07,0,0),(0,0,-.148)); a,b,c,d=CELL(4,0); q.uv=np.array([[a,b],[a,d],[c,b],[c,d]]); S.add('PHONE','print',q.rot('y',12).move(8.06,y+.4695,z0+.27),(1,1,1),.1,0,10); S.node('PHONE').pivot=np.array([8.06,y+.465,z0+.27]); S.anchor('phone',8.06,y+.47,z0+.27,0)
    vbook(S,10.30,y+.46,z0+.30,.14,.21,.022,2,-14); vbook(S,10.295,y+.482,z0+.30,.125,.19,.016,6,6); S.add(F,'glass',lathe([(.026,0),(.031,.004),(.033,.10),(.0315,.10),(.029,.008),(0,.008)],24).move(10.14,y+.46,z0+.30),(1,1,1),.02)
    # wardrobe: open carcass with four doors, two of them nodes
    wx0,wx1=6.76,7.34; wz0,wz1=55.37,57.94; yt=y+2.30; n=4; w=(wz1-wz0)/n; wd=C(240,238,232)
    B(S,wx0,wx1-.02,y+.06,y+.08,wz0,wz1,wd,.45); B(S,wx0,wx1-.02,yt-.02,yt,wz0,wz1,wd,.45); B(S,wx0,wx0+.012,y+.08,yt-.02,wz0,wz1,C(236,234,228),.5); B(S,wx0,wx1-.05,y,y+.06,wz0+.01,wz1-.01,C(90,88,84),.5); B(S,wx0,wx1,yt,y+CH-.002,wz0,wz1,wd,.5,e=.002)
    for i in range(n+1): z=wz0+i*w; a,b=(z,z+.018) if i==0 else (z-.018,z) if i==n else (z-.009,z+.009); B(S,wx0,wx1-.02,y+.06,yt,a,b,wd,.45)
    for i in range(n):
        nm=f'W_DOOR_{i}'; lo=wz0+i*w+.002; hi=lo+w-.004; hg='lo' if i%2==0 else 'hi'; S.node(nm,(wx1,y+.06,lo if hg=='lo' else hi),None,extras=dict(kind='wardrobe',sign=1 if hg=='lo' else -1)); B(S,wx1-.019,wx1,y+.062,yt+.0,lo,hi,wd,.42,node=nm,e=.0025); hz=hi-.04 if hg=='lo' else lo+.04; T(S,[(wx1,y+1.0,hz),(wx1+.032,y+1.0,hz),(wx1+.032,y+1.28,hz),(wx1,y+1.28,hz)],.0055,BRASS,.3,1,.012,10,node=nm); 
        if i==0: S.add(nm,'mirror',quad((wx1-.0195,y+.35,lo+.08),(0,0,w-.16),(0,1.5,0)),(1,1,1),.02)
    # compartments 1,2: rail with clothes; 0: shelves with folded clothes; 3: drawers and shelf
    for i in(1,2):
        za=wz0+i*w+.012; zb=za+w-.03; T(S,[(7.05,y+2.10,za),(7.05,y+2.10,zb)],.0125,SATIN,.3,1,0); B(S,wx0+.01,wx1-.03,y+2.16,y+2.178,za,zb,wd,.45)
    cl=[('shirt',C(238,240,244),'linen'),('shirt',C(150,176,206),'linen'),('shirt',C(238,234,226),'linen'),('jacket',C(48,58,74),'linen'),('shirt',C(120,134,112),'linen'),('coat',C(168,140,110),'knit'),('jacket',C(70,72,76),'knit'),('shirt',C(196,120,96),'linen')]
    for j,(k,t,m) in enumerate(cl): garment(S,7.05,y+2.135,wz0+w+.06+j*.070+(.0 if j<5 else .03),k,t,m,j)
    for j,(k,t,m) in enumerate([('trousers',C(52,62,82),'linen'),('trousers',C(188,172,146),'linen'),('trousers',C(60,60,64),'linen'),('jacket',C(34,70,82),'linen'),('jacket',C(196,164,58),'linen'),('shirt',C(226,226,224),'knit'),('coat',C(58,60,62),'knit')]): garment(S,7.05,y+2.135,wz0+2*w+.06+j*.078,k,t,m,20+j)
    def stack(x,yy,z,cols,w_=.30,d_=.26):
        for c_ in cols: S.add(F,'linen',cushion(d_,.038,w_,.016,.004,seed=int(yy*1000)%97,div=7,wr=.003).rot('y',rg.uniform(-3,3)).move(x+rg.uniform(-.008,.008),yy+.019,z+rg.uniform(-.008,.008)),c_,.9); yy+=.037
    for i,h in((0,.50),(0,.90),(0,1.30),(0,1.70),(3,.62),(3,1.42),(3,1.82)): B(S,wx0+.01,wx1-.03,y+h,y+h+.018,wz0+i*w+.01,wz0+(i+1)*w-.01,wd,.45)
    N_=[C(238,238,236),C(60,70,90),C(160,164,166),C(120,60,52),C(92,110,92),C(210,196,172)]
    for h,zz,cc in((.518,55.55,[0,1,2]),(.518,55.84,[5,5,4]),(.918,55.56,[3,2,2,0]),(.918,55.85,[1,1,5]),(1.318,55.7,[0,0,2,4]),(1.718,55.6,[2,5])): stack(7.02,y+h,zz,[N_[c_] for c_ in cc])
    for d_ in range(3): B(S,wx1-.06,wx1-.04,y+.085+d_*.178,y+.255+d_*.178,wz0+3*w+.012,wz1-.022,wd,.4); B(S,wx1-.041,wx1-.030,y+.235+d_*.178,y+.243+d_*.178,57.5,57.72,BRASS,.3,1)
    stack(7.02,y+.638,57.45,[N_[2],N_[0]]); stack(7.02,y+1.438,57.62,[N_[1],N_[1],N_[2]],.4); L(S,[(0,0),(.13,0),(.14,.01),(.14,.15),(0,.15)],7.02,y+1.838,57.62,C(198,178,150),.8)
    S.anchor('wardrobe',8.02,y,57.92,-math.pi/2-.68,door='W_DOOR_1')
    # picture, rug, chest by the south wall, plant, chair
    fr=dict(r=.4); B(S,8.60,9.70,y+1.28,y+2.03,55.352,55.376,OAK,mat='oak',e=.003); pic(S,F,(8.625,y+1.305,55.3775),(1.05,0,0),(0,.70,0),(0,1-.25*.84,.25,1-.25*.84+.25*.667),.25)
    B(S,7.60,10.70,y+.001,y+.013,56.55,58.35,C(214,206,194),.95,mat='rug',e=.005,div=(14,1,10))
    cz0,cz1=58.80,59.24; B(S,8.0,9.5,y+.14,y+.80,cz0,cz1,OAK,mat='oak',e=.006,grain=0)
    for i in range(2):
        for j in range(3): xa=8.0+.014+i*.737; B(S,xa,xa+.734,y+.155+j*.213,y+.155+j*.213+.209,cz0-.016,cz0+.002,OAK,mat='oak',e=.003,grain=0); T(S,[(xa+.30,y+.285+j*.213,cz0-.016),(xa+.30,y+.285+j*.213,cz0-.040),(xa+.434,y+.285+j*.213,cz0-.040),(xa+.434,y+.285+j*.213,cz0-.016)],.005,BRASS,.3,1,.01,8)
    for x in(8.08,9.42):
        for z in(cz0+.06,cz1-.06): B(S,x-.018,x+.018,y,y+.14,z-.018,z+.018,OAK,mat='oak',grain=1)
    S.add(F,'mirror',lathe([(0,.0),(.33,0)],56).rot('x',-90).move(8.75,y+1.42,59.232),(1,1,1),.02); S.add(F,'plain',tube([(8.75+.335*math.cos(a),y+1.42+.335*math.sin(a),59.232) for a in np.linspace(0,2*PI,64,endpoint=False)],.011,10,closed=True),BRASS,.3,1)
    plant(S,F,9.22,y+.80,59.02,'snake',.42,.075,3,C(232,230,224)); vbook(S,8.25,y+.80,59.02,.20,.27,.028,1,5); vbook(S,8.245,y+.828,59.03,.17,.24,.022,3,-4); L(S,[(0,0),(.05,0),(.055,.01),(.055,.06),(.048,.06),(.046,.014),(0,.014)],8.25,y+.85,59.02,C(190,122,90),.6); S.add(F,'plain',cyl(.040,.045,24,.004).move(8.25,y+.885,59.02),C(244,238,222),.6)
    for i,(w_,c_) in enumerate(((.05,C(60,96,110)),(.034,C(232,208,170)))): L(S,[(0,0),(w_/2,0),(w_/2+.002,.004),(w_/2,.07+i*.03),(w_*.18,.08+i*.03),(w_*.18,.10+i*.03),(w_*.28,.10+i*.03),(w_*.28,.125+i*.03),(0,.125+i*.03)],8.55+i*.07,y+.80,59.05,c_,.1)
    plant(S,F,10.78,y,58.9,'olive',1.35,.17,4,C(206,196,182))
    # lounge chair near the window
    curtains(S,F,'x',XE-.10,(56.5,59.0),y,C(206,200,190))
    L(S,[(0,0),(.055,0),(.055,-.022),(0,-.022)],9.15,y+CH,57.3,WHITE,.4); S.add(F,'plain',tube([(9.15,y+CH-.02,57.3),(9.15,y+1.98,57.3)],.003,6),BLACK,.5); lampshade(S,9.15,y+1.72,57.3,.25,.21,.26,'bed',lid=9,power=22)
def curtains(S,node,ax,x,win,y,tint,sheer=True,top=None,extra=.28,side=-1,lam=True):
    """Ceiling track, drawn-open side curtains and half drawn sheers on an x-normal window wall."""
    lo,hi=win; top=top or CH-.03; S.add(node,'plain',box(x-.05,x+.05,y+CH-.022,y+CH-.001,lo-.35,hi+.35 if hi+.35<64.9 else 64.9,.003),WHITE,.4); h=top-.02
    hh=min(hi+extra,64.94)
    for z0,w,sd,fl in((lo-extra,.36,1,6),(hh-.36,.36,2,6)): S.add(node,'linen',drape(w,h,fl,.052,sd,ny=14).move(x-.025,y+top,z0),tint,.95)
    if sheer:
        for z0,w,sd,fl in((lo-.02,(hi-lo)*.22,5,9),(hi-(hi-lo)*.17,(hi-lo)*.17,6,8)): S.add(node,'sheer',drape(w,h,fl,.030,sd,ny=14).move(x+.03,y+top,z0),C(250,248,243),.95)
def living(S):
    kn=C(196,190,180); z0=59.45
    # sofa facing south, 2.4 m with chaise at the east end
    x0,x1=7.25,9.85; d=.98; zb=z0+.02; B(S,x0+.05,x1-.05,y+.13,y+.25,zb+.02,zb+d-.05,C(70,64,58),.9,mat='knit',e=.02,seg=2,div=(8,1,4)); 
    for x in(x0+.12,(x0+x1)/2,x1-.12):
        for z in(zb+.1,zb+d-.14): S.add(F,'oak',lathe([(0,0),(.014,0),(.022,.14),(0,.14)],14).move(x,y,z),OAK,.4)
    arm=.20; S.add(F,'knit',cushion(arm,.46,d,.06,.018,seed=1,div=10).move(x0+arm/2,y+.40,zb+d/2),kn,.95); S.add(F,'knit',cushion(arm,.46,d,.06,.018,seed=2,div=10).move(x1-arm/2,y+.40,zb+d/2),kn,.95); S.add(F,'knit',cushion(x1-x0,.60,.20,.06,.015,seed=3,div=22).move((x0+x1)/2,y+.50,zb+.10),kn,.95)
    n=3; w=(x1-x0-2*arm)/n
    for i in range(n):
        xc=x0+arm+w*(i+.5); S.add(F,'knit',cushion(w-.006,.17,d-.20,.045,.022,.012,10+i,12).move(xc,y+.345,zb+.20+(d-.20)/2+.01),kn,.95); S.add(F,'knit',cushion(w-.01,.42,.17,.06,.035,seed=20+i,div=12).rot('x',-11).move(xc,y+.635,zb+.285),kn,.95)
    for px,pz,ry,c_,m_,s_ in((7.64,.43,12,C(150,92,66),'linen',1),(9.36,.44,-14,C(92,110,104),'linen',2),(9.05,.47,-4,C(226,216,198),'knit',3)): S.add(F,m_,pillow(.46,.17,.46,s_).rot('x',-68).rot('y',ry).move(px,y+.66,zb+pz),c_,.9)
    frame_zn(S,8.05,y+1.62,59.372,.72,.54,(0,1-.25*.8,.25,1)); frame_zn(S,9.02,y+1.62,59.372,.54,.72,(.75,.75,1,1))
    S.throw=dict(x0=8.95,x1=9.9,top=y+.66,zb=zb)
    S.anchor('sofa',8.55,y+.44,zb+.62,0,pose='sit')
    B(S,7.05,10.35,y+.001,y+.014,60.15,62.75,C(206,198,186),.95,mat='rug',e=.005,div=(16,1,12))
    # coffee tables
    for cx,cz,r_,h_,t_ in((8.35,61.35,.42,.36,OAK),(9.02,61.62,.29,.44,WAL)):
        S.add(F,'oak',lathe([(0,h_-.028),(r_-.012,h_-.028),(r_,h_-.016),(r_,h_-.004),(r_-.004,h_),(0,h_)],56,sharp=50).move(cx,y,cz).uvs(1),t_,.4); top=S.nodes[F].parts['oak'][-1]; top.uv=top.p[:,[0,2]]/[1.5,.75]
        for k in range(3): a=k*2.094+.4; T(S,[(cx+.72*r_*math.sin(a),y+h_-.03,cz+.72*r_*math.cos(a)),(cx+.86*r_*math.sin(a),y,cz+.86*r_*math.cos(a))],.011,BLACK,.5,.5,0)
    vbook(S,8.22,y+.36,61.28,.24,.31,.026,0,18); vbook(S,8.225,y+.386,61.285,.21,.27,.02,4,10); mug(S,8.55,y+.36,61.52,C(214,206,192),40); L(S,[(0,0),(.035,0),(.055,.02),(.062,.07),(.045,.12),(.024,.145),(.028,.16),(.024,.16),(.02,.145),(0,.14)],9.05,y+.44,61.64,C(66,92,98),.25)
    for k in range(7): a=k*.9; T(S,[(9.05,y+.56,61.64),(9.05+.04*math.sin(a),y+.74,61.64+.04*math.cos(a)),(9.05+.11*math.sin(a),y+.86+.02*(k%3),61.64+.11*math.cos(a))],.0018,C(150,128,92),.9,0,.05,5); S.add(F,'plain',lathe([(0,0),(.010,.012),(.012,.03),(0,.055)],8).move(9.05+.11*math.sin(a),y+.85+.02*(k%3),61.64+.11*math.cos(a)),C(206,186,150),.95)
    S.add(F,'plain',[rbox(.045,.018,.16,.006,2).rot('y',35).move(8.10,y+.37,61.58)],BLACK,.5)
    # media board, TV
    zs=64.93; B(S,7.1,9.5,y+.16,y+.52,zs-.42,zs,OAK,mat='oak',e=.005,grain=0)
    for i in range(4): xa=7.112+i*.595; B(S,xa,xa+.591,y+.172,y+.508,zs-.438,zs-.418,OAK if i in(0,3) else C(236,233,226),.4,mat='oak' if i in(0,3) else 'plain',e=.003,grain=0)
    for x in(7.3,9.3):
        for z in(zs-.36,zs-.08): T(S,[(x,y,z),(x,y+.16,z)],.012,BLACK,.5,.5,0)
    tz=zs-.14; B(S,7.60,9.05,y+.60,y+1.435,tz-.018,tz+.018,BLACK,.35,e=.006); S.add('TV','emit',quad((9.04,y+.615,tz-.0185),(-1.43,0,0),(0,.805,0)),(.012,.012,.014),.08,0,11); S.node('TV').pivot=np.array([8.325,y+1.0,tz]); 
    for x in(7.9,8.75): T(S,[(x,y+.525,tz-.12),(x,y+.60,tz),(x,y+.525,tz+.10)],.007,BLACK,.4,.6,.02)
    S.anchor('tv',8.325,y+1.0,tz,math.pi); B(S,9.15,9.28,y+.52,y+.76,zs-.30,zs-.17,C(60,60,62),.9,mat='linen',e=.03,seg=3); L(S,[(0,0),(.07,0),(.075,.01),(.06,.02),(0,.02)],7.35,y+.52,zs-.2,C(220,214,204),.4); S.add(F,'plain',cyl(.03,.10,20,.004).move(7.35,y+.59,zs-.2),C(240,234,218),.6)
    for i in range(3): pic3(S,F,[(7.15,y+1.42),(7.15,y+1.42),(7.15,y+1.42)][i],0) if False else None
    frame_z(S,6.75,y+1.75,64.978,-1,.42,.56,(.25,1-.25,.5,1)); frame_z(S,9.95,y+1.62,64.978,-1,.50,.50,(.5,1-.25,.75,1))
    # shelf wall on the west side with books
    sx0,sx1=6.26,6.58; a,b=59.42,61.0; B(S,sx0,sx0+.008,y,y+2.1,a,b,C(236,234,228),.5)
    for z in(a,(a+b)/2-.009,b-.018): B(S,sx0,sx1,y,y+2.10,z,z+.018,OAK,mat='oak',e=.002,grain=1)
    for h in(.06,.44,.80,1.14,1.48,1.80,2.08): B(S,sx0,sx1,y+h,y+h+.018,a,b,OAK,mat='oak',e=.002,grain=2)
    m=(a+b)/2
    for h,z_0,z_1,s_ in((.078,a+.02,a+.60,1),(.458,a+.02,a+.42,2),(.818,m+.02,b-.06,3),(1.158,a+.02,a+.70,4),(1.158,m+.25,b-.02,5),(1.498,m+.02,m+.5,6),(1.818,a+.02,a+.5,7),(.078,m+.03,b-.1,8)): books(S,F,sx0+.155,y+h,z_0,z_1,.22,s_)
    plant(S,F,6.44,y+1.498,a+.30,'ficus',.26,.06,9,C(190,122,90)); L(S,[(0,0),(.05,0),(.075,.06),(.05,.15),(.03,.19),(.035,.21),(0,.20)],6.43,y+.458,m-.14,C(226,220,208),.5); L(S,[(0,0),(.06,0),(.085,.05),(.06,.12),(.03,.13),(0,.125)],6.43,y+.818,a+.2,C(70,92,98),.3); vbook(S,6.43,y+.818,a+.55,.22,.26,.03,5,92); vbook(S,6.43,y+.848,a+.55,.2,.24,.022,2,88); B(S,6.30,6.50,y+.458,y+.60,m+.06,m+.36,C(176,154,124),.9,mat='linen',e=.012); B(S,6.30,6.50,y+.458,y+.60,m+.40,m+.70,C(176,154,124),.9,mat='linen',e=.012); frame_desk(S,6.42,y+1.498,b-.16)
    # armchair by the window
    chair_lounge(S,10.42,60.55,-38)
    # floor lamp
    lx,lz=10.62,59.72; L(S,[(0,0),(.14,0),(.145,.008),(.14,.018),(.012,.022),(0,.022)],lx,y,lz,BLACK,.45,.6); T(S,[(lx,y+.02,lz),(lx,y+1.48,lz),(lx-.22,y+1.60,lz+.18),(lx-.34,y+1.52,lz+.28)],.008,BLACK,.45,.6,.18); lampshade(S,lx-.34,y+1.30,lz+.28,.16,.10,.20,'living',lid=8,power=14)
    L(S,[(0,0),(.055,0),(.055,-.022),(0,-.022)],8.6,y+CH,61.9,WHITE,.4); S.add(F,'plain',tube([(8.6,y+CH-.02,61.9),(8.6,y+2.08,61.9)],.003,6),BLACK,.5); L(S,[(0,.26),(.03,.255),(.16,.16),(.25,.02),(.25,0),(.247,0),(.155,.155),(.028,.248),(0,.25)],8.6,y+1.84,61.9,C(226,214,196),.5,n=48); S.add(F,'emit',lathe([(0,-.05),(.03,-.04),(.045,0),(.03,.04),(0,.06)],20).move(8.6,y+1.97,61.9),(1,.9,.72),.4,0,8); S.lamp('living',(8.6,y+1.90,61.9),.08,24,'point',temp=2700)
    plant(S,F,10.72,y,64.5,'monstera',1.35,.20,2,C(224,218,208)); plant(S,F,6.62,y,64.60,'ficus',1.75,.18,6,C(92,96,92))
    curtains(S,F,'x',XE-.10,(60.2,64.2),y,C(196,188,174))
def frame_z(S,x,yy,z,out,w,h,cell,t=OAK):
    B(S,x-w/2,x+w/2,yy-h/2,yy+h/2,*sorted((z,z+out*.022)),t,mat='oak',e=.003); q=.018; o,u=((x+w/2-q,yy-h/2+q,z+out*.0235),(-(w-2*q),0,0)) if out<0 else ((x-w/2+q,yy-h/2+q,z+out*.0235),(w-2*q,0,0)); S.add(F,'plain',quad(np.array(o)-np.array([0,0,out*.0008]),u,(0,h-2*q,0)),C(248,247,243),.5)
    ps=.04; asp=(cell[2]-cell[0])/(cell[3]-cell[1]); iw,ih=w-2*q-2*ps,h-2*q-2*ps; iw=min(iw,ih*asp); ih=iw/asp; s=-1 if out<0 else 1; pic(S,F,(x-s*iw/2,yy-ih/2,z+out*.0245),(s*iw,0,0),(0,ih,0),cell,.2)
def frame_zn(S,x,yy,z,w,h,cell): frame_z(S,x,yy,z,1,w,h,cell)
def frame_desk(S,x,yy,z):
    m=box(-.008,.008,0,.19,-.07,.07,.003); S.add(F,'oak',m.rot('z',8).move(x,yy,z),WAL,.4); q=face4([(.0088,.014,.058),(.0088,.014,-.058),(.0088,.176,-.058),(.0088,.176,.058)],(1,0,0),[[0,.78],[.2,.78],[.2,1],[0,1]]); S.add(F,'print',q.rot('z',8).move(x,yy,z),(1,1,1),.15)
def mug(S,x,yy,z,t,rot=0,coffee=False,node=F):
    m=lathe([(0,0),(.034,0),(.040,.006),(.041,.085),(.0395,.088),(.038,.085),(.0365,.008),(0,.008)],30); h=tube(bend([(.040,.070,0),(.070,.066,0),(.068,.026,0),(.039,.020,0)],.02),.0052,10); S.add(node,'plain',[m.rot('y',rot).move(x,yy,z),h.rot('y',rot).move(x,yy,z)],t,.18)
    if coffee: S.add(node,'plain',cyl(.0375,.002,26,.0005).move(x,yy+.070,z),C(62,36,20),.08)
def chair_lounge(S,x,z,rot):
    t=C(150,108,80); ms=[('leather',cushion(.60,.12,.58,.04,.02,.012,31,11).rot('x',6).move(0,.39,.0),t),('leather',cushion(.60,.56,.12,.05,.02,seed=32,div=11).rot('x',-22).move(0,.66,-.33),t)]
    fr=[bend([(s*.335,.0,.34),(s*.335,.56,.24),(s*.335,.55,-.20),(s*.335,.0,-.42)],.07,8) for s in(-1,1)]; ms+=[('oak',tube(f,.016,12),WAL) for f in fr]+[('oak',tube([(-.335,.33,.285),(.335,.33,.285)],.014,10),WAL),('oak',tube([(-.335,.27,-.315),(.335,.27,-.315)],.014,10),WAL),('oak',tube([(-.335,.55,-.20),(-.30,.90,-.42),(.30,.90,-.42),(.335,.55,-.20)],.013,10),WAL)]
    for m,q,c_ in ms: S.add(F,m,q.rot('y',rot).move(x,y,z),c_,.5)
def chair(S,x,z,rot,seat=C(196,188,174)):
    """Dining chair: bent wood back, upholstered seat."""
    ms=[('linen',cushion(.45,.045,.43,.02,.010,seed=int(x*100)%50,div=8).move(0,.462,0),seat),('oak',rbox(.43,.022,.41,.01,1).move(0,.432,0),OAK)]
    for s in(-1,1): ms+=[('oak',tube([(s*.19,0,.205),(s*.185,.43,.175)],[.0125,.017],12),OAK),('oak',tube(bend([(s*.195,0,-.225),(s*.19,.43,-.185),(s*.20,.80,-.245)],.25,8),np.r_[np.linspace(.0125,.017,9),.013],12),OAK)]
    a=np.linspace(-1,1,13); G=np.array([[[.215*k,hh+.0*k,-.245-.02*(hh-.68)*5+.045*(k*k)-.045+.0] for k in a] for hh in(.66,.69,.75,.80,.82)]); th=.014; f=surf(G); f=f if f.n[:,2].sum()>0 else Mesh(f.p,-f.n,f.uv,f.f[:,::-1]); b=Mesh(f.p-[0,0,th],-f.n,f.uv,f.f[:,::-1]); e=tube(np.array([*G[0],*G[1:,-1],*G[-1][::-1][1:],*G[1:-1,0][::-1]])-[0,0,th/2],.0078,8,closed=True); ms+=[('oak',join(f,b,e),OAK)]
    for m,q,c_ in ms: S.add(F,m,q.rot('y',rot).move(x,y,z),c_,.5)
def kitchen(S):
    fr=C(226,226,218); gr=C(104,116,108); x0,xf=.36,.95; H=.89; N=F
    # west run z 59.39..64.97, base units
    units=[(59.39,59.99,'dr'),(59.99,60.59,'dr'),(60.59,61.19,'dr'),(61.19,61.79,'dish'),(61.79,62.59,'sink'),(62.59,63.19,'dr'),(63.19,63.79,'door'),(63.79,64.36,'door')]
    B(S,x0,xf-.02,y+.10,y+H-.02,59.39,64.97,gr,.45); B(S,x0,xf-.07,y,y+.10,59.39,64.97,C(54,58,56),.5)
    for a,b,k in units:
        g=.0015; hs=[.10,.36,.62,H-.012] if k=='dr' else [.10,H-.012]
        for h0,h1 in zip(hs,hs[1:]): B(S,xf-.02,xf,y+h0+g,y+h1-g,a+g,b-g,gr,.42,e=.0025); T(S,[(xf,y+h1-.05,(a+b)/2-.09),(xf+.028,y+h1-.05,(a+b)/2-.09),(xf+.028,y+h1-.05,(a+b)/2+.09),(xf,y+h1-.05,(a+b)/2+.09)],.0055,BRASS,.32,1,.01,8)
    # corner and south run
    B(S,.95,1.58,y+.10,y+H-.02,64.40,64.97,gr,.45); B(S,.95,1.58,y,y+.10,64.47,64.97,C(54,58,56),.5); B(S,.975,1.577,y+.102,y+H-.012,64.38,64.40,gr,.42,e=.0025); T(S,[(1.18,y+H-.06,64.38),(1.18,y+H-.06,64.352),(1.38,y+H-.06,64.352),(1.38,y+H-.06,64.38)],.0055,BRASS,.32,1,.01,8)
    # worktop with sink cutout (z 61.92..62.46, x .48..86)
    ht=y+H; top=.02; st=C(250,249,246); sx0,sx1,sz0,sz1=.47,.85,61.90,62.48
    for a in((x0,xf+.02,59.37,sz0),(x0,xf+.02,sz1,64.975),(x0,sx0,sz0,sz1),(sx1,xf+.02,sz0,sz1)): B(S,a[0],a[1],ht,ht+top,a[2],a[3],st,.25,mat='stone',e=.0025,div=(3,1,max(1,int((a[3]-a[2])*6))))
    B(S,xf+.02,1.58,ht,ht+top,64.36,64.975,st,.25,mat='stone',e=.0025,div=(4,1,4)); wt=ht+top
    ss=dict(r=.3,m=1); d=.19
    for o,u,v in(((sx0,ht-d,sz0),(0,0,sz1-sz0),(sx1-sx0,0,0)),((sx0,ht-d,sz0),(0,0,0),(0,0,0))):
        if np.linalg.norm(u): S.add(N,'plain',quad(o,u,v,4,4),C(190,191,190),.3,1)
    for o,u in(((sx0,ht-d,sz1),(0,0,sz0-sz1)),((sx1,ht-d,sz0),(0,0,sz1-sz0)),((sx0,ht-d,sz0),(sx1-sx0,0,0)),((sx1,ht-d,sz1),(sx0-sx1,0,0))): S.add(N,'plain',quad(o,u,(0,d+.001,0),3,3),C(190,191,190),.3,1)
    L(S,[(0,0),(.035,0),(.042,.003),(.045,.001)],.66,ht-d+.001,62.19,C(150,150,150),.3,1)
    fx,fz=.43,62.19; L(S,[(0,0),(.026,0),(.026,.006),(.019,.010),(.019,.11),(.0,.11)],fx,wt,fz,C(190,190,188),.25,1); T(S,[(fx,wt+.08,fz),(fx,wt+.33,fz),(fx+.20,wt+.33,fz),(fx+.20,wt+.24,fz)],.0105,C(190,190,188),.25,1,.095,14); T(S,[(fx,wt+.07,fz+.015),(fx,wt+.075,fz+.055),(fx+.01,wt+.12,fz+.075)],.0055,C(190,190,188),.25,1,.01,8); S.anchor('kitchen_tap',fx+.2,wt+.24,fz)
    # backsplash, induction hob, hood/wall units
    for a,b,h1 in((59.38,60.6,.60),(63.4,64.97,.60),(60.6,63.4,.115)): S.rect(N,'tile_wall',(XW+.009,wt,b),(0,0,a-b),(0,h1,0),(),C(250,250,248),.15)
    S.rect(N,'tile_wall',(1.58,wt,64.97),(-1.22,0,0),(0,.60,0),(),C(250,250,248),.15)
    B(S,.44,.90,wt,wt+.005,59.62,60.22,C(14,14,16),.07,e=.0015); S.add(N,'plain',[tube([(.67+dx+r_*math.cos(a),wt+.0052,59.92+dz+r_*math.sin(a)) for a in np.linspace(0,2*PI,40,endpoint=False)],.0008,4,closed=True) for dx,dz,r_ in((-.11,-.15,.075),(-.11,.15,.09),(.10,-.15,.09),(.10,.15,.065))],C(120,120,120),.4)
    for a,b in((59.39,59.99),(59.99,60.57),(63.43,64.20),(64.20,64.965)):
        B(S,x0,x0+.33,wt+.60,y+2.28,a,b,fr,.45); B(S,x0+.33,x0+.35,wt+.602,y+2.278,a+.0015,b-.0015,fr,.42,e=.0025); B(S,x0+.345,x0+.356,wt+.602,wt+.620,a+.1,b-.1,BRASS,.35,1,e=.002)
    B(S,x0,x0+.35,y+2.28,y+CH-.001,59.38,60.57,fr,.45,e=.002); B(S,x0,x0+.35,y+2.28,y+CH-.001,63.43,64.97,fr,.45,e=.002); S.add(N,'emit',[box(x0+.10,x0+.12,wt+.594,wt+.60,a+.05,b-.05,.001) for a,b in((59.39,60.57),(63.43,64.9))],(1,.9,.75),.4,0,12); S.lamp('kitchen',(x0+.11,wt+.585,59.98),(.03,1.05),5,temp=3000); S.lamp('kitchen',(x0+.11,wt+.585,64.2),(.03,1.4),5,temp=3000)
    # tall units x 1.60..3.40: fridge, oven tower, larder
    for i,(a,b) in enumerate(((1.60,2.20),(2.20,2.80),(2.80,3.40))):
        B(S,a,b,y+.10,y+2.28,64.40,64.97,fr,.45); cuts=[.10,.86,2.278] if i==0 else [.10,.72,1.32,1.78,2.278] if i==1 else [.10,2.278]
        for j,(h0,h1) in enumerate(zip(cuts,cuts[1:])):
            if i==1 and j in(1,2): continue
            B(S,a+.0015,b-.0015,y+h0+.0015,y+h1-.0015,64.38,64.40,fr,.42,e=.0025); hx=b-.05 if i!=2 else a+.05; hy=(h1-.30,h1-.06) if h0<.5 and h1<1 else (h0+.06,h0+.34) if h0>.5 else (.95,1.25); T(S,[(hx,y+hy[0],64.38),(hx,y+hy[0],64.352),(hx,y+hy[1],64.352),(hx,y+hy[1],64.38)],.0055,BRASS,.32,1,.01,8)
    B(S,1.60,3.40,y,y+.10,64.47,64.97,C(54,58,56),.5); B(S,1.60,3.40,y+2.28,y+CH-.001,64.38,64.97,fr,.45,e=.002)
    B(S,2.205,2.795,y+.724,y+1.316,64.372,64.40,C(20,20,22),.08,e=.003); T(S,[(2.27,y+1.19,64.372),(2.27,y+1.19,64.325),(2.73,y+1.19,64.325),(2.73,y+1.19,64.372)],.008,SATIN,.3,1,.015,10); S.add(N,'print',(lambda q,c:(setattr(q,'uv',np.array([[c[0],c[1]+.045],[c[0],c[3]-.045],[c[2],c[1]+.045],[c[2],c[3]-.045]])),q)[1])(quad((2.60,y+1.235,64.3715),(-.20,0,0),(0,.05,0)),CELL(1,2)),(1,1,1),.1,0,10); S.add(N,'plain',[cyl(.018,.016,22,.002,'z').move(x,y+1.26,64.366) for x in(2.30,2.70)],SATIN,.3,1)
    B(S,2.205,2.795,y+1.324,y+1.776,64.372,64.40,C(20,20,22),.08,e=.003); T(S,[(2.27,y+1.71,64.372),(2.27,y+1.71,64.325),(2.73,y+1.71,64.325),(2.73,y+1.71,64.372)],.008,SATIN,.3,1,.015,10)
    pic(S,N,(2.02,y+1.35,64.3795),(-.19,0,0),(0,.19,0),CELL(7,0),.6)
    # coffee machine on the south run, front faces north
    cx,cz=1.27,64.70; cm=C(44,45,48); M='plain'; cy=wt
    B(S,cx-.13,cx+.13,cy+.005,cy+.35,cz-.02,cz+.22,cm,.35,e=.022,seg=3); B(S,cx-.13,cx+.13,cy+.235,cy+.35,cz-.20,cz+.02,cm,.35,e=.022,seg=3); B(S,cx-.125,cx+.125,cy+.005,cy+.055,cz-.21,cz+.0,cm,.35,e=.012,seg=2); S.add(N,'plain',[box(cx-.105+i*.021,cx-.093+i*.021,cy+.0545,cy+.0585,cz-.195,cz-.045,.001) for i in range(11)],C(188,188,186),.3,1)
    B(S,cx-.045,cx+.045,cy+.155,cy+.240,cz-.155,cz-.085,C(60,61,64),.3,e=.010,seg=2); S.add(N,'plain',[cyl(.006,.03,14,.002).move(cx+s*.016,cy+.150,cz-.12) for s in(-1,1)],CHROME,.15,1); c=CELL(0,2); pic(S,N,(cx+.085,cy+.262,cz-.2005),(-.17,0,0),(0,.07,0),(c[0],c[1]+.03,c[2],c[3]-.03),.1,(1,1,1),10); T(S,[(cx+.115,cy+.23,cz-.16),(cx+.118,cy+.18,cz-.165),(cx+.118,cy+.11,cz-.175)],.0055,CHROME,.15,1,.01,8)
    S.add(N,'glass',box(cx-.10,cx+.10,cy+.345,cy+.40,cz+.03,cz+.19,.008),(1,1,1),.05); S.add(N,'plain',box(cx-.095,cx+.095,cy+.35,cy+.375,cz+.035,cz+.185,.006,1,(6,1,5)),C(66,38,22),.6); S.anchor('coffee',cx,cy+.30,cz-.20,0,stand=[cx+.05,y,64.02],cup=[cx,cy+.0585,cz-.12]); mug(S,cx,cy+.0585,cz-.12,C(236,232,224),-120,node='MUG'); S.node('MUG').pivot=np.array([cx,cy+.0585,cz-.12]); 
    for i,(mx,mz) in enumerate(((1.02,64.80),(.97,64.70),(1.50,64.86))): mug(S,mx,wt,mz,[C(92,110,104),C(206,190,170),C(236,232,224)][i],60*i)
    # worktop things
    kettle(S,.62,wt,63.95); S.add(N,'oak',rbox(.018,.34,.26,.008,2).rot('z',9).move(.415,wt+.172,63.35-.0),WAL,.5); S.add(N,'oak',rbox(.016,.27,.20,.008,2).rot('z',11).move(.445,wt+.136,63.30),OAK,.5)
    kb=.50; S.add(N,'oak',rbox(.10,.22,.13,.008,1).rot('z',12).move(.50,wt+.118,60.42),WAL,.5); S.add(N,'plain',[rbox(.022,.085,.014,.005,1).rot('z',12).move(.475+.0+i%2*.035,wt+.258-(i%2)*.008,60.375+i*.022) for i in range(5)],BLACK,.4)
    L(S,[(0,0),(.05,0),(.055,.008),(.055,.14),(.048,.14),(.046,.01),(0,.01)],.47,wt,59.50,C(214,206,194),.4)
    for i,a in enumerate((8,-10,16,-4)): T(S,[(.47+.01*i-.015,wt+.02,59.50),(.47+math.sin(math.radians(a))*.26,wt+.30,59.50+.03*(i-1.5))],.005,OAK,.6,0,0,8,'oak'); S.add(N,'oak',rbox(.045,.06,.007,.0034,2).rot('y',90).move(.47+math.sin(math.radians(a))*.28,wt+.32,59.50+.032*(i-1.5)),OAK,.6)
    L(S,[(0,0),(.06,0),(.10,.03),(.15,.075),(.156,.082),(.15,.084),(.095,.038),(.05,.012),(0,.012)],.62,wt,61.15,C(232,226,214),.35)
    for i,(dx,dz,h,t_,r_) in enumerate(((-.05,.02,.055,C(186,40,34),.040),(.045,.04,.055,C(196,64,36),.038),(0,-.05,.055,C(206,150,40),.039),(.01,.01,.115,C(110,150,50),.037))): S.add(N,'plain',lathe([(0,-.030),(.014,-.036),(.032,-.026),(.039,0),(.034,.024),(.016,.034),(0,.027)],22).scale(r_/.039).move(.62+dx,wt+h,61.15+dz),t_,.3)
    for i in range(5): L(S,[(0,0),(.020,0),(.022,.004),(.022,.062),(.017,.068),(.017,.07),(0,.07)],.445,wt,60.78+i*.052,[C(150,60,34),C(196,160,66),C(96,110,58),C(88,58,40),C(206,196,176)][i],.3); S.add(N,'plain',cyl(.018,.016,18,.002).move(.445,wt+.078,60.78+i*.052),C(60,60,62),.4)
    plant(S,N,.47,y+1.05+.0,62.9,'ficus',.20,.055,12,C(232,228,218)) if False else plant(S,N,.47,wt,62.85,'ficus',.20,.055,12,C(190,122,90)); plant(S,N,.47,wt,63.02,'olive',.20,.050,13,C(232,228,218))
    b=cushion(.055,.085,.10,.02,.004,div=4).move(.44,wt+.045,62.62); S.add(N,'plain',lathe([(0,0),(.028,0),(.03,.004),(.03,.11),(.012,.13),(.012,.145),(0,.145)],20).move(.42,wt,62.60),C(90,120,112),.2); T(S,[(.42,wt+.145,62.60),(.42,wt+.175,62.60),(.46,wt+.170,62.60)],.005,BLACK,.3,0,.01,8)
    S.add(N,'linen',drape(.40,.42,4,.010,8,ny=10,top=.8).rot('y',0).move(xf+.040,y+.845,61.29),C(206,214,208),.9) # towel on the dishwasher bar
    # cereal, milk, bread on the table
    tx,tz=2.72,60.72; table(S,tx,tz)
    for px,pz,r_ in((1.96,60.35,90),(1.96,61.08,86),(3.46,60.33,-92),(3.50,61.12,-83)): chair(S,px,pz,r_)
    ty=y+.745; L(S,[(0,0),(.045,0),(.09,.03),(.125,.05),(.128,.055),(.12,.055),(.085,.038),(.04,.01),(0,.01)],tx+.02,ty,tz+.05,C(74,98,104),.25); S.add(N,'plain',[lathe([(0,-.030),(.02,-.034),(.036,-.01),(.037,.012),(.02,.032),(0,.028)],20).move(tx+.02+dx,ty+.06,tz+.05+dz) for dx,dz in((-.045,0),(.03,.035),(.025,-.04))],C(226,128,36),.45)
    boxp(S,tx+.18,ty,tz-.42,.07,.25,.17,CELL(3,2),12); boxp(S,tx+.28,ty,tz-.22,.07,.20,.07,CELL(4,2),-20); S.add(N,'linen',rbox(.33,.003,.44,.001).move(tx-.27,ty+.002,tz+.30),C(170,160,140),.95); L(S,[(0,0),(.05,0),(.08,.018),(.105,.022),(.106,.025),(.075,.022),(.045,.006),(0,.006)],tx-.27,ty+.003,tz+.30,C(240,238,232),.2); mug(S,tx-.16,ty,tz+.52,C(92,110,104),20)
    for z_ in(tz-.38,tz+.38): S.add(N,'plain',tube([(tx,y+CH,z_),(tx,y+1.86,z_)],.0025,6),BLACK,.5); L(S,[(0,.19),(.022,.185),(.035,.13),(.10,.06),(.13,0),(.127,0),(.095,.057),(.030,.125),(0,.18)],tx,y+1.68,z_,C(36,62,60),.35,n=40); S.add(N,'emit',lathe([(0,-.03),(.028,-.02),(.034,.01),(.02,.05),(0,.06)],18).move(tx,y+1.73,z_),(1,.9,.72),.4,0,12); S.lamp('kitchen',(tx,y+1.70,z_),.06,11,'spotdown',temp=2700)
    for zc in(62.3,63.6): L(S,[(0,-.001),(.055,-.001),(.06,-.006),(.045,-.008),(.042,-.002)],1.55,y+CH,zc,WHITE,.4); S.add(N,'emit',lathe([(0,-.002),(.042,-.0021)],24).scale(1,1,1).move(1.55,y+CH-.001,zc),(1,.92,.78),.4,0,12); S.lamp('kitchen',(1.55,y+CH-.02,zc),.08,9,'spotdown',temp=3000)
    frame_z(S,4.0-.02,y+1.55,64.978,-1,.40,.52,(.5,1-.25,.75,1)) if False else None; e=ROOMS['kitchen'][1]; 
    m=Scene(); frame_z(m,0,0,0,1,.60,.60,(.25,.75,.5,1)) ; 
    for mat,l in m.nodes[F].parts.items():
        for q in l: S.node(F).parts.setdefault(mat,[]).append(q.rot('y',-90).move(e-.001,y+1.52,60.45))
def boxp(S,x,yy,z,d,h,w,cell,rot):
    S.add(F,'plain',rbox(w,h,d,.0015).rot('y',rot).move(x,yy+h/2,z),C(238,232,216),.6)
    for s in(1,-1): q=quad((-w/2,0,d/2+.0006),(w,0,0),(0,h,0)); a,b,c,e=cell; q.uv=np.array([[a,b],[a,e],[c,b],[c,e]]); S.add(F,'print',q.rot('y',rot+(0 if s>0 else 180)).move(x,yy,z),(1,1,1),.45)
def table(S,x,z,w=.88,l=1.75):
    h=.745; B(S,x-w/2,x+w/2,y+h-.030,y+h,z-l/2,z+l/2,OAK,.4,mat='oak',e=.008,seg=2,grain=2,div=(4,1,8))
    for sx in(-1,1):
        for sz in(-1,1): S.add(F,'oak',tube([(x+sx*(w/2-.05),y,z+sz*(l/2-.10)),(x+sx*(w/2-.10),y+h-.03,z+sz*(l/2-.17))],[.016,.027],16),OAK,.4)
        B(S,x+sx*(w/2-.13)-.011,x+sx*(w/2-.13)+.011,y+h-.10,y+h-.03,z-l/2+.17,z+l/2-.17,OAK,mat='oak',grain=2)
def kettle(S,x,yy,z):
    L(S,[(0,0),(.075,0),(.08,.005),(.08,.02),(.076,.022),(.072,.05),(.062,.15),(.056,.19),(.03,.205),(0,.207)],x,yy,z,C(214,210,202),.3,0,36); L(S,[(0,.205),(.012,.206),(.014,.222),(0,.226)],x,yy,z,BLACK,.4); T(S,[(x,yy+.178,z-.055),(x,yy+.19,z-.115),(x,yy+.07,z-.115),(x,yy+.05,z-.07)],.009,BLACK,.45,0,.035,10); T(S,[(x,yy+.09,z+.06),(x,yy+.13,z+.10),(x,yy+.17,z+.115)],[.013]*13 if False else .010,C(214,210,202),.3,0,.03,10)
def bathroom(S):
    x0,x1,z0,z1=ROOMS['bath']; ce=C(246,246,244)
    # vanity on the west wall, mirror cabinet, basin
    vz0,vz1=56.55,57.55; B(S,x0+.002,x0+.46,y+.40,y+.80,vz0,vz1,OAK,mat='oak',e=.004,grain=2); B(S,x0+.455,x0+.475,y+.402,y+.598,vz0+.002,vz1-.002,OAK,mat='oak',e=.003,grain=2); B(S,x0+.455,x0+.475,y+.602,y+.798,vz0+.002,vz1-.002,OAK,mat='oak',e=.003,grain=2)
    for h in(.585,.785): B(S,x0+.47,x0+.482,y+h-.006,y+h+.004,vz0+.3,vz1-.3,BLACK,.4,.5)
    B(S,x0+.002,x0+.48,y+.80,y+.82,vz0-.01,vz1+.01,C(250,249,246),mat='stone',e=.003,div=(4,1,8)); bz=57.05
    L(S,[(0,.018),(.06,.02),(.14,.04),(.185,.09),(.195,.125),(.20,.128),(.205,.122),(.195,.08),(.15,.02),(.12,0),(0,0)],x0+.25,y+.82,bz,ce,.12,n=48); m=S.nodes[F].parts['plain'][-1]; c=np.array([x0+.25,0,bz]); m.p=(m.p-c)*[.92,1,1.2]+c
    L(S,[(0,0),(.02,0),(.022,.003),(0,.004)],x0+.25,y+.839,bz,CHROME,.2,1); T(S,[(x0+.035,y+1.06,bz),(x0+.17,y+1.06,bz),(x0+.17,y+1.035,bz)],.0105,CHROME,.15,1,.02,14); S.add(F,'plain',[cyl(.028,.006,26,.002,'x').move(x0+.006,y+1.06,bz),cyl(.022,.03,24,.003,'x').move(x0+.016,y+1.06,bz+.11),rbox(.012,.010,.07,.004,2).move(x0+.036,y+1.065,bz+.13)],CHROME,.15,1); S.anchor('basin',x0+.25,y+.95,bz,-math.pi/2,stand=[x0+.80,y,bz])
    B(S,x0+.002,x0+.13,y+1.22,y+1.96,vz0,vz1,C(240,240,238),.4); S.add(F,'mirror',quad((x0+.1315,y+1.222,vz1-.002),(0,0,-(vz1-vz0-.004)),(0,.736,0)),(1,1,1),.02); B(S,x0+.12,x0+.155,y+1.965,y+1.985,vz0+.05,vz1-.05,SATIN,.3,1); S.add(F,'emit',box(x0+.125,x0+.150,y+1.958,y+1.966,vz0+.06,vz1-.06,.002),(1,.95,.86),.4,0,13); S.lamp('bath',(x0+.17,y+1.94,bz),(.03,.9),11,temp=3200)
    # small things on the vanity
    gx=x0+.13; S.add(F,'glass',lathe([(.026,0),(.030,.004),(.032,.095),(.0305,.095),(.028,.008),(0,.008)],22).move(gx,y+.82,56.72),(1,1,1),.05); T(S,[(gx,y+.83,56.72),(gx+.025,y+1.0,56.735)],.0035,C(70,140,170),.4,0,0); T(S,[(gx,y+.83,56.725),(gx-.02,y+1.0,56.70)],.0035,C(226,120,90),.4,0,0); S.add(F,'plain',[rbox(.012,.022,.009,.002).move(gx+.027,y+1.0,56.735),rbox(.012,.022,.009,.002).move(gx-.022,y+1.0,56.70)],C(250,250,250),.6)
    L(S,[(0,0),(.032,0),(.034,.004),(.034,.10),(.014,.118),(.012,.135),(0,.135)],x0+.14,y+.82,57.42,C(66,92,90),.25); T(S,[(x0+.14,y+.95,57.42),(x0+.14,y+.985,57.42),(x0+.185,y+.982,57.42)],.0045,CHROME,.2,1,.01,8); L(S,[(0,0),(.026,0),(.026,.05),(.016,.05),(0,.052)],x0+.16,y+.82,56.84,C(238,236,230),.3)
    # wall-hung toilet on the west wall, z 55.95
    tz=55.92; w_=.145; S.rect(F,'tile_wall',(x0+w_,y,56.42),(0,0,z0-56.42),(0,1.16,0),(),(1,1,1),.15); S.rect(F,'tile_wall',(x0,y+1.16,z0),(0,0,56.42-z0),(w_,0,0),(),(1,1,1),.15); S.rect(F,'tile_wall',(x0,y,56.42),(w_,0,0),(0,1.16,0),(),(1,1,1),.15); tx=x0+.145
    s=np.linspace(0,1,13); a=np.linspace(0,2*PI,33); G=[]
    for t in s:
        k=.42+.58*math.sin(t*PI/2)**.7; hw=.185*k; ln=.52*(.55+.45*t**.6); yy=.16+.245*t; G.append(np.stack([np.clip(ln*.5+ln*.5*np.cos(a),0,None)*1.0,np.full(33,yy),hw*np.sign(np.sin(a))*np.abs(np.sin(a))**.8],1))
    m=surf(np.array(G)); m=m if ((m.p-m.p.mean(0))*m.n).sum()>0 else Mesh(m.p,-m.n,m.uv,m.f[:,::-1]); S.add(F,'plain',m.move(tx,y,tz),ce,.1)
    def oval(r,h0,h1,ln=.53): n=40; b=np.linspace(0,2*PI,n,endpoint=False); return extrude([((ln*.5)*(1+np.cos(q))*r+ln*(1-r)*.5,.19*r*np.sign(np.sin(q))*abs(np.sin(q))**.8) for q in b],h1-h0,.008).move(0,h0,0)
    S.add(F,'plain',[oval(1.0,.406,.424).move(tx,y,tz),oval(.99,.427,.450).move(tx,y,tz)],C(250,250,248),.15); B(S,tx,tx+.012,y+.94,y+1.10,tz-.12,tz+.12,C(240,240,238),.2,e=.005); S.add(F,'plain',[box(tx+.011,tx+.015,y+.965,y+1.075,tz-.10+i*.105,tz-.005+i*.105,.003) for i in range(2)],C(250,250,250),.2)
    T(S,[(x0+.15,y+.72,56.36),(x0+.23,y+.72,56.36),(x0+.23,y+.72,56.22)],.006,CHROME,.2,1,.01,8); S.add(F,'plain',cyl(.052,.10,26,.006,'z').move(x0+.23,y+.715,56.28),C(250,250,248),.95)
    # shower: NE corner, x 5.35..6.63, z 55.35..56.55
    sx0,sz1=5.35,56.50; B(S,sx0,x1-.002,y+.0005,y+.022,z0+.002,sz1,C(236,236,234),.35,e=.006,div=(5,1,5)); B(S,sx0,sx0+.010,y+.022,y+2.02,z0+.003,sz1-.0,(1,1,1),.03,mat='glass',e=.002); T(S,[(sx0+.005,y+2.03,z0),(sx0+.005,y+2.03,sz1)],.010,CHROME,.2,1,0); T(S,[(sx0+.005,y+2.03,sz1-.02),(x1,y+2.03,sz1-.02)],.010,CHROME,.2,1,0); B(S,sx0+.55,x1-.005,y+.022,y+.030,z0+.55,z0+.63,SATIN,.3,1)
    rx,rz=6.05,z0+.02; T(S,[(rx,y+1.05,rz+.04),(rx,y+2.12,rz+.04),(rx,y+2.12,rz+.38),(rx,y+2.08,rz+.38)],.011,CHROME,.15,1,.05,14); S.add(F,'plain',[cyl(.12,.010,44,.004).move(rx,y+2.075,rz+.38),box(rx-.14,rx+.14,y+1.05,y+1.095,rz+.005,rz+.06,.02,3),cyl(.024,.04,24,.004,'x').move(rx-.155,y+1.0725,rz+.033),cyl(.024,.04,24,.004,'x').move(rx+.155,y+1.0725,rz+.033)],CHROME,.15,1); T(S,[(rx+.06,y+1.05,rz+.04),(rx+.10,y+.62,rz+.07),(rx+.22,y+.70,rz+.08),(rx+.20,y+1.55,rz+.06)],.0065,C(190,190,190),.3,.8,.12,10); S.add(F,'plain',[cyl(.05,.016,30,.006,'z').rot('x',18).move(rx+.20,y+1.62,rz+.09),tube([(rx+.20,y+1.61,rz+.075),(rx+.20,y+1.46,rz+.045)],.011,12)],CHROME,.15,1)
    B(S,6.38,x1-.003,y+1.15,y+1.165,z0+.003,z0+.20,C(250,249,246),mat='stone',e=.002)
    for i,c_ in enumerate((C(70,110,120),C(226,206,170),C(190,90,80))): L(S,[(0,0),(.024,0),(.026,.005),(.026,.14+.02*i),(.011,.155+.02*i),(.011,.175+.02*i),(0,.175+.02*i)],6.42+i*.062,y+1.165,z0+.10,c_,.25)
    # towel radiator on the east wall with towels
    hx=x1-.05; hz0,hz1=56.80,57.30; T(S,[(hx,y+.55,hz0),(hx,y+1.75,hz0)],.016,WHITE,.3,0,0); T(S,[(hx,y+.55,hz1),(hx,y+1.75,hz1)],.016,WHITE,.3,0,0)
    for i in range(15):
        if i in(5,10): continue
        T(S,[(hx,y+.60+i*.078,hz0),(hx,y+.60+i*.078,hz1)],.011,WHITE,.3,0,0)
    for h,l_,c_,sd in((1.69,.52,C(92,122,120),3),(1.13,.40,C(238,234,226),4)):
        q=drape(.38,l_,3,.007,sd,ny=12,top=.9); q2=drape(.38,l_*.7,3,.007,sd+5,ny=10,top=.9); cap=[np.stack([np.full(25,0)+.027*math.cos(a),np.full(25,.027*math.sin(a)),np.linspace(0,.38,25)],1) for a in np.linspace(0,PI,7)]; S.add(F,'knit',[q.move(hx-.027,y+h,hz0+.06),q2.move(hx+.027,y+h,hz0+.06),surf(np.array(cap)).move(hx,y+h,hz0+.06)],c_,.95)
    # washing machine/dryer tower niche is in the cellar; bath mat, bin, ceiling lights
    S.add(F,'rug',rbox(.50,.016,.78,.008,2,(8,1,12)).move(5.02,y+.010,56.95),C(232,230,224),.95); L(S,[(0,0),(.09,0),(.095,.008),(.10,.24),(.095,.25),(0,.256)],x0+.62,y,56.42,C(206,204,198),.35)
    for lx,lz in((4.9,56.3),(4.9,57.3),(5.95,55.95)): L(S,[(0,-.001),(.05,-.001),(.055,-.006),(.042,-.008),(.040,-.002)],lx,y+CH-.02,lz,WHITE,.4); S.add(F,'emit',lathe([(0,-.0025),(.040,-.0026)],24).move(lx,y+CH-.02,lz),(1,.94,.82),.4,0,13); S.lamp('bath',(lx,y+CH-.04,lz),.08,10,'spotdown',temp=3000)
    S.add(F,'plain',rbox(.18,.18,.008,.01,1).rot('x',90).move(5.95,y+CH-.024,57.4),C(244,244,242),.4)
def office(S):
    x0,x1,z0,z1=ROOMS['office']; 
    # desk below the window
    B(S,.52,1.24,y+.715,y+.74,56.35,58.05,OAK,mat='oak',e=.005,seg=1,grain=2,div=(3,1,8))
    for z in(56.50,57.90): T(S,[(.60,y,z),(.60,y+.70,z),(1.16,y+.70,z),(1.16,y,z)],.014,BLACK,.5,.5,.02,10)
    dt=y+.74; mx,mz=.72,57.05; S.add(F,'plain',rbox(.022,.36,.62,.008,2).rot('z',-3).move(mx,dt+.335,mz),C(36,37,40),.4); q=quad((mx+.0125,dt+.165,mz+.30),(0,0,-.60),(0,.34,0)); a,b,c,d=CELL(6,0); q.uv=np.array([[a,b],[a,d],[c,b],[c,d]]); S.add('MONITOR','print',q.move(-mx,-dt-.335,0).rot('z',-3).move(mx,dt+.335,0),(1,1,1),.15,0,10); S.node('MONITOR').pivot=np.array([mx,dt,mz]); T(S,[(mx-.02,dt+.30,mz),(mx-.05,dt+.12,mz),(mx-.03,dt+.01,mz)],.014,C(150,152,154),.35,1,.05); S.add(F,'plain',rbox(.20,.010,.24,.004,2).move(mx-.02,dt+.005,mz),C(150,152,154),.35,1)
    S.add(F,'plain',rbox(.13,.014,.42,.005,2).move(1.02,dt+.008,mz),C(232,232,230),.5); S.add(F,'plain',[rbox(.0155,.006,.0155 if not(j==4 and 4<i<10) else .0155,.002).move(.972+j*.0235,dt+.0165,mz-.19+i*.0235+(j%2)*.004) for j in range(5) for i in range(17)],C(250,250,249),.5); S.add(F,'plain',cushion(.10,.034,.06,.014,.006,div=5).move(1.02,dt+.018,mz-.31),C(40,41,44),.35)
    vbook(S,.82,dt,57.72,.17,.24,.02,1,8); vbook(S,.82,dt+.02,57.72,.15,.21,.012,7,-3); L(S,[(0,0),(.035,0),(.038,.004),(.038,.095),(.034,.095),(.032,.01),(0,.01)],.72,dt,56.52,C(66,92,98),.35); 
    for i in range(5): T(S,[(.72,dt+.02,56.52),(.72+.022*math.sin(i*1.4),dt+.16,56.52+.022*math.cos(i*1.4))],.0035,[C(206,150,40),C(40,60,90),C(190,60,50),BLACK,C(90,130,90)][i],.5,0,0,6)
    mug(S,1.06,dt,57.48,C(206,190,170),30)
    lx,lz=.66,57.88; L(S,[(0,0),(.075,0),(.078,.006),(.07,.014),(0,.016)],lx,dt,lz,C(44,46,50),.4); T(S,[(lx,dt+.01,lz),(lx-.05,dt+.24,lz-.02),(lx+.17,dt+.42,lz-.16)],.006,C(44,46,50),.4,.3,.02); S.add(F,'plain',lathe([(0,.07),(.02,.065),(.055,0),(.053,0),(.018,.06),(0,.064)],26).rot('z',-20).move(lx+.19,dt+.37,lz-.175),C(44,46,50),.4); S.add(F,'emit',lathe([(0,.012),(.045,.008)],20).scale(1,-1,1).rot('z',-20).move(lx+.19,dt+.385,lz-.175),(1,.9,.74),.4,0,14); S.lamp('office',(lx+.19,dt+.36,lz-.175),.06,5,'spotdown',temp=2900)
    # task chair
    cx,cz,ro=1.72,57.15,-76; ms=[]
    for i in range(5): a=i*1.2566; ms+=[('plain',tube([(0,.085,0),(.28*math.sin(a),.062,.28*math.cos(a))],[.022,.014],10),BLACK),('plain',cyl(.027,.045,20,.006,'x').rot('y',math.degrees(a)).move(.29*math.sin(a),.027,.29*math.cos(a)),C(40,40,42))]
    ms+=[('plain',cyl(.026,.34,20,.003).move(0,.25,0),C(150,150,152)),('knit',cushion(.50,.075,.48,.032,.014,.008,41,10).move(0,.47,0),C(88,96,100)),('knit',cushion(.44,.52,.055,.025,.012,seed=42,div=10).rot('x',-9).move(0,.84,-.245),C(88,96,100)),('plain',tube(bend([(0,.42,-.08),(0,.42,-.28),(0,.72,-.285)],.06),.017,12),BLACK)]
    for s in(-1,1): ms+=[('plain',tube(bend([(s*.20,.43,.02),(s*.285,.45,.02),(s*.285,.66,.02)],.03),.012,10),BLACK),('plain',rbox(.065,.022,.25,.01,2).move(s*.285,.675,.03),C(40,40,42))]
    for m_,q,c_ in ms: S.add(F,m_,q.rot('y',ro+180+0).move(cx,y,cz),c_,.45)
    # day bed along the east wall, shelf on the north wall
    bx=x1-.45; B(S,x1-.88,x1-.02,y+.14,y+.26,z0+.04,z0+2.04,OAK,mat='oak',e=.006,grain=2); S.add(F,'linen',cushion(.84,.17,1.96,.045,.015,.006,51,16).move(x1-.45,y+.345,z0+1.04),C(150,158,150),.9)
    for x in(x1-.82,x1-.08):
        for z in(z0+.14,z0+1.94): S.add(F,'oak',lathe([(0,0),(.016,0),(.022,.14),(0,.14)],12).move(x,y,z),OAK,.4)
    for k,(z_,c_,m_) in enumerate(((z0+.32,C(232,226,214),'knit'),(z0+.80,C(176,108,74),'linen'),(z0+1.28,C(232,226,214),'linen'))): S.add(F,m_,pillow(.46,.16,.46,60+k).rot('x',-72).rot('y',-90+4*k).move(x1-.17,y+.63,z_),c_,.9)
    for h,l_ in((1.35,1.5),(1.70,1.5)): B(S,.75,.75+l_,y+h,y+h+.022,z0+.002,z0+.23,OAK,mat='oak',e=.003,grain=0)
    tmp=Scene(); books(tmp,F,0,0,0,.86,.19,21); 
    for dy,ox,src in((1.372,.80,21),(1.722,1.15,22)):
        tmp=Scene(); books(tmp,F,0,0,0,.72,.19,src)
        for mat,l in tmp.nodes[F].parts.items():
            for q in l: S.node(F).parts.setdefault(mat,[]).append(q.rot('y',-90).move(ox+.72,y+dy,z0+.115))
    plant(S,F,1.95,y+1.372,z0+.12,'olive',.22,.055,16,C(232,228,218)); L(S,[(0,0),(.05,0),(.06,.05),(.03,.13),(.02,.15),(.022,.16),(0,.155)],.90,y+1.722,z0+.12,C(190,122,90),.6); B(S,1.95,2.18,y+1.722,y+1.86,z0+.03,z0+.21,C(176,154,124),.9,mat='linen',e=.012)
    frame_z(S,1.35,y+1.60,z1-.002,-1,.50,.66,(.75,.75,1,1)); frame_z(S,2.05,y+1.55,z1-.002,-1,.66,.50,(0,1-.25*.8,.25,1)); B(S,.9,2.6,y+.001,y+.012,56.3,58.2,C(168,172,166),.95,mat='rug',e=.004,div=(8,1,8)); plant(S,F,.68,y,58.85,'monstera',.95,.15,18,C(232,228,218)); plant(S,F,2.35,y,z0+.28,'snake',.72,.12,19,C(206,196,182))
    L(S,[(0,0),(.055,0),(.055,-.022),(0,-.022)],2.1,y+CH,57.2,WHITE,.4); S.add(F,'plain',tube([(2.1,y+CH,57.2),(2.1,y+2.1,57.2)],.003,6),BLACK,.5); lampshade(S,2.1,y+1.90,57.2,.20,.20,.20,'office',lid=14,power=20)
def hall(S):
    # wardrobe rail with coats in the niche on the west side, bench, mirror, console
    x0=4.60; a,b=63.55,64.72; S.add(F,'oak',quad((x0+.004,y+.45,b),(0,0,a-b),(0,1.50,0)),OAK,.45) if False else B(S,x0+.001,x0+.018,y+.45,y+1.96,a,b,OAK,mat='oak',e=.003,grain=1); [B(S,x0+.0185,x0+.0195,y+.45,y+1.96,a+i*.117-.0015,a+i*.117+.0015,C(60,50,42),.8,e=.0004) for i in range(1,10)]
    B(S,x0+.002,x0+.26,y+1.96,y+1.985,a-.02,b+.02,OAK,mat='oak',e=.004,grain=2); T(S,[(x0+.16,y+1.90,a+.02),(x0+.16,y+1.90,b-.02)],.011,BLACK,.45,.6,0); [T(S,[(x0+.16,y+1.97,z),(x0+.16,y+1.90,z)],.007,BLACK,.45,.6,0) for z in(a+.1,b-.1)]
    for j,(k,t,m) in enumerate((('coat',C(84,92,96),'knit'),('jacket',C(190,152,64),'linen'),('jacket',C(44,54,70),'linen'),('coat',C(176,160,138),'knit'))):
        tmp=Scene(); garment(tmp,0,0,0,k,t,m,70+j)
        for mat,l in tmp.nodes[F].parts.items():
            for q in l: q.p[:,0]*=.72; S.node(F).parts.setdefault(mat,[]).append(q.rot('y',0).move(x0+.175,y+1.935,a+.22+j*.20))
    B(S,x0+.002,x0+.36,y+.40,y+.44,a,b,OAK,mat='oak',e=.005,grain=2); B(S,x0+.002,x0+.34,y+.08,y+.10,a+.02,b-.02,OAK,mat='oak',e=.003,grain=2); [B(S,x0+.03,x0+.33,y,y+.40,z,z+.022,OAK,mat='oak',e=.003,grain=1) for z in(a+.01,b-.032)]
    S.add(F,'linen',cushion(.34,.045,.60,.02,.008,seed=71,div=8).move(x0+.18,y+.463,a+.34),C(150,158,150),.9)
    for i,(z,t) in enumerate(((a+.14,C(236,236,234)),(a+.27,C(236,236,234)),(a+.48,C(52,62,82)),(a+.61,C(52,62,82)),(a+.84,C(126,84,58)),(a+.97,C(126,84,58)))): shoe(S,x0+.18,y+.10,z,90+rg.uniform(-4,4),t,C(232,230,224) if i<4 else C(50,38,30))
    shoe(S,5.02,y,63.30,64,C(120,60,52)); shoe(S,5.06,y,63.17,78,C(120,60,52))
    # console and mirror on the north wall of the hall end
    zc=58.05; B(S,4.10,4.72,y+.78,y+.80,zc+.002,zc+.22,OAK,mat='oak',e=.003,grain=0); [T(S,[(x,y+.78,zc+.03),(x,y+.62,zc+.006)],.006,BRASS,.3,1,0) for x in(4.2,4.62)]; L(S,[(0,0),(.05,0),(.08,.03),(.085,.035),(.075,.032),(.045,.008),(0,.008)],4.32,y+.80,zc+.12,C(66,92,98),.3); S.add(F,'plain',[rbox(.05,.006,.022,.003).rot('y',30).move(4.32,y+.815,zc+.12),tube([(4.33+.014*math.cos(t),y+.817,zc+.13+.014*math.sin(t)) for t in np.linspace(0,2*PI,16,endpoint=False)],.0015,5,closed=True)],SATIN,.3,1); S.anchor('keys',4.32,y+.82,zc+.12)
    S.add(F,'rug',rbox(.80,.014,.50,.006,1,(8,1,5)).move(5.40,y+.008,64.62),C(96,90,82),.95); B(S,4.95,5.75,y+.001,y+.011,60.0,62.9,C(160,150,136),.95,mat='rug',e=.004,div=(4,1,14))
    frame_x(S,6.13,y+1.55,60.25,-1,.50,.66,(.75,.75,1,1)); frame_x(S,4.60,y+1.55,60.30,1,.62,.62,(0,.80,.20,1.0))
    for lx,lz in((5.36,60.2),(5.36,62.3),(5.36,64.2),(5.35,58.65)): L(S,[(0,-.001),(.05,-.001),(.055,-.006),(.042,-.008),(.040,-.002)],lx,y+CH,lz,WHITE,.4); S.add(F,'emit',lathe([(0,-.0025),(.040,-.0026)],24).move(lx,y+CH-.001,lz),(1,.92,.78),.4,0,16); S.lamp('hall',(lx,y+CH-.02,lz),.08,9,'spotdown',temp=2900)
def frame_x(S,x,yy,z,out,w,h,cell):
    tmp=Scene(); frame_z(tmp,0,0,0,1,w,h,cell)
    for mat,l in tmp.nodes[F].parts.items():
        for q in l: S.node(F).parts.setdefault(mat,[]).append(q.rot('y',90 if out>0 else -90).move(x,yy,z))
def balcony(S):
    E='BALC'; by=y-.02
    for cx,cz,ro in((12.25,60.5,20),(12.30,61.9,160)):
        ms=[('plain',tube(bend([(s*.24,.0,.22),(s*.24,.44,.22),(s*.24,.44,-.20),(s*.24,.86,-.30)],.05),.010,10),ANTH) for s in(-1,1)]+[('plain',tube(bend([(s*.24,.43,-.18),(s*.24,.0,-.26)],.02),.010,10),ANTH) for s in(-1,1)]+[('oak',rbox(.47,.016,.052,.004).move(0,.452,-.17+i*.064),OAK) for i in range(6)]+[('oak',rbox(.47,.060,.014,.004).rot('x',-13).move(0,.62+i*.085,-.245-i*.02),OAK) for i in range(3)]
        for m,q,c_ in ms: S.add(E,m,q.rot('y',ro).move(cx,by,cz),c_,.45,.3 if m=='plain' else 0)
    L(S,[(0,.70),(.30,.70),(.305,.707),(.305,.716),(.30,.72),(0,.72)],12.38,by,61.2,ANTH,.4,.3,44,node=E); T(S,[(12.38,by+.02,61.2),(12.38,by+.70,61.2)],.018,ANTH,.4,.3,0,node=E); L(S,[(0,0),(.19,0),(.195,.008),(.19,.018),(0,.03)],12.38,by,61.2,ANTH,.4,.3,36,node=E); plant(S,E,12.38,by+.72,61.2,'olive',.16,.05,31,C(190,122,90)); plant(S,E,12.45,by,63.0,'olive',1.1,.18,32,C(150,148,142)); plant(S,E,11.9,by,59.85,'ficus',.9,.16,33,C(190,122,90)); S.anchor('balcony',12.2,by,62.6,math.pi/2)
def colliders(S):
    """Simplified furniture collision; low rugs and small objects are ignored."""
    q=[(8.32,9.98,0,.56,55.37,57.52),(8.24,10.06,0,1.0,55.35,55.50),(7.75,8.14,0,.47,55.37,55.79),(10.06,10.46,0,.47,55.37,55.79),(6.76,7.34,0,2.4,55.37,57.94),(8.0,9.5,0,.82,58.79,59.24),(10.58,10.98,0,1.4,58.70,59.10),
     (7.25,9.85,0,.80,59.46,60.42),(7.98,8.72,0,.38,60.98,61.72),(8.78,9.26,0,.46,61.38,61.86),(7.1,9.5,0,.54,64.49,64.95),(6.26,6.58,0,2.1,59.42,61.0),(10.05,10.78,0,.75,60.2,60.95),(10.5,10.74,0,1.5,59.6,59.84),(10.5,10.94,0,1.1,64.28,64.72),(6.44,6.80,0,1.6,64.42,64.78),
     (.36,.97,0,.92,59.38,64.97),(.97,1.58,0,.92,64.36,64.97),(1.60,3.40,0,2.4,64.36,64.97),(.36,.71,1.5,2.4,59.38,60.57),(.36,.71,1.5,2.4,63.43,64.97),(2.28,3.16,0,.75,59.845,61.595),(1.74,2.18,0,.85,60.13,60.57),(1.74,2.18,0,.85,60.86,61.30),(3.24,3.68,0,.85,60.11,60.55),(3.28,3.72,0,.85,60.90,61.34),
     (4.05,4.53,0,.85,56.54,57.56),(4.05,4.20,0,1.17,55.35,56.42),(4.2,4.72,0,.45,55.72,56.12),(5.34,5.37,0,2.03,55.35,56.50),(4.58,4.77,0,.25,56.32,56.52),(6.53,6.63,.5,1.8,56.78,57.32),
     (.52,1.24,0,.75,56.35,58.05),(1.46,1.98,0,.9,56.90,57.42),(3.05,3.91,0,.45,55.38,57.40),(.53,.83,0,.9,58.7,59.0),(2.23,2.47,0,.7,55.5,55.75),(4.60,4.96,0,.48,63.55,64.72),(4.62,4.92,.9,2.0,63.6,64.7),(4.10,4.72,.6,.82,58.05,58.27)]
    for a,b,c,d,e,f in q: S.collide(a,b,y+c,y+d,e,f,'wood',cam=False,tag='furn')
    for a in((12.0,12.5,-.02,.45,60.2,60.75),(12.05,12.55,-.02,.45,61.65,62.15),(12.08,12.68,-.02,.72,60.95,61.45),(12.27,12.63,-.02,.9,62.82,63.18),(11.74,12.06,-.02,.7,59.69,60.01)): S.collide(a[0],a[1],y+a[2],y+a[3],a[4],a[5],'wood',cam=False,tag='furn')
