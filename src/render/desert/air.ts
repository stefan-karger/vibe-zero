import { Vector3 } from 'three';
import type { Air } from '../shading';

/** Richtung zur Sonne: tief im Westen. Sie steht hinter dem Start und genau vor den Gleitern, wenn es zurück zum Ziel geht. */
export const SUN = new Vector3(-0.94, 0.33, -0.34).normalize();
const flat = Math.hypot(SUN.x, SUN.z);
/** Licht der Sonne und des Himmels, linear. */
export const SUNLIGHT = [2.70, 1.72, 0.90] as const;
export const SKYLIGHT = [0.150, 0.215, 0.360] as const;
/** Widerschein des Sands von unten. */
export const BOUNCE = [0.300, 0.165, 0.075] as const;

/** Später Nachmittag in der Wüste: klare Luft, weiter Blick, am Horizont Staub. */
export const AFTERNOON = {
  high: [0.040, 0.128, 0.290], low: [0.560, 0.350, 0.210], mid: [0.150, 0.290, 0.430], cool: [0.480, 0.400, 0.370], warm: [1.020, 0.610, 0.290],
  sun: [SUN.x / flat, SUN.z / flat], density: 0.000215, end: 5600, rise: 0.3,
  haze: [], tint: [0, 0, 0], hazeGain: 0,
  dip: { at: [0, 0, 1], by: 0 },
} as const satisfies Air;
