"""Denoises and encodes the lightmaps: bake_<layer>_<g>_lm.npy -> lm<g>_<layer>.png (sqrt(value/scale))."""
import numpy as np, os, sys, pickle, pyoidn
from PIL import Image
from scipy.ndimage import distance_transform_edt
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../test-out/interior'); SC=dict(sky=1.,sun=1.,lamp=4.)
DEV=pyoidn.Device(); DEV.commit()
def denoise(a):
    a=np.ascontiguousarray(a,'f4'); r=np.zeros_like(a); f=pyoidn.Filter(DEV,pyoidn.OIDN_FILTER_TYPE_RT_LIGHTMAP); f.set_image('color',a,pyoidn.OIDN_FORMAT_FLOAT3); f.set_image('output',r,pyoidn.OIDN_FORMAT_FLOAT3); f.commit(); f.execute(); e=DEV.get_error(); f.release()
    if e: raise RuntimeError(e)
    return r
if __name__=='__main__':
    D=pickle.load(open(OUT+'/scene.pkl','rb'))
    from bake import GROUP
    for g in(0,1):
        for l in('sky','sun','lamp'):
            fn=f'{OUT}/bake_{l}_{g}_lm.npy'
            if not os.path.exists(fn): print('missing',fn); continue
            a=np.load(fn); ok=a[...,3]>.5; v=np.maximum(a[...,:3],0); o=np.zeros_like(v); n=0
            # every chart is denoised on its own with edge padding: no light bleeds in from neighbours
            for c in D['charts']:
                if GROUP(c['node'])!=g: continue
                x,y,w,h=c['x'],c['y'],c['w'],c['h']; t=v[y:y+h,x:x+w]; m=ok[y:y+h,x:x+w]; L=t.sum(2)
                m=m&(L>1e-5) if m.any() and (L>1e-5).any() else m
                if not m.any(): continue
                if not m.all(): i=distance_transform_edt(~m,return_distances=False,return_indices=True); t=t[i[0],i[1]]
                p=16; q=np.pad(t,((p,p),(p,p),(0,0)),'edge'); H,W=q.shape[:2]; q=np.pad(q,((0,max(0,64-H)),(0,max(0,64-W)),(0,0)),'edge'); q=denoise(q)[:H,:W]; X0,Y0=max(0,x-3),max(0,y-3); o[Y0:y+h+3,X0:x+w+3]=q[p-(y-Y0):p+h+3,p-(x-X0):p+w+3]; n+=1
            e=np.clip(np.sqrt(np.maximum(o,0)/SC[l]),0,1)*255; e=np.clip(e+np.random.default_rng(1).uniform(-.5,.5,e.shape),0,255); Image.fromarray(np.round(e).astype('u1')[::-1]).save(f'{OUT}/lm{g}_{l}.png'); print(g,l,n,'charts; mean',round(float(o.mean()),4),'max',round(float(o.max()),3),flush=True)
