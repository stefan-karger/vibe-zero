import type { Track } from '../../src/track/track.ts';

/** Punkt auf dem Blatt oder in der Ebene. */
export type Spot = readonly [number, number];

/** Was ein Hintergrund zum Zeichnen braucht. Ost, Süd und Höhe in Metern, Ergebnis in Pixeln auf dem Blatt. */
export interface Sheet {
  /** Pixel je Meter. */
  k: number;
  X(east: number, high: number): number;
  Y(south: number, high: number): number;
  poly(points: readonly Spot[], close?: boolean): string;
  line(points: readonly { x: number; y: number; z: number }[]): string;
  mix(a: readonly number[], b: readonly number[], t: number): string;
  /** Kantenlänge der Karte und Höhe des Blatts. */
  MAP: number;
  H: number;
}

/** Ein Streckenplan: alles, was ihn von den anderen unterscheidet. Den Rest zeichnet plot-map.ts. */
export interface Plan {
  track: Track;
  file: string;
  /** Steht hinter der Länge unter dem Namen. */
  about: string;
  /** So viele Meter passen auf die Karte, und dieser Punkt liegt in der Mitte. */
  span: number;
  at: Spot;
  /** Wie weit Höhen nach rechts kippen, je Meter. Nach oben kippen sie immer. */
  lean: number;
  /** Abschnitte: Stelle als Nummer des Kontrollpunkts, Seite, Name, Erklärung. */
  sections: readonly (readonly [number, number, string, string])[];
  /** Zeichenerklärung. `edges` zeigt nur die Ränder, `pipe` eine Röhre mit Ringen. */
  key: readonly (readonly [color: string, name: string, as?: 'edges' | 'pipe'])[];
  /** Ohne Banden, von und bis in Metern. */
  open?: readonly Spot[];
  /** Hier stehen Ringe um die Röhre, in Metern. */
  rings?: readonly number[];
  /** Was über einem anderen Stück der Strecke liegt, von und bis in Metern. */
  over?: readonly Spot[];
  /** Hier wäre ein Fahrtrichtungspfeil zu viel, von und bis in Metern. */
  plain?: readonly Spot[];
  backdrop(sheet: Sheet): string;
}
