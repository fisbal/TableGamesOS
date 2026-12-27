"""
The music of Table Games OS: written here note by note for this app (no recording, no known tune, nothing borrowed).
Instruments: the Fluid R3 sound bank by Frank Wen (MIT licence); robot, crowd and weather are made from scratch in kit.py.

  apt-get install fluidsynth fluid-soundfont-gm ffmpeg;  pip install numpy scipy mido
  python3 scripts/sound/music.py [names]   ->  src/client/sound/files/<name>.mp3

A dance lasts BEATS beats of BEAT seconds (src/client/three/body/dance.ts). Each piece starts LEAD beats before the first step, and its
last chord falls on the beat after the dance, when the dancer runs off.
"""
import sys
from kit import *

OUT = os.path.join(os.path.dirname(__file__), '../../src/client/sound/files')
BEAT, BEATS, LEAD = 0.47, 12, 2
TAIL = 2.1
LEN = (LEAD + BEATS) * BEAT + TAIL
KICK, RIM, SNARE, CLAP, ESNARE, HAT, PEDAL, OPEN, CRASH, RIDE, TAMB, SPLASH, COW, CRASH2 = 36, 37, 38, 39, 40, 42, 44, 46, 49, 51, 54, 55, 56, 57
TOM = [50, 48, 47, 45, 43, 41]
CONGA_MUTE, CONGA_OPEN, CONGA_LOW, TIMB_HI, TIMB_LO, CABASA, MARACA, GUIRO, CLAVE, WOOD = 62, 63, 64, 65, 66, 69, 70, 73, 75, 76


class Band:
    """Tracks written in beats; beat 0 = the first step of the dance."""

    def __init__(self, swing=0.5):
        self.swing, self.mix = swing, np.zeros((secs(LEN), 2))
        self.sends = np.zeros_like(self.mix)

    def at(self, b):
        i = np.floor(b)
        f = b - i
        s = self.swing
        if min(abs(f - 1 / 3), abs(f - 2 / 3)) < 0.01:
            s = 0.5  # triplets stay triplets
        f = f / 0.5 * s if f < 0.5 else s + (f - 0.5) / 0.5 * (1 - s)
        return (LEAD + i + f) * BEAT

    def play(self, program, ev, gain=1.0, pan=0.0, wet=0.15, drums=False, fx=None, straight=False, bend=None):
        sw = self.swing
        if straight:
            self.swing = 0.5
        x = notes(program, [(self.at(b), max(0.03, d * BEAT), p, v) for b, d, p, v in ev], LEN, drums, bend=[(self.at(b), y) for b, y in bend] if bend else None)
        self.swing = sw
        return self.add(fx(x) if fx else x, gain, pan, wet, 'drums' if drums else program)

    def add(self, x, gain=1.0, pan=0.0, wet=0.15, tag=''):
        y = put(np.zeros_like(self.mix), x, 0, gain, pan)
        self.mix += y
        if os.environ.get('STEMS'):
            print(f'    {tag:10} {rms_db(y):6.1f}')
        self.sends += y * wet
        return y

    def done(self, name, size=1.3, loud=-13.5, bright=6500, air=4):
        wet = room(self.sends, size, 1.0, bright) - self.sends
        x = shelf(squeeze(self.mix + wet, -18, 3), 4500, air)
        x[-secs(0.5):] *= np.linspace(1, 0, secs(0.5))[:, None] ** 1.5
        save(name, master(x, loud))


def save(name, x, rate=112):
    os.makedirs(OUT, exist_ok=True)
    mp3(x, f'{OUT}/{name}.mp3', rate)
    if os.environ.get('WAV'):
        os.makedirs(os.environ['WAV'], exist_ok=True)
        wavfile.write(f"{os.environ['WAV']}/{name}.wav", SR, (x * 32767).astype(np.int16))
    print(f'{name:9} {len(x) / SR:5.2f} s  loudness {rms_db(x):6.1f}  peak {np.abs(x).max():.2f}  {os.path.getsize(f"{OUT}/{name}.mp3") // 1024} KB')


def steps(pattern, start, vel, note, d=0.1, step=0.25):
    """'x..X' = one character a sixteenth; x soft, X strong."""
    return [(start + i * step, d, note, vel if c == 'X' else vel * 0.66) for i, c in enumerate(pattern) if c in 'xX']


def chord(b, d, ps, v):
    return [(b, d, p, v) for p in ps]


# ------------------------------------------------------------------ the five dances

