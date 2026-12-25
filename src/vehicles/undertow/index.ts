import { ENGINE_UNDERTOW as SOUND } from '../../audio/packs/engine-undertow';
import { packed } from '../shared/packed';
import type { Vehicle } from '../types';
import { HANDLING } from './handling';
import { NUMBER, PAINT } from './paint';
import shape from './shape.json';

/** Nurflügel mit aufsteigenden Sicheln. Violett und schwarz mit Mint. Netze und Bilder baut tools/blender/gliders/build.mjs. */
export const UNDERTOW: Vehicle = {
  id: 'undertow',
  name: 'Undertow',
  trait: 'Quick to turn',
  number: NUMBER,
  color: '#7a3cff',
  room: 0.2,
  debris: [[0.10, 0.028, 0.38], [0.03, 0.032, 0.04], [0.02, 0.022, 0.035], [0.10, 0.028, 0.38], [0.045, 0.047, 0.055], [0.03, 0.032, 0.04], [0.16, 0.55, 0.36], [0.09, 0.09, 0.10]],
  handling: HANDLING,
  sound: SOUND,
  form: packed('Undertow', shape, PAINT, {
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
