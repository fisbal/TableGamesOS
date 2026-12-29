import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';
const N=+process.argv[2]||3, MOVE=process.argv[3]||'';
const URL='http://127.0.0.1:4173/';
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-sandbox']});
const ph=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'fr-CA'});
const rm=await b.newContext({viewport:{width:1280,height:720},locale:'fr-CA'});
for(const c of [ph,rm]) await skipShow(c),await c.addInitScript(()=>{localStorage.setItem('tgos.lang','fr');for(const k of ['','.gifts','.gold'])localStorage.setItem('tgos.trento.coach'+k,'1')});
const p=await ph.newPage(),tv=await rm.newPage();p.setDefaultTimeout(15000);
for(const q of [p,tv])q.on('pageerror',e=>/localStorage/.test(e.message)||console.log('ERR',e.message));
await p.goto(URL);await p.fill('[data-testid=name]','Martin');await p.click('[data-testid=create-trento]');
const code=(await p.locator('[data-testid=room-code]').innerText()).replace(/\W/g,'');
for(let i=1;i<N;i++)await p.click('[data-testid=add-bot]');
await p.click('[data-testid=start]');await p.waitForSelector('.tr');
await p.goto(URL+'manifest.webmanifest').catch(()=>{});
await p.evaluate(([N,MOVE])=>{
 const k=Object.keys(localStorage).find(x=>x.startsWith('tgos.host.'));const room=JSON.parse(localStorage.getItem(k));const s=room.state;
 const sets=[{ice:1},{block:1,mirror:1,double:2},{steal:1,storm:1,skip:3,reroll:1},{ice:2,reroll:1,block:1,double:1,storm:2},{},{mirror:1},{ice:1,storm:1},{skip:1,safe:0},{double:1,ice:1,block:1},{storm:12}];
 const me=s.players.findIndex(x=>x.id===room.hostId);
 s.players.forEach((x,i)=>Object.assign(x,{points:30-i,out:0,stars:i%5,wins:i%5===4?4:i%4},sets[(i-me+N)%N]));
 if(MOVE==='gift')Object.assign(s.players[me],{stars:3,ice:0});
 if(MOVE==='use')Object.assign(s.players[me],{stars:5,double:1,storm:1});
 Object.assign(s,{round:1,turn:me,first:me,phase:'pick',kept:MOVE==='use'?[6,6,6,6]:[6,5,5,5],roll:MOVE==='use'?[6,4]:[5,4],attack:null,ask:null,shown:null,winner:null,ev:[],heat:2});s.rules.rounds=5;delete s.rounds;
 Object.assign(room,{status:'playing',winners:null});localStorage.setItem(k,JSON.stringify(room));
},[N,MOVE]);
await p.goto(URL);await p.click('[data-testid=resume]');await p.waitForSelector('[data-testid=tr-all]');
await tv.goto(`${URL}?tv=${code}`);await tv.frameLocator('iframe').locator('.tr-hand').first().waitFor();await tv.waitForTimeout(1200);
await tv.screenshot({path:`/tmp/gf-${N}.png`});await p.screenshot({path:`/tmp/gfp-${N}.png`});
console.log(await tv.frames().at(-1).evaluate(()=>[document.documentElement.className,document.fonts.check('20px "Our Emoji"','🏆'),[...document.fonts].filter(f=>/Our/.test(f.family)).map(f=>f.status)].join()));if(MOVE){await p.click('[data-testid=tr-all]');await p.click('[data-testid=tr-keep]');for(let i=0;i<14;i++){await tv.waitForTimeout(350);await tv.screenshot({path:`/tmp/gf-${MOVE}-${String(i).padStart(2,0)}.png`});
 for(const id of ['tr-boost-double','tr-use-double','tr-attack','tr-four'])0;}
 await p.screenshot({path:`/tmp/gfp-${MOVE}.png`});if(MOVE==='use'){await p.click('[data-testid=tr-use-storm]',{force:true});for(let i=20;i<28;i++){await tv.waitForTimeout(260);await tv.screenshot({path:`/tmp/gf-use-${i}.png`});}}
 console.log(await p.evaluate(()=>[...document.querySelectorAll('.tr button:enabled')].map(x=>x.dataset.testid+':'+x.textContent).join(' | ')));}
await b.close();