def twist():
    """Early sixties: walking bass, boogie piano, saxes answering in thirds. A7, D7, E7, home."""
    k = Band(0.6)
    dr = []
    for i, v in enumerate([62, 76, 90, 100]):  # pickup on the snare and toms
        dr.append((-2 + i * 0.5, 0.1, [SNARE, SNARE, TOM[2], TOM[4]][i], v))
    dr += [(-1.75, 0.1, SNARE, 50), (-0.75, 0.1, SNARE, 74), (-0.25, 0.1, TOM[5], 96)]
    for b in range(3):
        o = b * 4
        dr += [(o, .1, KICK, 112), (o + 2, .1, KICK, 104), (o + 2.5, .1, KICK, 90)]
        dr += [(o + 1, .1, SNARE, 106), (o + 1.5, .1, SNARE, 78), (o + 3, .1, SNARE, 110)]
        dr += [(o + i / 2, .1, RIDE, 86 if i % 2 == 0 else 58) for i in range(8)]
        dr += [(o + 1, .1, CLAP, 92), (o + 3, .1, CLAP, 96)]
        dr += [(o + i / 2, .1, TAMB, 70 if i % 2 else 42) for i in range(8)]
    dr += [(0, 1, CRASH, 96), (10, .1, SNARE, 104), (10.667, .1, SNARE, 108), (11.333, .1, SNARE, 114), (12, 1, CRASH, 112), (12, .1, KICK, 118), (12, .1, SNARE, 105)]
    k.play(0, dr, 1.45, 0, 0.12, drums=True)
    walk = {0: [33, 37, 40, 42, 43, 42, 40, 37], 1: [38, 42, 45, 47, 48, 47, 45, 42], 2: [40, 44, 47, 49, 50, 49, 47, 44]}
    bass = [(b * 4 + i * 0.5, 0.42, p, 108 if i % 2 == 0 else 84) for b in range(3) for i, p in enumerate(walk[b])]
    bass = [n for n in bass if n[0] < 10] + [(10, .5, 40, 112), (10.667, .5, 40, 112), (11.333, .5, 40, 114), (12, 1.2, 33, 120), (-1, .4, 40, 90), (-.5, .4, 44, 96)]
    k.play(32, bass, 1.25, 0, 0.03)
    k.play(33, bass, 0.5, 0, 0.0)
    ch = [[57, 61, 64, 67], [57, 60, 62, 66], [56, 59, 62, 64]]
    pno = []
    for b in range(3):
        for i in range(8):
            if b == 2 and i >= 4:
                break
            pno += chord(b * 4 + i * 0.5, 0.3, [p + 12 for p in ch[b][1:]], 92 if i % 2 else 66)
    for x in (10, 10.667, 11.333):
        pno += chord(x, .3, [64, 68, 71, 74, 76], 106)
    pno += chord(12, 1.0, [57, 61, 64, 66, 69, 73], 112)
    pno += [(11.55 + i * 0.045, .08, p, 70 + i * 3) for i, p in enumerate([76, 77, 79, 81, 83, 84, 86, 88, 89, 91])]
    k.play(3, pno, 0.62, 0.35, 0.14)
    gtr = []
    for b, r in enumerate([45, 50, 52]):
        for i in range(8 if b < 2 else 4):
            gtr += chord(b * 4 + i * 0.5, 0.36, [r, r + (9 if i % 4 in (2, 3) else 7)], 96 if i % 2 == 0 else 74)
    gtr += chord(12, .8, [45, 52, 57, 61, 64], 100)
    k.play(27, gtr, 0.62, -0.45, 0.1, straight=False)
    tune = [(-1, .4, 64, 92), (-.5, .4, 67, 98), (0, .45, 69, 112), (.5, .4, 72, 104), (1, .9, 73, 114), (2.5, .4, 76, 110), (3, .4, 73, 106), (3.5, .4, 69, 100),
            (4.5, .4, 69, 100), (5, .45, 74, 112), (5.5, .4, 78, 108), (6, .4, 74, 104), (6.5, .9, 81, 116), (7.5, .4, 78, 104),
            (8, .4, 76, 112), (8.5, .4, 74, 104), (9, .4, 71, 108), (9.5, .35, 68, 100), (10, .4, 76, 114), (10.667, .4, 76, 114), (11.333, .4, 80, 118), (12, 1.1, 81, 122)]
    under = {64: 61, 67: 64, 69: 64, 72: 67, 73: 69, 76: 73, 74: 69, 78: 74, 81: 78, 71: 68, 68: 64, 80: 76}
    second = lambda b, p: {76: 71, 74: 68}.get(p, under[p]) if 8 <= b < 12 else under[p]
    k.play(66, tune, 0.8, 0.1, 0.22)
    k.play(65, [(b, d, second(b, p), v - 14) for b, d, p, v in tune], 0.5, -0.2, 0.22)
    k.play(67, [(b, d, p - 24, v) for b, d, p, v in tune if b >= 10], 0.5, 0, 0.1)
    k.done('twist', 1.1)


