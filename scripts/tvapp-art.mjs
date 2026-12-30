// The TV app's pictures (tvapp/): the banner that Fire TV and Google TV show, and the icon.
import { chromium } from 'playwright';
import fs from 'node:fs';
const b = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const p = await b.newPage({ viewport: { width: 320, height: 180 }, deviceScaleFactor: 2 });
const icon = 'data:image/png;base64,' + fs.readFileSync('public/icon-512.png', 'base64');
const font = 'data:font/woff2;base64,' + fs.readFileSync('node_modules/@fontsource/cinzel/files/cinzel-latin-700-normal.woff2', 'base64');
// the medal of the icon without its square, on the same ink, as tall as the tile; the name in letters that are read from the sofa
await p.setContent(`<style>@font-face{font-family:C;src:url(${font})}
body{margin:0;width:320px;height:180px;overflow:hidden;position:relative;background:radial-gradient(circle at 88px 90px,#0f0d0a 84px,transparent 150px),radial-gradient(ellipse at 78% 45%,#1f6f52,#114432 48%,#0a1f17);font:700 40px/1 C}
img{position:absolute;left:0;top:2px;width:176px;height:176px;-webkit-mask:radial-gradient(circle closest-side,#000 93%,transparent)}
div{position:absolute;left:176px;top:50%;transform:translateY(-50%);color:#fbf6ea;text-shadow:0 2px 6px #000b}
b{display:flex;align-items:center;gap:9px;color:#f2d98a}b::after{content:'';width:62px;height:3px;border-radius:2px;background:linear-gradient(90deg,#e8c776,#e8c77600)}
</style><img src="${icon}"><div>Table<br>Games<br><b>TV</b></div>`);
await p.evaluate(() => document.fonts.ready);
const out = 'tvapp/app/src/main/res/drawable-xhdpi/';
await p.screenshot({ path: out + 'banner.png' });
fs.copyFileSync('public/icon-192.png', out + 'icon.png');
await b.close();
