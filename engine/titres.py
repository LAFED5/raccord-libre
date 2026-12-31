#!/usr/bin/env python3
"""Titres de Raccord : chaque carte devient un PNG plein cadre transparent, mis en page au pixel.

titres.py <cartes.json> <largeur> <hauteur> <dossier>
cartes.json = [{ "id": "...", "type": "titre|label|accroche|sous-titre|fin", ... }]
Écrit <dossier>/<id>.png et imprime un rapport JSON (boîte englobante, dans la zone sûre ou non).

Zones sûres 9:16 (TikTok / Reels / Shorts) : rien d'important au-dessus de 9 % ni sous 74 % de la hauteur,
marges latérales 7 %, et la colonne de droite (boutons) est évitée sous 45 % de la hauteur.
"""
import json, os, re, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

cartes = json.load(open(sys.argv[1]))
W, H, OUT = int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
os.makedirs(OUT, exist_ok=True)
k = W / 1080  # tout est pensé en 1080 de large

SUP = '/System/Library/Fonts/Supplemental/'
POLICES = {
    'serif-italique': (SUP + 'Bodoni 72.ttc', 1),
    'serif': (SUP + 'Bodoni 72.ttc', 0),
    'serif-gras': (SUP + 'Bodoni 72.ttc', 2),
    'didot-italique': (SUP + 'Didot.ttc', 1),
    'sans-demi': ('/System/Library/Fonts/Avenir Next.ttc', 2),
    'sans-medium': ('/System/Library/Fonts/Avenir Next.ttc', 5),
    'sans-gras': ('/System/Library/Fonts/Avenir Next.ttc', 0),
    'sans-heavy': ('/System/Library/Fonts/Avenir Next.ttc', 8),
}
COULEURS = {'creme': (246, 238, 224), 'blanc': (255, 255, 255), 'safran': (240, 178, 72), 'rouge': (196, 52, 44), 'sauge': (170, 198, 172), 'noir': (14, 12, 10)}


def police(nom, taille):
    p, i = POLICES[nom]
    try:
        return ImageFont.truetype(p, max(8, int(taille)), index=i)
    except OSError:  # hors macOS : police de secours livrée avec Pillow
        return ImageFont.load_default(max(8, int(taille)))


def col(c, a=255):
    c = COULEURS.get(c, c) if isinstance(c, str) else c
    return tuple(c[:3]) + (a,)


def segments(texte):
    """« *mot* » = mot mis en avant (couleur d'accent)."""
    out = []
    for m in re.finditer(r'\*([^*]+)\*|([^*]+)', texte):
        if m.group(1):
            out += [(w, True) for w in m.group(1).split()]
        else:
            out += [(w, False) for w in m.group(2).split()]
    return out


def recoller(mots):
    """La ponctuation française (« ? ! : ; » ») reste collée au mot d'avant."""
    out = []
    for w, acc in mots:
        if out and re.fullmatch(r'[?!:;»%]+', w):
            out[-1] = (out[-1][0] + '\u00a0' + w, out[-1][1])
        else:
            out.append((w, acc))
    return out


def equilibrer(lignes, f, espace):
    """Répartit les mots pour que les lignes aient des largeurs proches (pas de mot orphelin)."""
    if len(lignes) < 2:
        return lignes
    mots = [m for l in lignes for m in l]
    n = len(lignes)
    lw = lambda l: sum(f.getlength(w) for w, _ in l) + espace * (len(l) - 1)
    limite = max(lw(l) for l in lignes)
    if n == 2:
        best = min(range(1, len(mots)), key=lambda i: max(lw(mots[:i]), lw(mots[i:])))
        return [mots[:best], mots[best:]] if max(lw(mots[:best]), lw(mots[best:])) <= limite + 1 else lignes
    if n == 3:
        best, bv = None, 1e9
        for i in range(1, len(mots) - 1):
            for j in range(i + 1, len(mots)):
                v = max(lw(mots[:i]), lw(mots[i:j]), lw(mots[j:]))
                if v < bv:
                    best, bv = (i, j), v
        if best and bv <= limite + 1:
            i, j = best
            return [mots[:i], mots[i:j], mots[j:]]
    return lignes


def lignes_auto(mots, f, largeur, espace):
    return equilibrer(_lignes(mots, f, largeur, espace), f, espace)


