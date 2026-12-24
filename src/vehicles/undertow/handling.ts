import type { ShipParams } from '../../sim/params';
import { HANDLING as LIMELIGHT } from '../limelight/handling';

/** Wendig, zieht gut an und driftet weich, dafür fehlt ihm oben Tempo. Alles Übrige wie beim Limelight. */
export const HANDLING: ShipParams = {
  ...LIMELIGHT,
  maxSpeed: 276,
  thrust: 92,
  boostThrust: 300,
  boostTopFactor: 1.43,
  turnLow: 2.3,
  turnHigh: 1.12,
  turnBoost: 0.95,
  steerRise: 15,
  steerFall: 21,
  yawResponse: 19,
  leanForce: 195,
  leanTurn: 0.36,
  grip: 7,
  maxLateral: 325,
  driftGrip: 1.85,
  driftKeep: 0.6,
  driftTurn: 1.75,
  airTurn: 0.62,
  gravityGlide: 32,
  // Flügel, 4,9 m breit, 7,1 m lang
  halfWidth: 2.5,
  bodyRadius: 2.3,
  bodyLength: 2.5,
  bodyHeight: 1.6,
  nose: 2.7,
  wallDamage: 0.24,
};
