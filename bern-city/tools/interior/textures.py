"""Generates all tileable PBR texture sets and the picture atlases (numpy/scipy only). out: test-out/interior/tex/<name>_{c,n,o}.png ; o = AO,roughness,metal
python tools/interior/textures.py [name ...]"""
import numpy as np, os, sys, math
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from scipy import ndimage as ndi
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../test-out/interior/tex'); os.makedirs(OUT,exist_ok=True)
N=1024; Y,X=np.meshgrid(np.arange(N)/N,np.arange(N)/N,indexing='ij')
def noise(beta=1.0,seed=0,sx=1.,sy=1.,lo=0,n=N):
    """Periodic noise with 1/f^beta spectrum, zero mean, unit variance. sx, sy > 1 stretch along x / y."""
    r=np.random.default_rng(seed); w=np.fft.rfft2(r.standard_normal((n,n))); fy=np.fft.fftfreq(n)[:,None]*n*sy; fx=np.fft.rfftfreq(n)[None]*n*sx; f=np.sqrt(fx**2+fy**2); f[0,0]=1; a=f**-beta; a[f<lo]=0; a[0,0]=0; v=np.fft.irfft2(w*a,(n,n)); return (v-v.mean())/v.std()
def blur(a,s): return ndi.gaussian_filter(a,s,mode='wrap')
def normal(h,m,strength=1):
    """h in millimetres, m = tile size in metres."""
    k=N/(m*1000)*strength; gx=(np.roll(h,-1,1)-np.roll(h,1,1))/2*k; gy=(np.roll(h,-1,0)-np.roll(h,1,0))/2*k; n=np.stack([-gx,gy,np.ones_like(h)],-1); return n/np.linalg.norm(n,axis=-1,keepdims=True)
def srgb(c): c=np.clip(c,0,1); return np.where(c<=.0031308,c*12.92,1.055*c**(1/2.4)-.055)
def save(name,c,h,m,rough,ao=None,metal=0,strength=1):
    c=np.broadcast_to(c,(N,N,3)) if np.ndim(c)!=3 else c
    if ao is None: d=blur(h,6)-h; ao=np.clip(1-np.maximum(d,0)*.35,0.3,1)
    Image.fromarray((srgb(c)*255+.5).astype('u1')).save(f'{OUT}/{name}_c.png'); Image.fromarray(((normal(h,m,strength)*.5+.5)*255+.5).clip(0,255).astype('u1')).save(f'{OUT}/{name}_n.png'); o=np.stack([np.broadcast_to(np.asarray(q,float),(N,N)) for q in(ao,rough,metal)],-1); Image.fromarray((o.clip(0,1)*255+.5).astype('u1')).save(f'{OUT}/{name}_o.png'); print(name,'mean',c.reshape(-1,3).mean(0).round(3),flush=True)
def mix(a,b,t): t=np.asarray(t)[...,None]; return np.asarray(a)*(1-t)+np.asarray(b)*t
def lin(*c): c=np.array(c)/255.; return np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
def oakgrain(seed,ringf=7.,warp=.05,stretch=14):
    """Flat sawn grain along x: cathedral rings in y distorted by stretched noise, plus pores and medullary flecks."""
    w=noise(2.7,seed,stretch*.55,1.); w2=noise(1.3,seed+1,stretch,2); ph=(Y*ringf+w*warp*ringf*1.5+.05*w2)%1; late=np.clip(ph/.8,0,1)**2.2*(1-np.clip((ph-.86)/.14,0,1)); late=blur(late,.8); fib=noise(.55,seed+2,46,.6); por=noise(.25,seed+3,34,.7); por=np.clip((por-1.)*.8,0,1)*(.15+.85*late); tone=noise(1.5,seed+4,6,1); return late,fib,por,tone