def _lignes(mots, f, largeur, espace):
    lignes, cur, lw = [], [], 0
    for w, acc in mots:
        ww = f.getlength(w)
        if cur and lw + espace + ww > largeur:
            lignes.append(cur); cur, lw = [], 0
        cur.append((w, acc)); lw += (espace if len(cur) > 1 else 0) + ww
    if cur:
        lignes.append(cur)
    return lignes


def ajuster(texte, nom, taille, largeur, max_lignes, track=0):
    """Réduit la taille jusqu'à ce que le texte tienne en largeur et en nombre de lignes."""
    mots = recoller(segments(texte))
    t = taille
    while t > 12:
        f = police(nom, t)
        esp = f.getlength(' ') + track * len(' ')
        ls = lignes_auto(mots, f, largeur, esp) if max_lignes > 1 else [mots]
        larg = max(sum(f.getlength(w) + track * len(w) for w, _ in l) + esp * (len(l) - 1) for l in ls)
        if len(ls) <= max_lignes and larg <= largeur:
            return f, ls, esp
        t *= 0.95
    return police(nom, t), lignes_auto(mots, police(nom, t), largeur, police(nom, t).getlength(' ')), police(nom, t).getlength(' ')


def dessiner_ligne(d, x, y, ligne, f, esp, couleur, accent, track=0, contour=0, contour_col=(0, 0, 0, 255)):
    for w, acc in ligne:
        c = accent if acc else couleur
        if track:
            for ch in w:
                d.text((x, y), ch, font=f, fill=c, stroke_width=contour, stroke_fill=contour_col)
                x += f.getlength(ch) + track
        else:
            d.text((x, y), w, font=f, fill=c, stroke_width=contour, stroke_fill=contour_col)
            x += f.getlength(w)
        x += esp


def largeur_ligne(ligne, f, esp, track=0):
    return sum(f.getlength(w) + track * len(w) for w, _ in ligne) + esp * (len(ligne) - 1)


def bloc(d, lignes, f, esp, cx, y, couleur, accent, interligne, track=0, contour=0, align='centre', x0=None):
    asc, desc = f.getmetrics()
    h = asc + desc
    for i, l in enumerate(lignes):
        lw = largeur_ligne(l, f, esp, track)
        x = cx - lw / 2 if align == 'centre' else x0
        dessiner_ligne(d, x, y + i * h * interligne, l, f, esp, couleur, accent, track, contour)
    return y + (len(lignes) - 1) * h * interligne + h


def ombre(img, rayon=18, force=0.55):
    a = img.getchannel('A').filter(ImageFilter.GaussianBlur(rayon * k))
    sh = Image.new('RGBA', img.size, (0, 0, 0, 0))
    sh.putalpha(a.point(lambda v: int(v * force)))
    return Image.alpha_composite(sh, img)


def voile(hauteur_rel, depuis='bas', force=0.55):
    """Dégradé sombre discret pour la lisibilité (haut ou bas du cadre)."""
    hh = max(1, int(H * hauteur_rel))
    col1 = Image.new('L', (1, H), 0)
    p = col1.load()
    for y in range(hh):
        p[0, H - 1 - y if depuis == 'bas' else y] = int(255 * force * (1 - y / hh) ** 1.6)
    v = Image.new('RGBA', (W, H), (8, 6, 4, 0))
    v.putalpha(col1.resize((W, H)))
    return v


def bande(calque, force):
    """Voile sombre doux, centré sur le bloc de texte, qui s'efface vers le haut et le bas."""
    bb = calque.getchannel('A').getbbox()
    if not bb:
        return Image.new('RGBA', (W, H), (0, 0, 0, 0))
    c0, demi = (bb[1] + bb[3]) / 2, (bb[3] - bb[1]) / 2 + 240 * k
    col1 = Image.new('L', (1, H), 0)
    p = col1.load()
    for y in range(H):
        u = abs(y - c0) / demi
        if u < 1:
            p[0, y] = int(255 * force * (1 - u * u) ** 1.5)
    v = Image.new('RGBA', (W, H), (10, 8, 6, 0))
    v.putalpha(col1.resize((W, H)))
    return v


