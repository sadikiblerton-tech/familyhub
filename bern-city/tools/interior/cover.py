"""Marks lightmap texels that lie under or inside other geometry (test-out/interior/cover_<g>.npy); lm.py fills them from their surroundings."""
import numpy as np, pickle, os, sys, time
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import bl, bpy
from mathutils.bvhtree import BVHTree
from mathutils import Vector
from bake import GROUP, INNER
from scipy.ndimage import binary_dilation
def main():
    T=time.time(); D=bl.load(); P=[];F=[];o=0
    for k,d in D['nodes'].items():
        if k.startswith(INNER) or k=='CDOOR': continue
        for m,q in d['parts'].items():
            if m in('glass','sheer','decal','leaf'): continue
            P.append(q['p']);F.append(q['f']+o);o+=len(q['p'])
    t=BVHTree.FromPolygons(np.concatenate(P).tolist(),np.concatenate(F).tolist(),all_triangles=True); print('bvh',round(time.time()-T),flush=True)
    for g in(0,1):
        M=np.zeros((1024,1024),bool)
        for c in D['charts']:
            if GROUP(c['node'])!=g: continue
            x,y,w,h=c['x'],c['y'],c['w'],c['h']; i0,i1,j0,j1=int(np.ceil((x-1)/2)),int((x+w-1)//2)+1,int(np.ceil((y-1)/2)),int((y+h-1)//2)+1; X,Y=np.meshgrid((np.arange(i0,i1)+.5)*2,(np.arange(j0,j1)+.5)*2); a=(X-x-.5)/max(w-1,1); b=(Y-y-.5)/max(h-1,1)
            if c['r']: a,b=b,a
            p=c['o']+a[...,None]*c['u']+b[...,None]*c['v']+c['n']*.0015; n=Vector(c['n']); m=np.zeros(a.shape,bool)
            for idx in np.ndindex(a.shape):
                co,nn,_,ds=t.ray_cast(Vector(p[idx]),n,1.2)
                if co is not None and (ds<.12 or nn.dot(n)>.3): m[idx]=True
            M[j0:j1,i0:i1]|=binary_dilation(m)
        np.save(f'{bl.OUT}/cover_{g}.npy',M); print(g,'covered',round(float(M.mean()),3),round(time.time()-T),'s',flush=True)
main()
