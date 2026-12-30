/**
 * The invitation, /play/: the page behind the link that people send each other. A round table, nine people, one free seat: yours.
 * Light on purpose (no React, no game code): it must open at once on a phone, from a message. Its words are in words.ts, its pictures come from
 * scripts/invite-art.mjs. ?from=Martin&who=rex = signed by the person who invites. ?t=ABCDE = the link of an open table: name, character, sit down there. ?picture = the page as the picture shown with the link.
 */
import '@fontsource/cinzel/600.css';
import '@fontsource/cinzel/700.css';
import '@fontsource-variable/figtree';
import './invite.css';
import { AVATARS, avatarDef, isAvatar } from '../shared/avatars';
import { keepAvatar } from '../client/ui/mine';
import { facePic, painting, picture, portrait, type Face } from '../client/ui/portraits';
import { sfx, startSound } from '../client/sound/sound';
import { INVITE_GAMES } from './games';
import { keepFresh } from '../client/fresh';
import { forOldEngines } from '../client/old';
import { appLink, guestFrom, inviteLink, seatLink, SIGN_MAX, sign, tableIn } from './link';
import { WORDS, type Lang } from './words';

void forOldEngines();
const COVERS = import.meta.glob<string>('./covers/*.webp', { eager: true, import: 'default', query: '?url' });
const cover = (id: string) => COVERS[`./covers/${id}.webp`]!;
const saved = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // private mode
  }
};
const PICTURE = new URLSearchParams(location.search).has('picture');
const calm = PICTURE || matchMedia('(prefers-reduced-motion: reduce)').matches;
const host = guestFrom(location.search);
const table = PICTURE ? '' : tableIn(location.search);
let lang: Lang = saved('tgos.lang') === 'fr' ? 'fr' : saved('tgos.lang') === 'en' ? 'en' : /^fr/i.test(navigator.language) ? 'fr' : 'en';
const w = () => WORDS[lang];
const put = (s: string, n: string | number) => s.replace('{n}', String(n));

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
}
/** Words that follow the language. */
const said: (() => void)[] = [];
const say = <T extends HTMLElement>(e: T, words: () => string): T => {
  const f = () => void (e.textContent = words());
  said.push(f);
  f();
  return e;
};
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)]!;
const shuffle = <T>(a: T[]) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j]!, b[i]!];
  }
  return b;
};
const id = <T extends HTMLElement>(e: T, name: string): T => (e.setAttribute('data-testid', name), e);

startSound();
document.body.classList.toggle('is-picture', PICTURE);
document.body.classList.toggle('is-table', !!table);

/* ---------------------------------------------------------- who sits where */
const mine = saved('tgos.avatar');
let me = !PICTURE && isAvatar(mine) ? avatarDef(mine)!.id : '';
const inviter = host.name ? (avatarDef(host.who)?.id ?? 'rex') : '';
// the picture always shows the same people; a visit, others each time
const FIRST = ['luna', 'gusto', 'regina', 'kenzo', 'ruby', 'marin', 'maya', 'ace', 'jade'];
const crowd = (PICTURE ? FIRST : shuffle(AVATARS.map((a) => a.id))).filter((a) => a !== me && a !== inviter).slice(0, 9);
// seat 0 is yours, at the bottom; seat 5 is across the table: the person who invites sits there
if (inviter) crowd[4] = inviter;

const stage = el('div', 'stage');
const felt = el('div', 'felt', el('div', 'felt-in'));
stage.append(el('div', 'lamp'), felt);
interface Seat { el: HTMLElement; who: string; show(f: Face): void; x: number; y: number }
const seats: Seat[] = [];

