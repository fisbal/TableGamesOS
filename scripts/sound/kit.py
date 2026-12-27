"""Tools shared by music.py and effects.py: rendering notes with the Fluid R3 instruments (MIT licence), small synthesisers, mixing."""
import os, subprocess, tempfile
import numpy as np
import mido
from scipy import signal
from scipy.io import wavfile

SR = 44100
SF2 = os.environ.get('SF2', '/usr/share/sounds/sf2/FluidR3_GM.sf2')
rng = np.random.default_rng(7)


def secs(s):
    return int(round(s * SR))


def t_(s):
    return np.arange(secs(s)) / SR


def notes(program, events, length, drums=False, human=0.004, bend=None):
    """events: (start s, length s, pitch, velocity). Returns a dry stereo track of `length` seconds."""
    ch = 9 if drums else 0
    tick = 0.0005  # seconds a tick
    mid = mido.MidiFile(ticks_per_beat=1000)
    tr = mido.MidiTrack()
    mid.tracks.append(tr)
    tr.append(mido.MetaMessage('set_tempo', tempo=500000))
    if not drums:
        tr.append(mido.Message('program_change', channel=ch, program=program))
    msgs = []
    for s, d, p, v in events:
        s = max(0, s + float(rng.normal(0, human)))
        v = int(np.clip(v + rng.normal(0, 3), 1, 127))
        msgs += [(s, 1, mido.Message('note_on', channel=ch, note=int(p), velocity=v)), (s + d, 0, mido.Message('note_off', channel=ch, note=int(p)))]
    for s, x in bend or []:
        msgs.append((s, 0, mido.Message('pitchwheel', channel=ch, pitch=int(np.clip(x, -1, 1) * 8191))))
    msgs.append((length, 2, mido.Message('control_change', channel=ch, control=7, value=100)))
    now = 0
    for s, _, m in sorted(msgs, key=lambda x: (x[0], x[1])):
        at = int(round(s / tick))
        tr.append(m.copy(time=at - now))
        now = at
    with tempfile.TemporaryDirectory() as d:
        mid.save(d + '/a.mid')
        subprocess.run(['fluidsynth', '-ni', '-q', '-R', '0', '-C', '0', '-g', '0.6', '-r', str(SR), '-F', d + '/a.wav', SF2, d + '/a.mid'], check=True, capture_output=True)
        _, x = wavfile.read(d + '/a.wav')
    return fit(x.astype(float) / 32768, length)


def fit(x, length):
    n = secs(length)
    if x.ndim == 1:
        x = np.stack([x, x], 1)
    return np.pad(x, ((0, max(0, n - len(x))), (0, 0)))[:n]


def put(out, x, at, gain=1.0, pan=0.0):
    """Adds a sound to a stereo track. pan: -1 left, 1 right."""
    if x.ndim == 1:
        x = np.stack([x, x], 1)
    g = np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)]) * 2 ** 0.5
    i = secs(at)
    j = 0
    if i < 0:
        i, j = 0, -i
    x = x[j:j + max(0, len(out) - i)]
    out[i:i + len(x)] += x * g * gain
    return out


def filt(x, kind, f, order=2):
    return signal.sosfilt(signal.butter(order, f, kind, fs=SR, output='sos'), x, axis=0)


def low(x, f, o=2): return filt(x, 'low', f, o)
def high(x, f, o=2): return filt(x, 'high', f, o)
def band(x, a, b, o=2): return filt(x, 'band', [a, b], o)


def shelf(x, f, db):
    """Lifts or lowers everything above f."""
    return x + (10 ** (db / 20) - 1) * high(x, f, 1)


def noise(s):
    return rng.uniform(-1, 1, secs(s))


def env(s, attack=0.002, decay=0.1, hold=0.0):
    """Quick rise, then an exponential fall (`decay` = time to fall to a third)."""
    t = t_(s)
    e = np.exp(-np.maximum(0, t - attack - hold) / decay)
    if attack:
        e = e * np.clip(t / attack, 0, 1)
    k = min(len(e), secs(0.004))
    e[len(e) - k:] *= np.linspace(1, 0, k)
    return e


