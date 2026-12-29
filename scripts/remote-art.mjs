// The controller's own icon (public/remote/), from art/remote-icon.svg: phones cut the corners themselves, so the pictures go to the edge.
import { chromium } from 'playwright';
import fs from 'node:fs';
const svg = fs.readFileSync('art/remote-icon.svg', 'utf8');
const square = svg.replace('rx="46"', 'rx="0"');
// maskable: only the middle 80 % is sure to be seen
const safe = square.replace('viewBox="0 0 200 200"', 'viewBox="-20 -20 240 240"').replace('<rect width="200" height="200"', '<rect x="-20" y="-20" width="240" height="240"');
const b = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
for (const [name, size, art] of [['icon-192', 192, svg], ['icon-512', 512, svg], ['icon-maskable-512', 512, safe], ['apple-touch-icon', 180, square]]) {
  const p = await b.newPage({ viewport: { width: size, height: size } });
  await p.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${art}`);
  await p.screenshot({ path: `public/remote/${name}.png`, omitBackground: true });
  await p.close();
}
await b.close();
