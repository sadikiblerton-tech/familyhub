"""Shell of flat, stair core, garage, ramp, porch, balcony."""
import numpy as np, math
from lib import *
from scene import *
from parts import *
import importlib.util,os
_sp=importlib.util.spec_from_file_location('bsite',os.path.join(os.path.dirname(os.path.abspath(__file__)),'site.py')); BS=importlib.util.module_from_spec(_sp); _sp.loader.exec_module(BS)
FY=BS.FLAT_Y; CH=2.42; CY=FY+CH; ST=BS.STOREY; EY=BS.ENTRY_Y; GY=BS.GARAGE_Y; F0=BS.F0; K=BS.LEVEL
XW,XE=.35,11.18 # inner faces of the outer walls
ROOMS=dict(bed=(6.75,11.18,55.35,59.25),living=(6.25,11.18,59.37,64.98),hall=(4.60,6.13,59.25,64.98),halln=(4.05,6.63,58.05,59.25),bath=(4.05,6.63,55.35,57.93),office=(.35,3.93,55.35,59.25),kitchen=(.35,4.48,59.37,64.98))
DH=2.06
def skirt(S,node,pts,y,h=.06,tint=WHITE,closed=False):
    """Skirting along an xz polyline; the room lies to the left of the walking direction seen from above."""
    path=[(p[0],y,p[1]) for p in pts]; S.add(node,'plain',sweep([(0,0),(0,h),(-.008,h),(-.012,h-.004),(-.012,0)],path,closed),tint,.4)
def room(S,node,r,y,ch,floor,ceil='plaster',walls='plaster',wt=WALL,ft=(1,1,1),ct=C(250,250,248),holes={},floorrot=False,tints={},mats={},rough=.9,skip=(),dens=1.):
    """Axis aligned room with inward faces; holes per side n,s,w,e as (a0,a1,y0,y1) in world z or x and height above floor."""
    x0,x1,z0,z1=r; w,d=x1-x0,z1-z0
    if 'f' not in skip: S.rect(node,floor,(x0,y,z0),(0,0,d),(w,0,0),holes.get('f',()),ft,rot=floorrot,dens=dens)
    if 'c' not in skip: S.rect(node,ceil,(x0,y+ch,z0),(w,0,0),(0,0,d),holes.get('c',()),ct,.92,dens=dens*.8)
    H=lambda s,f:[(*sorted((f(a),f(b))),c,e) for a,b,c,e in holes.get(s,())]
    m=lambda s:mats.get(s,walls); t=lambda s:tints.get(s,wt)
    if 'n' not in skip: S.rect(node,m('n'),(x0,y,z0),(w,0,0),(0,ch,0),H('n',lambda a:a-x0),t('n'),rough,dens=dens)
    if 's' not in skip: S.rect(node,m('s'),(x1,y,z1),(-w,0,0),(0,ch,0),H('s',lambda a:x1-a),t('s'),rough,dens=dens)
    if 'w' not in skip: S.rect(node,m('w'),(x0,y,z1),(0,0,-d),(0,ch,0),H('w',lambda a:z1-a),t('w'),rough,dens=dens)
    if 'e' not in skip: S.rect(node,m('e'),(x1,y,z0),(0,0,d),(0,ch,0),H('e',lambda a:a-z0),t('e'),rough,dens=dens)
def reveal(S,node,ax,a0,a1,lo,hi,y0,y1,tint=WALL,bottom=None,mat='plaster',top=True):
    """Inner faces of a wall opening. ax 'x': wall normal x between a0..a1; lo..hi along z."""
    P=(lambda n,l,h:(n,h,l)) if ax=='x' else (lambda n,l,h:(l,h,n)); D=lambda a,b:np.array(b,float)-np.array(a,float)
    def q(o,u,v,n):
        o,u,v=map(lambda k:np.array(k,float),(o,u,v)); 
        if np.cross(u,v)@np.array(n)<0: o,u=o+u,-u
        S.rect(node,mat,o,u,v,(),tint,.9,dens=1.4)
    e=np.array(P(0,1,0),float)-np.array(P(0,0,0)); ex=D(P(a0,lo,y0),P(a1,lo,y0)); up=(0,y1-y0,0)
    q(P(a0,lo,y0),ex,up,e); q(P(a0,hi,y0),ex,up,-e)
    if top: q(P(a0,lo,y1),ex,D(P(a0,lo,y1),P(a0,hi,y1)),(0,-1,0))
    if bottom: m=bottom if isinstance(bottom,str) else mat; o=P(a0,lo,y0); u,v=ex,D(P(a0,lo,y0),P(a0,hi,y0)); 
    if bottom:
        o,u,v=map(lambda k:np.array(k,float),(o,u,v)); 
        if np.cross(u,v)[1]<0: o,u=o+u,-u
        S.rect(node,m,o,u,v,(),(1,1,1),.6,dens=1.4)
def wallcol(S,ax,a0,a1,lo,hi,y0,y1,gaps=(),surface='concrete'):
    """Wall colliders with door gaps (g0,g1,top)."""
    def c(l,h,a,b):
        if h-l>.01 and b-a>.01: S.collide(*((a0,a1,a,b,l,h) if ax=='x' else (l,h,a,b,a0,a1)),surface)
    z=lo
    for g in sorted(gaps):
        c(z,g[0],y0,y1); c(g[0],g[1],g[2],y1)
        if len(g)>3: c(g[0],g[1],y0,g[3])
        z=g[1]
    c(z,hi,y0,y1)