def disco():
    """Seventies ballroom: four on the floor, octave bass, chopped guitar, rushing strings. Am7, D9, Fmaj7 G, home."""
    k = Band()
    dr = [(b, .1, KICK, 118) for b in range(13)] + [(b, .1, CLAP, 104) for b in range(1, 12, 2)] + [(b, .1, SNARE, 92) for b in range(1, 12, 2)]
    dr += [(b + .5, .3, OPEN, 92) for b in range(12)] + [(b + x, .1, HAT, 64 if x else 78) for b in range(12) for x in (0, .25, .75)]
    dr += steps('x.xxxXxX', -2, 100, SNARE) + [(-.5, .1, TOM[1], 100), (-.25, .1, TOM[3], 106), (0, 1, CRASH, 100), (12, 1, CRASH, 114), (12, .1, KICK, 120)]
    dr += [(11.5, .1, SNARE, 100), (11.75, .1, SNARE, 110)] + steps('x.X.x.X.' * 6, 0, 54, TAMB)
    k.play(0, dr, 1.5, 0, 0.08, drums=True)
    roots = [33, 33, 33, 33, 38, 38, 38, 38, 29, 29, 31, 31]
    bass = []
    for b, r in enumerate(roots):
        r = r + 12 if r < 31 else r
        bass += [(b, .3, r, 112), (b + .5, .3, r + 12, 104)]
        if b % 4 == 3:
            bass += [(b + .75, .2, r + 7, 92)]
    bass += [(-1, .2, 40, 96), (-.5, .2, 43, 100), (-.25, .2, 44, 104), (12, 1.2, 33, 120)]
    k.play(33, bass, 1.15, 0, 0.0)
    chords = [[60, 64, 67, 69]] * 4 + [[60, 64, 66, 69]] * 4 + [[60, 64, 65, 69]] * 2 + [[59, 62, 67, 71]] * 2
    chop = []
    for b, c in enumerate(chords):
        for x, v in ((.0, 60), (.25, 98), (.5, 60), (.75, 86)) if b % 2 == 0 else ((.0, 96), (.25, 54), (.5, 90), (.75, 60)):
            chop += chord(b + x, .11, c, v)
    chop += chord(12, .5, [57, 60, 64, 67, 71], 104)
    wah = lambda x: x * 0.6 + band(x, 900, 2600) * 1.2
    k.play(28, chop, 0.9, -0.5, 0.1, fx=wah)
    k.play(27, chop, 0.4, 0.5, 0.1, fx=lambda x: high(x, 500))
    rhodes = [n for b in (0, 1.5, 4, 5.5, 8, 9.5, 10) for n in chord(b, 1.2, [p - 0 for p in chords[int(b)]], 74)]
    k.play(4, rhodes, 0.5, 0.2, 0.15)
    run = [57, 59, 60, 62, 64, 66, 68, 69]
    st = [(-2 + i * .25, .24, p + 12, 74 + i * 6) for i, p in enumerate(run)]
    st += [(0, 1.4, 88, 112), (1.5, .4, 86, 100), (2, .4, 84, 104), (2.5, 1.3, 83, 106), (4, 1.4, 86, 110), (5.5, .4, 84, 100), (6, .4, 81, 104), (6.5, 1.2, 78, 106),
           (8, .45, 81, 106), (8.5, .45, 84, 108), (9, .9, 88, 112), (10, .45, 86, 108), (10.5, .45, 83, 106), (11, .25, 86, 108), (11.25, .25, 88, 110), (11.5, .25, 91, 114), (11.75, .25, 92, 116), (12, 1.6, 93, 122)]
    k.play(48, st + [(b, d, p - 12, v - 6) for b, d, p, v in st], 0.56, 0, 0.35)
    k.play(48, chord(12, 1.8, [57, 64, 69, 72, 76], 100) + [n for b, c in ((0, [57, 60, 64]), (4, [57, 60, 66]), (8, [57, 60, 65]), (10, [55, 59, 62])) for n in chord(b, 1.9 if b >= 8 else 3.8, c, 62)], 0.42, 0, 0.3)
    br = []
    for b in (3, 3.5, 7, 7.5, 11.5):
        br += chord(b, .22, [chords[int(b)][0], chords[int(b)][2], chords[int(b)][3] + 0, chords[int(b)][1] + 12], 104)
    br += chord(12, .7, [57, 64, 69, 72, 76], 118)
    k.play(61, br, 0.6, 0.15, 0.2)
    k.done('disco', 1.4)


