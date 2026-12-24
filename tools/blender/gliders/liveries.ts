/** Lackierungen der drei Gleiter aus Blender. Spieler: Farbplätze 1 bis 3, die Farben stehen in src/vehicles/<name>/paint.ts. Flotte: Haupt-, Grund- und Trennfarbe des jeweiligen Schemas. */
import type { P2 } from '../../../src/vehicles/shared/math';
import { BAND, BASE, DARK, HOVER, MAIN, TRIM } from '../../../src/vehicles/shared/skins';
import { NUMBER as LONGSHOT } from '../../../src/vehicles/longshot/paint';
import { NUMBER as PARALLAX } from '../../../src/vehicles/parallax/paint';
import { NUMBER as UNDERTOW } from '../../../src/vehicles/undertow/paint';
import type { Livery } from './assemble';

const box = (x0: number, x1: number, y0: number, y1: number): [P2, P2, P2, P2] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** Rote Rümpfe unter einem knochenweißen Bogen, die Gondel schwarz. */
const parallax: Livery = {
  number: PARALLAX,
  coats: { rumpf: MAIN, bogen: TRIM, strebe: BASE, gondel: BASE, steg: BASE, kragen: TRIM, sichel: MAIN, klappe: MAIN },
  fields(b) {
    // Rümpfe: unter der Kante dunkel, die Spitzen hell, hinter dem Bogen ein dunkles Heck
    b.side('rumpf', BASE, [-4.2, -.8], [-4.2, -.44], [-1.6, -.25], [3.6, -.22], [3.6, -.8]); b.inner('rumpf', BASE, [-4.2, -.8], [-4.2, -.44], [-1.6, -.25], [3.6, -.22], [3.6, -.8]);
    b.top('rumpf', TRIM, [1.0, -4.2], [1.8, -4.2], [1.8, -3.02], [1.0, -3.42]); b.side('rumpf', TRIM, [-4.2, -.44], [-3.12, -.365], [-3.21, .2], [-4.2, .2]); b.inner('rumpf', TRIM, [-4.2, -.44], [-3.30, -.378], [-3.39, .2], [-4.2, .2]);
    b.top('rumpf', BASE, [.9, 2.52], [1.42, 2.80], [2.0, 2.52], [2.0, 3.6], [.9, 3.6]);
    // Bogen: dunkle Lippe, darauf ein roter Streifen über die ganze Breite
    b.strip('bogen', BASE, [[0, .5], [.42, .48], [.80, .40], [1.10, .26], [1.30, .06], [1.5, -.1]], [[0, .95], [.42, .93], [.80, .85], [1.10, .71], [1.30, .51], [1.5, .26]]);
    b.top('bogen', MAIN, [0, 2.30], [.8, 2.28], [1.10, 2.24], [1.5, 2.12], [1.5, 2.8], [0, 2.8]); b.back('bogen', MAIN, ...box(0, 1.6, 0, 1.2));
    // Gondel: helle Nase, dahinter ein roter Keil bis zur Scheibe
    b.top('gondel', TRIM, [0, -4.4], [.5, -4.4], [.5, -3.30], [0, -3.02]); b.side('gondel', TRIM, [-4.4, -.4], [-3.36, -.4], [-3.24, .2], [-4.4, .2]);
    b.top('gondel', MAIN, [0, -3.02], [.5, -3.30], [.5, -2.62], [0, -2.34]);
    // Sicheln: helle Spitze
    for (const paint of [b.top, b.side, b.inner]) if (paint === b.top) paint('sichel', TRIM, [1.9, 2.98], [2.4, 2.60], [2.4, 4.2], [1.9, 4.2]); else paint('sichel', TRIM, [2.5, .84], [4.2, .66], [4.2, 1.5], [2.5, 1.5]);
    b.under('rumpf', DARK, ...box(.8, 2.0, -3.4, 3.5)); b.under('gondel', DARK, ...box(0, .6, -3.02, 2.6));
    b.under('rumpf', HOVER, ...box(1.31, 1.53, -1.7, 2.5));
    if (!b.own) for (const f of [b.side, b.inner]) f('rumpf', BAND, [-1.5, -.145], [-1.5, -.19], [3.1, -.115], [3.1, -.07]);
  },
  lines: [[[1.16, .1], [1.68, .1]], [[1.20, -1.2], [1.64, -1.2], [1.64, -.95], [1.20, -.95], [1.20, -1.2]]],
  slots: [[1.42, -1.13, .28, .022], [1.42, -1.085, .28, .022], [1.42, -1.04, .28, .022]],
  marks: [[1.42, -1.42, .10, .012], [1.42, -1.39, .10, .012]],
  digits: { x: .74, z: 1.66, h: .62, wide: .62, bold: .14 },
};

