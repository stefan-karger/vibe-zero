import type { ShipParams } from '../../sim/params';

/** Fahrwerte des Limelight. Was die Namen bedeuten, steht in sim/params.ts. */
export const HANDLING: ShipParams = {
  // Antrieb
  maxSpeed: 278, // 1000 km/h
  thrust: 82,
  thrustCurve: 1.7,
  coastDrag: 14,
  coastDragLinear: 0.1,
  brake: 135,
  reverseSpeed: 14,
  overspeedDecay: 0.42,
  slopeGravity: 26,

  // Boost: kostet Energie, kein Nachladen außer auf Ladestreifen
  boostCost: 14,
  boostTime: 1.35,
  boostTopFactor: 1.42,
  boostThrust: 270,
  dashTime: 0.7,
  dashKick: 34,
  dashThrust: 190,
  dashTopFactor: 1.36,
  dashCooldown: 0.35,

  // Windschatten: im vollen Sog dicht hinter einem anderen
  draftTop: 0.06,
  draftThrust: 40,

  // Lenkung (rad/s Drehrate bei vollem Einschlag)
  turnLow: 2.1,
  turnHigh: 1.02,
  turnBoost: 0.84,
  yawResponse: 16,
  steerRise: 12,
  steerFall: 18,
  leanTurn: 0.34,
  leanYaw: 0.1,
  leanForce: 190,
  leanRise: 9,

  // Haftung
  grip: 7.5,
  maxLateral: 330,
  gripKeep: 0.93,
  driftGrip: 2.1,
  driftMaxLateral: 175,
  driftKeep: 0.5,
  driftTurn: 1.65,
  driftBlendIn: 8,
  driftBlendOut: 6.5,

  // Schweben
  hoverHeight: 1.25,
  hoverSpring: 210,
  hoverDamping: 17,
  hoverLoad: 0.45,
  hoverMin: 0.8,
  hoverMax: 2.4,

  // Größe: 4,2 m breit, 7,3 m lang
  halfWidth: 2.2,
  bodyRadius: 2.1,
  bodyLength: 3.1,
  bodyHeight: 2,
  nose: 3,

  // Luft
  gravity: 64,
  gravityGlide: 36,
  gravityDive: 105,
  airTurn: 0.5,
  airGrip: 1.4,
  airDrag: 5,
  airBoost: 0.35,
  glideDrag: 7,
  hardLanding: 54,

  // Energie und Banden
  maxEnergy: 100,
  rechargeRate: 42,
  wallRestitution: 0.32,
  wallMinBounce: 9,
  wallDamage: 0.2,
  wallDamageMin: 7,
  wallDamageMax: 24,
  wallDamageCooldown: 0.12,
  wallSpeedLoss: 0.0032,
  wallScrape: 26,
};
