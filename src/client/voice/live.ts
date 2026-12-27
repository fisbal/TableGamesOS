/**
 * Live voice around the table. Each pair of players in the voice chat has its own direct WebRTC audio link
 * (at most 9 per device); the host only passes along the messages that set the links up.
 *
 * These links never use the TURN relay: its free monthly allowance is what lets players on difficult
 * networks join a table at all, and talking would use it up. A pair that cannot link directly is shown
 * as out of reach, and voice messages (which travel like the chat) still work for them.
 */
import type { ClientMsg, RoomSnapshot, RtcSignal, VoiceMode } from '../../shared/types';
import { STUN } from '../../net/peer';
import { hush } from '../sound/sound';
import { MicError, meter, openMic } from './mic';

export type Reach = 'linking' | 'live' | 'blocked';
export interface VoiceInfo {
  mode: VoiceMode | 'off';
  joining: boolean;
  reach: Record<string, Reach>;
  speaking: string[];
  /** players this device has silenced for itself */
  silenced: string[];
}

interface Link {
  c: string;
  pc: RTCPeerConnection;
  tx: RTCRtpTransceiver | null;
  timer: ReturnType<typeof setTimeout>;
}
interface Mate {
  fails: number;
  link: Link | null;
  audio: HTMLAudioElement;
  retry?: ReturnType<typeof setTimeout>;
}

const LINK_MS = 15_000;
const LOUD = 0.018;
const HOLD_MS = 450;

/** Speech settings: one channel, light, almost nothing sent while silent. */
export function tune(sdp: string): string {
  const pt = /a=rtpmap:(\d+) opus\/48000/i.exec(sdp)?.[1];
  if (!pt) return sdp;
  const want = 'stereo=0;maxaveragebitrate=24000;usedtx=1;useinbandfec=1';
  const line = new RegExp(`a=fmtp:${pt} [^\\r\\n]*`);
  if (!line.test(sdp)) return sdp.replace(new RegExp(`(a=rtpmap:${pt} [^\\r\\n]*)`), `$1\r\na=fmtp:${pt} ${want}`);
  return sdp.replace(line, (l) => {
    const keep = l.slice(l.indexOf(' ') + 1).split(';').filter((x) => x && !/^(stereo|maxaveragebitrate|usedtx|useinbandfec)=/.test(x));
    return `a=fmtp:${pt} ${[...keep, want].join(';')}`;
  });
}

const rtcConfig = (): RTCConfiguration => {
  // Test switch: localStorage tgos.voice = "blocked" makes direct links impossible, as some networks do.
  try {
    if (localStorage.getItem('tgos.voice') === 'blocked') return { iceServers: [], iceTransportPolicy: 'relay' };
  } catch {
    /* ignore */
  }
  return { iceServers: STUN };
};

export class LiveVoice {
  info: VoiceInfo = { mode: 'off', joining: false, reach: {}, speaking: [], silenced: [] };
  private subs = new Set<() => void>();
  private mates = new Map<string, Mate>();
  private you = '';
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private mine: ReturnType<typeof meter> | null = null;
  private poll: ReturnType<typeof setInterval> | null = null;
  private heard = new Map<string, number>();
  private held = false;
  private run = 0;
  private jobs: Promise<unknown> = Promise.resolve();

