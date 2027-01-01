"""Cycles previews: python tools/interior/preview.py view,view [samples] [WxH]"""
import sys,os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import bl,bpy,time,math
FY=22.47; GY=3.85; e=FY+1.62; G=GY+1.62; EY=7.84
V=dict(bed=((10.6,e,58.6),(7.6,FY+.9,56.0)),bed2=((7.6,e,58.9),(10.6,FY+.8,56.2)),living=((6.6,e,63.9),(10.2,FY+.9,60.2)),living2=((10.8,e,60.1),(7.0,FY+.9,64.6)),kitchen=((4.2,e,60.2),(.9,FY+1.0,64.0)),kitchen2=((1.3,e,64.0),(3.6,FY+.8,60.2)),bath=((6.3,e,57.7),(4.5,FY+.9,55.9)),bath2=((4.45,e,57.75),(6.3,FY+1.0,55.7)),office=((3.5,e,58.9),(.9,FY+.9,56.3)),hall=((5.35,e,58.6),(5.35,FY+1.1,64.9)),hall2=((5.4,e,64.5),(5.3,FY+1.1,59)),landing=((7.3,e,67.6),(4.2,FY+1.1,65.6)),stairs=((4.3,e,65.6),(9.5,FY+1.0,67.3)),lift=((3.70,e,66.35),(2.4,FY+1.35,66.9)),lobby=((18.9,EY+1.62,66.0),(12.0,EY+1.2,66.8)),corridor=((4.6,G,68.9),(10.8,GY+1.1,69.0)),garage=((26.6,G,81),(15,GY+.9,62)),garage2=((12,G,69.0),(19,GY+1,56)),ramp=((19.2,9.4,24),(19.2,5.0,54)),porch=((26,9.5,70),(19,9.2,66.5)),balcony=((12.2,FY+1.6,64.6),(12.3,FY+.6,60.2)),close_bed=((8.9,FY+1.25,58.3),(8.7,FY+.5,56.2)),close_coffee=((1.5,FY+1.45,63.7),(1.2,FY+1.05,64.7)),outside=((26,24,64),(11.5,23.5,61)))
if __name__=='__main__':
    vs=sys.argv[1].split(','); spp=int(sys.argv[2]) if len(sys.argv)>2 else 24; wh=tuple(map(int,(sys.argv[3] if len(sys.argv)>3 else '960x540').split('x'))); s=bl.reset(spp,wh); D=bl.load(); bl.populate(D,skip=('CDOOR',) ); bl.world(1.0); bl.sun((.953,.287,-.097),14)
    for l in D['lamps']:
        if l['group'] in('garage','core','lift'): 
            q=bpy.data.lights.new('l','AREA' if l['kind']=='area' else 'POINT'); q.energy=l['power']*1.0; 
            if l['kind']=='area': sz=l['size']; q.shape='RECTANGLE' if isinstance(sz,tuple) else 'DISK'; q.size=sz[0] if isinstance(sz,tuple) else sz; 
            if l['kind']=='area' and isinstance(l['size'],tuple): q.size_y=l['size'][1]
            o=bpy.data.objects.new('l',q); s.collection.objects.link(o); p=l['pos']; o.location=(p[0],-p[2],p[1])
    for v in vs:
        t=time.time(); p,l=V[v]; bl.cam(p,l,75); ind=v not in('ramp','porch','balcony','outside'); s.view_settings.exposure=(.9 if v in('garage','garage2','corridor','landing','stairs','lift','lobby') else 1.3) if ind else -.6; s.render.filepath=f'{bl.OUT}/pv_{v}.png'; bpy.ops.render.render(write_still=True); print(v,round(time.time()-t,1),flush=True)
