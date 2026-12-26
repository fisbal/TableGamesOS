// Draws the avatars' portraits again after a change to their looks (src/shared/avatars.ts, src/client/three/avatars, src/client/three/humans):
// each android in the eight skin colours, "stella.webp" being its own colour and "stella-5.webp" another one.
// First: npx vite --config demo/vite.config.ts --port 5199. IDS=stella,rex draws only these.
import { chromium } from 'playwright';
import fs from 'node:fs';

const out = 'src/client/ui/avatars';
const args = ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const browser = await chromium.launch({ args }).catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args }));
const ids = (process.env.IDS ?? 'stella,rex,luna,ace,ruby,duke,kira,ziggy,maya,turbo,coco,kenzo,jade,bolt,nova,milo,regina,marin,pixel,gusto').split(',');
fs.mkdirSync(out, { recursive: true });
let size = 0, made = 0;
async function draw(id) {
  const page = await browser.newPage();
  await page.goto(`http://localhost:5199/sheet.html?view=head&w=640&h=640&yaw=0.18&steps=4&skins=0,1,2,3,4,5,6,7&ids=${id}`);
  await page.waitForFunction('window.ready', null, { timeout: 200000 });
  const all = await page.evaluate(() =>
    [...document.querySelectorAll('canvas')].map((c) => {
      const d = document.createElement('canvas');
      d.width = d.height = 256;
      const g = d.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(c, 0, 0, 256, 256);
      return [c.dataset.id, d.toDataURL('image/webp', 0.8)];
    }),
  );
  for (const [word, url] of all) {
    const f = Buffer.from(url.split(',')[1], 'base64');
    size += f.length;
    made++;
    fs.writeFileSync(`${out}/${word}.webp`, f);
  }
  await page.close();
}
await Promise.all([0, 1, 2, 3].map(async () => { while (ids.length) await draw(ids.shift()); }));
console.log(made, 'portraits,', Math.round(size / 1024), 'KB');
await browser.close();
