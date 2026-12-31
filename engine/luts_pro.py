#!/usr/bin/env python3
"""Fabrique les LUT « pro » de Raccord (.cube 33³), écrites de zéro : aucune LUT tierce.
Chaque look est une chaîne d'opérations de coloriste (courbe filmique, émulation de tirage,
split toning, teinte par plage avec protection des tons chair, roll-off des hautes lumières).
Deux LUT techniques convertissent le log des téléphones et hybrides (Apple Log, S-Log3) en Rec.709.
luts_pro.py <dossier_sortie>"""
import os, sys
import numpy as np

N = 33
out = sys.argv[1] if len(sys.argv) > 1 else 'luts-pro'
os.makedirs(out, exist_ok=True)

# ——— outils ———————————————————————————————————————————————————————————
LW = np.array([0.2126, 0.7152, 0.0722])
def luma(c): return np.clip(c @ LW, 0, 1)[..., None]

def rgb2hsv(c):
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    mx, mn = c.max(-1), c.min(-1); d = mx - mn
    h = np.zeros_like(mx)
    m = d > 1e-6
    rr = m & (mx == r); gg = m & (mx == g) & ~rr; bb = m & ~rr & ~gg
    h[rr] = ((g - b)[rr] / d[rr]) % 6
    h[gg] = (b - r)[gg] / d[gg] + 2
    h[bb] = (r - g)[bb] / d[bb] + 4
    h = h / 6
    s = np.where(mx > 1e-6, d / np.maximum(mx, 1e-6), 0)
    return np.stack([h, s, mx], -1)

def hsv2rgb(x):
    h, s, v = x[..., 0] % 1, np.clip(x[..., 1], 0, 1), x[..., 2]
    i = np.floor(h * 6); f = h * 6 - i; i = i.astype(int) % 6
    p, q, t = v * (1 - s), v * (1 - s * f), v * (1 - s * (1 - f))
    sel = [np.stack(z, -1) for z in ((v, t, p), (q, v, p), (p, v, t), (p, q, v), (t, p, v), (v, p, q))]
    o = np.zeros(x.shape)
    for k in range(6): o[i == k] = sel[k][i == k]
    return o

def courbe_s(x, force=1.0, pivot=0.45):
    """Courbe en S douce (logistique normalisée) : contraste sans écraser les extrêmes."""
    k = 4.0 * force + 1e-6
    f = lambda v: 1 / (1 + np.exp(-k * (v - pivot)))
    return (f(x) - f(0)) / (f(1) - f(0))

def lift_gamma_gain(c, lift=(0, 0, 0), gamma=(1, 1, 1), gain=(1, 1, 1)):
    c = np.clip(c, 0, 1)
    c = c * np.array(gain) + np.array(lift) * (1 - c)
    return np.clip(c, 0, 1) ** (1 / np.array(gamma))

def split_tone(c, ombres, hautes, force=1.0, equilibre=0.5):
    y = luma(c)
    ws = np.clip((equilibre - y) / equilibre, 0, 1) ** 1.5
    wh = np.clip((y - equilibre) / (1 - equilibre), 0, 1) ** 1.5
    return c + force * (ws * (np.array(ombres) - 0.5) * 0.45 + wh * (np.array(hautes) - 0.5) * 0.45)

def saturation(c, s):
    y = luma(c); return y + (c - y) * s

def densite(c, force=0.35):
    """Émulation soustractive : une couleur saturée s'assombrit (rendu « pellicule »)."""
    hsv = rgb2hsv(np.clip(c, 0, 1))
    hsv[..., 2] *= 1 - force * hsv[..., 1] ** 1.6 * 0.35
    return hsv2rgb(hsv)

def teinte_plage(c, centre, largeur, decalage=0.0, sat=1.0, val=1.0):
    """Décale/sature une plage de teintes (centre et largeur en degrés)."""
    hsv = rgb2hsv(np.clip(c, 0, 1))
    d = np.abs(((hsv[..., 0] * 360 - centre) + 180) % 360 - 180)
    w = np.clip(1 - d / largeur, 0, 1) ** 2 * np.clip(hsv[..., 1] * 3, 0, 1)
    hsv[..., 0] = hsv[..., 0] + w * decalage / 360
    hsv[..., 1] = hsv[..., 1] * (1 + w * (sat - 1))
    hsv[..., 2] = hsv[..., 2] * (1 + w * (val - 1))
    return hsv2rgb(hsv)