def flat(S):
    F='FLAT'; R_=ROOMS; y=FY; sage=C(196,202,186); clay=C(222,208,192)
    W=dict(bed=(56.5,59.0),liv=(60.2,64.2),off=(56.2,58.4),kit=(60.6,63.4)); hb=23.32-y; ht=24.80-y; kb=23.52-y
    oak=C(238,236,232)
    room(S,F,R_['bed'],y,CH,'floor_oak',holes=dict(e=[(56.5,59.0,hb,ht)],w=[(58.25,59.10,0,DH)]),tints=dict(n=sage))
    room(S,F,R_['living'],y,CH,'floor_oak',holes=dict(e=[(60.2,64.2,0,ht)],w=[(61.2,63.6,0,2.24)]),tints=dict(s=clay))
    room(S,F,R_['hall'],y,CH,'floor_oak',holes=dict(e=[(61.2,63.6,0,2.24)],w=[(61.6,63.4,0,2.24)],s=[(4.95,5.85,0,DH)]),skip=('n',))
    room(S,F,R_['halln'],y,CH,'floor_oak',holes=dict(e=[(58.25,59.10,0,DH)],w=[(58.25,59.10,0,DH)],n=[(4.9,5.7,0,DH)],s=[(4.60,6.13,0,CH)]))
    room(S,F,R_['office'],y,CH,'floor_oak',holes=dict(w=[(56.2,58.4,hb,ht)],e=[(58.25,59.10,0,DH)]))
    room(S,F,R_['kitchen'],y,CH,'tile_floor',holes=dict(w=[(60.6,63.4,kb,ht)],e=[(61.6,63.4,0,2.24)]),ft=C(250,248,244))
    room(S,F,R_['bath'],y,CH-.02,'tile_floor',walls='tile_wall',wt=(1,1,1),rough=.2,holes=dict(s=[(4.9,5.7,0,DH)]),mats=dict(s='plaster'),ft=C(226,222,216))
    # window reveals and partition edges
    for a0,a1,(lo,hi),b0,b1,bt in((XE,11.39,W['bed'],y+hb,y+ht,None),(XE,11.39,W['liv'],y,y+ht,None),(.14,XW,W['off'],y+hb,y+ht,None),(.14,XW,W['kit'],y+kb,y+ht,None)): reveal(S,F,'x',a0,a1,lo,hi,b0,b1)
    reveal(S,F,'x',6.13,6.25,61.2,63.6,y,y+2.24,bottom='floor_oak'); reveal(S,F,'x',4.48,4.60,61.6,63.4,y,y+2.24,bottom='floor_oak')
    for o,u,v in(((6.63,y,58.25),(0,0,.85),(.12,0,0)),((3.93,y,58.25),(0,0,.85),(.12,0,0)),((4.9,y,57.93),(0,0,.12),(.8,0,0)),((4.95,y,64.98),(0,0,.08),(.9,0,0))): S.rect(F,'floor_oak',o,u,v)
    for x,z0,z1 in((11.18,60.2,64.2),): S.rect(F,'floor_oak',(x,y,z0),(0,0,z1-z0),(.22,0,0)) # balcony threshold strip
    for z,x0,x1 in((57.99,4.9,5.7),): S.add(F,'plain',rbox(x1-x0,.004,.03,.0015).move((x0+x1)/2,y+.002,z),SATIN,**STEEL)
    S.add(F,'plain',rbox(.03,.004,1.8,.0015).move(4.48,y+.002,62.5),SATIN,**STEEL)
    # window boards: 2 cm stone with overhang
    for xo,(lo,hi),h,s in((XE,W['bed'],hb,-1),(XW,W['off'],hb,1)): a,b=sorted((xo+s*.045,xo-s*.16)); S.add(F,'stone',box(a,b,y+h-.022,y+h+.002,lo-.03,hi+.03,.004),C(250,248,244),.3)
    # skirtings (room to the left)
    p=(.0,)
    skirt(S,F,[(6.75,58.25),(6.75,55.35),(11.18,55.35),(11.18,59.25),(6.75,59.25),(6.75,59.10)][::-1],y)
    skirt(S,F,[(6.25,61.2),(6.25,59.37),(11.18,59.37),(11.18,60.2)][::-1],y); skirt(S,F,[(11.18,64.2),(11.18,64.98),(6.25,64.98),(6.25,63.6)][::-1],y)
    skirt(S,F,[(3.93,59.10),(3.93,59.25),(.35,59.25),(.35,55.35),(3.93,55.35),(3.93,58.25)][::-1],y)
    skirt(S,F,[(4.60,64.98),(4.60,63.4)],y) if False else None
    for a in([(4.95,64.98),(4.60,64.98),(4.60,63.4)],[(4.60,61.6),(4.60,59.25),(4.05,59.25),(4.05,59.10)],[(4.05,58.25),(4.05,58.05),(4.9,58.05)],[(5.7,58.05),(6.63,58.05),(6.63,58.25)],[(6.63,59.10),(6.63,59.25),(6.13,59.25),(6.13,61.2)],[(6.13,63.6),(6.13,64.98),(5.85,64.98)]): skirt(S,F,a[::-1],y)
    skirt(S,F,[(4.48,61.6),(4.48,59.37),(2.6,59.37)],y); skirt(S,F,[(3.4,64.98),(4.48,64.98),(4.48,63.4)],y)
    # doors
    door(S,'D_BED','x',6.69,58.25,59.10,y,DH,hinge='hi',inner=1,label='Schlafzimmer'); door(S,'D_OFFICE','x',3.99,58.25,59.10,y,DH,hinge='hi',inner=-1,label='Büro'); door(S,'D_BATH','z',57.99,4.9,5.7,y,DH,hinge='lo',inner=-1,label='Badezimmer')
    door(S,'D_FLAT','z',65.10,4.95,5.85,y,DH,hinge='lo',inner=-1,thick=.24,label='Wohnungstür',mat='oak',leaf=C(214,202,190),leaf_t=.055,frame_tint=C(226,225,220))
    # spyhole, lock bolt plate, number
    S.add('D_FLAT','oak',box(4.95,5.85,y-.05,y-.012,65.06,65.203,.001),OAK if 'OAK' in globals() else C(190,150,105),.5)
    S.add('D_FLAT','plain',[cyl(.011,.064,18,.002,'z').move(5.40,y+1.52,64.98+.027)],CHROME,**STEEL)
    # windows
    window(S,F,'x',11.53,XE,*W['bed'],y+hb,y+ht,[(1,'turn'),(1,'turn')]); window(S,F,'x',0,XW,*W['off'],y+hb,y+ht,[(1,'turn'),(1,'turn')],reveal=True); window(S,F,'x',0,XW,*W['kit'],y+kb,y+ht,[(1,'turn'),(1.4,'fix'),(1,'turn')])
    window(S,F,'x',11.53,XE,*W['liv'],y,y+ht,[(1.45,'fix'),(1.45,'fix'),(1,'door')])
    # balcony door: leaf of the third pane, hinge at the south jamb
    tot=3.9; zb=60.25+3.9*2.9/3.9; lo,hi=zb+.025,64.15
    door(S,'D_BALCONY','x',11.39-.01,lo,hi,y+.03,ht-.085,hinge='hi',inner=-1,thick=.10,frame=False,glass=True,leaf=WHITE,label='Balkontür',leaf_t=.07)
    # outer metal sills
    for xo,(lo,hi),h,s in((11.53,W['bed'],hb,1),(0,W['off'],hb,-1),(0,W['kit'],kb,-1)): a,b=sorted((xo-s*.10,xo+s*.05)); S.add('EXT','plain',box(a,b,y+h-.012,y+h-.004,lo,hi,.002).warp(lambda p:p+np.stack([0*p[:,0],-.10*np.abs(p[:,0]-(xo-s*.1)),0*p[:,0]],1)),ANTH,.45,.7)
    # radiators
    radiator(S,F,XE,y+.14,56.75,58.75,.50,-1); radiator(S,F,XW,y+.14,56.35,57.9,.50,1); 
    # switches and sockets
    for o,out,n,sk in(((6.75,y+1.1,58.12),('x',1),1,False),((6.25,y+1.1,61.05),('x',1),2,False),((4.60,y+1.1,61.45),('x',1),2,False),((4.48,y+1.1,61.45),('x',-1),2,False),((4.78,y+1.1,58.05),('z',1),1,False),((3.93,y+1.1,58.12),('x',-1),1,False),((6.05,y+1.1,64.98),('z',-1),1,False),((6.25,y+.28,60.9),('x',1),1,True),((8.9,y+.28,64.98),('z',-1),1,True),((3.93,y+.28,57.9),('x',-1),1,True),((10.6,y+.28,55.35),('z',1),1,True),((1.35,y+1.12,64.98),('z',-1),1,True)): switch(S,F,o,out,n,sk)
    # intercom
    S.add(F,'plain',rbox(.13,.17,.022,.006).move(6.0-.0,y+1.42,64.98-.011),C(244,244,242),.3); pic(S,F,(6.055,y+1.35,64.98-.0225),(-.11,0,0),(0,.14,0),CELL(2,2),.2,emit=0)
    # colliders: floor, ceiling, walls
    S.collide(XW-.05,XE+.25,y-.24,y,55.15,65.2,'wood'); S.collide(0,11.53,CY,CY+.20,55.15,65.2)
    wallcol(S,'x',XE,11.53,55.2,65.2,y,CY,[(60.2,64.2,y+ht)]); wallcol(S,'x',0,XW,55.2,65.2,y,CY); S.collide(11.30,11.46,y,y+ht,60.2,63.13,'concrete'); S.collide(11.33,11.45,y,y+ht,64.10,64.2)
    wallcol(S,'z',55.15,55.35,0,11.53,y,CY); wallcol(S,'z',64.98,65.2,0,11.53,y,CY,[(4.95,5.85,y+DH)])
    wallcol(S,'x',6.63,6.75,55.3,59.37,y,CY,[(58.25,59.10,y+DH)]); wallcol(S,'x',3.93,4.05,55.3,59.37,y,CY,[(58.25,59.10,y+DH)]); wallcol(S,'z',57.93,58.05,4.05,6.63,y,CY,[(4.9,5.7,y+DH)])
    wallcol(S,'x',6.13,6.25,59.3,65,y,CY,[(61.2,63.6,y+2.24)]); wallcol(S,'x',4.48,4.60,59.3,65,y,CY,[(61.6,63.4,y+2.24)]); S.collide(6.13,11.3,y,CY,59.25,59.37); S.collide(.2,4.60,y,CY,59.25,59.37); S.collide(4.05,6.63,y,CY,55.3,55.34)
    # balcony
    B='EXT'; by=y-.02; x0,x1,z0,z1=11.53,12.95,59.45,65.1
    S.add(B,'plain',[box(11.17,11.60,y-.20,y-.022,59.40,64.98,.004)],C(206,203,196),.85) # threshold between room and balcony
    for m,o,u,v,t in(('concrete',(x0,by,z0),(0,0,z1-z0),(x1-x0,0,0),C(214,210,204)),('concrete',(x0,by-.18,z0),(x1-x0,0,0),(0,0,z1-z0),C(244,243,240)),('concrete',(x1,by-.18,z0),(0,0,z1-z0),(0,.18,0),C(244,243,240)),('concrete',(x0,by-.18,z0),(x1-x0,0,0),(0,.18,0),C(244,243,240)),('concrete',(x1,by-.18,z1),(-(x1-x0),0,0),(0,.18,0),C(244,243,240))): S.rect(B,m,o,u,v,(),t,.9) if (np.cross(u,v)@np.array({0:(0,1,0)}.get(0))>-2) else None
    pl=C(184,178,166) # balustrade: fibre cement panels on a steel frame with handrail
    nz=5; L=(z1-z0-.06)/nz
    for i in range(nz): S.add(B,'plain',box(x1-.055,x1-.035,by+.10,by+.90,z0+.03+i*L+.012,z0+.03+(i+1)*L-.012,.003),pl,.62)
    for i in range(nz+1): zz=z0+.03+i*L; S.add(B,'plain',box(x1-.075,x1-.055,by,by+.97,zz-.02,zz+.02,.003),ANTH,.45,.5)
    S.add(B,'plain',[tube([(x1-.06,by+.99,z0+.01),(x1-.06,by+.99,z1-.01)],.024,16)],C(176,178,180),.35,1)
    for zz,sg in((z0,1),(z1,-1)): S.add(B,'plain',box(x0+.01,x1-.08,by+.02,by+1.95,zz+sg*.005,zz+sg*.030,.003),C(190,185,174),.6)
    S.collide(x0-.2,x1,by-.18,by,z0,z1,'concrete'); S.collide(x1-.09,x1,by,by+1.2,z0,z1); S.collide(x0,x1,by,by+2.4,z0,z0+.05); S.collide(x0,x1,by,by+2.4,z1-.05,z1)
