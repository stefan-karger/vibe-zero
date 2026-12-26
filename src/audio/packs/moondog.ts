import type { Pack } from '../stock';
import url from './moondog.mp3';

/** Geschrieben von tools/audio/pack.py. */
export const MOONDOG: Pack = {
  url,
  shots: {
    'stray-moondog': [[0.08, 6.58], [6.66, 11.042479], [11.122479, 17.595521]],
    'crowd-moondog': [[17.675521, 26.224667]],
  },
  loops: {
    'air-moondog': [26.304667, 54.486],
    'hazard-moondog': [54.686, 62.131333],
  },
};
