"""Night city artwork of the Driver app.
Usage: python art.py <images folder of the driver app>"""
import random, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

OUT = Path(sys.argv[1])
rgb = lambda h: tuple(int(h[i:i+2], 16) for i in (1, 3, 5))

def gradient(w, h, stops, glows=()):
    """Vertical gradient with soft lights: (x, y, radius, colour, strength), all as a share of the size."""
    y = np.linspace(0, 1, h); c = np.array([rgb(s[1]) for s in stops], float); p = [s[0] for s in stops]
    img = np.repeat(np.stack([np.interp(y, p, c[:, i]) for i in range(3)], 1)[:, None], w, 1)
    yy, xx = np.mgrid[:h, :w]
    for gx, gy, r, colour, s in glows:
        g = np.exp(-(((xx - gx*w)**2 + (yy - gy*h)**2) / (r*w)**2)) * s
        img += (np.array(rgb(colour)) - img) * g[..., None]
    img += np.random.default_rng(1).normal(0, .8, img.shape)           # stops banding
    return Image.fromarray(np.clip(img, 0, 255).astype('uint8'))

def skyline(name, body, lights, seed, low, high, chance):
    """A row of buildings whose ends meet, so it can scroll for ever. 400 x 130 dp at 3x."""
    r = random.Random(seed); s = 2; W, H = 1200*s, 390*s
    im = Image.new('RGBA', (W, H)); d = ImageDraw.Draw(im); x = 0
    while x < W:
        w = min(r.randint(75, 150)*s, W - x)
        if W - x - w < 60*s: w = W - x
        h = r.randint(low, high)*s; top = H - h
        d.rectangle((x, top, x+w-1, H), body)
        kind = r.random()
        if kind < .22: d.rectangle((x+w*.3, top-22*s, x+w*.7, top), body)
        elif kind < .42: d.rectangle((x+w*.5-2*s, top-46*s, x+w*.5+2*s, top), body); d.ellipse((x+w*.5-4*s, top-52*s, x+w*.5+4*s, top-44*s), '#FF5A6E')
        elif kind < .55: d.polygon([(x, top), (x+w-1, top), (x+w-1, top-26*s)], body)
        for wx in range(x+14*s, x+w-20*s, 22*s):
            for wy in range(top+16*s, H, 26*s):
                if r.random() < chance: d.rounded_rectangle((wx, wy, wx+9*s, wy+13*s), 2*s, r.choice(lights))
        x += w
    im.resize((W//s, H//s), Image.LANCZOS).quantize(48, method=Image.Quantize.FASTOCTREE).save(OUT / name, optimize=True)

skyline('city-back.png', '#4A3812', ['#8A6A22', '#A37C26'], 4, 150, 300, .45)
skyline('city-front.png', '#1D1A13', ['#FFD76A', '#FFC23D', '#FFE9B0', '#3A3322', '#3A3322'], 11, 70, 190, .42)
gradient(720, 1500, [(0, '#14130F'), (.3, '#2B2414'), (.65, '#8A5E10'), (1, '#B87A0C')], [(.9, .1, .45, '#FFC21A', .22)]).save(OUT / 'night.jpg', quality=88)

# Beam of the headlights, and a soft round light
h, w = 150, 420; yy, xx = np.mgrid[:h, :w]; f = xx / w
a = np.exp(-((yy - 40 - f*52) / (9 + f*52))**2 * 1.6) * (1 - f)**1.3 * .8
beam = np.dstack([np.full((h, w), 255), np.full((h, w), 232), np.full((h, w), 170), a*255]).astype('uint8'); Image.fromarray(beam, 'RGBA').save(OUT / 'beam.png', optimize=True)

def icon(name, draw):
    """White line icon, 96 px like the others."""
    im = Image.new('L', (384, 384)); draw(ImageDraw.Draw(im)); a = im.resize((96, 96), Image.LANCZOS)
    out = Image.new('RGBA', (96, 96), (0, 0, 0, 0)); out.putalpha(a); out.save(OUT / name, optimize=True)
def wallet(d):
    d.rounded_rectangle((48, 96, 336, 304), 44, outline=255, width=28); d.line((60, 160, 324, 160), 255, 24); d.rounded_rectangle((232, 206, 290, 250), 20, 255)
def camera(d):
    d.rounded_rectangle((40, 112, 344, 312), 48, outline=255, width=28); d.ellipse((134, 152, 250, 268), outline=255, width=26); d.rounded_rectangle((136, 68, 248, 124), 24, 255)
def car(d):
    d.rounded_rectangle((44, 176, 340, 286), 40, outline=255, width=28); d.line((88, 184, 128, 100, 256, 100, 296, 184), 255, 28, joint='curve')
    [d.ellipse((x-14, 217, x+14, 245), 255) for x in (110, 274)]; [d.line((x, 280, x, 322), 255, 32) for x in (88, 296)]
def calendar(d):
    d.rounded_rectangle((56, 80, 328, 324), 44, outline=255, width=28); d.line((64, 164, 320, 164), 255, 24); [d.line((x, 48, x, 104), 255, 28) for x in (128, 256)]
for n, f in dict(wallet=wallet, camera=camera, car=car, calendar=calendar).items(): icon(n + '.png', f)
