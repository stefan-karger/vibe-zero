import type { Pack } from '../stock';
import url from './air.mp3';

/** Geschrieben von tools/audio/pack.py. */
export const AIR: Pack = {
  url,
  shots: {
    'blast': [[0.08, 4.640167], [4.720167, 9.196]],
  },
  loops: {
    'wind': [9.276, 20.7925],
    'draft': [20.9925, 32.549],
    'hall': [32.749, 38.9885],
  },
};
