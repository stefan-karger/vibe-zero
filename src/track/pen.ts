import { Vector3 } from 'three';
import type { ControlPoint, ZoneDef } from './layout';

/** Werkzeug zum Zeichnen einer Strecke. `Plot` setzt Punkte auf eine Karte, `Pen` fährt und lenkt. */

const DEG = Math.PI / 180;
const UP = new Vector3(0, 1, 0);

/** Schubplatte ab t. */
export const dash = (t: number, u0: number, u1: number, length: number): ZoneDef => ({ kind: 'dash', t0: t, t1: t + length, u0, u1 });

/** Ladestreifen, immer auf beiden Seiten: Auch im Gedränge ist dann eine frei. `inner` ist der Abstand von der Mitte als Anteil der halben Breite. */
export const recharge = (t0: number, t1: number, inner = 0.35): ZoneDef[] => [
  { kind: 'recharge', t0, t1, u0: -0.85, u1: -inner },
  { kind: 'recharge', t0, t1, u0: inner, u1: 0.85 },
];

/** Setzt Punkte an feste Stellen, die Lage über `roll`. Für Strecken, die sich um gegebene Bauten winden. */
export class Plot {
  readonly points: ControlPoint[] = [];
  width: number;

  constructor(width: number) {
    this.width = width;
  }

  at(x: number, y: number, z: number, roll = 0, curl = 0): void {
    this.points.push({ p: [x, y, z], roll, width: this.width, curl });
  }

  /** Kreisbogen. Winkel in Grad in der xz-Ebene, 0 = +x, 90 = +z. */
  arc(cx: number, cz: number, r: number, a0: number, a1: number, steps: number, y0: number, y1: number, roll: number, curl = 0): void {
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      const a = ((a0 + (a1 - a0) * k) * Math.PI) / 180;
      this.at(cx + Math.cos(a) * r, y0 + (y1 - y0) * k, cz + Math.sin(a) * r, roll, curl);
    }
  }
}

/** Fährt und lenkt, die Lage steht als Vektor in den Punkten. So gehen auch Loopings. */
export class Pen {
  readonly points: ControlPoint[] = [];
  readonly marks: Record<string, number> = {};
  readonly start: Vector3;
  readonly at: Vector3;
  /** Fahrtrichtung in Grad, 0 = +x, 90 = +z. Rechtskurven zählen vorwärts. */
  heading: number;
  width: number;
  curl = 0;

  constructor(start: readonly [number, number, number], heading: number, width: number) {
    this.start = new Vector3(...start);
    this.at = this.start.clone();
    this.heading = heading;
    this.width = width;
  }

  /** Merkt sich die Stelle für die Zonen. */
  mark(name: string): void {
    this.marks[name] = this.points.length - 1;
  }

  /** Kontrollpunkt-Parameter `metres` hinter einer gemerkten Stelle. Gemessen von Punkt zu Punkt, in Bögen kommt die Strecke etwas früher an. */
  past(name: string, metres: number): number {
    const { points } = this;
    let i = this.marks[name]!;
    for (let rest = metres; ; i++) {
      const [a, b] = [points[(i + points.length) % points.length]!.p, points[(i + 1) % points.length]!.p];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      if (rest <= d) return (i + rest / d + points.length) % points.length;
      rest -= d;
    }
  }

  private ahead(): Vector3 {
    return new Vector3(Math.cos(this.heading * DEG), 0, Math.sin(this.heading * DEG));
  }

  private put(up: Vector3): void {
    this.points.push({ p: [this.at.x, this.at.y, this.at.z], up: [up.x, up.y, up.z], roll: 0, width: this.width, curl: this.curl });
  }

  /** Aufrecht oder in die Kurve geneigt, `bank` in Grad, positiv kippt nach rechts. */
  private lean(bank: number): void {
    const right = this.ahead().cross(UP);
    this.put(UP.clone().multiplyScalar(Math.cos(bank * DEG)).addScaledVector(right, Math.sin(bank * DEG)));
  }

  /** Geradeaus. `rise` Meter höher, `to` sind Breite und Wölbung am Ende. */
  straight(length: number, rise = 0, steps = Math.max(1, Math.round(length / 170)), to: { width?: number; curl?: number } = {}): void {
    const d = this.ahead();
    const from = this.at.clone(); const { width, curl } = this;
    for (let i = 1; i <= steps; i++) {
      const k = i / steps; const soft = k * k * (3 - 2 * k);
      this.at.copy(from).addScaledVector(d, length * k);
      this.at.y = from.y + rise * soft;
      this.width = width + ((to.width ?? width) - width) * soft;
      this.curl = curl + ((to.curl ?? curl) - curl) * soft;
      this.lean(0);
    }
  }

  /** Bogen nach rechts (`angle` positiv) oder links, dabei `rise` Meter höher und bis `bank` Grad geneigt. */
  turn(radius: number, angle: number, rise = 0, bank = 30): void {
    const side = Math.sign(angle);
    const steps = Math.max(2, Math.round(Math.abs(angle) / Math.min(24, 9000 / radius)));
    const middle = this.at.clone().addScaledVector(this.ahead().cross(UP), side * radius);
    const y = this.at.y; const from = this.heading;
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      this.heading = from + angle * k;
      this.at.copy(middle).addScaledVector(this.ahead().cross(UP), -side * radius);
      this.at.y = y + rise * k * k * (3 - 2 * k);
      this.lean(side * bank * Math.min(1, Math.sin(Math.PI * Math.min(1, k * 0.94)) * 1.6));
    }
  }

  /** Einmal über Kopf. Die Bahn wandert dabei zur Seite, sonst träfe die Ausfahrt auf die Einfahrt. */
  loop(radius: number, aside: number): void {
    const d = this.ahead(); const right = d.clone().cross(UP); const from = this.at.clone();
    const steps = 18;
    for (let i = 1; i <= steps; i++) {
      const k = i / steps; const a = k * 2 * Math.PI;
      this.at.copy(from).addScaledVector(d, radius * Math.sin(a)).addScaledVector(UP, radius * (1 - Math.cos(a)))
        .addScaledVector(right, aside * (k - Math.sin(a) / (2 * Math.PI)));
      this.put(UP.clone().multiplyScalar(Math.cos(a)).addScaledVector(d, -Math.sin(a)));
    }
  }
}

/**
 * Schließt eine Runde, in der zwei Geraden offen sind: `draw` zeichnet sie mit deren Längen. Die Längen verschieben das Ende
 * geradlinig, also genügt ein Gleichungssystem mit zwei Unbekannten. Die beiden Geraden müssen dafür in verschiedene Richtungen
 * zeigen. Geschlossen wird nur der Grundriss: Höhe und Richtung am Ende muss `draw` selbst treffen.
 */
export function closeLoop(draw: (a: number, b: number) => Pen): Pen {
  const [o, p, q] = [draw(400, 400), draw(500, 400), draw(400, 500)];
  const [px, pz] = [(p.at.x - o.at.x) / 100, (p.at.z - o.at.z) / 100];
  const [qx, qz] = [(q.at.x - o.at.x) / 100, (q.at.z - o.at.z) / 100];
  const [x, z] = [o.start.x - o.at.x, o.start.z - o.at.z];
  const det = px * qz - qx * pz;
  return draw(400 + (x * qz - qx * z) / det, 400 + (px * z - x * pz) / det);
}
