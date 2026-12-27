"""
The sound effects of Table Games OS, all made from scratch here: struck wood and bone, paper, bells, fire, ice. No recording.
  python3 scripts/sound/effects.py   ->  src/client/sound/files/effects.mp3 (all of them, one after the other) and src/client/sound/effects.json (where each one starts, how long it lasts)
Names ending in a digit are variants of one sound: the app picks another one each time.
"""
import json
from kit import *

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '../../src/client/sound')
FX, LOUD = {}, {}


def fx(name, x, loud=-22):
    """`loud`: how strong it is next to the others."""
    if x.ndim == 2:
        x = x.mean(1)
    k = secs(.004)
    x = np.array(x, float)
    x[-k:] *= np.linspace(1, 0, k)
    FX[name], LOUD[name] = x, loud


def mono(s):
    return np.zeros(secs(s))


def lay(out, x, at, g=1.0):
    i = secs(at)
    x = x[:max(0, len(out) - i)]
    out[i:i + len(x)] += x * g
    return out


def knock(f, s=.12, d=.02, hard=.5):
    """Something small and hard that lands on wood."""
    x = modes([f, f * 2.76, f * 5.4, f * 1.51], [d, d * .5, d * .25, d * .8], [1, .5, .25, .4], s)
    return x + high(noise(s), 2500) * env(s, .0005, .003) * hard


def bell(f, s=1.2, d=.4, g=1.0):
    return modes([f, f * 2, f * 2.99, f * 4.07, f * 5.43], [d, d * .6, d * .4, d * .25, d * .15], [1, .5, .28, .14, .08], s) * np.clip(t_(s) / .002, 0, 1) * g


def swish(s, a, b, peak=.5):
    """Air: a band of noise that slides from a to b."""
    n = noise(s)
    out = np.zeros(len(n))
    hop, win = 256, 1024
    w = np.hanning(win)
    for i in range(0, len(n) - win, hop):
        k = i / len(n)
        c = a * (b / a) ** k
        out[i:i + win] += band(n[i:i + win] * w, c * .7, min(c * 1.5, 18000), 1) * .5
    t = np.linspace(0, 1, len(n))
    return out * np.where(t < peak, t / peak, (1 - t) / (1 - peak)) ** 1.6


def boom(s=.6, a=130, b=38, d=.16):
    return tone(slide(a, b, s, .4), s) * env(s, .001, d) + low(noise(s), 900) * env(s, .001, .03) * .6


def wetten(x, size=.8, wet=.22, tail=.5, bright=6000):
    return room(x, size, wet, bright, tail=tail).mean(1)


hz = lambda p: 440 * 2 ** ((p - 69) / 12)


# ---- cards: the slide on the cloth, then the tap
for i in range(4):
    x = mono(.2)
    lay(x, swish(.12, 2600 + 500 * i, 5200, .7), 0, .9)
    lay(x, high(noise(.05), 1700) * env(.05, .0006, .007), .1, .75)
    lay(x, low(noise(.06), 420) * env(.06, .001, .014), .1, 1.6)
    fx(f'card{i + 1}', x, -25)
x = mono(.62)  # a deal: a quick riffle
for i in range(15):
    lay(x, high(noise(.03), 1500 + 90 * i) * env(.03, .0006, .005), .02 + i * .031 + rng.uniform(0, .006), .5 + .5 * np.sin(i / 15 * np.pi))
lay(x, low(noise(.09), 380) * env(.09, .001, .02), .5, 1.7)
fx('deal', x, -24)
x = mono(.16)
lay(x, swish(.1, 1800, 4800, .4), 0, .8)
lay(x, high(noise(.03), 2200) * env(.03, .0006, .004), .07, .5)
fx('flip', x, -27)

# ---- dice: they knock on the tray and on each other, slower and lower at the end
def throw(n, s):
    x = mono(s)
    for _ in range(n):
        t = rng.uniform(0, .13)
        gap = rng.uniform(.13, .2)
        v = 1.0
        f = rng.uniform(1050, 1900)
        while t < s - .1 and gap > .022:
            lay(x, knock(f * rng.uniform(.94, 1.06), .09, .011, .7), t, v * rng.uniform(.6, 1))
            lay(x, low(noise(.07), 330) * env(.07, .001, .016), t, v * 1.4)
            t += gap
            gap *= rng.uniform(.62, .8)
            v *= .74
    return x
