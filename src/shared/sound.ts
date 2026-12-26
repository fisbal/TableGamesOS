/**
 * Sound of the voice messages: 16 kHz, one channel, IMA ADPCM (4 bits per sample, 8 KB per second).
 * Every browser can record and read back its own format, but no compressed format plays on all of them,
 * so messages travel in this small, plain one and are played as a WAV file.
 */
export const RATE = 16_000;

const STEPS = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230,
  253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327,
  3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
];
const MOVE = [-1, -1, -1, -1, 2, 4, 6, 8];
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Decoder state, shared by both directions so that they always agree. */
function stepper() {
  let value = 0;
  let index = 0;
  return {
    peek: () => ({ value, step: STEPS[index]! }),
    take(code: number) {
      const step = STEPS[index]!;
      let d = step >> 3;
      if (code & 4) d += step;
      if (code & 2) d += step >> 1;
      if (code & 1) d += step >> 2;
      value = clamp(value + (code & 8 ? -d : d), -32768, 32767);
      index = clamp(index + MOVE[code & 7]!, 0, 88);
      return value;
    },
  };
}

export function encode(pcm: Int16Array): Uint8Array {
  const out = new Uint8Array(Math.ceil(pcm.length / 2));
  const s = stepper();
  for (let i = 0; i < pcm.length; i++) {
    const { value, step } = s.peek();
    let d = pcm[i]! - value;
    let code = 0;
    if (d < 0) {
      code = 8;
      d = -d;
    }
    if (d >= step) (code |= 4), (d -= step);
    if (d >= step >> 1) (code |= 2), (d -= step >> 1);
    if (d >= step >> 2) code |= 1;
    s.take(code);
    out[i >> 1]! |= i & 1 ? code << 4 : code;
  }
  return out;
}

export function decode(data: Uint8Array): Int16Array {
  const out = new Int16Array(data.length * 2);
  const s = stepper();
  for (let i = 0; i < out.length; i++) out[i] = s.take(i & 1 ? data[i >> 1]! >> 4 : data[i >> 1]! & 15);
  return out;
}

/** Any recording to 16 kHz mono, a quiet voice made louder. */
export function toPcm(channels: Float32Array[], rate: number): Int16Array {
  const len = channels[0]?.length ?? 0;
  const ratio = rate / RATE;
  const n = Math.floor(len / ratio);
  const f = new Float32Array(n);
  let top = 0;
  for (let i = 0; i < n; i++) {
    const from = Math.floor(i * ratio);
    const to = Math.max(from + 1, Math.min(len, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (const c of channels) for (let j = from; j < to; j++) sum += c[j]!;
    f[i] = sum / ((to - from) * channels.length);
    top = Math.max(top, Math.abs(f[i]!));
  }
  const gain = top > 0.01 ? Math.min(6, 0.9 / top) : 1;
  return Int16Array.from(f, (x) => Math.round(clamp(x * gain, -1, 1) * 32767));
}

/** Loudness over time as digits 0-9, for the little bars of a message. */
export function peaksOf(pcm: Int16Array, bars = 28): string {
  const size = pcm.length / bars;
  const rms = Array.from({ length: bars }, (_, b) => {
    let sum = 0;
    let n = 0;
    for (let i = Math.floor(b * size); i < Math.floor((b + 1) * size); i++, n++) sum += pcm[i]! ** 2;
    return Math.sqrt(sum / Math.max(1, n));
  });
  const top = Math.max(1, ...rms);
  return rms.map((x) => Math.round((x / top) * 9)).join('');
}

export function wav(pcm: Int16Array): Uint8Array<ArrayBuffer> {
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  v.setUint32(4, 36 + pcm.length * 2, true);
  text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, 'data');
  v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, pcm[i]!, true);
  return new Uint8Array(buf);
}

export function toBase64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
}
export const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