# ---------------------------------------------------------------- stair core
X0,X1,XS,XH=3.9,11.18,7.6,9.56; Z0,Z1=65.2,68.0; FW=1.25; NR=8; RISE=ST/16; GO=.28
def flight(S,node,x0,y0,dirx,z0,z1,n=NR,rail=None):
    """Concrete flight with terrazzo treads; from (x0,y0) going up towards dirx. Returns end x."""
    for i in range(n):
        yb=y0+i*RISE; xa=x0+dirx*GO*i
        # riser
        o=(xa,yb,z1 if dirx>0 else z0); u=(0,0,(z0-z1) if dirx>0 else (z1-z0)); u=(0,0,-u[2]) if False else u
        S.rect(node,'terrazzo',*(((xa,yb,z0),(0,0,z1-z0),(0,RISE,0)) if dirx<0 else ((xa,yb,z1),(0,0,z0-z1),(0,RISE,0))),(),C(226,224,220),.35,dens=.8)
        if i<n-1:
            a,b=sorted((xa-dirx*.0,xa+dirx*GO)); S.add(node,'terrazzo',box(min(xa-dirx*.022,xa+dirx*GO),max(xa-dirx*.022,xa+dirx*GO),yb+RISE-.035,yb+RISE,z0,z1,.004,1,(1,1,8)),(1,1,1),.35)
            S.add(node,'plain',box(min(xa-dirx*.018,xa+dirx*.012),max(xa-dirx*.018,xa+dirx*.012),yb+RISE,yb+RISE+.0015,z0+.06,z1-.06,.0006),C(44,44,46),.9)
    # soffit and open side
    L=GO*(n-1); H=RISE*(n-1); t=.17; a=np.array([x0,y0-t,0.]); b=np.array([x0+dirx*L,y0+H-t,0.]); q=(b-a)
    S.rect(node,'plaster',*(((a[0],a[1],z0),q,(0,0,z1-z0)) if dirx>0 else ((a[0],a[1],z1),q,(0,0,z0-z1))),(),C(246,245,241),.9)
def stringer(S,node,x0,y0,dirx,z,out,n=NR):
    """Side face of a flight towards the stair eye as polygon strips."""
    ms=[]; t=.17
    for i in range(n-1):
        xa,xb=x0+dirx*GO*i,x0+dirx*GO*(i+1); yt=y0+(i+1)*RISE-.035; ya=y0-t+RISE*i; yb=ya+RISE; ms.append(face4([(xa,ya,z),(xb,yb,z),(xb,yt,z),(xa,yt,z)],(0,0,out)))
    S.add(node,'plaster',ms,C(240,239,234),.9)
def railing(S,node,pts,h=.96,posts=True,last=True):
    """Steel railing with vertical bars following a polyline of foot points, oak handrail."""
    P=[np.array(p,float) for p in pts]; bars=[]
    for a,b in zip(P,P[1:]):
        L=np.linalg.norm((b-a)[[0,2]]); n=max(1,int(round(L/.115)))
        for i in range(n+(last and b is P[-1])): p=a+(b-a)*(i/n); bars.append(tube([p+[0,.06,0],p+[0,h-.03,0]],.006,6,cap=False))
    S.add(node,'plain',bars,C(62,65,68),.45,.6); S.add(node,'plain',[tube(bend([p+[0,.06,0] for p in P],.05),.010,8),tube(bend([p+[0,h-.03,0] for p in P],.05),.010,8)],C(62,65,68),.45,.6)
    S.add(node,'oak',tube(bend([p+[0,h,0] for p in P],.07),.021,14),C(206,184,160),.4)
def landing_floor(S,node,y,x0,x1,z0,z1,under=True,holes=()):
    S.rect(node,'terrazzo',(x0,y,z0),(0,0,z1-z0),(x1-x0,0,0),(),(1,1,1),.3)
    if under: S.rect(node,'plaster',(x0,y-.22,z0),(x1-x0,0,0),(0,0,z1-z0),(),C(248,248,245),.92)
def liftfront(S,node,y):
    """Steel portal and call panel on the wall x = X0, opening z 66.15..67.05, height 2.05."""
    a,b=66.15,67.05; st=C(198,198,196); S.add(node,'plain',[box(X0-.17,X0+.012,y,y+2.13,a-.07,a,.003),box(X0-.17,X0+.012,y,y+2.13,b,b+.07,.003),box(X0-.17,X0+.012,y+2.05,y+2.13,a,b,.003),box(X0-.17,X0+.004,y-.02,y+.002,a,b,.002)],st,.32,1)
    S.add(node,'plain',box(X0,X0+.012,y+.96,y+1.20,67.20,67.30,.004),st,.3,1)
