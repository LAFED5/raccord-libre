// Un style = un fichier JSON dans styles/ : des réglages, jamais de code.
// Il s'applique à n'importe quels rushs et donne un plan de montage que rendu.mjs sait rendre.
import fs from 'node:fs';
import path from 'node:path';
import { STYLES_DIR, LUTS_DIR, SFX_DIR, FORMATS } from './chemins.mjs';
import { TRANSITIONS } from './transitions.mjs';
import { EFFETS } from './effets.mjs';
import { PARAMS } from '../catalogue/index.mjs';

const CLES = ['$schema', 'id', 'nom', 'description', 'auteur', 'format', 'ips', 'duree_plan', 'look', 'grain', 'transitions', 'effets', 'titre', 'bruitages'];
const TITRE = {
  type: ['titre', 'accroche', 'label'],
  police: ['serif-italique', 'serif', 'serif-gras', 'didot-italique', 'sans-demi', 'sans-medium', 'sans-gras', 'sans-heavy'],
  couleur: ['creme', 'blanc', 'safran', 'rouge', 'sauge', 'noir'],
  accent: ['creme', 'blanc', 'safran', 'rouge', 'sauge', 'noir'],
  taille: [20, 260], y: [0.09, 0.7], voile: [0, 1], duree: [0.5, 6], filet: 'bool',
};
const sansExt = (d, e) => fs.readdirSync(d).filter((f) => f.endsWith(e)).map((f) => f.slice(0, -e.length));
const estObjet = (x) => x && typeof x === 'object' && !Array.isArray(x);
const entre = (v, a, b) => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b;

/** Rend la liste des erreurs (vide = style valide). */
export function verifierStyle(s, nomFichier) {
  const e = [];
  if (!estObjet(s)) return ['le fichier doit contenir un objet JSON'];
  for (const k of Object.keys(s)) if (!CLES.includes(k)) e.push(`clé inconnue : ${k}`);
  for (const k of ['id', 'nom', 'description', 'auteur']) if (typeof s[k] !== 'string' || !s[k].trim()) e.push(`${k} : texte obligatoire`);
  if (typeof s.id === 'string' && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s.id)) e.push('id : minuscules, chiffres et tirets seulement');
  if (nomFichier && s.id !== nomFichier) e.push(`id (${s.id}) doit être identique au nom du fichier (${nomFichier})`);
  if (s.format !== undefined && !FORMATS[s.format]) e.push(`format : ${Object.keys(FORMATS).join(', ')}`);
  if (s.ips !== undefined && ![24, 25, 30, 50, 60].includes(s.ips)) e.push('ips : 24, 25, 30, 50 ou 60');
  if (s.duree_plan !== undefined && !entre(s.duree_plan, 0.5, 30)) e.push('duree_plan : entre 0.5 et 30 secondes');
  if (s.grain !== undefined && !entre(s.grain, 0, 3)) e.push('grain : entre 0 et 3');
  if (s.bruitages !== undefined && typeof s.bruitages !== 'boolean') e.push('bruitages : true ou false');
  if (s.look !== undefined) {
    if (!estObjet(s.look)) e.push('look : { "lut": …, "force": … }');
    else {
      if (!sansExt(LUTS_DIR, '.cube').includes(s.look.lut)) e.push(`look.lut inconnue : ${s.look.lut}`);
      if (s.look.force !== undefined && !entre(s.look.force, 0, 1)) e.push('look.force : entre 0 et 1');
      for (const k of Object.keys(s.look)) if (!['lut', 'force'].includes(k)) e.push(`look.${k} : clé inconnue`);
    }
  }

  const reglages = (o, ou, sorte) => {
    const permis = PARAMS[sorte][o.id] || {};
    for (const [k, v] of Object.entries(o)) {
      if (k === 'id') continue;
      if (sorte === 'transition' && k === 'sfx') {
        if (v !== false && !(typeof v === 'string' && sansExt(SFX_DIR, '.wav').includes(v.replace(/\.wav$/, '')))) e.push(`${ou}.sfx inconnu : ${v}`);
        continue;
      }
      if (sorte === 'effet' && k === 'lut') { if (!sansExt(LUTS_DIR, '.cube').includes(v)) e.push(`${ou}.lut inconnue : ${v}`); continue; }
      const p = permis[k];
      if (!p) e.push(`${ou}.${k} : réglage inconnu pour « ${o.id} » (possibles : ${Object.keys(permis).join(', ') || 'aucun'})`);
      else if (p.type === 'choice') { if (!p.options.includes(v)) e.push(`${ou}.${k} : ${p.options.join(', ')}`); }
      else if (!entre(v, p.min, p.max)) e.push(`${ou}.${k} : entre ${p.min} et ${p.max}`);
    }
  };
  if (s.transitions !== undefined) {
    if (!Array.isArray(s.transitions)) e.push('transitions : liste');
    else s.transitions.forEach((t, i) => {
      if (t === null) return;
      const ou = `transitions[${i}]`;
      if (!estObjet(t) || !Object.hasOwn(TRANSITIONS, t.id)) e.push(`${ou} : transition inconnue`);
      else reglages(t, ou, 'transition');
    });
  }
  if (s.effets !== undefined) {
    if (!Array.isArray(s.effets) || !s.effets.every(Array.isArray)) e.push('effets : liste de listes (une par plan, puis ça recommence)');
    else s.effets.forEach((l, i) => l.forEach((f, j) => {
      const ou = `effets[${i}][${j}]`;
      if (!estObjet(f) || !(Object.hasOwn(EFFETS, f.id) || f.id === 'speed-ramp')) e.push(`${ou} : effet inconnu`);
      else reglages(f, ou, 'effet');
    }));
  }
  if (s.titre !== undefined) {
    if (!estObjet(s.titre)) e.push('titre : objet');
    else for (const [k, v] of Object.entries(s.titre)) {
      const r = Object.hasOwn(TITRE, k) ? TITRE[k] : null;
      if (!r) e.push(`titre.${k} : clé inconnue`);
      else if (r === 'bool') { if (typeof v !== 'boolean') e.push(`titre.${k} : true ou false`); }
      else if (typeof r[0] === 'number') { if (!entre(v, r[0], r[1])) e.push(`titre.${k} : entre ${r[0]} et ${r[1]}`); }
      else if (!r.includes(v)) e.push(`titre.${k} : ${r.join(', ')}`);
    }
  }
  return e;
}

