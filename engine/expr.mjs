// Petits outils pour écrire les expressions de transition de ffmpeg (xfade custom).
// Dans xfade, P va de 1 (début) à 0 (fin) : on travaille avec p = 1 - P.
// Les variables st()/ld() ne sont pas sûres en multi-thread : tout est écrit en ligne.

export const p = '(1-P)';

export const ease = {
  lin: (x) => `(${x})`,
  inOut: (x) => `if(lt(${x},0.5),4*pow(${x},3),1-pow(-2*(${x})+2,3)/2)`,
  inOutQuint: (x) => `if(lt(${x},0.5),16*pow(${x},5),1-pow(-2*(${x})+2,5)/2)`,
  out: (x) => `(1-pow(1-(${x}),3))`,
  outExpo: (x) => `(1-pow(2,-10*(${x})))`,
  in: (x) => `pow(${x},3)`,
  outBack: (x) => `(1+2.70158*pow((${x})-1,3)+1.70158*pow((${x})-1,2))`,
};

export const clamp01 = (x) => `clip(${x},0,1)`;
export const cx = 'clip(%X%,0,W-1)';

/** Lit un pixel de la source a ou b (plans gbrp 0..2) à des coordonnées calculées. */
export function S(src, x, y) {
  const X = `clip(${x},0,W-1)`, Y = `clip(${y},0,H-1)`;
  return `if(eq(PLANE,0),${src}0(${X},${Y}),if(eq(PLANE,1),${src}1(${X},${Y}),${src}2(${X},${Y})))`;
}

/** Même pixel de la source mais lu sur un autre plan (rotation des couleurs). */
export function Srot(src, x, y) {
  const X = `clip(${x},0,W-1)`, Y = `clip(${y},0,H-1)`;
  return `if(eq(PLANE,0),${src}2(${X},${Y}),if(eq(PLANE,1),${src}0(${X},${Y}),${src}1(${X},${Y})))`;
}

export const mix = (a, b, k) => `((${a})*(1-(${k}))+(${b})*(${k}))`;

/** Pixel de a lu à travers un zoom z centré. */
export const zoomed = (src, z, ox = 'W/2', oy = 'H/2') => S(src, `${ox}+(X-${ox})/(${z})`, `${oy}+(Y-${oy})/(${z})`);

/** Luminance 0..1 d'une source au pixel courant (gbrp : 0=G, 1=B, 2=R). */
export const luma = (src) => `((0.587*${src}0(X,Y)+0.114*${src}1(X,Y)+0.299*${src}2(X,Y))/255)`;

/** Pseudo-aléatoire stable 0..1. */
export const rnd = (n) => `((sin(${n})*43758.5453)-floor(sin(${n})*43758.5453))`;