def core_typ(S):
    """One storey at the flat level: landing k, flights to k+1, half landing with window. Instanced for other storeys."""
    N='CORE_TYP'; y=F0+ST*K; lim=C(244,243,238); dado=C(206,212,204)
    for z_ in(65.06,68.0): S.rect(N,'terrazzo',(4.95,y,z_),(0,0,.14),(.9,0,0),(),(1,1,1),.3)  # floor in the door recesses
    zs,zn=Z1-FW,Z0+FW # inner edges of south (up) and north (arrival) flight
    landing_floor(S,N,y,X0,XS,Z0,Z1)
    # walls of the storey: north with flat door, south with neighbour door, west with lift, half landing east with window
    hN=[(4.95-X0,5.85-X0,0,DH)]; S.rect(N,'plaster',(X0,y,Z0),(X1-X0,0,0),(0,ST,0),hN,lim,.8); S.rect(N,'plaster',(X1,y,Z1),(X0-X1,0,0),(0,ST,0),[(X1-5.85,X1-4.95,0,DH)],lim,.8)
    S.rect(N,'plaster',(X0,y,Z1),(0,0,Z0-Z1),(0,ST-.22,0),[(Z1-67.05,Z1-66.15,0,2.05)],C(190,200,196),.8)
    hw=[(65.9-Z0,67.3-Z0,ST/2+.9,ST/2+2.1)]; yw=y; S.rect(N,'plaster',(X1,y,Z0),(0,0,Z1-Z0),(0,ST,0),[(65.9-Z0,67.3-Z0,.9-ST/2,2.1-ST/2)] if False else [(.7,2.1,ST/2+.9,ST+.01),(.7,2.1,0,ST/2+2.1-ST)],lim,.8)
    h=y+ST/2; reveal(S,N,'x',X1,11.39,65.9,67.3,h+.9,h+2.1,bottom='stone')
    landing_floor(S,N,h,XH,X1,Z0,Z1)
    flight(S,N,XS,y,1,zs,Z1); flight(S,N,XH,h,-1,Z0,zn); stringer(S,N,XS,y,1,zs,-1); stringer(S,N,XH,h,-1,zn,1)
    # slab edges
    S.rect(N,'plaster',(XS,y-.22,Z1),(0,0,Z0-Z1),(0,.22,0),(),lim,.9); S.rect(N,'plaster',(XH,h-.22,Z0),(0,0,Z1-Z0),(0,.22,0),(),lim,.9)
    # railing: along the eye, flight up, round the half landing, next flight up
    e=.045; railing(S,N,[(XS+.04,y+.0,zn+e),(XS+.04,y,zs-e),(XS+.10,y+RISE,zs-e),(XH-.0,h+.0,zs-e),(XH+.06,h,zs-e),(XH+.06,h,zn+e),(XH,h+RISE*.3,zn+e),(XS+.04,y+ST,zn+e)])
    skirt(S,N,[(4.95,Z0),(X0,Z0),(X0,66.07)],y,.07,C(120,118,112)); skirt(S,N,[(X0,67.13),(X0,Z1),(4.95,Z1)],y,.07,C(120,118,112)); skirt(S,N,[(XS,Z0),(5.85,Z0)],y,.07,C(120,118,112)); skirt(S,N,[(5.85,Z1),(XS,Z1)],y,.07,C(120,118,112)); skirt(S,N,[(XH,Z1),(X1,Z1),(X1,Z0),(XH,Z0)],h,.07,C(120,118,112))
    liftfront(S,N,y)
    # neighbour door south, door mats, bell plates, ceiling lamp, light switch
    door(S,'NDOOR','z',68.10,4.95,5.85,y,DH,hinge='hi',inner=1,thick=.2,mat='oak',leaf=C(214,202,190),leaf_t=.055,frame_node=N,frame_tint=C(226,225,220))
    for n in('NDOOR','NDOOR_H'):
        for mat,l in S.nodes[n].parts.items(): S.node(N).parts.setdefault(mat,[]).extend(l)
        del S.nodes[n]
    S.add(N,'plain',cyl(.011,.01,18,.002,'z').move(5.40,y+1.52,68.0),CHROME,**STEEL)
    for z,s in((Z0,1),(Z1,-1)):
        S.add(N,'plain',rbox(.075,.11,.014,.004).move(6.05,y+1.22,z+s*.007),C(200,200,198),.3,1); S.add(N,'plain',cyl(.011,.008,16,.002,'z').move(6.05,y+1.20,z+s*.017),C(240,240,238),.3)
        q=(6.085,y+1.245,z+s*.0146) if s<0 else (6.02,y+1.245,z+s*.0146); S.add(N,'plain',rbox(.055,.016,.002,.0006).move(6.05,y+1.25,z+s*.0146),C(250,250,246),.4)
        S.add(N,'rug',rbox(.62,.012,.40,.005,1,(6,1,4)).move(5.40,y+.006,z+s*.27),C(108,104,98),.9)
    for yy,xx in((y+ST-.22,5.4),(h+ST-.22,10.35)): S.add(N,'plain',lathe([(0,0),(.165,0),(.17,-.006),(.17,-.045),(.16,-.055)],36).scale(1,-1,1).scale(1,-1,1).move(xx,yy,66.6),C(240,240,238),.4); S.add(N,'emit',lathe([(0,-.062),(.12,-.061),(.158,-.055)],36).move(xx,yy,66.6).scale(1,1,1),(1,.93,.82),.5,0,2)
    S.lamp('core',(5.4,y+ST-.30,66.6),.3,14,temp=3500); S.lamp('core',(10.35,h+ST-.30,66.6),.3,12,temp=3500)
