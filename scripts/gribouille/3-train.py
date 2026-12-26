import jax,jax.numpy as jnp,numpy as np,optax,time,sys,pickle
d=np.load('data.npz');X=d['X'];Y=d['Y'].astype(np.int32);T=d['T'];TY=d['TY'].astype(np.int32);C=int(Y.max())+1
rng=np.random.default_rng(0);k=jax.random.split(jax.random.key(0),6)
he=lambda k,s,f:jax.random.normal(k,s)*(2/f)**.5
W=(32,64,112)
P=dict(a=he(k[0],(5,5,1,W[0]),25),ab=jnp.zeros(W[0]),b=he(k[1],(3,3,W[0],W[1]),9*W[0]),bb=jnp.zeros(W[1]),c=he(k[2],(3,3,W[1],W[2]),9*W[1]),cb=jnp.zeros(W[2]),d=he(k[3],(9*W[2],C),9*W[2])*.3,db=jnp.zeros(C))
def conv(x,w,b,st=1):return jax.nn.relu(jax.lax.conv_general_dilated(x,w,(st,st),[(w.shape[0]//2,)*2]*2,dimension_numbers=('NHWC','HWIO','NHWC'))+b)
def pool(x):
    n,h,w,c=x.shape;h//=2;w//=2
    return x[:,:2*h,:2*w].reshape(n,h,2,w,2,c).max((2,4))
def net(P,x,key=None):
    x=x.reshape(-1,28,28,1)/255.
    x=conv(x,P['a'],P['ab'],2);x=pool(conv(x,P['b'],P['bb']));x=pool(conv(x,P['c'],P['cb'])).reshape(x.shape[0],-1)
    if key is not None:x=x*jax.random.bernoulli(key,.75,x.shape)/.75
    return x@P['d']+P['db']
BS=512;EP=int(sys.argv[1]);S=len(X)//BS*EP
opt=optax.adamw(optax.warmup_cosine_decay_schedule(1e-4,3e-3,500,S,1e-5),weight_decay=1e-4)
o=opt.init(P)
def loss(P,x,y,key):return optax.softmax_cross_entropy_with_integer_labels(net(P,x,key),y).mean()
@jax.jit
def step(P,o,x,y,key):
    l,g=jax.value_and_grad(loss)(P,x,y,key);u,o=opt.update(g,o,P);return optax.apply_updates(P,u),o,l
ev=jax.jit(net)
def test():
    r=[]
    for j in range(3):
        L=np.concatenate([np.asarray(ev(P,jnp.asarray(T[i:i+2000,j],jnp.float32))) for i in range(0,len(T),2000)])
        t=np.argsort(-L,1)[:,:3];r.append((round((t[:,0]==TY).mean(),3),round((t==TY[:,None]).any(1).mean(),3)))
    return r
t0=time.time();n=0;key=jax.random.key(1)
for e in range(EP):
    p=rng.permutation(len(X))
    for i in range(len(X)//BS):
        ix=p[i*BS:(i+1)*BS];key,q=jax.random.split(key);P,o,l=step(P,o,jnp.asarray(X[ix],jnp.float32),jnp.asarray(Y[ix]),q);n+=1
        if n%100==0:print(n,S,round(float(l),3),round(time.time()-t0),flush=True)
    print('epoch',e,test(),flush=True);pickle.dump({k:np.asarray(v) for k,v in P.items()},open('net.pkl','wb'))
