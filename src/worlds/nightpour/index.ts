import { NIGHTPOUR as SOUND } from '../../audio/packs/nightpour';
import { NEON_VELOCITY } from '../../audio/songs';
import type { World } from '../types';
import { createFoundry } from './environment';
import { nightpourFoundry } from './layout';

/** Stahlwerk der Zukunft tief in der Nacht. */
export const NIGHTPOUR: World = {
  id: 'nightpour',
  layout: nightpourFoundry,
  place: 'Cinder Basin',
  tint: '#ff5a3c',
  bestKey: 'vibe-zero.best.nightpour-foundry.v1',
  view: { from: [2450, 305, -2030], at: [3026, 262, -1586], fov: 62 },
  gate: { high: 27.4, out: 6.4, wide: 35.4, tall: 3.8 },
  songs: [NEON_VELOCITY],
  sound: SOUND,
  news: [['Furnace online', 'Inside lane burns energy'], ['Furnace at full heat', 'Inner half burns energy']],
  build: createFoundry,
};
