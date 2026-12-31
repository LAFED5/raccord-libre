#!/usr/bin/env python3
"""Fabrique les images de démo de Raccord (titres des plans A/B/C, logo de démo).
demo.py <dossier_sortie> <dossier_assets>"""
import os, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

out, assets = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
os.makedirs(assets, exist_ok=True)
W, H = 1080, 1920
DIN = '/System/Library/Fonts/Supplemental/DIN Condensed Bold.ttf'
AV = '/System/Library/Fonts/Avenir Next.ttc'


def font(p, s, index=0):
    try:
        return ImageFont.truetype(p, s, index=index)
    except Exception:
        return ImageFont.load_default()


def titre(name, big, small, color, sub_color):
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    f = font(DIN, 360)
    w = d.textlength(big, font=f)
    # ombre douce
    sh = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(sh).text(((W - w) / 2, 760), big, font=f, fill=(0, 0, 0, 110))
    im = Image.alpha_composite(im, sh.filter(ImageFilter.GaussianBlur(22)))
    d = ImageDraw.Draw(im)
    d.text(((W - w) / 2, 760), big, font=f, fill=color)
    fs = font(AV, 38, 0)
    ws = d.textlength(small, font=fs)
    d.text(((W - ws) / 2, 1180), small, font=fs, fill=sub_color)
    # repères de cadrage fins (tiers) pour lire les zooms et mouvements
    for x in (W / 3, 2 * W / 3):
        d.line([(x, 120), (x, 150)], fill=sub_color, width=3)
        d.line([(x, H - 150), (x, H - 120)], fill=sub_color, width=3)
    im.save(os.path.join(out, name))


titre('titre-a.png', 'PLAN A', 'RACCORD · PLAN LARGE · 24 IPS', (255, 255, 255, 255), (255, 255, 255, 150))
titre('titre-b.png', 'PLAN B', 'RACCORD · GROS PLAN · CONTRECHAMP', (18, 18, 20, 255), (18, 18, 20, 150))
titre('titre-c.png', 'SCÈNE', 'RACCORD · DÉMO D’EFFET', (255, 255, 255, 255), (255, 255, 255, 140))

# Charte de coloriste pour juger les looks : ciel, nuancier (tons chair compris), rampe de gris.
ch = Image.new('RGB', (W, H), (0, 0, 0))
d = ImageDraw.Draw(ch)
for y in range(760):
    t = y / 760
    c = (int(40 + 215 * t ** 1.6), int(90 + 110 * t), int(170 - 60 * t))
    d.line([(0, y), (W, y)], fill=c)
d.ellipse([700, 520, 900, 720], fill=(255, 214, 150))
SW = [(115, 82, 68), (194, 150, 130), (98, 122, 157), (87, 108, 67), (133, 128, 177), (103, 189, 170),
      (214, 126, 44), (80, 91, 166), (193, 90, 99), (94, 60, 108), (157, 188, 64), (224, 163, 46),
      (56, 61, 150), (70, 148, 73), (175, 54, 60), (231, 199, 31), (187, 86, 149), (8, 133, 161),
      (243, 222, 205), (232, 190, 160), (198, 145, 110), (160, 105, 75), (120, 76, 52), (80, 50, 35)]
cw, chh, x0, y0 = 168, 150, 36, 800
for i, c in enumerate(SW):
    x, y = x0 + (i % 6) * (cw + 8), y0 + (i // 6) * (chh + 8)
    d.rounded_rectangle([x, y, x + cw, y + chh], radius=14, fill=c)
for x in range(W):
    v = int(255 * x / (W - 1))
    d.line([(x, 1460), (x, 1600)], fill=(v, v, v))
f2 = font(DIN, 120)
d.text((40, 1660), 'LOOK', font=f2, fill=(235, 235, 235))
fs2 = font(AV, 34, 0)
d.text((44, 1800), 'RACCORD · CHARTE · TONS CHAIR · CIEL · GRIS', font=fs2, fill=(150, 150, 150))
ch.save(os.path.join(out, 'charte.png'))

# Logo de démo : un monogramme « R » plein, original.
L = 900
lg = Image.new('RGBA', (L, L), (0, 0, 0, 0))
d = ImageDraw.Draw(lg)
d.rounded_rectangle([40, 40, L - 40, L - 40], radius=190, fill=(255, 255, 255, 255))
f = font(DIN, 760)
w = d.textlength('R', font=f)
d.text(((L - w) / 2 + 8, 92), 'R', font=f, fill=(0, 0, 0, 0))
lg.save(os.path.join(assets, 'logo-demo.png'))
print('ok')
