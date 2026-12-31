#!/usr/bin/env python3
"""Synthétise les bruitages de Raccord, de zéro (bruit, oscillateurs, filtres, réverbération) :
aucun échantillon tiers, donc libres pour tout usage, y compris commercial.
sfx_pro.py <dossier_sortie>"""
import os, sys, wave
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

SR = 48000
out = sys.argv[1] if len(sys.argv) > 1 else 'sfx-raccord'
os.makedirs(out, exist_ok=True)
rng = np.random.default_rng(7)

def t(d): return np.arange(int(SR * d)) / SR
def bruit(d): return rng.standard_normal(int(SR * d))
def env(n, att, rel, forme=2.0):
    x = np.linspace(0, 1, n); a = np.clip(x / max(att, 1e-4), 0, 1); r = np.clip((1 - x) / max(rel, 1e-4), 0, 1)
    return (a * r) ** forme
def passe_bande(x, f1, f2, ordre=2):
    return sosfilt(butter(ordre, [max(20, f1), min(SR / 2 - 100, f2)], 'band', fs=SR, output='sos'), x)
def passe_bas(x, f, ordre=2): return sosfilt(butter(ordre, min(f, SR / 2 - 100), 'low', fs=SR, output='sos'), x)
def passe_haut(x, f, ordre=2): return sosfilt(butter(ordre, f, 'high', fs=SR, output='sos'), x)

