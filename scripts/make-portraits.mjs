// Draws the avatars' portraits again after a change to their looks (src/shared/avatars.ts, src/client/three/avatars).
// First: npx vite --config demo/vite.config.ts --port 5199
import { chromium } from 'playwright';
import fs from 'node:fs';

const out = 'src/client/ui/avatars';
const args = ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const browser = await chromium.launch({ args }).catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args }));
const page = await browser.newPage();
await page.goto('http://localhost:5199/sheet.html?view=head&w=768&h=768');
await page.waitForFunction('window.ready', null, { timeout: 200000 });
const all = await page.evaluate(() =>
  [...document.querySelectorAll('canvas')].map((c) => {
    const d = document.createElement('canvas');
    d.width = d.height = 256;
    const g = d.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(c, 0, 0, 256, 256);
    return [c.dataset.id, d.toDataURL('image/webp', 0.82)];
  }),
);
fs.mkdirSync(out, { recursive: true });
let size = 0;
for (const [id, url] of all) {
  const f = Buffer.from(url.split(',')[1], 'base64');
  size += f.length;
  fs.writeFileSync(`${out}/${id}.webp`, f);
}
console.log(all.length, 'portraits,', Math.round(size / 1024), 'KB');
await browser.close();
