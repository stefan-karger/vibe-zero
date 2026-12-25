import { ENGINE_LIMELIGHT as SOUND } from '../../audio/packs/engine-limelight';
import type { Vehicle } from '../types';
import { HANDLING } from './handling';
import { FORM, RACE_NUMBER } from './model';

/** Ausgewogen, weiß, schwarz und blau mit roten Akzenten. */
export const LIMELIGHT: Vehicle = {
  id: 'limelight',
  name: 'Limelight',
  trait: 'No weak spot',
  number: RACE_NUMBER,
  color: '#1f66ff',
  room: 0,
  // Weiß und Schwarz überwiegen wie auf dem Rumpf
  debris: [[0.55, 0.56, 0.60], [0.03, 0.032, 0.04], [0.02, 0.10, 0.55], [0.045, 0.047, 0.055], [0.55, 0.56, 0.60], [0.03, 0.032, 0.04], [0.02, 0.10, 0.55], [0.09, 0.09, 0.10], [0.50, 0.012, 0.016]],
  handling: HANDLING,
  sound: SOUND,
  form: FORM,
};