def shake():
    """Funk for shaking shoulders: slap bass, clavinet, shakers in sixteenths, brass that shouts. E minor going up to A7."""
    k = Band(0.52)
    dr = [(b, .1, KICK, 116) for b in range(12)] + [(b + .75, .1, KICK, 84) for b in (1, 5, 9)] + [(b, .1, SNARE, 112) for b in (1, 3, 5, 7, 9, 11)] + [(b, .1, CLAP, 100) for b in (1, 3, 5, 7, 9, 11)]
    dr += [(b + x, .05, SNARE, 40) for b in (0, 2, 4, 6, 8, 10) for x in (.75,)] + steps('X.x.' * 12, 0, 82, HAT) + [(b + .5, .2, OPEN, 84) for b in (3, 7, 11)]
    dr += [(0, 1, CRASH, 96), (12, 1, CRASH, 112), (12, .1, KICK, 120), (12, .1, SNARE, 110)] + steps('X..X..XX', -2, 104, SNARE) + [(-1, .1, KICK, 104), (-.5, .1, KICK, 104), (11.5, .1, TOM[2], 104), (11.75, .1, TOM[4], 110)]
    k.play(0, dr, 1.5, 0, 0.08, drums=True)
    k.play(0, steps('XxXx' * 12, 0, 84, CABASA) + steps('XxXxXxXx', -2, 84, CABASA), 1.3, 0.45, 0.05, drums=True)
    k.play(0, steps('..X...XX..X..xXX' * 3, 0, 98, CONGA_OPEN) + steps('X..x....X..x....' * 3, 0, 80, CONGA_LOW) + steps('X.X.X.X.' * 6, 0, 66, COW), 1.15, -0.4, 0.1, drums=True)
    line = [(0, .3, 28, 122), (.75, .15, 40, 108), (1.25, .2, 38, 100), (1.5, .25, 40, 112), (2.25, .2, 35, 100), (2.5, .2, 38, 106), (3, .2, 31, 104), (3.25, .2, 32, 104), (3.5, .3, 33, 108)]
    bass = line + [(b + 4, d, p + 5, v) for b, d, p, v in line[:-3]] + [(7, .2, 38, 104), (7.5, .3, 35, 108)] + [(b + 8, d, p, v) for b, d, p, v in line[:6]]
    bass += [(11, .2, 33, 110), (11.25, .2, 34, 110), (11.5, .3, 35, 114), (12, .9, 28, 122), (-1, .2, 35, 104), (-.5, .2, 38, 108), (-.25, .2, 39, 110)]
    k.play(36, bass, 1.05, 0, 0.0, fx=lambda x: x + low(x, 160) * 0.5)
    cl = []
    for b, c in ((0, [64, 67, 71, 74]), (4, [64, 67, 69, 73]), (8, [64, 67, 71, 74])):
        for x, v in ((0, 90), (.75, 100), (1, 60), (1.75, 98), (2.25, 74), (2.5, 104), (3.25, 88), (3.5, 60), (3.75, 96)):
            cl += chord(b + x, .13, c, v)
    k.play(7, cl, 0.55, -0.3, 0.08)
    br = []
    for b, c in ((0, [64, 71, 74, 79]), (4, [64, 69, 73, 79]), (8, [64, 71, 74, 79])):
        br += chord(b + 2.5, .16, c, 108) + chord(b + 3, .16, c, 112) + chord(b + 3.5, .4, [p + (2 if b < 8 else -1) for p in c], 116)
    br += chord(12, .5, [64, 67, 71, 76, 79, 83], 124) + [(-1, .2, 71, 100), (-.5, .2, 74, 106), (-.25, .2, 78, 110)]
    k.play(61, br, 0.55, 0.1, 0.2)
    hook = [(0, .2, 76, 104), (.5, .2, 79, 100), (1, .4, 83, 108), (1.75, .2, 81, 100), (2, .3, 79, 104), (4, .2, 76, 104), (4.5, .2, 79, 100), (5, .4, 85, 108), (5.75, .2, 83, 100), (6, .3, 81, 104),
            (8, .2, 76, 104), (8.5, .2, 79, 100), (9, .4, 83, 108), (9.75, .2, 86, 104), (10, .4, 88, 112), (12, .4, 88, 114)]
    k.play(65, hook, 0.75, 0.3, 0.2)
    k.play(80, hook, 0.13, 0, 0.3)
    k.done('shake', 1.0)


def salsa():
    """New York, a Saturday: 2-3 clave, cascara, congas, piano montuno, bass that pushes ahead of the beat, two trumpets and a trombone. D minor."""
    k = Band()
    p = []
    for o in (0, 8):
        p += [(o + b, .1, CLAVE, 104) for b in (1, 2, 4, 5.5, 7) if o + b < 11]
    for b in range(0, 10):
        p += [(b, .1, COW, 92 if b % 2 == 0 else 74)]
    for o in (0, 8):  # cascara, on the side of the timbale
        p += [(o + b, .1, RIM, v) for b, v in ((0, 92), (1, 88), (1.5, 64), (2.5, 90), (3, 60), (3.5, 86), (4, 92), (5, 62), (5.5, 90), (6.5, 86), (7, 64), (7.5, 88)) if o + b < 10]
    p += [(-2, .1, TIMB_HI, 92), (-1.75, .1, TIMB_HI, 80), (-1.5, .1, TIMB_HI, 98), (-1, .1, TIMB_HI, 108), (-.5, .1, TIMB_LO, 104), (-.25, .1, TIMB_LO, 110)]
    p += [(0, 1, CRASH, 88)] + [(b, .1, TIMB_HI, 116) for b in (10, 10.75, 11.5)] + [(b, .1, TIMB_LO, 108) for b in (10, 10.75, 11.5)] + [(12, .1, TIMB_LO, 118), (12, 1, CRASH2, 108), (12, .1, KICK, 112)]
    p += [(b, .1, KICK, 80) for b in (1.5, 5.5, 9.5)]
    k.play(0, p, 1.35, 0.2, 0.14, drums=True)
    c = []
    for o in range(0, 10, 4):  # tumbao
        c += [(o + b, .1, n, v) for b, n, v in ((0, CONGA_MUTE, 62), (.5, CONGA_LOW, 52), (1, CONGA_MUTE, 108), (1.5, CONGA_LOW, 56), (2, CONGA_MUTE, 66), (2.5, CONGA_LOW, 54), (3, CONGA_OPEN, 106), (3.5, CONGA_OPEN, 112)) if o + b < 10]
    k.play(0, c, 1.6, -0.35, 0.12, drums=True)
    k.play(0, steps('X.x.' * 10, 0, 86, MARACA) + [(b, .3, GUIRO, 66) for b in range(0, 10, 2)], 1.5, 0.55, 0.08, drums=True)
    bass = [(0, .9, 38, 112), (1.5, 1.2, 43, 108), (3, 1.2, 45, 112), (5.5, 1.2, 40, 108), (7, 1.3, 38, 112), (9.5, .4, 45, 104), (10, .4, 45, 114), (10.75, .4, 45, 114), (11.5, .4, 45, 116), (12, 1, 38, 120), (-1, .4, 45, 98), (-.5, .4, 37, 102)]
    k.play(32, bass, 1.35, 0, 0.03)
    k.play(33, bass, 0.45, 0, 0)
    # montuno: one hand in octaves, off the beat, resting on 1 once in two bars
    mon = [(0, 74), (.5, 77), (1.5, 79), (2, 82), (2.5, 79), (3.5, 76), (4, 76), (4.5, 81), (5.5, 85), (6, 79), (6.5, 81), (7.5, 77), (8, 74), (8.5, 77), (9.5, 81)]
    pn = [(b, .34, q, 104) for b, q in mon] + [(b, .34, q - 12, 98) for b, q in mon]
    for b in (10, 10.75, 11.5):
        pn += chord(b, .3, [57, 61, 64, 67, 73, 76], 110)
    pn += chord(12, 1.0, [50, 57, 62, 65, 69, 74, 77], 116)
    k.play(1, pn, 0.62, -0.1, 0.12)
    tr = [(-1, .3, 69, 96), (-.5, .3, 73, 102), (0, .8, 74, 114), (1.5, .4, 77, 108), (2, .4, 76, 104), (2.5, 1.0, 79, 114), (4, .4, 76, 106), (4.5, .8, 81, 114), (5.5, .4, 79, 106), (6, .4, 76, 104), (6.5, .4, 73, 104), (7, .8, 77, 110),
          (8, .3, 74, 106), (8.5, .3, 77, 108), (9, .7, 81, 114), (10, .3, 81, 118), (10.75, .3, 82, 118), (11.5, .3, 85, 120), (12, .9, 86, 124)]
    third = {69: 64, 73: 69, 74: 69, 77: 74, 76: 73, 79: 74, 81: 77, 82: 79, 85: 81, 86: 81}
    second = lambda b, q: 76 if q == 81 and 4 <= b < 8 else third[q]
    k.play(56, tr, 0.72, 0.15, 0.25)
    k.play(56, [(b, d, second(b, q), v - 10) for b, d, q, v in tr], 0.55, -0.25, 0.25)
    k.play(57, [(b, d, second(b, q) - 12, v - 4) for b, d, q, v in tr if b in (0, 2.5, 4.5, 7, 9) or b >= 10], 0.6, 0.35, 0.2)
    k.done('salsa', 1.2)


