import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLIPS_KEEP, RoomHost } from './host';
import { fit, LIMIT } from './fit';
import { tune } from '../client/voice/live';
import { CLIP_PART, type ClientMsg, type HostMsg } from '../shared/types';
import { decode, encode, fromBase64, peaksOf, RATE, toBase64, toPcm, wav } from '../shared/sound';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function table(names = ['Ana', 'Bob']) {
  const inbox: Record<string, HostMsg[]> = {};
  const h = new RoomHost({ code: 'ABCDE', gameId: 'cascade', hostName: 'Martin' }, (id, m) => (inbox[id] ??= []).push(m));
  const ids = names.map((n) => {
    const r = h.hello(n);
    if (!r.ok) throw new Error(r.error);
    return r;
  });
  const of = <T extends HostMsg['t']>(id: string, t: T) => (inbox[id] ?? []).filter((m): m is Extract<HostMsg, { t: T }> => m.t === t);
  const voice = (id: string) => h.snapshotFor(h.hostId).players.find((p) => p.id === id)?.voice;
  return { h, inbox, of, voice, ids: ids.map((r) => r.playerId), tokens: ids.map((r) => r.token) };
}
const offer = (to: string): ClientMsg => ({ t: 'rtc', to, data: { k: 'offer', c: 'x', sdp: 'v=0' } });
const clip = (n: number, key = 'k'): ClientMsg[] => Array.from({ length: n }, (_, i) => ({ t: 'clipPart', key, i, n, ms: 4000, peaks: '0123<9', data: 'AAAA' }));

describe('live voice', () => {
  it('shows who is in, says it once in the chat, and forgets those who leave or drop', () => {
    const { h, voice, ids: [a, b], tokens } = table();
    h.handle(a!, { t: 'voice', mode: 'on' });
    h.handle(b!, { t: 'voice', mode: 'listen' });
    expect([voice(a!), voice(b!)]).toEqual(['on', 'listen']);
    h.handle(a!, { t: 'voice', mode: 'muted' });
    expect(voice(a!)).toBe('muted');
    h.handle(b!, { t: 'voice', mode: 'off' });
    h.disconnected(a!);
    expect([voice(a!), voice(b!)]).toEqual([undefined, undefined]);
    h.hello('Ana', tokens[0]);
    h.handle(a!, { t: 'voice', mode: 'on' });
    expect(h.room.chat!.filter((m) => m.sys === 'chat.voiceOn')).toHaveLength(1);
  });

  it('starts again without voice after the host reloads', () => {
    const { h, ids: [a] } = table();
    h.handle(a!, { t: 'voice', mode: 'on' });
    const again = new RoomHost(JSON.parse(JSON.stringify(h.room)), () => {});
    expect(again.room.players.some((p) => p.voice)).toBe(false);
  });

  it('passes set-up messages only between two players who are both in the voice chat', () => {
    const { h, of, ids: [a, b] } = table();
    h.handle(a!, { t: 'voice', mode: 'on' });
    h.handle(a!, offer(b!));
    expect(of(b!, 'rtc')).toHaveLength(0);
    h.handle(b!, offer(a!));
    expect(of(a!, 'rtc')).toHaveLength(0);
    h.handle(b!, { t: 'voice', mode: 'on' });
    h.handle(a!, offer(b!));
    expect(of(b!, 'rtc')).toEqual([{ t: 'rtc', from: a, data: { k: 'offer', c: 'x', sdp: 'v=0' } }]);
    expect(of(h.hostId, 'rtc')).toHaveLength(0);
  });

  it('asks for light speech, and nothing while silent', () => {
    const sdp = 'a=rtpmap:111 opus/48000/2\r\na=fmtp:111 minptime=10;useinbandfec=1\r\na=rtpmap:0 PCMU/8000\r\n';
    expect(tune(sdp)).toBe('a=rtpmap:111 opus/48000/2\r\na=fmtp:111 minptime=10;stereo=0;maxaveragebitrate=24000;usedtx=1;useinbandfec=1\r\na=rtpmap:0 PCMU/8000\r\n');
  });
});

