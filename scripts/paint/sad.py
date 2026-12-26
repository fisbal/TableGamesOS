import sys
# sad: closed eyes and a small mouth turned down
from faces import *
jobs=[]
for n,(e1,e2,mo,who,col) in D.items():
    if len(sys.argv)>1 and str(n) not in sys.argv[1].split(','): continue
    f=f'f/{n:02d}'; s=shut(Image.open(SRC%n).convert('RGB').resize((896,896),Image.LANCZOS).crop((*A,A[0]+W,A[1]+W)),(e1,e2),n<=10,True); p=px(mo); im=fill(s,[ell(s.size,p)]); x,y=p[0],p[1]; k=min(1,p[2]/88); w=40*k
    def arc(width,dy,c,r):
        m=Image.new('L',im.size,0); d=ImageDraw.Draw(m); pts=[(x+q/10*w,y+dy-10*k+22*k*(q/10)**2) for q in range(-10,11)]; d.line(pts,fill=255,width=width,joint='curve'); soft(im,m,c,r)
    arc(17,5,col,3); arc(5,0,tuple(int(c*.45) for c in col),1)
    im.resize((896,896),Image.LANCZOS).save(f+'-sadg.png')
    jobs.append(f'{f}-sadg.png|{f}-sadp.png|0.38|5|896|10|stylized 3D animated movie character, close up face of a '+('beautiful ' if n<=10 else 'handsome ')+who+', sad face, eyes closed and looking down, closed mouth, corners of the mouth turned down, soft light')
open('jobs-sad.txt','w').write('\n'.join(jobs))