def proteger_peau(avant, apres, force=0.75):
    """Ramène les tons chair (teinte 15-45°) vers leur couleur d'origine."""
    hsv = rgb2hsv(np.clip(avant, 0, 1))
    d = np.abs(((hsv[..., 0] * 360 - 28) + 180) % 360 - 180)
    w = (np.clip(1 - d / 22, 0, 1) * np.clip((hsv[..., 1] - 0.12) / 0.2, 0, 1) * np.clip(1 - (hsv[..., 1] - 0.6) / 0.3, 0, 1))[..., None] * force
    y0, y1 = luma(avant), luma(apres)
    return apres * (1 - w) + (avant - y0 + y1) * w

def rolloff(c, seuil=0.8):
    """Hautes lumières qui s'arrondissent au lieu de brûler."""
    x = np.clip(c, 0, None); m = x > seuil
    x[m] = seuil + (1 - seuil) * np.tanh((x[m] - seuil) / (1 - seuil))
    return x

def noirs(c, plancher=0.0, plafond=1.0):
    return plancher + np.clip(c, 0, 1) * (plafond - plancher)

def melange_canaux(c, m):
    return np.clip(c @ np.array(m).T, 0, 1)

# ——— espaces log → Rec.709 ———————————————————————————————————————————
REC2020_709 = [[1.6605, -0.5876, -0.0728], [-0.1246, 1.1329, -0.0083], [-0.0182, -0.1006, 1.1187]]
SG3C_709 = [[1.6269474, -0.5401385, -0.0868089], [-0.1785155, 1.4179409, -0.2394254], [-0.0444361, -0.1959199, 1.2403560]]

def apple_log_lineaire(p):
    R0, Rt, c, b, g, be = -0.05641088, 0.01, 47.28711236, 0.00964052, 0.08550479, 0.69336945
    Pt = c * (Rt - R0) ** 2
    return np.where(p >= Pt, 2 ** ((p - be) / g) - b, np.where(p > 0, np.sqrt(np.maximum(p, 0) / c) + R0, R0))

def slog3_lineaire(x):
    return np.where(x >= 171.2102946929 / 1023, 10 ** ((x * 1023 - 420) / 261.5) * 0.19 - 0.01, (x * 1023 - 95) * 0.01125 / (171.2102946929 - 95))

def tonemap_709(lin, expo=1.0):
    """Courbe filmique (forme ACES ajustée) puis gamma Rec.709."""
    x = np.maximum(lin * expo, 0)
    a, b, c, d, e = 2.51, 0.03, 2.43, 0.59, 0.14
    y = np.clip((x * (a * x + b)) / (x * (c * x + d) + e), 0, 1)
    return np.where(y < 0.018, 4.5 * y, 1.099 * y ** 0.45 - 0.099)

# ——— les looks ——————————————————————————————————————————————————————
def tirage_cinema(c):
    o = rolloff(c * 1.02, 0.78)
    o = courbe_s(o, 1.15, 0.42)
    o = split_tone(o, (0.38, 0.55, 0.62), (0.62, 0.53, 0.42), 0.9)
    o = teinte_plage(o, 110, 50, decalage=25, sat=0.75)        # verts vers le sarcelle, plus sages
    o = densite(o, 0.45)
    o = noirs(o, 0.025, 0.965)
    return proteger_peau(c, saturation(o, 0.92), 0.5)

def blockbuster(c):
    o = courbe_s(c, 1.3, 0.45)
    o = split_tone(o, (0.25, 0.55, 0.72), (0.75, 0.55, 0.32), 1.25)
    o = teinte_plage(o, 200, 70, decalage=-8, sat=1.25)        # ciels et ombres sarcelle
    o = teinte_plage(o, 30, 30, sat=1.15)                      # oranges
    o = teinte_plage(o, 110, 55, decalage=50, sat=0.6)         # verts vers le cyan
    o = rolloff(o, 0.85)
    return proteger_peau(c, saturation(o, 1.05), 0.7)

