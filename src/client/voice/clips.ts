/** Voice messages: record, send in parts, and fetch the sound only when someone presses play. */
import { CLIP_MAX_MS, CLIP_PART, type ClientMsg } from '../../shared/types';
import type { VoiceMsg } from '../../net/peer';
import { decode, encode, fromBase64, peaksOf, toBase64, toPcm, wav, RATE } from '../../shared/sound';
import { MicError, meter, openMic } from './mic';

export interface Take {
  ms: number;
  peaks: string;
  data: string;
}

export class Recording {
  readonly startedAt = Date.now();
  private chunks: Blob[] = [];
  private done: Promise<void>;
  private limit: ReturnType<typeof setTimeout>;
  /** ms recorded, frozen once the time limit is reached */
  get ms() {
    return Math.min(CLIP_MAX_MS, (this.stoppedAt || Date.now()) - this.startedAt);
  }
  private stoppedAt = 0;
  private constructor(
    private stream: MediaStream,
    private ctx: AudioContext,
    private rec: MediaRecorder,
    private gauge: ReturnType<typeof meter>,
  ) {
    rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.done = new Promise((ok) => (rec.onstop = () => ok()));
    rec.start();
    this.limit = setTimeout(() => this.halt(), CLIP_MAX_MS);
  }

  static async start(): Promise<Recording> {
    if (typeof MediaRecorder === 'undefined') throw new MicError('voice.err.none');
    const ctx = new AudioContext();
    let stream: MediaStream | undefined;
    try {
      stream = await openMic();
      ctx.resume().catch(() => {});
      return new Recording(stream, ctx, new MediaRecorder(stream), meter(ctx, stream));
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      ctx.close().catch(() => {});
      throw e instanceof MicError ? e : new MicError('voice.err.busy');
    }
  }

  level() {
    return this.stoppedAt ? 0 : this.gauge.level();
  }

  /** Stops the microphone; the message can still be sent or thrown away. */
  private halt() {
    if (this.stoppedAt) return;
    this.stoppedAt = Date.now();
    clearTimeout(this.limit);
    if (this.rec.state !== 'inactive') this.rec.stop();
    this.stream.getTracks().forEach((t) => t.stop());
    this.gauge.stop();
  }

  cancel() {
    this.halt();
    this.ctx.close().catch(() => {});
  }

  async finish(): Promise<Take | null> {
    this.halt();
    await this.done;
    try {
      const buf = await this.ctx.decodeAudioData(await new Blob(this.chunks, { type: this.rec.mimeType }).arrayBuffer());
      const pcm = toPcm(Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i)), buf.sampleRate).subarray(0, (RATE * CLIP_MAX_MS) / 1000);
      if (pcm.length < RATE * 0.3) return null; // a slip of the finger
      return { ms: Math.round((pcm.length / RATE) * 1000), peaks: peaksOf(pcm), data: toBase64(encode(pcm)) };
    } finally {
      this.ctx.close().catch(() => {});
    }
  }
}

export function sendTake(send: (m: ClientMsg) => void, t: Take) {
  const n = Math.ceil(t.data.length / CLIP_PART);
  const key = Math.random().toString(36).slice(2, 10);
  for (let i = 0; i < n; i++) send({ t: 'clipPart', key, i, n, ms: t.ms, peaks: t.peaks, data: t.data.slice(i * CLIP_PART, (i + 1) * CLIP_PART) });
}

export interface PlayInfo {
  id: string | null;
  loading: boolean;
  /** 0 to 1 */
  at: number;
  gone: string[];
}

/** Plays one message at a time and keeps those already fetched. */
export class ClipPlayer {
  info: PlayInfo = { id: null, loading: false, at: 0, gone: [] };
  private subs = new Set<() => void>();
  private ready = new Map<string, string>();
  private parts = new Map<string, string[]>();
  private wait: ReturnType<typeof setTimeout> | null = null;
  private audio = new Audio();

  constructor(private send: (m: ClientMsg) => void) {
    this.audio.ontimeupdate = () => this.info.id && !this.info.loading && this.set({ at: this.audio.currentTime / (this.audio.duration || 1) });
    this.audio.onended = () => this.info.loading || this.set({ id: null, at: 0 });
  }
  subscribe = (f: () => void) => {
    this.subs.add(f);
    return () => void this.subs.delete(f);
  };
  get = () => this.info;
  private set(p: Partial<PlayInfo>) {
    this.info = { ...this.info, ...p };
    for (const f of this.subs) f();
  }

  toggle(id: string) {
    this.audio.pause();
    if (this.info.id === id) return this.set({ id: null, at: 0, loading: false });
    const url = this.ready.get(id);
    this.set({ id, at: 0, loading: !url });
    if (url) return this.start(url);
    // Unlock sound inside the tap; the message itself arrives a moment later.
    this.audio.src = URL.createObjectURL(new Blob([wav(new Int16Array(160))], { type: 'audio/wav' }));
    this.audio.play().catch(() => {});
    this.parts.set(id, []);
    this.send({ t: 'clipGet', id });
    this.patience(id);
  }

  private patience(id: string) {
    if (this.wait) clearTimeout(this.wait);
    this.wait = setTimeout(() => this.info.id === id && this.info.loading && this.set({ id: null, loading: false }), 15_000);
  }

  private start(url: string) {
    this.audio.src = url;
    this.audio.play().catch(() => this.set({ id: null, at: 0 }));
  }

  take(m: Exclude<VoiceMsg, { t: 'rtc' }>) {
    if (m.t === 'clipGone') {
      this.set({ gone: [...this.info.gone, m.id], ...(this.info.id === m.id ? { id: null, loading: false } : {}) });
      return;
    }
    const got = this.parts.get(m.id);
    if (!got || m.i !== got.length) return;
    got.push(m.data);
    this.patience(m.id);
    if (got.length < m.n) return;
    this.parts.delete(m.id);
    const url = URL.createObjectURL(new Blob([wav(decode(fromBase64(got.join(''))))], { type: 'audio/wav' }));
    this.ready.set(m.id, url);
    if (this.info.id !== m.id) return;
    this.set({ loading: false });
    this.start(url);
  }

  close() {
    this.audio.pause();
    if (this.wait) clearTimeout(this.wait);
    for (const u of this.ready.values()) URL.revokeObjectURL(u);
    this.ready.clear();
  }
}
