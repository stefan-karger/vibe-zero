import { MIRAGE as SOUND } from '../../audio/packs/mirage';
import { NEON_VELOCITY } from '../../audio/songs';
import type { World } from '../types';
import { createDesert } from './environment';
import { mirageMeridian } from './layout';

/** Nachmittag in der Wüste vor Neo Dubai. */
export const MIRAGE: World = {
  id: 'mirage',
  layout: mirageMeridian,
  place: 'Neo Dubai',
  tint: '#ffb23e',
  bestKey: 'vibe-zero.best.mirage-meridian.v1',
  view: { from: [-985, 80, -815], at: [-410, 255, -440], fov: 60 },
  gate: { high: 27.2, out: 4.3, wide: 35.4, tall: 4.6 },
  songs: [NEON_VELOCITY],
  sound: SOUND,
  build: createDesert,
};
