"""Face landmarks of a picture, computed on this machine: landmarks.py picture out.npy [x0,y0,x1,y1]  (own environment with mediapipe 0.10.21, Python 3.11)"""
import mediapipe as mp,sys,numpy as np
from PIL import Image
im=np.array(Image.open(sys.argv[1]).convert('RGB'));crop=[int(x) for x in sys.argv[3].split(',')] if len(sys.argv)>3 else [0,0,im.shape[1],im.shape[0]]
c=im[crop[1]:crop[3],crop[0]:crop[2]].copy();r=mp.solutions.face_mesh.FaceMesh(static_image_mode=True,refine_landmarks=True,min_detection_confidence=.3).process(c)
l=r.multi_face_landmarks;print('Gesichter',l and len(l));p=np.array([[q.x*c.shape[1]+crop[0],q.y*c.shape[0]+crop[1],q.z*c.shape[1]] for q in l[0].landmark]);np.save(sys.argv[2],p);print(p.min(0),p.max(0),'yaw z',p[234,2]-p[454,2])
