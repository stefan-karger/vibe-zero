import type { Pack } from '../stock';
import url from './saltglass.mp3';

/** Geschrieben von tools/audio/pack.py. */
export const SALTGLASS: Pack = {
  url,
  shots: {
    'stray-saltglass': [[0.08, 3.587333], [3.667333, 6.385708], [6.465708, 9.329937]],
    'crowd-saltglass': [[9.409937, 18.301854]],
  },
  loops: {
    'air-saltglass': [18.381854, 42.573688],
  },
};
