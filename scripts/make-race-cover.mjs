// Draws the catalogue picture of Petits Chevaux from the game's own 3D horses. Needs the dev server: npx vite
import { chromium } from 'playwright';
import fs from 'node:fs';

const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const p = await browser.newPage();
await p.goto((process.env.APP_URL || 'http://localhost:5173/') + 'demo/cover.html');
await p.waitForFunction(() => document.title === 'ready');
const data = await p.evaluate(() => {
  const src = document.getElementById('c'), out = document.createElement('canvas');
  out.width = 640;
  out.height = 340;
  const g = out.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, 640, 340);
  return out.toDataURL('image/webp', 0.88);
});
fs.writeFileSync('src/client/games/chevaux/cover.webp', Buffer.from(data.split(',')[1], 'base64'));
await browser.close();
