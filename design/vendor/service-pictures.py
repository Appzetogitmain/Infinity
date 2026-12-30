"""Cuts the service pictures of the Vendor app from the home cards of the Customer app.

Run from the project folder: python3 design/vendor/service-pictures.py
Each service gets a tile (sign-up) and a wide picture (My services) with room for words on its left.
"""
from pathlib import Path
from PIL import Image, ImageFilter

SOURCE = Path('apps/customer-app/src/images')
TARGET = Path('apps/vendor-app/src/assets/services')
# service: (file, middle of the object from the top, width of the tile) as parts of the picture
CARDS = {
    'restaurant': ('food', 0.37, 0.86), 'seller': ('grocery', 0.385, 0.86), 'home-services': ('home-services', 0.40, 0.86),
    'repairs': ('repairs', 0.40, 0.86), 'healthcare': ('healthcare', 0.40, 0.86), 'fitness': ('fitness', 0.38, 0.86),
    'pet-care': ('pet-care', 0.41, 0.86), 'warehousing': ('warehousing', 0.43, 0.92), 'b2b': ('b2b', 0.36, 0.86),
    'beauty': ('beauty', 0.38, 0.86), 'laundry': ('laundry', 0.38, 0.86),
}


def tile(card, middle, part):
    w, h = card.size
    width, height = part * w, part * w / 1.5
    left, top = (w - width) / 2, max(8, middle * h - height / 2)
    return card.resize((480, 320), Image.LANCZOS, (left, top, left + width, top + height))


def wide(card, middle, part):
    """The object stands on the right. The colours at the left edge of the card run on under the words."""
    w, h = card.size
    height = (0.68 if part < 0.9 else 0.76) * h
    top, start, end = max(8, middle * h - height / 2 + 0.02 * h), 0.07 * w, (0.93 if part < 0.9 else 0.97) * w
    scale = 360 / height
    right = card.resize((round((end - start) * scale), 360), Image.LANCZOS, (start, top, end, top + height))
    picture = Image.new('RGB', (900, 360))
    room = 900 - right.width
    edge = right.crop((0, 0, 8, 360)).resize((1, 360), Image.BOX).filter(ImageFilter.GaussianBlur(6))
    picture.paste(edge.resize((900, 360)), (0, 0))
    fade = Image.linear_gradient('L').rotate(90).resize((60, 360))
    mask = Image.new('L', right.size, 255)
    mask.paste(fade, (0, 0))
    picture.paste(right, (room, 0), mask)
    return picture


TARGET.mkdir(parents=True, exist_ok=True)
for service, (file, middle, part) in CARDS.items():
    card = Image.open(SOURCE / f'{file}.jpg').convert('RGB')
    if file == 'b2b':  # a pale smudge is left at the top of this one: the clean strip under it covers it, left of the cart
        mask = Image.new('L', (130, 70), 0)
        mask.paste(255, (12, 12, 118, 58))
        card.paste(card.crop((10, 115, 140, 185)), (10, 45), mask.filter(ImageFilter.GaussianBlur(6)))
    tile(card, middle, part).save(TARGET / f'{service}.webp', quality=86)
    wide(card, middle, part).save(TARGET / f'{service}-wide.webp', quality=86)
