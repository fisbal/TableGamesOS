// The controller's own icon, from art/remote-icon.svg: one of the family (gold ring, four diamonds, black), with the small console inside the ring.
// Martin, 2026-12-29: "Doesn't fit": the first one stood alone, and his Samsung cut its top and bottom. Every phone cuts icons in its own shape, so:
// public/remote/ = website and iPhone, remoteapp/ = the Android app. SHEET=file.png also draws the icon in every shape, to look at.
import { chromium } from 'playwright';
import fs from 'node:fs';
const svg = fs.readFileSync('art/remote-icon.svg', 'utf8');
/** `part` of the picture taken by the whole icon; the ground goes to the edge by itself */
const at = (part) => { const side = 512 / part, o = (512 - side) / 2; return svg.replace('viewBox="0 0 512 512"', `viewBox="${o} ${o} ${side} ${side}"`); };
const bare = (s) => s.replace(/<rect id="back"[^>]*>/, '');
const RES = 'remoteapp/app/src/main/res/';
const b = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const draw = async (file, size, art, radius = 0) => {
  const p = await b.newPage({ viewport: { width: size, height: size } });
  await p.setContent(`<style>body{margin:0;background:none}svg{display:block;width:${size}px;height:${size}px;border-radius:${radius}%}</style>${art}`);
  await p.screenshot({ path: file, omitBackground: true });
  await p.close();
};
// an adaptive icon is 108 wide and a phone shows 72 of it: the same size as the other icons of the family
const FRONT = 0.72;
await draw('public/remote/icon-192.png', 192, at(1), 23);
await draw('public/remote/icon-512.png', 512, at(1), 23);
await draw('public/remote/icon-maskable-512.png', 512, at(0.8)); // only the middle 80 % is sure to be seen
await draw('public/remote/apple-touch-icon.png', 180, at(0.94)); // an iPhone cuts the corners itself
await draw(RES + 'drawable-nodpi/icon_front.png', 512, bare(at(FRONT)));
await draw(RES + 'mipmap-xxxhdpi/icon.png', 192, at(1), 23);
if (process.env.SHEET) {
  const pic = (f) => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64');
  const old = process.env.OLD, front = pic(RES + 'drawable-nodpi/icon_front.png');
  const cell = (src, shape, name, w = 150) => `<figure><div style="${shape}"><img src="${src}" style="width:${w}%;margin:${(100 - w) / 2}%"></div><figcaption>${name}</figcaption></figure>`;
  const round = 'border-radius:50%', soft = 'border-radius:43% / 43%', sq = 'border-radius:18%';
  const p = await b.newPage({ viewport: { width: 1000, height: 250 }, deviceScaleFactor: 2 });
  await p.setContent(`<style>body{margin:0;background:#8a7b66;font:600 17px sans-serif;color:#fff;display:flex;gap:26px;padding:26px}figure{margin:0;text-align:center}figure>div{width:160px;height:160px;overflow:hidden;background:#0b0a08}img{display:block}figcaption{margin-top:12px}</style>
  ${old ? cell(pic(old), soft, 'Before') : ''}${cell(front, soft, 'Samsung')}${cell(front, round, 'Round')}${cell(front, sq, 'Square')}${cell(pic('public/remote/apple-touch-icon.png'), 'border-radius:22.500%', 'iPhone', 100)}`);
  await p.screenshot({ path: process.env.SHEET });
}
await b.close();
