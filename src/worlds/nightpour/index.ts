import { SALTGLASS as SOUND } from '../../audio/packs/saltglass';
import { NEON_VELOCITY } from '../../audio/songs';
import type { World } from '../types';
import { createFoundry } from './environment';
import { nightpourFoundry } from './layout';

/** Stahlwerk der Zukunft tief in der Nacht. */
export const NIGHTPOUR: World = {
  id: 'nightpour',
  layout: nightpourFoundry,
  place: 'Cinder Basin',
  bestKey: 'vibe-zero.best.nightpour-foundry.v1',
  view: { from: [2360, 170, -900], at: [2760, 118, -1900], fov: 60 },
  gate: { high: 27.4, out: 4.8, wide: 35.4, tall: 3.8 },
  songs: [NEON_VELOCITY],
  sound: SOUND,
  news: [['Furnace online', 'Inside lane burns energy'], ['Furnace at full heat', 'Inner half burns energy']],
  build: createFoundry,
};
