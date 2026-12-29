import { chromium } from 'playwright';
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-sandbox']});
const p=await b.newPage({viewport:{width:700,height:300}});p.on('console',m=>console.log(m.text()));p.on('request',r=>/emoji/.test(r.url())&&console.log(r.url()));
await p.goto('http://127.0.0.1:4173/tv/index.html?tvbox=1').catch(()=>{});await p.goto('http://127.0.0.1:4173/?tvbox=1');await p.waitForTimeout(1500);
console.log(b.version(),await p.evaluate(async()=>{const o=[];for(const s of ['🏆','🧊'])o.push(s,(await document.fonts.load("20px 'Our Emoji'",s).catch(e=>String(e))).length);o.push([...document.fonts].filter(f=>/Our/.test(f.family)).map(f=>f.status+f.unicodeRange.slice(0,30)));return JSON.stringify(o)}));
await p.evaluate(()=>{document.body.innerHTML='<div style="font:50px Figtree Variable,Our Emoji,sans-serif;color:#fff">1 🏆🧊🪜🪵🎲⭐🔥🤖👑🌙🍃🕊️⚔️ ★✓</div><div style="font:50px sans-serif;color:#fff">2 🏆🧊🪜🪵🎲⭐🔥🤖👑🌙🍃🕊️⚔️ ★✓</div>'});await p.waitForTimeout(800);await p.screenshot({path:'/tmp/f.png'});await b.close();
