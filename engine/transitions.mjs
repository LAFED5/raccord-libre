// Moteur des transitions : chaque entrée sait se rendre entre deux plans.
// type 'xfade'  : transition native de ffmpeg
// type 'expr'   : expression pixel par pixel (xfade custom, en gbrp)
// type 'masque' : masque / habillage calculé image par image par engine/masques.py
import { p, ease, S, Srot, mix, zoomed, luma, rnd } from './expr.mjs';

const e = ease.inOut(p);           // progression lissée 0 → 1
const bell = `sin(PI*${p})`;       // 0 → 1 → 0

function stadium(o) {
  const r = `(W*0.56*${e})`, L = `(H*0.3*${e})`;
  const d = `(hypot(abs(X-W/2),max(abs(Y-H/2)-${L},0))-${r})`;
  const k = `clip(0.5-${d}/1.6,0,1)`;
  const z = `(1.14-0.14*${ease.out(p)})`;
  const stroke = `(clip(1-abs(${d})/2.2,0,1)*${bell}*${o.contour ?? 0.9})`;
  return `min(255,${mix('A', zoomed('b', z), k)}+255*${stroke})`;
}

function cropReveal() {
  const w1 = ease.inOut(`clip(${p}/0.42,0,1)`);
  const h1 = ease.inOut(`clip((${p}-0.38)/0.62,0,1)`);
  const bw = `(W*${w1})`, bh = `(H*(0.014+0.986*${h1}))`;
  const k = `(clip((${bw}/2-abs(X-W/2))/1.2,0,1)*clip((${bh}/2-abs(Y-H/2))/1.2,0,1))`;
  const z = `(1.1-0.1*${h1})`;
  return mix('A', zoomed('b', z), k);
}

function maskedFrameBuild(o) {
  const n = o.panneaux || 3;
  const i = `floor(${n}*X/W)`;
  const ei = ease.inOutQuint(`clip((${p}-${i}*0.13)/0.6,0,1)`);
  const dir = `(1-2*mod(${i},2))`; // 1 : monte, -1 : descend
  const k = `if(gt(${dir},0),gt(Y,H*(1-${ei})),lt(Y,H*${ei}))`;
  const yb = `(Y+${dir}*(1-${ei})*H*0.35)`;
  const gutter = `lt(abs(mod(X,W/${n})),1.5)*lt(${p},0.98)`;
  return `if(${gutter},A*0.2,${mix('A', S('b', 'X', yb), k)})`;
}

function colorFlip() {
  return `if(lt(${p},0.34),255-A,if(lt(${p},0.67),${Srot('b', 'X', 'Y')},B))`;
}

function warp(o) {
  const amp = `(${o.amplitude ?? 55}*${bell})`;
  const dx = `(${amp}*sin(Y/37+${p}*12))`, dy = `(${amp}*0.4*cos(X/53+${p}*9))`;
  const k = ease.inOut(`clip((${p}-0.2)/0.6,0,1)`);
  const z = `(1.08-0.08*${e})`;
  return mix(S('a', `X+${dx}`, `Y+${dy}`), S('b', `W/2+(X-W/2)/${z}-${dx}`, `H/2+(Y-H/2)/${z}-${dy}`), k);
}

function whip(o) {
  const vertical = o.direction === 'haut' || o.direction === 'bas';
  const sign = o.direction === 'droite' || o.direction === 'bas' ? -1 : 1;
  const ew = ease.inOutQuint(p);
  const size = vertical ? 'H' : 'W';
  const blur = `(${size}*0.035*pow(${bell},2))`;
  const taps = [-2, -1, 0, 1, 2];
  const strip = (off) => {
    const pos = `(${vertical ? 'Y' : 'X'}+${sign}*${ew}*${size}+${off})`;
    if (sign > 0) {
      const a = vertical ? S('a', 'X', pos) : S('a', pos, 'Y');
      const b = vertical ? S('b', 'X', `${pos}-H`) : S('b', `${pos}-W`, 'Y');
      return `if(lt(${pos},${size}),${a},${b})`;
    }
    const a = vertical ? S('a', 'X', pos) : S('a', pos, 'Y');
    const b = vertical ? S('b', 'X', `${pos}+H`) : S('b', `${pos}+W`, 'Y');
    return `if(gte(${pos},0),${a},${b})`;
  };
  return `(${taps.map((t) => strip(`${t}*${blur}`)).join('+')})/${taps.length}`;
}

