/**
 * Our TV app and the phones find each other with the TV's own number: the TV waits under that number on the signalling server, a phone
 * calls it once and says which table to show. The TV then watches that table like any other screen (`?tv=CODE`).
 */
import Peer from 'peerjs';
import { adoptQuietLine, iceReady, lineToken, peerOptions, PREFIX, store } from './peer';

export type BoxAsk = { t: 'show'; code: string; lang: string } | { t: 'stop'; code: string };
export type SendResult = 'ok' | 'absent' | 'failed';
/** A TV this phone knows. Our TV app gives the name that its owner chose in the TV's settings; the phone may change it. */
export interface MyTv { n: string; name: string }

const DIGITS = 6;
const boxId = (n: string) => `${PREFIX}box-${n}`;
export const cleanNumber = (s: string) => s.replace(/\D/g, '').slice(0, DIGITS);
export const isNumber = (s: string) => /^\d{6}$/.test(s);
export const prettyNumber = (n: string) => n.slice(0, 3) + ' ' + n.slice(3);

const newNumber = () => String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0]! % 900000));

/** The TV's side. The number stays the same for ever, unless somebody else already has it when it is first used. */
export function openBox(on: { number(n: string): void; line(up: boolean): void; ask(a: BoxAsk): void; name(): string }) {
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
        const a = raw as BoxAsk;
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
export async function callBox(number: string, ask: BoxAsk): Promise<{ r: SendResult; name: string }> {
  await iceReady;
  return new Promise((done) => {
    const p = new Peer(peerOptions());
    const end = (r: SendResult, name = '') => {
      clearTimeout(timer);
      done({ r, name });
      setTimeout(() => p.destroy(), 300);
    };
    const timer = setTimeout(() => end('failed'), 20000);
    p.on('open', () => {
      const c = p.connect(boxId(number), { reliable: true, serialization: 'json' });
      c.on('open', () => void c.send(ask));
      c.on('data', (m) => end('ok', cleanTvName(String((m as { name?: string })?.name ?? ''))));
    });
    p.on('error', (e) => end((e as { type?: string }).type === 'peer-unavailable' ? 'absent' : 'failed'));
  });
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
