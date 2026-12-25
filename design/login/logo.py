"""Pictures of the logo on the login page: the ribbon flows around the infinity path until it is the
whole sign; later a soft light keeps flowing through it.
python logo.py <logo.png> <logo.json> <images folder>. logo.json comes from design/splash/trace.py."""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image

LOGO, GRID, OUT = sys.argv[1], sys.argv[2], Path(sys.argv[3])
S = 384
BOX = (178, 275, 1085, 1038)  # the logo in logo.png
K = S / (BOX[2] - BOX[0]); H = round((BOX[3] - BOX[1]) * K)

# White paper becomes transparent.
def load(k):
    im = np.asarray(Image.open(LOGO).convert('RGB').crop(BOX).resize((S * k, H * k), Image.LANCZOS)).astype(float) / 255
    a = np.clip((1 - im.min(2) - .02) / .98, 0, 1)
    return np.where(a[..., None] > 0, (im - (1 - a[..., None])) / np.maximum(a[..., None], 1e-3), 0).clip(0, 1), a
rgb, a = load(1)

pts = (np.array(json.load(open(GRID))['grid']) - BOX[:2]) * K; n = len(pts)
rows = a.max(1) > .1; low = int(pts[..., 1].max()); split = next(y for y in range(low - 6, H) if not rows[y]) + 1  # sign above, name below
def picture(c, alpha): return Image.fromarray((np.dstack([c, alpha]).clip(0, 1) * 255).round().astype('uint8'))
big, ba = load(2)  # sharp at the size of the splash too
picture(big[:split * 2], ba[:split * 2]).save(OUT / 'infinity-sign.webp', quality=94, alpha_quality=100, method=6)
picture(big[split * 2:], ba[split * 2:]).save(OUT / 'infinity-name.webp', quality=94, alpha_quality=100, method=6)

# For each pixel of the sign: how far along the ribbon (step) and how far from its middle (side).
A, C = a[:split], rgb[:split]; ys, xs = np.nonzero(A > 0); P = np.c_[xs, ys]; flat = pts[:, ::2].reshape(-1, 2); cols = pts[:, ::2].shape[1]; row = np.zeros(len(P), int)
for i in range(0, len(P), 4000): row[i:i+4000] = ((P[i:i+4000, None] - flat[None])**2).sum(2).argmin(1) // cols
mid = pts.mean(1); edge = (pts[:, -1] - pts[:, 0]) / 2; along = np.gradient(mid, axis=0)
step = np.zeros(A.shape); side = np.zeros(A.shape)
off = P - mid[row]; step[ys, xs] = row + ((off * along[row]).sum(1) / (along[row]**2).sum(1)).clip(-1, 1); side[ys, xs] = abs((off * edge[row]).sum(1) / (edge[row]**2).sum(1))
ROUND = n + 26  # once around, with the piece that is hidden behind the crossing

smooth = lambda t: (lambda q: q * q * q * (q * (6 * q - 15) + 10))(np.clip(t, 0, 1))
def flow(t):  # t: 0 to 1
    head = 2.12 * ROUND * (np.sin(np.clip(t, 0, 1) * np.pi / 2)**1.25); long = ROUND * (.28 + 1.9 * smooth((t - .12) / .88)); full = smooth((t - .55) / .45)
    behind = np.mod(head - step, ROUND); fade = lambda d: np.clip((1 - d / long) / .55, 0, 1)
    soft = np.clip(behind / 14, 0, 1); alpha = fade(ROUND) * (1 - soft) + fade(behind) * soft
    alpha = np.where((head < ROUND) & (step > head), 0, alpha)
    wide = np.sqrt(np.clip(1 - behind / long, 0, 1)); wide = wide * (1 - full) + full * 1.6
    alpha = alpha * np.clip((wide - side) * 6 + .5, 0, 1)
    light = np.exp(-((behind - 26) / 24)**2) * soft * .42 * (1 - smooth((t - .72) / .28)); return C * (1 - light[..., None]) + light[..., None], A * alpha

N = 125; frames = [picture(*flow(i / (N - 1))) for i in range(N)]; frames[-1] = picture(C, A)
frames[0].save(OUT / 'infinity-flow.webp', save_all=True, append_images=frames[1:], duration=20, loop=1, quality=80, alpha_quality=88, method=3)
M = 120; white = np.ones(C.shape); lights = [picture(white, A * .5 * np.exp(-((step - (-70 + (n + 140) * min(1, i / 84))) / 26)**2)) for i in range(M)]
lights[0].save(OUT / 'infinity-light.webp', save_all=True, append_images=lights[1:], duration=33, loop=0, quality=70, alpha_quality=80, method=3)
print('sign', split, 'of', H, [f'{f.name} {f.stat().st_size // 1024} KB' for f in OUT.glob('infinity-*')])
if len(sys.argv) > 4:
    sheet = Image.new('RGB', (5 * 260, 3 * 170), '#55b9a5')
    for i in range(15): p = frames[min(N - 1, 4 + i * 8)].resize((250, round(250 * split / S))); sheet.paste(p, (i % 5 * 260, i // 5 * 170), p)
    sheet.save(sys.argv[4])
