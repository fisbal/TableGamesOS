// Pictures of the invitation page (src/invite): the games' own covers, photographed from the home page, and the picture that WhatsApp and text
// messages show with the link (public/play/table-games-os.jpg). Run it again after a new game or a new cover: APP_URL=http://127.0.0.1:4173/ node scripts/invite-art.mjs [covers|share]
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const URL = process.env.APP_URL || 'http://localhost:5173/';
const what = process.argv[2];
const b = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
if (what !== 'share') {
  const p = await b.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, locale: 'en-CA', reducedMotion: 'reduce' });
  await p.goto(URL);
  await p.locator('.game-cover').first().waitFor();
  // the home page shows the games in the order of the catalogue
  const ids = [...fs.readFileSync('src/client/games/registry.tsx', 'utf8').matchAll(/^  \{ id: '(\w+)'/gm)].map((m) => m[1]);
  for (const [i, id] of ids.entries()) {
    const cover = p.locator('.game-card:not(.game-soon) .game-cover').nth(i);
    await cover.scrollIntoViewIfNeeded();
    await p.waitForTimeout(400);
    const { x, y, width, height } = await cover.boundingBox();
    // the middle of the cover, in the shape of the cards on the invitation (250 x 156)
    const png = await p.screenshot({ type: 'png', clip: { x: x + (width - 256) / 2, y: y + (height - 160) / 2, width: 256, height: 160 } });
    fs.writeFileSync('/tmp/cover.png', png);
    execFileSync('python3', ['-c', `from PIL import Image; Image.open('/tmp/cover.png').convert('RGB').save('src/invite/covers/${id}.webp', quality=82, method=6)`]);
    console.log(id);
  }
}
if (what !== 'covers') {
  const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
  await p.goto(URL + 'play/?picture');
  await p.locator('body[data-ready]').waitFor();
  await p.waitForTimeout(800);
  await p.screenshot({ path: 'public/play/table-games-os.jpg', type: 'jpeg', quality: 86 });
}
await b.close();