def vowel(f, s, a, b=None):
    """A machine that sings: a buzzing wave through the mouth shapes of two vowels."""
    V = {'a': (730, 1090, 2440), 'o': (460, 840, 2400), 'e': (530, 1840, 2480), 'i': (300, 2250, 3000), 'u': (320, 870, 2250)}
    x = tone(f, s, 'saw') + 0.6 * tone(np.asarray(f) * 1.006, s, 'saw')
    def mouth(v):
        return sum(filt(x, 'band', [q * 0.93, q * 1.07], 1) * g for q, g in zip(V[v], (1, 0.75, 0.4)))
    k = np.linspace(0, 1, len(x)) ** 1.5
    return mouth(a) * (1 - k) + mouth(b or a) * k


def robot():
    """A small machine that learned to dance: old drum computer, square waves, a motor on every beat, and a voice box."""
    k = Band()
    out = np.zeros((secs(LEN), 2))
    dry = np.zeros_like(out)
    T = k.at
    kick = tone(slide(150, 46, .3, .35), .3) * env(.3, .001, .11) * 1.1
    snare = (tone(slide(230, 170, .16), .16) * .5 + high(noise(.16), 1500) * .7) * env(.16, .001, .05)
    hat = high(noise(.05), 8000) * env(.05, .001, .012)
    ohat = high(noise(.22), 7500) * env(.22, .001, .07)
    clap = sum(np.pad(band(noise(.14), 900, 3200) * env(.14, .001, .012 if i < 2 else .05), (secs(.011 * i), secs(.011 * (2 - i)))) for i in range(3))
    cow = (tone(562, .16, 'square') + tone(845, .16, 'square')) * env(.16, .001, .05) * .3
    for b in range(12):
        put(dry, kick, T(b), 1.0)
        if b % 2:
            put(dry, snare, T(b), 1.0)
            put(dry, clap, T(b), 1.3, -.1)
        for x in (0, .25, .5, .75):
            put(dry, hat, T(b + x), .6 if x != .5 else .35, .3)
        put(dry, ohat, T(b + .5), .4, .3)
    for b in (1.75, 5.75, 9.75, 10.5):
        put(dry, kick, T(b), .75)
    for b in (2.5, 3.25, 6.5, 7.25, 10.25, 10.75, 11.25):
        put(dry, cow, T(b), .5, -.4)
    # motors: whirr to the new pose, then click
    for b in range(12):
        up = [1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 0, 1][b]
        f = slide(260, 620, .13) if up else slide(620, 250, .13)
        whirr = band(tone(f, .13, 'saw') * (0.6 + 0.4 * tone(58, .13, 'square')), 300, 3500) * np.hanning(secs(.13)) ** .4
        put(dry, whirr, T(b) - 0.01, .34, .5 * (-1) ** b)
        put(dry, modes([1900, 3100, 4700], [.01, .008, .005], [1, .7, .5], .05), T(b) + .12, .3, .5 * (-1) ** b)
    hz = lambda p: 440 * 2 ** ((p - 69) / 12)
    # bass: two bars of riff, A minor
    riff = [(0, 33), (.75, 33), (1.5, 45), (2, 36), (2.75, 36), (3.5, 38), (4, 33), (4.75, 33), (5.5, 45), (6, 31), (6.75, 31), (7.5, 32), (8, 33), (8.75, 33), (9.5, 45), (10, 29), (10.75, 31), (11.5, 32)]
    for b, p in riff:
        s = .24
        x = tone(hz(p), s, 'saw') + .7 * tone(hz(p) * 1.005, s, 'square')
        e = env(s, .002, .1)
        put(dry, (low(x, 420, 2) + low(x, 1500, 1) * np.exp(-t_(s) / .05) * .7) * e, T(b), .45)
    # the arpeggio
    cs = [[69, 72, 76, 81]] * 2 + [[72, 76, 79, 84]] * 2 + [[69, 72, 76, 81]] * 2 + [[67, 71, 74, 79]] * 2 + [[69, 72, 76, 81]] * 2 + [[65, 69, 72, 77], [67, 71, 74, 79]]
    for b in range(12):
        for i in range(4):
            q = cs[b][[0, 2, 1, 3][i]] + (12 if (b + i) % 3 == 0 else 0)
            put(out, tone(hz(q), .12, 'square') * env(.12, .001, .045), T(b + i / 4), .24, .6 * np.sin(b + i))
    # the voice box: a word of no language on the strong moves
    talk = [(0, 57, 'o', 'a'), (1, 60, 'i', 'e'), (2.5, 64, 'a', 'o'), (3, 62, 'u', 'i'), (4, 57, 'o', 'a'), (5, 60, 'i', 'e'), (6.5, 67, 'a', 'i'), (7, 64, 'o', 'u'), (8, 57, 'o', 'a'), (9, 60, 'i', 'e'), (10, 65, 'a', 'o'), (10.5, 69, 'u', 'a'), (11, 67, 'i', 'a')]
    for b, p, v1, v2 in talk:
        s = .34 if b % 1 == 0 else .22
        x = sum(vowel(hz(p + q), s, v1, v2) for q in (0, 7, 12))
        e = np.minimum(1, t_(s) / .01) * np.minimum(1, (s - t_(s)) / .05)
        put(out, x * e, T(b), 1.0)
    # switching on, and running out of battery
    for i in range(6):
        put(out, tone(hz([57, 64, 69, 72, 76, 81][i]), .09, 'square') * env(.09, .001, .04), T(-2 + i * .333), .2, -.5 + i * .2)
    put(dry, band(tone(slide(70, 900, .9, 2), .9, 'saw'), 100, 4000) * np.linspace(.1, 1, secs(.9)) ** 2, T(-2), .22)
    put(dry, kick, T(12), 1.1)
    fall = slide(hz(69), hz(33), 1.5, 1.4) * (1 + .02 * np.sin(2 * np.pi * 7 * t_(1.5)))
    put(out, low(tone(fall, 1.5, 'square') + tone(fall * 1.5, 1.5, 'square') * .5, 3000) * np.linspace(1, 0, secs(1.5)) ** 1.2, T(12), .3)
    put(dry, clap, T(12), .9)
    # everything but the drums breathes with the kick
    d = np.ones(len(out))
    for b in range(12):
        i = secs(T(b))
        n = secs(.2)
        d[i:i + n] = np.minimum(d[i:i + n], np.linspace(.45, 1, n))
    k.add(dry, 1, 0, .04)
    k.add(out * d[:, None], 1, 0, .22)
    k.done('robot', .9, bright=8000)


