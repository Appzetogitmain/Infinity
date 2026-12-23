"""Creates the splash sound from scratch (no samples, no licence needed).
Usage: python sound.py <output .ogg file>   Needs numpy, scipy and ffmpeg."""
import os, subprocess, sys, tempfile
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, sosfilt

SR, LEN, DONE = 48000, 3.2, 1.45          # DONE: the moment the ribbon is complete (frame 44 of 30 fps)
n = int(SR * LEN); t = np.arange(n) / SR; rng = np.random.default_rng(7)
ease = lambda x: (lambda c: c * c * (3 - 2 * c))(np.clip(x, 0, 1))
pan = lambda s, p: np.stack([s * np.cos((p + 1) * np.pi / 4), s * np.sin((p + 1) * np.pi / 4)])

# 1. Air: soft filtered noise that rises and moves left to right with the ribbon
noise = rng.standard_normal(n); air = np.zeros(n); centres = np.geomspace(350, 2600, 9); pos = ease(t / DONE) * 8
for i, c in enumerate(centres):
    band = sosfilt(butter(2, [c / 1.35, c * 1.35], 'band', fs=SR, output='sos'), noise)
    air += band / band.std() * np.exp(-((pos - i) / 1.1) ** 2)
air *= ease(t / .7) * (1 - ease((t - DONE + .25) / .55))
mix = pan(air * .05, -.6 + 1.2 * ease(t / DONE))

# 2. Warm low swell that resolves when the ribbon closes
for f, g in ((73.42, .5), (146.83, 1), (220, .6), (293.66, .3)):
    for side, d in ((-.7, -.35), (.7, .35)):
        mix += pan(np.sin(2 * np.pi * (f + d) * t) * g * .055 * ease(t / 1.3) * np.exp(-np.maximum(t - DONE, 0) / .65), side)

# 3. Glass chime on completion, then two quiet notes as the name appears
def bell(f, at, gain, p, decay):
    u = np.maximum(t - at, 0); s = np.zeros(n)
    for r, a, k in ((1, 1, 1), (2.0, .35, .7), (3.01, .14, .45), (5.4, .05, .22)):
        s += a * np.sin(2 * np.pi * f * r * u) * np.exp(-u / (decay * k))
    return pan(s * (1 - np.exp(-u / .006)) * gain, p)
for a in ((587.33, DONE, .15, -.15, .75), (880, DONE + .02, .09, .25, .65), (1174.66, DONE + .2205, .06, -.35, .6), (1479.98, DONE + .42, .045, .4, .6)):
    mix += bell(*a)

# 4. Small bright room, gentle fade, safe level
m = int(SR * 1.1); ir = rng.standard_normal((2, m)) * np.exp(-np.arange(m) / SR / .28); ir = sosfilt(butter(2, [250, 5200], 'band', fs=SR, output='sos'), ir); ir /= np.sqrt((ir ** 2).sum(1, keepdims=True))
mix = mix + .28 * np.stack([fftconvolve(mix[c], ir[c])[:n] for c in (0, 1)])
mix *= 1 - ease((t - LEN + .7) / .7); mix *= 10 ** (-5 / 20) / np.abs(mix).max()
with tempfile.TemporaryDirectory() as d:
    w = os.path.join(d, 's.wav'); wavfile.write(w, SR, (mix.T * 32767).astype(np.int16))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', w, '-c:a', 'libvorbis', '-q:a', '5', sys.argv[1]], check=True)