rapport = []
for c in cartes:
    img = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    calque = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(calque)
    typ = c.get('type', 'titre')
    larg = W * c.get('largeur', 0.82)
    cx = W / 2
    accent = col(c.get('accent', 'safran'))
    if typ in ('titre', 'fin'):
        y = H * c.get('y', 0.40)
        if c.get('label'):
            f, ls, esp = ajuster(c['label'].upper(), 'sans-demi', 30 * k, larg, 1, track=7 * k)
            y = bloc(d, ls, f, esp, cx, y, col(c.get('couleur_label', 'creme'), 235), accent, 1, track=7 * k) + 26 * k
        f, ls, esp = ajuster(c['texte'], c.get('police', 'serif-italique'), c.get('taille', 150) * k, larg, c.get('lignes', 2))
        y = bloc(d, ls, f, esp, cx, y, col(c.get('couleur', 'creme')), accent, 0.92) + 18 * k
        if c.get('filet', True):
            d.line([(cx - 46 * k, y + 8 * k), (cx + 46 * k, y + 8 * k)], fill=accent, width=max(2, int(3 * k)))
            y += 34 * k
        if c.get('sous'):
            f, ls, esp = ajuster(c['sous'], 'sans-medium', c.get('taille_sous', 38) * k, larg, 2)
            y = bloc(d, ls, f, esp, cx, y, col('creme', 240), accent, 1.12) + 10 * k
        if c.get('pied'):
            f, ls, esp = ajuster(c['pied'].upper(), 'sans-demi', 26 * k, larg, 2, track=5 * k)
            bloc(d, ls, f, esp, cx, y + 16 * k, col(c.get('couleur_pied', 'safran')), accent, 1.3, track=5 * k)
        calque = ombre(calque, 20, 0.6)
        if c.get('voile'):
            img = Image.alpha_composite(img, bande(calque, c.get('voile', 0.6)))
    elif typ == 'label':
        f, ls, esp = ajuster(c['texte'].upper(), 'sans-demi', c.get('taille', 30) * k, larg, 2, track=7 * k)
        bloc(d, ls, f, esp, cx, H * c.get('y', 0.12), col(c.get('couleur', 'creme')), accent, 1.35, track=7 * k)
        calque = ombre(calque, 10, 0.7)
    elif typ == 'accroche':
        f, ls, esp = ajuster(c['texte'], c.get('police', 'sans-heavy'), c.get('taille', 76) * k, larg, c.get('lignes', 3))
        y = H * c.get('y', 0.13)
        if c.get('label'):
            fl, ll, el = ajuster(c['label'].upper(), 'sans-demi', 28 * k, larg, 1, track=6 * k)
            y = bloc(d, ll, fl, el, cx, y, col('creme', 230), accent, 1, track=6 * k) + 18 * k
        bloc(d, ls, f, esp, cx, y, col(c.get('couleur', 'blanc')), accent, 1.02)
        calque = ombre(calque, 16, 0.75)
        if c.get('voile', 0.45):
            img = Image.alpha_composite(img, voile(0.36, 'haut', c.get('voile', 0.45)))
    elif typ == 'sous-titre':
        # mots du segment ; « actif » = index du mot prononcé (mis en couleur)
        mots = c['mots']
        actif = c.get('actif', -1)
        txt = ' '.join(f'*{m}*' if i == actif else m for i, m in enumerate(mots))
        f, ls, esp = ajuster(txt, 'sans-heavy', c.get('taille', 66) * k, W * 0.80, 2)
        bloc(d, ls, f, esp, cx, H * c.get('y', 0.635), col('blanc'), accent, 1.04, contour=int(5 * k))
        calque = ombre(calque, 14, 0.6)
    img = Image.alpha_composite(img, calque)
    bb = calque.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox()
    ok = True
    if bb:
        x1, y1, x2, y2 = bb
        ok = x1 >= W * 0.06 and x2 <= W * 0.94 and y1 >= H * 0.08 and y2 <= H * 0.76 and not (x2 > W * 0.90 and y2 > H * 0.45)
    img.save(os.path.join(OUT, f"{c['id']}.png"))
    rapport.append({'id': c['id'], 'boite': [round(v / s, 3) for v, s in zip(bb or (0, 0, 0, 0), (W, H, W, H))], 'zone_sure': ok})
print(json.dumps(rapport))
