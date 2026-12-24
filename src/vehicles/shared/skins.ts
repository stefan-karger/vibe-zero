import type { P3 } from './math';

/** Farbplatz: 0 fest, 1 bis 3 kommen aus dem Lackschema (Haupt-, Grund-, Trennfarbe). */
export interface Skin {
  rgb: P3;
  slot: number;
  /** Spiegelung bei senkrechtem Blick, 0..1; 1 ist Kanzelglas */
  gloss: number;
  /** Unschärfe der Spiegelung in Mip-Stufen, 0..8 */
  rough: number;
  /** 0 keins, 1 Düse, 2 Positionslicht, 3 Bremslicht, 4 Schwebefeld, 5 Kanzelglas, 6 Lichtband in Strahlfarbe */
  glow: number;
  /** Farbe, die vom Ort abhängt, statt `rgb`. */
  at?: (p: P3) => P3;
}
export const skin = (rgb: P3, gloss: number, rough: number, slot = 0, glow = 0): Skin => ({ rgb, slot, gloss, rough, glow });

/** Lack: satiniert unter Klarlack. Die Spiegelung ist weich, die schmale Spitze kommt im Shader dazu. */
export const MAIN = skin([1, 1, 1], 0.19, 1.7, 1);
export const BASE = skin([1, 1, 1], 0.23, 1.6, 2);
export const TRIM = skin([1, 1, 1], 0.16, 1.9, 3);
/** Blankes Metall ab Glanz 0,4: lebt fast nur von der Spiegelung und färbt sie in der eigenen Farbe. */
export const METAL = skin([0.250, 0.258, 0.280], 0.62, 2.5);
export const STEEL = skin([0.46, 0.465, 0.48], 0.80, 1.5);
/** Sichtcarbon: Unterseite, Maschinenrücken und Schächte. Dunkel und seidig, das Gewebe zeichnet der Shader. */
export const DARK = skin([0.030, 0.032, 0.037], 0.10, 4.5);
export const VOID = skin([0.006, 0.007, 0.010], 0, 0);
export const GLASS = skin([0.010, 0.016, 0.022], 1, 0, 0, 5);
export const HEAT_WALL = skin([0.02, 0.16, 0.55], 0, 0, 0, 1);
export const HEAT_EDGE = skin([0.03, 0.22, 1.0], 0, 0, 0, 1);
export const HEAT_MID = skin([0.03, 0.42, 0.85], 0, 0, 0, 1);
export const HEAT_CORE = skin([0.06, 0.62, 0.95], 0, 0, 0, 1);
export const LAMP = skin([0.10, 0.80, 1.0], 0, 0, 0, 2);
export const BRAKE = skin([0.115, 0.002, 0.005], 0.02, 4, 0, 3);
/** Innenseite der Bremsklappen. */
export const CARBON = skin([0.044, 0.046, 0.052], 0.16, 4.5);
export const woven = (s: Skin): boolean => s === DARK || s === CARBON;
export const HOVER = skin([0.08, 0.62, 1.0], 0, 0, 0, 4);
/** Kennlicht der Gegner: hält auch dunkle Lackierungen gegen die Bahn sichtbar. */
export const BAND = skin([1, 1, 1], 0, 0, 0, 6);

export type Scheme = readonly [P3, P3, P3];
/** Lackschemata der Flotte: kräftige Grundfarben. Weiß, Schwarz und Blau als große Flächen bleiben dem Spieler. */
export const SCHEMES: readonly Scheme[] = [
  [[0.92, 0.52, 0.015], [0.040, 0.043, 0.054], [0.72, 0.72, 0.70]],
  [[0.95, 0.235, 0.022], [0.085, 0.030, 0.014], [0.80, 0.70, 0.52]],
  [[0.09, 0.62, 0.08], [0.026, 0.135, 0.075], [0.78, 0.82, 0.70]],
  [[0.36, 0.09, 0.90], [0.085, 0.032, 0.240], [0.80, 0.78, 0.88]],
  [[0.02, 0.50, 0.58], [0.010, 0.110, 0.130], [0.95, 0.20, 0.02]],
  [[0.70, 0.015, 0.020], [0.170, 0.008, 0.016], [0.86, 0.72, 0.40]],
  [[0.85, 0.10, 0.36], [0.150, 0.012, 0.085], [0.80, 0.78, 0.80]],
  [[0.60, 0.46, 0.25], [0.075, 0.085, 0.035], [0.50, 0.90, 0.05]],
];
