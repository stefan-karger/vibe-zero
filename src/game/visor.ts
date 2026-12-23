import type { Stage } from './stage';

export type Point = readonly [number, number];

/** Wie stark sich die Scheibe zu den Seiten aufbiegt und wie viel breiter sie oben und unten wird. */
const BEND = 0.06;
const BULGE = 0.012;

/** So viele rem rücken die Anzeigen näher an den Rand. Hochkant zählt jeder Millimeter Breite. */
const PULL: Record<Stage['layout'], Point> = { wide: [0, 0], flat: [0.6, 0.6], tall: [1.8, 1.3] };

const fixed = (n: number): string => n.toFixed(1);

/** SVG-Linienzug durch die Punkte. */
export function trace(points: readonly Point[]): string {
  return points.map(([x, y], i) => `${i ? 'L' : 'M'}${fixed(x)} ${fixed(y)}`).join('');
}

/**
 * Die gewölbte Scheibe, auf der alle Anzeigen liegen. Texte, Balken, Karte, Linien und Rückspiegel laufen
 * durch dieselbe Abbildung `bend`, deshalb wirken sie wie ein Stück Glas und nicht wie einzelne Aufkleber.
 * Alle Maße in CSS-Pixeln, Ursprung in der Bildmitte, y nach unten.
 */
export class Visor {
  readonly stage: Stage;

  constructor(stage: Stage) {
    this.stage = stage;
  }

  get width(): number { return this.stage.width; }
  get height(): number { return this.stage.height; }
  get rem(): number { return this.stage.rem; }

  /** Punkt in der Ebene -> Punkt auf der Scheibe. Die Mitte bleibt flach, nach außen zieht es auf. */
  bend(x: number, y: number): Point {
    const u = x / (this.width / 2);
    const v = y / (this.height / 2);
    return [x * (1 + BULGE * v * v), y * (1 + BEND * u ** 4)];
  }

  /** Bogen auf gleichbleibender Höhe von x0 nach x1. */
  arc(x0: number, x1: number, y: number, steps = 24): Point[] {
    return Array.from({ length: steps + 1 }, (_, i) => this.bend(x0 + ((x1 - x0) * i) / steps, y));
  }

  /** Abstände in rem vom linken oder rechten und vom oberen oder unteren Bildrand -> Punkt in der Ebene. */
  x(right: boolean, rem: number): number {
    const { inset, layout } = this.stage;
    const d = (rem - PULL[layout][0]) * this.rem;
    return right ? this.width / 2 - inset.right - d : d + inset.left - this.width / 2;
  }

  y(bottom: boolean, rem: number): number {
    const { inset, layout } = this.stage;
    const d = (rem - PULL[layout][1]) * this.rem;
    return bottom ? this.height / 2 - inset.bottom - d : d + inset.top - this.height / 2;
  }
}
