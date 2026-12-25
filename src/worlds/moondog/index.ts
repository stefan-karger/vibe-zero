import { MIRAGE as DESERT } from '../../audio/packs/mirage';
import { NEON_VELOCITY } from '../../audio/songs';
import type { World } from '../types';
import { createPolarNight } from './environment';
import { moondogRidge } from './layout';

/** Polarnacht auf einem Gletscherberg am zugefrorenen Meer. */
export const MOONDOG: World = {
  id: 'moondog',
  layout: moondogRidge,
  place: 'Whiteline Station',
  bestKey: 'vibe-zero.best.moondog-ridge.v1',
  view: { from: [1500, 330, -1400], at: [1080, 312, -1785], fov: 60 },
  gate: { high: 27.4, out: 4.8, wide: 35.4, tall: 3.8 },
  songs: [NEON_VELOCITY],
  sound: { url: DESERT.url, shots: {}, loops: { 'air-moondog': DESERT.loops!['air-mirage']! } },
  build: createPolarNight,
};
