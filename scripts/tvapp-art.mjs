// The TV app's pictures (tvapp/): the banner that Fire TV and Google TV show, and the icon.
import { chromium } from 'playwright';
import fs from 'node:fs';
const b = await chromium.launch().catch(() => chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }));
const p = await b.newPage({ viewport: { width: 320, height: 180 }, deviceScaleFactor: 2 });
const icon = 'data:image/png;base64,' + fs.readFileSync('public/icon-512.png', 'base64');
const font = 'data:font/woff2;base64,' + fs.readFileSync('node_modules/@fontsource/cinzel/files/cinzel-latin-700-normal.woff2', 'base64');
await p.setContent(`<style>@font-face{font-family:C;src:url(${font})}body{margin:0;width:320px;height:180px;display:flex;align-items:center;justify-content:center;gap:16px;background:radial-gradient(ellipse at 30% 50%,#1c6349,#0d3527 50%,#0b0a08);font:700 27px/1.12 C;color:#f3efe6}img{width:104px;height:104px;border-radius:22px;box-shadow:0 8px 22px #000a}b{color:#e8c776}</style><img src="${icon}"><div>Table<br>Games<br><b>TV</b></div>`);
await p.evaluate(() => document.fonts.ready);
const out = 'tvapp/app/src/main/res/drawable-xhdpi/';
await p.screenshot({ path: out + 'banner.png' });
fs.copyFileSync('public/icon-192.png', out + 'icon.png');
await b.close();
