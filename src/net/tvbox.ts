/**
 * Our TV app and the phones find each other with the TV's own number: the TV waits under that number on the signalling server, a phone
 * calls it once and says which table to show. The TV then watches that table like any other screen (`?tv=CODE`).
 */
import Peer, { type DataConnection } from 'peerjs';
import { webUrl } from '../shared/site';
import { adoptQuietLine, iceReady, lineToken, peerOptions, PREFIX, store, unanswered } from './peer';

export type BoxAsk = { t: 'show'; code: string; lang: string } | { t: 'stop'; code: string } | { t: 'what' };
/** What a TV has on: nothing, or a table. */
export interface OnBox { code: string; game: string; n: number; playing: boolean }
/** `what`: which table is on? A controller asks it, then joins that table. */
export type SendResult = 'ok' | 'absent' | 'failed';
/** A TV this phone knows. Our TV app gives the name that its owner chose in the TV's settings; the phone may change it. */
export interface MyTv { n: string; name: string }

const DIGITS = 6;
const boxId = (n: string) => `${PREFIX}box-${n}`;
export const cleanNumber = (s: string) => s.replace(/\D/g, '').slice(0, DIGITS);
export const isNumber = (s: string) => /^\d{6}$/.test(s);
/** What the TV shows to be scanned. An ordinary camera opens the controller with it, ready for this TV. */
export const tvLink = (n: string) => webUrl('remote/') + '?box=' + n;
/** What was scanned: a TV's number, a table's code, or both (a TV that shows a table). */
export function readScan(text: string): { box?: string; code?: string } {
  const s = text.trim();
  if (isNumber(s)) return { box: s };
  let q: URLSearchParams;
  try {
    q = new URL(s).searchParams;
  } catch {
    return {};
  }
  const box = q.get('box') ?? '', code = (q.get('t') ?? '').toUpperCase();
  return { ...(isNumber(box) && { box }), ...(/^[A-Z0-9]{4,6}$/.test(code) && { code }) };
}
export const prettyNumber = (n: string) => n.slice(0, 3) + ' ' + n.slice(3);

const newNumber = () => String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0]! % 900000));

/** The TV's side. The number stays the same for ever, unless somebody else already has it when it is first used. */
export function openBox(on: { number(n: string): void; line(up: boolean): void; ask(a: BoxAsk): void; name(): string; now(): OnBox | null }) {
  let number = store.get<string>('tgos.box') ?? '';
  let known = isNumber(number);
  if (!known) number = newNumber();
  let peer: Peer | null = null, closed = false, tries = 0;
  let timer: ReturnType<typeof setTimeout>;

  const again = (p: Peer) => {
    if (closed || peer !== p) return;
    peer = null;
    p.destroy();
    on.line(false);
    clearTimeout(timer);
    timer = setTimeout(start, Math.min(15000, 1000 * ++tries));
  };
  const start = async () => {
    await iceReady;
    if (closed) return;
    on.number(number);
    const p = new Peer(boxId(number), { ...peerOptions(), token: lineToken('box' + number) });
    peer = p;
    adoptQuietLine(p);
    p.on('open', () => {
      tries = 0;
      known = true;
      store.set('tgos.box', number);
      on.line(true);
    });
    p.on('connection', (c) =>
      c.on('data', (raw) => {
        const a = raw as Exclude<BoxAsk, { t: 'what' }>;
        if ((raw as BoxAsk)?.t === 'what') return void c.send({ t: 'ok', name: on.name(), on: on.now() });
        const code = String(a?.code ?? '').replace(/[^A-Z0-9]/g, '').slice(0, 6);
        if (!code || (a.t !== 'show' && a.t !== 'stop')) return;
        void c.send({ t: 'ok', name: on.name() });
        on.ask(a.t === 'show' ? { t: 'show', code, lang: a.lang === 'fr' ? 'fr' : 'en' } : { t: 'stop', code });
      }),
    );
    p.on('disconnected', () => again(p));
    p.on('error', (e) => {
      if ((e as { type?: string }).type === 'unavailable-id' && !known) number = newNumber();
      again(p);
    });
  };
  void start();
  return () => {
    closed = true;
    clearTimeout(timer);
    peer?.destroy();
  };
}

