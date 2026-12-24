import { createDesert } from '../../render/desert/desert';
import type { World } from '../types';
import { mirageMeridian } from './layout';

/** Nachmittag in der Wüste vor Neo Dubai. */
export const MIRAGE: World = {
  id: 'mirage',
  layout: mirageMeridian,
  place: 'Neo Dubai',
  bestKey: 'vibe-zero.best.mirage-meridian.v1',
  view: { from: [-985, 80, -815], at: [-410, 255, -440], fov: 60 },
  build: createDesert,
};
