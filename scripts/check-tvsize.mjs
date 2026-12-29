// Live check: a game chosen on the TV with the gamepad must stay as large on the TV as it is without it (Martin's photo, 2026-12-29: Finalo
// had shrunk to a stamp), and Finalo's two arrows must sit on their line. GAMES= · SHOTS= · same servers as check-play.mjs.
import { chromium } from 'playwright';
import { skipShow } from './skip-show.mjs';
import fs from 'node:fs';
const b=await chromium.launch().catch(() => chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-sandbox']}));
const errors=[], OUT=process.env.SHOTS||'screens/tvsize'; fs.mkdirSync(OUT,{recursive:true});
const U=process.env.APP_URL||'http://localhost:5173/', id=x=>`[data-testid=${x}]`;
await Promise.all((process.env.GAMES||'finalo,gribouille,trento,loto').split(',').map(async g=>{ try{
 const mk=async(v,m)=>{const c=await b.newContext({viewport:v,isMobile:m,hasTouch:m,locale:'fr-CA'});await skipShow(c);await c.addInitScript(()=>localStorage.setItem('tgos.lang','fr'));const q=await c.newPage();q.setDefaultTimeout(15000);return q};
 const p=await mk({width:390,height:844},true), tv=await mk({width:1280,height:720},false);
 await p.goto(U); await p.fill(id('name'),'Martin'); await p.click(id('open-table'));
 const code=(await p.locator(id('room-code')).innerText()).replace(/\W/g,'');
 await tv.goto(U+'?tv='+code); const f=tv.frameLocator('iframe'); await f.locator(id('tv-lobby')).waitFor();
 await p.click(id('pad-on')); await f.locator('[data-point~=at]').first().waitFor();
 const all=await f.locator('.shelf-game').evaluateAll(x=>x.map(y=>y.dataset.pick)); const k=all.indexOf('pick-'+g);
 for(let i=0;i<k%4;i++){await p.locator(id('pad-right')).tap();await p.waitForTimeout(120)} for(let i=0;i<k>>2;i++){await p.locator(id('pad-down')).tap();await p.waitForTimeout(120)}
 await p.locator(id('pad-ok')).tap(); await p.waitForTimeout(300); await p.locator(id('pad-second')).tap(); await p.locator(id('shelf')).waitFor({state:'detached'});
 if(!(await p.locator(id('start')).isVisible())) await p.click(id('add-bot')); await p.click(id('start')); await f.locator('.tv.is-playing').waitFor(); 
 const w=[]; for(let i=0;i<6;i++){await tv.waitForTimeout(1500); w.push(await tv.locator('iframe').evaluate(x=>x.offsetWidth))}
 console.log(g.padEnd(10),'drawn at',w.join(' '),'strip:',await f.locator('.tv-pad').count()); await tv.screenshot({path:`${OUT}/${g}.png`});
 if(w.at(-1)>1330) errors.push(`${g}: the table shrank on the TV (drawn ${w.at(-1)} wide)`);
 if(g==='finalo') for(const [q,who] of [[f,'tv'],[p,'phone']]){
  const off=await q.locator('.fo-ring').evaluate(r=>{const l=r.querySelector('ellipse').getBoundingClientRect();return [...r.querySelectorAll('i')].map((a,i)=>{const x=a.getBoundingClientRect();return Math.max(Math.abs(x.x+x.width/2-l.x-l.width/2),Math.abs(x.y+x.height/2-(i?l.bottom:l.top)))})});
  if(off.length!==2||Math.max(...off)>1.2) errors.push(`finalo ${who}: an arrow is off its line by ${off}`); else console.log('arrows on their line,',who,off.map(x=>x.toFixed(2)).join(' '));
 }
 }catch(e){errors.push(g+' '+String(e).slice(0,300))}}));
await b.close();
if(errors.length){console.error('\nPROBLEMS\n'+errors.join('\n'));process.exit(1)}
console.log('TV size check passed');