def T_floor():
    """Oak planks, matt oil. Tile 2.4 x 1.68 m mapped to a square: 8 rows of 21 cm wide planks, 2.4 m pattern length."""
    c=np.zeros((N,N,3));h=np.zeros((N,N));ro=np.zeros((N,N)); r=np.random.default_rng(5); rows=8; joints=[]; L=[oakgrain(60+k*7,34,.05,9) for k in range(3)]
    gap=np.zeros((N,N))
    for i in range(rows):
        y0,y1=i*N//rows,(i+1)*N//rows; a=r.random(); cuts=sorted([(a)%1,(a+.36+.2*r.random())%1]); 
        for j,cx in enumerate(cuts):
            x0=int(cx*N); x1=int(cuts[(j+1)%2]*N); xs=np.arange(x0,x1 if x1>x0 else x1+N)%N; k=r.integers(3); sy,sx=r.integers(0,N,2); late,fib,por,tone=[np.roll(q,(sy,sx),(0,1))[:y1-y0][:,xs] for q in L[k]]; t=r.normal(0,1)
            base=mix(lin(205,180,148),lin(188,160,126),np.clip(.5+.28*t,0,1)*np.ones_like(late)); v=base*(1+.055*tone[...,None]+.035*fib[...,None]); v=mix(v,v*lin(222,204,180),late*.6); v=mix(v,v*.5,por*.55); ix=np.ix_(np.arange(y0,y1),xs); c[ix]=v; h[ix]=-.05*por-.03*late+.012*fib+.02*t; ro[ix]=.50+.05*fib*.5+.10*por-.03*late
            e=np.abs((X*N-x0+N/2)%N-N/2); gap[y0:y1]=np.maximum(gap[y0:y1],np.clip(1.6-e[y0:y1],0,1.4))
        e=np.abs(np.arange(N)-y0); e=np.minimum(e,N-e); gap=np.maximum(gap,np.clip(1.6-e,0,1.4)[:,None])
    g=np.clip(gap,0,1); c=mix(c,c*.28,g*.85); save('floor_oak',c,h-.9*blur(gap,.6),2.1,ro+.2*g,1-.5*g)
def T_oak():
    late,fib,por,tone=oakgrain(11,26,.06,9); v=lin(204,176,140)*(1+.06*tone[...,None]+.04*fib[...,None]); v=mix(v,v*lin(222,202,176),late*.6); v=mix(v,v*.5,por*.6); save('oak',v,-.06*por-.03*late+.015*fib,.9,.46+.08*por+.02*fib)
def T_plaster():
    """Painted roller finish on abrasion plaster, neutral."""
    a=noise(.35,1,lo=40); a=blur(a,1.2); a/=a.std(); b=noise(1.5,2); h=.045*a+.03*b; c=np.ones((N,N,3))*.80*(1+.006*b[...,None]); save('plaster',c,h,.5,.9+.02*a)
def T_linen():
    """Washed linen weave, neutral; 24 cm tile."""
    n=132; jx=noise(1.1,3,1,6)*.16; jy=noise(1.1,4,6,1)*.16; tx=noise(.6,5,.6,30); ty=noise(.6,6,30,.6); u=(X+jx/n)*n; v=(Y+jy/n)*n; wu=np.abs(np.sin(PI*u))*(1+.16*tx); wv=np.abs(np.sin(PI*v))*(1+.16*ty); over=((np.floor(u)+np.floor(v))%2); h=np.where(over>0,wu**.8*(.55+.45*np.sin(PI*(v%1))),wv**.8*(.55+.45*np.sin(PI*(u%1)))); big=noise(1.5,7)
    sl=np.clip(tx*.5+ty*.5,-2,2); c=.74*(.76+.26*blur(h,.7)+.022*sl+.012*big)[...,None]*np.array([1,.99,.97]); save('linen',c,.16*h+.02*big,.24,.93,np.clip(.72+.36*h,0,1))
def T_knit():
    """Chunky boucle/woven upholstery, 30 cm tile."""
    r=np.random.default_rng(8); n=74; g=np.stack(np.meshgrid(np.arange(n),np.arange(n),indexing='ij'),-1).reshape(-1,2)+r.normal(0,.22,(n*n,2)); g=g/n%1; h=np.zeros((N,N)); P=(g*N); R=9
    for (py,px),s,a in zip(P,r.uniform(.75,1.15,len(P)),r.uniform(0,PI,len(P))):
        iy=np.arange(int(py)-R,int(py)+R+1); ix=np.arange(int(px)-R,int(px)+R+1); dy=(iy-py)[:,None]; dx=(ix-px)[None]; u=dx*math.cos(a)+dy*math.sin(a); v=-dx*math.sin(a)+dy*math.cos(a); q=1-(u/8.6)**2-(v/6.4)**2; b=np.sqrt(np.clip(q,0,1))*s*(1+.10*np.sin(u*2.1+v*.9)); k=np.ix_(iy%N,ix%N); h[k]=np.maximum(h[k],b)
    f=noise(.2,9,lo=60); big=noise(1.3,10); c=.72*(.74+.27*h+.03*f+.02*big)[...,None]*np.array([1,.985,.96]); save('knit',c,1.15*h+.05*f,.30,.95,np.clip(.45+.6*h,0,1))
