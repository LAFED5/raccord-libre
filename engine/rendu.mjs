// Chaîne de rendu de Raccord : un plan de montage (JSON) → une vidéo finie.
// 1. chaque plan est mis au format, à la cadence, avec ses effets  → seg_i.mp4
// 2. chaque transition est rendue sur la fin de A et le début de B → tr_i.mp4
// 3. passe finale : corps + transitions mis bout à bout, look, grain, bruitages, musique, -14 LUFS
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { FFMPEG, FFPROBE, PYTHON, FORMATS, ROOT, dirs, cheminSfx } from './chemins.mjs';
import { TRANSITIONS, xfadeFilter } from './transitions.mjs';
import { EFFETS, dureeApresEffets } from './effets.mjs';

export function run(bin, args, { cwd } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { cwd });
    let err = '', out = '';
    p.stdout.on('data', (c) => (out += c));
    p.stderr.on('data', (c) => { err += c; if (err.length > 200000) err = err.slice(-100000); });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${path.basename(bin)} a échoué (${code}) : ${err.split('\n').filter(Boolean).slice(-6).join(' | ')}`))));
  });
}

export async function probe(file) {
  const out = await run(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height,r_frame_rate', '-of', 'json', file]);
  const j = JSON.parse(out);
  const v = (j.streams || []).find((s) => s.codec_type === 'video');
  const a = (j.streams || []).find((s) => s.codec_type === 'audio');
  const [n, d] = String(v?.r_frame_rate || '30/1').split('/').map(Number);
  return { dur: Number(j.format?.duration) || 0, hasAudio: !!a, w: v?.width || 0, h: v?.height || 0, fps: d ? n / d : 30 };
}

const IMG = /\.(png|jpe?g|webp|heic)$/i;
const r3 = (x) => Math.round(x * 1000) / 1000;

function encodeArgs(apercu, final = false) {
  if (final) return ['-c:v', 'libx264', '-preset', apercu ? 'veryfast' : 'slow', '-crf', apercu ? '21' : '17', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', apercu ? '160k' : '256k'];
  return ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', apercu ? '18' : '11', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le'];
}

/** Rampe de vitesse : découpe le plan en morceaux joués à des vitesses différentes. */
function rampe(p, dur) {
  const a = Math.max(0, Number(p.a ?? dur * 0.3)), d = Math.max(0.1, Number(p.d ?? dur * 0.3)), x = Math.max(0.25, Math.min(4, Number(p.vitesse ?? 2.5)));
  return [[0, a, 1], [a, Math.min(dur, a + d), x], [Math.min(dur, a + d), dur, 1]].filter(([s, e]) => e - s > 0.04);
}
const atempo = (x) => { const f = []; let v = x; while (v > 2) { f.push('atempo=2'); v /= 2; } while (v < 0.5) { f.push('atempo=0.5'); v /= 0.5; } f.push(`atempo=${v.toFixed(4)}`); return f.join(','); };

async function normaliser(plan, i, ctx) {
  const { W, H, fps, apercu, work } = ctx;
  const src = plan.src;
  const info = IMG.test(src) ? { dur: 0, hasAudio: false } : await probe(src);
  const debut = Math.max(0, Number(plan.debut) || 0);
  let fin = Number(plan.fin) || 0;
  if (IMG.test(src)) fin = fin || debut + 3; else fin = Math.min(fin || info.dur, info.dur || fin);
  let dur = Math.max(0.2, fin - debut);
  const effets = (plan.effets || []).filter((e) => e && (EFFETS[e.id] || e.id === 'speed-ramp'));
  const ramp = effets.find((e) => e.id === 'speed-ramp');

  const inArgs = IMG.test(src) ? ['-loop', '1', '-t', String(dur), '-i', src] : ['-ss', String(debut), '-t', String(dur), '-i', src];
  const g = [];
  g.push(`[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},fps=${fps},setsar=1,format=yuv420p[v0]`);
  const vol = plan.volume !== undefined ? `,volume=${Number(plan.volume)}` : '';
  g.push(info.hasAudio ? `[0:a]aresample=48000,aformat=channel_layouts=stereo${vol},apad,atrim=0:${dur}[a0]` : `[1:a]atrim=0:${dur}[a0]`);
  let vl = 'v0', al = 'a0', n = 0;

  if (ramp) {
    const parts = rampe(ramp, dur);
    g.push(`[${vl}]split=${parts.length}${parts.map((_, k) => `[rv${k}]`).join('')}`);
    g.push(`[${al}]asplit=${parts.length}${parts.map((_, k) => `[ra${k}]`).join('')}`);
    parts.forEach(([s, e, x], k) => {
      g.push(`[rv${k}]trim=${s}:${e},setpts=(PTS-STARTPTS)/${x}[rvo${k}]`);
      g.push(`[ra${k}]atrim=${s}:${e},asetpts=PTS-STARTPTS,${atempo(x)}[rao${k}]`);
    });
    g.push(`${parts.map((_, k) => `[rvo${k}][rao${k}]`).join('')}concat=n=${parts.length}:v=1:a=1[vr][ar]`);
    vl = 'vr'; al = 'ar';
    dur = parts.reduce((t, [s, e, x]) => t + (e - s) / x, 0);
  }

  const c = { W, H, fps, dur };
  for (const ef of effets) {
    if (ef.id === 'speed-ramp') continue;
    const def = EFFETS[ef.id];
    const o = `e${++n}`;
    g.push(def.graph(c, ef)(vl, o));
    vl = o;
    if (def.audio) { g.push(`[${al}]${def.audio(c, ef)}[ea${n}]`); al = `ea${n}`; }
  }
  const total = dureeApresEffets(dur, effets.filter((e) => e.id !== 'speed-ramp'), c);
  g.push(`[${vl}]format=yuv420p[vout]`);
  g.push(`[${al}]apad[aout]`);

  const out = path.join(work, `seg_${i}.mov`);
  await run(FFMPEG, ['-y', '-v', 'error', ...inArgs, '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
    '-filter_complex', g.join(';'), '-map', '[vout]', '-map', '[aout]', '-t', String(r3(total)), '-r', String(fps), ...encodeArgs(apercu), out]);
  const p = await probe(out);
  return { file: out, dur: p.dur || total, src, debut, fin };
}

async function rendreTransition(k, seg1, seg2, tr, ctx) {
  const { W, H, fps, apercu, work } = ctx;
  const def = TRANSITIONS[tr.id];
  const d = r3(Math.max(2 / fps, Math.min(Number(tr.duree) || def.duree, seg1.dur * 0.45, seg2.dur * 0.45)));
  const out = path.join(work, `tr_${k}.mov`);
  const inputs = ['-ss', String(r3(seg1.dur - d)), '-t', String(d), '-i', seg1.file, '-t', String(d), '-i', seg2.file];
  const audio = `[0:a]asetpts=PTS-STARTPTS[x0];[1:a]asetpts=PTS-STARTPTS[x1];[x0][x1]acrossfade=d=${d}:c1=tri:c2=tri[aout]`;
  let graph;
  if (def.type === 'masque') {
    const mdir = path.join(work, `masque_${k}`);
    const logo = tr.logo && fs.existsSync(tr.logo) ? tr.logo : path.join(ROOT, 'assets', 'logo-demo.png');
    const nb = Number(await run(PYTHON, [path.join(ROOT, 'engine', 'masques.py'), def.script, logo, String(W), String(H), String(fps), String(d), mdir]));
    inputs.push('-framerate', String(fps), '-i', path.join(mdir, 'm_%04d.png'), '-framerate', String(fps), '-i', path.join(mdir, 'o_%04d.png'));
    graph = `[0:v]setpts=PTS-STARTPTS,format=gbrp[a];[1:v]setpts=PTS-STARTPTS,format=gbrp[b];[2:v]format=gray,scale=${W}:${H},format=gbrp[m];` +
      `[a][b][m]maskedmerge[mm];[3:v]format=rgba[ov];[mm][ov]overlay=format=auto:shortest=1,trim=end_frame=${nb},format=yuv420p[vout];${audio}`;
  } else {
    graph = `[0:v]setpts=PTS-STARTPTS[a];[1:v]setpts=PTS-STARTPTS[b];${xfadeFilter(tr.id, d, tr)}[vout];${audio}`;
  }
  await run(FFMPEG, ['-y', '-v', 'error', ...inputs, '-filter_complex', graph, '-map', '[vout]', '-map', '[aout]', '-t', String(d), '-r', String(fps), ...encodeArgs(apercu), out]);
  return { file: out, dur: d, id: tr.id };
}

/**
 * @param {object} plan  { format, ips, plans:[{src,debut,fin,effets}], transitions:[{id,duree,...}|null], look, grain, son }
 * @param {object} o     { apercu, sortie, onEtape(texte, fraction) }
 */
export async function rendre(plan, o = {}) {
  const apercu = !!o.apercu;
  let [W, H] = FORMATS[plan.format] || FORMATS['9:16'];
  if (apercu) { W = Math.round(W / 2 / 2) * 2; H = Math.round(H / 2 / 2) * 2; }
  const fps = Number(plan.ips) || 30;
  const id = o.id || crypto.randomBytes(5).toString('hex');
  const work = path.join(dirs.travail, id);
  fs.mkdirSync(work, { recursive: true });
  const ctx = { W, H, fps, apercu, work };
  const plans = (plan.plans || []).filter((p) => p && p.src && fs.existsSync(p.src));
  if (!plans.length) throw new Error('Aucun plan lisible dans ce montage.');
  const trs = plan.transitions || [];
  const etapes = plans.length + trs.filter(Boolean).length + 1;
  let fait = 0;
  const step = (t) => o.onEtape && o.onEtape(t, fait++ / etapes);

  const segs = [];
  for (let i = 0; i < plans.length; i++) {
    step(`Plan ${i + 1} : format, cadence et effets`);
    segs.push(await normaliser(plans[i], i, ctx));
  }

  const tr = [];
  for (let k = 0; k < segs.length - 1; k++) {
    const t = trs[k];
    if (t && t.id && TRANSITIONS[t.id]) {
      step(`Transition ${k + 1} : ${t.id}`);
      tr.push(await rendreTransition(k, segs[k], segs[k + 1], t, ctx));
    } else tr.push(null);
  }

  // Morceaux bout à bout : corps de chaque plan + transitions entre eux.
  const pieces = [];
  let T = 0;
  const sfx = [];
  segs.forEach((s, i) => {
    const avant = i > 0 && tr[i - 1] ? tr[i - 1].dur : 0;
    const apres = tr[i] ? tr[i].dur : 0;
    const a = avant, b = Math.max(a + 1 / fps, s.dur - apres);
    pieces.push({ type: 'plan', index: i, file: s.file, in: r3(a), out: r3(b), start: r3(T), src: s.src, srcIn: s.debut });
    T += b - a;
    if (tr[i]) {
      const t = trs[i];
      pieces.push({ type: 'transition', index: i, id: tr[i].id, file: tr[i].file, in: 0, out: tr[i].dur, start: r3(T) });
      T += tr[i].dur;
      const son = t.sfx === false ? null : (t.sfx || TRANSITIONS[t.id].sfx);
      if (son && plan.son?.bruitages !== false) sfx.push({ file: cheminSfx(son), at: Math.max(0, T - tr[i].dur * 0.5 - 0.18), gain: Number(t.volumeSfx ?? 0.55) });
    } else if (i < segs.length - 1 && trs[i] && trs[i].sfx && plan.son?.bruitages !== false) {
      sfx.push({ file: cheminSfx(trs[i].sfx), at: Math.max(0, T - 0.05), gain: 0.5 });
    }
  });
  for (const ev of plan.son?.evenements || []) if (ev.fichier) sfx.push({ file: cheminSfx(ev.fichier), at: Number(ev.t) || 0, gain: Number(ev.volume ?? 0.6) });
  const total = T;

  step('Assemblage, look, son et export');
  const files = [...new Set(pieces.map((p) => p.file))];
  const inputs = files.flatMap((f) => ['-i', f]);
  const g = [];
  pieces.forEach((p, k) => {
    const n = files.indexOf(p.file);
    g.push(`[${n}:v]trim=${p.in}:${p.out},setpts=PTS-STARTPTS[pv${k}]`);
    g.push(`[${n}:a]atrim=${p.in}:${p.out},asetpts=PTS-STARTPTS[pa${k}]`);
  });
  g.push(`${pieces.map((_, k) => `[pv${k}][pa${k}]`).join('')}concat=n=${pieces.length}:v=1:a=1[vc][ac]`);
  let vl = 'vc';
  const c = { W, H, fps, dur: total };
  const glob = [];
  if (plan.look?.lut) glob.push({ id: 'look', lut: plan.look.lut, force: plan.look.force ?? 0.7 });
  for (const ef of plan.effetsGlobaux || []) if (EFFETS[ef.id]) glob.push(ef);
  if (plan.grain) glob.push({ id: 'film-grain', force: Number(plan.grain) || 1 });
  glob.forEach((ef, k) => { const o2 = `g${k}`; g.push(EFFETS[ef.id].graph(c, ef)(vl, o2)); vl = o2; });
  g.push(`[${vl}]format=yuv420p[vbase]`);

  // Son : voix + bruitages + musique (baissée sous la voix), puis -14 LUFS.
  // un souffle inaudible (-100 dB) évite que la normalisation ne divise par zéro sur un silence parfait
  inputs.push('-f', 'lavfi', '-i', `anoisesrc=r=48000:a=0.00001:c=pink:d=${r3(total + 1)}`);
  let idx = files.length + 1;
  g.push(`[${files.length}:a]aformat=channel_layouts=stereo[souffle]`);
  const mixes = ['[voix]', '[souffle]'];
  const sfxOk = sfx.filter((s) => fs.existsSync(s.file));
  const music = plan.son?.musique?.src && fs.existsSync(plan.son.musique.src) ? plan.son.musique : null;
  g.push(`[ac]asplit=2[voix][cle]`);
  sfxOk.forEach((s, k) => {
    inputs.push('-i', s.file);
    const ms = Math.round(s.at * 1000);
    g.push(`[${idx++}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${s.gain},adelay=${ms}|${ms}[s${k}]`);
    mixes.push(`[s${k}]`);
  });
  if (music) {
    inputs.push('-stream_loop', '-1', '-ss', String(Number(music.debut) || 0), '-i', music.src);
    g.push(`[${idx++}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=0:${r3(total)},volume=${Number(music.volume ?? 0.35)},afade=t=in:d=0.6,afade=t=out:st=${Math.max(0, r3(total - 1.2))}:d=1.2[mus]`);
    g.push(`[mus][cle]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=350[musd]`);
    mixes.push('[musd]');
  } else g.push('[cle]anullsink');
  g.push(`${mixes.join('')}amix=inputs=${mixes.length}:normalize=0:duration=first,atrim=0:${r3(total)}${plan.son?.normaliser === false ? '' : ',loudnorm=I=-14:TP=-1.5:LRA=11'},aresample=48000[aout]`);

  // Titres : cartes mises en page par titres.py (zones sûres vérifiées), posées par-dessus l'étalonnage.
  const textes = (plan.textes || []).filter((t) => t && (t.png || t.carte) && Number(t.fin) > Number(t.debut));
  const rapportTitres = [];
  if (textes.some((t) => t.carte)) {
    const cartes = textes.filter((t) => t.carte).map((t, i) => ({ id: `t${i}`, ...t.carte, _t: t }));
    const dossier = path.join(work, 'titres');
    fs.writeFileSync(path.join(work, 'cartes.json'), JSON.stringify(cartes.map(({ _t, ...c }) => c)));
    const rep = JSON.parse(await run(PYTHON, [path.join(ROOT, 'engine', 'titres.py'), path.join(work, 'cartes.json'), String(W), String(H), dossier]));
    rapportTitres.push(...rep);
    cartes.forEach((c) => { c._t.png = path.join(dossier, `${c.id}.png`); });
  }
  let tl = 'vbase';
  textes.forEach((t, k) => {
    const d0 = r3(Number(t.debut)), d1 = r3(Math.min(total, Number(t.fin))), dur = r3(d1 - d0);
    if (dur <= 0) return;
    inputs.push('-loop', '1', '-framerate', String(fps), '-t', String(dur), '-i', t.png);
    const a = t.anim || 'monte', fi = Math.min(0.35, dur / 3), fo = t.sortie === false ? 0 : Math.min(0.3, dur / 3);
    const fades = a === 'net' ? '' : `,fade=t=in:st=0:d=${fi}:alpha=1${fo ? `,fade=t=out:st=${r3(dur - fo)}:d=${fo}:alpha=1` : ''}`;
    g.push(`[${idx++}:v]format=rgba${fades},setpts=PTS-STARTPTS+${d0}/TB[tx${k}]`);
    const y = a === 'monte' ? `'if(lt(t-${d0},0.45),${Math.round(H * 0.022)}*pow(1-(t-${d0})/0.45,3),0)'` : '0';
    g.push(`[${tl}][tx${k}]overlay=x=0:y=${y}:eof_action=pass:enable='between(t,${d0},${d1})'[to${k}]`);
    tl = `to${k}`;
  });
  g.push(`[${tl}]null[vout]`);

  const sortie = o.sortie || path.join(dirs.rendus, `raccord-${id}.mp4`);
  await run(FFMPEG, ['-y', '-v', 'error', ...inputs, '-filter_complex', g.join(';'), '-map', '[vout]', '-map', '[aout]', '-r', String(fps), ...encodeArgs(apercu, true), sortie]);
  o.onEtape && o.onEtape('Terminé', 1);
  const timeline = { id, W, H, fps, total: r3(total), titres: rapportTitres, pieces, sfx: sfxOk.map((s) => ({ file: s.file, at: r3(s.at) })), work };
  fs.writeFileSync(path.join(work, 'timeline.json'), JSON.stringify({ plan, timeline }, null, 2));
  return { fichier: sortie, timeline };
}
