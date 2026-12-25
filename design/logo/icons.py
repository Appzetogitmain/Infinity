"""App icons of the three apps, each from its whole logo with the words.

Run from the project folder: python design/logo/icons.py
Needs numpy and opencv-python.
"""
import os
import cv2
import numpy as np

# app folder: (logo, iOS project, Play Store icon)
APPS = {
    'customer-app': ('infinity-logo.png', 'InfinityCustomer', 'play-store-icon-512.png'),
    'driver-app': ('infinity-captain-logo.png', 'InfinityDriver', 'play-store-icon-driver-512.png'),
    'vendor-app': ('infinity-vendor-logo.png', 'InfinityVendor', 'play-store-icon-vendor-512.png'),
}


def cut_out(name):
    """The logo without its white paper (premultiplied), and the smallest circle around it."""
    logo = cv2.imread(f'design/logo/{name}').astype(np.float32)
    far = 254 - logo.min(axis=2)  # 0 on the white paper
    solid = cv2.erode((far > 100).astype(np.uint8), np.ones((5, 5), np.uint8))
    # Every edge pixel takes the colour of the nearest solid one; its alpha is how much of that colour it holds.
    _, label = cv2.distanceTransformWithLabels(1 - solid, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    ys, xs = np.nonzero(solid)
    nearest = np.zeros((label.max() + 1, 3), np.float32)
    nearest[label[ys, xs]] = logo[ys, xs]
    ink = nearest[label]
    alpha = np.clip(((254 - logo) * (254 - ink)).sum(2) / ((254 - ink) ** 2).sum(2), 0, 1)
    alpha = np.clip((alpha - .04) / .92, 0, 1)
    alpha[solid > 0] = 1
    art = np.dstack([ink * alpha[..., None], alpha * 255])  # premultiplied

    pts = np.argwhere(alpha > .5)[:, ::-1].astype(np.float32)
    centre, radius = cv2.minEnclosingCircle(cv2.convexHull(pts))
    return art, centre, radius


def place(logo, size, share):
    """The logo in the middle, inside a circle that is `share` of the canvas wide."""
    art, (cx, cy) = logo
    big = size * 4
    s = big * share / 2 / RADIUS
    m = np.float32([[s, 0, big / 2 - cx * s], [0, s, big / 2 - cy * s]])
    out = cv2.warpAffine(art, m, (big, big), flags=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
    return np.clip(out, 0, 255)


def small(img, size):
    return cv2.resize(img, (size, size), interpolation=cv2.INTER_AREA)


def straight(p):
    a = np.maximum(p[..., 3:], 1e-3) / 255
    return np.dstack([np.clip(p[..., :3] / a, 0, 255), p[..., 3]]).round().astype(np.uint8)


def on_white(logo, size, share, shape=None):
    p = place(logo, size, share)
    rgb = p[..., :3] + 255 - p[..., 3:]
    if shape is None:
        return small(rgb, size).round().astype(np.uint8)
    n = size * 4
    mask = np.zeros((n, n), np.uint8)
    if shape == 'circle':
        cv2.circle(mask, (n // 2, n // 2), int(n * .46), 255, -1)
    else:
        a, b, r = int(n * .06), int(n * .94), int(n * .19)
        cv2.rectangle(mask, (a + r, a), (b - r, b), 255, -1)
        cv2.rectangle(mask, (a, a + r), (b, b - r), 255, -1)
        for x in (a + r, b - r):
            for y in (a + r, b - r):
                cv2.circle(mask, (x, y), r, 255, -1)
    return straight(small(np.dstack([rgb * (mask[..., None] / 255), mask]).astype(np.float32), size))


logos = {app: cut_out(names[0]) for app, names in APPS.items()}
RADIUS = max(radius for _, _, radius in logos.values())  # one scale, so the symbol is the same size in every app

for app, (_, ios, store) in APPS.items():
    logo = logos[app][:2]
    for density, k in dict(mdpi=1, hdpi=1.5, xhdpi=2, xxhdpi=3, xxxhdpi=4).items():
        folder = f'apps/{app}/android/app/src/main/res/mipmap-{density}'
        full, old = int(108 * k), int(48 * k)
        # 66 of 108 is the part that no phone cuts off.
        cv2.imwrite(f'{folder}/ic_launcher_foreground.png', straight(small(place(logo, full, 66 / 108), full)))
        cv2.imwrite(f'{folder}/ic_launcher.png', on_white(logo, old, .84, 'square'))
        cv2.imwrite(f'{folder}/ic_launcher_round.png', on_white(logo, old, .82, 'circle'))
    cv2.imwrite(f'design/logo/{store}', on_white(logo, 512, .9))
    folder = f'apps/{app}/ios/{ios}/Images.xcassets/AppIcon.appiconset'
    assert os.path.isdir(folder), folder
    cv2.imwrite(f'{folder}/icon-1024.png', on_white(logo, 1024, .9))
