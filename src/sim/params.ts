/** Fahrwerte des Gleiters. Einheiten: m, s, m/s. Alle Stellschrauben liegen hier. */
export const DIAPASON = {
  // Antrieb
  maxSpeed: 278, // 1000 km/h
  thrust: 82,
  thrustCurve: 1.7,
  coastDrag: 14,
  coastDragLinear: 0.1,
  brake: 135,
  reverseSpeed: 14,
  /** Wie schnell Tempo über dem aktuellen Limit abgebaut wird (1/s). */
  overspeedDecay: 0.42,
  /** Hangabtrieb entlang der Fahrbahn. */
  slopeGravity: 26,

  // Boost: kostet Energie, kein Nachladen außer auf Ladestreifen
  boostCost: 14,
  boostTime: 1.25,
  boostTopFactor: 1.42,
  boostThrust: 210,
  dashTime: 0.7,
  dashKick: 34,
  dashThrust: 190,
  dashTopFactor: 1.36,

  // Lenkung (rad/s Drehrate bei vollem Einschlag)
  turnLow: 2.1,
  turnHigh: 1.02,
  turnBoost: 0.84,
  yawResponse: 9,
  steerRise: 7,
  steerFall: 11,
  /** Seitenschub in Kurvenrichtung verengt den Bogen, dagegen öffnet er ihn. */
  leanTurn: 0.34,
  leanYaw: 0.1,
  leanForce: 190,
  leanRise: 9,

  // Haftung
  grip: 7.5,
  maxLateral: 330,
  gripKeep: 0.93,
  driftGrip: 1.7,
  driftMaxLateral: 175,
  driftKeep: 0.62,
  driftTurn: 1.55,
  driftBlendIn: 8,
  driftBlendOut: 3.2,

  // Schweben
  hoverHeight: 1.25,
  hoverSpring: 210,
  hoverDamping: 17,
  hoverLoad: 0.45,
  hoverMin: 0.8,
  hoverMax: 2.4,
  halfWidth: 2.2,

  // Luft
  gravity: 60,
  gravityGlide: 36,
  gravityDive: 105,
  airTurn: 0.5,
  airGrip: 1.4,
  airDrag: 5,
  glideDrag: 14,
  hardLanding: 62,

  // Energie und Banden
  maxEnergy: 100,
  rechargeRate: 42,
  wallRestitution: 0.32,
  wallMinBounce: 9,
  wallDamage: 0.2,
  wallDamageMin: 7,
  wallDamageMax: 24,
  wallSpeedLoss: 0.0032,
  wallScrape: 26,
} as const;

export type ShipParams = { readonly [K in keyof typeof DIAPASON]: number };
