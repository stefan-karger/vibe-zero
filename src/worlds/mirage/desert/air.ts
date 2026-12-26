import { Vector3 } from 'three';
import type { Air } from '../../../render/shading';
import type { Lamp } from '../../shared/sunmap';
import type { Shine } from '../../shared/craft-light';

/** Richtung zur Sonne: tief im Westen. Sie steht hinter dem Start und genau vor den Gleitern, wenn es zurück zum Ziel geht. */
export const SUN = new Vector3(-0.94, 0.33, -0.34).normalize();
/** Schatten über der ganzen Strecke. */
export const DAY: Lamp = {
  dir: SUN, view: { wide: 5700, tall: 2100, deep: 9000, middle: new Vector3(-150, 190, 1290) }, shade: { along: 2900, across: 2850, n: 580, m: 475 },
};
/** Sonne auf dem Lack und Widerschein von Sand und Fahrbahn. Mit vollem Schleier wäre schwarzer Lack so braun wie sie. */
export const ON_CRAFT: Shine = { dir: SUN, glow: [1.10, 0.74, 0.42], bounce: [0.10, 0.062, 0.030], veil: 0.25 };
const flat = Math.hypot(SUN.x, SUN.z);
/** Licht der Sonne und des Himmels, linear. */
export const SUNLIGHT = [2.70, 1.72, 0.90] as const;
export const SKYLIGHT = [0.150, 0.215, 0.360] as const;
/** Widerschein des Sands von unten. */
export const BOUNCE = [0.300, 0.165, 0.075] as const;

/** Später Nachmittag in der Wüste: klare Luft, weiter Blick, am Horizont Staub. */
export const AFTERNOON = {
  high: [0.034, 0.120, 0.285], low: [0.660, 0.425, 0.270], mid: [0.150, 0.310, 0.450], cool: [0.680, 0.500, 0.420], warm: [1.020, 0.610, 0.290],
  sun: [SUN.x / flat, SUN.z / flat], density: 0.000215, end: 5600, rise: 0.3,
  haze: [], tint: [0, 0, 0], hazeGain: 0,
  dip: { at: [0, 0, 1], by: 0 },
} as const satisfies Air;
