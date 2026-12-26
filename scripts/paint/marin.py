"""Marin's kiss and sad mouth: his moustache touches the smile, so the general guides leave a smear. Closes the smile with skin by hand."""
from faces import *
e1,e2=D[18][:2]; im=Image.open(SRC%18).convert('RGB').resize((896,896),Image.LANCZOS).crop((*A,A[0]+W,A[1]+W))
ox,oy=198-A[0],170-A[1]; P=lambda pts:[(ox+125+x/6,oy+175+y/6) for x,y in pts]
edge=[(255,512),(380,535),(500,556),(620,566),(720,568),(830,565),(950,550),(1080,525),(1215,495)]
hole=Image.new('L',im.size,0); ImageDraw.Draw(hole).polygon(P(edge+[(1185,640),(1110,770),(1000,850),(720,880),(480,850),(370,780),(270,640)]),fill=255)
wide=Image.new('L',im.size,0); ImageDraw.Draw(wide).polygon(P([(90,300),(1350,260),(1350,470),(1215,520),(1185,640),(1110,770),(1000,850),(720,880),(480,850),(370,780),(270,640),(235,520),(90,500)]),fill=255)
a=np.asarray(im).astype(float); m=np.asarray(wide)>60; o=a.copy(); o[m]=[226,160,122]
for _ in range(9000):
    q=(np.roll(o,1,0)+np.roll(o,-1,0)+np.roll(o,1,1)+np.roll(o,-1,1))/4; o[m]=q[m]
# above the hole only moustache hair touches the skin: no flow of colour from the nose
yy=np.arange(W)[:,None]; sh=np.exp(-np.clip(yy-oy-268,0,None)/9.)[...,None]; o=o*(1-.28*sh)
skin=im.copy(); skin.paste(Image.fromarray(o.clip(0,255).astype('uint8')),(0,0),hole.filter(ImageFilter.GaussianBlur(1)))
def big(i,n): i.resize((896,896),Image.LANCZOS).save(n)
k=shut(skin,(e1,e2),False); x,y=ox+245,oy+292; s=.8; col=(208,98,90); m=Image.new('L',im.size,0); d=ImageDraw.Draw(m)
for b in((-31,-18,4,8),(-4,-18,31,8),(-27,-4,27,24)): d.ellipse([x+b[0]*s,y+b[1]*s,x+b[2]*s,y+b[3]*s],fill=255)
soft(k,m,col,1.5); m=Image.new('L',im.size,0); ImageDraw.Draw(m).line([x-22*s,y+1,x,y+3,x+22*s,y+1],fill=255,width=2); soft(k,m,(110,45,40),.7); big(k,'f/18-kissg.png')
q=shut(skin,(e1,e2),False,True); m=Image.new('L',im.size,0); d=ImageDraw.Draw(m)
for i in range(61): t=-1+i/30; r=.8+1.1*(1-t*t); X,Y=x+t*27,y+2+12*t*t; d.ellipse([X-r,Y-r,X+r,Y+r],fill=255)
soft(q,m,(105,48,40),.7); big(q,'f/18-sadg.png')
