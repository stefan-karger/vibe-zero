import { ENGINE_LONGSHOT as SOUND } from '../../audio/packs/engine-longshot';
import { packed } from '../shared/packed';
import type { Vehicle } from '../types';
import { HANDLING } from './handling';
import { NUMBER, PAINT } from './paint';
import shape from './shape.json';

/** Nadel mit einer großen Ringturbine. Gelb und schwarz. Netze und Bilder baut tools/blender/gliders/build.mjs. */
export const LONGSHOT: Vehicle = {
  id: 'longshot',
  name: 'Longshot',
  trait: 'Top speed, thin skin',
  number: NUMBER,
  color: '#ffc21a',
  room: 1.3,
  debris: [[0.62, 0.33, 0.010], [0.03, 0.032, 0.04], [0.045, 0.047, 0.055], [0.62, 0.33, 0.010], [0.03, 0.032, 0.04], [0.30, 0.30, 0.31], [0.02, 0.022, 0.026], [0.09, 0.09, 0.10]],
  handling: HANDLING,
  sound: SOUND,
  form: packed('Longshot', shape, PAINT, {
    player: new URL('./player.bin', import.meta.url).href,
    fleet: new URL('./fleet.bin', import.meta.url).href,
    marks: new URL('./marks.png', import.meta.url).href,
    seams: new URL('./seams.png', import.meta.url).href,
    playerShade: new URL('./player-shade.webp', import.meta.url).href,
    nearShade: new URL('./near-shade.webp', import.meta.url).href,
    middleShade: new URL('./middle-shade.webp', import.meta.url).href,
    relief: new URL('./player-relief.webp', import.meta.url).href,
  }),
};
