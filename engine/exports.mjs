// Exports vers les logiciels de montage :
//  - XML (Final Cut Pro 7 « xmeml ») : s’ouvre dans Premiere Pro et DaVinci Resolve
// Les plans gardent leurs coupes (modifiables), les transitions arrivent déjà rendues en clips.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { probe } from './rendu.mjs';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fileUrl = (p) => 'file://' + encodeURI(p).replace(/#/g, '%23').replace(/\?/g, '%3F');

/** Copie les morceaux à côté de l’export pour que le projet reste lisible même si Raccord nettoie. */
function rassembler(timeline, dossier) {
  fs.mkdirSync(path.join(dossier, 'medias'), { recursive: true });
  const map = new Map();
  for (const p of timeline.pieces) {
    if (map.has(p.file)) continue;
    const dst = path.join(dossier, 'medias', path.basename(p.file));
    fs.copyFileSync(p.file, dst);
    map.set(p.file, dst);
  }
  const sfx = timeline.sfx.filter((s) => fs.existsSync(s.file)).map((s) => {
    const dst = path.join(dossier, 'medias', 'sfx-' + path.basename(s.file));
    if (!fs.existsSync(dst)) fs.copyFileSync(s.file, dst);
    return { ...s, file: dst };
  });
  return { map, sfx };
}

export async function exporterXML(timeline, dossier, nom = 'Raccord') {
  const { map, sfx } = rassembler(timeline, dossier);
  const fps = Math.round(timeline.fps);
  const fr = (s) => Math.round(s * fps);
  const rate = `<rate><timebase>${fps}</timebase><ntsc>FALSE</ntsc></rate>`;
  const durs = new Map();
  for (const f of new Set([...map.values(), ...sfx.map((s) => s.file)])) durs.set(f, (await probe(f)).dur);

  const fileDecl = new Set();
  const fileTag = (f, audioOnly = false) => {
    const id = 'file-' + crypto.createHash('md5').update(f).digest('hex').slice(0, 10);
    if (fileDecl.has(id)) return `<file id="${id}"/>`;
    fileDecl.add(id);
    const media = audioOnly
      ? `<media><audio><samplecharacteristics><samplerate>48000</samplerate><depth>16</depth></samplecharacteristics><channelcount>2</channelcount></audio></media>`
      : `<media><video><samplecharacteristics>${rate}<width>${timeline.W}</width><height>${timeline.H}</height></samplecharacteristics></video><audio><samplecharacteristics><samplerate>48000</samplerate><depth>16</depth></samplecharacteristics><channelcount>2</channelcount></audio></media>`;
    return `<file id="${id}"><name>${esc(path.basename(f))}</name><pathurl>${esc(fileUrl(f))}</pathurl>${rate}<duration>${fr(durs.get(f) || 0)}</duration>${media}</file>`;
  };

  let v = '', a = '', s2 = '', n = 0;
  for (const p of timeline.pieces) {
    const f = map.get(p.file);
    const start = fr(p.start), end = start + fr(p.out - p.in);
    const name = p.type === 'transition' ? `Transition · ${p.id}` : `Plan ${p.index + 1}`;
    const ft = fileTag(f);
    v += `<clipitem id="v${++n}"><name>${esc(name)}</name><duration>${fr(durs.get(f))}</duration>${rate}<start>${start}</start><end>${end}</end><in>${fr(p.in)}</in><out>${fr(p.out)}</out>${ft}<labels><label2>${p.type === 'transition' ? 'Mango' : 'Iris'}</label2></labels></clipitem>`;
    a += `<clipitem id="a${n}"><name>${esc(name)}</name><duration>${fr(durs.get(f))}</duration>${rate}<start>${start}</start><end>${end}</end><in>${fr(p.in)}</in><out>${fr(p.out)}</out><file id="${ft.match(/id="([^"]+)"/)[1]}"/><sourcetrack><mediatype>audio</mediatype><trackindex>1</trackindex></sourcetrack></clipitem>`;
  }
  sfx.forEach((s, k) => {
    const d = durs.get(s.file) || 0.5;
    s2 += `<clipitem id="s${k}"><name>${esc(path.basename(s.file))}</name><duration>${fr(d)}</duration>${rate}<start>${fr(s.at)}</start><end>${fr(s.at) + fr(d)}</end><in>0</in><out>${fr(d)}</out>${fileTag(s.file, true)}<sourcetrack><mediatype>audio</mediatype><trackindex>1</trackindex></sourcetrack></clipitem>`;
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE xmeml>
<xmeml version="4"><sequence id="seq-raccord"><name>${esc(nom)}</name><duration>${fr(timeline.total)}</duration>${rate}
<media><video><format><samplecharacteristics>${rate}<width>${timeline.W}</width><height>${timeline.H}</height><pixelaspectratio>square</pixelaspectratio></samplecharacteristics></format>
<track>${v}</track></video>
<audio><numOutputChannels>2</numOutputChannels><track>${a}</track><track>${s2}</track></audio></media></sequence></xmeml>`;
  const out = path.join(dossier, `${nom}.xml`);
  fs.writeFileSync(out, xml);
  return out;
}

