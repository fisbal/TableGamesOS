from PIL import Image, ImageDraw, ImageFilter
def soft(im,mask,over,r): im.paste(over,(0,0),mask.filter(ImageFilter.GaussianBlur(r)))
def blank(im): return Image.new('L',im.size,0)
def shut(im,eyes,skin,lash=(40,22,22)):
    import math
    c=im.getpixel(skin); lo=tuple(min(255,int(v*1.02)) for v in c); up=tuple(int(v*.93) for v in c)
    for (x,y,a,b),t in eyes:
        m=blank(im); ImageDraw.Draw(m).ellipse([x-a-20,y-b-17,x+a+20,y+b+16],fill=255)
        g=Image.new('RGB',im.size)
        gd=ImageDraw.Draw(g)
        for yy in range(im.height):
            k=min(1,max(0,(yy-(y-b))/(2*b))); gd.line([0,yy,im.width,yy],fill=tuple(int(u*(1-k)+l*k) for u,l in zip(up,lo)))
        soft(im,m,g,6)
        # the closed lid: a curved line, thick in the middle, with lashes at the outer side
        l=blank(im); d=ImageDraw.Draw(l)
        for i in range(61):
            q=-1+i/30; px=x+q*a*1.02; py=y+b*.45-b*.55*(1-q*q)+t*q; r=1.2+2.4*(1-q*q)**.6
            d.ellipse([px-r,py-r,px+r,py+r],fill=255)
        side=1 if x>210 else -1
        for i in range(5):
            q=side*(.55+.11*i); px=x+q*a; py=y+b*.45-b*.55*(1-q*q)+t*q; d.line([px,py,px+side*(5+i*1.6),py+6-i*.6],fill=255,width=2)
        soft(im,l,Image.new('RGB',im.size,lash),.8)
im=Image.open('p/wc132.png').convert('RGB').crop((150,250,750,750))
E=[((127,187,42,30),2),((292,172,50,32),-3)]
a=im.copy(); shut(a,E,(270,60)); a.resize((896,896)).save('t-shut.png')
k=a.copy(); m=blank(k); ImageDraw.Draw(m).ellipse([122,284,326,394],fill=255); soft(k,m,Image.new('RGB',k.size,k.getpixel((225,410))),8)
m=blank(k); d=ImageDraw.Draw(m); d.ellipse([188,316,226,342],fill=255); d.ellipse([212,316,250,342],fill=255); d.ellipse([190,332,248,362],fill=255); soft(k,m,Image.new('RGB',k.size,(196,78,84)),3)
m=blank(k); ImageDraw.Draw(m).line([192,338,219,341,246,337],fill=255,width=4); soft(k,m,Image.new('RGB',k.size,(110,34,40)),1)
k.resize((896,896)).save('t-kiss.png')
