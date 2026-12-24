import type { Air } from '../../../render/shading';

/**
 * Blaue Stunde über Saltglass, linear. `high` ist der Himmel oben, `low` die Tiefe der Straßen.
 * Die Farbinseln sind nur noch ein Hauch über dem Abendlicht.
 */
export const DUSK = {
  high: [0.056, 0.100, 0.186], low: [0.060, 0.074, 0.118], mid: [0.108, 0.162, 0.266], cool: [0.212, 0.180, 0.226], warm: [0.560, 0.325, 0.215],
  sun: [0.40, 0.9165], density: 0.00112, end: 1550, rise: 1,
  haze: [
    { at: [1080, 1230, 560], color: [0.454, 0.165, 0.069] },
    { at: [1560, -2090, 520], color: [0.461, 0.158, 0.076] },
    { at: [-420, -860, 330], color: [0.440, 0.103, 0.117] },
    { at: [2230, -320, 760], color: [0.076, 0.172, 0.495] },
    { at: [180, 1120, 380], color: [0.055, 0.282, 0.378] },
    { at: [2060, -1600, 330], color: [0.055, 0.282, 0.378] },
    { at: [-260, -1640, 480], color: [0.055, 0.275, 0.398] },
  ],
  tint: [0.140, 0.125, 0.225], hazeGain: 0.14,
  // Am Sprung steht die Fahrbahnkante vor dem freien Horizont, ohne den dunkleren Dunst verschwimmt sie
  dip: { at: [2235, -420, 300], by: 0.32 },
} as const satisfies Air;
