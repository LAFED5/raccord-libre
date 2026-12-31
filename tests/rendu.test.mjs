// Rend chaque style, chaque transition et chaque effet sur de tout petits plans fabriqués.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'raccord-test-'));
process.env.RACCORD_DATA = tmp;
const { FFMPEG, FORMATS } = await import('../engine/chemins.mjs');
FORMATS.test = [360, 640];
const { rendre, probe, run } = await import('../engine/rendu.mjs');
const { TRANSITIONS } = await import('../engine/transitions.mjs');
const { EFFETS } = await import('../engine/effets.mjs');
const { chargerStyle, listerStyles, planDepuisStyle } = await import('../engine/styles.mjs');

const rush = (n) => path.join(tmp, `${n}.mp4`);
test.before(() => Promise.all([['a', 'testsrc2', 440], ['b', 'smptebars', 660], ['c', 'mandelbrot', 880]].map(([n, src, hz]) =>
  run(FFMPEG, ['-y', '-v', 'error', '-f', 'lavfi', '-i', `${src}=s=360x640:r=30`, '-f', 'lavfi', '-i', `sine=f=${hz}`, '-t', '1.6', '-pix_fmt', 'yuv420p', '-c:a', 'aac', rush(n)]))));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

async function rendu(plan, nom) {
  const r = await rendre({ ...plan, format: 'test' }, { apercu: true, sortie: rush(`sortie-${nom}`) });
  const p = await probe(r.fichier);
  assert.ok(p.hasAudio && p.w === 180 && p.h === 320, `${nom} : ${JSON.stringify(p)}`);
  assert.ok(Math.abs(p.dur - r.timeline.total) < 0.15, `${nom} : durée ${p.dur} au lieu de ${r.timeline.total}`);
  await run(FFMPEG, ['-v', 'error', '-xerror', '-i', r.fichier, '-f', 'null', '-']);
  return r;
}

test('chaque style rend une vidéo lisible', { concurrency: 2 }, async (t) => {
  await Promise.all(listerStyles().map((f) => t.test(f, async () => {
    const s = chargerStyle(f.replace('.json', ''));
    const r = await rendu({ ...planDepuisStyle(s, [rush('a'), rush('b'), rush('c')], { titre: 'Un *titre* de test' }), ips: 30 }, s.id);
    assert.ok(r.timeline.titres.every((x) => x.zone_sure), 'titre hors zone sûre');
  })));
});
test('chaque transition se rend', { concurrency: 2 }, async (t) => {
  await Promise.all(Object.keys(TRANSITIONS).map((id) => t.test(id, () =>
    rendu({ plans: [{ src: rush('a'), fin: 1 }, { src: rush('b'), fin: 1 }], transitions: [{ id, duree: 0.4 }] }, `t-${id}`))));
});
test('chaque effet se rend', { concurrency: 2 }, async (t) => {
  await Promise.all([...Object.keys(EFFETS), 'speed-ramp'].map((id) => t.test(id, () =>
    rendu({ plans: [{ src: rush('a'), fin: 1, effets: [{ id }] }] }, `e-${id}`))));
});
