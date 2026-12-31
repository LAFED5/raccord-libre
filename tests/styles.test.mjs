import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, SFX_DIR, LUTS_DIR } from '../engine/chemins.mjs';
import { FICHES } from '../catalogue/index.mjs';
import { TRANSITIONS } from '../engine/transitions.mjs';
import { EFFETS } from '../engine/effets.mjs';
import { chargerStyle, listerStyles, verifierStyle, planDepuisStyle } from '../engine/styles.mjs';

const modele = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'styles', '_modele.json'), 'utf8'));

test('tous les styles sont valides', () => { for (const f of listerStyles()) chargerStyle(f.replace('.json', '')); });
test('le modèle est valide', () => assert.deepEqual(verifierStyle(modele()), []));
test('les erreurs sont refusées', () => {
  const refuse = (modif) => { const s = modele(); modif(s); assert.ok(verifierStyle(s).length, modif.toString()); };
  refuse((s) => { s.transitions = [{ id: 'inexistante' }]; });
  refuse((s) => { s.transitions = [{ id: 'constructor' }]; });
  refuse((s) => { s.transitions = [{ id: 'whip-pan', duree: "1:expr='0'" }]; });
  refuse((s) => { s.transitions = [{ id: 'logo-replace', logo: '/etc/hosts' }]; });
  refuse((s) => { s.effets = [[{ id: 'zoom-sec', zoom: 99 }]]; });
  refuse((s) => { s.look.lut = '../../secret'; });
  refuse((s) => { s.titre.police = '/tmp/police.ttf'; });
  refuse((s) => { s.titre.constructor = 1; });
  refuse((s) => { s.commande = 'rm'; });
  refuse((s) => { delete s.auteur; });
});
test('le catalogue ne cite que des sons, looks et techniques présents', () => {
  const sons = new Set(fs.readdirSync(SFX_DIR));
  for (const t of Object.values(TRANSITIONS)) if (t.sfx) assert.ok(sons.has(t.sfx), t.sfx);
  for (const f of FICHES) {
    for (const s of f.sfx || []) assert.ok(sons.has(s), `${f.id} : ${s}`);
    if (f.moteur.transition) assert.ok(TRANSITIONS[f.moteur.transition], f.id);
    if (f.moteur.effet) assert.ok(EFFETS[f.moteur.effet] || f.moteur.effet === 'speed-ramp', f.id);
    if (f.moteur.lut) assert.ok(fs.existsSync(path.join(LUTS_DIR, `${f.moteur.lut}.cube`)), f.id);
  }
});
test('les listes tournent en boucle sur les rushs', () => {
  const p = planDepuisStyle(modele(), ['a', 'b', 'c', 'd'], { titre: 'Salut' });
  assert.equal(p.plans.length, 4);
  assert.deepEqual(p.transitions.map((t) => t?.id ?? null), ['whip-pan', null, 'whip-pan']);
  assert.equal(p.textes[0].carte.texte, 'Salut');
});
