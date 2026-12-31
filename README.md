# Raccord

Monte des vidéos verticales sur ton ordinateur, à partir de **styles partagés**. Tu donnes tes rushs et un style, Raccord rend un MP4 avec transitions, effets, étalonnage, titre et bruitages. Rien n'est envoyé en ligne.

*Vertical video editing from the command line, driven by shareable JSON styles. Built on ffmpeg. Docs are in French; issues in English are welcome.*

## Installer (macOS)

```bash
brew install ffmpeg node python
```

Puis, dans le dossier du projet :

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
```

Sous Linux, il faut ffmpeg, Node 20 ou plus et Python 3. Les titres y utilisent une police de secours.

## Essayer

Sans aucun rush, sur des plans de démonstration :

```bash
node bin/raccord.mjs demo --style punch --apercu
```

Avec tes vidéos :

```bash
node bin/raccord.mjs monter --style punch plan1.mp4 plan2.mov plan3.mp4 --titre "Trois *erreurs* à éviter" -o reel.mp4
```

Un mot entre `*étoiles*` prend la couleur d'accent. `--musique fichier.mp3` ajoute une musique, baissée sous la voix. `--apercu` rend en demi-résolution, bien plus vite.

Chaque rush est utilisé depuis son début, pendant la durée prévue par le style. Raccord ne coupe pas les silences et ne fait pas les sous-titres. Pour choisir les passages, écris un [plan de montage](docs/plan.md).

## Les styles

| Style | Pour quoi |
|---|---|
| `punch` | accroches et conseils, rapide et nerveux |
| `cinema-doux` | lieu, voyage, portrait |
| `produit-net` | produit ou application |
| `retro-camescope` | vlog, anecdote |

**Ajouter le tien ne demande pas de savoir coder** : un style est un petit fichier de réglages. Voir [CONTRIBUTING.md](CONTRIBUTING.md).

## Ce que sait faire le moteur

- 45 transitions, 38 effets, plus la rampe de vitesse
- 18 looks et 23 bruitages fabriqués par les scripts du dépôt, sans échantillon ni LUT d'un tiers
- titres placés dans la zone sûre de Reels, TikTok et Shorts
- volume réglé automatiquement, en visant −14 LUFS (une vidéo très courte peut s’en écarter un peu)
- export XML pour Premiere Pro et DaVinci Resolve (pas encore vérifié dans ces logiciels : retours bienvenus)

`node bin/raccord.mjs liste` donne toutes les techniques, `fiche <id>` en explique une.

## Avec Claude Code

Copie `skill/raccord` dans `~/.claude/skills/`, puis demande par exemple « monte ces trois vidéos avec le style punch ». C'est facultatif : Raccord marche sans IA.

## Licence

[MIT](LICENSE), code, looks et bruitages compris. Les polices des titres sont celles de macOS et ne sont pas incluses.