/** Violetter Nurflügel, der zu den Sicheln hin schwarz wird, die Spitzen mintgrün. */
const undertow: Livery = {
  number: UNDERTOW,
  coats: { flügel: MAIN, grat: BASE, heck: BASE, klappe: MAIN },
  fields(b) {
    // Vorderkante: ein dunkles Band, das nach außen breiter wird und die Sicheln ganz nimmt
    const rim: P2[] = [[0, -2.98], [.36, -2.62], [.74, -1.76], [1.18, -.70], [1.56, .22], [1.74, 1.05], [1.70, 1.80], [1.58, 2.60]]; const out: P2[] = [[0, -3.3], [.9, -3.3], [1.4, -2.4], [2.0, -1.0], [2.5, -.1], [2.9, .8], [2.9, 2.0], [2.9, 4.4]];
    b.strip('flügel', BASE, rim, out);
    if (b.level < 3) b.strip('flügel', TRIM, rim.slice(2), rim.slice(2).map(([x, z], i): P2 => [x - .042 - .004 * i, z + .012]));
    for (const f of [b.side, b.inner]) f('flügel', TRIM, [2.0, .46], [4.3, .28], [4.3, 1], [2.0, 1]);
    b.top('flügel', TRIM, [2.33, 2.0], [2.6, 1.8], [2.6, 4.3], [2.33, 4.3]);
    // Rücken: heller Strich hinter der Scheibe
    if (b.level < 2) b.top('grat', TRIM, [0, 1.2], [.045, 1.2], [.075, 2.72], [0, 2.72]);
    b.top('heck', MAIN, [.52, .4], [.98, .4], [1.02, 2.40], [.60, 2.55]);
    b.under('flügel', DARK, ...box(0, 2.0, -3.4, 4)); b.under('flügel', BASE, ...box(2.0, 2.6, -1, 4.2)); b.under('heck', DARK, ...box(0, 1.9, .4, 3.0));
    b.under('flügel', HOVER, ...box(.62, .82, -1.2, .4)); b.under('flügel', HOVER, ...box(0, .10, -2.3, .4));
    if (!b.own) b.top('flügel', BAND, [1.90, 2.34], [2.12, 2.72], [2.12, 2.66], [1.90, 2.28]);
  },
  lines: [[[1.20, .60], [1.62, .74]], [[.90, -1.18], [1.10, -.98], [.98, -.80], [.78, -1.0], [.90, -1.18]]],
  marks: [[.94, -1.02, .09, .012], [.94, -.985, .09, .012]],
  digits: { x: 1.38, z: 1.06, h: .50, wide: .58, bold: .14 },
};

/** Gelbe Nadel mit schwarzer Schnauze, der Ring halb gelb, halb blankes Metall. */
const longshot: Livery = {
  number: LONGSHOT,
  coats: { rumpf: MAIN, bugflügel: BASE, rücken: BASE, schulter: BASE, mantel: MAIN, schale: TRIM, klinge: BASE, bein: MAIN, klappe: BASE },
  fields(b) {
    // Schnauze schwarz, schräg abgesetzt, dahinter ein schmaler heller Winkel
    b.top('rumpf', BASE, [0, -5], [.6, -5], [.6, -3.30], [0, -2.98]); b.side('rumpf', BASE, [-5, -.8], [-3.52, -.8], [-3.30, .1], [-5, .1]);
    b.top('rumpf', TRIM, [0, -2.98], [.6, -3.30], [.6, -3.20], [0, -2.88]);
    b.side('rumpf', BASE, [-3.5, -.8], [-3.42, -.40], [-.8, -.30], [1.2, -.14], [2.9, .04], [2.9, -.8]);
    b.top('bugflügel', MAIN, [.80, -4.6], [1.3, -4.6], [1.3, -3.3], [.92, -3.3]);
    // Ring: hinten ein schwarzes Band, unten dunkel
    b.top('mantel', BASE, ...box(0, .9, 2.44, 3.0)); b.side('mantel', BASE, ...box(2.44, 3.0, -1, 1.2)); b.under('mantel', BASE, ...box(0, .9, 1.4, 3.0)); b.side('mantel', BASE, ...box(1.4, 3.0, -1, -.28));
    b.top('klinge', MAIN, [-.2, 3.30], [.2, 3.30], [.2, 4.1], [-.2, 4.1]); for (const f of [b.side, b.inner]) f('klinge', MAIN, [2.9, 1.2], [3.18, .6], [4.1, .6], [4.1, 1.2]);
    for (const f of [b.side, b.inner]) f('bein', BASE, [2.0, -.42], [4.1, -.56], [4.1, -1], [2.0, -1]);
    b.top('bein', BASE, [1.68, 2.0], [2.1, 2.0], [2.1, 4.1], [1.82, 4.1]);
    b.under('rumpf', DARK, ...box(0, .7, -5, 3)); b.under('schulter', DARK, ...box(.1, 1, -1.6, 2.4)); b.under('bugflügel', DARK, ...box(0, 1.3, -5, -3)); b.under('bein', BASE, ...box(.6, 2, 1.4, 4.1));
    b.under('rumpf', HOVER, ...box(0, .12, -1.9, 1.5)); b.under('schulter', HOVER, ...box(.62, .76, -.1, 1.5));
    if (!b.own) { b.top('mantel', BAND, ...box(0, .9, 2.52, 2.60)); b.side('mantel', BAND, ...box(2.52, 2.60, -1, 1.2)); b.under('mantel', BAND, ...box(0, .9, 2.52, 2.60)); }
  },
  heat: (p) => Math.max(0, 1 - Math.abs(Math.hypot(p[0], p[1] - .06) - .42) / .17),
  lines: [[[.10, -1.92], [.24, -1.92], [.24, -1.62], [.10, -1.62], [.10, -1.92]]],
  marks: [[.17, -1.78, .07, .012], [.17, -1.75, .07, .012]],
  wrap: { part: 'mantel', y: .06, r: .84 },
  digits: { x: .60, z: 2.05, h: .56, wide: .62, bold: .14 },
};

export const LIVERIES: Record<string, Livery> = { parallax, undertow, longshot };
