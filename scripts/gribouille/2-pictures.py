import json,numpy as np,ctypes,sys,random
from multiprocessing import Pool
L=ctypes.CDLL('./ras.so');F=ctypes.POINTER(ctypes.c_float);B=ctypes.POINTER(ctypes.c_ubyte)
cats=json.load(open('cats.json'));N=3400;V=150
def work(ci):
    L.seed(ctypes.c_ulonglong(ci+7));random.seed(ci)
    X=[];T=[];k=0
    for line in open('raw/'+cats[ci]+'.ndjson'):
        d=json.loads(line)
        if not d['recognized']:continue
        D=d['drawing'];px=np.concatenate([np.array(s[0],np.float32) for s in D]);py=np.concatenate([np.array(s[1],np.float32) for s in D])
        st=np.zeros(len(px),np.uint8);i=0
        for s in D: st[i]=1;i+=len(s[0])
        a=(px.ctypes.data_as(F),py.ctypes.data_as(F),st.ctypes.data_as(B),len(px))
        o=np.zeros(784,np.uint8)
        def r(fr,j):
            L.aug(*a,ctypes.c_float(fr),j,o.ctypes.data_as(B));return o.copy()
        if k<V: T.append([r(.35,0),r(.6,0),r(1,0)])
        else: X.append(r(1,1));X.append(r(random.uniform(.3,1),1))
        k+=1
        if k>=N+V:break
    return ci,np.array(X,np.uint8),np.array(T,np.uint8)
if __name__=='__main__':
    X=[];Y=[];T=[];TY=[]
    with Pool(4) as p:
        for ci,x,t in p.imap(work,range(len(cats))):
            X.append(x);Y.append(np.full(len(x),ci,np.int16));T.append(t);TY.append(np.full(len(t),ci,np.int16))
    np.savez('data.npz',X=np.concatenate(X),Y=np.concatenate(Y),T=np.concatenate(T),TY=np.concatenate(TY));print(sum(map(len,X)),min(map(len,X)))
