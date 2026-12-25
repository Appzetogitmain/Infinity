"""Driver splash: headlights drive along the infinity road and light it up, then the name appears.
Usage: python splash.py <assets folder of the driver app> [preview.png]"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
from scipy.interpolate import CubicSpline
from scipy.ndimage import distance_transform_edt, label
from scipy.spatial import cKDTree

OUT = Path(sys.argv[1]); LOGO = Path(__file__).parent.parent / 'logo/infinity-captain-logo.png'
SIZE, FPS, FRAMES = 720, 30, 75
NIGHT = np.array([20, 19, 15.])
DRIVE = (4, 44)                # frames in which the car goes round
NAME = 42                      # frame in which the name starts to rise

src = np.asarray(Image.open(LOGO).convert('RGB')).astype(float)
alpha = np.clip((250 - src.min(2)) / 215, 0, 1)
ink = np.clip((src - (1 - alpha[..., None]) * 255) / np.maximum(alpha, .02)[..., None], 0, 255)

def place(img, box, width, cx, cy):
    """Cut `box` out of the logo and put it on an empty square, `width` wide and centred on cx, cy."""
    cut = Image.fromarray(img.round().astype('uint8')).crop(box)
    h = round(width * cut.height / cut.width)
    out = Image.new(cut.mode, (SIZE, SIZE)); out.paste(cut.resize((width, h), Image.LANCZOS), (round(cx - width/2), round(cy - h/2)))
    return np.asarray(out).astype(float)

ROAD = (170, 267, 1085, 738); W = 500; k = W / (ROAD[2] - ROAD[0]); CY = 300
road_a = place(alpha*255, ROAD, W, SIZE/2, CY) / 255
road_c = place(ink, ROAD, W, SIZE/2, CY)
road_c = road_c + (255 - road_c) * .10 + np.array([10, 22, 30])       # a little brighter, for the dark background
to = lambda p: ((np.array(p) - [627.5, 502.5]) * k) + [SIZE/2, CY]

# Middle of the road, in driving order. Read from the logo.
points = to([(541,470),(470,425),(385,402),(300,425),(248,480),(233,550),(255,615),(305,663),(365,679),(430,662),(490,612),(560,540),
             (640,455),(715,385),(790,345),(870,333),(950,358),(1003,415),(1018,485),(1000,560),(940,630),(840,672),(740,650),(626,571)])
d = np.r_[0, np.cumsum(np.hypot(*np.diff(points, axis=0).T))]; path = CubicSpline(d / d[-1], points)
t = np.linspace(0, 1, 1500); line = path(t)
yy, xx = np.mgrid[:SIZE, :SIZE]; grid = np.dstack([xx, yy]).reshape(-1, 2)
at = t[cKDTree(line).query(grid)[1]].reshape(SIZE, SIZE)              # how far along the road each pixel lies
# At the crossing the bridge lies closer to the two cut ends than to its own middle. The gaps separate them there.
x0, y0 = to((470, 385)).astype(int); x1, y1 = to((700, 655)).astype(int); cx, cy = to((600, 497)).astype(int)
near = road_a[y0:y1, x0:x1]; pieces = label(near > .5)[0]
nearest = distance_transform_edt(pieces == 0, return_distances=False, return_indices=True)
bridge = pieces[tuple(nearest)] == pieces[tuple(nearest)][cy - y0, cx - x0]
span = (t > .35) & (t < .65)
own = t[span][cKDTree(line[span]).query(np.dstack([xx, yy])[y0:y1, x0:x1].reshape(-1, 2))[1]].reshape(near.shape)
at[y0:y1, x0:x1][bridge] = own[bridge]

# The tail of the y reaches down to the second line, so that line is removed from the first one.
only_name = alpha.copy(); only_name[1031:, :915] = 0
letters = lambda src_a, box, w, cy: place(src_a*255, box, w, SIZE/2, cy) / 255
name = letters(only_name, (178, 772, 1093, 1046), 400, 520); role = letters(alpha, (312, 1030, 912, 1108), 234, 612)
blur = lambda a, r: np.asarray(Image.fromarray(np.clip(a*255, 0, 255).astype('uint8')).filter(ImageFilter.GaussianBlur(r))) / 255.
road_glow = blur(road_a, 34)
edge = np.clip((SIZE/2 - np.maximum(abs(xx - SIZE/2), abs(yy - SIZE/2))) / 70, 0, 1)   # light never reaches the border
smooth = lambda x: np.clip(x, 0, 1)**2 * (3 - 2*np.clip(x, 0, 1))

def frame(i):
    p = (i - DRIVE[0]) / (DRIVE[1] - DRIVE[0]); head = -.05 + 1.15 * (p*.35 + smooth(p)*.65) if p > 0 else -.05
    img = np.tile(NIGHT, (SIZE, SIZE, 1)); done = smooth((i - DRIVE[1] + 6) / 14)
    # Unlit road, so the driver's way is already visible in the dark
    base = road_a * .10 * smooth(i / 8)
    img += (np.array([255, 214, 120]) - img) * base[..., None]
    lit = smooth((head - at) / .035)
    glow = blur(road_a * lit, 26) * (.55 + .30 * np.exp(-((i - DRIVE[1] - 3) / 5)**2)) * edge
    img += glow[..., None] * np.array([18, 70, 210])
    a = (road_a * lit)[..., None]; img = img * (1 - a) + road_c * a
    # Fresh light right behind the car
    hot = road_a * lit * np.exp(-np.maximum(head - at, 0) / .07) * (1 - done)
    img += (np.array([235, 248, 255]) - img) * (hot * .75)[..., None]
    if 0 < p and head < 1.04:
        h = np.clip(head, 0, 1); q = path(h); v = path(h, 1); v /= np.hypot(*v); n = np.array([-v[1], v[0]])
        fade = smooth(p / .06) * smooth((1.04 - head) / .06)
        dx, dy = xx - q[0], yy - q[1]; f = dx*v[0] + dy*v[1]
        for side in (-11, 11):
            s = dx*n[0] + dy*n[1] - side
            cone = np.exp(-(s / (5 + np.maximum(f, 0)*.30))**2) * np.exp(-np.maximum(f, 0) / 62) * (f > -2)
            lamp = np.exp(-(s**2 + f**2) / 40)
            img += ((cone*.55*edge + lamp) * fade)[..., None] * np.array([255, 236, 190])
    # One gleam runs over the finished road
    g = (xx + yy*.6) - (150 + (i - DRIVE[1] - 2) * 48); gleam = road_a * np.exp(-(g/34)**2) * (i > DRIVE[1])
    img += (255 - img) * (gleam * .55)[..., None]
    for mask, start, colour, up in ((name, NAME, [255, 255, 255], 26), (role, NAME + 7, [255, 194, 26], 18)):
        e = 1 - (1 - np.clip((i - start) / 15, 0, 1))**3
        m = np.roll(mask, round(up * (1 - e)), 0) * e; img = img * (1 - m[..., None]) + np.array(colour) * m[..., None]
    return Image.fromarray(np.clip(img, 0, 255).round().astype('uint8'))

frames = [frame(i) for i in range(FRAMES)]
OUT.mkdir(parents=True, exist_ok=True)
frames[0].save(OUT / 'splash.webp', save_all=True, append_images=frames[1:], duration=round(1000/FPS), loop=1, quality=86, method=4)
frames[-1].save(OUT / 'splash-still.png', optimize=True)
if len(sys.argv) > 2:
    sheet = Image.new('RGB', (4*400, 800))
    for j, i in enumerate((3, 14, 22, 32, 40, 46, 52, 74)): sheet.paste(frames[i].resize((400, 400)), (j % 4*400, j//4*400))
    sheet.save(sys.argv[2])
