import fs from 'node:fs';

/** Les techniques que le moteur sait rendre : explication, réglages, recettes, bruitages. */
export const FICHES = JSON.parse(fs.readFileSync(new URL('./techniques.json', import.meta.url), 'utf8'));
export const parId = Object.fromEntries(FICHES.map((f) => [f.id, f]));

/** Réglages acceptés par chaque transition et chaque effet, d'après les fiches. */
export const PARAMS = { transition: {}, effet: {} };
for (const f of FICHES) {
  const sorte = f.moteur.transition ? 'transition' : 'effet';
  const cible = (PARAMS[sorte][f.moteur[sorte]] ??= {});
  for (const p of f.params || []) cible[p.k] ??= p;
}
