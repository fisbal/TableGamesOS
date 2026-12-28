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
CHIN={1:294,2:277,3:295,4:306,5:306,6:303,7:289,8:282,9:293,10:299,11:276,12:318,13:322,14:326,15:311,16:300,17:322,18:330,19:318,20:300}   # its lowest point, px from the corner (see NOSE)
UNDER={16:180,18:168,20:176}   # where the nose or the moustache ends, for those not in NOSE
def lips(im,n,kind):
    """a mouth with real lips, lit from above like the rest, across the axis of the face, where a closed mouth sits between nose and chin"""
    e1,e2=px(D[n][0]),px(D[n][1]); x,y,_,_=px(D[n][2]); col=np.array(D[n][4],float); she=n<=10; d=math.hypot(e2[0]-e1[0],e2[1]-e1[1]); r=math.atan2(e2[1]-e1[1],e2[0]-e1[0])+LEAN.get(n,0); s,c=math.sin(r),math.cos(r)
    top=NOSE[n][1] if n in NOSE else UNDER[n]; down=top+(CHIN[n]-top)*AT.get(n,.36)-190; hw=d*(.25 if she else .3); cx,cy=x-s*down,y+down
    hw*=SIZE.get(n,1)*(.56 if kind=='kiss' else 1)
    yy,xx=np.mgrid[0:W*2,0:W*2]/2.; dx,dy=xx-cx,yy-cy; t=(dx*c+dy*s)/hw; v=(-dx*s+dy*c)/hw          # in half widths of the mouth
    A_=np.asarray(im.resize((W*2,W*2),Image.BICUBIC)).astype(float); near=lambda q:np.clip(1-np.abs(t)**q,0,1); step=lambda q,w:np.clip(q/w+.5,0,1)
    if kind=='sad': line=-.03+(.2 if n in LEAN else .3)*np.abs(t)**1.9-.03*np.exp(-(t/.22)**2); up=(.22 if she else .18)*near(1.7)**.9*(1-.22*np.exp(-(t/.13)**2)); lo=(.36 if she else .33)*near(2.2)**.8
    else: line=.0*t; up=.5*near(2)**.6*(1-.2*np.exp(-(t/.16)**2)); lo=.62*near(2)**.6
    w=1.6/hw; inside=np.abs(t)<1; U=step(v-(line-up),w*1.6)*step(line-v,w)*inside; L=step(v-line,w)*step(line+lo-v,w*2.2)*inside; g=lambda a,b,ra,rb:np.exp(-((t-a)/ra)**2-((v-b)/rb)**2)
    m=np.ones(t.shape)                                                  # light and shade of the skin around
    low=lo.max(); m*=1-(.24 if she else .28)*g(0,low+.16,.62,.13); m*=1+.1*g(0,low+.62,.6,.3); m*=1-.03*g(0,-.62,.13,.3); m*=1+.03*(g(.17,-.6,.09,.3)+g(-.17,-.6,.09,.3))
    if kind=='sad': m*=1-.25*(g(1.02,.3,.12,.09)+g(-1.02,.3,.12,.09)); m*=1-.05*(g(1.12,.45,.16,.26)+g(-1.12,.45,.16,.26))
    if n in GLOW: m*=1+GLOW[n]*g(0,.1,1.5,1.1)
    A_*=m[...,None]; skin=A_[int(cy*2),int(cx*2)].copy(); body=col*(.92 if she else .6)+skin*(.08 if she else .4)
    r=np.clip((v-line)/np.maximum(lo,1e-3),0,1); q=np.clip((line-v)/np.maximum(up,1e-3),0,1)
    cl=body*(1.12-.34*r**2)[...,None]+70*(np.exp(-((r-.38)/.2)**2)*np.exp(-(t/.5)**2)*(.75 if she else .4))[...,None]; cu=body*(.7+.2*q)[...,None]
    A_=A_*(1-L[...,None]*.95)+cl*L[...,None]*.95; A_=A_*(1-U[...,None]*.95)+cu*U[...,None]*.95
    seam=np.exp(-(np.abs(v-line)/((.028 if kind=='sad' else .05)*(1.2-.5*np.abs(t).clip(0,1))))**2)*step((1.03 if kind=='sad' else .72)-np.abs(t),.08); A_=A_*(1-.8*seam[...,None])+body*.22*.8*seam[...,None]
    return Image.fromarray(A_.clip(0,255).astype('uint8')).resize((W,W),Image.LANCZOS)
