"""Night city artwork of the Driver app.
Usage: python art.py <images folder of the driver app> <folder with the Fluent 3D icons> [preview.png]"""
import random, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.interpolate import griddata
from scipy.ndimage import binary_dilation, gaussian_filter

OUT, ICONS = Path(sys.argv[1]), Path(sys.argv[2])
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
gradient(1080, 620, [(0, '#14130F'), (1, '#2E2716')], [(1, .1, .42, '#FFC21A', .42), (0, 1, .4, '#C98309', .22)]).save(OUT / 'header.jpg', quality=88)

def rupee(im):
    """The money bag of the icon set shows a dollar. Cover it with the colours around it and write a rupee."""
    a = np.asarray(im).astype(float); yy, xx = np.mgrid[:im.height, :im.width]
    dark = (a[..., 0] < 185) & (a[..., 3] > 200) & (yy > 95) & (yy < 228) & (abs(xx - 128) < 42)
    dark = binary_dilation(dark, iterations=5); ring = binary_dilation(dark, iterations=5) & ~dark
    for i in range(3):
        c = a[..., i]; c[dark] = griddata(np.argwhere(ring), c[ring], np.argwhere(dark), 'linear', fill_value=c[ring].mean())
        a[..., i] = np.where(dark, gaussian_filter(c, 4), c)
    out = Image.fromarray(a.clip(0, 255).astype('uint8'), 'RGBA')
    ImageDraw.Draw(out).text((128, 166), '\u20b9', '#7A4650', ImageFont.truetype('seguisb.ttf', 118), anchor='mm', stroke_width=2, stroke_fill='#7A4650')
    return out

# The icons drive to the left. Ours drive to the right.
for icon, name, flip in [('taxi', 'cab', 1), ('motorcycle', 'bike', 1), ('auto_rickshaw', 'auto', 1), ('hourglass_not_done', 'hourglass', 0), ('money_bag', 'money', 0),
                         ('world_map', 'map', 0), ('shield', 'shield', 0)]:
    im = Image.open(ICONS / f'{icon}_3d.png').convert('RGBA')
    if flip: im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT).crop(im.transpose(Image.Transpose.FLIP_LEFT_RIGHT).getbbox())
    if name == 'money': im = rupee(im)
    im.save(OUT / f'{name}.png', optimize=True)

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

if len(sys.argv) > 3:
    p = Image.open(OUT / 'night.jpg').resize((720, 1500)).crop((0, 0, 720, 900)).convert('RGBA'); p2 = Image.new('RGBA', (1500, 900), '#345')
    for n, y in (('city-back.png', 330), ('city-front.png', 390)):
        c = Image.open(OUT / n).convert('RGBA'); p.alpha_composite(c, (0, y)) if c.width <= 720 else p.alpha_composite(c.crop((0, 0, 720, c.height)), (0, y))
    p.paste('#211F19', (0, 780, 720, 900)); x = 20
    for n in ('cab', 'bike', 'auto'): c = Image.open(OUT / f'{n}.png').convert('RGBA'); p.alpha_composite(c, (x, 800-c.height)); x += 235
    p2.paste(p, (0, 0)); p2.paste(Image.open(OUT / 'header.jpg').resize((700, 402)), (760, 0)); b = Image.open(OUT / 'beam.png'); p2.alpha_composite(b, (760, 430))
    for j, n in enumerate(('wallet', 'camera', 'car', 'calendar')): c = Image.open(OUT / f'{n}.png'); p2.alpha_composite(c, (760 + j*120, 640))
    p2.convert('RGB').save(sys.argv[3])