function person(who: string) {
  const pic = el('span', 'who-pic');
  const img = el('img');
  img.src = painting(who);
  img.alt = '';
  img.draggable = false;
  pic.append(img);
  const box = el('span', 'who', el('span', 'who-badge'), pic);
  box.style.setProperty('--c', avatarDef(who)!.color);
  let off = 0;
  const show = (f: Face) => {
    void picture(facePic(who, f)).then(() => {
      let p = pic.querySelector<HTMLImageElement>('.' + f);
      if (!p) {
        p = el('img', 'who-face ' + f);
        p.alt = '';
        p.src = facePic(who, f);
        pic.append(p);
      }
      pic.querySelectorAll('.is-on').forEach((x) => x.classList.remove('is-on'));
      p.classList.add('is-on');
      clearTimeout(off);
      off = window.setTimeout(() => p.classList.remove('is-on'), f === 'blink' ? 130 : 1100);
    }, () => {});
  };
  return { box, show };
}
for (let i = 1; i < 10; i++) {
  const a = Math.PI / 2 + (i * Math.PI) / 5, x = Math.cos(a), y = Math.sin(a);
  const who = crowd[i - 1]!, p = person(who);
  const seat = el('div', 'seat', p.box);
  seat.style.cssText = `--x:${x.toFixed(4)};--y:${y.toFixed(4)};--i:${i};z-index:${10 + Math.round(y * 5)}`;
  if (who === inviter) {
    seat.append(el('span', 'seat-name', host.name));
    seat.style.zIndex = '15'; // a long name lies over the neighbours
  }
  stage.append(seat);
  seats.push({ el: seat, who, show: p.show, x, y });
}

/* ---------------------------------------------------------- your seat */
const mySeat = id(el('button', 'seat seat-me'), 'seat');
mySeat.type = 'button';
mySeat.style.cssText = '--x:0;--y:1;--i:10;z-index:16';
const chair = el('span', 'chair', el('span', 'chair-ring'), el('span', 'chair-in'));
chair.lastElementChild!.innerHTML =
  '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="17" r="8.5"/><path d="M8 43c1.5-10 8-15 16-15s14.5 5 16 15z"/></svg>';
mySeat.append(chair);
stage.append(mySeat);
let myShow: ((f: Face) => void) | null = null;

/** sat down during this visit: the words above the table welcome them */
let seatedNow = false;
const kicker = say(el('p', 'kicker'), () => (seatedNow ? '' : host.name ? put(w().from, host.name) : table ? put(w().table, table) : ''));
const title = id(say(el('h1', 'title'), () => (seatedNow ? put(w().who, avatarDef(me)!.name) : w().title)), 'title');
const lead = say(el('p', 'lead'), () => (seatedNow ? w().whoSub : table ? w().tableLead : w().lead));
const hint = id(say(el('span', 'hint'), () => w().seat), 'hint');
stage.append(hint);
const speak = () => said.forEach((f) => f());

function sit(who: string, quiet = false) {
  me = who;
  seatedNow = !quiet;
  const p = person(who);
  myShow = p.show;
  mySeat.querySelectorAll('.who').forEach((x) => x.remove());
  mySeat.append(p.box);
  mySeat.classList.add('is-taken');
  hint.hidden = true;
  document.body.classList.add('is-seated');
  speak();
}
let turning = false;
async function spin() {
  if (turning) return;
  turning = true;
  mySeat.classList.add('is-turning');
  const free = shuffle(AVATARS.map((a) => a.id).filter((a) => a !== me && !crowd.includes(a)));
  const who = free[0]!;
  const reel = el('img', 'reel');
  reel.alt = '';
  mySeat.querySelector('.who')?.remove();
  mySeat.append(reel);
  void picture(painting(who));
  const steps = calm ? 0 : 11;
  for (let i = 0; i < steps; i++) {
    const src = portrait(free[(i + 1) % free.length]!);
    await picture(src).catch(() => {});
    reel.src = src;
    sfx('tick', { gap: 20 });
    if (navigator.vibrate) navigator.vibrate(4);
    await new Promise((r) => setTimeout(r, 55 + i * i * 2.2));
  }
  await picture(painting(who)).catch(() => {});
  reel.remove();
  keepAvatar(who); // the game opens with this person already chosen
  sit(who);
  mySeat.classList.remove('is-turning');
  sfx('join');
  sparks();
  setTimeout(() => myShow?.('wink'), 350);
  setTimeout(() => {
    const s = pick(seats);
    s.show(pick<Face>(['wink', 'kiss']));
    bubble(s, pick(w().cheers));
  }, 700);
  turning = false;
}
mySeat.addEventListener('click', () => void spin());

