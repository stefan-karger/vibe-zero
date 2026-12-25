import type { Pack } from '../stock';
import url from './engine-limelight.mp3';

/** Geschrieben von tools/audio/pack.py. */
export const ENGINE_LIMELIGHT: Pack = {
  url,
  shots: {
    'roll-limelight': [[0.08, 2.99675]],
  },
  loops: {
    'engine-limelight': [3.07675, 12.83275],
  },
};