  constructor(
    private send: (m: ClientMsg) => void,
    private onError: (key: string) => void,
  ) {}

  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => void this.subs.delete(f);
  };
  get = () => this.info;
  private set(p: Partial<VoiceInfo>) {
    this.info = { ...this.info, ...p };
    for (const f of this.subs) f();
  }

  /** Enter the voice chat, or go from listening to talking. */
  async join(withMic: boolean) {
    if (this.info.joining) return;
    const run = ++this.run;
    // Created inside the tap, or phones keep it asleep.
    this.ctx ??= new AudioContext();
    this.ctx.resume().catch(() => {});
    if (withMic) {
      this.set({ joining: true });
      let stream: MediaStream;
      try {
        stream = await openMic();
      } catch (e) {
        if (run !== this.run) return;
        this.set({ joining: false });
        if (this.info.mode === 'off') this.sleep();
        return this.onError(e instanceof MicError ? e.message : 'voice.err.busy');
      }
      if (run !== this.run) return stream.getTracks().forEach((t) => t.stop());
      this.dropMic();
      this.stream = stream;
      this.mine = meter(this.ctx, stream);
      const track = stream.getAudioTracks()[0]!;
      // Unplugged, or taken by a phone call: keep listening.
      track.onended = () => {
        if (this.stream !== stream) return;
        this.dropMic();
        this.setMode('listen');
      };
      for (const m of this.mates.values()) m.link?.tx?.sender.replaceTrack(track).catch(() => {});
    }
    this.poll ??= setInterval(() => this.listen(), 150);
    this.set({ joining: false });
    this.setMode(withMic ? 'on' : 'listen');
  }

  toggle() {
    if (this.info.mode === 'listen') return void this.join(true);
    if (this.info.mode !== 'off') this.setMode(this.info.mode === 'on' ? 'muted' : 'on');
  }

  /** While a voice message is being recorded, the others do not hear it live as well. */
  hold(on: boolean) {
    this.held = on;
    hush('rec', on);
    this.gate();
  }

  silence(id: string) {
    const s = this.info.silenced;
    this.set({ silenced: s.includes(id) ? s.filter((x) => x !== id) : [...s, id] });
    const m = this.mates.get(id);
    if (m) m.audio.muted = this.info.silenced.includes(id);
  }

  leave(tell = true) {
    this.run++;
    if (this.info.mode !== 'off' && tell) this.send({ t: 'voice', mode: 'off' });
    for (const id of [...this.mates.keys()]) this.forget(id);
    this.dropMic();
    this.sleep();
    this.set({ mode: 'off', joining: false, reach: {}, speaking: [] });
  }

  /** Every new picture of the table: link with who is there, let go of who left. */
  update(snap: RoomSnapshot) {
    this.you = snap.you;
    const { mode } = this.info;
    if (mode === 'off') return;
    if (!snap.voice) return this.leave(false);
    const me = snap.players.find((p) => p.id === snap.you);
    // After a dropped connection the host has forgotten us: say it again.
    if (me?.voice !== mode) this.send({ t: 'voice', mode });
    const there = new Set(me?.voice ? snap.players.filter((p) => p.voice && p.connected && p.id !== snap.you).map((p) => p.id) : []);
    for (const id of [...this.mates.keys()]) if (!there.has(id)) this.forget(id);
    for (const id of there) {
      if (this.mates.has(id)) continue;
      this.mate(id);
      // One side calls, always the same one, so two calls never cross.
      if (this.you < id) this.job(() => this.call(id));
    }
  }

  signal(from: string, d: RtcSignal) {
    if (this.info.mode !== 'off') this.job(() => this.take(from, d));
  }

  /* ---------------------------------------------------------- links */

  /** Set-up steps run one after the other: a candidate must never overtake its offer. */
  private job(f: () => Promise<void>) {
    this.jobs = this.jobs.then(f).catch((e) => console.warn('voice', e));
  }

  private mate(id: string): Mate {
    let m = this.mates.get(id);
    if (!m) {
      const audio = document.createElement('audio');
      audio.autoplay = true;
      audio.setAttribute('playsinline', '');
      audio.dataset.voice = id;
      audio.hidden = true;
      audio.muted = this.info.silenced.includes(id);
      document.body.append(audio);
      m = { fails: 0, link: null, audio };
      this.mates.set(id, m);
      this.reach(id, 'linking');
    }
    return m;
  }

  private reach(id: string, r: Reach) {
    if (this.info.reach[id] !== r) this.set({ reach: { ...this.info.reach, [id]: r } });
  }

  private open(id: string, m: Mate, c: string): Link {
    this.close(m);
    const pc = new RTCPeerConnection(rtcConfig());
    const link: Link = { c, pc, tx: null, timer: setTimeout(() => this.failed(id, link), LINK_MS) };
    m.link = link;
    pc.onicecandidate = (e) => {
      if (e.candidate && m.link === link) this.send({ t: 'rtc', to: id, data: { k: 'ice', c, cand: e.candidate.toJSON() } });
    };
    pc.ontrack = (e) => {
      m.audio.srcObject = new MediaStream([e.track]);
      this.play(m.audio);
    };
    pc.onconnectionstatechange = () => {
      if (m.link !== link) return;
      const s = pc.connectionState;
      if (s === 'connected') {
        clearTimeout(link.timer);
        m.fails = 0;
        this.reach(id, 'live');
      } else if (s === 'failed') this.failed(id, link);
      else if (s === 'disconnected') {
        // Often a short gap (changing from Wi-Fi to mobile data): give it a moment.
        clearTimeout(link.timer);
        link.timer = setTimeout(() => this.failed(id, link), 6000);
      }
    };
    return link;
  }

  private play(a: HTMLAudioElement) {
    a.play().catch(() => addEventListener('pointerdown', () => a.isConnected && a.play().catch(() => {}), { once: true }));
  }

  private get track() {
    return this.stream?.getAudioTracks()[0] ?? null;
  }

  private async call(id: string) {
    const m = this.mates.get(id);
    if (!m) return;
    const c = Math.random().toString(36).slice(2, 10);
    const link = this.open(id, m, c);
    link.tx = link.pc.addTransceiver('audio', { direction: 'sendrecv' });
    if (this.track) await link.tx.sender.replaceTrack(this.track);
    await link.pc.setLocalDescription(await link.pc.createOffer());
    if (m.link === link) this.send({ t: 'rtc', to: id, data: { k: 'offer', c, sdp: tune(link.pc.localDescription!.sdp) } });
  }

  private async take(from: string, d: RtcSignal) {
    if (d.k === 'offer') {
      const m = this.mate(from);
      const link = this.open(from, m, d.c);
      await link.pc.setRemoteDescription({ type: 'offer', sdp: d.sdp });
      link.tx = link.pc.getTransceivers()[0]!;
      link.tx.direction = 'sendrecv';
      if (this.track) await link.tx.sender.replaceTrack(this.track);
      await link.pc.setLocalDescription(await link.pc.createAnswer());
      if (m.link === link) this.send({ t: 'rtc', to: from, data: { k: 'answer', c: d.c, sdp: tune(link.pc.localDescription!.sdp) } });
      return;
    }
    const link = this.mates.get(from)?.link;
    if (!link || link.c !== d.c) return; // from an earlier attempt
    if (d.k === 'ice') await link.pc.addIceCandidate(d.cand).catch(() => {});
    else await link.pc.setRemoteDescription({ type: 'answer', sdp: d.sdp });
  }

  private failed(id: string, link: Link) {
    const m = this.mates.get(id);
    if (!m || m.link !== link) return;
    this.close(m);
    m.fails++;
    this.reach(id, m.fails >= 2 ? 'blocked' : 'linking');
    if (this.you < id) m.retry = setTimeout(() => this.mates.get(id) === m && this.job(() => this.call(id)), m.fails >= 3 ? 45_000 : 1000);
  }

  private close(m: Mate) {
    clearTimeout(m.retry);
    if (!m.link) return;
    clearTimeout(m.link.timer);
    m.link.pc.onconnectionstatechange = null;
    m.link.pc.close();
    m.link = null;
    m.audio.srcObject = null;
  }

  private forget(id: string) {
    const m = this.mates.get(id);
    if (!m) return;
    this.close(m);
    m.audio.remove();
    this.mates.delete(id);
    this.heard.delete(id);
    const { [id]: _, ...reach } = this.info.reach;
    this.set({ reach });
  }

  /* ---------------------------------------------------------- microphone */

  private setMode(mode: VoiceMode) {
    this.set({ mode });
    this.gate();
    this.send({ t: 'voice', mode });
  }

  private gate() {
    if (this.track) this.track.enabled = this.info.mode === 'on' && !this.held;
  }

  private dropMic() {
    this.mine?.stop();
    this.mine = null;
    const s = this.stream;
    this.stream = null;
    s?.getTracks().forEach((t) => t.stop());
  }

  private sleep() {
    if (this.poll) clearInterval(this.poll);
    this.poll = null;
    this.heard.clear();
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }

  /** Who is speaking right now, measured on this device. */
  private listen() {
    const now = Date.now();
    if (this.info.mode === 'on' && !this.held && (this.mine?.level() ?? 0) > LOUD) this.heard.set(this.you, now);
    for (const [id, m] of this.mates) {
      const src = m.link?.tx?.receiver.getSynchronizationSources?.()[0];
      if ((src?.audioLevel ?? 0) > LOUD && !this.info.silenced.includes(id)) this.heard.set(id, now);
    }
    const speaking = [...this.heard].filter(([, at]) => now - at < HOLD_MS).map(([id]) => id).sort();
    if (speaking.join() !== this.info.speaking.join()) this.set({ speaking });
  }
}