function zoomThrough() {
  const half = `lt(${p},0.5)`;
  const zin = `(1+5*pow(2*${p},3))`;            // A : 1 → 6
  const zB = `(3.2-2.2*${ease.out(`clip(2*${p}-1,0,1)`)})`;     // B : arrive de très près, se pose à 1
  const taps = [0, 0.04, 0.08];
  const sa = taps.map((t) => zoomed('a', `${zin}*(1+${t}*${bell})`)).join('+');
  const sb = taps.map((t) => zoomed('b', `${zB}*(1+${t}*${bell})`)).join('+');
  return `if(${half},(${sa})/3,(${sb})/3)`;
}

function spin() {
  const half = `lt(${p},0.5)`;
  const th = `(PI*${ease.inOut(p)})`;
  const z = `(1.35+0.5*${bell})`;
  const rot = (src, ang) => S(src,
    `W/2+((X-W/2)*cos(${ang})-(Y-H/2)*sin(${ang}))/${z}`,
    `H/2+((X-W/2)*sin(${ang})+(Y-H/2)*cos(${ang}))/${z}`);
  return `if(${half},${rot('a', th)},${rot('b', `${th}-PI`)})`;
}

function glitch() {
  const band = 'floor(Y/(H/22))';
  const step = `floor(${p}*16)`;
  const r1 = rnd(`${band}*12.9898+${step}*78.233`);
  const r2 = rnd(`${band}*4.1414+${step}*3.7`);
  const off = `((${r1}-0.5)*W*0.28*${bell}+(PLANE-1)*14*${bell})`;
  return `if(lt(${r2},${p}),${S('b', `X+${off}`, 'Y')},${S('a', `X+${off}`, 'Y')})`;
}

function lightLeak(o) {
  const k = ease.inOut(`clip((${p}-0.3)/0.4,0,1)`);
  const glow = `(pow(${bell},1.4)*clip(1.25-hypot(X-W*0.9,Y-H*0.12)/(H*0.85),0,1))`;
  const w = 'if(eq(PLANE,2),1,if(eq(PLANE,0),0.6,0.22))';
  return `min(255,${mix('A', 'B', k)}*(1+0.35*${bell})+255*${glow}*${w}*${o.intensite ?? 1.15})`;
}

function lumaFade() {
  const k = `clip((${p}*1.5-(1-${luma('a')}))/0.5,0,1)`;
  return mix('A', 'B', k);
}

function frameInFrame() {
  const s = `(0.36+0.64*${ease.inOutQuint(p)})`;
  const hw = `(W*${s}/2)`, hh = `(H*${s}/2)`, r = `(36*${s})`;
  const d = `(hypot(max(abs(X-W/2)-(${hw}-${r}),0),max(abs(Y-H/2)-(${hh}-${r}),0))-${r})`;
  const k = `clip(0.5-${d}/1.4,0,1)`;
  const dim = `(1-0.55*clip(${p}*3,0,1))`;
  return mix(`A*${dim}`, S('b', `W/2+(X-W/2)/${s}`, `H/2+(Y-H/2)/${s}`), k);
}

function splitReveal() {
  const ei = ease.inOutQuint(p);
  const top = `lt(Y,H/2)`;
  const xb = `if(${top},X+(1-${ei})*W,X-(1-${ei})*W)`;
  const inB = `if(${top},lt(X+(1-${ei})*W,W),gte(X-(1-${ei})*W,0))`;
  return `if(${inB},${S('b', xb, 'Y')},A*(1-0.4*${ei}))`;
}