def tone(freq, s, shape='sine'):
    """freq: a number, or an array with one value per sample."""
    f = np.broadcast_to(np.asarray(freq, float), (secs(s),))
    p = np.cumsum(f) / SR
    if shape == 'sine':
        return np.sin(2 * np.pi * p)
    # sums of sines, so that nothing folds back
    out = np.zeros(len(p))
    top = f.max()
    for k in range(1, 60):
        if k * top > 17000:
            break
        if shape == 'saw':
            out += np.sin(2 * np.pi * p * k) / k * 0.6
        elif shape == 'square' and k % 2:
            out += np.sin(2 * np.pi * p * k) / k * 1.1
        elif shape == 'tri' and k % 2:
            out += np.sin(2 * np.pi * p * k) / k ** 2 * (-1) ** (k // 2)
    return out


def slide(a, b, s, curve=1.0):
    return a * (b / a) ** (np.linspace(0, 1, secs(s)) ** curve)


def modes(freqs, decays, gains, s):
    """A struck body: each resonance rings and dies by itself."""
    t = t_(s)
    return sum(g * np.sin(2 * np.pi * f * t + rng.uniform(0, 0.6)) * np.exp(-t / d) for f, d, g in zip(freqs, decays, gains))


def room(x, size=1.2, wet=0.2, bright=6000, pre=0.012, tail=None):
    """A soft hall: noise that dies away, different on each side."""
    if x.ndim == 1:
        x = np.stack([x, x], 1)
    n = secs(size * 1.3)
    t = np.arange(n) / SR
    ir = rng.normal(0, 1, (n, 2)) * np.exp(-t / (size / 6.9))[:, None]
    ir = high(low(ir, bright, 1), 180, 1)
    ir /= np.sqrt((ir ** 2).sum(0))
    ir = np.pad(ir, ((secs(pre), 0), (0, 0)))
    m = x * 0.8 + x[:, ::-1] * 0.2
    y = np.stack([signal.fftconvolve(m[:, c], ir[:, c]) for c in (0, 1)], 1)
    if tail is None:
        y = y[:len(x)]
        x_ = x
    else:
        x_ = fit(x, len(x) / SR + tail)
        y = fit(y, len(x_) / SR)
    return x_ + y * wet


def squeeze(x, thresh=-16, ratio=3, attack=0.008, release=0.12, gain=0):
    """Glue: a gentle compressor on the whole mix."""
    e = np.abs(x).max(1)
    hop = 32
    m = np.maximum.reduceat(e, np.arange(0, len(e), hop))
    lv = np.empty(len(m))
    v = 0.0
    a, r = np.exp(-hop / SR / attack), np.exp(-hop / SR / release)
    for i, q in enumerate(m):
        k = a if q > v else r
        v = k * v + (1 - k) * q
        lv[i] = v
    db = 20 * np.log10(np.maximum(lv, 1e-6))
    red = np.minimum(0, (thresh - db) * (1 - 1 / ratio))
    g = np.interp(np.arange(len(x)), np.arange(len(m)) * hop, 10 ** ((red + gain) / 20))
    return x * g[:, None]


def rms_db(x):
    """Loudness as the ear weighs it, roughly: without the deep bass, over the loudest second or the whole sound."""
    y = shelf(high(x if x.ndim == 2 else x[:, None], 90), 1800, 4)
    p = (y ** 2).mean(1)
    n = min(len(p), secs(1.0))
    c = np.concatenate([[0], np.cumsum(p)])
    return 10 * np.log10((c[n:] - c[:-n]).max() / n + 1e-12)


def master(x, loud=-15.0, peak=0.89):
    """Brings a piece to its loudness, and rounds the peaks instead of cutting them."""
    x = high(x, 28)
    x = x * 10 ** ((loud - rms_db(x)) / 20)
    k = peak * 0.7
    a = np.abs(x)
    over = a > k
    x[over] = np.sign(x[over]) * (k + (peak - k) * np.tanh((a[over] - k) / (peak - k)))
    return x


def mp3(x, path, rate=112):
    """Every file starts with a tiny tick 50 ms before its first sound: decoders add their own delay, the app finds the tick and starts right."""
    if x.ndim == 1:
        x = x[:, None]
    lead = np.zeros((secs(0.05), x.shape[1]))
    lead[:8] = 0.9
    y = np.concatenate([lead, x])
    with tempfile.TemporaryDirectory() as d:
        wavfile.write(d + '/a.wav', SR, (np.clip(y, -1, 1) * 32767).astype(np.int16))
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', d + '/a.wav', '-map_metadata', '-1', '-codec:a', 'libmp3lame', '-b:a', f'{rate}k', path], check=True)
