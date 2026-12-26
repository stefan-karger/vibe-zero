/** Kontrollpunkt eines B-Splines: Die Strecke schneidet Ecken leicht an. Einheiten: Meter, y ist die Höhe. */
export interface ControlPoint {
  p: readonly [number, number, number];
  /** Neigung in Grad, positiv kippt nach rechts. Rollt die Fahrbahn einmal herum, zählt sie über die Runde weiter, siehe `rollPerLap`. */
  roll: number;
  /** Lage der Fahrbahn als Vektor statt über `roll`. Nur so geht es auch senkrecht und über Kopf. Dann brauchen ihn alle Punkte. */
  up?: readonly [number, number, number];
  /** Fahrbahnbreite in Metern. */
  width: number;
  /** Wölbung des Querschnitts in Grad über die Breite. 0 = flach, 180 = Halbröhre, unter -360 = Röhre, auf der man außen fährt. */
  curl: number;
}

/** Schubplatte, Ladestreifen, Lücke zum Springen, Rand ohne Bande, Blankeis, Hitze. */
export type ZoneKind = 'dash' | 'recharge' | 'gap' | 'open' | 'ice' | 'heat';

/** Zonen hängen am Kontrollpunkt-Parameter t, damit sie Layoutänderungen mitmachen. */
export interface ZoneDef {
  kind: ZoneKind;
  t0: number;
  t1: number;
  /** Querlage als Anteil der halben Breite, -1 = linke Kante, 1 = rechte Kante. */
  u0?: number;
  u1?: number;
  /** Nur in dieser Stufe des Rennens, siehe Race.stage. Ohne Angabe immer. */
  stage?: number;
}

export interface TrackLayout {
  name: string;
  points: readonly ControlPoint[];
  /** So viele Grad kommen je Runde bei `roll` dazu. */
  rollPerLap: number;
  zones: readonly ZoneDef[];
  /** Startpunkt in Metern hinter der Ziellinie. */
  startBehindLine: number;
}