def core_ends(S):
    """Entrance level, cellar, garage landing, lobby corridor; top storey."""
    N='CORE_BASE'; lim=C(244,243,238); y2,y1,y0=GY,F0-ST,F0; zs,zn=Z1-FW,Z0+FW
    # garage landing (3.85) and flights up to cellar 6.51 and ground floor 9.17
    landing_floor(S,N,y2,X0,XS,Z0,Z1,False); landing_floor(S,N,y1,X0,XS,Z0,Z1)
    for y in(y2,y1):
        h=y+ST/2; landing_floor(S,N,h,XH,X1,Z0,Z1); flight(S,N,XS,y,1,zs,Z1); flight(S,N,XH,h,-1,Z0,zn); stringer(S,N,XS,y,1,zs,-1); stringer(S,N,XH,h,-1,zn,1)
        S.rect(N,'plaster',(XS,y-.22,Z1),(0,0,Z0-Z1),(0,.22,0),(),lim,.9); S.rect(N,'plaster',(XH,h-.22,Z0),(0,0,Z1-Z0),(0,.22,0),(),lim,.9); e=.045
        railing(S,N,([(XS+.04,y,zn+e)] if y==y1 else [])+[(XS+.04,y,zs-e),(XS+.10,y+RISE,zs-e),(XH,h,zs-e),(XH+.06,h,zs-e),(XH+.06,h,zn+e),(XH,h+RISE*.3,zn+e),(XS+.04,y+ST,zn+e)]); liftfront(S,N,y)
        for yy,xx in((y+ST-.22,5.4),(h+ST-.22,10.35)): S.add(N,'plain',lathe([(0,0),(.165,0),(.17,-.006),(.17,-.045),(.16,-.055)],36).move(xx,yy,66.6),C(240,240,238),.4); S.add(N,'emit',lathe([(0,-.062),(.12,-.061),(.158,-.055)],36).move(xx,yy,66.6),(1,.93,.82),.5,0,2); S.lamp('core',(xx,yy-.08,66.6),.3,13,temp=3500)
    HH=y0-.0-y2; S.rect(N,'plaster',(X0,y2,Z0),(X1-X0,0,0),(0,HH,0),[(4.95-X0,5.85-X0,ST,ST+DH)],lim,.8)
    S.rect(N,'plaster',(X1,y2,Z1),(X0-X1,0,0),(0,HH,0),[(X1-5.75,X1-4.65,0,2.1),(X1-5.85,X1-4.95,ST,ST+DH)],lim,.8)
    for y in(y2,y1): S.rect(N,'plaster',(X0,y,Z1),(0,0,Z0-Z1),(0,ST-.22,0),[(Z1-67.05,Z1-66.15,0,2.05)],C(190,200,196),.8)
    ey=EY-y2; S.rect(N,'plaster',(X1,y2,Z0),(0,0,Z1-Z0),(0,HH,0),[(.1,2.7,ey,ey+2.22)],lim,.8); S.rect(N,'plaster',(X1,y0,Z0),(0,0,Z1-Z0),(0,ST/2-.22+.0,0),(),lim,.8)
    reveal(S,N,'x',X1,11.55,65.3,67.9,EY,EY+2.22,bottom='terrazzo')
    # cellar doors (closed, painted steel), doors for ground floor flats are part of CORE_TYP copies
    for z,s,hg in((65.1,-1,'lo'),(68.1,1,'hi')):
        door(S,'KD','z',z,4.95,5.85,y1,DH,hinge=hg,inner=s,thick=.2,leaf=C(150,156,152),frame_node=N,frame_tint=C(150,156,152))
        for n in('KD','KD_H'):
            for mat,l in S.nodes[n].parts.items(): S.node(N).parts.setdefault(mat,[]).extend(l)
            del S.nodes[n]
    sk=C(120,118,112)
    skirt(S,N,[(XS,Z0),(X0,Z0),(X0,66.07)],y2,.07,sk); skirt(S,N,[(X0,67.13),(X0,Z1),(4.65,Z1)],y2,.07,sk); skirt(S,N,[(4.95,Z0),(X0,Z0),(X0,66.07)],y1,.07,sk); skirt(S,N,[(X0,67.13),(X0,Z1),(4.95,Z1)],y1,.07,sk); skirt(S,N,[(XH,Z1),(X1,Z1),(X1,67.9)],EY,.07,sk); skirt(S,N,[(X1,65.3),(X1,Z0),(XH,Z0)],EY,.07,sk)
    # lobby corridor to the garage
    r=(4.2,10.8,68.2,69.8); room(S,N,r,y2,2.36,'epoxy',wt=C(236,236,230),holes=dict(n=[(4.65,5.75,0,2.1)],e=[(68.45,69.45,0,2.08)]),ft=C(226,226,222)); reveal(S,N,'z',68.0,68.2,4.65,5.75,y2,y2+2.1,bottom='terrazzo')
    for x in(6.2,8.9): batten(S,N,x,y2+2.36,69.0,1.15,'x'); S.lamp('garage',(x,y2+2.26,69.0),(1.15,.1),16,temp=4000)
    tube_=[tube([(4.25,y2+2.22-i*.07,69.72),(10.75,y2+2.22-i*.07,69.72)],r,10) for i,r in enumerate((.022,.022,.016))]; S.add(N,'plain',tube_,C(196,196,192),.45)
    for x in np.arange(4.8,10.8,1.5): S.add(N,'plain',rbox(.03,.20,.05,.002).move(x,y2+2.15,69.765),C(150,150,150),.4,1)
    pic(S,N,(7.2,y2+1.25,68.202),(.34,0,0),(0,.34,0),CELL(1,0),.5); pic(S,N,(9.3,y2+1.3,69.798),(-.30,0,0),(0,.30,0),CELL(5,2),.7)
    door(S,'D_LOBBY','z',68.1,4.65,5.75,y2,2.1,hinge='lo',inner=1,thick=.2,leaf=C(120,140,138),frame_node=N,frame_tint=C(120,140,138),label='Tür zur Garage')
    door(S,'D_GARAGE','x',10.9,68.45,69.45,y2,2.08,hinge='lo',inner=-1,thick=.2,leaf=C(150,154,152),frame_node=N,frame_tint=C(150,154,152),label='Garagentür')
    S.add('D_GARAGE','glass',face4([(10.805,y2+1.2,68.80),(10.805,y2+1.2,69.10),(10.805,y2+1.75,69.10),(10.805,y2+1.75,68.80)],(-1,0,0)),(1,1,1),.03) if False else None
    # top storey
    T='CORE_TOP'; yt=F0+7*ST; landing_floor(S,T,yt,X0,XS,Z0,Z1); S.rect(T,'plaster',(X0,yt,Z0),(X1-X0,0,0),(0,ST,0),[(4.95-X0,5.85-X0,0,DH)],lim,.8); S.rect(T,'plaster',(X1,yt,Z1),(X0-X1,0,0),(0,ST,0),(),lim,.8); S.rect(T,'plaster',(X0,yt,Z1),(0,0,Z0-Z1),(0,ST,0),[(Z1-67.05,Z1-66.15,0,2.05)],C(190,200,196),.8); S.rect(T,'plaster',(X1,yt,Z0),(0,0,Z1-Z0),(0,ST,0),(),lim,.8); S.rect(T,'plaster',(X0,yt+ST,Z0),(X1-X0,0,0),(0,0,Z1-Z0),(),lim,.9); S.rect(T,'plaster',(XS,yt-.22,Z1),(0,0,Z0-Z1),(0,.22,0),(),lim,.9)
    liftfront(S,T,yt); railing(S,T,[(XS+.04,yt,zn+.045),(XS+.04,yt,Z1-.04)]); S.lamp('core',(5.4,yt+ST-.1,66.6),.3,14,temp=3500); S.add(T,'emit',lathe([(0,-.062),(.12,-.061),(.158,-.055)],36).move(5.4,yt+ST,66.6),(1,.93,.82),.5,0,2)
    # fixed flat doors north for all storeys except the player's
    door(S,'CDOOR','z',65.10,4.95,5.85,FY,DH,hinge='lo',inner=-1,thick=.24,mat='oak',leaf=C(214,202,190),leaf_t=.055,frame_node='CDOOR',frame_tint=C(226,225,220)); S.add('CDOOR','oak',box(4.95,5.85,FY-.05,FY-.012,64.95,65.203,.001),C(190,150,105),.5); S.add('CDOOR','plain',box(4.90,5.90,FY-.02,FY+DH+.06,64.93,64.95,.001),C(6,6,6),.95); S.nodes['CDOOR'].pivot=np.zeros(3)
    for mat,l in S.nodes['CDOOR_H'].parts.items(): S.node('CDOOR').parts.setdefault(mat,[]).extend(l)
    del S.nodes['CDOOR_H']; S.nodes['CDOOR'].extras={}
    # stair colliders: slopes as rotated boxes are replaced by a mesh, see build.py
    for k in range(-2,8):
        y=F0+k*ST; S.collide(X0,XS,y-.22,y,Z0-.02,Z1+.02,'tile')
        if k<7: h=y+ST/2; S.collide(XH,11.3,h-.22,h,Z0-.02,Z1+.02,'tile'); S.col.append(dict(ramp=[XS,y,XH,h,Z1-FW,Z1],s='tile')); S.col.append(dict(ramp=[XH,h,XS,y+ST,Z0,Z0+FW],s='tile'))
    for k in range(-2,8):
        y=F0+k*ST; top=y+ST
        wallcol(S,'z',Z0-.2,Z0,X0-.1,11.5,y,top,[(4.95,5.85,y+DH)] if k==K else []); wallcol(S,'z',Z1,Z1+.2,X0-.1,11.5,y,top,[(4.65,5.75,y+2.1)] if k==-2 else []); wallcol(S,'x',X0-.16,X0,Z0,Z1,y,top,[(66.15,67.05,y+2.05)])
        if k<7: h=y+ST/2; wallcol(S,'x',X1,11.53,Z0,Z1,h-ST/2 if k==-2 else h-.0,h+ST,[(65.3,67.9,EY+2.22)] if k==-1 else []) if k!=-1 else wallcol(S,'x',X1,11.53,Z0,Z1,EY,EY+ST,[(65.3,67.9,EY+2.22)])
        S.collide(XS,XS+.06,y,y+1.05,Z0+FW-.02,Z1-FW+.02) # railing at the landing edge
        if k<7: h=y+ST/2; S.col.append(dict(ramp=[XS,y+1.0,XH,h+1.0,Z1-FW-.07,Z1-FW-.01],thick=1.0,s='metal')); S.col.append(dict(ramp=[XH,h+1.0,XS,y+ST+1.0,Z0+FW+.01,Z0+FW+.07],thick=1.0,s='metal')); S.collide(XH,XH+.07,h,h+1,Z0+FW,Z1-FW,'metal')
    S.collide(XS,XS+.06,F0+7*ST,F0+7*ST+1.05,Z1-FW,Z1)
    wallcol(S,'z',69.8,70,4,11,y2,y2+2.4); wallcol(S,'x',4,4.2,68,70,y2,y2+2.4); S.collide(4,11.2,y2-.25,y2,68.0,70,'concrete'); S.collide(4,11,y2+2.36,y2+2.5,68.2,70)
def batten(S,node,x,y,z,L,ax='z',lampid=3):
    """LED batten, diffuser below."""
    a=rbox(.075 if ax=='z' else L,.05,L if ax=='z' else .075,.008,1).move(x,y-.028,z); S.add(node,'plain',a,C(238,238,236),.4); q=rbox(.058 if ax=='z' else L-.06,.02,L-.06 if ax=='z' else .058,.009,1).move(x,y-.055,z); S.add(node,'emit',q,(1,.97,.9),.4,0,lampid)