def T_rug():
    """Low wool pile with tone-on-tone lines, 1 m tile."""
    f=noise(.15,12,lo=70); m=noise(.8,13,lo=6); n=96; row=.5+.5*np.cos(2*PI*(Y*n+.03*m*3)); t=.5+.5*np.cos(2*PI*X*128+PI*np.floor(Y*n)); h=row*(.6+.4*t)+.12*f; c=.70*(.66+.28*h+.04*m+.04*f)[...,None]*np.array([1,.97,.92]); save('rug',c,2.2*h,1.0,.97,np.clip(.55+.5*h,0,1))
def tiles(nx,ny,off,g):
    """Distance to joints in cells; returns (id, edge distance in tile-square units 0..)."""
    v=Y*ny; iy=np.floor(v).astype(int); u=X*nx+off*(iy%2); ix=np.floor(u).astype(int)%nx; fu,fv=u%1,v%1; d=np.minimum(np.minimum(fu,1-fu)/nx,np.minimum(fv,1-fv)/ny); return ix+iy*nx,d,fu,fv
def T_tile_floor():
    """60 cm porcelain tiles in warm grey stone, 1.2 m tile."""
    id,d,_,_=tiles(2,2,0,0); r=np.random.default_rng(3); a=noise(1.7,20); b=noise(1.0,21,lo=8); vein=np.exp(-np.abs(noise(1.9,22,1.6,.8))*16); k=np.zeros((N,N)); va=r.normal(0,1,4)[id]
    for q in range(4): k=np.where(id==q,np.roll(a+.35*b,(q*311,q*197),(0,1)),k)
    c=lin(176,170,160)*(1+.075*k+.03*va)[...,None]; c=mix(c,lin(206,200,190),vein*.35); m=np.clip((.00175-d)*N*1.1,0,1); c=mix(c,lin(150,144,135)*(1+.05*b[...,None]),m); save('tile_floor',c,-.9*blur(m,.8)+.02*b,1.2,.42+.05*k*.3+.35*m,1-.35*m)
def T_tile_wall():
    """Handmade glossy wall tiles 6.5 x 20 cm, half bond, 60 x 65 cm tile."""
    id,d,fu,fv=tiles(3,10,.5,0); n=30; r=np.random.default_rng(4); t=r.normal(0,1,(n,4)); a=noise(1.5,23,lo=2); m=np.clip((.0022-d)*N*.9,0,1); round_=np.clip(1-d*N/9,0,1)**2; tilt=(fu-.5)*t[id,0]*.35+(fv-.5)*t[id,1]*.16; c=.83*(1+.035*t[id,2]+.018*a)[...,None]*(np.array([.97,.985,.965])+.012*t[id,3][...,None]*np.array([1,0,-1])); c=mix(c,np.array([.60,.59,.56]),m); save('tile_wall',c,.16*a+tilt-.35*round_-.9*blur(m,.7),.62,.13+.05*np.clip(a,0,2)*.4+.7*m,1-.3*m)