for i in range(3):
    fx(f'dice{i + 1}', throw(6, .95), -20)
for i in range(3):
    fx(f'die{i + 1}', throw(1, .8), -22)
for i in range(2):
    fx(f'pick{i + 1}', knock(1500 + 260 * i, .08, .012, .35), -28)

# ---- boards: felt under carved wood, tiles, tokens, hooves
for i in range(3):
    x = knock(330 + 45 * i, .2, .028, .25) + low(noise(.2), 260) * env(.2, .001, .022) * 1.6
    fx(f'wood{i + 1}', x, -21)
for i in range(2):  # a piece is taken: two knocks
    x = mono(.32)
    lay(x, knock(520 + 60 * i, .16, .02, .5), 0, 1)
    lay(x, knock(300 + 30 * i, .2, .03, .3), .075, 1)
    lay(x, low(noise(.12), 240) * env(.12, .001, .03), .075, 2)
    fx(f'take{i + 1}', x, -19)
for i in range(4):  # hooves of a wooden horse
    x = mono(.13)
    lay(x, modes([760 + 70 * i, 1180 + 60 * i, 2300], [.02, .012, .006], [1, .5, .2], .1), 0)
    lay(x, low(noise(.08), 300) * env(.08, .001, .013), 0, 1.4)
    fx(f'hoof{i + 1}', x, -23)
for i in range(3):  # tiles, bone on bone
    fx(f'tile{i + 1}', knock(1150 + 170 * i, .12, .014, .6) + low(noise(.12), 500) * env(.12, .001, .01) * .9, -24)
x = mono(.5)
lay(x, knock(1300, .12, .016, .6), 0)
lay(x, knock(1720, .12, .016, .6), .035)
lay(x, bell(hz(88), .45, .12), .05, .3)
lay(x, bell(hz(95), .4, .12), .1, .22)
fx('match', x, -22)
for i in range(2):  # a glass token on a card
    fx(f'token{i + 1}', bell(2100 + 330 * i, .14, .025) + knock(900, .14, .012, .4) * .8, -26)
x = mono(1.15)  # wooden barrels tumble in the bag, one comes out
for i in range(22):
    lay(x, knock(rng.uniform(420, 760), .09, .015, .15), .02 + rng.uniform(0, .8), rng.uniform(.2, .6))
lay(x, knock(620, .16, .028, .4), .92, 1.2)
fx('barrel', low(x, 3800), -24)
for i in range(2):  # chalk or pencil
    x = mono(.13)
    lay(x, band(noise(.1), 2400, 6500) * np.hanning(secs(.1)) ** .5 * (.6 + .4 * np.sin(np.arange(secs(.1)) / SR * 2 * np.pi * (70 + 20 * i))), 0)
    fx(f'pencil{i + 1}', x, -31)

# ---- news: short tunes on glass and bells
def tune(ps, gap, d=.35, s=None, g=None):
    s = s or gap * len(ps) + .9
    x = mono(s)
    for i, p in enumerate(ps):
        lay(x, bell(hz(p), min(1.2, s - gap * i - .01), d), gap * i, (g or 1) * (.75 + .25 * i / len(ps)))
    return x
fx('turn', wetten(tune([79, 84], .11, .22, .75), .7, .2, .1), -27)
fx('chat', wetten(tone(slide(620, 930, .07), .07) * np.hanning(secs(.07)), .4, .15, .15), -29)
fx('join', wetten(tune([72, 76, 79], .09, .22, .8), .7, .2, .1), -26)
fx('good', wetten(tune([84, 88, 91], .07, .25, .8), .8, .25, .2), -23)
fx('great', wetten(tune([79, 84, 88, 91, 96], .075, .4, 1.3) + np.pad(high(swish(.8, 5000, 11000, .3), 4000) * .25, (0, secs(1.3) - secs(.8))), 1.2, .3, .4), -20)
x = mono(.9)  # better dice, golden rays: a rising shimmer
for i, p in enumerate([72, 76, 79, 83, 84, 88, 91, 95, 96, 100]):
    lay(x, bell(hz(p), .5, .16), i * .038, .4 + i * .05)
