import { chromium } from 'playwright';
const browser = await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-sandbox']});
const ctx = await browser.newContext({ viewport:{width:390,height:844}, isMobile:true, hasTouch:true });
const p = await ctx.newPage();
p.on('console', m => m.text().startsWith('DBG') && console.log(m.text()));
await p.goto('http://localhost:5173/');
await p.fill('[data-testid=name]', 'Martin');
await p.click('[data-testid=create-chess]');
await p.waitForSelector('[data-testid=room-code]');
await p.click('[data-testid=add-bot]');
await p.getByRole('button', { name: /L’hôte joue les Blancs|Host plays White/ }).click();
await p.click('[data-testid=start]');
await p.waitForFunction(() => !!document.querySelector('[data-testid=board3d]')?.board3d);
await p.waitForTimeout(1000);
await p.evaluate(()=>{for (const t of ['pointerdown','pointerup','pointercancel','click','touchstart']) document.addEventListener(t, e=>console.log('DBG ev', t, e.pointerType, e.target.className), true)});
for (const s of [11, 27]) {
  const pt = await p.evaluate((s) => { const b=document.querySelector('[data-testid=board3d]').board3d; const q=b.screenOf(s); return {...q, picked: b.pick(q.x,q.y), el: document.elementFromPoint(q.x,q.y)?.className, busy:b.busy}; }, s);
  console.log(s, pt);
  await p.mouse.click(pt.x, pt.y);
  for (let i=0;i<6;i++){ await p.waitForTimeout(200); console.log(await p.evaluate(()=>{const b=document.querySelector('[data-testid=board3d]').board3d; return JSON.stringify({busy:b.busy, n:b.tweens.length, t:performance.now()|0})}))}
}
await p.waitForTimeout(2500);
console.log(await p.locator('.chess-moves').innerText());
await browser.close();