# ------------------------------------------------------------------ the winners' show

def crowd(s, n=900, rise=.25, fall=1.2):
    """Clapping hands and happy voices."""
    out = np.zeros((secs(s), 2))
    for _ in range(n):
        at = rng.uniform(0, s - .06)
        f = rng.uniform(850, 2300)
        c = band(noise(.045), f * .7, f * 1.5) * env(.045, .001, rng.uniform(.005, .012))
        put(out, c, at, rng.uniform(.25, 1), rng.uniform(-.9, .9))
    for _ in range(26):  # voices: "aaah" and "wooo"
        d = rng.uniform(.8, 1.9)
        f0 = rng.choice([150, 180, 220, 280, 330]) * rng.uniform(.9, 1.15)
        f = f0 * (1 + .25 * np.sin(np.linspace(0, np.pi, secs(d))) + .012 * np.sin(2 * np.pi * rng.uniform(4, 7) * t_(d)))
        x = low(vowel(f, d, rng.choice(['a', 'o', 'u']), 'a'), 3200) + band(noise(d), 700, 2500) * .05
        put(out, x * np.hanning(secs(d)) ** .7, rng.uniform(0, max(.1, s - d - .4)), .16, rng.uniform(-.8, .8))
    t = t_(s)
    out *= (np.clip(t / rise, 0, 1) * np.clip((s - t) / fall, 0, 1))[:, None]
    return room(out, 1.8, .5, 4500)


def orchestra(parts, s, size=2.2, wet=.3):
    mix = np.zeros((secs(s), 2))
    for prog, ev, g, pan in parts:
        put(mix, notes(prog if prog >= 0 else 0, ev, s, drums=prog < 0), 0, g, pan)
    return room(mix, size, wet, 5500)