lay(x, swish(.6, 1200, 9000, .8), 0, .5)
fx('shine', wetten(x, 1.3, .35, .5, 9000), -22)
fx('gain', wetten(tune([88, 93], .06, .13, .45), .5, .15, .1), -25)
def sorry(ps, gap, s):
    x = mono(s)
    for i, p in enumerate(ps):
        d = gap * 1.25 if i < len(ps) - 1 else s - gap * i - .02
        f = hz(p) * (1 - .035 * np.linspace(0, 1, secs(d)) ** 2)
        lay(x, low(tone(f, d, 'tri') + .35 * tone(f, d, 'square'), 1500) * env(d, .008, d * .5), gap * i)
    return x
fx('bad', wetten(sorry([63, 58], .15, .6), .6, .18, .1), -22)
fx('no', sorry([51, 51], .09, .22), -25)
fx('tick', knock(2300, .05, .007, .25), -31)
x = mono(1.3)  # time is up, the word is out
for i, p in enumerate([67, 74, 79]):
    lay(x, bell(hz(p), 1.2, .5), .0, .6)
fx('gong', wetten(x, 1.2, .3, .3), -21)

# ---- effects: weight, fire, ice, wind
x = boom(.55, 170, 45, .13) + band(noise(.55), 300, 2600) * env(.55, .001, .035) * .9
fx('slam', wetten(x, .7, .2, .25, 3500), -16)
fx('thud', boom(.4, 110, 42, .1), -19)
x = mono(.75)
lay(x, swish(.55, 380, 2600, .75), 0, 1.3)
crackle = noise(.6) * (rng.random(secs(.6)) > .996)
lay(x, band(crackle, 1500, 7000) * 6, 0, .7)
fx('fire', x, -20)
for i in range(2):
    x = boom(.6, 190 - 30 * i, 40, .12) + band(noise(.6), 250, 4200) * env(.6, .001, .07) * 1.1
    lay(x, band(noise(.5) * (rng.random(secs(.5)) > .99), 1200, 8000) * env(.5, .001, .16) * 5, .04)
    fx(f'hit{i + 1}', wetten(x, .8, .2, .3, 4500), -16)
x = mono(1.0)
for i in range(16):
    f = rng.uniform(2100, 6800)
    lay(x, modes([f, f * 1.47, f * 2.09], [.09, .05, .03], [1, .5, .3], .4), abs(rng.normal(0, .12)), rng.uniform(.3, 1))
lay(x, high(noise(.2), 4500) * env(.2, .001, .03), 0, 1.2)
fx('ice', wetten(x, 1.1, .3, .3, 9000), -21)
x = mono(1.1)  # a blow on a metal shield
lay(x, modes([410, 587, 933, 1310, 1987, 2740], [.35, .3, .25, .18, .1, .06], [1, .8, .7, .5, .35, .25], 1.0), 0)
lay(x, high(noise(.05), 2000) * env(.05, .0005, .008), 0, 2)
fx('shield', wetten(x, 1.0, .25, .3), -19)
x = mono(1.3)  # a gift: the lid pops, stars come out
lay(x, tone(slide(260, 720, .09), .09) * np.hanning(secs(.09)), 0, 1.6)
for i, p in enumerate([79, 83, 86, 91, 95, 98]):
    lay(x, bell(hz(p), .6, .2), .1 + i * .06, .55)
fx('gift', wetten(x, 1.1, .3, .4, 8000), -21)
x = mono(1.0)  # double and triple hits: a deep horn and a drum
lay(x, low(sum(tone(hz(p), .9, 'saw') for p in (33, 40, 45)), 900) * env(.9, .03, .35), 0, .5)
lay(x, boom(.6, 140, 40, .18), 0, 1.6)
fx('fury', wetten(x, 1.2, .3, .3, 3500), -16)
x = mono(1.0)  # paper cannon
lay(x, low(noise(.25), 800) * env(.25, .001, .04) * 2 + band(noise(.25), 1300, 6000) * env(.25, .001, .02), 0, 1.2)
for i in range(40):
    lay(x, high(noise(.02), 4000) * env(.02, .001, .004), .06 + rng.uniform(0, .8), rng.uniform(.05, .22))
