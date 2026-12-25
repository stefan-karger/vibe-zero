import type { BufferGeometry } from 'three';
import type { Slot } from './hull';
import type { P2, P3 } from './math';

/** 0 = Spieler, 1 bis 3 = Flotte nah, mittel, fern. */
export type Level = 0 | 1 | 2 | 3;

/** Kantenlänge der gebackenen Texturen je Stufe; die fernste kommt ohne aus. */
export const BAKE = [2048, 1024, 512, 0] as const;

/** So weit wird er bei dieser Schräglage angehoben, damit die Außenkante nicht in die Fahrbahn taucht. */
export const clearance = (roll: number): number => Math.abs(Math.sin(roll)) * 1.5;

/** Ein Triebwerk: Mitte, Radius, Mündung und wie weit hinten im Schlund die Glut sitzt (z). */
export interface Jet {
  x: number;
  y: number;
  r: number;
  exit: number;
  hearth: number;
  /** Flache oder hochkante Düse: Der Strahl ist um so viel breiter und höher als `r`. */
  stretch?: P2;
}

/** Bewegliches Teil der rechten Seite. Links bewegt sich dasselbe gespiegelt. */
export interface Joint {
  hinge: P3;
  axis: P3;
  /** Winkel zur Bremse, 0 bis 1. */
  angle(brake: number): number;
}

/** Form und Lack eines Gleiters. Material, Strahl und Detailstufen sind bei allen gleich. */
export interface Form {
  name: string;
  /** Die großen Düsen zuerst, aus den ersten beiden sprüht es beim Boost. */
  jets: readonly Jet[];
  /** Umkreis in Metern. */
  reach: number;
  /** Farbplätze des Spielers. */
  paint: readonly P3[];
  /** So weit sitzt das Cockpit von dem des Limelight entfernt. */
  seat: P3;
  /** Falsch, solange die Netze noch unterwegs sind. Fehlt, wenn sie im Code stehen. */
  readonly loaded?: boolean;
  /** Holt die Netze. Mehrfach rufen schadet nicht. */
  load?(): Promise<void>;
  /** Netz einer Stufe. */
  mesh(level: Level): BufferGeometry;
  /** Höchstens zwei. Gilt erst, wenn das Netz des Spielers steht. */
  joints(): readonly Joint[];
  /** Fugen, beim Spieler auch Schrift und Nummer. */
  drawing(own: boolean): Slot;
  /** Adressen der gebackenen Verschattung für Spieler, nah und mittel. */
  shades: readonly [string, string, string];
  /** Adresse der gebackenen Kanten und Fugen, nur für den Spieler. */
  relief: string;
}
