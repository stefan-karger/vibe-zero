/** Fahrstil. Er bestimmt nur Entscheidungen, nie die Physik: Alle haben denselben Gleiter wie der Spieler. */
export interface Style {
  /** Seitlicher Abstand beim Vorbeifahren von Mitte zu Mitte in Metern. Berührung bei 4,2. */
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
}

export const STYLES = {
  /** Saubere Linie, kaum Fehler. */
  clean: { berth: 5.6, follow: 13, tow: 0, ram: 0, slips: 0.15, reserve: 14 },
  /** Hängt sich an andere und schert aus dem Windschatten aus. */
  tow: { berth: 5.2, follow: 12, tow: 1, ram: 0.15, slips: 0.3, reserve: 18 },
  /** Drängelt, rempelt und fährt den Akku leer. */
  push: { berth: 4.8, follow: 9, tow: 0.3, ram: 1, slips: 0.45, reserve: 12 },
  /** Hält Abstand und spart Energie. */
  calm: { berth: 6, follow: 24, tow: 0, ram: 0, slips: 0.1, reserve: 42 },
  /** Schnell, aber mit vielen Fehlern. */
  wild: { berth: 5, follow: 11, tow: 0.2, ram: 0.35, slips: 1.5, reserve: 8 },
} as const satisfies Record<string, Style>;

export interface Pilot {
  /** Rufname. Frei erfunden, keine echten Personen. */
  name: string;
  /** Startnummer. */
  number: number;
  /** 0 bis 1, wie schnell er ist. */
  pace: number;
  style: keyof typeof STYLES;
}

/** Das Feld. Die Lackierung folgt aus dem Platz in dieser Liste. */
export const DRIVERS: readonly Pilot[] = [
  { name: 'Vesper', number: 7, pace: 1, style: 'clean' },
  { name: 'Quill', number: 31, pace: 0.95, style: 'tow' },
  { name: 'Onyx', number: 88, pace: 0.93, style: 'push' },
  { name: 'Kestrel', number: 12, pace: 0.96, style: 'clean' },
  { name: 'Marlow', number: 54, pace: 0.82, style: 'push' },
  { name: 'Tamsin', number: 19, pace: 0.9, style: 'calm' },
  { name: 'Rook', number: 66, pace: 0.76, style: 'push' },
  { name: 'Halma', number: 3, pace: 0.7, style: 'calm' },
  { name: 'Ilex', number: 41, pace: 0.8, style: 'tow' },
  { name: 'Sable', number: 95, pace: 0.92, style: 'wild' },
  { name: 'Juno', number: 28, pace: 0.86, style: 'wild' },
  { name: 'Bracken', number: 77, pace: 0.55, style: 'push' },
  { name: 'Oriel', number: 16, pace: 0.5, style: 'calm' },
  { name: 'Pike', number: 62, pace: 0.6, style: 'tow' },
  { name: 'Wren', number: 9, pace: 0.45, style: 'clean' },
  { name: 'Umber', number: 83, pace: 0.65, style: 'wild' },
  { name: 'Tern', number: 37, pace: 0.3, style: 'calm' },
  { name: 'Nimbus', number: 50, pace: 0.2, style: 'tow' },
  { name: 'Bodo', number: 99, pace: 0.05, style: 'clean' },
];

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
}

export const LEVELS = {
  easy: { name: 'Leicht', top: 0.885, spread: 0.05, rest: 20, restSpread: 14, slips: 1.6, ram: 0.35 },
  medium: { name: 'Mittel', top: 0.955, spread: 0.05, rest: 8, restSpread: 9, slips: 1, ram: 0.8 },
  hard: { name: 'Schwer', top: 1, spread: 0.04, rest: 0, restSpread: 6, slips: 0.6, ram: 1 },
} as const satisfies Record<string, Level>;

export type LevelName = keyof typeof LEVELS;

/** Auswahl vor dem Start, von links nach rechts. */
export const CHOICES = ['solo', 'easy', 'medium', 'hard'] as const;
export type Choice = (typeof CHOICES)[number];
