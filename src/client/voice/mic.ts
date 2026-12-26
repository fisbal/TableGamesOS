/** The microphone, with a message the player can act on when it is refused. */
export class MicError extends Error {}

export async function openMic(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new MicError('voice.err.none');
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  } catch (e) {
    const name = (e as DOMException)?.name;
    const app = /androidplatform\.net$/.test(location.hostname);
    if (name === 'NotAllowedError' || name === 'SecurityError') throw new MicError(app ? 'voice.err.app' : 'voice.err.denied');
    throw new MicError(name === 'NotFoundError' ? 'voice.err.none' : 'voice.err.busy');
  }
}

/** Reads how loud a stream is right now, 0 to 1. */
export function meter(ctx: AudioContext, stream: MediaStream) {
  const src = ctx.createMediaStreamSource(stream);
  const an = ctx.createAnalyser();
  an.fftSize = 512;
  src.connect(an);
  const buf = new Uint8Array(an.fftSize);
  return {
    level() {
      an.getByteTimeDomainData(buf);
      let sum = 0;
      for (const x of buf) sum += ((x - 128) / 128) ** 2;
      return Math.sqrt(sum / buf.length);
    },
    stop: () => src.disconnect(),
  };
}