def lift(S):
    """Cabin built at the flat level; landing doors are separate instances."""
    N='LIFT'; y=FY; x0,x1,z0,z1=2.33,3.73,66.05,67.15; S.node(N,(3.03,y,66.6)); st=C(196,196,193); H=2.16
    S.add(N,'rug',quad((x0,y+.002,z0),(0,0,z1-z0),(x1-x0,0,0),6,6),C(70,72,76),.9)
    oak=C(206,186,164)
    for o,u in(((x0,y,z1),(0,0,z0-z1)),((x0,y,z0),(x1-x0,0,0)),((x1,y,z1),(x0-x1,0,0))):
        u=np.array(u,float); L=np.linalg.norm(u); n=3 if L>1.2 else 2; nr=np.cross(u/L,[0,1,0])
        for i in range(n):
            p=np.array(o,float)+u*(i/n)+u/L*.004; q=quad(p+[0,.10,0],u/n-u/L*.008,(0,H-.10,0),4,6); q.uv=q.uv[:,::-1]; S.add(N,'oak' if not(o[0]==x0 and abs(u[2])>0 and False) else 'steel',q,oak,.4)
    S.add(N,'plain',[box(x0,x0+.01,y,y+.10,z0,z1,.002),box(x0,x1,y,y+.10,z0,z0+.01,.002),box(x0,x1,y,y+.10,z1-.01,z1,.002)],st,.32,1)
    S.add(N,'mirror',quad((x0+.006,y+.95,z1-.10),(0,0,z0-z1+.20),(0,1.08,0)),(1,1,1),.02); S.add(N,'plain',[box(x0+.001,x0+.008,y+.935,y+.95,z0+.09,z1-.09,.002),box(x0+.001,x0+.008,y+2.03,y+2.045,z0+.09,z1-.09,.002)],st,.3,1)
    S.add(N,'plain',tube(bend([(x0+.012,y+.9,z0+.14),(x0+.055,y+.9,z0+.14),(x0+.055,y+.9,z1-.14),(x0+.012,y+.9,z1-.14)],.03),.016,16),st,.28,1)
    S.add(N,'plain',quad((x0,y+H,z0),(x1-x0,0,0),(0,0,z1-z0),4,4),C(236,236,234),.5)
    for xx in(2.7,3.36): S.add(N,'emit',quad((xx-.07,y+H-.004,z0+.25),(.14,0,0),(0,0,z1-z0-.5),1,3),(1,.96,.88),.4,0,4)
    # front returns, sill
    S.add(N,'plain',[box(x1-.02,x1+.02,y,y+H,z0,66.15,.003),box(x1-.02,x1+.02,y,y+H,67.05,z1,.003),box(x1-.02,x1+.02,y+2.05,y+H,66.15,67.05,.003),box(x1-.02,x1+.045,y-.03,y+.002,66.12,67.08,.002)],st,.32,1)
    # operating panel on the south wall near the door (faces north)
    px,pz=3.42,z1; S.add(N,'plain',box(px-.10,px+.10,y+.80,y+1.72,pz-.016,pz,.005),C(206,206,204),.28,1); S.add(N,'plain',box(px-.075,px+.075,y+1.53,y+1.68,pz-.0185,pz-.015,.002),C(12,12,14),.12)
    for i in range(10):
        bx,by=px+.040-(i%2)*.080,y+.98+(i//2)*.095; S.add(N,'plain',cyl(.0235,.010,28,.003,'z').move(bx,by,pz-.020),C(214,214,212),.3,1); a,b,c,d=(i/16,1-(1536+128)/2048,(i+1)/16,1-1536/2048); pic(S,N,(bx+.019,by-.019,pz-.0256),(-.038,0,0),(0,.038,0),(a+.008,b+.008,c-.008,d-.008),.4); S.anchor(f'lift_btn_{i-2}',bx,by,pz-.03,0,parent='LIFT')
    pic(S,N,(px+.05,y+.84,pz-.0165),(-.10,0,0),(0,.10,0),CELL(6,2),.5)
    for nm,yy in(('LIFT_DISPLAY',0),): S.node(nm,(px,y+1.605,pz-.019),N); m=quad((px+.07,y+1.535,pz-.019),(-.14,0,0),(0,.14,0)); m.uv=np.array([[0,0],[0,1],[1,0],[1,1]]); S.add(nm,'emit',m,(1,1,1),.3,0,15)
    # cabin doors (two panels, centre opening) and landing doors
    for k,(a,b) in enumerate(((66.15,66.60),(66.60,67.05))):
        nm=f'LIFT_DOOR_{k}'; S.node(nm,(3.77,y,(a+b)/2),N,extras=dict(slide=-1 if k==0 else 1)); S.add(nm,'steel',box(3.755,3.785,y+.006,y+2.06,a+.001,b-.001,.003,1,(1,8,2),grain=1),C(214,214,212),.3)
        nm=f'LDOOR_{k}'; S.node(nm,(3.84,y,(a+b)/2),None,extras=dict(slide=-1 if k==0 else 1)); S.add(nm,'steel',box(3.825,3.860,y+.006,y+2.06,a+.001,b-.001,.003,1,(1,8,2),grain=1),C(206,208,208),.3)
    S.lamp('lift',(3.03,y+H-.03,66.6),(.9,.5),11,temp=3800); S.nodes[N].extras.update(half=[.70,1.08,.55],stops=[round(F0+k*ST,3) for k in range(-2,8)],names=['T','K','E']+[str(i) for i in range(1,8)])
    S.add('LIFT_CALL','plain',cyl(.020,.008,26,.0025,'x').move(X0+.016,y+1.06,67.25),C(236,236,234),.3); S.node('LIFT_CALL').pivot=np.array([0,0,0.]); S.add('LIFT_CALL_LED','emit',tube([(X0+.0165,y+1.06+.0235*math.cos(t),67.25+.0235*math.sin(t)) for t in np.linspace(0,2*PI,24,endpoint=False)],.0022,6,closed=True),(1,.55,.2),.4,0,5)
    S.node('LIFT_LANDING_DISPLAY',(X0+.0135,y+1.155,67.25)); m=quad((X0+.0135,y+1.125,67.285),(0,0,-.07),(0,.06,0)); m.uv=np.array([[0,.07],[0,.93],[1,.07],[1,.93]]); S.add('LIFT_LANDING_DISPLAY','emit',m,(1,1,1),.3,0,15)
def garage(S):
    N='GARAGE'; y=GY; x0,x1,z0,z1=11.0,27.4,54.0,82.0; H=2.45; r=(x0,x1,z0,z1); cw=C(232,232,226)
    room(S,N,r,y,H,'epoxy','concrete','concrete',cw,C(214,216,216),C(238,238,234),holes=dict(n=[(17.2,21.2,0,2.25)],w=[(68.45,69.45,0,2.08)]),dens=.42)
    reveal(S,N,'z',53.75,54.0,17.2,21.2,y,y+2.25,cw,bottom='epoxy',mat='concrete'); reveal(S,N,'x',10.8,11.0,68.45,69.45,y,y+2.08,cw,bottom='epoxy')
    # coloured band for orientation
    band=C(64,120,124)
    for o,u,h in(((x0+.003,y+.95,z1),(0,0,70.0-z1),.35),((x0+.003,y+.95,68.0),(0,0,z0-68.0),.35),((x1-.003,y+.95,z0),(0,0,z1-z0),.35),((x1,y+.95,z1-.003),(x0-x1,0,0),.35)): S.rect(N,'plaster',o,u,(0,h,0),(),band,.5,dens=.3)
    # columns with bumper stripes and beams
    bays=[]; cz=[55.2+2.5*i for i in range(6)]; 
    for x in(16.0,22.4):
        for z in(57.7,62.7,67.7,70.3 if x<20 else 72.7,75.3 if x<20 else 77.7,80.3 if x<20 else 80.3):
            if x>20 and z==80.3: continue
            S.add(N,'concrete',box(x-.15,x+.15,y,y+H,z-.15,z+.15,.018,2,(1,10,1),grain=1),cw,.85); S.collide(x-.15,x+.15,y,y+H,z-.15,z+.15)
            for k in range(5): S.add(N,'plain',box(x-.153,x+.153,y+.25+k*.16,y+.33+k*.16,z-.153,z+.153,.018,2),C(232,182,40) if k%2==0 else C(30,30,32),.5)
    for z in(57.7,62.7,67.7,72.7,77.7): 
        for o,u,v in(((x0,y+H-.28,z-.14),(0,0,.28),(x1-x0,0,0)),): S.rect(N,'concrete',(x0,y+H-.28,z-.14),(x1-x0,0,0),(0,0,.28),(),cw,.85,dens=.35); S.rect(N,'concrete',(x1,y+H-.28,z-.14),(x0-x1,0,0),(0,.28,0),(),cw,.85,dens=.35); S.rect(N,'concrete',(x0,y+H-.28,z+.14),(x1-x0,0,0),(0,.28,0),(),cw,.85,dens=.35)
    # bay markings and numbers
    line=C(236,236,230); wb=[(55.2+2.5*i,55.2+2.5*(i+1)) for i in range(5)]+[(70.3+2.5*i,70.3+2.5*(i+1)) for i in range(4)]; eb=[(55.2+2.5*i,55.2+2.5*(i+1)) for i in range(10)]; L=[]; num=1
    for side,lst in(('w',wb),('e',eb)):
        a,b=(11.15,16.1) if side=='w' else (22.3,27.25)
        for z in sorted({q for p in lst for q in p}): L.append(box(a,b,y+.0008,y+.0022,z-.05,z+.05,.0005,1,(8,1,1)))
        for p in lst:
            z=(p[0]+p[1])/2; xx=15.55 if side=='w' else 22.85; u0=((num-1)%16)/16; v1=1-(1024+(num-1)//16*128)/2048; S.node(N); sgn=1 if side=='w' else -1
            m=quad((xx+.0,y+.003,z+.17*1)if side=='w' else (xx,y+.003,z-.17),(0,0,-.34*sgn),(-.34*sgn,0,0)); m=face4([(xx,y+.003,z+.17*sgn),(xx,y+.003,z-.17*sgn),(xx-.34*sgn,y+.003,z-.17*sgn),(xx-.34*sgn,y+.003,z+.17*sgn)],(0,1,0),[[u0,v1-1/16],[u0+1/16,v1-1/16],[u0+1/16,v1],[u0,v1]]); S.add(N,'decal',m,line,.5)
            bays.append(dict(no=num,x=13.65 if side=='w' else 24.75,z=z,y=y,side=side)); num+=1
            S.add(N,'plain',rbox(.12,.09,1.7,.02,2).move(11.55 if side=='w' else 26.85,y+.045,z),C(40,40,42),.85)
    S.add(N,'plain',L,line,.55)
    for zz in(60,74): # direction arrows in the aisle
        S.add(N,'plain',[box(19.13,19.27,y+.0008,y+.0022,zz-.9,zz+.7,.0005),Mesh([[18.9,y+.0022,zz-.9],[19.5,y+.0022,zz-.9],[19.2,y+.0022,zz-1.6]],[[0,1,0]]*3,[[0,0]]*3,[[0,1,2]])],line,.55)
    mm=S.nodes[N].parts['plain'][-1]; n=np.cross(mm.p[mm.f[:,1]]-mm.p[mm.f[:,0]],mm.p[mm.f[:,2]]-mm.p[mm.f[:,0]]); bad=(n*mm.n[mm.f[:,0]]).sum(1)<0; mm.f[bad]=mm.f[bad][:,::-1]
    # lights, tray, pipes, sprinklers
    for zz in np.arange(56.3,81,3.55):
        for xx in(13.6,19.2,24.8): batten(S,N,xx,y+H,zz,1.45,'z'); S.lamp('garage',(xx,y+H-.09,zz),(.1,1.4),20,temp=4000)
    S.add(N,'plain',[tube([(17.05,y+H-.34,z0+.05),(17.05,y+H-.34,z1-.05)],.055,14),tube([(17.25,y+H-.33,z0+.05),(17.25,y+H-.33,z1-.05)],.035,12)],C(150,36,34),.4); S.add(N,'plain',[tube([(21.6,y+H-.32,z0+.05),(21.6,y+H-.32,z1-.05)],.045,12)],C(188,190,190),.35,1)
    tr=[box(21.85,21.855,y+H-.30,y+H-.24,z0+.05,z1-.05,.001),box(22.05,22.055,y+H-.30,y+H-.24,z0+.05,z1-.05,.001),box(21.85,22.055,y+H-.302,y+H-.298,z0+.05,z1-.05,.001)]+[tube([(21.89+i*.03,y+H-.285,z0+.06),(21.89+i*.03,y+H-.285,z1-.06)],.010,6) for i in range(5)]; S.add(N,'plain',tr[:3],C(180,182,184),.35,1); S.add(N,'plain',tr[3:],C(36,36,38),.6)
    # signs
    S.add(N,'plain',box(18.6,19.8,y+2.27,y+2.44,54.10,54.14,.004),C(24,92,58),.4); pic(S,N,(18.75,y+2.02,55.0),(.9,0,0),(0,.0001,0),CELL(0,0)) if False else None
    pic(S,N,(x0+.012,y+1.55,70.30),(0,0,-.5),(0,.5,0),CELL(1,0),.5,emit=0); pic(S,N,(21.45,y+1.5,z0+.01),(.42,0,0),(0,.42,0),CELL(0,0),.5); pic(S,N,(x0+.012,y+1.5,67.55),(0,0,-.26),(0,.26,0),CELL(3,0),.4)
    ext=[lathe([(0,0),(.075,0),(.08,.01),(.08,.42),(.06,.49),(.025,.51),(.025,.55),(0,.55)],26).move(x0+.11,y+.75,67.42)]; S.add(N,'plain',ext,C(176,22,24),.25); S.add(N,'plain',[tube(bend([(x0+.11,y+1.30,67.42),(x0+.2,y+1.31,67.42),(x0+.2,y+.95,67.40)],.05),.011,10),rbox(.10,.025,.03,.005).move(x0+.13,y+1.32,67.42)],BLACK,.5)
    # EV charger beside the player's bay
    S.add(N,'plain',box(x0,x0+.12,y+1.0,y+1.42,64.9,65.16,.03,3),C(240,240,238),.3); S.add(N,'plain',box(x0+.12,x0+.123,y+1.12,y+1.36,64.95,65.11,.01,2),BLACK,.15); S.add(N,'plain',tube(bend([(x0+.06,y+1.0,65.03),(x0+.07,y+.45,65.05),(x0+.10,y+.35,65.25),(x0+.08,y+.5,65.42),(x0+.05,y+1.15,65.36)],.12),.012,10),C(30,30,32),.5); S.add(N,'emit',box(x0+.1225,x0+.1245,y+1.30,y+1.315,64.98,65.08,.001),(.2,1,.4),.4,0,6)
    # waste corner, bicycles are left to props
    S.collide(x0-.2,x1,y-.25,y,53.6,z1,'concrete'); S.collide(x0,x1,y+H,y+H+.4,z0-.25,z1); wallcol(S,'x',x0-.2,x0,z0,z1,y,y+H,[(68.45,69.45,y+2.08)]); wallcol(S,'x',x1,x1+.2,z0,z1,y,y+H); wallcol(S,'z',z1,z1+.2,x0,x1,y,y+H); wallcol(S,'z',z0-.25,z0,x0,x1,y,y+H+.4,[(17.2,21.2,y+2.25)])
    S.bays=bays
def ramp(S):
    """Ramp, retaining walls with copings, collar colliders, sectional door."""
    N='EXT'; r=BS.RAMP; a,b=17.2,21.2; ss=[26,27.75,29.5,33,37,41,45,48,50.5,52.25,53.75]; ys=[BS.ramp_y(s) for s in ss]; cw=C(226,226,221)
    for s0,s1,y0,y1 in zip(ss,ss[1:],ys,ys[1:]): S.rect(N,'ramp',(a,y0,s0),(0,y1-y0,s1-s0),(b-a,0,0),(),(1,1,1),.9,rot=False,uvo=None,dens=.35); S.col.append(dict(ramp2=[a-.1,b+.1,s0,y0,s1,y1],s='asphalt'))
    # gutter stripe along both edges
    top=lambda s:max(7.98,BS.ramp_y(s)+.20) if s>27.5 else 7.98
    for x,nx in((a,1),(b,-1)):
        for s0,s1,y0,y1 in zip(ss,ss[1:],ys,ys[1:]):
            lo=min(y0,y1)-.05; S.rect(N,'concrete',*(((x,lo,s1),(0,0,s0-s1),(0,7.98-lo,0)) if nx>0 else ((x,lo,s0),(0,0,s1-s0),(0,7.98-lo,0))),(),cw,.85,dens=.35)
        q=sorted((x+nx*.01,x-nx*.25)); S.add(N,'concrete',box(q[0],q[1],7.93,8.05,26.0,54.05,.012,1,(1,1,24)),C(236,236,232),.85); S.collide(*q,3.5,8.05,25.9,54.0); q2=sorted((x-nx*.25,x-nx*1.95)); S.collide(*q2,7.55,7.80,25.0,55.9,'grass')
        # safety railing on the coping
        rx=x-nx*.12; P=[(rx,8.05,z) for z in np.linspace(28.2,53.95,15)]; S.add(N,'plain',[tube([p,(p[0],p[1]+.95,p[2])],.020,10) for p in map(np.array,P)]+[tube([(rx,8.05+h,28.2),(rx,8.05+h,53.95)],rr,12) for h,rr in((.95,.024),(.62,.010),(.33,.010))],C(92,96,98),.4,.7); S.collide(rx-.04,rx+.04,8.05,9.05,28.1,54.2,'metal')
    # portal head wall
    S.rect(N,'concrete',(b,GY+2.25,53.75),(a-b,0,0),(0,8.05-GY-2.25,0),(),cw,.85,dens=.5); S.add(N,'concrete',box(a-.25,b+.25,7.93,8.05,53.72,54.05,.012,1,(8,1,1)),C(236,236,232),.85); S.collide(a-.3,b+.3,GY+2.25,8.05,53.75,54.0); S.collide(a-1.95,b+1.95,7.55,7.80,54.0,56.0,'grass')
    rx=53.9; S.add(N,'plain',[tube([(x,8.05,rx),(x,9.0,rx)],.020,10) for x in np.linspace(a+.1,b-.1,4)]+[tube([(a-.12,8.05+h,rx),(b+.12,8.05+h,rx)],rr,12) for h,rr in((.95,.024),(.62,.010),(.33,.010))],C(92,96,98),.4,.7); S.collide(a,b,8.05,9.05,rx-.04,rx+.04,'metal')
    # channel drain in front of the door, portal lights, sign
    S.add(N,'plain',[box(a,b,GY+.001,GY+.008,53.46,53.60,.002)]+[box(a+.02+i*.05,a+.045+i*.05,GY+.008,GY+.011,53.48,53.58,.001) for i in range(int((b-a)/.05)-1)],C(96,98,98),.4,1)
    for x in(a+.5,b-.5): S.add(N,'plain',box(x-.14,x+.14,GY+2.55,GY+2.66,53.62,53.75,.02,2),C(70,72,74),.4); S.add(N,'emit',box(x-.11,x+.11,GY+2.545,GY+2.552,53.64,53.73,.002),(1,.95,.85),.4,0,7)
    S.add(N,'plain',box(18.55,19.85,GY+2.85,GY+3.05,53.735,53.75,.004),C(36,38,42),.5); c=CELL(7,2); pic(S,N,(19.8,GY+2.87,53.734),(-1.2,0,0),(0,.16,0),(c[0],c[1]+.055,c[2],c[3]-.055),.5)
    pic(S,N,(20.9,GY+1.35,53.749),(-.0001,0,0),(0,.0001,0),CELL(0,0)) if False else None
    # traffic mirror / key post beside the lane
    S.add(N,'plain',[tube([(a+.12,BS.ramp_y(47),47.),(a+.12,BS.ramp_y(47)+1.1,47.)],.03,14),box(a+.05,a+.19,BS.ramp_y(47)+1.02,BS.ramp_y(47)+1.24,46.93,47.05,.02,2)],C(214,170,46),.4)
    # sectional door: 5 panels, animated along a track
    n=5; h=2.25/n; T=C(214,216,215)
    for i in range(n):
        nm=f'GDOOR_{i}'; S.node(nm,(19.2,GY+i*h,53.88),None,extras=dict(panel=i,h=h)); S.add(nm,'plain',box(17.2+.01,21.2-.01,GY+i*h-.002,GY+(i+1)*h+.002,53.86,53.90,.004,1,(16,2,1)),T,.5)
        for q in range(3): S.add(nm,'plain',box(17.22,21.18,GY+i*h+.10+q*.11,GY+i*h+.106+q*.11,53.8565,53.8605,.0015,1,(8,1,1)),C(170,172,172),.5)
        if i==3:
            for q in range(4): xx=17.75+q*.97; S.add(nm,'frost',box(xx-.30,xx+.30,GY+i*h+.09,GY+(i+1)*h-.09,53.852,53.908,.02,2),(1,1,1),.4)
        if i==0: S.add(nm,'plain',box(17.21,21.19,GY+.0,GY+.02,53.865,53.895,.008,2),BLACK,.9)
    S.add(N,'plain',[tube(bend([(x,GY+.05,54.02),(x,GY+2.28,54.02),(x,GY+2.33,54.3),(x,GY+2.33,56.3)],.25,10),.018,8) for x in(17.24,21.16)],C(186,188,190),.35,1); S.add(N,'plain',[box(18.95,19.45,GY+2.28,GY+2.40,56.0,56.5,.03,2),box(19.17,19.23,GY+2.33,GY+2.36,54.2,56.0,.003)],C(60,62,66),.45)
def porch(S):
    """Entrance building d307 with letter boxes."""
    N='EXT'; I='PORCH'; x0,x1,z0,z1=11.53,19.58,65.19,68.09; y=EY; H=2.42; wl=C(240,239,233); yr=10.64
    room(S,I,(x0,x1-.25,z0+.18,z1-.18),y,H,'terrazzo',wt=wl,holes=dict(w=[(65.3,67.9,0,2.22)],e=[(65.37,67.91,0,2.30)]),ft=(1,1,1),rough=.8)
    X,Z,hz=x1,z0,z1-z0; out=C(232,229,221)
    S.rect(N,'concrete',(X,6.9,z0),(x0-X,0,0),(0,yr-6.9,0),(),out,.9,dens=.5); S.rect(N,'concrete',(x0,6.9,z1),(X-x0,0,0),(0,yr-6.9,0),(),out,.9,dens=.5); S.rect(N,'concrete',(X,6.9,z1),(0,0,-hz),(0,yr-6.9,0),[(z1-67.91,z1-65.37,y-6.9,y-6.9+2.30)],out,.9,dens=.5); S.rect(N,'concrete',(x0,yr,z0),(0,0,hz),(X-x0,0,0),(),C(150,148,144),.95,dens=.3)
    reveal(S,N,'x',x1-.25,x1,65.37,67.91,y,y+2.30,out,bottom='terrazzo',mat='concrete')
    S.add(N,'concrete',box(x1-.05,x1+.9,yr-.17,yr+.03,z0-.1,z1+.1,.012,1,(4,1,6)),out,.9); S.add(N,'concrete',box(x1,x1+1.3,y-.35,y-.02,z0,z1,.012,1,(4,1,6)),C(206,204,198),.9)
    # glazed front: fixed panes and door
    fx=19.45; an=ANTH
    for z in(65.395,66.50,67.885): S.add(N,'plain',box(fx-.035,fx+.035,y,y+2.30,z-.03,z+.03,.004),an,.4,.6)
    S.add(N,'plain',[box(fx-.035,fx+.035,y+2.24,y+2.30,65.37,67.91,.004),box(fx-.035,fx+.035,y,y+.06,65.42,66.48,.004)],an,.4,.6); S.add('EXT_GLASS','glass',face4([(fx,y+.06,65.42),(fx,y+.06,66.47),(fx,y+2.24,66.47),(fx,y+2.24,65.42)],(1,0,0)),(1,1,1),.03)
    door(S,'D_ENTRY','x',fx,66.53,67.855,y+.005,2.23,hinge='hi',inner=1,thick=.07,frame=False,glass=True,leaf=an,label='Haustür',leaf_t=.06,leafrough=.4)
    # letter boxes on the north wall (faces south), bench, notice board, mat, lights
    zc=z0+.18; n=0
    for i in range(6):
        for j in range(3): xx=12.5+i*.37; yy=y+.72+j*.30; S.add(I,'plain',box(xx,xx+.355,yy,yy+.288,zc,zc+.30,.004),C(206,208,208),.35,.9); S.add(I,'plain',[box(xx+.03,xx+.325,yy+.215,yy+.245,zc+.299,zc+.3035,.002)],C(60,62,64),.4,.8); S.add(I,'plain',[box(xx+.05,xx+.16,yy+.15,yy+.175,zc+.2995,zc+.3015,.0008)],C(250,250,246),.5); S.add(I,'plain',cyl(.009,.006,14,.0015,'z').move(xx+.31,yy+.12,zc+.302),C(160,160,160),.3,1)
    S.add(I,'plain',box(12.45,14.77,y+.60,y+.70,zc,zc+.30,.004),C(90,94,96),.4,.5)
    pic(S,I,(16.0,y+1.2,zc+.004),(.5,0,0),(0,.5,0),CELL(5,2),.6); S.add(I,'rug',box(17.3,19.2,y+.001,y+.010,65.75,67.5,.004,1,(10,1,8)),C(84,82,80),.9)
    for xx in(13.3,16.9): S.add(I,'emit',lathe([(0,-.062),(.14,-.061),(.17,-.045),(.17,0)],36).move(xx,y+H,66.64),(1,.93,.82),.5,0,2); S.lamp('core',(xx,y+H-.08,66.64),.3,16,temp=3500)
    # bell panel outside on the east wall
    pic(S,N,(x1+.0125,y+1.15,65.33),(0,0,-.0001),(0,.0001,0),CELL(5,0)) if False else None
    S.collide(x0-.35,x1+1.3,y-.3,y,z0,z1,'tile'); S.collide(x0,x1,y+H,yr,z0,z1); S.collide(x0,x1,y-.5,yr,z0,z0+.18); S.collide(x0,x1,y-.5,yr,z1-.18,z1); S.collide(x1-.2,x1-.05,y,y+2.3,65.3,66.53); S.collide(x1-.2,x1-.05,y,y+2.3,67.86,68.0); S.collide(12.45,14.8,y,y+1.7,zc,zc+.31); S.collide(x1-.25,x1,y+2.3,yr,z0,z1)
