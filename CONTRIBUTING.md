# Contribuer

Merci de passer par ici. La contribution la plus simple est d'**ajouter un style**, sans écrire de code.

## Ajouter un style

1. Copie `styles/_modele.json` vers `styles/ton-style.json`. L'`id` doit être le nom du fichier.
2. Change les réglages. `node bin/raccord.mjs liste` donne les transitions et les effets, `node bin/raccord.mjs fiche whip-pan` donne leurs réglages. Les looks sont dans `assets/luts`.
3. Contrôle : `node bin/raccord.mjs verifier`
4. Regarde le résultat : `node bin/raccord.mjs demo --style ton-style`
5. Ouvre une pull request avec une capture ou une courte vidéo.

`transitions` et `effets` tournent en boucle : avec deux transitions et cinq rushs, elles alternent. `null` veut dire coupe franche. `effets` contient une liste par plan.

### Ce qu'on regarde

- Le style a une intention claire et ne double pas un style existant.
- Le titre reste lisible et dans la zone sûre.
- La description dit pour quel type de vidéo il est fait.

Un style qui ne change qu'un chiffre d'un autre style sera refusé, avec une explication. On préfère peu de styles, mais utiles.

## Ajouter une transition ou un effet

- Transition : une fonction dans `engine/transitions.mjs` et une entrée dans `TRANSITIONS`. N'utilise jamais `st()` et `ld()` : ces variables se mélangent entre les fils d'exécution de ffmpeg.
- Effet : une entrée dans `engine/effets.mjs`. Les mélanges « screen » se font en `gbrp`, sinon les couleurs virent au rose.
- Ajoute sa fiche dans `catalogue/techniques.json`, avec ses réglages et leurs limites.

## Tester

```bash
npm test
```

Les tests rendent chaque style, chaque transition et chaque effet en petit format.

## Droits

N'ajoute que ce que tu as fabriqué ou ce que sa licence permet de redistribuer sous MIT. Pas de musique du commerce, pas de LUT achetée, pas de vidéo où une personne n'a pas donné son accord. En contribuant, tu acceptes la licence MIT.

## Respect

On critique le travail, jamais la personne. Le harcèlement et les propos discriminatoires entraînent une exclusion.
