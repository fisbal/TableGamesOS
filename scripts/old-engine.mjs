// An older Chromium from Google's own archive of builds, to see what an old TV sees. node scripts/old-engine.mjs 108 94 → /tmp/old-engines/<version>
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const BUILDS = { 108: 1058929, 105: 1027018, 94: 911515 };
export const DIR = process.env.OLD_DIR || '/tmp/old-engines';
/** the program itself, fetched the first time */
export async function oldEngine(version) {
  const to = `${DIR}/${version}`, exe = `${to}/chrome-linux/chrome`;
  if (fs.existsSync(exe)) return exe;
  const all = 'https://www.googleapis.com/storage/v1/b/chromium-browser-snapshots/o', want = BUILDS[version];
  const { prefixes } = await (await fetch(`${all}?prefix=Linux_x64/${String(want).slice(0, -2)}&delimiter=/&fields=prefixes`)).json();
  const near = prefixes.map((p) => Number(p.split('/')[1])).sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0];
  const zip = Buffer.from(await (await fetch(`https://www.googleapis.com/download/storage/v1/b/chromium-browser-snapshots/o/Linux_x64%2F${near}%2Fchrome-linux.zip?alt=media`)).arrayBuffer());
  fs.mkdirSync(to, { recursive: true });
  fs.writeFileSync(to + '.zip', zip);
  execFileSync('unzip', ['-qo', to + '.zip', '-d', to]);
  fs.rmSync(to + '.zip');
  return exe;
}
if (process.argv[1]?.endsWith('old-engine.mjs')) for (const v of process.argv.slice(2)) console.log(v, await oldEngine(v));
