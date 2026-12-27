"""Closed eyes and a kiss for the 20 painted people.
faces.py guides   -> f/NN-shut.png f/NN-kiss.png + jobs-faces.txt (then paint.py jobs-faces.txt)
faces.py join     -> blends only the eyes / the mouth back: f/NN-{smile,blink,wink,kiss}.png (896 px)
Eye and mouth places are in the grid of the face crop (400 units = 500 px, from 198,170)."""
import sys, math, numpy as np
from PIL import Image, ImageDraw, ImageFilter
SRC='../../art/painted/%02d.webp'
A=(148,150); W=600
# n: (eye,eye),(mouth), who, lip colour ; each place = x,y,half width,half height,tilt
D={
1:((60,212,42,34,2),(202,198,48,36,-3),(137,335,74,40),'woman with brown hair',(196,78,84)),
2:((122,183,42,34,1),(258,176,42,34,-1),(196,306,62,36),'woman with curly brown hair and round glasses',(205,70,75)),
3:((93,230,56,32,0),(245,228,56,32,0),(170,375,70,34),'woman with dark red hair',(200,110,105)),
4:((70,216,52,36,3),(215,202,58,40,-3),(157,345,92,50),'black woman with dark brown skin',(165,75,70)),
5:((50,224,44,36,3),(193,188,52,40,-4),(147,350,78,42),'asian woman with black hair',(200,100,100)),
6:((50,232,48,42,2),(207,222,62,42,-3),(147,352,78,42),'woman with tan skin and black hair',(190,90,80)),
7:((62,229,46,36,2),(193,218,52,40,-3),(145,360,80,46),'woman with red hair and freckles',(205,95,85)),
8:((122,178,48,36,3),(266,183,52,36,-3),(190,300,82,42),'older woman with white hair',(210,80,95)),
9:((125,177,46,42,2),(262,200,60,42,2),(176,303,80,42),'blonde woman',(215,90,85)),
10:((82,218,54,38,2),(231,212,58,40,-3),(167,352,84,58),'latin woman with dark hair',(190,30,35)),
11:((148,208,40,36,0),(275,218,40,36,2),(205,338,96,42),'man with glasses',(195,105,90)),
12:((125,232,42,32,0),(262,235,44,32,0),(197,362,96,40),'man with glasses',(205,115,105)),
13:((165,214,44,30,0),(295,216,42,30,0),(227,357,92,38),'man with glasses',(195,110,95)),
14:((152,214,54,38,3),(298,240,50,36,3),(216,358,104,52),'black man with dark brown skin',(150,75,60)),
15:((162,218,48,33,3),(302,236,46,31,3),(222,367,94,40),'asian man with black hair',(200,110,95)),
16:((160,208,52,48,3),(303,235,50,44,3),(205,364,86,34),'man with brown skin and a moustache',(170,85,70)),
17:((155,206,52,44,3),(313,230,48,40,3),(218,352,102,50),'man with ginger hair and beard',(200,105,90)),
18:((139,103,44,33,0),(247,97,44,33,0),(194,236,78,44),'old man with grey hair and moustache',(195,110,95)),
19:((163,208,50,42,3),(313,230,48,42,3),(214,362,104,52),'man with light brown hair',(200,105,90)),
20:((127,200,48,32,0),(258,200,48,32,0),(191,320,66,32),'bald black man with a beard',(190,95,95)),
}
CALM={11:.35,12:.55}   # men whose nose and cheeks were painted too red: how much of it goes
def whole(n):
    im=Image.open(SRC%n).convert('RGB').resize((896,896),Image.LANCZOS)
    if n==12:   # hard edges of the shade on his jaw, and dots on the chin
        import low
        m=Image.new('L',(W,W),0); d=ImageDraw.Draw(m); q=lambda *p:d.polygon([(96+a,412+b) for a,b in p],fill=255)
        q((80,50),(108,52),(126,110),(134,186),(118,180),(92,146),(74,108)); q((296,72),(322,48),(330,95),(312,132),(284,172),(262,186),(270,120)); d.ellipse([96+128,412+132,96+272,412+184],fill=255)
        t=np.asarray(m)>127; im.paste(low.flow(im.crop((*A,A[0]+W,A[1]+W)),t,~t),A)
    if n not in CALM: return im
    a=np.asarray(im).astype(float); x,y,p,q=px(D[n][2]); y-=q; yy,xx=np.mgrid[0:896,0:896]; xx=xx-A[0]; yy=yy-A[1]
    m=np.exp(-(((xx-x)/(p*1.7))**2+((yy-y)/(q*2.4))**2)**2)                     # nose and cheeks
    red=a[...,0]/np.maximum(a[...,1],1); k=np.clip((red-1.3)/.35,0,1)*np.clip((a[...,1]-70)/50,0,1)*np.clip((a[...,0]-150)/30,0,1)*m*CALM[n]
    t=np.stack([a[...,0]*.985,a[...,0]/1.29,a[...,0]/1.55],-1); im2=a*(1-k[...,None])+t*k[...,None]; return Image.fromarray(im2.clip(0,255).astype('uint8'))
def px(p): x,y,a,b=p[:4]; return (198+x*1.25-A[0],170+y*1.25-A[1],a*1.25,b*1.25)
def ell(size,p,grow=1.0,blur=0):
    x,y,a,b=p; m=Image.new('L',size,0); ImageDraw.Draw(m).ellipse([x-a*grow,y-b*grow,x+a*grow,y+b*grow],fill=255)
    return m.filter(ImageFilter.GaussianBlur(blur)) if blur else m