/** The phone's side: one short call. */
export async function callBox(number: string, ask: BoxAsk): Promise<{ r: SendResult; name: string; on: OnBox | null }> {
  await iceReady;
  return new Promise((done) => {
    const p = new Peer(peerOptions());
    const end = (r: SendResult, name = '', on: OnBox | null = null) => {
      clearTimeout(timer);
      done({ r, name, on });
      setTimeout(() => p.destroy(), 300);
    };
    const timer = setTimeout(() => end('failed'), 20000);
    const call = (tries: number) => {
      if (p.destroyed) return;
      const c = p.connect(boxId(number), { reliable: true, serialization: 'json' });
      unanswered(c, tries, () => (c.close(), call(tries + 1)));
      c.on('open', () => void c.send(ask));
      c.on('data', (m) => end('ok', cleanTvName(String((m as { name?: string })?.name ?? '')), cleanOn(m)));
    };
    p.on('open', () => call(0));
    p.on('error', (e) => end((e as { type?: string }).type === 'peer-unavailable' ? 'absent' : 'failed'));
  });
}

function cleanOn(m: unknown): OnBox | null {
  const o = (m as { on?: Partial<OnBox> } | null)?.on;
  const code = String(o?.code ?? '').replace(/[^A-Z0-9]/g, '').slice(0, 6);
  return code ? { code, game: String(o!.game ?? '').replace(/\W/g, '').slice(0, 20), n: Math.max(0, Math.min(10, Number(o!.n) || 0)), playing: !!o!.playing } : null;
}

/** `null`: the TV app is closed there. */
export type BoxState = { name: string; on: OnBox | null } | null;
/** The controller's list of TVs: what each of them has on, asked again and again over one line while the list is in sight. */
export function watchBoxes(numbers: string[], tell: (n: string, s: BoxState) => void): () => void {
  let peer: Peer | null = null, closed = false;
  let timer: ReturnType<typeof setTimeout>;
  const lines = new Map<string, DataConnection>();
  /** asked, not answered yet: a TV that is switched off leaves its line open for half a minute */
  const asked = new Set<string>();
  const call = (n: string) => {
    const c = peer!.connect(boxId(n), { reliable: true, serialization: 'json' });
    let heard = false;
    lines.set(n, c);
    c.on('open', () => {
      asked.add(n);
      void c.send({ t: 'what' });
      // a TV whose page is older than this question says nothing: it is there, and can be sent a table
      setTimeout(() => !heard && !closed && c.open && tell(n, { name: '', on: null }), 5000);
    });
    c.on('data', (m) => {
      heard = true;
      if (lines.get(n) === c) asked.delete(n);
      if (!closed) tell(n, { name: cleanTvName(String((m as { name?: string })?.name ?? '')), on: cleanOn(m) });
    });
    c.on('close', () => {
      if (lines.get(n) !== c) return;
      lines.delete(n);
      if (!closed) tell(n, null);
    });
  };
  const round = () => {
    if (closed || !peer?.open || document.hidden) return;
    for (const n of numbers) {
      const c = lines.get(n);
      if (c?.open && !asked.has(n)) (asked.add(n), void c.send({ t: 'what' }));
      else {
        lines.delete(n); // an old try is given up
        asked.delete(n);
        c?.close();
        call(n);
      }
    }
  };
  const start = async () => {
    await iceReady;
    if (closed) return;
    const p = (peer = new Peer(peerOptions()));
    p.on('open', round);
    p.on('error', (e) => {
      const gone = /box-(\d{6})/.exec(e.message)?.[1];
      if ((e as { type?: string }).type === 'peer-unavailable' && gone) {
        lines.delete(gone);
        if (!closed) tell(gone, null);
        return;
      }
      p.destroy();
      lines.clear();
      if (peer === p && !closed) (clearTimeout(timer), (timer = setTimeout(start, 4000)));
    });
    p.on('disconnected', () => !p.destroyed && !closed && p.reconnect());
  };
  if (numbers.length) void start();
  const id = setInterval(round, 7000);
  document.addEventListener('visibilitychange', round);
  return () => {
    closed = true;
    clearInterval(id);
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', round);
    peer?.destroy();
  };
}

export const cleanTvName = (s: string) => s.replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 28);

/** The TVs this phone has already used, the last one first. */
export const myTvs = (): MyTv[] => (store.get<MyTv[]>('tgos.boxes') ?? []).filter((x) => isNumber(x?.n));
const MANY = 20;
/** A name given on this phone wins over the TV's own. */
export function rememberTv(n: string, name: string) {
  const old = myTvs();
  store.set('tgos.boxes', [{ n, name: old.find((x) => x.n === n)?.name || name }, ...old.filter((x) => x.n !== n)].slice(0, MANY));
}
export const renameTv = (n: string, name: string) => store.set('tgos.boxes', myTvs().map((x) => (x.n === n ? { n, name: cleanTvName(name) } : x)));
export const forgetTv = (n: string) => store.set('tgos.boxes', myTvs().filter((x) => x.n !== n));
