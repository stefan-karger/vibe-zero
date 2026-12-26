import type { Pack } from '../stock';
import url from './nightpour.mp3';

/** Geschrieben von tools/audio/pack.py. */
export const NIGHTPOUR: Pack = {
  url,
  shots: {
    'stray-nightpour': [[0.08, 6.08], [6.16, 11.158229]],
    'crowd-nightpour': [[11.238229, 20.189229]],
    'wake-nightpour': [[20.269229, 28.065208]],
  },
  loops: {
    'air-nightpour': [28.145208, 55.145208],
    'hazard-nightpour': [55.345208, 72.326542],
  },
};