def fill(im,masks):
    """skin flows in from the edge of the mask (heat equation)"""
    s=150; a=np.asarray(im.resize((s,s),Image.LANCZOS)).astype(float); m=np.zeros((s,s),bool)
    for k in masks: m|=np.asarray(k.resize((s,s)))>60
    a[m]=a[~m].mean(0)
    for _ in range(2500):
        q=(np.roll(a,1,0)+np.roll(a,-1,0)+np.roll(a,1,1)+np.roll(a,-1,1))/4; a[m]=q[m]
    g=Image.fromarray(a.clip(0,255).astype('uint8')).resize(im.size,Image.BICUBIC); al=Image.new('L',im.size,0)
    for k in masks: al.paste(255,(0,0),k)
    o=im.copy(); o.paste(g,(0,0),al.filter(ImageFilter.GaussianBlur(3))); return o
def soft(im,l,c,r): im.paste(Image.new('RGB',im.size,c),(0,0),l.filter(ImageFilter.GaussianBlur(r)))
def shut(im,eyes,woman,down=False):
    im=fill(im,[ell(im.size,px(e)) for e in eyes])
    for n,e in enumerate(eyes):
        x,y,a,b=px(e); t=e[4]; a*=.8; cy=(lambda q:y+b*.02+b*.42*(1-q*q)+t*q) if down else (lambda q:y+b*.35-b*.42*(1-q*q)+t*q)
        l=Image.new('L',im.size,0); d=ImageDraw.Draw(l)
        for i in range(61): q=-1+i/30; r=1+(2.6 if woman else 2)*(1-q*q)**.6; d.ellipse([x+q*a-r,cy(q)-r,x+q*a+r,cy(q)+r],fill=255)
        side=1 if n else -1
        if woman:
            for i in range(5): q=side*(.55+.11*i); d.line([x+q*a,cy(q),x+q*a+side*(5+i*1.6),cy(q)+6-i*.6],fill=255,width=2)
        soft(im,l,(36,20,18),.8)
    return im
def kiss(im,mouth,col):
    p=px(mouth); im=fill(im,[ell(im.size,p)]); x,y=p[0],p[1]; k=1.3*min(1.05,p[2]/88)
    m=Image.new('L',im.size,0); d=ImageDraw.Draw(m); B=lambda a,b,c,e:d.ellipse([x+a*k,y+b*k,x+c*k,y+e*k],fill=255)
    B(-31,-20,6,6); B(-6,-20,31,6); B(-29,-4,29,26); soft(im,m,col,3)
    m=Image.new('L',im.size,0); ImageDraw.Draw(m).line([x-26*k,y+1,x,y+4*k,x+26*k,y],fill=255,width=4); soft(im,m,tuple(int(c*.5) for c in col),1); return im
if __name__=='__main__':
    todo=[int(v) for v in sys.argv[2].split(',')] if len(sys.argv)>2 else list(D); jobs=[]
    for n in todo:
        e1,e2,mo,who,col=D[n]; full=Image.open(SRC%n).convert('RGB').resize((896,896),Image.LANCZOS); im=full.crop((*A,A[0]+W,A[1]+W)); woman=n<=10; f=f'f/{n:02d}'
        if sys.argv[1]=='guides':
            s=shut(im,(e1,e2),woman); s.resize((896,896),Image.LANCZOS).save(f+'-shut.png'); kiss(s,mo,col).resize((896,896),Image.LANCZOS).save(f+'-kissg.png')
            t='stylized 3D animated movie character, close up face of a '+('beautiful ' if woman else 'handsome ')+who+', both eyes closed, smooth eyelids shut, '
            jobs+= [f+'-shut.png|'+f+'-shutp.png|0.36|5|896|10|'+t+'happy smile, soft light', f+'-kissg.png|'+f+'-kissp.png|0.4|5|896|10|'+t+'blowing a kiss, small puckered lips, soft light']
        else:
            S=Image.open(f+'-shutp.png').convert('RGB').resize((W,W),Image.LANCZOS); K=Image.open(f+'-kissp.png').convert('RGB').resize((W,W),Image.LANCZOS)
            def put(base,src,places,g):
                o=base.copy()
                for p in places:
                    m=ell(im.size,px(p),g,7)
                    # same light as the picture around the place
                    ring=(np.asarray(ell(im.size,px(p),g*1.12))>0)&(np.asarray(ell(im.size,px(p),g*.98))==0); df=np.asarray(base).astype(float)[ring].mean(0)-np.asarray(src).astype(float)[ring].mean(0)
                    o.paste(Image.fromarray((np.asarray(src).astype(float)+df).clip(0,255).astype('uint8')),(0,0),m)
                return o
            ge=1.0 if n in(11,12,13) else 1.06
            out={'blink':put(im,S,(e1,e2),ge),'wink':put(im,S,(e2,),ge)}; out['kiss']=put(out['blink'],K,(mo,),1.1)
            full.save(f+'-smile.png')
            for k,v in out.items(): o=full.copy(); o.paste(v,A); o.save(f'{f}-{k}.png')
    if jobs: open('jobs-faces.txt','w').write('\n'.join(jobs))
