// Effets posés sur un plan (zooms, mouvements, matière, vitesse).
// Chaque effet reçoit le libellé d'entrée et de sortie et rend un morceau de graphe ffmpeg.
// Le plan est déjà à la taille finale (W×H) et à la cadence finale quand les effets passent.
import { cheminLut } from './chemins.mjs';

const q = (s) => `'${String(s).replace(/'/g, '')}'`;
const io = (x) => `if(lt(${x},0.5),4*pow(${x},3),1-pow(-2*(${x})+2,3)/2)`;
const outExpo = (x) => `(1-pow(2,-10*(${x})))`;
const inCubic = (x) => `pow(${x},3)`;
const num = (v, d) => (v === undefined || v === null || v === '' || Number.isNaN(Number(v)) ? d : Number(v));

/** Zoom fluide image par image, à taille fixe (filtre perspective, sous-pixel).
 *  z : facteur de zoom (expression en t), ox/oy : point visé (0..1), rot : rotation en radians (expression).
 *  Pas de scale à taille variable : un crop après un scale eval=frame garde la taille de la 1re image
 *  et décentre le zoom (bug corrigé ici). */
const enT = (e, fps) => String(e).replace(/\bt\b/g, `(in/${fps})`);
function scaleCrop(z, ox = '0.5', oy = '0.45', W, H, fps = 30, rot = null) {
  const Z = `(${enT(z, fps)})`, OX = enT(ox, fps), OY = enT(oy, fps);
  const cx = `(${W}/2+(${W}-${W}/${Z})*((${OX})-0.5))`, cy = `(${H}/2+(${H}-${H}/${Z})*((${OY})-0.5))`;
  const hw = `(${W}/2/${Z})`, hh = `(${H}/2/${Z})`;
  const coin = (sx, sy) => {
    if (!rot) return [`${cx}${sx}${hw}`, `${cy}${sy}${hh}`];
    const A = `(${enT(rot, fps)})`, dx = `(${sx}1*${hw})`, dy = `(${sy}1*${hh})`;
    return [`${cx}+${dx}*cos(${A})-${dy}*sin(${A})`, `${cy}+${dx}*sin(${A})+${dy}*cos(${A})`];
  };
  const pts = [coin('-', '-'), coin('+', '-'), coin('-', '+'), coin('+', '+')].flat();
  return `perspective=${pts.map((v, k) => `${'xy'[k % 2]}${k >> 1}=${q(v)}`).join(':')}:interpolation=cubic:sense=source:eval=frame,setsar=1`;
}

const lin = (ctx, fn) => (i, o) => `[${i}]${fn(ctx)}[${o}]`;

