import { VEHICLES, type Vehicle } from '../vehicles';

/** Fahrstil. Er bestimmt nur Entscheidungen, nie die Physik: Jeder Gleiter fährt beim Gegner genau wie beim Spieler. */
export interface Style {
  /** So viel Luft lässt er beim Vorbeifahren zur Seite, in Metern. */
  berth: number;
  /** Abstand nach vorn in Metern, wenn kein Platz zum Vorbeifahren ist. */
  follow: number;
  /** Zug in den Windschatten des Vordermanns, negativ = meidet die Spur direkt dahinter. */
  tow: number;
  /** Angriffslust: 0 rempelt nie, 1 alle paar Sekunden, wenn jemand neben ihm fährt. */
  ram: number;
  /** Fehler je Runde im Mittel. */
  slips: number;
  /** So viel Energie hebt er auf. */
  reserve: number;
  /** So viel will er nach der Hitze noch haben. Reicht es dafür nicht, fährt er außen herum. */
  thrift: number;
  /** Drückt er am Start zu früh auf den Boost? Wahrscheinlichkeit. */
  early: number;
}

export const STYLES = {
  /** Saubere Linie, kaum Fehler. */
  clean: { berth: 1.4, follow: 13, tow: 0, ram: 0, slips: 0.15, reserve: 14, thrift: 30, early: 0 },
  /** Hängt sich an andere und schert aus dem Windschatten aus. */
  tow: { berth: 1, follow: 12, tow: 1, ram: 0.15, slips: 0.3, reserve: 18, thrift: 30, early: 0 },
  /** Drängelt, rempelt und fährt den Akku leer. */
  push: { berth: 0.6, follow: 9, tow: 0.3, ram: 1, slips: 0.45, reserve: 12, thrift: 15, early: 0.06 },
  /** Hält Abstand und spart Energie. */
  calm: { berth: 1.8, follow: 24, tow: 0, ram: 0, slips: 0.1, reserve: 42, thrift: 50, early: 0 },
  /** Schnell, aber mit vielen Fehlern. */
  wild: { berth: 0.8, follow: 11, tow: 0.2, ram: 0.35, slips: 1.5, reserve: 8, thrift: 15, early: 0.25 },
} as const satisfies Record<string, Style>;

export interface Pilot {
  /** Rufname. Frei erfunden, keine echten Personen. */
  name: string;
  /** Startnummer. */
  number: number;
  /** 0 bis 1, wie schnell er ist. */
  pace: number;
  style: keyof typeof STYLES;
  /** Sein Gleiter, siehe src/vehicles. Er passt zum Stil: Wer drängelt, nimmt den mit dem dicken Schild, wer im Windschatten fährt, den schnellsten. */
  glider: string;
}

/** Das Feld. Die Lackierung folgt aus dem Platz in dieser Liste. */
export const DRIVERS: readonly Pilot[] = [
  { name: 'Vesper', number: 7, pace: 1, style: 'clean', glider: 'limelight' },
  { name: 'Quill', number: 31, pace: 0.95, style: 'tow', glider: 'longshot' },
  { name: 'Onyx', number: 88, pace: 0.93, style: 'push', glider: 'parallax' },
  { name: 'Kestrel', number: 12, pace: 0.96, style: 'clean', glider: 'longshot' },
  { name: 'Marlow', number: 54, pace: 0.82, style: 'push', glider: 'parallax' },
  { name: 'Tamsin', number: 19, pace: 0.9, style: 'calm', glider: 'limelight' },
  { name: 'Rook', number: 66, pace: 0.76, style: 'push', glider: 'parallax' },
  { name: 'Halma', number: 3, pace: 0.7, style: 'calm', glider: 'parallax' },
  { name: 'Ilex', number: 41, pace: 0.8, style: 'tow', glider: 'longshot' },
  { name: 'Sable', number: 95, pace: 0.92, style: 'wild', glider: 'undertow' },
  { name: 'Juno', number: 28, pace: 0.86, style: 'wild', glider: 'undertow' },
  { name: 'Bracken', number: 77, pace: 0.55, style: 'push', glider: 'parallax' },
  { name: 'Oriel', number: 16, pace: 0.5, style: 'calm', glider: 'undertow' },
  { name: 'Pike', number: 62, pace: 0.6, style: 'tow', glider: 'longshot' },
  { name: 'Wren', number: 9, pace: 0.45, style: 'clean', glider: 'undertow' },
  { name: 'Umber', number: 83, pace: 0.65, style: 'wild', glider: 'undertow' },
  { name: 'Tern', number: 37, pace: 0.3, style: 'calm', glider: 'limelight' },
  { name: 'Nimbus', number: 50, pace: 0.2, style: 'tow', glider: 'limelight' },
  { name: 'Bodo', number: 99, pace: 0.05, style: 'clean', glider: 'limelight' },
];

/** Die Gleiter der ersten `count` Fahrer. Sind es mehr als im Feld, geht es von vorn los. */
export const garage = (count: number): Vehicle[] => Array.from({ length: count }, (_, i) => VEHICLES.find((v) => v.id === DRIVERS[i % DRIVERS.length]!.glider) ?? VEHICLES[0]);

/** Schwierigkeit: verschiebt das ganze Feld, unabhängig davon, wo der Spieler fährt. */
export interface Level {
  name: string;
  /** Tempo ohne Boost als Anteil der Spitze: beim Schnellsten, und so viel weniger beim Langsamsten. */
  top: number;
  spread: number;
  /** Pause zwischen zwei Boosts in Sekunden: beim Schnellsten, und so viel mehr beim Langsamsten. */
  rest: number;
  restSpread: number;
  /** Faktoren für Fehler und Angriffslust. */
  slips: number;
  ram: number;
  /** So oft gelingt dem Schnellsten der Raketenstart, dem Langsamsten nie. */
  rocket: number;
}

export const LEVELS = {
  easy: { name: 'Easy', top: 0.885, spread: 0.05, rest: 20, restSpread: 14, slips: 1.6, ram: 0.35, rocket: 0.1 },
  medium: { name: 'Medium', top: 0.955, spread: 0.05, rest: 8, restSpread: 9, slips: 1, ram: 0.8, rocket: 0.3 },
  hard: { name: 'Hard', top: 1, spread: 0.04, rest: 0, restSpread: 6, slips: 0.6, ram: 1, rocket: 0.65 },
} as const satisfies Record<string, Level>;

export type LevelName = keyof typeof LEVELS;

/** Spielarten, von links nach rechts: allein gegen die eigene Bestzeit, vier Rennen um Punkte, ein einzelnes Rennen. */
export const MODES = ['time', 'cup', 'race'] as const;
export type Mode = (typeof MODES)[number];

/** Wer mitfährt. `solo` ist das Zeitfahren: allein, eine Runde, gegen den Geist der eigenen Bestzeit. */
export const CHOICES = ['solo', 'easy', 'medium', 'hard'] as const;
export type Choice = (typeof CHOICES)[number];
