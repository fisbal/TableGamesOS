"""Puts the pictures of the 20 people in the app: portrait, small portrait, and the eyes and mouth of each face as a patch."""
from low import *
import os
from PIL import ImageChops
OUT=os.environ.get('OUT','../../src/client/ui/people/'); os.makedirs(OUT,exist_ok=True)
IDS={1:'luna',2:'coco',3:'ruby',4:'maya',5:'kira',6:'jade',7:'nova',8:'regina',9:'stella',10:'pixel',11:'rex',12:'ace',13:'milo',14:'ziggy',15:'kenzo',16:'gusto',17:'duke',18:'marin',19:'turbo',20:'bolt'}
PLAIN=set()
GLASSES=(11,12,13)
def load(n,k):
    if k=='shut' and n in GLASSES: return np.asarray(lids(n)).astype(float)
    p=f'f/{n:02d}-{k}p.png'; g=f'f/{n:02d}-{k}{"" if k=="shut" else "g"}.png'
    return np.asarray(Image.open(g if (n,k) in PLAIN or not os.path.exists(p) else p).convert('RGB').resize((W,W),Image.LANCZOS)).astype(float)
if __name__=='__main__':
    todo=[int(v) for v in sys.argv[1].split(',')] if len(sys.argv)>1 else list(IDS); sheet=Image.new('RGB',(200*10,200*8),(20,80,56))
    for n in todo:
        e1,e2,mo,_,_=D[n]; full=whole(n); base=np.asarray(full.crop((*A,A[0]+W,A[1]+W))).astype(float)
        cut=np.asarray(Image.open(f'f/{n:02d}-cut.png')).astype(float).copy()
        if n in CALM: cut[...,:3]+=np.asarray(full).astype(float)-np.asarray(Image.open(SRC%n).convert('RGB').resize((896,896),Image.LANCZOS))
        # eyes and teeth are as grey as the background: keep them whole
        k=np.zeros((896,896)); 
        for p in (e1,e2,mo): x,y,a,b=px(p); m=Image.new('L',(896,896),0); ImageDraw.Draw(m).ellipse([A[0]+x-a,A[1]+y-b,A[0]+x+a,A[1]+y+b],fill=255); k=np.maximum(k,np.asarray(m.filter(ImageFilter.GaussianBlur(3)))/255.)
        k=k[...,None]; cut[...,:3]=cut[...,:3]*(1-k)+np.asarray(full)*k; cut[...,3:]=np.maximum(cut[...,3:],k*255)
        C=Image.fromarray(cut.astype('uint8'),'RGBA'); C.resize((640,640),Image.LANCZOS).save(OUT+IDS[n]+'.webp',quality=86,method=6); C.resize((224,224),Image.LANCZOS).save(OUT+IDS[n]+'.small.webp',quality=84,method=6)
        ge=1.0 if n in(2,11,13) else 1.08
        def face(parts):
            rgb=base.copy(); al=np.zeros((W,W))
            for src,p,g in parts:
                m=np.asarray(ell((W,W),px(p),g,7))/255.; s=load(n,src)
                ring=(np.asarray(ell((W,W),px(p),g*1.12))>0)&(np.asarray(ell((W,W),px(p),g*.98))==0); s=s if src=='shut' and n in GLASSES else (s+base[ring].mean(0)-s[ring].mean(0)).clip(0,255)
                w=np.asarray(ell((W,W),px(p),g*1.4))[...,None]/255.; w=np.where(m[...,None]>al[...,None],1,0); rgb=rgb*(1-w)+s*w; al=np.maximum(al,m)
            return Image.fromarray(np.dstack([rgb,al*255]).astype('uint8'),'RGBA')
        eyes=[('shut',e1,ge),('shut',e2,ge)]
        F={'blink':face(eyes),'wink':face(eyes[1:]),}
        M,where=mouths(n); inside=Image.fromarray(np.asarray(C)[...,3]).crop((*A,A[0]+W,A[1]+W)).filter(ImageFilter.MinFilter(3)); where=ImageChops.multiply(where,inside); sad,more=(M['sad'],where) if n in(2,11,13) else worry(M['sad'],n); F['sad']=Image.merge('RGBA',(*sad.split(),ImageChops.lighter(where,ImageChops.multiply(more,inside)))); k=Image.merge('RGBA',(*M['kiss'].split(),where)); k.alpha_composite(F['blink']); F['kiss']=k
        for j,(q,f) in enumerate(F.items()):
            f.resize((430,430),Image.LANCZOS).save(OUT+IDS[n]+'.'+q+'.webp',quality=84,method=6)
            v=C.copy(); v.alpha_composite(f,A); v=v.crop((150,100,750,700)).resize((200,200),Image.LANCZOS); sheet.paste(v,(200*((n-1)%10),200*((n-1)//10*4+j)),v)
    sheet.save("k-%d.png"%todo[0])
