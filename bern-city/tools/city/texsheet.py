"""Contact sheet: every texture lit by a low sun (relief visible), 2x2 repetition."""
import cv2, json, numpy as np, os
T='public/textures/';L=list(json.load(open(T+'layers.json')));out=[]
l=np.array([.6,.5,.62]);l/=np.linalg.norm(l)
for n in L:
    a=cv2.imread(T+n+'_albedo.jpg')[:,:,::-1]/255.;nm=cv2.imread(T+n+'_normal.jpg')[:,:,::-1]/127.5-1;o=cv2.imread(T+n+'_orm.jpg')[:,:,::-1]/255.
    s=np.clip((nm*l).sum(-1),0,1)*1.15+.35*o[...,0];c=np.clip((a**2.2*s[...,None]),0,1)**(1/2.2)
    c=np.tile(c,(2,2,1))[:1400,:1400];c=cv2.resize((c*255).astype('u1'),(460,460),interpolation=cv2.INTER_AREA);c=c.copy();cv2.putText(c,n,(8,24),0,.7,(255,60,60),2);out.append(c)
while len(out)%6: out.append(np.zeros_like(out[0]))
cv2.imwrite('test-out/city/tex.jpg',np.vstack([np.hstack(out[i:i+6]) for i in range(0,len(out),6)])[:,:,::-1])
