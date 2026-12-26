import pickle,json,numpy as np,ctypes,struct,os
import jax,jax.numpy as jnp
OUT='../../public/ink/';os.makedirs(OUT,exist_ok=True)
P=pickle.load(open('net.pkl','rb'));cats=json.load(open('cats.json'))
Q={};buf=b''
for w,b in (('a','ab'),('b','bb'),('c','cb'),('d','db')):
    W=P[w];o=W.shape[-1];f=W.reshape(-1,o);s=np.maximum(np.abs(f).max(0),1e-9)/127
    q=np.clip(np.round(f/s),-127,127).astype(np.int8);buf+=s.astype('<f4').tobytes()+P[b].astype('<f4').tobytes()+q.tobytes();Q[w]=(q*s).reshape(W.shape).astype(np.float32);Q[b]=P[b]
open(OUT+'brain.bin','wb').write(buf);print('brain',len(buf))
src=open('3-train.py').read();ns={};exec("import jax,jax.numpy as jnp\n"+src[src.index('def conv'):src.index('BS=512')],ns);net=jax.jit(ns['net'])
d=np.load('data.npz');T=d['T'];TY=d['TY']
for j,n in enumerate(['35%','60%','full']):
    L=np.concatenate([np.asarray(net(Q,jnp.asarray(T[i:i+2000,j],jnp.float32))) for i in range(0,len(T),2000)]);print(n,round((L.argmax(1)==TY).mean(),3))
lp=L-np.log(np.exp(L-L.max(1,keepdims=True)).sum(1,keepdims=True))-L.max(1,keepdims=True)
BAD=json.load(open('bad.json')) if os.path.exists('bad.json') else {}
out={};pos=0
for ci,c in enumerate(cats):
    n=(TY==ci).sum();score=lp[pos:pos+n,ci];pos+=n;rows=[]
    for line in open('raw/'+c+'.ndjson'):
        r=json.loads(line)
        if r['recognized']:rows.append(r['drawing'])
        if len(rows)==n:break
    pts=np.array([sum(len(s[0]) for s in r) for r in rows]);st=np.array([len(r) for r in rows])
    good=[i for i in np.argsort(-score)[:45] if st[i]<=16 and pts[i]<=150] or list(np.argsort(-score)[:10])
    good.sort(key=lambda i:-pts[i]);good=[i for i in good if i not in BAD.get(c,[])][:5]
    out[c]=[[[v for xy in zip(*s) for v in xy] for s in rows[i]] for i in good]
    out[c+'#']=[int(i) for i in good]
json.dump({c:out.pop(c+'#') for c in cats},open('picked.json','w'))
json.dump({'cats':cats,'draw':out},open(OUT+'sketches.json','w'),separators=(',',':'));print('sketches',os.path.getsize(OUT+'sketches.json'))
# held-out drawings for the level tests
rng=np.random.default_rng(5);t={}
for ci in rng.permutation(len(cats))[:60]:
    c=cats[ci];rows=[json.loads(l) for _,l in zip(range(60),open('raw/'+c+'.ndjson'))];rows=[r['drawing'] for r in rows if r['recognized']]
    t[c]=[[v for xy in zip(*s) for v in xy] for s in rows[int(rng.integers(20,40))]]
json.dump(t,open('../../src/games/gribouille/people.test.json','w'),separators=(',',':'))