export const listerStyles = () => fs.readdirSync(STYLES_DIR).filter((f) => f.endsWith('.json') && !f.startsWith('_')).sort();

/** Charge un style par son id, ou par un chemin vers un fichier .json. */
export function chargerStyle(ref) {
  const f = ref.endsWith('.json') ? path.resolve(ref) : path.join(STYLES_DIR, `${path.basename(ref)}.json`);
  if (!fs.existsSync(f)) throw new Error(`Style introuvable : ${ref} (voir « raccord styles »)`);
  let s;
  try { s = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (x) { throw new Error(`${path.basename(f)} n'est pas un JSON valide : ${x.message}`); }
  const err = verifierStyle(s, path.basename(f, '.json'));
  if (err.length) throw new Error(`Style « ${path.basename(f)} » invalide :\n  - ${err.join('\n  - ')}`);
  return s;
}

/** Applique un style à des rushs. Les listes d'effets et de transitions tournent en boucle. */
export function planDepuisStyle(s, rushs, { titre, musique } = {}) {
  const boucle = (l, i) => (l && l.length ? l[i % l.length] : null);
  const plan = {
    format: s.format || '9:16', ips: s.ips || 30,
    plans: rushs.map((src, i) => ({ src: path.resolve(src), debut: 0, fin: s.duree_plan || 3, effets: boucle(s.effets, i) || [] })),
    transitions: rushs.slice(1).map((_, i) => boucle(s.transitions, i)),
    son: { bruitages: s.bruitages !== false, ...(musique ? { musique: { src: path.resolve(musique), volume: 0.35 } } : {}) },
  };
  if (s.look) plan.look = s.look;
  if (s.grain) plan.grain = s.grain;
  if (titre) {
    const { duree = 2.2, ...carte } = s.titre || {};
    plan.textes = [{ carte: { type: 'accroche', ...carte, texte: titre }, debut: 0.15, fin: 0.15 + duree }];
  }
  return plan;
}