def cine_douce(c):
    o = courbe_s(c, 0.55, 0.5)
    o = noirs(o, 0.06, 0.93)
    o = split_tone(o, (0.45, 0.55, 0.55), (0.52, 0.52, 0.46), 0.6)
    o = teinte_plage(o, 110, 60, decalage=15, sat=0.7)
    return saturation(o, 0.72)

def gourmand(c):
    # Cuisine : chaleur, rouges et orangés riches, blancs propres (nappes, assiettes), contraste appétissant.
    o = courbe_s(c, 0.95, 0.45)
    o = teinte_plage(o, 15, 30, sat=1.22, val=0.98)            # rouges (tomates, viandes)
    o = teinte_plage(o, 38, 25, sat=1.18, val=1.03)            # orangés, croûtes dorées
    o = teinte_plage(o, 95, 40, decalage=-6, sat=1.12)         # herbes fraîches, un peu plus jaunes
    o = split_tone(o, (0.48, 0.5, 0.53), (0.56, 0.52, 0.47), 0.6)
    y = luma(o); blanc = np.clip((y - 0.8) / 0.2, 0, 1)        # blancs gardés neutres
    o = o * (1 - blanc) + (y + (o - y) * 0.4) * blanc
    return rolloff(saturation(o, 1.06), 0.86)

def dorure(c):
    o = courbe_s(c, 1.2, 0.48)
    o = noirs(o, 0.0, 0.97)
    o = split_tone(o, (0.42, 0.47, 0.5), (0.74, 0.6, 0.35), 1.1, 0.55)
    o = teinte_plage(o, 45, 35, sat=1.2)
    o = teinte_plage(o, 210, 80, sat=0.6)
    return proteger_peau(c, densite(saturation(o, 0.9), 0.4), 0.45)

def nordique(c):
    o = courbe_s(c, 0.7, 0.5)
    o = noirs(o, 0.07, 0.96)
    o = split_tone(o, (0.4, 0.52, 0.66), (0.5, 0.53, 0.58), 1.0)
    o = teinte_plage(o, 110, 60, decalage=35, sat=0.55)
    return saturation(o, 0.6)

def nuit_urbaine(c):
    o = courbe_s(c, 1.35, 0.4)
    o = noirs(o, 0.0, 0.98)
    o = split_tone(o, (0.3, 0.58, 0.72), (0.7, 0.42, 0.68), 1.2, 0.45)
    o = teinte_plage(o, 300, 50, sat=1.3)                      # magentas néon
    o = teinte_plage(o, 190, 45, sat=1.3)                      # cyans néon
    o = teinte_plage(o, 50, 40, decalage=-15, sat=0.8)         # sodium jaune → orange sage
    return proteger_peau(c, densite(o, 0.3), 0.55)

def inversible(c):
    o = courbe_s(c, 1.6, 0.47)
    o = saturation(o, 1.3)
    o = split_tone(o, (0.45, 0.48, 0.6), (0.55, 0.52, 0.45), 0.6)
    return rolloff(densite(o, 0.55), 0.82)

def peau_douce(c):
    o = courbe_s(c, 0.8, 0.5)
    o = noirs(o, 0.03, 0.97)
    o = split_tone(o, (0.5, 0.48, 0.52), (0.58, 0.52, 0.48), 0.7)
    o = teinte_plage(o, 25, 25, decalage=2, sat=0.92, val=1.04)
    return rolloff(saturation(o, 0.95), 0.8)

def dune(c):
    o = courbe_s(c, 1.0, 0.45)
    o = melange_canaux(o, [[1.0, 0.12, 0.0], [0.08, 0.86, 0.02], [0.0, 0.18, 0.62]])
    o = split_tone(o, (0.5, 0.45, 0.38), (0.72, 0.58, 0.38), 1.0)
    return saturation(o, 0.75)

