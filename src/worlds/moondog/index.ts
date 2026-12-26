import { MOONDOG as SOUND } from '../../audio/packs/moondog';
import { NEON_VELOCITY } from '../../audio/songs';
import type { World } from '../types';
import { createPolarNight } from './environment';
import { moondogRidge } from './layout';

/** Polarnacht auf einem Gletscherberg am zugefrorenen Meer. */
export const MOONDOG: World = {
  id: 'moondog',
  layout: moondogRidge,
  place: 'Whiteline Station',
  tint: '#5dffa6',
  bestKey: 'vibe-zero.best.moondog-ridge.v2',
  view: { from: [1500, 330, -1400], at: [1080, 312, -1785], fov: 60 },
  gate: { high: 27.4, out: 6.4, wide: 35.4, tall: 3.8 },
  songs: [NEON_VELOCITY],
  sound: SOUND,
  build: createPolarNight,
};
