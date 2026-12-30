// The TV app's pictures (tvapp/): the wide tile that Fire TV and Google TV show, and the icon. LAYOUT=side|stack OUT=file for a try.
// Everything is centred by measuring what is really painted, not the boxes around it (Martin: "I always look at it the way that is not centralized").
import { chromium } from 'playwright';
import fs from 'node:fs';
const b = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const p = await b.newPage({ viewport: { width: 320, height: 180 }, deviceScaleFactor: 2 });
const icon = 'data:image/png;base64,' + fs.readFileSync('public/icon-512.png', 'base64');
const font = 'data:font/woff2;base64,' + fs.readFileSync('node_modules/@fontsource/cinzel/files/cinzel-latin-700-normal.woff2', 'base64');
const layout = process.env.LAYOUT || 'side', res = 'tvapp/app/src/main/res/drawable-xhdpi/', out = process.env.OUT || res + 'banner.png';
const side = layout === 'side';
await p.setContent(`<style>@font-face{font-family:C;src:url(${font})}
body{margin:0;width:320px;height:180px;overflow:hidden;position:relative;font:700 ${side ? 37 : 27}px/1 C;color:#fbf6ea}
#bg{position:absolute;inset:0;background:${side
  ? 'radial-gradient(circle at var(--x,88px) 90px,#0f0d0a 82px,transparent 146px),radial-gradient(ellipse at 76% 50%,#1f6f52,#114432 48%,#0a1f17)'
  : 'radial-gradient(circle at 50% var(--y,66px),#0f0d0a 58px,transparent 122px),radial-gradient(ellipse at 50% 60%,#1f6f52,#114432 52%,#0a1f17)'}}
.k{position:absolute;left:0;top:0;white-space:nowrap}
img.k{width:${side ? 166 : 128}px;-webkit-mask:radial-gradient(circle closest-side,#000 93%,transparent)}
.w{text-shadow:0 2px 6px #000b}.tv{color:#f2d98a}
.l{height:3px;width:30px;border-radius:2px;background:linear-gradient(90deg,#e8c77600,#e8c776)}.l.r{transform:scaleX(-1)}
</style><div id=bg></div><img class=k id=medal src="${icon}">${side ? '<div class="k w" id=a>Table</div><div class="k w" id=b>Games</div><div class="k w tv" id=c>TV</div><i class="k l" id=l></i><i class="k l r" id=r></i>' : '<div class="k w" id=a>Table Games <span class=tv>TV</span></div>'}`);
await p.evaluate(async () => { await document.fonts.ready; await document.getElementById('medal').decode(); });
/** the painted part of one element: alone on black, without its shadow, everything brighter than the ink */
const ink = async (id) => {
  await p.evaluate((id) => { document.body.style.background = '#000'; for (const e of document.body.children) if (e.tagName !== 'STYLE') e.style.visibility = e.id === id ? '' : 'hidden'; const e = document.getElementById(id); e.style.left = '40px'; e.style.top = '6px'; e.style.textShadow = 'none'; }, id);
  const shot = 'data:image/png;base64,' + (await p.screenshot()).toString('base64');
  const r = await p.evaluate(async (src) => {
    const i = new Image(); i.src = src; await i.decode();
    const c = Object.assign(document.createElement('canvas'), { width: i.width, height: i.height }), g = c.getContext('2d'); g.drawImage(i, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data; let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4] > 110) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
    return { x: x0 / 2 - 40, y: y0 / 2 - 6, w: (x1 - x0) / 2, h: (y1 - y0) / 2 };
  }, shot);
  await p.evaluate((id) => (document.getElementById(id).style.textShadow = ''), id);
  return r;
};
const at = {}, size = {};
for (const id of side ? ['medal', 'a', 'b', 'c'] : ['medal', 'a']) size[id] = await ink(id);
/** put the middle of what is painted at x, y */
const put = (id, x, y) => (at[id] = [x - size[id].x - size[id].w / 2, y - size[id].y - size[id].h / 2]);
const report = [];
if (side) {
  const words = Math.max(size.a.w, size.b.w, size.c.w), free = (320 - size.medal.w - words) / 3; // left margin = space between = right margin
  const mx = free + size.medal.w / 2, wx = 320 - free - words / 2, step = size.b.h + 14;
  put('medal', mx, 90); put('a', wx, 90 - step); put('b', wx, 90); put('c', wx, 90 + step);
  const gap = 9, w = (words - size.c.w) / 2 - gap;
  Object.assign(at, { l: [wx - size.c.w / 2 - gap - w, 90 + step - 1.5], r: [wx + size.c.w / 2 + gap, 90 + step - 1.5] });
  await p.evaluate(([w, x]) => { for (const e of document.querySelectorAll('.l')) e.style.width = w + 'px'; document.getElementById('bg').style.setProperty('--x', x + 'px'); }, [w, mx]);
  report.push(`margins: left ${free.toFixed(1)}, between ${free.toFixed(1)}, right ${free.toFixed(1)}; words around x ${wx.toFixed(1)}`);
} else {
  const free = (180 - size.medal.h - size.a.h) / 3;
  put('medal', 160, free + size.medal.h / 2); put('a', 160, 180 - free - size.a.h / 2);
  await p.evaluate((y) => document.getElementById('bg').style.setProperty('--y', y + 'px'), free + size.medal.h / 2);
  report.push(`margins: top ${free.toFixed(1)}, between ${free.toFixed(1)}, bottom ${free.toFixed(1)}`);
}
await p.evaluate((at) => { for (const e of document.body.children) if (e.tagName !== 'STYLE') e.style.visibility = ''; for (const [id, [x, y]] of Object.entries(at)) Object.assign(document.getElementById(id).style, { left: x + 'px', top: y + 'px' }); }, at);
await p.screenshot({ path: out });
if (!process.env.OUT) fs.copyFileSync('public/icon-192.png', res + 'icon.png');
console.log(layout, report.join(' '));
await b.close();
