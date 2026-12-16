"""Generate iOS launch images (apple-touch-startup-image) so the installed app opens on a dark
screen instead of a white flash. Run: python scripts/make_splash.py  (writes public/splash/)."""
import os
from PIL import Image, ImageDraw, ImageFont

OUT = 'public/splash'
BG = (9, 11, 10)
GOLD = (207, 170, 98)

# (css width, css height, pixel ratio) for iPhones in portrait.
DEVICES = [
    (375, 667, 2), (414, 896, 2), (375, 812, 3), (414, 896, 3), (390, 844, 3),
    (428, 926, 3), (393, 852, 3), (430, 932, 3), (402, 874, 3), (440, 956, 3),
]

def font(names, size):
    for n in names:
        try:
            return ImageFont.truetype(n, size)
        except OSError:
            pass
    return ImageFont.load_default()

def splash(w, h):
    img = Image.new('RGB', (w, h), BG)
    d = ImageDraw.Draw(img)
    cw = int(w * 0.2)
    ch = int(cw * 1.4)
    cx, cy = w // 2, int(h * 0.44)
    box = [cx - cw // 2, cy - ch // 2, cx + cw // 2, cy + ch // 2]
    d.rounded_rectangle(box, radius=int(cw * 0.1), fill=(247, 242, 232))
    inset = int(cw * 0.06)
    d.rounded_rectangle([box[0] + inset, box[1] + inset, box[2] - inset, box[3] - inset], radius=int(cw * 0.07), outline=(190, 150, 80), width=max(2, w // 300))
    f = font(['georgiab.ttf', 'georgia.ttf', 'times.ttf'], int(ch * 0.62))
    b = d.textbbox((0, 0), 'R', font=f)
    d.text((cx - (b[2] - b[0]) / 2 - b[0], cy - (b[3] - b[1]) / 2 - b[1] - ch * 0.03), 'R', font=f, fill=(176, 134, 62))
    tf = font(['georgia.ttf', 'times.ttf'], int(w * 0.075))
    text = 'R I V E R'
    b = d.textbbox((0, 0), text, font=tf)
    d.text((cx - (b[2] - b[0]) / 2 - b[0], box[3] + int(h * 0.04)), text, font=tf, fill=GOLD)
    return img.quantize(colors=48, dither=Image.Dither.NONE)

os.makedirs(OUT, exist_ok=True)
tags = []
for cw, chh, r in DEVICES:
    w, h = cw * r, chh * r
    name = f'splash-{w}x{h}.png'
    splash(w, h).save(os.path.join(OUT, name), optimize=True)
    tags.append(f'<link rel="apple-touch-startup-image" href="./splash/{name}" media="(device-width: {cw}px) and (device-height: {chh}px) and (-webkit-device-pixel-ratio: {r}) and (orientation: portrait)" />')
print('\n'.join(tags))
