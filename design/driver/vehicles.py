"""Splits vehicles.png into bodies and wheels, so the app can make them drive.
Usage: python vehicles.py <images folder of the app>
Writes for cab, bike and auto: <name>.webp (complete, with shadow), <name>-body.webp and <name>-wheel.webp.
cab-outline.png is the shape of the white cab, which cannot be told from the white page by colour (made with rembg).
Needs numpy, opencv-python and pillow."""
import sys
from pathlib import Path
import cv2
import numpy as np
from PIL import Image

OUT = Path(sys.argv[1]); HERE = Path(__file__).parent; UP = 2
src = cv2.imread(str(HERE / 'vehicles.png'))
big = cv2.resize(src, None, fx=UP, fy=UP, interpolation=cv2.INTER_LANCZOS4)

# x range in the picture, width in the app, and the wheels: middle and radius of the part that turns.
VEHICLES = {
    'bike': dict(x=(14, 610), width=840, wheels=[(137.3, 489.8, 57), (508.6, 492, 57)]),
    'auto': dict(x=(618, 1240), width=840, wheels=[(731.7, 524.2, 32), (1169.8, 522, 32)]),
    'cab': dict(x=(1270, 2160), width=960, wheels=[(1466, 506.7, 49.5), (1997.6, 507, 49.5)]),
}
# Parts in front of a wheel. Points as in a view of 560 x 560 around it: (view middle x, y, half size), shapes.
FRONT = {
    ('bike', 0): ((137, 490, 107), [[(148, 206), (172, 198), (215, 212), (560, 288), (560, 368), (440, 348), (345, 338), (180, 292), (152, 252)],
        [(383, 12), (415, 22), (345, 180), (325, 222), (293, 222), (330, 120)], [(296, 212), (335, 176), (400, 178), (450, 222), (515, 145), (560, 130), (560, 300), (300, 236)],
        [(330, 338), (560, 366), (560, 388), (330, 364)]]),
    ('bike', 1): ((509, 492, 110), [[(175, 40), (207, 40), (238, 130), (302, 262), (302, 300), (262, 300), (225, 235), (160, 100)],
        [(60, 330), (60, 160), (150, 40), (420, 40), (300, 92), (252, 141), (180, 118), (120, 170), (80, 300)], [(162, 215), (205, 203), (248, 262), (238, 288), (172, 290)], [(118, 120), (165, 120), (196, 214), (166, 226)]]),
    ('auto', 1): ((1168, 520, 72), [[(180, 60), (243, 60), (300, 235), (330, 270), (326, 312), (292, 324), (256, 312), (232, 250)], [(60, 225), (165, 262), (232, 225), (262, 262), (262, 305), (180, 298), (60, 250)]]),
}

def alpha_of(name, x0, x1):
    part = big[:, x0 * UP:x1 * UP]
    if name == 'cab':  # white on white: the outline is a file
        a = cv2.imread(str(HERE / 'cab-outline.png'), 0).astype(float)
        a = np.clip((a - 70) / 130, 0, 1)
    else:  # everything that is not the white page, also inside the wheels and doors
        low = part.min(axis=2).astype(float); sat = part.max(axis=2) - low
        page = ((low > 205) & (sat < 14)).astype(np.uint8)
        n, lab, st, _ = cv2.connectedComponentsWithStats(page, connectivity=4); keep = np.zeros(n, bool)
        for i in range(1, n):
            ys, xs = st[i, 1] / UP, st[i, 0] / UP + x0; w, h = st[i, 2] / UP, st[i, 3] / UP; cx, cy = xs + w / 2, ys + h / 2
            lamp = (name == 'bike' and cx > 455 and cy < 380) or (name == 'auto' and cx > 1062 and cy < 350)      # lamp and windscreen are white too
            rim = name == 'auto' and cy > 480 and any((cx - a) ** 2 + (cy - b) ** 2 < 34 ** 2 for a, b, _ in VEHICLES['auto']['wheels']) and w < 70
            keep[i] = st[i, 4] > 40 and not lamp and not rim
        hole = keep[lab].astype(np.uint8); near = cv2.dilate(hole, np.ones((5, 5)))
        a = 1 - hole.astype(float); edge = (near == 1) & (hole == 0); a[edge] = np.clip((225 - low[edge]) / 150, 0, 1)
    # the shadow on the road is not part of the vehicle
    yy = np.arange(part.shape[0]) / UP; a[yy > 579] = 0
    grey = (part.max(axis=2) - part.min(axis=2) < 14) & (part.min(axis=2) > 62); xx = np.arange(part.shape[1]) / UP + x0
    wheels = VEHICLES[name]['wheels']; tyre = {'bike': 88, 'auto': 57, 'cab': 73}[name]
    under = np.ones(a.shape, bool)
    for cx, cy, _ in wheels: under &= (xx[None] - cx) ** 2 + (yy[:, None] - cy) ** 2 > tyre ** 2
    a[under & grey & (yy[:, None] > 556)] = 0
    a[under & (yy[:, None] > {'bike': 535, 'auto': 545, 'cab': 536}[name])] = 0
    m = (a > .3).astype(np.uint8); n, lab, st, _ = cv2.connectedComponentsWithStats(m); a[lab != 1 + np.argmax(st[1:, 4])] *= (m == 0)[lab != 1 + np.argmax(st[1:, 4])]
    return part, cv2.GaussianBlur(a, (0, 0), .7)

def turned(img, c, deg):
    return cv2.warpAffine(img, cv2.getRotationMatrix2D(c, deg, 1), img.shape[1::-1], flags=cv2.INTER_LINEAR)