export const EFFETS = {
  'zoom-sec': {
    graph: (c, p) => lin(c, () => {
      const a = num(p.a, 0), d = num(p.d, c.dur), z = num(p.zoom, 1.22);
      return scaleCrop(`if(between(t,${a},${a + d}),${z},1)`, '0.5', num(p.y, 0.4), c.W, c.H, c.fps);
    }),
  },
  'zoom-progressif': {
    graph: (c, p) => lin(c, () => {
      const de = num(p.de, 1), a = num(p.vers, 1.15);
      return scaleCrop(`${de}+(${a - de})*${io(`clip(t/${c.dur},0,1)`)}`, '0.5', num(p.y, 0.42), c.W, c.H, c.fps);
    }),
  },
  'zoom-out-reveal': {
    graph: (c, p) => lin(c, () => {
      const de = num(p.de, 1.6), d = num(p.d, Math.min(1.4, c.dur * 0.7));
      return scaleCrop(`1+(${de - 1})*(1-${outExpo(`clip(t/${d},0,1)`)})`, '0.5', '0.5', c.W, c.H, c.fps);
    }),
  },
  'crash-zoom': {
    graph: (c, p) => (i, o) => {
      const a = num(p.a, Math.max(0, c.dur * 0.35)), z = num(p.zoom, 1.9), d = 0.22;
      return `[${i}]${scaleCrop(`1+${z - 1}*${inCubic(`clip((t-${a})/${d},0,1)`)}`, '0.5', '0.45', c.W, c.H, c.fps)},` +
        `split[${o}c0][${o}c1];[${o}c1]tmix=frames=3[${o}c2];[${o}c0][${o}c2]overlay=enable=${q(`between(t,${a},${a + d + 0.05})`)},format=yuv420p[${o}]`;
    },
  },
  'bounce-zoom': {
    graph: (c, p) => lin(c, () => {
      const amp = num(p.amplitude, 0.09);
      const beats = Array.isArray(p.temps) && p.temps.length ? p.temps
        : Array.from({ length: Math.floor(c.dur / num(p.tous, 0.5)) }, (_, k) => +(k * num(p.tous, 0.5)).toFixed(3));
      const sum = beats.map((b) => `gte(t,${b})*exp(-11*(t-${b}))`).join('+') || '0';
      return scaleCrop(`1+${amp}*(${sum})`, '0.5', '0.45', c.W, c.H, c.fps);
    }),
  },
  'ken-burns': {
    graph: (c, p) => lin(c, () => {
      const z = num(p.zoom, 1.18), sens = p.sens === 'gauche' ? -1 : 1;
      const u = `clip(t/${c.dur},0,1)`;
      return scaleCrop(`1.04+${z - 1.04}*${u}`, `0.5+${sens * 0.3}*(${u}-0.5)`, '0.45', c.W, c.H, c.fps);
    }),
  },
  'camera-shake': {
    graph: (c, p) => lin(c, () => {
      const a = num(p.a, 0), d = num(p.d, 0.5), f = num(p.force ?? p.intensite, 1);
      const win = `between(t,${a},${a + d})*(1-(t-${a})/${d})`;
      const ax = `(in_w-${c.W})/2+${c.W * 0.022 * f}*${win}*sin(t*47)*sin(t*13+1)`;
      const ay = `(in_h-${c.H})/2+${c.H * 0.016 * f}*${win}*cos(t*39)*sin(t*17+2)`;
      return `scale=${Math.round(c.W * 1.08 / 2) * 2}:${Math.round(c.H * 1.08 / 2) * 2},crop=${c.W}:${c.H}:x=${q(ax)}:y=${q(ay)},setsar=1`;
    }),
  },
  'handheld': {
    graph: (c, p) => lin(c, () => {
      const f = num(p.force ?? p.intensite, 1);
      const ax = `(in_w-${c.W})/2+${c.W * 0.012 * f}*sin(t*1.7)*cos(t*0.9+1)`;
      const ay = `(in_h-${c.H})/2+${c.H * 0.008 * f}*sin(t*1.3+2)*cos(t*0.7)`;
      return `scale=${Math.round(c.W * 1.06 / 2) * 2}:${Math.round(c.H * 1.06 / 2) * 2},crop=${c.W}:${c.H}:x=${q(ax)}:y=${q(ay)},setsar=1`;
    }),
  },
  'dutch-angle': {
    graph: (c, p) => lin(c, () => {
      const deg = num(p.angle, 8), r = (deg * Math.PI) / 180;
      const k = Math.abs(Math.cos(r)) + Math.abs(Math.sin(r)) * Math.max(c.W / c.H, c.H / c.W);
      return `scale=${Math.round(c.W * k / 2) * 2}:-2,rotate=${r.toFixed(4)}:ow=${c.W}:oh=${c.H}:c=black,setsar=1`;
    }),
  },
  'freeze-frame': {
    // fige la dernière image : le son continue sur un silence
    graph: (c, p) => lin(c, () => `tpad=stop_mode=clone:stop_duration=${num(p.d, 1)}`),
    audio: (c, p) => `apad=pad_dur=${num(p.d, 1)}`,
    allonge: (c, p) => num(p.d, 1),
  },
  'slow-motion': {
    graph: (c, p) => lin(c, () => {
      const v = Math.max(0.2, Math.min(1, num(p.vitesse, 0.5)));
      return `setpts=${(1 / v).toFixed(4)}*PTS,minterpolate=fps=${c.fps}:mi_mode=mci:mc_mode=aobmc:vsbmc=1`;
    }),
    audio: (c, p) => {
      let v = Math.max(0.2, Math.min(1, num(p.vitesse, 0.5))); const f = [];
      while (v < 0.5) { f.push('atempo=0.5'); v /= 0.5; }
      f.push(`atempo=${v.toFixed(4)}`); return f.join(',');
    },
    facteur: (c, p) => 1 / Math.max(0.2, Math.min(1, num(p.vitesse, 0.5))),
  },
  'reverse': { graph: (c) => lin(c, () => 'reverse'), audio: () => 'areverse' },
  'stutter': {
    graph: (c, p) => lin(c, () => {
      const a = Math.round(num(p.a, c.dur * 0.4) * c.fps), n = num(p.repetitions, 3), size = num(p.images, 4);
      return `loop=loop=${n}:size=${size}:start=${a},setpts=N/FRAME_RATE/TB`;
    }),
    audio: (c, p) => {
      const a = Math.round(num(p.a, c.dur * 0.4) * 48000), n = num(p.repetitions, 3), size = Math.round(num(p.images, 4) / c.fps * 48000);
      return `aloop=loop=${n}:size=${size}:start=${a},asetpts=N/SR/TB`;
    },
    allonge: (c, p) => num(p.repetitions, 3) * num(p.images, 4) / c.fps,
  },
  'rgb-split': {
    graph: (c, p) => lin(c, () => {
      const k = Math.round(num(p.force, 1) * c.W * 0.012);
      const en = p.a !== undefined ? `:enable=${q(`between(t,${num(p.a, 0)},${num(p.a, 0) + num(p.d, 0.3)})`)}` : '';
      return `rgbashift=rh=${-k}:bh=${k}:rv=${Math.round(k / 3)}${en}`;
    }),
  },
  'vhs': {
    graph: (c, p) => lin(c, () => `curves=r='0/0.06 0.5/0.52 1/0.95':g='0/0.04 0.5/0.5 1/0.94':b='0/0.09 0.5/0.47 1/0.88',chromashift=cbh=${Math.round(c.W / 270)}:crh=${-Math.round(c.W / 270)},gblur=sigma=0.7,noise=alls=${Math.round(14 * num(p.force, 1))}:allf=t,eq=saturation=1.15`),
  },
  'film-grain': { graph: (c, p) => lin(c, () => `noise=c0s=${Math.round(9 * num(p.force, 1))}:c0f=t+u`) },
  'vignette': { graph: (c, p) => lin(c, () => `vignette=angle=${(Math.PI / (num(p.force, 1) > 1.3 ? 3.2 : 4.5)).toFixed(3)}`) },
  'letterbox': {
    graph: (c, p) => lin(c, () => {
      const ratio = num(p.ratio, 2.39);
      const b = Math.max(0, Math.round((c.H - c.W / ratio) / 2));
      const bar = c.W / c.H < 1 ? Math.round(c.H * 0.11) : b; // en vertical : bandes fixes
      return `drawbox=x=0:y=0:w=iw:h=${bar}:color=black:t=fill,drawbox=x=0:y=ih-${bar}:w=iw:h=${bar}:color=black:t=fill`;
    }),
  },
  'flash': {
    graph: (c, p) => lin(c, () => {
      const ts = Array.isArray(p.temps) && p.temps.length ? p.temps : [num(p.a, 0)];
      return ts.map((a) => `drawbox=x=0:y=0:w=iw:h=ih:color=white@0.92:t=fill:enable=${q(`between(t,${a},${a + 0.04})`)},` +
        `drawbox=x=0:y=0:w=iw:h=ih:color=white@0.4:t=fill:enable=${q(`between(t,${a + 0.04},${a + 0.11})`)}`).join(',');
    }),
  },
  'echo-trails': { graph: (c, p) => lin(c, () => `lagfun=decay=${num(p.trainee, 0.93)}`) },
  'motion-blur': { graph: (c, p) => lin(c, () => `tmix=frames=${num(p.images, 4)}`) },
  'glow': {
    graph: (c, p) => (i, o) => `[${i}]format=gbrp,split[${o}g0][${o}g1];[${o}g1]gblur=sigma=${Math.round(c.W / 45)}[${o}g2];[${o}g0][${o}g2]blend=all_mode=screen:all_opacity=${num(p.force, 0.45)},format=yuv420p[${o}]`,
  },
  'mirror': {
    graph: (c) => (i, o) => `[${i}]split[${o}m0][${o}m1];[${o}m1]crop=iw/2:ih:0:0,hflip[${o}m2];[${o}m0][${o}m2]overlay=W/2:0[${o}]`,
  },
  'noir-et-blanc': { graph: (c, p) => lin(c, () => `hue=s=0,eq=contrast=${num(p.contraste, 1.12)}`) },
  'negatif-beat': {
    graph: (c, p) => lin(c, () => {
      const ts = Array.isArray(p.temps) && p.temps.length ? p.temps : [num(p.a, 0)];
      return `negate=enable=${q(ts.map((a) => `between(t,${a},${a + 0.07})`).join('+'))}`;
    }),
  },
  // ——— ajouts : matière pellicule, optique, mouvements rotatifs, compositions
  'tilt-shift': {
    // effet maquette : bandes floues en haut et en bas (fondu en deux paliers), couleurs plus vives
    graph: (c, p) => (i, o) => {
      const f = num(p.force, 1), s1 = Math.round(c.W / 70 * f), s2 = Math.round(c.W / 200 * f);
      const H = c.H, b1 = Math.round(H * 0.24 / 2) * 2, b2 = Math.round(H * 0.1 / 2) * 2;
      return `[${i}]eq=saturation=1.3:contrast=1.06,split=3[${o}t0][${o}t1][${o}t2];` +
        `[${o}t1]gblur=sigma=${s1},split[${o}h1][${o}h2];[${o}t2]gblur=sigma=${s2},split[${o}l1][${o}l2];` +
        `[${o}h1]crop=${c.W}:${b1}:0:0[${o}c1];[${o}h2]crop=${c.W}:${b1}:0:${H - b1}[${o}c2];` +
        `[${o}l1]crop=${c.W}:${b2}:0:${b1}[${o}c3];[${o}l2]crop=${c.W}:${b2}:0:${H - b1 - b2}[${o}c4];` +
        `[${o}t0][${o}c1]overlay=0:0[${o}v1];[${o}v1][${o}c2]overlay=0:${H - b1}[${o}v2];[${o}v2][${o}c3]overlay=0:${b1}[${o}v3];[${o}v3][${o}c4]overlay=0:${H - b1 - b2}[${o}]`;
    },
  },
  'fisheye': {
    graph: (c, p) => lin(c, () => {
      const k = num(p.force, 1);
      return `lenscorrection=k1=${(-0.32 * k).toFixed(3)}:k2=${(-0.06 * k).toFixed(3)}:i=bilinear,scale=${Math.round(c.W * 1.12 / 2) * 2}:${Math.round(c.H * 1.12 / 2) * 2},crop=${c.W}:${c.H},setsar=1`;
    }),
  },
  'halation': {
    // halo rouge-orangé autour des hautes lumières, comme sur la pellicule cinéma
    graph: (c, p) => (i, o) => `[${i}]format=gbrp,split[${o}h0][${o}h1];[${o}h1]curves=all='0/0 0.68/0 1/1',gblur=sigma=${Math.round(c.W / 55)},colorchannelmixer=rr=1:rg=0:rb=0:gr=0.38:gg=0:gb=0:br=0.08:bg=0:bb=0[${o}h2];` +
      `[${o}h0][${o}h2]blend=all_mode=screen:all_opacity=${num(p.force, 0.7)},format=yuv420p[${o}]`,
  },
  'pro-mist': {
    // filtre de diffusion : les hautes lumières fleurissent, la peau s'adoucit
    graph: (c, p) => (i, o) => `[${i}]format=gbrp,split[${o}m0][${o}m1];[${o}m1]gblur=sigma=${Math.round(c.W / 32)}[${o}m2];` +
      `[${o}m0][${o}m2]blend=all_mode=lighten:all_opacity=${num(p.force, 0.35)},eq=contrast=0.97,format=yuv420p[${o}]`,
  },
  'saccade': {
    // step printing : cadence réduite (8-15 i/s) dans une vidéo à 30 i/s, rendu « clip » nerveux
    graph: (c, p) => lin(c, () => `fps=${Math.round(num(p.ips, 12))},fps=${c.fps}`),
  },
  'rotation': {
    // rotation dans le plan, zoom qui couvre toujours le cadre : petit angle = punch, 360° = barrel roll
    graph: (c, p) => lin(c, () => {
      const deg = num(p.angle, 12), a = num(p.a, 0), d = num(p.d, Math.min(0.6, c.dur)), extra = num(p.zoom, 1.04);
      const R = Math.max(c.W / c.H, c.H / c.W);
      const A = `(${(deg * Math.PI / 180).toFixed(5)}*${io(`clip((t-${a})/${d},0,1)`)})`;
      return scaleCrop(`(abs(cos(${A}))+abs(sin(${A}))*${R.toFixed(4)})*${extra}`, '0.5', '0.5', c.W, c.H, c.fps, A);
    }),
  },
  'respiration': {
    graph: (c, p) => lin(c, () => scaleCrop(`${1 + num(p.amplitude, 0.035)}+${num(p.amplitude, 0.035)}*sin(2*PI*t/${num(p.periode, 3)})`, '0.5', '0.45', c.W, c.H, c.fps)),
  },
  'triple-ecran': {
    graph: (c) => (i, o) => { const h = Math.round(c.H / 3 / 2) * 2; return `[${i}]crop=${c.W}:${h}:0:${Math.round((c.H - h) / 2)},split=3[${o}a][${o}b][${o}c];[${o}a][${o}b][${o}c]vstack=3,scale=${c.W}:${c.H},setsar=1[${o}]`; },
  },
  'duotone': {
    graph: (c, p) => lin(c, () => {
      const P = { 'bleu-orange': [[18, 32, 74], [255, 170, 70]], 'violet-jaune': [[44, 14, 70], [255, 222, 90]], 'rouge-noir': [[10, 6, 8], [235, 40, 50]], 'vert-creme': [[8, 40, 32], [245, 236, 210]] }[p.palette || 'bleu-orange'] || [[18, 32, 74], [255, 170, 70]];
      const ch = (k) => `${P[0][k]}+(${P[1][k] - P[0][k]})*val/255`;
      return `format=rgb24,hue=s=0,eq=contrast=1.15,lutrgb=r=${q(ch(0))}:g=${q(ch(1))}:b=${q(ch(2))},format=yuv420p`;
    }),
  },
  'pellicule-35': {
    // tout le « grain cinéma » : flottement du couloir, scintillement, grain, halo
    graph: (c, p) => (i, o) => {
      const f = num(p.force, 1);
      const ax = `(in_w-${c.W})/2+${(c.W * 0.0035 * f).toFixed(2)}*sin(t*9.1)*sin(t*2.3+1)`, ay = `(in_h-${c.H})/2+${(c.H * 0.0028 * f).toFixed(2)}*sin(t*7.7+2)`;
      return `[${i}]scale=${Math.round(c.W * 1.02 / 2) * 2}:${Math.round(c.H * 1.02 / 2) * 2},crop=${c.W}:${c.H}:x=${q(ax)}:y=${q(ay)},` +
        `eq=brightness=${q(`${0.018 * f}*sin(t*31)*sin(t*13+1)`)}:eval=frame,noise=c0s=${Math.round(10 * f)}:c0f=t+u,format=gbrp,split[${o}p0][${o}p1];` +
        `[${o}p1]curves=all='0/0 0.72/0 1/1',gblur=sigma=${Math.round(c.W / 60)},colorchannelmixer=rr=1:rg=0:rb=0:gr=0.3:gg=0:gb=0:br=0.05:bg=0:bb=0[${o}p2];` +
        `[${o}p0][${o}p2]blend=all_mode=screen:all_opacity=${(0.45 * f).toFixed(2)},format=yuv420p,setsar=1[${o}]`;
    },
  },
  'scintillement': {
    graph: (c, p) => lin(c, () => `eq=brightness=${q(`${0.05 * num(p.force, 1)}*sin(t*43)*sin(t*17+2)*sin(t*5)`)}:eval=frame`),
  },
  'carte-flottante': {
    // le plan devient une carte bordée qui flotte sur sa propre version floue
    graph: (c, p) => (i, o) => {
      const k = num(p.taille, 0.8), w = Math.round(c.W * k / 2) * 2, h = Math.round(c.H * k / 2) * 2, b = Math.max(4, Math.round(c.W / 120));
      return `[${i}]split[${o}f0][${o}f1];[${o}f1]gblur=sigma=${Math.round(c.W / 25)},eq=brightness=-0.1:saturation=1.1[${o}bg];` +
        `[${o}f0]scale=${w}:${h},pad=${w + 2 * b}:${h + 2 * b}:${b}:${b}:color=white[${o}fg];[${o}bg][${o}fg]overlay=(W-w)/2:(H-h)/2,setsar=1[${o}]`;
    },
  },
  'look': {
    graph: (c, p) => (i, o) => {
      const f = cheminLut(p.lut || 'tirage-cinema');
      return `[${i}]split[${o}l0][${o}l1];[${o}l1]lut3d=file=${q(f)}[${o}l2];[${o}l0][${o}l2]blend=all_mode=normal:all_opacity=${num(p.force, 0.75)}[${o}]`;
    },
  },
};

/** Durée ajoutée ou multipliée par les effets du plan. */
export function dureeApresEffets(dur, effets, ctx) {
  let d = dur;
  for (const ef of effets || []) {
    const def = EFFETS[ef.id]; if (!def) continue;
    if (def.facteur) d *= def.facteur(ctx, ef);
    if (def.allonge) d += def.allonge(ctx, ef);
  }
  return d;
}
