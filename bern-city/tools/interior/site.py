"""Single source of truth for the placement of the start location. Writes public/models/interior/site.json.
Local frame of building b485: t = metres east of the west facade, s = metres south along the slab, y = game height.
world x,z = O + t*V + s*U ; an object in this frame has rotation.y = ROT (local +X = t, local +Z = s)."""
import json, math, os
O=(161.572,-89.443); U=(0.18878245,0.98201893); V=(0.98201893,-0.18878245); ROT=math.atan2(U[0],U[1])
STOREY=2.66; F0=9.17; LEVEL=5; FLAT_Y=round(F0+LEVEL*STOREY,2); ENTRY_Y=7.84; GARAGE_Y=3.85
def W(t,s): return [round(O[0]+t*V[0]+s*U[0],3), round(O[1]+t*V[1]+s*U[1],3)]
def quad(t0,t1,s0,s1): return [W(t0,s0),W(t1,s0),W(t1,s1),W(t0,s1)]
RAMP=dict(t0=17.1,t1=21.3,sTop=26.0,sBottom=54.0,yTop=7.82,yBottom=GARAGE_Y,trans=3.5)
def ramp_y(s):
    r=RAMP; L=r['sBottom']-r['sTop']; a=r['trans']; g=(r['yTop']-r['yBottom'])/(L-a); d=min(max(s-r['sTop'],0),L)
    # half slope in the transition zones at both ends
    if d<a: k=d*.5
    elif d<L-a: k=a*.5+(d-a)
    else: k=a*.5+(L-2*a)+(d-(L-a))*.5
    return r['yTop']-g*k
OPENINGS=[('W_BED','E',11.53,56.5,59.0,23.32,24.80),('W_LIVING','E',11.53,60.2,64.2,22.47,24.80),
 ('W_OFFICE','W',0.0,56.2,58.4,23.32,24.80),('W_KITCHEN','W',0.0,60.6,63.4,23.52,24.80)]+[
 (f'W_STAIR_{k}','E',11.53,65.9,67.3,round(ENTRY_Y+k*STOREY+.9,2),round(ENTRY_Y+k*STOREY+2.1,2)) for k in range(1,8)]+[('D_LOBBY','E',11.53,65.2,68.0,ENTRY_Y-.02,10.2)]
SITE=dict(building='b485',address='Waldmannstrasse 25, 3027 Bern',origin=O,u=U,v=V,rotationY=ROT,storey=STOREY,levels=8,level0=F0,flatLevel=LEVEL,flatFloorY=FLAT_Y,entryY=ENTRY_Y,garageY=GARAGE_Y,
 road='r244',roadJoin=dict(x=W(28.4,13.5)[0],y=7.74,z=W(28.4,13.5)[1],heading=math.atan2(-U[0],-U[1])),
 terrainHole=quad(RAMP['t0']-.05,RAMP['t1']+.05,RAMP['sTop']+.6,RAMP['sBottom']+.1),
 heightfieldLower=dict(ring=quad(RAMP['t0']-.05,RAMP['t1']+.05,RAMP['sTop']+1.0,RAMP['sBottom']+.1),margin=1.0,to=3.0,collar=1.9),
 apron=dict(ring=[W(17.1,26.6),W(17.1,24.4),W(19.9,19.2),W(23.6,14.2),W(26.05,10.5),W(26.05,24.0),W(24.0,25.0),W(21.3,26.6)],surface='asphalt'),
 garage=dict(ring=quad(11.0,27.4,54.0,82.0),floor=GARAGE_Y,top=6.7),
 ramp=dict(**RAMP,centreline=[[*W(19.2,s)[:1],round(ramp_y(s),3),W(19.2,s)[1]] for s in (26,28,29.5,35,40,45,50.5,52,54)]),
 exitPath=[[W(t,s)[0],round(7.82 if s>20 else 7.77,2),W(t,s)[1]] for t,s in((19.2,26),(19.55,24),(20.9,21.5),(23.0,19.2),(25.6,17),(27.6,14.6),(28.4,11.5),(28.4,8))],
 porch=dict(ring=quad(11.53,19.58,65.19,68.09),top=10.64),
 balcony=dict(ring=quad(11.53,12.95,59.45,65.1),floor=FLAT_Y-.02),
 openings=[dict(id=i,side=f,t=t,s0=a,s1=b,y0=c,y1=d,p0=W(t,a),p1=W(t,b)) for i,f,t,a,b,c,d in OPENINGS])
if __name__=='__main__':
    p=os.path.join(os.path.dirname(__file__),'../../public/models/interior/site.json'); json.dump(SITE,open(p,'w'),indent=1); print(FLAT_Y,SITE['roadJoin'],SITE['exitPath'],[round(ramp_y(s),2) for s in range(26,55,4)])
