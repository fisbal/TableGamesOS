"""Cuts the painted people out of their grey background with BiRefNet (MIT). cut.py -> f/NN-cut.png and the sheet m.png"""
import numpy as np, onnxruntime as ort, sys
from PIL import Image
from scipy import ndimage as nd
s=ort.InferenceSession('mat/b.onnx',providers=['CPUExecutionProvider']); i=s.get_inputs()[0]; print(i.shape)
def cut(n):
    im=Image.open('../../art/painted/%02d.webp'%n).convert('RGB').resize((896,896),Image.LANCZOS); a=np.asarray(im).astype(float)
    x=np.asarray(im.resize((1024,1024),Image.LANCZOS)).astype('float32')/255; x=((x-[.485,.456,.406])/[.229,.224,.225]).transpose(2,0,1)[None].astype('float32')
    p=1/(1+np.exp(-s.run(None,{i.name:x})[-1][0,0])); al=np.asarray(Image.fromarray((p*255).astype('uint8')).resize((896,896),Image.LANCZOS)).astype(float)/255
    al=np.clip((al-.12)/.76,0,1)
    # the colour of the edge comes from further in: no grey line around the hair
    inner=nd.binary_erosion(al>.9,iterations=3,border_value=1); q=nd.distance_transform_edt(~inner,return_distances=False,return_indices=True); F=a[q[0],q[1]]
    bg=np.median(a[:20].reshape(-1,3),0); near=np.clip(1-np.abs(a-bg).max(2)/70,0,1)[...,None]; near[inner]=0; rgb=a*(1-near)+F*near
    return Image.fromarray(np.dstack([rgb,al*255]).clip(0,255).astype('uint8'),'RGBA')
o=Image.new('RGB',(2000,1600),(20,80,56))
for n in (range(1,21) if len(sys.argv)<2 else map(int,sys.argv[1].split(','))):
    c=cut(n) if n>8 or len(sys.argv)>1 else Image.open(f'f/{n:02d}-cut.png'); c.save(f'f/{n:02d}-cut.png'); t=c.resize((400,400),Image.LANCZOS); o.paste(t,(400*((n-1)%5),400*((n-1)//5)),t)
o.save('m.png')
