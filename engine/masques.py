#!/usr/bin/env python3
"""Masques et habillages image par image pour les transitions à logo de Raccord.

masques.py <script> <logo.png> <largeur> <hauteur> <ips> <durée> <dossier>
Écrit <dossier>/m_%04d.png (masque : blanc = plan B) et <dossier>/o_%04d.png (habillage RGBA).
"""
import math, os, sys
from PIL import Image, ImageFilter, ImageChops

script, logo_path, W, H, fps, duree, out = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), float(sys.argv[5]), float(sys.argv[6]), sys.argv[7]
os.makedirs(out, exist_ok=True)
n = max(2, round(duree * fps))

logo = Image.open(logo_path).convert('RGBA')
bbox = logo.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox() or (0, 0, logo.width, logo.height)
logo = logo.crop(bbox)
alpha = logo.getchannel('A')
lw, lh = logo.size

# Point d'ancrage du zoom : le pixel plein le plus proche du centre du logo.
small = alpha.resize((max(1, lw // 4), max(1, lh // 4)))
best, bd = (lw / 2, lh / 2), 1e18
cxl, cyl = small.width / 2, small.height / 2
px = small.load()
for y in range(small.height):
    for x in range(small.width):
        if px[x, y] > 230:
            d = (x - cxl) ** 2 + (y - cyl) ** 2
            if d < bd:
                bd, best = d, (x * 4 + 2, y * 4 + 2)
ax, ay = best

base = min(W * 0.46 / lw, H * 0.3 / lh)  # taille du logo posé à l'écran


def io(x):
    return 4 * x ** 3 if x < 0.5 else 1 - (-2 * x + 2) ** 3 / 2


def out_back(x):
    c1, c3 = 1.70158, 2.70158
    return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2


def place(img, scale, anchor_mix, mode):
    """Pose le logo à l'échelle donnée ; anchor_mix glisse le centre du logo vers son point d'ancrage."""
    # coordonnée logo qui tombe au centre de l'écran
    cxs = lw / 2 + (ax - lw / 2) * anchor_mix
    cys = lh / 2 + (ay - lh / 2) * anchor_mix
    inv = 1 / scale
    # écran (X,Y) -> logo (cxs + (X-W/2)/scale, ...)
    data = (inv, 0, cxs - (W / 2) * inv, 0, inv, cys - (H / 2) * inv)
    return img.transform((W, H), Image.AFFINE, data, resample=Image.BICUBIC, fillcolor=0 if mode == 'L' else (0, 0, 0, 0))


blank = Image.new('L', (W, H), 0)
clear = Image.new('RGBA', (W, H), (0, 0, 0, 0))

for i in range(n):
    t = i / (n - 1)
    mask, over = blank, clear
    if script == 'logo-reveal':
        if t < 0.28:
            k = out_back(t / 0.28)
            s = base * (0.55 + 0.45 * k)
            mask = place(alpha, s, 0, 'L')
            # léger liseré blanc autour du logo pour le détacher du plan A
            edge = mask.filter(ImageFilter.MaxFilter(5))
            ring = ImageChops.subtract(edge, mask)
            over = Image.merge('RGBA', (ring.point(lambda v: 255),) * 3 + (ring.point(lambda v: int(v * 0.9)),))
        else:
            u = io((t - 0.28) / 0.72)
            s = base * math.pow(70, u)
            mask = place(alpha, s, min(1, u * 1.6), 'L')
            if t > 0.9:
                f = (t - 0.9) / 0.1
                mask = Image.blend(mask, Image.new('L', (W, H), 255), f)
    elif script == 'logo-sting':
        if t < 0.45:
            k = out_back(min(1, t / 0.32))
            s = base * max(0.001, k)
            a = place(alpha, s, 0, 'L')
            shadow = a.filter(ImageFilter.GaussianBlur(18)).point(lambda v: int(v * 0.55))
            plate = Image.new('L', (W, H), int(150 * min(1, t / 0.2)))  # assombrit le plan A
            over = Image.new('RGBA', (W, H), (0, 0, 0, 0))
            over.putalpha(ImageChops.lighter(plate, shadow))
            white = Image.new('RGBA', (W, H), (255, 255, 255, 0))
            white.putalpha(a)
            over = Image.alpha_composite(over, white)
        else:
            u = io((t - 0.45) / 0.55)
            s = base * math.pow(70, u)
            mask = place(alpha, s, min(1, u * 1.6), 'L')
            fade = max(0, 1 - u * 2.2)
            a = mask.point(lambda v: int(v * fade))
            plate = Image.new('L', (W, H), int(150 * max(0, 1 - u * 1.5)))
            over = Image.new('RGBA', (W, H), (255, 255, 255, 0))
            over.putalpha(a)
            dark = Image.new('RGBA', (W, H), (0, 0, 0, 0))
            dark.putalpha(ImageChops.subtract(plate, mask))
            over = Image.alpha_composite(dark, over)
            if t > 0.9:
                mask = Image.blend(mask, Image.new('L', (W, H), 255), (t - 0.9) / 0.1)
    mask.save(os.path.join(out, 'm_%04d.png' % i))
    over.save(os.path.join(out, 'o_%04d.png' % i))

print(n)
