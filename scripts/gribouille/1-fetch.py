import re,urllib.request,urllib.parse,os,concurrent.futures as cf,json
src=open('../../src/games/gribouille/words.ts').read().split('const LIST = `')[1].split('`')[0].strip().split('\n')
cats=[]
for l in src:
    en,fr,t,q=l.split('|')
    if q=='-':continue
    cats.append(en.split(',')[0] if q=='=' else q)
assert len(cats)==len(set(cats)),[c for c in cats if cats.count(c)>1]
json.dump(cats,open('cats.json','w'));os.makedirs('raw',exist_ok=True)
def get(c):
    f='raw/'+c+'.ndjson'
    if os.path.exists(f):return
    for k in range(4):
        try:
            r=urllib.request.Request('https://storage.googleapis.com/quickdraw_dataset/full/simplified/'+urllib.parse.quote(c)+'.ndjson',headers={'Range':'bytes=0-2999999'})
            d=urllib.request.urlopen(r,timeout=60).read();open(f,'wb').write(d[:d.rfind(b'\n')]);return
        except Exception as e: err=e
    return c,str(err)
with cf.ThreadPoolExecutor(24) as ex: print([r for r in ex.map(get,cats) if r],len(cats))