def balayage(x, f_debut, f_fin, largeur=0.6, blocs=96):
    """Filtre passe-bande qui glisse dans le temps (blocs fenêtrés qui se recouvrent)."""
    n = len(x); y = np.zeros(n); taille = max(64, n // blocs); fen = np.hanning(2 * taille)
    for k in range(0, n // taille + 2):
        c = k * taille; a, b = max(0, c - taille), min(n, c + taille)
        if b <= a: continue
        fc = f_debut * (f_fin / f_debut) ** min(1, c / n)
        y[a:b] += passe_bande(x[a:b], fc * (1 - largeur / 2), fc * (1 + largeur / 2)) * fen[a - (c - taille):b - (c - taille)] / np.sqrt(fc / 1000)  # même énergie à toutes les hauteurs
    return y

def reverb(x, duree=1.6, mouille=0.3, sombre=6000):
    ir = bruit(duree) * np.exp(-np.linspace(0, 7, int(SR * duree)))
    ir = passe_bas(ir, sombre); ir /= np.sqrt(np.sum(ir ** 2)) + 1e-9
    w = fftconvolve(np.concatenate([x, np.zeros(int(SR * duree))]), ir)[:len(x) + int(SR * duree)]
    s = np.concatenate([x, np.zeros(int(SR * duree))])
    return s * (1 - mouille) + w * mouille

def stereo(x, pan=None, largeur=0.0):
    """pan : tableau -1..1 (gauche→droite) ou None ; largeur : décorrélation légère."""
    if pan is None: pan = np.zeros(len(x))
    l = x * np.sqrt((1 - pan) / 2) * np.sqrt(2); r = x * np.sqrt((1 + pan) / 2) * np.sqrt(2)
    if largeur:
        d = int(SR * 0.011 * largeur); r = np.concatenate([np.zeros(d), r[:-d]]) * 0.92 + r * 0.08
    return np.stack([l, r], -1)

def ecrire(nom, sig, crete=-1.0, fondu=0.004):
    if sig.ndim == 1: sig = stereo(sig)
    n = int(SR * fondu); sig[:n] *= np.linspace(0, 1, n)[:, None]; sig[-n:] *= np.linspace(1, 0, n)[:, None]
    sig = sig / (np.max(np.abs(sig)) + 1e-9) * 10 ** (crete / 20)
    with wave.open(os.path.join(out, nom), 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(sig, -1, 1) * 32767).astype('<i2').tobytes())

def sinus_glisse(f0, f1, d, courbe=1.0):
    u = np.linspace(0, 1, int(SR * d)) ** courbe; f = f0 * (f1 / f0) ** u
    return np.sin(2 * np.pi * np.cumsum(f) / SR)

# ——— souffles ——————————————————————————————————————————————————————————
def whoosh(d, f0, f1, pic=0.55, larg=0.7):
    x = balayage(bruit(d), f0, f1, larg)
    u = np.linspace(0, 1, len(x)); e = np.where(u < pic, (u / pic) ** 2.2, ((1 - u) / (1 - pic)) ** 1.6)
    return stereo(x * e, pan=np.linspace(-0.7, 0.7, len(x)), largeur=0.6)

ecrire('rc-whoosh-air.wav', whoosh(0.7, 400, 3500))
ecrire('rc-whoosh-grave.wav', whoosh(0.9, 120, 900, 0.6, 0.8) + whoosh(0.9, 900, 2500, 0.6, 0.5) * 0.25)
ecrire('rc-swish-rapide.wav', whoosh(0.28, 1500, 7000, 0.5, 0.6))
ecrire('rc-whoosh-long.wav', whoosh(1.6, 200, 4200, 0.7, 0.8))
ecrire('rc-souffle-inverse.wav', whoosh(1.2, 300, 5000, 0.96, 0.7))   # souffle aspiré : finit net sur la coupe

# ——— montées ———————————————————————————————————————————————————————————
def riser(d):
    tt = t(d); u = tt / d
    ton = sum(sinus_glisse(110 * k, 880 * k, d, 1.6) * (0.5 / k) for k in (1, 2, 3))
    souffle = balayage(bruit(d), 300, 9000, 0.5)
    trem = 1 + 0.35 * np.sin(2 * np.pi * (3 + 22 * u ** 2) * tt)
    sig = (ton * 0.55 + souffle * 0.8) * trem * u ** 2.4
    return stereo(sig, largeur=1.0)
ecrire('rc-riser-tension.wav', riser(2.6))
ecrire('rc-riser-court.wav', riser(1.1))

# ——— impacts ———————————————————————————————————————————————————————————
def impact(grave=48, queue=2.2, eclat=0.35):
    d = 0.9; tt = t(d)
    sub = sinus_glisse(grave * 2.2, grave, d, 0.3) * np.exp(-tt * 4.5)
    clac = passe_bande(bruit(0.12), 800, 6000) * np.exp(-np.linspace(0, 9, int(SR * 0.12)))
    clac = np.concatenate([clac, np.zeros(len(sub) - len(clac))])
    return stereo(reverb(sub * 1.0 + clac * eclat, queue, 0.35, 3000), largeur=0.8)
ecrire('rc-impact-cine.wav', impact())
ecrire('rc-impact-sec.wav', impact(65, 0.5, 0.6))
d = 1.6; ecrire('rc-sub-drop.wav', sinus_glisse(90, 28, d, 0.6) * np.exp(-t(d) * 1.8))

def braam(d=2.6):
    tt = t(d); sig = np.zeros(len(tt))
    for f, a in ((55, 1), (55.6, 0.8), (110.3, 0.5), (82.4, 0.35), (164.8, 0.2)):
        sig += a * (2 * ((tt * f) % 1) - 1)                         # dents de scie désaccordées
    ouvre = 300 + 2200 * np.clip(tt / 0.6, 0, 1) ** 1.5 * np.exp(-tt * 0.7)
    y = np.zeros_like(sig); blk = 2048
    for k in range(0, len(sig), blk): y[k:k + blk] = passe_bas(sig[max(0, k - blk):k + blk], float(ouvre[k]))[-len(sig[k:k + blk]):]
    return stereo(reverb(y * env(len(y), 0.05, 0.5, 1.2), 2.5, 0.4, 2500), largeur=1.0)
ecrire('rc-braam.wav', braam())

# ——— numérique et machines ———————————————————————————————————————————
def glitch(d=0.45):
    n = int(SR * d); sig = np.zeros(n); k = 0
    while k < n:
        L = int(SR * rng.uniform(0.008, 0.05)); f = rng.choice([180, 440, 920, 1800, 3600])
        seg = np.sign(np.sin(2 * np.pi * f * np.arange(L) / SR)) * rng.uniform(0.3, 1)
        if rng.random() < 0.4: seg = bruit(L / SR) * 0.7
        seg = np.round(seg * 4) / 4                                  # bit-crush
        sig[k:k + L] = seg[:max(0, min(L, n - k))]; k += L + int(SR * rng.uniform(0, 0.02))
    return stereo(passe_haut(sig, 120), pan=np.sign(np.sin(np.arange(n) / 2400)) * 0.5)
ecrire('rc-glitch-data.wav', glitch())
ecrire('rc-glitch-court.wav', glitch(0.18))
d = 1.0; tape = sum(np.sin(2 * np.pi * np.cumsum(f0 * np.clip(1 - t(d) / d, 0, 1) ** 1.8) / SR) for f0 in (220, 277, 330)) * env(int(SR * d), 0.01, 0.15, 1)
ecrire('rc-arret-bande.wav', passe_bas(tape, 3000))
d = 0.8; ww = balayage(bruit(d), 600, 4000, 0.4) * (0.5 + 0.5 * np.sin(2 * np.pi * 14 * t(d)) ** 2)
ecrire('rc-rembobinage.wav', ww * env(len(ww), 0.1, 0.2, 1))
d = 0.9; ecrire('rc-statique-tv.wav', passe_bande(bruit(d), 1200, 9000) * (0.6 + 0.4 * rng.random(int(SR * d)) ** 8) * env(int(SR * d), 0.02, 0.15, 1))

def obturateur():
    c1 = passe_bande(bruit(0.02), 1500, 9000) * np.exp(-np.linspace(0, 10, int(SR * 0.02)))
    c2 = passe_bande(bruit(0.03), 900, 7000) * np.exp(-np.linspace(0, 8, int(SR * 0.03)))
    sig = np.zeros(int(SR * 0.25)); sig[:len(c1)] += c1; o = int(SR * 0.09); sig[o:o + len(c2)] += c2 * 0.8
    return reverb(sig, 0.25, 0.15, 7000)
ecrire('rc-obturateur.wav', obturateur())

# ——— petits sons d'interface ——————————————————————————————————————————
d = 0.12; ecrire('rc-pop.wav', sinus_glisse(900, 300, d, 0.4) * np.exp(-t(d) * 38))
d = 0.06; ecrire('rc-tic.wav', passe_bande(bruit(d), 2500, 8000) * np.exp(-t(d) * 120))
def cloche(f=1320, d=1.8):
    tt = t(d); return sum(a * np.sin(2 * np.pi * f * r * tt) * np.exp(-tt * (2.2 + 1.5 * r)) for r, a in ((1, 1), (2.76, 0.4), (5.4, 0.2), (8.93, 0.1)))
ecrire('rc-ding-cristal.wav', stereo(reverb(cloche(), 1.2, 0.25), largeur=0.8))
def coeur():
    d = 1.0; sig = np.zeros(int(SR * d))
    for o, a in ((0, 1), (0.22, 0.7)):
        b = sinus_glisse(70, 40, 0.18, 0.5) * np.exp(-t(0.18) * 22) * a; k = int(SR * o); sig[k:k + len(b)] += b
    return passe_bas(sig, 400)
ecrire('rc-battement-coeur.wav', coeur())
d = 0.35; sc = balayage(bruit(d), 500, 2500, 0.3, 32) * (np.abs(np.sin(2 * np.pi * 7 * t(d))) ** 0.5)
ecrire('rc-scratch.wav', sc * env(len(sc), 0.05, 0.1, 1))
d = 0.5; ecrire('rc-zip-texte.wav', stereo(passe_bande(bruit(d), 3000, 12000) * env(int(SR * d), 0.6, 0.05, 1.5), pan=np.linspace(-0.8, 0.8, int(SR * d))))
print(len([f for f in os.listdir(out) if f.endswith('.wav')]))
