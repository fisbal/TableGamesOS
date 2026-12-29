/**
 * Our own drawings for the gifts and signs of the games. An emoji is drawn by the device: the TV sticks of 2019 to 2021 have none of the newer
 * ones (ice) and show an empty box. Texts keep the emoji, `Drawn` (ui/Drawn.tsx) and `writeDrawn` put the drawing in its place.
 */
const grad = (id: string, a: string, b: string, c = b, line = false) =>
  `<linearGradient id="${id}" x1="${line ? 0 : 0.2}" y1="0" x2="${line ? 0 : 0.8}" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${c}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
const GOLD = grad('g', '#fff1b0', '#b87414', '#f2bd3d');
const svg = (defs: string, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs>${defs}</defs><g stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
const INK = 'stroke="#1d1206" stroke-width="2.6"';

const ART: Record<string, string> = {
  // a present
  '🎁': svg(
    grad('r', '#ff7b68', '#a3121f', '#dd2f37') + GOLD,
    `<path d="M10 30h44v26a3 3 0 0 1-3 3H13a3 3 0 0 1-3-3z" fill="url(#r)" ${INK}/><path d="M27 30h10v29H27z" fill="url(#g)"/><path d="M10 30h44v6H10z" fill="#000" opacity=".2"/><path d="M6 19h52v12H6z" fill="url(#r)" ${INK}/><path d="M27 19h10v12H27z" fill="url(#g)"/><path d="M32 18C24 20 13 17 14 10c1-7 13-6 18 8zM32 18c8 2 19-1 18-8-1-7-13-6-18 8z" fill="url(#g)" ${INK}/><circle cx="32" cy="17" r="4.500" fill="#ffe9a0" ${INK}/>`,
  ),
  '⭐': svg(GOLD, `<path d="M32 4l8.300 17.600 19.200 2.600-14 13.400 3.500 19.200L32 47.500 15 56.800l3.500-19.200-14-13.400 19.200-2.600z" fill="url(#g)" ${INK}/><path d="M32 11l5.600 12.600L32 26l-9-1.500z" fill="#fff" opacity=".55"/>`),
  // throw again: a die, and the arrow around it
  '🔁': svg(
    grad('w', '#ffffff', '#c9c2b2', '#f7f2e6') + grad('v', '#8ff5b8', '#128a4d', '#35c878'),
    `<path d="M52.500 22A23 23 0 0 0 12 21M11.500 42A23 23 0 0 0 52 43" fill="none" stroke="#1d1206" stroke-width="12"/><path d="M52.500 22A23 23 0 0 0 12 21M11.500 42A23 23 0 0 0 52 43" fill="none" stroke="url(#v)" stroke-width="7"/><path d="M5 10v17h17zM59 54V37H42z" fill="url(#v)" ${INK}/><rect x="20" y="20" width="24" height="24" rx="6" fill="url(#w)" ${INK}/><g fill="#1d1206"><circle cx="26.500" cy="26.500" r="2.600"/><circle cx="37.500" cy="37.500" r="2.600"/><circle cx="32" cy="32" r="2.600"/></g>`,
  ),
  // a block of ice
  '🧊': svg(
    grad('t', '#ffffff', '#a8e6ff') + grad('l', '#8fdcff', '#2b8fd6') + grad('d', '#4fb4ee', '#125a9c'),
    `<path d="M32 5l25 12v28L32 59 7 45V17z" fill="#1d1206" stroke="#1d1206" stroke-width="5"/><path d="M32 5l25 12-25 13L7 17z" fill="url(#t)"/><path d="M7 17l25 13v29L7 45z" fill="url(#l)"/><path d="M57 17L32 30v29l25-14z" fill="url(#d)"/><path d="M32 30v29M7 17l25 13 25-13" fill="none" stroke="#e9faff" stroke-width="2.200"/><path d="M13 27l6 3v12l-6-3z" fill="#fff" opacity=".75"/><path d="M22 33l4 2v8l-4-2z" fill="#fff" opacity=".5"/><path d="M39 50l12-15" stroke="#bfeaff" stroke-width="3" opacity=".7"/><path d="M22 16l10-5 8 3-11 6z" fill="#fff"/>`,
  ),
  '🛡': svg(
    GOLD + grad('b', '#7cc0ff', '#123f86', '#2f7fd6'),
    `<path d="M32 4c8 5 16 7 25 7 0 23-5 39-25 49C12 50 7 34 7 11c9 0 17-2 25-7z" fill="url(#g)" ${INK}/><path d="M32 12c6 3.500 12 5 18 5.300-.500 17-5 28-18 35.200z" fill="#1c559f"/><path d="M32 12c-6 3.500-12 5-18 5.300.500 17 5 28 18 35.200z" fill="url(#b)"/><path d="M22 32l7.500 7.500L43 25" fill="none" stroke="#1d1206" stroke-width="9"/><path d="M22 32l7.500 7.500L43 25" fill="none" stroke="#fff" stroke-width="5.500"/>`,
  ),
  // send back: the arrow bounces off a mirror
  '↩': svg(
    GOLD + grad('m', '#ffffff', '#6fa4cf', '#cfeaff') + grad('o', '#ffc56e', '#d6430d', '#ff8427'),
    `<path d="M47 5h6a6 6 0 0 1 6 6v42a6 6 0 0 1-6 6h-6z" fill="url(#g)" ${INK}/><path d="M50.500 11h2v42h-2z" fill="url(#m)"/><path d="M8 13h20c12 0 17 7 17 15.500S40 44 28 44h-6" fill="none" stroke="#1d1206" stroke-width="13"/><path d="M25 29v30L4 44z" fill="#1d1206" stroke="#1d1206" stroke-width="5"/><path d="M8 13h20c12 0 17 7 17 15.500S40 44 28 44h-6" fill="none" stroke="url(#o)" stroke-width="7.500"/><path d="M24 31v26L6 44z" fill="url(#o)" stroke="#ff8427" stroke-width="1.500"/>`,
  ),
  '⚡': svg(GOLD + grad('y', '#fff9c2', '#ff9a0a', '#ffd52e'), `<path d="M37 3L11 36h17l-6 25 31-36H34z" fill="url(#y)" ${INK}/><path d="M34 10L18 32h9z" fill="#fff" opacity=".7"/>`),
  '🧲': svg(
    grad('r', '#ff8878', '#9f0f1f', '#e0323a') + grad('s', '#ffffff', '#93a1b0', '#dfe7ee'),
    `<g transform="translate(5 6) scale(.86) rotate(38 32 32)"><path d="M8 8h15v24a9 9 0 0 0 18 0V8h15v24a24 24 0 0 1-48 0z" fill="url(#r)" ${INK}/><path d="M8 8h15v12H8zM41 8h15v12H41z" fill="url(#s)" ${INK}/><path d="M13 24v9a19 19 0 0 0 5 12" fill="none" stroke="#fff" stroke-width="3" opacity=".6"/></g><path d="M46 4l2 6 7-2M61 14l-3 6 4 4" fill="none" stroke="#8fe0ff" stroke-width="3.200"/>`,
  ),
  // rain of fire
  '☄': svg(
    grad('f', '#fff2a0', '#e0290c', '#ff8a1c') + grad('k', '#b98a66', '#3c1d12', '#74432c'),
    `<path d="M60 4C46 6 33 12 25 21l9-13C24 13 14 24 9 34 3 48 12 60 24 60c13 0 22-9 22-21 0-3 0-5-1-8l-6 5C43 25 51 14 60 4z" fill="url(#f)" ${INK}/><path d="M43 17C33 23 24 30 19 38l14 9c1-11 4-21 10-30z" fill="#ffe24d" opacity=".85"/><circle cx="24.500" cy="44.500" r="12" fill="url(#k)" ${INK}/><circle cx="21" cy="41" r="3" fill="#3c1d12" opacity=".7"/><circle cx="28" cy="48" r="2.300" fill="#3c1d12" opacity=".7"/><path d="M17 38a10 10 0 0 1 9-3" fill="none" stroke="#ffd9b0" stroke-width="2.200" opacity=".8"/>`,
  ),
  // a turn is missed: the player is jumped over
  '⏭': svg(
    grad('b', '#9ad2ff', '#1a4fa8', '#3f8fe8') + GOLD,
    `<path d="M9 32C12 12 38 6 50 26" fill="none" stroke="#1d1206" stroke-width="12"/><path d="M9 32C12 12 38 6 50 26" fill="none" stroke="url(#b)" stroke-width="7"/><path d="M61 17l-4 24-20-12z" fill="url(#b)" ${INK}/><circle cx="28" cy="39" r="6.500" fill="url(#g)" ${INK}/><path d="M15 60c0-8 5-13 13-13s13 5 13 13z" fill="url(#g)" ${INK}/>`,
  ),
  '💤': svg(
    grad('b', '#b9d8ff', '#3a57b8', '#6f9cf0'),
    `<g fill="none" stroke="#1d1206" stroke-width="11"><path d="M8 33h20L8 57h21"/><path d="M34 18h15L34 36h16" stroke-width="9"/><path d="M52 5h7l-7 9h8" stroke-width="7"/></g><g fill="none" stroke="url(#b)" stroke-width="6.500"><path d="M8 33h20L8 57h21"/><path d="M34 18h15L34 36h16" stroke-width="5"/><path d="M52 5h7l-7 9h8" stroke-width="3.600"/></g>`,
  ),
  // nothing can touch this player: a bubble
  '🫧': svg(
    `<radialGradient id="q" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".35" stop-color="#9ff0ff" stop-opacity=".45"/><stop offset="1" stop-color="#3fb6ff" stop-opacity=".9"/></radialGradient>` + GOLD,
    `<circle cx="32" cy="32" r="26" fill="url(#q)" ${INK}/><path d="M32 13l4.600 14.400L51 32l-14.400 4.600L32 51l-4.600-14.400L13 32l14.400-4.600z" fill="url(#g)" ${INK}/><path d="M13 24a21 21 0 0 1 10-10" fill="none" stroke="#fff" stroke-width="3.600"/>`,
  ),
  '🏆': svg(
    GOLD,
    `<path d="M17 12H7c0 12 5 18 13 19M47 12h10c0 12-5 18-13 19" fill="none" stroke="#1d1206" stroke-width="8.500"/><path d="M17 12H7c0 12 5 18 13 19M47 12h10c0 12-5 18-13 19" fill="none" stroke="#e5ab33" stroke-width="4"/><path d="M15 5h34c0 20-4 32-13 35v8h8a4 4 0 0 1 4 4v7H16v-7a4 4 0 0 1 4-4h8v-8C19 37 15 25 15 5z" fill="url(#g)" ${INK}/><path d="M21 10c0 11 2 18 6 23" fill="none" stroke="#fff" stroke-width="4" opacity=".75"/>`,
  ),
  '⚔': svg(
    grad('s', '#ffffff', '#7e8d9c', '#d5dee6') + GOLD,
    `<g id="a"><path d="M8 4l5 1 34 34-6 6L7 11z" fill="url(#s)" ${INK}/><path d="M36 50l14-14M46 46l10 10" fill="none" stroke="#1d1206" stroke-width="9"/><path d="M36 50l14-14M46 46l10 10" fill="none" stroke="url(#g)" stroke-width="4.500"/></g><use href="#a" transform="matrix(-1 0 0 1 64 0)"/>`,
  ),
};

/** The address of the drawing for a sign, if we have one. */
const urls = new Map<string, string>();
export function artOf(sign: string): string | undefined {
  const key = sign.replace(/\uFE0F/g, '');
  if (!ART[key]) return;
  if (!urls.has(key)) urls.set(key, 'data:image/svg+xml,' + encodeURIComponent(ART[key]!));
  return urls.get(key);
}
/** Cuts a text into plain pieces and signs that we have drawn. */
const SIGN = new RegExp(`(${Object.keys(ART).join('|')})\\uFE0F?`, 'gu');
export function pieces(text: string): (string | { sign: string; src: string })[] {
  const out: (string | { sign: string; src: string })[] = [];
  let at = 0;
  for (const m of text.matchAll(SIGN)) {
    if (m.index > at) out.push(text.slice(at, m.index));
    out.push({ sign: m[0], src: artOf(m[0])! });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
/** Writes a text into an element, with our drawings. */
export function writeDrawn(el: HTMLElement, text: string) {
  el.replaceChildren(
    ...pieces(text).map((x) => {
      if (typeof x === 'string') return x;
      const img = new Image();
      img.src = x.src;
      img.alt = '';
      img.className = 'art';
      return img;
    }),
  );
}
export const SIGNS_DRAWN = Object.keys(ART);
