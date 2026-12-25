import type { Pack } from '../stock';
import url from './engine-parallax.mp3';

/** Geschrieben von tools/audio/pack.py. */
export const ENGINE_PARALLAX: Pack = {
  url,
  shots: {
    'roll-parallax': [[0.08, 2.788708]],
  },
  loops: {
    'engine-parallax': [2.868708, 12.665708],
  },
};