function slices(o) {
  const n = o.tranches || 6;
  const i = `floor((X+Y*0.35)/((W+H*0.35)/${n}))`;
  const ei = ease.inOutQuint(`clip((${p}-${i}*0.06)/0.6,0,1)`);
  const k = `lt(Y,H*${ei}*1.02)`;
  return mix('A', S('b', 'X', `Y+(1-${ei})*H*0.25`), k);
}

// ——— ajouts : zoom radial, stores, brûlure de pellicule, pile de cartes, mosaïque, flip 3D, extinction télé
const cl = (x) => `clip(${x},0,1)`;

function zoomBlur() {
  const u1 = cl(`${p}*2`), u2 = cl(`(${p}-0.5)*2`);
  const zA = `(1+0.9*${ease.in(u1)})`, zB = `(1+0.9*(1-${ease.out(u2)}))`;
  const fl = `(0.05*${bell})`;
  const taps = (src, z) => `((${[0, 1, 2, 3].map((j) => zoomed(src, `${z}*(1+${fl}*${j})`)).join('+')})/4)`;
  return `if(lt(${p},0.5),${taps('a', zA)},${taps('b', zB)})`;
}

function stores(o) {
  const n = o.lames || 8, h = `(H/${n})`;
  const i = `floor(Y/${h})`;
  const ei = ease.inOut(cl(`(${p}-${i}*0.045)/${(1 - 0.045 * (n - 1)).toFixed(3)}`));
  return mix('A', 'B', `lt(mod(Y,${h}),${h}*${ei})`);
}

function filmBurn() {
  const champ = `(0.5+0.25*sin(X/97+Y/131)+0.25*sin(X/53-Y/71+2))`;
  const v = `(hypot(X,H-Y)/hypot(W,H)*0.72+${champ}*0.28)`;
  const th = `(${p}*1.35-0.17)`;
  const lueur = `pow(clip(1-abs(${v}-${th})/0.09,0,1),1.5)`;
  const couleur = `if(eq(PLANE,2),255,if(eq(PLANE,0),165,55))`;
  const base = `if(lt(${v},${th}-0.03),B,A*(1+0.6*clip(1-(${v}-${th})/0.25,0,1)*${bell}))`;
  return `min(255,${base}*(1-0.55*${lueur})+${couleur}*${lueur})`;
}

function pileCartes() {
  const e2 = ease.inOutQuint(p);
  const yb = `(Y-(1-${e2})*H)`;
  const ombre = `(1-0.5*clip(1-(${yb}+H*0.04)/(H*0.04),0,1)*lt(${yb},0))`;
  return `if(gte(${yb},0),${S('b', 'X', yb)},A*(1-0.55*${e2})*${ombre})`;
}

function mosaique(o) {
  const nx = o.colonnes || 6, ny = Math.round(nx * 16 / 9);
  const i = `floor(X/(W/${nx}))`, j = `floor(Y/(H/${ny}))`;
  const r = rnd(`${i}*12.9898+${j}*78.233`);
  const k = cl(`(${p}*1.35-${r})/0.18`);
  const joint = `lt(min(mod(X,W/${nx}),mod(Y,H/${ny})),2)*${bell}`;
  return `if(${joint},A*0.3,${mix('A', zoomed('b', `(1.25-0.25*${k})`, `(${i}+0.5)*W/${nx}`, `(${j}+0.5)*H/${ny}`), `gt(${k},0)`)})`;
}

function flip3d() {
  const w = `abs(cos(PI*${p}))`;
  const dans = `lt(abs(X-W/2),W/2*${w})`;
  const xs = `(W/2+(X-W/2)/max(${w},0.001))`;
  const ombre = `(0.35+0.65*${w})`;
  return `if(${dans},if(lt(${p},0.5),${S('a', xs, 'Y')},${S('b', xs, 'Y')})*${ombre},0)`;
}