def T_terrazzo():
    """Polished terrazzo, 80 cm tile."""
    r=np.random.default_rng(6); c=np.ones((N,N,3))*lin(188,184,176)*(1+.02*noise(1.2,24)[...,None]); pal=np.array([lin(228,224,214),lin(120,116,110),lin(168,148,126),lin(90,92,96),lin(208,196,178),lin(150,160,154)]); big=Image.new('RGB',(N,N))
    for s,cnt in((17,210),(10,800),(5.5,2600),(2.8,5200)):
        for _ in range(cnt):
            x,y=r.random(2)*N; k=r.integers(5,8); a=np.sort(r.random(k))*2*PI; q=s*r.uniform(.5,1.15,k); R=int(s*1.3)+1; iy=np.arange(int(y)-R,int(y)+R+1); ix=np.arange(int(x)-R,int(x)+R+1); dy=(iy-y)[:,None];dx=(ix-x)[None]; ang=np.arctan2(dy,dx)%(2*PI); rad=np.interp(ang.ravel(),np.r_[a-2*PI,a,a+2*PI],np.tile(q,3)).reshape(ang.shape); w=np.clip(rad-np.hypot(dx,dy)+.5,0,1)[...,None]; kx=np.ix_(iy%N,ix%N); c[kx]=c[kx]*(1-w)+pal[r.choice(6,p=[.32,.17,.15,.10,.16,.10])]*r.uniform(.88,1.1)*w
    save('terrazzo',c,.006*noise(.8,25),.8,.27+.03*noise(1.3,26))
def T_concrete():
    """Painted/fair-faced concrete with board marks and pinholes, 2 m tile."""
    a=noise(1.7,27);b=noise(.9,28,lo=10);f=noise(.3,29,lo=80); r=np.random.default_rng(7); pin=np.zeros((N,N)); k=r.random((N,N))>.9993; pin=np.clip(ndi.maximum_filter(k.astype(float),3,mode='wrap')*1.,0,1); pin=blur(pin,.7); s=np.clip((.0012-np.abs((X*2)%1-.5)/2)*N,0,1)+np.clip((.0012-np.abs(Y-.5))*N,0,1); s=np.clip(s,0,1); st=np.clip(noise(1.5,30,.7,6),0,3); c=lin(178,176,171)*(1+.055*a+.025*b+.012*f-.025*st)[...,None]; c=mix(c,c*.5,np.clip(pin*1.4,0,1)); c=mix(c,c*.72,s*.6); save('concrete',c,.10*b+.03*f-1.1*pin-.5*s,2.,.86-.03*a,1-.4*np.clip(pin,0,1)-.15*s)
def T_epoxy():
    """Worn garage floor coating, grey, 3 m tile."""
    a=noise(1.7,31);b=noise(1.1,32,lo=6); f=noise(.3,33,lo=90); scr=.4*np.clip(noise(.5,34,1,14)-2.2,0,1)+np.clip(noise(.9,35,2,10)-2.,0,1); dr=np.clip(a-1.1,0,1.5); c=lin(128,131,131)*(1+.05*a+.035*b+.012*f)[...,None]; c=mix(c,lin(66,66,66),np.clip(scr*.35+dr*.22,0,.6)); save('epoxy',c,.05*f+.05*b,3.,np.clip(.40+.10*b*.5+.06*a+.2*scr,.16,.95))
def T_ramp():
    """Broom-grooved concrete for the ramp, 1 m tile, grooves across x."""
    g=np.clip(np.cos(2*PI*Y*24)*2.4-1.1,0,1); a=noise(1.6,36);f=noise(.3,37,lo=60);b=noise(1,38,lo=8); c=lin(150,148,143)*(1+.05*a+.03*b+.03*f-.30*g)[...,None]; save('ramp',c,.25*f+.1*b-3.2*blur(g,.8),1.,.88,1-.4*g)
def T_metal():
    b=noise(.15,40,90,.5); b2=noise(.6,41,40,.5); save('steel',np.ones((N,N,3))*lin(200,200,198)*(1+.03*b+.02*b2)[...,None],.006*b,.3,.34+.05*b+.03*b2,1,1)
def T_leather():
    r=np.random.default_rng(9); p=(np.stack(np.meshgrid(np.arange(90),np.arange(90),indexing='ij'),-1).reshape(-1,2)+r.random((8100,2)))/90*N; from scipy.spatial import cKDTree; d,_=cKDTree(p%N,boxsize=N).query(np.stack([Y.ravel()*N,X.ravel()*N],1),k=2); e=(d[:,1]-d[:,0]).reshape(N,N); h=np.clip(e/4.5,0,1)**.6; a=noise(1.5,42); save('leather',.72*(.84+.16*h+.035*a)[...,None]*np.ones(3),.22*h+.02*a,.18,.50-.1*h)
