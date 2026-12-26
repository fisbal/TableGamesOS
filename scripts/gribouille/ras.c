#include <math.h>
#include <stdlib.h>
#include <string.h>
static unsigned long long s=88172645463325252ULL; static double rnd(){s^=s<<13;s^=s>>7;s^=s<<17;return (s>>11)/9007199254740992.0;}
void seed(unsigned long long x){s=x*2654435761ULL+1;for(int i=0;i<5;i++)rnd();}
/* pts: x,y pairs (floats); start[i]=1 when point begins a stroke */
void raster(const float*px,const float*py,const unsigned char*st,int n,unsigned char*out){
  float x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
  for(int i=0;i<n;i++){if(px[i]<x0)x0=px[i];if(px[i]>x1)x1=px[i];if(py[i]<y0)y0=py[i];if(py[i]>y1)y1=py[i];}
  float m=fmaxf(fmaxf(x1-x0,y1-y0),1),k=23/m,ox=13.5f-(x0+x1)/2*k,oy=13.5f-(y0+y1)/2*k;
  float g[784];memset(g,0,sizeof g);
  for(int i=0;i<n;i++){
    int j=(st[i]||i==0)?i:i-1;
    float ax=px[j]*k+ox,ay=py[j]*k+oy,bx=px[i]*k+ox,by=py[i]*k+oy,dx=bx-ax,dy=by-ay,l=dx*dx+dy*dy;
    int xa=(int)fmaxf(0,floorf(fminf(ax,bx)-1.3f)),xb=(int)fminf(27,ceilf(fmaxf(ax,bx)+1.3f)),ya=(int)fmaxf(0,floorf(fminf(ay,by)-1.3f)),yb=(int)fminf(27,ceilf(fmaxf(ay,by)+1.3f));
    for(int y=ya;y<=yb;y++)for(int x=xa;x<=xb;x++){
      float t=l>0?((x-ax)*dx+(y-ay)*dy)/l:0;t=t<0?0:t>1?1:t;
      float ex=x-ax-t*dx,ey=y-ay-t*dy,v=1.3f-sqrtf(ex*ex+ey*ey);if(v>1)v=1;if(v>g[y*28+x])g[y*28+x]=v;}
  }
  for(int i=0;i<784;i++)out[i]=(unsigned char)(g[i]*255+.5f);
}
void aug(const float*px,const float*py,const unsigned char*st,int n,float frac,int jitter,unsigned char*out){
  int m=(int)ceilf(n*frac);if(m<2)m=2;if(m>n)m=n;
  float*x=malloc(4*m),*y=malloc(4*m);
  float a=jitter?(rnd()-.5)*.4:0,f=jitter&&rnd()<.5?-1:1,sx=jitter?.85+rnd()*.3:1,sh=jitter?(rnd()-.5)*.2:0;
  for(int i=0;i<m;i++){float u=px[i]*f*sx+sh*py[i],v=py[i];x[i]=u*cosf(a)-v*sinf(a);y[i]=u*sinf(a)+v*cosf(a);}
  raster(x,y,st,m,out);free(x);free(y);
}
