---
name: raccord-libre
description: Monte des rushs en vidéo verticale avec le projet open source Raccord (styles partagés, transitions, effets, looks, bruitages, rendu ffmpeg local). Utiliser quand on demande de monter des vidéos avec un style Raccord ou d'en créer un nouveau.
---

Travaille dans le dossier du dépôt Raccord (demande son emplacement si tu ne le connais pas).

1. `node bin/raccord.mjs styles` : choisis le style adapté au sujet.
2. Rends un aperçu : `node bin/raccord.mjs monter --style <id> <rushs> --titre "…" --apercu -o apercu.mp4`. Montre-le avant le rendu final sans `--apercu`.
3. Pour choisir des passages précis, écris un plan JSON (voir `docs/plan.md`) puis `raccord rendre`.
4. Pour créer un style, pars de `styles/_modele.json`, puis lance `verifier` et `demo`.

Garde les transitions marquées pour les moments forts. Raccord ne coupe pas les silences et ne transcrit pas la voix : dis-le si on te le demande.
