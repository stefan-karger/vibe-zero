import { ENGINE_PARALLAX as SOUND } from '../../audio/packs/engine-parallax';
import { packed } from '../shared/packed';
import type { Vehicle } from '../types';
import { HANDLING } from './handling';
import { NUMBER, PAINT } from './paint';
import shape from './shape.json';

/** Zwei Rümpfe unter einem Bogen, dazwischen hängt die Kanzel. Rot und knochenweiß. Netze und Bilder baut tools/blender/gliders/build.mjs. */
export const PARALLAX: Vehicle = {
  id: 'parallax',
  name: 'Parallax',
  trait: 'Planted and tough',
  number: NUMBER,
  color: '#e01b22',
  room: 0.7,
  debris: [[0.42, 0.010, 0.014], [0.50, 0.48, 0.43], [0.03, 0.032, 0.04], [0.42, 0.010, 0.014], [0.045, 0.047, 0.055], [0.50, 0.48, 0.43], [0.03, 0.032, 0.04], [0.09, 0.09, 0.10]],
  handling: HANDLING,
  sound: SOUND,
  form: packed('Parallax', shape, PAINT, {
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