fx('pop', wetten(x, .8, .15, .2), -20)
fx('whoosh', swish(.45, 500, 2400, .55), -24)
x = mono(.95)  # sent back to the stable, head over heels
f = slide(1150, 260, .8, 1.2) * (1 + .05 * np.sin(2 * np.pi * 9 * t_(.8)))
lay(x, tone(f, .8, 'tri') * np.linspace(1, .4, secs(.8)), 0, .8)
lay(x, boom(.2, 120, 60, .05), .76, 1.5)
fx('fall', wetten(x, .6, .15, .1), -22)
x = mono(1.1)  # the dreamed-of eclipse: low and wide
lay(x, low(sum(tone(hz(p) * (1 + .003 * i), 1.1, 'saw') for i, p in enumerate((38, 45, 50, 57))), 1400) * np.hanning(secs(1.1)) ** .7, 0, .5)
lay(x, boom(.7, 100, 34, .22), .25, 1.6)
fx('eclipse', wetten(x, 1.6, .4, .5, 3500), -17)
for i in range(3):  # lines go away, higher when there are more
    fx(f'clear{i + 1}', wetten(tune([76 + j * 3 for j in range(3 + i)], .05, .2, .75) + np.pad(swish(.4, 1500, 7000, .5) * .5, (0, secs(.75) - secs(.4))), .8, .25, .2), -21 + i)

# ---- the people who show off: finger snaps in step, a kiss, stars
for i in range(2):
    x = band(noise(.1), 1600 + 200 * i, 4200) * env(.1, .0008, .011) * 1.4 + modes([1850 + 150 * i, 2650], [.012, .008], [1, .5], .1) * .8
    fx(f'snap{i + 1}', wetten(x, .7, .25, .2), -24)
x = mono(.3)
lay(x, band(noise(.09), 1200, 4200) * np.hanning(secs(.09)) ** 2, 0, .35)
f = slide(900, 2100, .05)
lay(x, tone(f, .05) * np.hanning(secs(.05)), .1, 1)
lay(x, high(noise(.02), 2500) * env(.02, .0005, .004), .145, 1.6)
fx('kiss', wetten(x, .5, .2, .15), -22)
x = mono(1.0)
lay(x, swish(.5, 900, 6000, .4), 0, .7)
for i, p in enumerate([91, 95, 98, 103, 107, 110]):
    lay(x, bell(hz(p), .45, .14), .08 + i * .05, .35)
fx('stars', wetten(x, 1.2, .35, .4, 9000), -23)


def short_loud(x):
    """Loudest 80 ms, as the ear weighs it."""
    y = shelf(high(x[:, None], 110), 1800, 4)[:, 0]
    n = min(len(y), secs(.08))
    c = np.concatenate([[0], np.cumsum(y ** 2)])
    return 10 * np.log10((c[n:] - c[:-n]).max() / n + 1e-12)


track, where, at = [], {}, 0.0
for name, x in FX.items():
    x = high(x[:, None], 45)[:, 0]
    x = x * 10 ** ((LOUD[name] + 6 - short_loud(x)) / 20)
    a = np.abs(x)
    m = a > .7
    x[m] = np.sign(x[m]) * (.7 + .22 * np.tanh((a[m] - .7) / .22))
    where[name] = [round(at, 4), round(len(x) / SR, 3)]
    gap = np.zeros(secs(.06))
    track += [x, gap]
    at += (len(x) + len(gap)) / SR
    if os.environ.get('LIST'):
        print(f'{name:9} {len(x) / SR:5.2f} s  loud {short_loud(x):6.1f}  peak {np.abs(x).max():.2f}')
os.makedirs(OUT + '/files', exist_ok=True)
mp3(np.concatenate(track), OUT + '/files/effects.mp3', 80)
with open(OUT + '/effects.json', 'w') as f:
    f.write('{\n' + ',\n'.join(f'  "{k}": {json.dumps(v)}' for k, v in where.items()) + '\n}\n')
print(f'{len(FX)} sounds, {at:.1f} s, {os.path.getsize(OUT + "/files/effects.mp3") // 1024} KB')
