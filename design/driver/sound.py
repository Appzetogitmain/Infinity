"""Sound of the driver splash: a car passes, then two soft bells when the road is lit.
Usage: python sound.py <splash.wav>"""
import sys, wave
import numpy as np
from scipy.signal import butter, sosfilt
R = 44100; N = int(3.4 * R); t = np.arange(N) / R; rng = np.random.default_rng(3)
band = lambda x, lo, hi: sosfilt(butter(2, (lo, hi), 'band', fs=R, output='sos'), x)
swell = np.exp(-((t - .95) / .38)**2)
whoosh = (band(rng.normal(size=N), 180, 700) * .9 + band(rng.normal(size=N), 700, 2600) * .35 * swell) * swell
f = 92 - 22 / (1 + np.exp(-(t - 1.0) * 9)); hum = np.sin(2*np.pi*np.cumsum(f)/R) * swell * .28
def bell(at, note, level):
    x = np.maximum(t - at, 0); return level * (t >= at) * np.minimum(x / .006, 1) * sum(a * np.sin(2*np.pi*note*m*x) * np.exp(-x*d) for m, a, d in ((1, 1, 2.6), (2, .35, 4.5), (3.01, .12, 8)))
out = whoosh * .55 + hum + bell(1.47, 659.26, .20) + bell(1.62, 987.77, .17)
out *= np.minimum(1, (3.4 - t) / .5); out = out / abs(out).max() * .5
with wave.open(sys.argv[1], 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(R); w.writeframes((out * 32767).astype('<i2').tobytes())
