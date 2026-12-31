# Écrire un plan de montage

Un plan choisit les passages de chaque rush. Enregistre-le en `plan.json`, puis lance `node bin/raccord.mjs rendre plan.json -o reel.mp4`.

```json
{
  "format": "9:16",
  "ips": 30,
  "plans": [
    { "src": "/chemin/plan1.mp4", "debut": 2, "fin": 5.5, "effets": [{ "id": "zoom-sec", "zoom": 1.22, "a": 1.2 }] },
    { "src": "/chemin/plan2.mov", "debut": 0, "fin": 4 }
  ],
  "transitions": [{ "id": "stadium-reveal", "duree": 0.8 }],
  "look": { "lut": "tirage-cinema", "force": 0.7 },
  "son": { "bruitages": true }
}
```

- Les temps sont en secondes. Ceux des effets partent du début du plan.
- `transitions` contient une entrée par raccord, donc un de moins que le nombre de plans. `null` fait une coupe franche.
- `logo-match-cut` et `logo-replace` prennent aussi `"logo": "/chemin/logo.png"` (PNG transparent).

La commande affiche un dossier de travail. Pour l'ouvrir dans Premiere Pro ou DaVinci Resolve : `node bin/raccord.mjs xml <dossier_de_travail> <dossier_sortie>`.