GLOW={14:.2,4:.12}   # skin that came out darker than the cheeks
LEAN={19:-.14}   # his head has a fold at one corner of the mouth: less slope there
SIZE={19:.82,17:.9}   # n: width of the mouth
AT={16:.33,19:.42}   # n: how far down between nose and chin the mouth sits
HARD={4:.26}   # n: how far from the colour of the skin still is skin
# what stays: the nose (middle, lowest point, half width) in px from the corner (mouth - 165, mouth - 190)
NOSE={1:(144,150,42),2:(163,146,40),3:(166,137,36),4:(140,146,60),5:(141,142,46),6:(150,160,50),7:(146,150,50),8:(165,144,47),9:(155,147,43),10:(163,153,58),11:(171,165,60),12:(162,156,66),13:(187,147,64),14:(174,148,76),15:(173,155,62),16:(190,153,73),17:(172,160,58),18:(167,150,65),19:(170,157,52)}
# moustaches: they curl up over a smile, so they are taken off and put back with their ends down (outline, how far the ends go down, width left)
TASH={16:([(62,118),(72,105),(85,107),(120,125),(160,149),(205,155),(250,145),(287,138),(298,152),(280,161),(240,173),(205,176),(165,169),(120,153),(80,134)],62,.84),
      18:([(64,143),(72,130),(100,117),(106,114),(125,139),(163,150),(205,139),(229,117),(240,118),(262,128),(271,137),(269,144),(235,153),(205,160),(163,163),(125,159),(95,155),(75,153)],36,.92)}
def tash(im,n):
    from scipy.ndimage import map_coordinates
    pts,k,z=TASH[n]; x,y=px(D[n][2])[:2]; u,v=x-165,y-190; P=[(u+a,v+b) for a,b in pts]; m=Image.new('L',(W*2,W*2),0); ImageDraw.Draw(m).polygon([(a*2,b*2) for a,b in P],fill=255); m=np.asarray(m.resize((W,W),Image.LANCZOS).filter(ImageFilter.GaussianBlur(.8))).astype(float)/255
    X=[a for a,_ in P]; c,h=(min(X)+max(X))/2,(max(X)-min(X))/2; yy,xx=np.mgrid[0:W,0:W].astype(float); t=(xx-c)/(h*z); at=[yy-k*np.abs(t)**1.7,c+(xx-c)/z]
    g=lambda q:map_coordinates(q,at,order=1,mode='constant'); o=np.asarray(base(n)).astype(float); M=g(m); S=np.dstack([g(o[...,i]*1.) for i in range(3)])
    keep=stays(n); keep=np.asarray(Image.fromarray((keep*255).astype('uint8')).filter(ImageFilter.GaussianBlur(1)))/255.; M=M*(1-keep); sh=np.roll(np.asarray(Image.fromarray((M*255).astype('uint8')).filter(ImageFilter.GaussianBlur(6)))/255.,7,0)*(1-keep)
    r=np.asarray(im)*(1-.35*sh[...,None]); return Image.fromarray((r*(1-M[...,None])+S*M[...,None]).clip(0,255).astype('uint8'))
ALSO={18:[(163,246,66,26)]}   # n: wiped too (x, y, half width, half height)
FOLD={16:[[(75,118),(52,140),(42,175),(46,195)],[(262,125),(292,150),(302,180),(300,205)]],18:[[(66,150),(76,175)],[(238,122),(268,150),(266,175)]],
      14:[[(104,84),(74,92),(50,106),(30,136),(20,172),(22,195)]]}   # folds beside the nose that belong to a smile, wiped along a line
def stays(n):
    x,y=px(D[n][2])[:2]; m=Image.new('L',(W,W),0); d=ImageDraw.Draw(m); u,v=x-165,y-190
    if n in NOSE: a,b,c=NOSE[n]; d.ellipse([u+a-c,v+b-110,u+a+c,v+b+3],fill=255)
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
    f=Image.new('L',(W,W),0); [ImageDraw.Draw(f).line([(x-165+p,y-190+q) for p,q in l],fill=255,width=40,joint='curve') for l in FOLD.get(n,[])]; mouth|=np.asarray(f)>127
    if n in TASH: f=Image.new('L',(W,W),0); ImageDraw.Draw(f).polygon([(x-165+p,y-190+q) for p,q in TASH[n][0]],fill=255); mouth|=np.asarray(f.filter(ImageFilter.MaxFilter(15)))>127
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
    t,ok=region(n); o=base(n); b=flow(o,t,ok); b=tash(b,n) if n in TASH else b; out={q:lips(b,n,q) for q in('sad','kiss')}; p=np.asarray(o).astype(int)
    m=t.copy()
    for q in out.values(): m|=np.abs(np.asarray(q).astype(int)-p).max(-1)>3
    return out,Image.fromarray((m*255).astype('uint8')).filter(ImageFilter.MaxFilter(21)).filter(ImageFilter.GaussianBlur(5))
def lids(n):
    """closed eyes behind glasses: the skin comes from the cheeks, never from the dark frame"""
    import faces
    e=D[n][:2]; t=np.zeros((W,W),bool)
    for p in e: t|=np.asarray(ell((W,W),px(p),1.0))>127
    im=flow(base(n),t,region(n)[1]&~t); keep=faces.fill; faces.fill=lambda i,m:i
    try: return shut(im,e,n<=10)
    finally: faces.fill=keep
