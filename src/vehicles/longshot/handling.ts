import type { ShipParams } from '../../sim/params';
import { HANDLING as LIMELIGHT } from '../limelight/handling';

/** Der Schnellste auf der Geraden. Nimmt weite Bögen, beschleunigt langsam und verträgt wenig. Alles Übrige wie beim Limelight. */
export const HANDLING: ShipParams = {
  ...LIMELIGHT,
  maxSpeed: 282,
  thrust: 74,
  thrustCurve: 1.8,
  boostTopFactor: 1.4,
  boostThrust: 250,
  turnLow: 1.9,
  turnHigh: 0.95,
  turnBoost: 0.78,
  steerRise: 13,
  yawResponse: 17,
  leanForce: 175,
  grip: 6.9,
  maxLateral: 312,
  gripKeep: 0.91,
  driftKeep: 0.45,
  // Nadel, 3,9 m breit, 8,8 m lang
  halfWidth: 2.0,
  bodyRadius: 1.9,
  bodyLength: 4.6,
  nose: 4.4,
  // Dünne Haut
  wallDamage: 0.28,
  wallDamageMin: 9,
  wallDamageMax: 32,
  wallSpeedLoss: 0.0038,
  hardLanding: 50,
};
