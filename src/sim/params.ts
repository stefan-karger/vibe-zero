/** Fahrwerte eines Gleiters. Einheiten: m, s, m/s. Die Zahlen stehen bei den Gleitern in src/vehicles. */
export interface ShipParams {
  // Antrieb. Der Schub lässt mit dem Tempo nach, bei `thrustCurve` über 1 erst spät
  /** Ohne Boost. */
  readonly maxSpeed: number;
  readonly thrust: number;
  readonly thrustCurve: number;
  /** Abbremsen ohne Gas: fest und je m/s. */
  readonly coastDrag: number;
  readonly coastDragLinear: number;
  readonly brake: number;
  readonly reverseSpeed: number;
  /** Wie schnell Tempo über dem aktuellen Limit abgebaut wird (1/s). */
  readonly overspeedDecay: number;
  /** Hangabtrieb entlang der Fahrbahn. */
  readonly slopeGravity: number;

  // Boost: kostet Energie, kein Nachladen außer auf Ladestreifen
  readonly boostCost: number;
  readonly boostTime: number;
  readonly boostTopFactor: number;
  readonly boostThrust: number;
  /** Schubplatte: sofort so viel Tempo dazu, dann Nachschub. */
  readonly dashTime: number;
  readonly dashKick: number;
  readonly dashThrust: number;
  readonly dashTopFactor: number;
  /** Sperre, damit man eine Platte an der Kante nicht mehrfach auslöst. */
  readonly dashCooldown: number;

  // Windschatten: im vollen Sog dicht hinter einem anderen, Anteil der Spitze und Schub dazu
  readonly draftTop: number;
  readonly draftThrust: number;

  // Lenkung (rad/s Drehrate bei vollem Einschlag)
  /** Im Stand, bei Höchsttempo und im vollen Boost. */
  readonly turnLow: number;
  readonly turnHigh: number;
  readonly turnBoost: number;
  /** Wie rasch die Nase folgt und der Einschlag auf- und abbaut (1/s). */
  readonly yawResponse: number;
  readonly steerRise: number;
  readonly steerFall: number;
  /** Seitenschub in Kurvenrichtung verengt den Bogen, dagegen öffnet er ihn. */
  readonly leanTurn: number;
  readonly leanYaw: number;
  readonly leanForce: number;
  readonly leanRise: number;

  // Haftung: wie rasch die Fahrt der Nase folgt (1/s), Obergrenze quer (m/s²) und wie viel vom Quertempo dabei zu Fahrt wird.
  readonly grip: number;
  readonly maxLateral: number;
  readonly gripKeep: number;
  /** Im Drift. `driftTurn` ist der Faktor für die Drehrate, dazu Ein- und Ausblenden (1/s). */
  readonly driftGrip: number;
  readonly driftMaxLateral: number;
  readonly driftKeep: number;
  readonly driftTurn: number;
  readonly driftBlendIn: number;
  readonly driftBlendOut: number;

  // Schweben: eine Feder hält ihn auf Höhe, Fliehkraft drückt ihn tiefer (`hoverLoad`)
  readonly hoverHeight: number;
  readonly hoverSpring: number;
  readonly hoverDamping: number;
  readonly hoverLoad: number;
  readonly hoverMin: number;
  readonly hoverMax: number;

  // Größe
  /** Halbe Breite an der Bande. */
  readonly halfWidth: number;
  /** Zusammenstöße rechnen mit einer liegenden Kapsel: Radius vorn und hinten, und wie lang das gerade Stück dazwischen ist. */
  readonly bodyRadius: number;
  readonly bodyLength: number;
  /** Wer höher oder tiefer fliegt, kommt vorbei. */
  readonly bodyHeight: number;
  /** So weit vor der Mitte stößt er an Pfeiler und Häuser. */
  readonly nose: number;

  // Luft: Schwerkraft, mit gehobener und mit gesenkter Nase
  readonly gravity: number;
  readonly gravityGlide: number;
  readonly gravityDive: number;
  readonly airTurn: number;
  readonly airGrip: number;
  readonly airDrag: number;
  readonly airBoost: number;
  readonly glideDrag: number;
  /** Härter aufzusetzen kostet Tempo und Energie, in m/s. */
  readonly hardLanding: number;

  // Energie und Banden
  readonly maxEnergy: number;
  readonly rechargeRate: number;
  /** Rückprall als Anteil, Schaden je m/s Aufprall, Tempoverlust beim Aufprall und beim Schrammen (m/s²). */
  readonly wallRestitution: number;
  readonly wallMinBounce: number;
  readonly wallDamage: number;
  readonly wallDamageMin: number;
  readonly wallDamageMax: number;
  readonly wallDamageCooldown: number;
  readonly wallSpeedLoss: number;
  readonly wallScrape: number;
}