def code_vert(c):
    o = courbe_s(c, 1.2, 0.45)
    o = melange_canaux(o, [[0.86, 0.12, 0.0], [0.05, 1.0, 0.05], [0.02, 0.18, 0.76]])
    o = split_tone(o, (0.42, 0.6, 0.48), (0.5, 0.6, 0.45), 0.9)
    return saturation(o, 0.78)

def argentique_nb(c):
    y = c @ np.array([0.48, 0.42, 0.10])                      # réponse « filtre rouge » : ciels plus sombres
    y = courbe_s(np.clip(y, 0, 1), 1.25, 0.45)[..., None]
    o = np.repeat(y, 3, -1)
    o = split_tone(o, (0.49, 0.5, 0.52), (0.53, 0.51, 0.47), 0.6)
    return noirs(o, 0.02, 0.97)

def pastel(c):
    o = courbe_s(c, 0.5, 0.5)
    o = noirs(o, 0.1, 0.98)
    o = split_tone(o, (0.45, 0.55, 0.62), (0.62, 0.5, 0.56), 1.0)
    return saturation(o, 0.78)

def sombre(c):
    o = c * 0.92
    o = courbe_s(o, 1.25, 0.5)
    o = teinte_plage(o, 110, 60, decalage=-25, sat=0.55, val=0.85)  # verts → olive
    o = teinte_plage(o, 210, 60, sat=0.6, val=0.9)
    o = split_tone(o, (0.42, 0.52, 0.55), (0.55, 0.52, 0.46), 0.8)
    return proteger_peau(c, densite(saturation(o, 0.78), 0.5), 0.5)

def heure_bleue(c):
    o = courbe_s(c, 0.9, 0.45)
    o = split_tone(o, (0.32, 0.45, 0.72), (0.62, 0.5, 0.52), 1.1)
    o = teinte_plage(o, 220, 60, sat=1.2)
    return proteger_peau(c, saturation(o, 0.95), 0.6)

def editorial(c):
    o = courbe_s(c, 1.05, 0.42)
    o = noirs(o, 0.015, 1.0)
    o = split_tone(o, (0.48, 0.5, 0.54), (0.49, 0.5, 0.53), 0.7)
    o = teinte_plage(o, 0, 25, sat=1.1)
    return proteger_peau(c, saturation(o, 0.88), 0.6)

def apple_log_709(c):
    lin = apple_log_lineaire(c)
    return tonemap_709(melange_canaux(np.clip(lin, 0, None) / 8, REC2020_709) * 8, 1.6)

def slog3_709(c):
    lin = slog3_lineaire(c)
    return tonemap_709(np.clip(lin, 0, None) @ np.array(SG3C_709).T, 1.6)

LOOKS = {
    'tirage-cinema': tirage_cinema, 'blockbuster': blockbuster, 'cine-douce': cine_douce, 'gourmand': gourmand,
    'dorure': dorure, 'nordique': nordique, 'nuit-urbaine': nuit_urbaine, 'inversible': inversible,
    'peau-douce': peau_douce, 'dune': dune, 'code-vert': code_vert, 'argentique-nb': argentique_nb,
    'pastel': pastel, 'sombre': sombre, 'heure-bleue': heure_bleue, 'editorial': editorial,
    'apple-log-709': apple_log_709, 'slog3-709': slog3_709,
}

g = np.linspace(0, 1, N)
b_, g_, r_ = np.meshgrid(g, g, g, indexing='ij')          # .cube : le rouge varie le plus vite
grille = np.stack([r_, g_, b_], -1).reshape(-1, 3)
for nom, fn in LOOKS.items():
    res = np.clip(np.nan_to_num(fn(grille.copy())), 0, 1)
    with open(os.path.join(out, f'{nom}.cube'), 'w') as f:
        f.write(f'# Raccord — {nom} (LUT originale)\nTITLE "{nom}"\nLUT_3D_SIZE {N}\nDOMAIN_MIN 0 0 0\nDOMAIN_MAX 1 1 1\n')
        f.write('\n'.join(f'{x:.6f} {y:.6f} {z:.6f}' for x, y, z in res))
        f.write('\n')
print(len(LOOKS))
