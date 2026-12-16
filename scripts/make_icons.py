"""Generate RIVER app icons (PNG) with Pillow. Run: python scripts/make_icons.py"""
import math, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

OUT = sys.argv[1] if len(sys.argv) > 1 else 'public/icons'

def font(size):
    for name in ['georgiab.ttf', 'pala.ttf', 'georgia.ttf', 'times.ttf', 'DejaVuSerif-Bold.ttf']:
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()

def icon(size, maskable=False):
    S = size * 4  # supersample
    img = Image.new('RGB', (S, S), (9, 11, 10))
    d = ImageDraw.Draw(img)
    # radial felt glow
    glow = Image.new('L', (S, S), 0)
    gd = ImageDraw.Draw(glow)
    for r in range(int(S * 0.62), 0, -8):
        v = int(150 * (1 - r / (S * 0.62)) ** 1.4)
        gd.ellipse([S/2 - r, S*0.46 - r, S/2 + r, S*0.46 + r], fill=v)
    green = Image.new('RGB', (S, S), (22, 92, 62))
    img = Image.composite(green, img, glow)
    d = ImageDraw.Draw(img)
    pad = S * (0.2 if maskable else 0.1)
    # card
    cw, ch = (S - 2 * pad) * 0.62, (S - 2 * pad) * 0.86
    cx, cy = S / 2, S / 2
    box = [cx - cw / 2, cy - ch / 2, cx + cw / 2, cy + ch / 2]
    shadow = Image.new('L', (S, S), 0)
    ImageDraw.Draw(shadow).rounded_rectangle([box[0], box[1] + S*0.02, box[2], box[3] + S*0.03], radius=cw * 0.1, fill=180)
    shadow = shadow.filter(ImageFilter.GaussianBlur(S * 0.02))
    img = Image.composite(Image.new('RGB', (S, S), (0, 0, 0)), img, shadow)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle(box, radius=cw * 0.1, fill=(247, 242, 232))
    inset = cw * 0.06
    d.rounded_rectangle([box[0] + inset, box[1] + inset, box[2] - inset, box[3] - inset], radius=cw * 0.07, outline=(190, 150, 80), width=max(2, int(S * 0.006)))
    # gold "R"
    f = font(int(ch * 0.62))
    tw = d.textbbox((0, 0), 'R', font=f)
    w, h = tw[2] - tw[0], tw[3] - tw[1]
    d.text((cx - w / 2 - tw[0], cy - h / 2 - tw[1] - ch * 0.03), 'R', font=f, fill=(176, 134, 62))
    # spade pip
    sf = font(int(ch * 0.16))
    d.text((box[0] + inset * 2.2, box[1] + inset * 1.6), '♠', font=ImageFont.truetype('seguisym.ttf', int(ch * 0.14)) if True else sf, fill=(22, 24, 26))
    return img.resize((size, size), Image.LANCZOS)

for size, name, mask in [(192, 'icon-192.png', False), (512, 'icon-512.png', False), (512, 'icon-maskable-512.png', True), (180, 'apple-touch-icon.png', True)]:
    icon(size, mask).save(f'{OUT}/{name}')
    print('wrote', name)
