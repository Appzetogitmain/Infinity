"""Creates the splash sound from scratch (no samples, no licence needed), locked to the picture.
Usage: python sound.py <output .ogg file>   Needs logo.json (trace.py, ends.py) and ffmpeg."""
import json, os, subprocess, sys, tempfile
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, sosfilt
from comp import CROSS, CLOSE, source

SR, LEN = 48000, 3.8
T1, T2 = CROSS / 30, CLOSE / 30              # ribbon crosses itself / infinity loop closes
n = int(SR * LEN); t = np.arange(n) / SR; rng = np.random.default_rng(11)
ease = lambda x: (lambda c: c * c * (3 - 2 * c))(np.clip(x, 0, 1))
filt = lambda s, f, kind: sosfilt(butter(2, f, kind, fs=SR, output='sos'), s)
pan = lambda s, p: np.stack([s * np.cos((np.clip(p, -1, 1) + 1) * np.pi / 4), s * np.sin((np.clip(p, -1, 1) + 1) * np.pi / 4)])
tone = lambda f: np.sin(2 * np.pi * np.cumsum(np.broadcast_to(f, n)) / SR)
since = lambda at: np.maximum(t - at, 0)
on = lambda at, a=.002: np.clip((t - at) / a, 0, 1)

# Where the tip of the ribbon is, and how fast it moves, on every frame of the picture
path = np.array(json.load(open('logo.json'))['grid'])[:, 12]
fr = np.arange(CLOSE + 1); u = np.clip((np.array([source(f) for f in fr]) - 1) / 43, 0, 1)
grow = .35 * u + .65 * u ** 3 * (u * (6 * u - 15) + 10)
tip = np.stack([np.interp(grow, np.linspace(0, 1, len(path)), path[:, k]) for k in (0, 1)], 1)
speed = np.r_[0, np.linalg.norm(np.diff(tip, axis=0), axis=1)]; speed = np.convolve(speed / speed.max(), [.25, .5, .25], 'same')
side = np.interp(t, fr / 30, (tip[:, 0] - 631) / 520); v = np.interp(t, fr / 30, speed)

# 1. Air that follows the ribbon: louder and brighter when it moves faster, left to right with it
noise = rng.standard_normal(n); cs = np.geomspace(300, 4200, 10); bright = np.clip(.15 + .5 * v + .35 * t / T2, 0, 1) * 9; air = np.zeros(n)
for i, c in enumerate(cs):
    b = filt(noise, [c / 1.35, c * 1.35], 'band'); air += b / b.std() * np.exp(-((bright - i) / 1.2) ** 2)
gate = ease(t / .3) * (1 - np.clip((t - T2 + .045) / .03, 0, 1))         # a breath of silence just before the big hit
mix = pan(air * gate * (.02 + .075 * v), side * .8)
# 2. Rising tension from the crossing to the closing
r = np.clip((t - T1) / (T2 - T1), 0, 1); mix += pan((tone(73.4 * 2 ** r) + .5 * tone(110 * 2 ** r)) * r ** 2 * gate * .11, 0)

def hit(at, gain, low, high, decay, body):
    s = since(at); thump = lambda f, d: np.sin(2 * np.pi * np.cumsum(f * (t >= at)) / SR) * np.exp(-s / d)
    sweep = low + (high - low) * np.exp(-s / .035)
    boom = .55 * thump(sweep, decay) + .75 * np.tanh(3 * thump(sweep * 4, decay * .45)) + .3 * thump(sweep * 8, decay * .25)   # upper layers carry it on phone speakers
    knock = filt(rng.standard_normal(n) * np.exp(-s / .012) * on(at), [250, 3800], 'band') * 2.6
    wood = sum(a * np.sin(2 * np.pi * f * s) * np.exp(-s / d) for f, a, d in ((196, .7, .09), (331, .35, .06), (523, .2, .04)))
    return pan((boom + knock + wood * body) * on(at) * gain, 0)
mix += hit(T1, .30, 62, 130, .13, .8)                                     # 3. soft hit: ribbon crosses itself
mix += hit(T2, .80, 41, 150, .42, .7)                                     # 4. deep hit: loop closes

# 5. Wide warm chord (D major) that bursts open with the light, then closes softly
s = since(T2); opened = np.exp(-s / .30)
for f, a, p in ((73.42, 1, 0), (110, .8, -.3), (146.83, .9, .3), (220, .6, -.6), (293.66, .5, .6), (369.99, .36, -.45), (440, .28, .45)):
    for d in (-.0022, .0022):
        w = sum(np.sin(2 * np.pi * f * (1 + d) * k * s + k) / k * np.exp(-(k - 1) * (.12 + .75 * (1 - opened))) for k in range(1, 12) if f * k < 7000)
        mix += pan(w * a * .105 * on(T2, .008) * np.exp(-s / .85), p + 60 * d)
# 6. Quiet glass notes sweep across with the letters of the name
for i, f in enumerate((587.33, 739.99, 880, 1174.66, 1479.98, 1760)):
    x = .16 + .68 * i / 5; at = (CLOSE + 9 * x + 3) / 30; s = since(at)
    mix += pan(sum(a * np.sin(2 * np.pi * f * k * s) * np.exp(-s / d) for k, a, d in ((1, 1, .55), (2.76, .22, .18), (5.4, .07, .08))) * on(at, .004) * .05, 2 * x - 1)

# 7. Large room, gentle limiting, fade
m = int(SR * 2); ir = rng.standard_normal((2, m)) * np.exp(-np.arange(m) / SR / .42); ir = filt(ir, [160, 5500], 'band'); ir /= np.sqrt((ir ** 2).sum(1, keepdims=True))
mix = filt(mix, 32, 'high') + .20 * np.stack([fftconvolve(mix[c], ir[c])[:n] for c in (0, 1)])
mix = np.tanh(mix / np.abs(mix).max() * 1.7); mix *= (1 - ease((t - LEN + 1.1) / 1.1)) * 10 ** (-3 / 20) / np.abs(mix).max()
if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as d:
        w = os.path.join(d, 's.wav'); wavfile.write(w, SR, (mix.T * 32767).astype(np.int16))
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', w, '-c:a', 'libvorbis', '-q:a', '6', sys.argv[1]], check=True)
