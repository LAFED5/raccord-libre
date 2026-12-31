#!/usr/bin/env node
// Raccord en ligne de commande.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { FICHES, parId } from '../catalogue/index.mjs';
import { rendre } from '../engine/rendu.mjs';
import { exporterXML } from '../engine/exports.mjs';
import { chargerStyle, listerStyles, planDepuisStyle } from '../engine/styles.mjs';
import { demos } from '../engine/demo.mjs';

const AIDE = `Raccord : monte des vidéos verticales avec des styles partagés

  raccord styles                                   les styles disponibles
  raccord monter --style <id> <rush…> [-o sortie.mp4] [--titre "…"] [--musique f.mp3] [--apercu]
  raccord demo --style <id> [-o sortie.mp4] [--apercu]   essaie un style sans aucun rush
  raccord verifier [fichier.json…]                 contrôle un ou tous les styles
  raccord liste [transitions|mouvements|effets…]   les techniques du moteur
  raccord fiche <id>                               une technique en détail
  raccord rendre <plan.json> [-o sortie.mp4] [--apercu]  un plan de montage écrit à la main
  raccord xml <dossier_de_travail> <dossier_sortie>      export Premiere Pro / DaVinci Resolve`;

const [cmd, ...reste] = process.argv.slice(2);
const { values: o, positionals: args } = parseArgs({
  args: reste, allowPositionals: true,
  options: { style: { type: 'string', short: 's' }, sortie: { type: 'string', short: 'o' }, titre: { type: 'string' }, musique: { type: 'string' }, apercu: { type: 'boolean', default: false } },
});
const etape = (t, f) => process.stderr.write(`[${Math.round(f * 100)}%] ${t}\n`);
const existe = (f) => { if (!fs.existsSync(f)) throw new Error(`Fichier introuvable : ${f}`); return f; };

async function lancer(plan, sortie) {
  const r = await rendre(plan, { apercu: o.apercu, sortie: path.resolve(sortie), onEtape: etape });
  for (const t of r.timeline.titres) if (!t.zone_sure) process.stderr.write('Attention : le titre sort de la zone sûre (boutons et légende de Reels / TikTok).\n');
  console.log(JSON.stringify({ fichier: r.fichier, duree: r.timeline.total, travail: r.timeline.work }, null, 2));
}

const commandes = {
  styles() {
    for (const f of listerStyles()) { const s = chargerStyle(f.replace('.json', '')); console.log(`- ${s.id} · ${s.nom} (${s.auteur}) : ${s.description}`); }
  },
  async monter() {
    if (!o.style || !args.length) throw new Error('Il faut --style <id> et au moins un rush.');
    args.forEach(existe); if (o.musique) existe(o.musique);
    await lancer(planDepuisStyle(chargerStyle(o.style), args, o), o.sortie || `raccord-${path.basename(o.style, '.json')}.mp4`);
  },
  async demo() {
    if (!o.style) throw new Error('Il faut --style <id>.');
    const s = chargerStyle(o.style), d = await demos();
    await lancer(planDepuisStyle(s, [d['demo-a'], d['demo-b'], d['demo-c']], { titre: o.titre || (s.titre ? 'Voici *le style*' : undefined) }), o.sortie || `demo-${s.id}.mp4`);
  },
  verifier() {
    const l = args.length ? args : listerStyles().map((f) => f.replace('.json', ''));
    let ko = 0;
    for (const f of l) { try { const s = chargerStyle(f); console.log(`OK  ${s.id}`); } catch (e) { ko++; console.log(`NON ${e.message}`); } }
    if (ko) process.exitCode = 1;
  },
  liste() {
    for (const cat of [...new Set(FICHES.map((f) => f.cat))]) {
      if (args[0] && args[0] !== cat) continue;
      console.log(`\n## ${cat}`);
      for (const f of FICHES.filter((x) => x.cat === cat)) console.log(`- ${f.id} · ${f.nom} : ${f.fr} [${f.moteur.transition ? 'transition' : 'effet'} ${f.moteur.transition || f.moteur.effet}]`);
    }
  },
  fiche() {
    if (!Object.hasOwn(parId, args[0] || '')) throw new Error(`Fiche inconnue : ${args[0]} (voir « raccord liste »)`);
    console.log(JSON.stringify(parId[args[0]], null, 2));
  },
  async rendre() {
    const plan = JSON.parse(fs.readFileSync(existe(args[0] || ''), 'utf8'));
    for (const p of plan.plans || []) existe(p.src);
    await lancer(plan, o.sortie || args[0].replace(/\.json$/, '') + '.mp4');
  },
  async xml() {
    const { timeline } = JSON.parse(fs.readFileSync(path.join(existe(args[0] || ''), 'timeline.json'), 'utf8'));
    console.log(await exporterXML(timeline, path.resolve(args[1] || '.'), 'Raccord'));
  },
};
if (!Object.hasOwn(commandes, cmd || '')) { console.log(AIDE); process.exitCode = cmd && cmd !== 'aide' ? 1 : 0; }
else try { await commandes[cmd](); } catch (e) { console.error('Erreur :', e.message); process.exitCode = 1; }
