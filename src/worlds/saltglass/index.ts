import { SALTGLASS as SOUND } from '../../audio/packs/saltglass';
import { NEON_VELOCITY } from '../../audio/songs';
import type { World } from '../types';
import { createEnvironment } from './environment';
import { saltglassBarrage } from './layout';

/** Blaue Stunde in einer Megastadt. */
export const SALTGLASS: World = {
  id: 'saltglass',
  layout: saltglassBarrage,
  place: 'Saltglass City',
  tint: '#4fe9ff',
  bestKey: 'vibe-zero.best.saltglass-barrage.v1',
  view: { from: [2150, 120, 240], at: [2236, 85, -300], fov: 60 },
  gate: { high: 28, out: 1.5, wide: 34.3, tall: 7.1 },
  songs: [NEON_VELOCITY],
  sound: SOUND,
  build: createEnvironment,
};