def roll(note, a, b, v0, v1, rate=.055):
    n = int((b - a) / rate)
    return [(a + i * rate, rate, note, v0 + (v1 - v0) * i / n) for i in range(n)]


def show():
    # lights up: timpani and low strings, growing
    s = 2.4
    x = orchestra([(47, roll(43, 0, 1.75, 40, 104) + [(1.8, .5, 43, 118)], 1.1, 0), (44, chord(0, 1.8, [43, 50, 55, 59], 86), .7, 0), (-1, roll(CRASH2, .7, 1.75, 14, 62, .09), .5, 0), (-1, roll(SNARE, 0, 1.75, 24, 84), .5, .1)], s)
    x *= np.interp(t_(s), [0, 1.75, 2.0, s], [.25, 1, .8, 0])[:, None]
    save('intro', master(x, -17))
    # bronze in F, silver in G: the winner's music will be in C
    for name, r, v in (('bronze', 53, 98), ('silver', 55, 106)):
        s = 2.7
        harp = [(i * .035, .6, r + q, 70 + i * 2) for i, q in enumerate([0, 4, 7, 12, 16, 19, 24, 28, 31, 36])]
        horn = chord(.36, .16, [r, r + 7, r + 12], v - 8) + chord(.55, .16, [r, r + 7, r + 12], v - 6) + chord(.74, 1.2, [r, r + 7, r + 12, r + 16], v + 6)
        top = [(.36, .16, r + 19, v - 6), (.55, .16, r + 19, v - 4), (.74, 1.2, r + (24 if name == 'silver' else 19), v + 8)]
        x = orchestra([(46, harp, .9, -.3), (60, horn, .8, .2), (56, top, .6, 0), (48, chord(.74, 1.3, [r + 12, r + 16, r + 19, r + 24], 82), .5, 0), (47, [(.36, .2, r - 12, 80), (.74, .6, r - 12, 108)], 1, 0), (-1, [(.74, 1, CRASH, 70)], .5, 0), (9, [(.74, .5, r + 36, 84), (.9, .5, r + 40, 76), (1.06, .8, r + 43, 84)], .4, .4)], s)
        put(x, crowd(2.2, 260, .3, 1.2), .5, .32)
        x[-secs(.5):] *= np.linspace(1, 0, secs(.5))[:, None]
        save(name, master(x, -16.5))
    # the cup comes down and is engraved: held breath on G, up to 6.3 s, cut by the fanfare
    s = 6.7
    trem = chord(0, 3.2, [55, 62, 67, 72], 70) + chord(3.2, 3.4, [55, 62, 65, 71], 84) + chord(3.2, 3.4, [79, 83], 70)
    harp = [(i * .05, .8, q, 64 + i) for i, q in enumerate([55, 57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 86, 88, 91])]
    harp += [(1.1 + i * .13, .5, q, 62) for i, q in enumerate([79, 84, 86, 91, 86, 84] * 3)] + [(3.5 + i * .11, .5, q, 66 + i) for i, q in enumerate([77, 79, 83, 86, 89, 91] * 4)]
    cel = [(1.25 + i * .26, .5, q, 72) for i, q in enumerate([91, 96, 98, 103, 98, 96, 91, 96])]
    x = orchestra([(44, trem, .7, 0), (46, harp, .7, -.35), (8, cel, .5, .4), (52, chord(0, 6.4, [55, 62, 67], 58), .4, 0), (47, roll(43, 2.6, 6.4, 20, 100), .9, 0), (-1, roll(SNARE, 3.4, 6.4, 12, 90), .45, .1), (-1, roll(CRASH2, 4.2, 6.4, 8, 60, .09), .45, 0)], s, 2.4, .4)
    x *= np.interp(t_(s), [0, 1, 5.6, 6.4, s], [.6, .6, 1, 1, 0])[:, None]
    save('cup', master(x, -17))
    # the winner: C major, brass in front, bells, crowd
    s = 9.0
    u = .47
    tune = [(0, 1.4, 72), (1.5, .4, 67), (2, .4, 72), (2.5, .4, 76), (3, 1.4, 79), (4.5, .4, 77), (5, .4, 76), (5.5, .4, 74), (6, .9, 77), (7, .4, 76), (7.5, .4, 74), (8, .6, 79), (8.667, .6, 79), (9.333, .6, 83), (10, 4, 84)]
    har = [(0, 3, [60, 64, 67]), (3, 2, [60, 64, 67]), (5, 1, [57, 60, 65]), (6, 2, [57, 60, 65]), (8, .6, [59, 62, 67]), (8.667, .6, [59, 62, 67]), (9.333, .6, [59, 65, 67]), (10, 4, [60, 64, 67, 72])]
    low_ = [(0, 36), (1.5, 43), (3, 36), (5, 41), (6, 41), (7, 38), (8, 43), (8.667, 43), (9.333, 43), (10, 36)]
    T = lambda b: b * u
    under = {72: 67, 67: 64, 76: 72, 79: 76, 77: 72, 74: 71, 83: 79, 84: 79}
    x = orchestra([
        (56, [(T(b), d * u, p, 112) for b, d, p in tune], .75, .1), (56, [(T(b), d * u, under[p], 98) for b, d, p in tune], .55, -.2),
        (60, [n for b, d, c in har for n in chord(T(b), d * u, c, 100)], .7, .3), (57, [n for b, d, c in har for n in chord(T(b), d * u, [q - 12 for q in c], 98)], .55, -.3),
        (58, [(T(b), .5, p, 106) for b, p in low_], .8, 0), (48, [n for b, d, c in har for n in chord(T(b), d * u, [q + 12 for q in c], 92)], .55, 0),
        (47, [(T(b), .4, p + 7 if p < 41 else p, 112) for b, p in low_] + roll(43, T(7.4), T(8), 60, 104) + roll(48, T(10), T(12), 110, 40), 1.0, 0),
        (-1, [(0, 1, CRASH, 112), (T(5), 1, CRASH2, 80), (T(10), 1, CRASH, 118)] + [(T(b), .1, SNARE, v) for b, v in ((0, 104), (1.5, 78), (1.75, 70), (2, 84), (2.5, 88), (3, 100), (4.5, 76), (4.75, 70), (5, 92), (6, 94), (7, 80), (7.25, 76), (7.5, 86), (7.75, 88), (8, 104), (8.667, 104), (9.333, 108), (10, 112))] + [(T(b), .1, KICK, 100) for b in (0, 3, 5, 6, 8, 8.667, 9.333, 10)], .75, 0),
        (14, [(T(10) + i * .24, 1.5, p, 88) for i, p in enumerate([84, 79, 76, 72, 79, 84])], .5, .45), (9, [(T(b), .3, p + 12, 80) for b, _, p in tune], .3, .4)], s, 2.3, .32)
    x *= 1 / np.abs(x).max()
    put(x, crowd(7.6, 1500, .15, 2.6), .2, .36)
    for at, pan in ((.12, -.7), (.17, .7)):  # paper cannons
        put(x, low(noise(.3), 900) * env(.3, .001, .05) + band(noise(.3), 1500, 6000) * env(.3, .001, .03) * .5, at, .7, pan)
    x[-secs(1.3):] *= np.linspace(1, 0, secs(1.3))[:, None]
    save('winner', master(x, -14.5))