def T_stone():
    """Quartz composite worktop, light warm grey, 1 m tile."""
    a=noise(1.6,43); sp=noise(.05,44,lo=150); sp2=blur(noise(.05,45),1.1); sp2/=sp2.std(); c=lin(214,210,203)*(1+.02*a)[...,None]; c=mix(c,lin(150,146,140),np.clip(sp-1.9,0,1)*.8); c=mix(c,lin(120,112,104),np.clip(sp2-2.5,0,1)*.9); c=mix(c,lin(244,242,238),np.clip(-sp2-2.3,0,1)); save('stone',c,.004*sp,1.,.24+.02*a)
FONT='/usr/share/fonts/opentype/inter/'
def font(n,s): return ImageFont.truetype(FONT+n+'.otf',s)
def T_print():
    """Atlas 2048: 8 x 8 cells of 256: pictures, book covers, signs, screens, labels. See CELLS in furn.py."""
    S=2048; im=Image.new('RGB',(S,S),(240,238,232)); d=ImageDraw.Draw(im); r=np.random.default_rng(1)
    def paste(a,x,y): im.paste(Image.fromarray((np.clip(a,0,1)*255).astype('u1')),(x,y))
    # 0: alpine landscape 512x512 at (0,0), painted in layers
    n=512; yy,xx=np.meshgrid(np.linspace(0,1,n),np.linspace(0,1,n),indexing='ij'); sky=np.stack([.93-.20*(1-yy)*1.1,.86-.06*(1-yy),.78+.10*(1-yy)],-1); a=sky
    def ridge(seed,base,amp,b):
        rr=np.random.default_rng(seed); f=np.fft.rfft(rr.standard_normal(2048)); k=np.arange(len(f)); k[0]=1; v=np.fft.irfft(f*k**-b)[:n]; v=(v-v.min())/(v.max()-v.min()); return base-amp*v
    for s,base,amp,b,col in((1,.56,.30,1.15,(.66,.70,.76)),(2,.66,.18,1.2,(.48,.55,.62)),(3,.76,.14,1.3,(.33,.42,.46)),(4,.88,.12,1.5,(.20,.30,.30)),(5,1.0,.10,1.7,(.12,.19,.19))):
        h=ridge(s+20,base,amp,b); m=np.clip((yy-h[None,:])*n/1.5,0,1)[...,None]; tex=1+.05*noise(.9,s+70,n=n)[...,None]; sh=np.clip((yy-h[None,:])*3,0,1)[...,None]; a=a*(1-m)+m*(np.array(col)*tex*(1-sh*.0)+sh*.16)
    paste(a*(1+.02*noise(.3,80,n=n))[...,None],0,0)
    # 1: abstract shapes at (512,0)
    q=Image.new('RGB',(1024,1024),(238,231,219)); dq=ImageDraw.Draw(q); dq.ellipse((180,150,700,670),fill=(196,106,72)); dq.pieslice((330,420,960,1050),180,360,fill=(44,66,74)); dq.rectangle((120,735,960,760),fill=(44,66,74)); dq.ellipse((610,230,820,440),outline=(70,60,52),width=9); 
    for k in range(9): dq.arc((90+k*24,560+k*24,620-k*24,1090-k*24),180,360,fill=(214,168,110),width=7)
    q=np.asarray(q.resize((512,512),Image.LANCZOS))/255.; paste(q*(1+.03*noise(.4,81,n=n))[...,None],512,0)
    # 2: Aare/Altstadt line drawing (own sketch) at (1024,0) 512x512
    q=Image.new('RGB',(1024,1024),(246,243,236)); dq=ImageDraw.Draw(q); ink=(38,46,58); x=90
    rr=np.random.default_rng(12)
    while x<930:
        w=int(rr.integers(46,92)); h=int(rr.integers(170,300)); y=640-h; dq.rectangle((x,y,x+w,640),outline=ink,width=4); dq.polygon([(x-5,y),(x+w/2,y-int(rr.integers(40,80))),(x+w+5,y)],outline=ink,width=4)
        for wy in range(y+22,600,44):
            for wx in range(x+10,x+w-16,22): dq.rectangle((wx,wy,wx+11,wy+22),outline=ink,width=2)
        x+=w
    dq.polygon([(560,340),(600,120),(640,340)],outline=ink,width=5); dq.rectangle((562,340,638,640),outline=ink,width=4,fill=(246,243,236))
    for k in range(16): yv=672+k*18; dq.line([(80+i*8,yv+6*math.sin(i*.25+k*1.7)) for i in range(int(rr.integers(60,108)))],fill=(58,104,118),width=3)
    im.paste(q.resize((512,512),Image.LANCZOS),(1024,0)); d.text((1230,452),'BERN',font=font('Inter-Light',30),fill=ink)
    # 3: photo-like leaf print at (1536,0)
    a=np.ones((n,n,3))*np.array([.93,.92,.88]); q=Image.new('L',(n*2,n*2),0); dq=ImageDraw.Draw(q); 
    for k in range(15):
        t=k/14; cx,cy=512+60*math.sin(t*2),900-t*720; 
        for sgn in(-1,1):
            L=330*math.sin(PI*(.15+.8*t))*(1-.25*t); an=-PI/2+sgn*(1.15-.5*t); pts=[]
            for u in np.linspace(0,1,20): w=34*math.sin(PI*u)**.8; pts.append((cx+math.cos(an)*L*u-math.sin(an)*w,cy+math.sin(an)*L*u+math.cos(an)*w))
            for u in np.linspace(1,0,20): w=-34*math.sin(PI*u)**.8; pts.append((cx+math.cos(an)*L*u-math.sin(an)*w,cy+math.sin(an)*L*u+math.cos(an)*w))
            dq.polygon(pts,fill=int(150+90*rr.random()))
    m=np.asarray(q.resize((n,n),Image.LANCZOS))/255.; a=a*(1-m[...,None])+m[...,None]*np.array([.24,.36,.27])*(1+.12*noise(1,82,n=n))[...,None]; paste(a,1536,0)
    # row y=512..768: book spines 2048x256, 64 spines of 32 px
    T=['BERN','Aare','Alpen','Design','Nordwind','Kochen','Atlas','Der Weg','Stadt','Licht','Fotografie','Garten','Reise','Jazz','Holz','Architektur','Seen','Winter','Brot','Form','Sommerzeit','Notizen','Berge','Zeit','Linien','Haus','Farben','Insel','Morgen','Karten','Ruhe','Wald']; cols=[(200,192,178),(52,66,82),(168,74,52),(228,222,210),(84,104,84),(212,168,92),(120,48,50),(40,42,46),(150,164,170),(186,140,110),(236,232,224),(96,82,110),(54,92,98),(206,120,84)]
    for k in range(64):
        c=cols[int(r.integers(len(cols)))]; t=Image.new('RGB',(256,32),c); dt=ImageDraw.Draw(t); lum=sum(c)/3; f=(30,30,32) if lum>130 else (236,230,216); dt.rectangle((8,0,11,32),fill=f) if r.random()<.5 else dt.rectangle((244,0,247,32),fill=f); dt.text((26,5),T[k%32],font=font('Inter-SemiBold' if k%3 else 'Inter-Light',17),fill=f); 
        sh=np.asarray(t)/255.*(1-.28*np.abs(np.linspace(-1,1,32))[:,None,None]**3); im.paste(Image.fromarray((sh*255).astype('u1')).rotate(-90,expand=True),(k*32,512))
    # row y=768: 256 cells
    def cell(i,j,w=256,h=256,bg=(250,250,248)): q=Image.new('RGB',(w*2,h*2),bg); return q,ImageDraw.Draw(q),(i*256,768+j*256)
    def put(q,pos): im.paste(q.resize((q.width//2,q.height//2),Image.LANCZOS),pos)
    q,c,p=cell(0,0,bg=(24,92,58)); c.text((256,210),'AUSFAHRT',font=font('Inter-Bold',84),fill='white',anchor='mm'); c.line((130,350,370,350),fill='white',width=22); c.polygon([(360,300),(440,350),(360,400)],fill='white'); put(q,p)
    q,c,p=cell(1,0,bg=(0,122,72)); c.rectangle((20,20,492,492),outline='white',width=8); c.rectangle((290,110,420,400),fill='white'); c.ellipse((168,96,214,142),fill='white'); c.line([(190,150),(170,250),(215,310),(200,400)],fill='white',width=32,joint='curve'); c.line([(175,250),(130,320),(80,340)],fill='white',width=30); c.line([(185,165),(250,215),(290,200)],fill='white',width=22); c.line([(180,175),(120,230)],fill='white',width=22); put(q,p)
    q,c,p=cell(2,0,bg=(236,234,228)); c.text((256,250),'5',font=font('Inter-Light',380),fill=(60,62,64),anchor='mm'); put(q,p)
    q,c,p=cell(3,0,bg=(190,28,30)); c.text((256,150),'F',font=font('Inter-Black',150),fill='white',anchor='mm'); c.rounded_rectangle((200,240,300,450),24,outline='white',width=14); c.line((250,240,250,200,330,200),fill='white',width=14); put(q,p)
    q,c,p=cell(4,0,bg=(16,18,22)); 
    for y0,t,s in((70,'07:30',120),(190,'Donnerstag, 18. Juni',34)): c.text((256,y0+20),t,font=font('Inter-Medium',s),fill=(236,238,242),anchor='mm')
    c.rounded_rectangle((50,250,462,330),22,fill=(40,46,56)); c.text((76,275),'Bern 16° sonnig',font=font('Inter-Regular',30),fill=(220,226,232)); c.rounded_rectangle((50,350,462,430),22,fill=(40,46,56)); c.text((76,375),'Tram 8 in 6 Min.',font=font('Inter-Regular',30),fill=(220,226,232)); put(q,p)
    q,c,p=cell(5,0,bg=(232,230,224)); names=['Aebi','Bühler · Moser','Caluori','Demir','Egli','Fankhauser','Gerber','Hofer','Iten','Jovanović','Keller','Lüthi','Marti','Nydegger','Pereira','Zbinden']
    for k,t in enumerate(names): x,y=24+(k%2)*240,22+(k//2)*60; c.rounded_rectangle((x,y,x+224,y+46),6,fill='white',outline=(150,150,148),width=2); c.text((x+14,y+12),t,font=font('Inter-Medium',20),fill=(40,40,42))
    put(q,p)
    q,c,p=cell(6,0,bg=(22,26,34)); 
    for k in range(13): w=int(rr.integers(80,300)); c.rounded_rectangle((40+24*(k%3),40+k*32,40+24*(k%3)+w,54+k*32),6,fill=[(96,170,220),(210,214,220),(228,160,96),(130,196,140)][k%4])
    put(q,p)
    q,c,p=cell(7,0,bg=(250,248,242)); c.text((40,30),'Wochenplan',font=font('Inter-SemiBold',48),fill=(50,50,52))
    for k,t in enumerate(['Mo  Wäsche','Di  Training 18:30','Mi  Einkauf','Do  Auto laden','Fr  Znacht mit Anna','Sa  Gurten','So  frei']): c.text((40,110+k*52),t,font=font('Inter-Regular',32),fill=(70,70,74)); c.line((40,154+k*52,470,154+k*52),fill=(214,210,200),width=2)
    put(q,p)
    # bay numbers 1..24 row y=1024, 128 px cells, white on transparent grey (used as decals with cutout by luminance)
    for k in range(32):
        q=Image.new('RGB',(256,256),(0,0,0)); ImageDraw.Draw(q).text((128,128),str(k+1),font=font('Inter-Bold',150),fill='white',anchor='mm'); im.paste(q.resize((128,128),Image.LANCZOS),((k%16)*128,1024+k//16*128))
    # row 1280: coffee panel, oven display, washing machine, intercom, lift panel(256x512), cereal box, milk, spice labels
    q,c,p=cell(0,2,bg=(18,18,20)); c.text((256,120),'Guten Morgen',font=font('Inter-Regular',44),fill=(240,240,240),anchor='mm')
    for k,t in enumerate(['Espresso','Kaffee','Latte']): c.ellipse((50+k*150,210,150+k*150,310),outline=(230,190,140),width=6); c.text((100+k*150,350),t,font=font('Inter-Regular',28),fill=(220,220,220),anchor='mm')
    put(q,p)
    q,c,p=cell(1,2,bg=(12,12,14)); c.text((256,256),'07:30',font=font('Inter-Light',150),fill=(200,226,240),anchor='mm'); put(q,p)
    q,c,p=cell(2,2,bg=(206,204,200)); c.rounded_rectangle((60,60,452,300),20,fill=(20,22,26)); c.text((256,180),'Waldmann-\nstrasse 25',font=font('Inter-Medium',52),fill=(210,220,230),anchor='mm',align='center'); [c.ellipse((90+k*120,350,170+k*120,430),outline=(90,90,90),width=6) for k in range(3)]; put(q,p)
    q,c,p=cell(3,2,bg=(250,246,232)); c.rectangle((0,0,512,150),fill=(206,92,48)); c.text((256,76),'Haferflocken',font=font('Inter-Bold',62),fill='white',anchor='mm'); c.ellipse((120,210,392,470),fill=(224,190,136)); c.text((256,186),'500 g',font=font('Inter-Medium',30),fill=(90,70,50),anchor='mm'); put(q,p)
    q,c,p=cell(4,2,bg=(246,248,250)); c.rectangle((0,340,512,512),fill=(66,120,170)); c.text((256,130),'Milch',font=font('Inter-Bold',100),fill=(40,80,130),anchor='mm'); c.text((256,220),'Berner Oberland',font=font('Inter-Regular',38),fill=(40,80,130),anchor='mm'); c.polygon([(60,400),(180,270),(260,360),(350,250),(470,400)],fill=(150,180,200)); put(q,p)
    q,c,p=cell(5,2,bg=(240,236,226)); c.text((256,200),'GEMEINSCHAFT\nWASCHKÜCHE',font=font('Inter-SemiBold',50),fill=(60,60,62),anchor='mm',align='center'); c.text((256,350),'Plan hängt im Keller.\nBitte Flusensieb leeren.',font=font('Inter-Regular',32),fill=(80,80,84),anchor='mm',align='center'); put(q,p)
    q,c,p=cell(6,2,bg=(28,30,34)); c.rounded_rectangle((110,40,400,470),14,fill=(238,238,236)); c.text((130,60),'Max. 8 Personen\n630 kg',font=font('Inter-SemiBold',34),fill=(40,40,44)); c.text((130,170),'Im Brandfall Lift\nnicht benützen',font=font('Inter-Regular',30),fill=(150,30,30)); c.text((130,300),'Notruf: Taste\n3 s drücken',font=font('Inter-Regular',30),fill=(40,40,44)); put(q,p)
    q,c,p=cell(7,2,bg=(36,38,42)); c.text((256,256),'Waldmannstrasse 25',font=font('Inter-SemiBold',46),fill=(238,238,236),anchor='mm'); put(q,p)
    # lift buttons at y=1536: 16 cells 128: T K E 1..7 then arrows, bell, door
    for k,t in enumerate(['T','K','E','1','2','3','4','5','6','7','<>','><','!','▲','▼','']):
        q=Image.new('RGB',(256,256),(196,197,198)); c=ImageDraw.Draw(q); c.ellipse((18,18,238,238),fill=(214,215,216),outline=(150,151,152),width=6); col=(40,42,46)
        if t in '▲▼' and t: c.polygon([(128,70),(190,180),(66,180)] if t=='▲' else [(128,186),(190,76),(66,76)],fill=col)
        elif t: c.text((128,128),t,font=font('Inter-SemiBold',104),fill=col,anchor='mm')
        im.paste(q.resize((128,128),Image.LANCZOS),(k*128,1536))
    # y=1664: wood end grain, cutting board, towel stripe... simple colour swatches
    for k,cv in enumerate([(250,250,250),(20,20,22),(190,40,40),(60,90,140)]): d.rectangle((k*64,1664,k*64+63,1727),fill=cv)
    im.save(f'{OUT}/print_c.png'); print('print')
PI=math.pi
if __name__=='__main__':
    for k in (sys.argv[1:] or [k[2:] for k in list(globals()) if k.startswith('T_')]): globals()['T_'+k]()
