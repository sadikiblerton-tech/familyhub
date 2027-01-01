"""Quick look at a hair style without clothes or baking: python hairtest.py <id> -> test-out/character/hair_<id>.glb"""
import sys, numpy as np, mh, skin, hair
from body import Body; from geom import *; from glb import GLB; from people import PEOPLE
c = PEOPLE[sys.argv[1]]; b = mh.Base(); B = Body(b, **c['body']); look = skin.Look(**c['look']); isl = skin.islands(b); H = join(c['hair'](B, look, isl['head'], c['npc']))
G = GLB(); G.skeleton(B.J); f = b.fgrp == 'body'; m = Mesh(B.v, b.f[f], b.vt[b.fuv[f]], B.W).select(np.ones(f.sum(), bool))[0]
G.mesh('skin', m, G.material('skin', rough=.5, color=[x**2.2 for x in look.tone])); G.mesh('hair', H, G.material('hair', hair.strand_texture(512, color=[x * 1.25 for x in look.hair], grey=look.grey), rough=.5, mask=.38, double=True))
p = f'../../test-out/character/hair_{c["id"]}.glb'; G.save(p); print(len(H.f))