describe('voice messages', () => {
  it('posts a chat line without the sound, and sends the sound on request', () => {
    const { h, of, ids: [a, b] } = table();
    for (const m of clip(3)) h.handle(a!, m);
    const line = h.room.chat!.at(-1)!;
    expect(line).toMatchObject({ from: a, clip: { ms: 4000, peaks: '01239' } });
    expect(of(b!, 'clipData')).toHaveLength(0);
    h.handle(b!, { t: 'clipGet', id: line.clip!.id });
    expect(of(b!, 'clipData').map((m) => m.i)).toEqual([0, 1, 2]);
    h.handle(b!, { t: 'clipGet', id: 'nope' });
    expect(of(b!, 'clipGone')).toHaveLength(1);
  });

  it('refuses parts that are missing, too long or not plain text, and too many messages in a row', () => {
    const { h, of, ids: [a] } = table();
    const lines = () => h.room.chat!.filter((m) => m.clip).length;
    const [p0, , p2] = clip(3);
    h.handle(a!, p0!);
    h.handle(a!, p2!);
    h.handle(a!, { ...clip(1)[0]!, data: 'A'.repeat(CLIP_PART + 1) } as ClientMsg);
    h.handle(a!, { ...clip(1)[0]!, data: '<b>' } as ClientMsg);
    h.handle(a!, { ...clip(1)[0]!, n: 1000 } as ClientMsg);
    expect(lines()).toBe(0);
    for (let i = 0; i < 6; i++) h.handle(a!, clip(1)[0]!);
    expect(lines()).toBe(2);
    expect(of(a!, 'error').at(-1)).toEqual({ t: 'error', key: 'err.slowDown' });
  });

  it('keeps only the newest ones', () => {
    const { h, of, ids: [a] } = table();
    for (let i = 0; i <= CLIPS_KEEP; i++) {
      vi.advanceTimersByTime(5000);
      h.handle(a!, clip(1)[0]!);
    }
    const ids = h.room.chat!.filter((m) => m.clip).map((m) => m.clip!.id);
    h.handle(a!, { t: 'clipGet', id: ids[0]! });
    h.handle(a!, { t: 'clipGet', id: ids[1]! });
    expect([of(a!, 'clipGone').length, of(a!, 'clipData').length]).toEqual([1, 1]);
  });

  it('sounds like what was recorded', () => {
    const rate = 48_000;
    const rec = Float32Array.from({ length: rate }, (_, i) => (i < rate / 2 ? 0 : 0.3 * Math.sin((2 * Math.PI * 440 * i) / rate)));
    const pcm = toPcm([rec, rec], rate);
    expect(pcm.length).toBe(RATE);
    const back = decode(fromBase64(toBase64(encode(pcm))));
    let noise = 0;
    let power = 0;
    for (let i = 0; i < pcm.length; i++) {
      noise += (pcm[i]! - back[i]!) ** 2;
      power += pcm[i]! ** 2;
    }
    expect(10 * Math.log10(power / noise)).toBeGreaterThan(25);
    expect(peaksOf(pcm, 4)).toBe('0099');
    expect(wav(pcm).length).toBe(44 + RATE * 2);
  });
});

describe('a long chat', () => {
  it('never makes the table too big to send', () => {
    const { h, ids: [a] } = table();
    for (let i = 0; i < 80; i++) {
      vi.advanceTimersByTime(5000);
      h.handle(a!, { t: 'chat', text: `${i} ` + 'é'.repeat(230) });
    }
    const msg: HostMsg = { t: 'snapshot', snap: h.snapshotFor(a!) };
    const size = (m: HostMsg) => new TextEncoder().encode(JSON.stringify(m)).length;
    expect(size(msg)).toBeGreaterThan(16_300);
    const small = fit(msg);
    expect(size(small)).toBeLessThanOrEqual(LIMIT);
    expect(small.t === 'snapshot' && small.snap.chat.at(-1)!.text).toMatch(/^79 /);
    expect(h.room.chat).toHaveLength(80);
  });
});