function tvOff() {
  const u1 = cl(`${p}/0.35`), u2 = cl(`(${p}-0.35)/0.15`), u4 = cl(`(${p}-0.62)/0.38`);
  const hA = `max(1-${ease.in(u1)},0.004)`;
  const phase1 = `if(lt(abs(Y-H/2),H/2*${hA}),min(255,${S('a', 'X', `H/2+(Y-H/2)/${hA}`)}*(1+2.5*${u1})),0)`;
  const ligne = `255*lt(abs(Y-H/2),2)*lt(abs(X-W/2),W/2*(1-${ease.inOut(u2)}+0.004))`;
  const hB = `max(${ease.out(u4)},0.004)`;
  const phase4 = `if(lt(abs(Y-H/2),H/2*${hB}),min(255,${S('b', 'X', `H/2+(Y-H/2)/${hB}`)}*(1+1.5*(1-${u4}))),0)`;
  return `if(lt(${p},0.35),${phase1},if(lt(${p},0.5),${ligne},if(lt(${p},0.62),255*lt(hypot(X-W/2,Y-H/2),3),${phase4})))`;
}

export const TRANSITIONS = {
  'stadium-reveal': { type: 'expr', expr: stadium, duree: 0.8, sfx: 'rc-whoosh-long.wav' },
  'crop-reveal': { type: 'expr', expr: cropReveal, duree: 0.9, sfx: 'rc-whoosh-air.wav' },
  'masked-frame-build': { type: 'expr', expr: maskedFrameBuild, duree: 0.9, sfx: 'rc-whoosh-air.wav' },
  'color-flip': { type: 'expr', expr: colorFlip, duree: 0.2, sfx: 'rc-obturateur.wav' },
  'warp-reveal': { type: 'expr', expr: warp, duree: 0.7, sfx: 'rc-whoosh-grave.wav' },
  'whip-pan': { type: 'expr', expr: whip, duree: 0.4, sfx: 'rc-swish-rapide.wav' },
  'zoom-through': { type: 'expr', expr: zoomThrough, duree: 0.6, sfx: 'rc-whoosh-long.wav' },
  'spin': { type: 'expr', expr: spin, duree: 0.6, sfx: 'rc-whoosh-air.wav' },
  'glitch': { type: 'expr', expr: glitch, duree: 0.4, sfx: 'rc-glitch-court.wav' },
  'light-leak': { type: 'expr', expr: lightLeak, duree: 1.0, sfx: 'rc-souffle-inverse.wav' },
  'luma-fade': { type: 'expr', expr: lumaFade, duree: 1.0, sfx: null },
  'frame-in-frame': { type: 'expr', expr: frameInFrame, duree: 0.8, sfx: 'rc-swish-rapide.wav' },
  'split-reveal': { type: 'expr', expr: splitReveal, duree: 0.7, sfx: 'rc-swish-rapide.wav' },
  'slice-reveal': { type: 'expr', expr: slices, duree: 0.8, sfx: 'rc-whoosh-air.wav' },
  'logo-match-cut': { type: 'masque', script: 'logo-reveal', duree: 1.1, sfx: 'rc-whoosh-long.wav' },
  'logo-replace': { type: 'masque', script: 'logo-sting', duree: 1.2, sfx: 'rc-impact-cine.wav' },
  'cross-dissolve': { type: 'xfade', builtin: 'fade', duree: 0.8, sfx: null },
  'dip-to-black': { type: 'xfade', builtin: 'fadeblack', duree: 0.8, sfx: null },
  'flash-blanc': { type: 'xfade', builtin: 'fadewhite', duree: 0.35, sfx: 'rc-obturateur.wav' },
  'iris': { type: 'xfade', builtin: 'circleopen', duree: 0.7, sfx: 'rc-whoosh-air.wav' },
  'clock-wipe': { type: 'xfade', builtin: 'radial', duree: 0.7, sfx: 'rc-whoosh-air.wav' },
  'push': { type: 'xfade', builtin: 'slideup', duree: 0.5, sfx: 'rc-swish-rapide.wav' },
  'pixelize': { type: 'xfade', builtin: 'pixelize', duree: 0.6, sfx: 'rc-glitch-data.wav' },
  'squeeze': { type: 'xfade', builtin: 'squeezeh', duree: 0.5, sfx: 'rc-swish-rapide.wav' },
  'smooth-wipe': { type: 'xfade', builtin: 'smoothleft', duree: 0.7, sfx: 'rc-whoosh-air.wav' },
  'blur-dissolve': { type: 'xfade', builtin: 'hblur', duree: 0.6, sfx: 'rc-whoosh-air.wav' },
  'diagonal-wipe': { type: 'xfade', builtin: 'diagtl', duree: 0.6, sfx: 'rc-swish-rapide.wav' },
  'door-open': { type: 'xfade', builtin: 'horzopen', duree: 0.7, sfx: 'rc-whoosh-grave.wav' },
  'zoom-in-dissolve': { type: 'xfade', builtin: 'zoomin', duree: 0.6, sfx: 'rc-whoosh-air.wav' },
  'zoom-blur': { type: 'expr', expr: zoomBlur, duree: 0.6, sfx: 'rc-whoosh-air.wav' },
  'stores': { type: 'expr', expr: stores, duree: 0.8, sfx: 'rc-zip-texte.wav' },
  'film-burn': { type: 'expr', expr: filmBurn, duree: 1.1, sfx: 'rc-souffle-inverse.wav' },
  'pile-cartes': { type: 'expr', expr: pileCartes, duree: 0.6, sfx: 'rc-swish-rapide.wav' },
  'mosaique': { type: 'expr', expr: mosaique, duree: 0.9, sfx: 'rc-glitch-court.wav' },
  'flip-3d': { type: 'expr', expr: flip3d, duree: 0.6, sfx: 'rc-whoosh-air.wav' },
  'tv-off': { type: 'expr', expr: tvOff, duree: 1.0, sfx: 'rc-statique-tv.wav' },
  'vent': { type: 'xfade', builtin: 'hlwind', duree: 0.7, sfx: 'rc-whoosh-long.wav' },
  'fondu-gris': { type: 'xfade', builtin: 'fadegrays', duree: 1.0, sfx: null },
  'couverture': { type: 'xfade', builtin: 'coverup', duree: 0.5, sfx: 'rc-swish-rapide.wav' },
  'devoilement': { type: 'xfade', builtin: 'revealdown', duree: 0.6, sfx: 'rc-swish-rapide.wav' },
  'cercle-noir': { type: 'xfade', builtin: 'circlecrop', duree: 0.9, sfx: null },
  'fenetre': { type: 'xfade', builtin: 'rectcrop', duree: 0.8, sfx: null },
  'distance': { type: 'xfade', builtin: 'distance', duree: 0.7, sfx: 'rc-whoosh-grave.wav' },
  'tranches': { type: 'xfade', builtin: 'hrslice', duree: 0.6, sfx: 'rc-swish-rapide.wav' },
  'rideau': { type: 'xfade', builtin: 'vertopen', duree: 0.7, sfx: 'rc-whoosh-air.wav' },
};

/** Filtre vidéo ffmpeg qui enchaîne [a] et [b] (même taille, même cadence). */
export function xfadeFilter(id, duree, params = {}) {
  const t = TRANSITIONS[id];
  if (!t || t.type === 'masque') throw new Error(`transition sans filtre direct : ${id}`);
  if (t.type === 'xfade') return `[a][b]xfade=transition=${t.builtin}:duration=${duree}:offset=0,format=yuv420p`;
  const expr = t.expr(params).replace(/'/g, '');
  return `[a]format=gbrp[ag];[b]format=gbrp[bg];[ag][bg]xfade=transition=custom:duration=${duree}:offset=0:expr='${expr}',format=yuv420p`;
}
