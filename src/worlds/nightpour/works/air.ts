import { Vector3 } from 'three';
import type { Air } from '../../../render/shading';
import type { Shine } from '../../shared/craft-light';

/** Zur Gießhalle hin: Von dort kommt der rostrote Schein, der den Dampf von unten anstrahlt. */
export const GLOW = new Vector3(0.96, 0.22, -0.12).normalize();
/** Schein der Gießhalle, Nachthimmel und Widerschein der Schlacke, linear. */
export const EMBER = [0.60, 0.155, 0.080] as const;
export const SKYLIGHT = [0.044, 0.036, 0.039] as const;
export const BOUNCE = [0.020, 0.0085, 0.0070] as const;

/** Schein auf dem Lack: wenig, und nie orange. */
export const ON_CRAFT: Shine = { dir: GLOW, glow: [0.20, 0.13, 0.12], bounce: [0.055, 0.052, 0.056], veil: 0.35 };
const flat = Math.hypot(GLOW.x, GLOW.z);
/** Tiefe Nacht im Werk: schwarzer Himmel, zur Gießhalle hin rußiges Rostrot. */
export const NIGHT = {
  high: [0.0012, 0.0010, 0.0016], low: [0.0060, 0.0036, 0.0036], mid: [0.0045, 0.0026, 0.0028], cool: [0.0105, 0.0062, 0.0062], warm: [0.085, 0.030, 0.021],
  sun: [GLOW.x / flat, GLOW.z / flat], density: 0.00019, end: 7200, rise: 0.55,
  haze: [], tint: [0, 0, 0], hazeGain: 0,
  dip: { at: [0, 0, 1], by: 0 },
} as const satisfies Air;
