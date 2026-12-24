import { NEON_VELOCITY } from '../../audio/songs';
import type { World } from '../types';
import { createEnvironment } from './environment';
import { saltglassBarrage } from './layout';

/** Blaue Stunde in einer Megastadt. */
export const SALTGLASS: World = {
  id: 'saltglass',
  layout: saltglassBarrage,
  place: 'Saltglass City',
  bestKey: 'vibe-zero.best.saltglass-barrage.v1',
  view: { from: [2150, 120, 240], at: [2236, 85, -300], fov: 60 },
  songs: [NEON_VELOCITY],
  build: createEnvironment,
};
