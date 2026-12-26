import { Vector3 } from 'three';
import type { Air } from '../../../render/shading';
import type { Shine } from '../../shared/craft-light';

/** Zur Gießhalle hin: Von dort kommt der rostrote Schein, der den Dampf von unten anstrahlt. */
export const GLOW = new Vector3(0.96, 0.22, -0.12).normalize();
/** Schein der Gießhalle, Nachthimmel und Widerschein der Schlacke, linear. */
export const EMBER = [0.60, 0.155, 0.080] as const;
export const SKYLIGHT = [0.100, 0.098, 0.150] as const;
export const BOUNCE = [0.034, 0.020, 0.024] as const;

/** Schein auf dem Lack: wenig, und nie orange. */
export const ON_CRAFT: Shine = { dir: GLOW, glow: [0.20, 0.13, 0.12], bounce: [0.055, 0.052, 0.056], veil: 0.35 };
const flat = Math.hypot(GLOW.x, GLOW.z);
/** Tiefe Nacht im Werk: violettblauer Himmel wie über Saltglass nach Mitternacht, zur Gießhalle hin rußiges Rostrot. */
export const NIGHT = {
  high: [0.0120, 0.0120, 0.0290], low: [0.0200, 0.0160, 0.0270], mid: [0.0260, 0.0210, 0.0400], cool: [0.0420, 0.0310, 0.0520], warm: [0.110, 0.045, 0.045],
  sun: [GLOW.x / flat, GLOW.z / flat], density: 0.00019, end: 7200, rise: 0.55,
  haze: [], tint: [0, 0, 0], hazeGain: 0,
  dip: { at: [0, 0, 1], by: 0 },
} as const satisfies Air;
