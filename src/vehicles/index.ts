import type { ShipParams } from '../sim/params';
import { LIMELIGHT } from './limelight';
import { LONGSHOT } from './longshot';
import { PARALLAX } from './parallax';
import type { Vehicle } from './types';
import { UNDERTOW } from './undertow';

export type { Vehicle } from './types';

/** Alle Gleiter in der Reihenfolge der Auswahl. Der erste gilt, solange noch keiner gewählt wurde: Er steht ohne Laden bereit. */
export const VEHICLES: readonly [Vehicle, ...Vehicle[]] = [LIMELIGHT, PARALLAX, UNDERTOW, LONGSHOT];

const share = (from: number, to: number, x: number): number => Math.max(0, Math.min(1, (x - from) / (to - from)));

/** Was die Auswahl über einen Gleiter verrät, jeweils 0 bis 1. Kommt aus den Fahrwerten, damit es immer stimmt. */
export const ratings = (h: ShipParams): readonly (readonly [string, number])[] => [
  ['Top speed', share(271, 283, h.maxSpeed)],
  ['Thrust', share(62, 96, h.thrust)],
  ['Agility', share(0.82, 1.2, h.turnHigh * (0.75 + 0.25 * h.steerRise / 12))],
  ['Shield', share(0.38, 0.12, h.wallDamage)],
];
