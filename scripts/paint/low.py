"""The lower face without its smile: skin flows over the mouth and the folds of the smile, then a small sad or kissing mouth is drawn."""
from faces import *
from scipy.ndimage import label
# cheeks where the smile left folds: (dx, dy, half width, half height) from the mouth, in parts of its size; left and right of the picture
CHEEK={n:[(-1.0,-.45,.5,.8),(1.0,-.45,.5,.8)] for n in range(11,21)}
for n in range(1,11): CHEEK[n]=[(-.85,-.35,.42,.7),(.85,-.35,.42,.7)]
def base(n): return whole(n).crop((*A,A[0]+W,A[1]+W))
def area(n,g=1.0):
    x,y,a,b=px(D[n][2]); return [(x,y,a*1.3*g,b*1.0*g)]+[(x+u*a,y+v*b,p*a*g,q*b*g) for u,v,p,q in CHEEK[n]]
def mask(ps,blur=0):
    m=Image.new('L',(W,W),0)
    for p in ps: m.paste(255,(0,0),ell((W,W),p))
    return m.filter(ImageFilter.GaussianBlur(blur)) if blur else m
def lips(im,x,y,k,col,kind):
    def shape(pts,c,r):
        m=Image.new('L',(W*2,W*2),0); ImageDraw.Draw(m).polygon([((x+q*k)*2,(y+w*k)*2) for q,w in pts],fill=255); soft(im,m.resize((W,W),Image.LANCZOS),c,r)
    dark=tuple(int(c*.45) for c in col)
    if kind=='sad':
        c=lambda q:-6+13*abs(q)**2          # the line between the lips: corners down
        q=[i/20 for i in range(-20,21)]
        soft(im,(lambda m:(ImageDraw.Draw(m).ellipse([x-26*k,y+9*k,x+26*k,y+25*k],fill=75),m)[1])(Image.new('L',(W,W),0)),dark,7)
        shape([(40*t,c(t)-8*(1-t*t)**.7*(1-.25*math.exp(-(t/.18)**2))) for t in q]+[(40*t,c(t)+11*(1-t*t)**.8) for t in q[::-1]],col,1.6)
        shape([(43*t,c(t)-1.6) for t in q]+[(43*t,c(t)+1.6) for t in q[::-1]],dark,.8)
    else:
        q=[i/20 for i in range(-20,21)]
        soft(im,(lambda m:(ImageDraw.Draw(m).ellipse([x-24*k,y+20*k,x+24*k,y+36*k],fill=70),m)[1])(Image.new('L',(W,W),0)),dark,6)
        shape([(25*t,-15*(1-t*t)**.6*(1-.3*math.exp(-(t/.2)**2))) for t in q]+[(25*t,17*(1-t*t)**.6) for t in q[::-1]],col,1.6)
        shape([(17*t,1-1.8*(1-t*t)) for t in q]+[(17*t,1+1.8*(1-t*t)) for t in q[::-1]],dark,1)
        shape([(9*t,8-2*(1-t*t)) for t in q]+[(9*t,8+3*(1-t*t)) for t in q[::-1]],tuple(int(c+(255-c)*.45) for c in col),2)
HARD={4:.26}   # n: how far from the colour of the skin still is skin
# what stays: the nose (middle, lowest point, half width) or everything above a line (moustaches). In px from the corner (mouth - 165, mouth - 190)
NOSE={1:(144,150,42),2:(163,146,40),3:(166,137,36),4:(140,146,60),5:(141,142,46),6:(150,160,50),7:(146,150,50),8:(165,144,47),9:(155,147,43),10:(163,153,58),11:(171,165,60),12:(162,156,66),13:(187,147,64),14:(174,148,76),15:(173,155,62),17:(172,160,58),19:(170,157,52)}
LINE={16:[(40,118),(62,126),(120,154),(178,177),(247,177),(299,157),(320,150)],18:[(55,140),(67,146),(107,152),(165,165),(223,158),(269,152),(285,146)]}
ALSO={16:[(85,176,32,22),(298,188,24,32)]}   # wiped too
def stays(n):
    x,y=px(D[n][2])[:2]; m=Image.new('L',(W,W),0); d=ImageDraw.Draw(m); u,v=x-165,y-190
    if n in NOSE: a,b,c=NOSE[n]; d.ellipse([u+a-c,v+b-110,u+a+c,v+b+3],fill=255)
    if n in LINE: d.polygon([(u+LINE[n][0][0],0)]+[(u+a,v+b) for a,b in LINE[n]]+[(u+LINE[n][-1][0],0)],fill=255)
    return np.asarray(m)>127