def rotor(name):
    """A complete wheel, 240 px, made of the parts that nothing covers."""
    cx, cy, r = VEHICLES[name]['wheels'][1 if name == 'bike' else 0]; size = 240; c = (size / 2 - .5,) * 2; k = r * UP / (size / 2)
    M = np.float32([[k, 0, cx * UP - c[0] * k], [0, k, cy * UP - c[1] * k]])
    w = cv2.warpAffine(big, M, (size, size), flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP).astype(np.float32)
    yy, xx = np.mgrid[:size, :size] - c[0]; rad = np.hypot(xx, yy) / (size / 2)
    a = np.ones((size, size), np.float32)
    if name == 'bike':
        low = w.min(axis=2); a = np.clip((236 - low) / 90, 0, 1); a[rad < .64] = 1  # see through between the spokes; the brake disc is solid
        w = np.minimum(w, 200 + 55 * (rad < .64)[..., None]); rgba = np.dstack([w, a * 255]); out = np.zeros_like(rgba); ang = np.degrees(np.arctan2(yy, xx)); total = np.zeros((size, size, 1), np.float32)
        for i in range(6):  # the clean sector around one spoke, six times
            d = np.clip((33 - abs(ang - 31)) / 5, 0, 1).astype(np.float32); q = turned(np.dstack([rgba * d[..., None], d]), c, i * 60); out += q[..., :4]; total += q[..., 4:]
        w, a = np.split(out / np.maximum(total, .01), [3], 2); a = a[..., 0] / 255
        hub = np.clip((.20 - rad) / .03, 0, 1)[..., None]; w = w * (1 - hub) + (38 + 90 * (rad < .07)[..., None]) * hub; a = np.maximum(a, hub[..., 0])
    if name == 'auto':  # the plain steel rim would not look as if it turns, so it gets holes like a real one
        for i in range(8):
            t = i / 8 * 2 * np.pi; cv2.circle(w, (int(c[0] + np.cos(t) * 66), int(c[1] + np.sin(t) * 66)), 9, (42, 42, 42), -1, cv2.LINE_AA)
    blur = [turned(np.dstack([w * a[..., None], a]), c, d) for d in np.linspace(-3, 3, 7)]; q = np.mean(blur, 0)  # speed
    a = q[..., 3]; w = q[..., :3] / np.maximum(a, .01)[..., None]; a = a * np.clip((1 - rad) * size / 2 / 1.5, 0, 1)
    return np.dstack([w, a * 255]).clip(0, 255).astype(np.uint8)

for name, v in VEHICLES.items():
    x0, x1 = v['x']; part, a = alpha_of(name, x0, x1); yy, xx = np.mgrid[:a.shape[0], :a.shape[1]] / UP; xx = xx + x0; body = a.copy(); wheel = rotor(name)
    for i, (cx, cy, r) in enumerate(v['wheels']):
        hole = np.clip((r - 1 - np.hypot(xx - cx, yy - cy)) * UP / 1.5, 0, 1)
        if (name, i) in FRONT:
            (vx, vy, q), shapes = FRONT[name, i]; m = np.zeros(a.shape, np.uint8)
            for s in shapes: cv2.fillPoly(m, [np.int32([((vx - q + px * q / 280 - x0) * UP, (vy - q + py * q / 280) * UP) for px, py in s])], 255)
            hole *= 1 - cv2.GaussianBlur(m, (0, 0), 1) / 255.
        body *= 1 - hole
    ys, xs = np.where(a > .5); X0, X1, Y0, Y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1; k = v['width'] / (X1 - X0); size = (v['width'], round((Y1 - Y0) * k))
    def layer(alpha):  # colours are multiplied by the alpha while the size changes, so no white line stays at the edge
        q = np.dstack([part * alpha[..., None], alpha])[Y0:Y1, X0:X1].astype(np.float32); q = cv2.resize(q, size, interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_CUBIC)
        return np.dstack([(q[..., :3] / np.maximum(q[..., 3:], .02)).clip(0, 255), q[..., 3].clip(0, 1) * 255]).astype(np.uint8)
    def pil(q): return Image.fromarray(cv2.cvtColor(q, cv2.COLOR_BGRA2RGBA))
    b = pil(layer(body)); w = pil(wheel); b.save(OUT / f'{name}-body.webp', quality=90, method=6); w.save(OUT / f'{name}-wheel.webp', quality=90, method=6)
    full = Image.new('RGBA', (size[0], round(size[1] * 1.05))); shade = np.zeros((full.height, full.width), np.float32)
    gy, gx = np.mgrid[:full.height, :full.width]; shade = np.exp(-((gy - size[1] * .985) / (size[1] * .022)) ** 2) * np.clip((.5 - abs(gx / size[0] - .5)) / .12, 0, 1) * 120
    full.putalpha(Image.fromarray(shade.astype(np.uint8))); places = []
    for cx, cy, r in v['wheels']:
        px, py, pr = ((cx - x0) * UP - X0) * k, (cy * UP - Y0) * k, r * UP * k; full.alpha_composite(w.resize((round(pr * 2),) * 2, Image.LANCZOS), (round(px - pr), round(py - pr))); places.append([round(float(q), 4) for q in (px / size[0], py / size[1], pr / size[0])])
    full.alpha_composite(b); full.save(OUT / f'{name}.webp', quality=90, method=6); print(name, size, 'full', full.size, 'wheels (x, y, radius)', places)