def leave():
    """Out of the game (Trento): the hit at 0.95 s, four sorry notes on a muted trombone, thunder, rain and slow steps (times of exit.ts)."""
    s = 7.2
    x = np.zeros((secs(s), 2))
    tb = [(1.5, .36, 58, 100), (1.96, .36, 57, 98), (2.42, .36, 56, 98), (2.88, 1.35, 55, 108)]
    bend = [(0, 0)] + [(2.95 + i * .02, .55 * np.sin(i * .02 * 2 * np.pi * 5.5) * min(1, i / 20) - (.8 * max(0, (i - 40) / 25))) for i in range(65)] + [(4.4, 0)]
    dry = notes(57, tb, s, bend=bend)
    # the hand opens and closes over the bell
    wah = np.zeros(secs(s))
    for a, d, _, _ in tb:
        i = secs(a)
        n = secs(d)
        wah[i:i + n] = np.sin(np.linspace(0, np.pi, n)) ** .7
    x += room(low(dry, 700) * (1 - wah)[:, None] * 1.2 + band(dry, 350, 2600) * wah[:, None] * 1.5, 1.2, .2) * 1.25
    x += notes(58, [(1.5, .3, 46, 80), (1.96, .3, 45, 80), (2.42, .3, 44, 80), (2.88, 1.1, 43, 92)], s) * .6
    put(x, tone(slide(150, 40, .4, .5), .4) * env(.4, .001, .13) + low(noise(.4), 1200) * env(.4, .001, .05), .95, .8)
    for i in range(26):  # the shield falls in pieces
        f = rng.uniform(1300, 6200)
        put(x, modes([f, f * 1.52, f * 2.31], [.06, .04, .03], [1, .6, .4], .25), .96 + abs(rng.normal(0, .18)), .09, rng.uniform(-.8, .8))
    for at, g in ((3.5, 1), (5.05, .7)):
        th = low(noise(1.6), 170, 3) * env(1.6, .02, .5) * 5 + low(noise(1.6), 900) * env(1.6, .001, .06)
        put(x, th, at, .5 * g, .2)
    rain = high(noise(3.6), 2500) * .05 + band(noise(3.6), 500, 1800) * .02
    drops = np.zeros((secs(3.6), 2))
    for _ in range(220):
        f = rng.uniform(1800, 5200)
        put(drops, tone(f, .02) * env(.02, .001, .004), rng.uniform(0, 3.5), rng.uniform(.03, .13), rng.uniform(-1, 1))
    e = np.interp(t_(3.6), [0, .6, 2.6, 3.6], [0, 1, 1, 0])
    put(x, (fit(rain, 3.6) + drops) * e[:, None], 3.2, .9)
    for i in range(5):
        put(x, low(noise(.12), 380) * env(.12, .003, .03) * 2, 3.95 + i * .52, .5, -.1 + .2 * (i % 2))
    x[-secs(.8):] *= np.linspace(1, 0, secs(.8))[:, None]
    save('leave', master(x, -16))


ALL = {'shake': shake, 'twist': twist, 'disco': disco, 'robot': robot, 'salsa': salsa, 'show': show, 'leave': leave}
if __name__ == '__main__':
    for n in sys.argv[1:] or ALL:
        ALL[n]()