def region(n,g=1.0):
    """what is painted anew: the skin of the area, and the whole mouth; hair and beard stay"""
    im=np.asarray(base(n).filter(ImageFilter.GaussianBlur(3))).astype(float); x,y,a,b=px(D[n][2]); e1,e2=px(D[n][0]),px(D[n][1])
    yy,xx=np.mgrid[0:W,0:W]; cx=(e1[0]+e2[0])/2; ref=im[(np.abs(xx-cx)<abs(e2[0]-e1[0])*.6)&(yy>max(e1[1],e2[1])+e1[3]*1.2)&(yy<y-b*1.05)]; r=np.median(ref,0)
    q=im/im.sum(-1,keepdims=True); rq=r/r.sum(); lum=im.sum(-1)/r.sum()
    skin=(np.abs(q-rq).sum(-1)<HARD.get(n,.13))&(lum>(.3 if n==4 else .5))&(lum<(3 if n==4 else 1.7))
    skin=np.asarray(Image.fromarray((skin*255).astype('uint8')).filter(ImageFilter.MedianFilter(9)).filter(ImageFilter.MinFilter(7)))>127
    mouth=np.asarray(ell((W,W),(x,y,a*.98,b*.9)))>127
    for p in ALSO.get(n,[]): mouth=mouth|(np.asarray(ell((W,W),(x-165+p[0],y-190+p[1],p[2],p[3])))>127)
    keep=stays(n); mouth&=~keep
    # corners of the mouth and folds: small dark islands in the skin
    lab,c=label(~(skin|mouth)); size=np.bincount(lab.ravel()); isle=(lab>0)&(size[lab]<2600)&(np.asarray(mask(area(n,1.25)))>127)
    isle=np.asarray(Image.fromarray((isle*255).astype('uint8')).filter(ImageFilter.MaxFilter(13)))>127
    big=(lab>0)&(size[lab]>=2600); isle&=~big
    t=(((np.asarray(mask(area(n,g)))>127)&skin)|mouth|isle)&~keep; t=np.asarray(Image.fromarray((t*255).astype('uint8')).filter(ImageFilter.GaussianBlur(4)))>127
    return t, skin|t
def flow(im,todo,ok):
    """skin flows into `todo`, only from places in `ok`"""
    s=200; f=lambda m:np.asarray(Image.fromarray((m*255).astype('uint8')).resize((s,s),Image.BILINEAR)); k=f(todo)>40; o=(f(ok)>200)|k; a=np.asarray(im.resize((s,s),Image.LANCZOS)).astype(float); v=o.astype(float); a[k]=a[o&~k].mean(0)
    R=lambda z:(np.roll(z,1,0),np.roll(z,-1,0),np.roll(z,1,1),np.roll(z,-1,1)); den=np.maximum(sum(R(v)),1)[...,None]; vv=v[...,None]
    for _ in range(6000): t=sum(R(a*vv))/den; a[k]=t[k]
    g=np.asarray(Image.fromarray(a.clip(0,255).astype('uint8')).resize((W,W),Image.BICUBIC)).astype(float); w=np.asarray(Image.fromarray((todo*255).astype('uint8')).filter(ImageFilter.GaussianBlur(5)))[...,None]/255.
    return Image.fromarray((np.asarray(im)*(1-w)+g*w).astype('uint8'))
DOWN={16:14,18:10}
def worry(im,n):
    """the inner ends of the eyebrows go up; returns the picture and where it changed"""
    from scipy.ndimage import map_coordinates
    e1,e2=px(D[n][0]),px(D[n][1]); yy,xx=np.mgrid[0:W,0:W].astype(float); dy=np.zeros((W,W))
    for (x,y,a,b),q in((e1,1),(e2,-1)):
        for u,v,h,su,sv in((x+q*a*.62,y-b*1.75,15,a*.62,b*.75),(x-q*a*.75,y-b*1.55,-6,a*.6,b*.7)): dy+=h*np.exp(-((xx-u)/su)**2-np.where(yy>v,(yy-v)/sv,(yy-v)/(sv*1.7))**2)
    if n==12: dy=sum(22*np.exp(-((xx-u)/36)**2-np.where(yy>240,(yy-240)/24,(yy-240)/50)**2) for u in(250,347))   # his eyebrows touch the glasses
    a=np.asarray(im).astype(float); o=np.stack([map_coordinates(a[...,k],[yy+dy,xx],order=1,mode='nearest') for k in range(3)],-1)
    return Image.fromarray(o.clip(0,255).astype('uint8')),Image.fromarray(((np.abs(dy)>.6)*255).astype('uint8')).filter(ImageFilter.GaussianBlur(3))
def mouths(n):
    """the calm face, sad and kissing; and where they differ from the portrait"""
    t,ok=region(n); b=flow(base(n),t,ok); x,y,a,_=px(D[n][2]); k=min(1.05,a/92)*(1 if n>10 else .82); out={}
    for q in('sad','kiss'): im=b.copy(); lips(im,x,y+DOWN.get(n,-2),k*(1.12 if q=='sad' else 1.6 if n<11 else 1.45),D[n][4],q); out[q]=im
    m=Image.fromarray((t*255).astype('uint8')); m.paste(255,(0,0),ell((W,W),(x,y+8,58,34))); return out,m.filter(ImageFilter.MaxFilter(21)).filter(ImageFilter.GaussianBlur(5))
def lids(n):
    """closed eyes behind glasses: the skin comes from the cheeks, never from the dark frame"""
    import faces
    e=D[n][:2]; t=np.zeros((W,W),bool)
    for p in e: t|=np.asarray(ell((W,W),px(p),1.0))>127
    im=flow(base(n),t,region(n)[1]&~t); keep=faces.fill; faces.fill=lambda i,m:i
    try: return shut(im,e,n<=10)
    finally: faces.fill=keep
