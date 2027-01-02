"""Denoises and encodes the lightmaps: bake_<layer>_<g>_lm.npy -> lm<g>_<layer>.png (sqrt(value/scale))."""
import numpy as np, os, sys, pickle, pyoidn
from PIL import Image
from scipy.ndimage import distance_transform_edt, map_coordinates, gaussian_filter, binary_dilation
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../test-out/interior'); SC=({'sky':.25,'sun':.4,'lamp':2.},{'sky':1.,'sun':.4,'lamp':4.})  # per atlas, see LMS in src/interior/materials.ts
DEV=pyoidn.Device(); DEV.commit()
def denoise(a):
    a=np.ascontiguousarray(a,'f4'); r=np.zeros_like(a); f=pyoidn.Filter(DEV,pyoidn.OIDN_FILTER_TYPE_RT_LIGHTMAP); f.set_image('color',a,pyoidn.OIDN_FORMAT_FLOAT3); f.set_image('output',r,pyoidn.OIDN_FORMAT_FLOAT3); f.commit(); f.execute(); e=DEV.get_error(); f.release()
    if e: raise RuntimeError(e)
    return r
if __name__=='__main__':
    D=pickle.load(open(OUT+'/scene.pkl','rb'))
    from bake import GROUP
    for g in(0,1):
        CV=np.load(f'{OUT}/cover_{g}.npy')
        LP=np.nan_to_num(np.load(f'{OUT}/bake_lamp_{g}_lm.npy')[...,:3]).sum(2)
        for l in('sky','sun','lamp'):
            fn=f'{OUT}/bake_{l}_{g}_lm.npy'
            if not os.path.exists(fn): print('missing',fn); continue
            a=np.load(fn); ok=a[...,3]>.5; v=np.maximum(a[...,:3],0); o=np.zeros((2048,2048,3),'f4'); n=0
            # every chart is denoised on its own with edge padding: no light bleeds in from neighbours
            for c in D['charts']:
                if GROUP(c['node'])!=g: continue
                x,y,w,h=c['x'],c['y'],c['w'],c['h']; i0,j0=int(np.ceil((x-1)/2)),int(np.ceil((y-1)/2)); i1,j1=max(i0+1,int(np.floor((x+w-1)/2))+1),max(j0+1,int(np.floor((y+h-1)/2))+1); t=v[j0:j1,i0:i1]; m=ok[j0:j1,i0:i1]; L=t.sum(2)
                # texels inside furniture or behind windows receive nothing at all: filled smoothly from their surroundings
                G=lambda z,r: gaussian_filter(z.astype('f8'),r,mode='constant'); m=m&~CV[j0:j1,i0:i1] if (m&~CV[j0:j1,i0:i1]).any() else m
                if c['node']=='GARAGE' and g==1:  # back faces of the stair core stand in front of the garage wall in the bake only: black there, so filled like covered texels
                    lit=m&(LP[j0:j1,i0:i1]>3e-3); m=lit if lit.any() else m
                if not m.any(): continue
                # fireflies, then a masked blur: indirect light is smooth, and the denoiser invents streaks in narrow strips between furniture
                t=np.nan_to_num(t); ml=sum(G(np.where(m,t[...,k],0),5) for k in range(3))/np.maximum(G(m,5),1e-6); t=t*np.minimum(1,8*ml/np.maximum(t.sum(2),1e-9))[...,None]; sg=1.6 if l=='lamp' else 2.4; wb=np.maximum(G(m,sg),1e-6); BL=np.stack([G(np.where(m,t[...,k],0),sg)/wb for k in range(3)],-1); near=np.clip(1-(distance_transform_edt(np.pad(m,((1,1),(1,1)),'edge'))[1:-1,1:-1]-1)/(4 if l=='lamp' else 12),0,1)
                if not m.all():
                    F=np.zeros_like(t,'f8'); done=np.zeros(m.shape,bool); rr=5.
                    while not done.all():
                        wg=G(m,rr); new=(wg>.06*np.minimum(1,G(np.ones_like(m),rr)*(4 if min(m.shape)<8 else 1e9)))&~done  # narrow strips lose most of the filter over their edge
                        if new.any(): F[new]=np.stack([G(np.where(m,t[...,k],0),rr)[new]/wg[new] for k in range(3)],-1); done|=new
                        rr*=1.8
                        if rr>400: break
                    t=np.where(m[...,None],t,F); BL=np.where(m[...,None],BL,F)
                p=16; q=np.pad(t,((p,p),(p,p),(0,0)),'symmetric'); H,W=q.shape[:2]; q=np.pad(q,((0,max(0,64-H)),(0,max(0,64-W)),(0,0)),'symmetric'); q=np.nan_to_num(denoise(q)[p:H-p,p:W-p]); sg=2. if l=='lamp' else 5.; wb=np.maximum(G(m,sg),1e-6); BL=np.where(m[...,None],np.stack([G(np.where(m,q[:t.shape[0],:t.shape[1],k],0),sg)/wb for k in range(3)],-1),t); q=q[:t.shape[0],:t.shape[1]]*(1-near[...,None])+BL*near[...,None]
                X0,Y0=max(0,x-3),max(0,y-3); X1,Y1=min(2048,x+w+3),min(2048,y+h+3); YY,XX=np.meshgrid((np.arange(Y0,Y1)+.5)/2-.5-j0,(np.arange(X0,X1)+.5)/2-.5-i0,indexing='ij'); o[Y0:Y1,X0:X1]=np.stack([map_coordinates(q[...,k],[YY,XX],order=1,mode='nearest') for k in range(3)],-1); n+=1
            e=np.clip(np.sqrt(np.maximum(o,0)/SC[g][l]),0,1)*255; e=np.clip(e+np.random.default_rng(1).uniform(-.35,.35,e.shape),0,255); Image.fromarray(np.round(e).astype('u1')[::-1]).save(f'{OUT}/lm{g}_{l}.png'); print(g,l,n,'charts; mean',round(float(o.mean()),4),'max',round(float(o.max()),3),flush=True)