/** Gold from your seat, when you sit down. */
function sparks() {
  if (calm) return;
  for (let i = 0; i < 22; i++) {
    const s = el('i', 'spark'), a = Math.PI * (1 + Math.random()), d = 70 + Math.random() * 130;
    s.textContent = i % 3 ? '' : pick(['♠', '♥', '♦', '♣']);
    mySeat.append(s);
    s.animate(
      [
        { transform: 'translate(-50%,-50%) scale(.2)', opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d}px)) rotate(${Math.random() * 500}deg) scale(1)`, opacity: 1, offset: 0.55, easing: 'ease-in' },
        { transform: `translate(calc(-50% + ${Math.cos(a) * d * 1.15}px), calc(-50% + ${Math.sin(a) * d + 90}px)) rotate(${Math.random() * 900}deg) scale(.7)`, opacity: 0 },
      ],
      { duration: 900 + Math.random() * 600, easing: 'cubic-bezier(.1,.8,.3,1)' },
    ).onfinish = () => s.remove();
  }
}
let talking: HTMLElement | null = null;
function bubble(s: Seat, words: string) {
  talking?.remove();
  const b = (talking = el('span', 'bubble' + (s.y < -0.6 ? ' is-far' : ''), words));
  b.style.cssText = `--x:${s.x.toFixed(3)};--y:${s.y.toFixed(3)}`;
  stage.append(b);
  // near the edge of the screen it moves inwards, the whole sentence stays readable
  const page = document.documentElement.clientWidth, half = b.offsetWidth / 2, x = stage.getBoundingClientRect().left + b.offsetLeft;
  const dx = Math.max(0, 8 + half - x) || Math.min(0, page - 8 - half - x);
  b.style.setProperty('--dx', dx + 'px');
  setTimeout(() => b.remove(), 2800);
}

/* ---------------------------------------------------------- the deck in the middle: a game is dealt to somebody, the next one turns over */
const deck = el('div', 'deck', el('span', 'under'), el('span', 'under'));
const label = el('span', 'deck-name');
stage.append(deck, label);
// after the games, a mystery card: more are coming (Martin: "Don't forget to mention that")
const SOON = { id: 'soon', en: WORDS.en.soon, fr: WORDS.fr.soon };
const order = [...INVITE_GAMES.filter((g) => !g.solo), SOON];
let at = PICTURE ? 0 : Math.floor(Math.random() * (order.length - 1));
const card = (i: number) => {
  const c = el('span', 'card');
  const g = order[i % order.length]!;
  if (g === SOON) {
    c.classList.add('is-soon');
    c.textContent = '?';
  } else c.style.backgroundImage = `url("${cover(g.id)}")`;
  return c;
};
let top_ = card(at);
deck.append(top_);
said.push(() => void (label.textContent = order[at % order.length]![lang]));
let turn = Math.floor(Math.random() * 9);
function deal() {
  const old = top_;
  at = (at + 1) % order.length;
  top_ = card(at);
  const next = order[(at + 1) % order.length]!;
  if (next !== SOON) void picture(cover(next.id)).catch(() => {});
  deck.append(top_);
  label.textContent = order[at]![lang];
  if (calm) return old.remove();
  // the round goes on: once you sit, you get cards too
  turn = (turn + 1) % (me ? 10 : 9);
  const s = seats[turn];
  const x = s ? s.x : 0, y = s ? s.y : 1, R = stage.clientWidth;
  deck.append(old);
  old.animate(
    [
      { transform: 'none', opacity: 1 },
      { transform: `translate(${x * R * 0.36}px, ${y * R * 0.36}px) rotate(${(x < 0 ? -1 : 1) * 200}deg) scale(.22)`, opacity: 1, offset: 0.85 },
      { transform: `translate(${x * R * 0.4}px, ${y * R * 0.4}px) rotate(${(x < 0 ? -1 : 1) * 220}deg) scale(.15)`, opacity: 0 },
    ],
    { duration: 620, easing: 'cubic-bezier(.35,.1,.3,1)' },
  ).onfinish = () => {
    old.remove();
    const f = pick<Face>(['wink', 'wink', 'kiss']);
    s ? s.show(f) : myShow?.(f);
  };
  top_.animate([{ transform: 'rotateY(88deg) scale(.94)' }, { transform: 'none' }], { duration: 380, delay: 130, fill: 'backwards', easing: 'cubic-bezier(.2,1.3,.4,1)' });
}
deck.addEventListener('click', () => {
  sfx('deal');
  deal();
});

/* ---------------------------------------------------------- buttons */
const play = id(say(el('a', 'btn btn-gold btn-big'), () => w().play), 'play');
play.href = '../';
const free = say(el('p', 'free'), () => (table ? put(w().code, table) : w().free));
const keep = id(say(el('button', 'btn'), () => w().keep), 'keep');
const send = id(say(el('button', 'btn'), () => w().send), 'send');

/* the link of a table: a name, then straight to that seat */
let lacking = false;
const who = id(el('input', 'name'), 'name');
const sitDown = id(say(el('button', 'btn btn-gold btn-big'), () => w().sit), 'sit');
const missing = id(say(el('p', 'missing'), () => (lacking ? w().needName : '')), 'missing');
missing.setAttribute('role', 'alert');
const form = el('form', 'sit', who, missing, sitDown);
who.maxLength = SIGN_MAX;
who.setAttribute('autocomplete', 'nickname');
who.setAttribute('enterkeyhint', 'go');
who.value = sign(saved('tgos.name'));
said.push(() => ((who.placeholder = w().name), who.setAttribute('aria-label', w().name)));
let typed = 0;
who.addEventListener('input', () => {
  typed = Date.now();
  if (lacking) (lacking = false), speak();
});
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const name = sign(who.value);
  if (!name) {
    lacking = true;
    speak();
    return who.focus();
  }
  try {
    localStorage.setItem('tgos.name', name);
  } catch {
    /* the game asks for it again */
  }
  location.href = seatLink(table);
});

function dialog(name: string): [HTMLDialogElement, HTMLElement] {
  const d = id(el('dialog', 'sheet'), name), body = el('div', 'sheet-in');
  const close = say(el('button', 'btn'), () => w().close);
  close.addEventListener('click', () => d.close());
  d.addEventListener('click', (e) => e.target === d && d.close());
  d.append(body);
  document.body.append(d);
  queueMicrotask(() => body.append(close));
  return [d, body];
}

/* keep it on the phone: the browser's own window when it offers one (Android, PC), else the steps */
type Prompt = Event & { prompt(): Promise<unknown> };
let ask: Prompt | null = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  ask = e as Prompt;
});
addEventListener('appinstalled', () => (keep.hidden = true));
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const small = matchMedia('(pointer: coarse)').matches;
const [keepBox, keepIn] = dialog('keep-box');
const steps = el('ol', 'steps');
for (let i = 0; i < 3; i++) steps.append(say(el('li'), () => (apple ? w().ios : w().other)[i]!));
const icon = el('img', 'sheet-icon');
icon.src = '../icon-192.png';
icon.alt = '';
keepIn.append(icon, say(el('h2'), () => (small ? w().keepTitle : w().keepPc)), say(el('p'), () => w().keepNote), steps);
keep.addEventListener('click', async () => {
  if (!ask) return keepBox.showModal();
  const a = ask;
  ask = null; // the browser lets it be used once
  await a.prompt();
});

/* pass it on, signed or not */
const [sendBox, sendIn] = dialog('send-box');
const nameIn = id(el('input'), 'sign');
nameIn.maxLength = SIGN_MAX;
nameIn.setAttribute('autocomplete', 'nickname');
nameIn.value = sign(saved('tgos.name'));
const field = el('label', 'field', say(el('span'), () => w().sign), nameIn);
const share = id(say(el('button', 'btn btn-gold'), () => w().share), 'share');
let copied = false;
const copy = id(say(el('button', 'btn'), () => (copied ? w().copied : w().copy)), 'copy');
const qr = el('div', 'qr');
const link = () => inviteLink(nameIn.value, me);
const draw = () =>
  void import('qrcode-generator').then((m) => {
    const url = link(), q = m.default(0, 'M');
    q.addData(url);
    q.make();
    qr.innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    qr.dataset.url = url;
  });
nameIn.addEventListener('input', draw);
share.hidden = !navigator.share;
share.addEventListener('click', () => void navigator.share({ title: 'Table Games OS', text: w().text, url: link() }).catch(() => {}));
async function toClipboard(text: string, box: HTMLElement) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const t = el('textarea');
    t.value = text;
    box.append(t);
    t.select();
    document.execCommand('copy');
    t.remove();
  }
}
copy.addEventListener('click', async () => {
  await toClipboard(link(), sendIn);
  copied = true;
  speak();
  setTimeout(() => ((copied = false), speak()), 1800);
});
sendIn.append(say(el('h2'), () => w().sendTitle), say(el('p'), () => w().sendNote), field, share, copy, say(el('p', 'scan'), () => w().scan), qr);
send.addEventListener('click', () => {
  draw();
  sendBox.showModal();
});

/* the link of a table, for somebody who has the app (Android, PC) or the icon (iPhone: a tapped link always opens in the browser there) */
const app = id(say(el('button', 'btn'), () => (apple ? w().appIcon : w().app)), 'app');
if (table) {
  const [appBox, appIn] = dialog('app-box');
  const badge = el('img', 'sheet-icon');
  badge.src = '../icon-192.png';
  badge.alt = '';
  const tiles = el('div', 'code', ...[...table].map((c) => el('span', '', c)));
  tiles.setAttribute('aria-label', table);
  tiles.setAttribute('role', 'img');
  let done = false;
  const take = id(say(el('button', 'btn btn-gold btn-big'), () => (done ? w().copied : w().copyCode)), 'copy-code');
  take.addEventListener('click', async () => {
    await toClipboard(table, appIn);
    done = true;
    speak();
    setTimeout(() => ((done = false), speak()), 2500);
  });
  const how = el('ol', 'steps', ...[0, 1, 2].map((i) => say(el('li'), () => w().appSteps[i]!)));
  appIn.append(badge, say(el('h2'), () => (apple ? w().appIconTitle : w().appTitle)), tiles, take, how);
  if (apple) appIn.append(say(el('p'), () => w().appIconNote));
  // Android opens the app itself; back here with `app=1` there is no app that can: the code and the steps
  const missed = new URLSearchParams(location.search).has('app');
  app.addEventListener('click', () => {
    if (/Android/.test(navigator.userAgent) && !missed) location.href = appLink(table, location.href);
    else appBox.showModal();
  });
  if (missed) queueMicrotask(() => appBox.showModal());
}

/* ---------------------------------------------------------- the page */
const logo = el('span', 'brand');
const mark = el('img');
mark.src = '../icon-192.png';
mark.alt = '';
logo.append(mark, el('span', '', 'Table Games ', el('b', '', 'OS')));
const langs = el('span', 'lang');
langs.setAttribute('role', 'group');
langs.setAttribute('aria-label', 'Language / Langue');
for (const l of ['fr', 'en'] as const) {
  const b = id(el('button', '', l.toUpperCase()), 'lang-' + l);
  said.push(() => b.setAttribute('aria-pressed', String(l === lang)));
  b.addEventListener('click', () => {
    lang = l;
    try {
      localStorage.setItem('tgos.lang', l);
    } catch {
      /* not kept */
    }
    speak();
  });
  langs.append(b);
}
said.push(() => void (document.documentElement.lang = lang), () => mySeat.setAttribute('aria-label', w().seat));

const shelf = (solo: boolean) => {
  const list = INVITE_GAMES.filter((g) => !!g.solo === solo);
  const grid = el('ul', 'tiles');
  for (const g of list) {
    const pic = el('img');
    pic.src = cover(g.id);
    pic.alt = '';
    pic.loading = 'lazy';
    grid.append(el('li', '', pic, say(el('span'), () => g[lang])));
  }
  if (!solo) grid.append(el('li', 'soon', el('b', 'is-soon', '?'), say(el('span'), () => w().soon)));
  return el('section', '', say(el('h2'), () => (solo ? w().solo : w().family)), say(el('p'), () => (solo ? w().soloSub : w().familySub)), grid);
};
const pad = say(el('a', 'btn'), () => w().tvBtn);
pad.href = '../remote/';
const padIcon = el('img');
padIcon.src = '../remote/icon-192.png';
padIcon.alt = '';
const tv = el('section', 'tv', padIcon, el('div', '', say(el('h2'), () => w().tv), say(el('p'), () => w().tvSub)), pad);

const root = document.getElementById('invite')!;
root.replaceChildren(
  el('header', 'top', logo, langs),
  el('div', 'hero', el('div', 'words', kicker, title, lead), stage, table ? el('div', 'act', form, free, el('div', 'pair', app, keep)) : el('div', 'act', play, free, el('div', 'pair', keep, send))),
  el('div', 'more', shelf(false), shelf(true), tv),
);
if (me) sit(me, true);
speak();
if (PICTURE) {
  // the name and the logo first: this is what the link is called in a message
  title.replaceChildren('Table', el('br'), 'Games OS');
  lead.replaceChildren(WORDS.en.title, el('br'), WORDS.fr.title);
  const coin = el('img', 'coin');
  coin.src = '../icon-512.png';
  coin.alt = '';
  stage.append(coin);
  lead.after(el('p', 'coming', 'More games are coming!', el('br'), 'D’autres jeux arrivent !'));
}

// always the newest version, also when the phone kept an old copy; never while somebody types, spins or reads a window
if (!PICTURE) keepFresh(() => Date.now() - typed > 30000 && !turning && !document.querySelector('dialog[open]'));

/* ---------------------------------------------------------- life around the table */
void Promise.all([document.fonts.ready, ...crowd.map((c) => picture(painting(c)).catch(() => {})), picture(cover(order[at]!.id)).catch(() => {}), ...(PICTURE ? [picture('../icon-512.png')] : [])]).then(() => {
  document.body.dataset.ready = '';
  if (PICTURE) return;
  const across = seats[4]!;
  if (inviter) setTimeout(() => (across.show('wink'), bubble(across, w().hello)), calm ? 0 : 1700);
  if (calm) return;
  setInterval(() => !document.hidden && !document.querySelector('dialog[open]') && deal(), 2600);
  setInterval(() => !document.hidden && pick(seats).show('blink'), 900);
});
// the cards lean a little with the phone, or with the mouse
const lean = (x: number, y: number) => {
  const k = (v: number) => Math.max(-1, Math.min(1, v)).toFixed(3);
  deck.style.setProperty('--lx', k(x));
  deck.style.setProperty('--ly', k(y));
};
if (!calm) {
  addEventListener('deviceorientation', (e) => e.gamma !== null && e.beta !== null && lean(e.gamma / 30, (e.beta - 45) / 30));
  addEventListener('pointermove', (e) => e.pointerType === 'mouse' && lean((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1));
}
