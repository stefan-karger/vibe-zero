import type { Pack } from '../stock';
import url from './mirage.mp3';

/** Geschrieben von tools/audio/pack.py. */
export const MIRAGE: Pack = {
  url,
  shots: {
    'stray-mirage': [[0.08, 4.953417], [5.033417, 9.957812]],
    'crowd-mirage': [[10.037813, 18.826062]],
  },
  loops: {
    'air-mirage': [18.906063, 43.063729],
    'stands-mirage': [43.263729, 57.715729],
  },
};
