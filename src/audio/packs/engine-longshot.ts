import type { Pack } from '../stock';
import url from './engine-longshot.mp3';

/** Geschrieben von tools/audio/pack.py. */
export const ENGINE_LONGSHOT: Pack = {
  url,
  shots: {
    'roll-longshot': [[0.08, 2.702708]],
  },
  loops: {
    'engine-longshot': [2.782708, 11.055021],
  },
};
