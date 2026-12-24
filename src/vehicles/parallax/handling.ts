import type { ShipParams } from '../../sim/params';
import { HANDLING as LIMELIGHT } from '../limelight/handling';

/** Liegt satt und steckt viel ein, wechselt aber träge die Richtung. Alles Übrige wie beim Limelight. */
export const HANDLING: ShipParams = {
  ...LIMELIGHT,
  maxSpeed: 277,
  thrust: 78,
  turnLow: 2.0,
  turnHigh: 1.0,
  steerRise: 8.5,
  steerFall: 14,
  yawResponse: 13,
  leanForce: 175,
  grip: 9.2,
  maxLateral: 380,
  gripKeep: 0.95,
  driftGrip: 2.5,
  driftMaxLateral: 195,
  driftTurn: 1.55,
  hoverDamping: 20,
  // Zwei Rümpfe, 4,4 m breit, 8,2 m lang
  halfWidth: 2.3,
  bodyRadius: 2.2,
  bodyLength: 3.8,
  nose: 3.7,
  // Schild
  wallDamage: 0.14,
  wallDamageMin: 5,
  wallDamageMax: 17,
  wallSpeedLoss: 0.0027,
  wallScrape: 22,
};
