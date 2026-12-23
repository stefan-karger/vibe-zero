import { Vector3 } from 'three';
import { recharge, type ControlPoint, type TrackLayout, type ZoneDef } from './layout';

/**
 * Streckendefinition „Mirage Meridian“: eine Acht durch die Wüste vor Neo Dubai. Start und Ziel liegen unter der Kreuzung, in der
 * einen Schleife hängt die Außenröhre, in der anderen steht der Looping.
 *
 * Gezeichnet wird mit einem Stift, der fährt und lenkt. Zwei Geraden bleiben offen und werden so lang, dass die Runde aufgeht.
 */
const DEG = Math.PI / 180;
const UP = new Vector3(0, 1, 0);

/** Fahrbahn der Röhre: Umfang in Metern. Der Radius ist rund 13 m. */
export const TUBE_WIDTH = 84;
/** Radius des Loopings und wie weit die Ausfahrt neben der Einfahrt liegt. */
export const LOOP = { radius: 135, aside: 56 } as const;

class Pen {
  readonly points: ControlPoint[] = [];
  readonly marks: Record<string, number> = {};
  readonly at = new Vector3();
  /** Fahrtrichtung in Grad, 0 = +x, 90 = +z. Rechtskurven zählen vorwärts. */
  heading: number;
  width = 42;
  curl = 0;

  constructor(x: number, y: number, z: number, heading: number) {
    this.at.set(x, y, z);
    this.heading = heading;
  }

  /** Merkt sich die Stelle für die Zonen. */
  mark(name: string): void {
    this.marks[name] = this.points.length - 1;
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

/** Wo die Runde beginnt: x und Höhe der Startgeraden, die bei z = 0 liegt. */
const START = { x: -900, y: 40 } as const;
/** Abstand der Kontrollpunkte auf der Geraden über Start und Ziel hinweg. */
const GAP = 160;

/** Zeichnet die Runde mit den beiden offenen Längen und hört dort auf, wo sie wieder beginnen soll. */
function draw(a: number, b: number): Pen {
  const pen = new Pen(START.x, START.y, 0, 0);
  // Start und Ziel zwischen den Türmen, dann unter der Kreuzung hindurch
  pen.straight(1660, 0, 10);
  // Rechte Schleife: hinunter ins Dünenmeer
  pen.turn(420, 100, -12, 34);
  pen.straight(60, 0, 1);
  pen.mark('dunes');
  pen.turn(520, -48, 4, 26);
  pen.straight(60, 2, 1);
  pen.turn(390, 78, 0, 32);
  // Die Fahrbahn rollt sich zur Röhre. Das Ziel liegt über 360 Grad: So schließt sie sich zügig, statt lange einen Spalt zu lassen
  pen.straight(320, 12, 4, { width: TUBE_WIDTH, curl: -385 });
  pen.mark('tubeIn');
  pen.straight(110, 6, 2);
  pen.turn(560, -62, 14, 0);
  pen.mark('tubeMid');
  pen.straight(70, 3, 1);
  pen.turn(560, 58, 8, 0);
  pen.straight(110, 4, 2);
  pen.mark('tubeOut');
  // Am Ausgang läuft die Bande langsam zusammen, wer unten fährt, wird sonst hart getroffen
  pen.straight(480, 4, 6, { width: 42, curl: 0 });
  // Kehre am Ende der Wüste, dann in weiten Bögen zurück und immer höher
  pen.turn(600, 30, 3, 20);
  pen.turn(290, 112, 13, 40);
  pen.mark('return');
  pen.straight(120, 0, 1);
  pen.turn(800, -50, 12, 22);
  pen.straight(160, 4, 1);
  pen.turn(800, 62, 8, 22);
  // Hohe Brücke ohne Banden, über die Startgerade hinweg und im Sturzflug in den Looping
  pen.mark('bridge');
  pen.straight(a, 0);
  pen.straight(340, 0, 2);
  pen.mark('dive');
  pen.straight(480, -76, 4);
  pen.straight(130, 0, 1);
  pen.mark('loopIn');
  pen.loop(LOOP.radius, LOOP.aside);
  pen.mark('loopOut');
  // Linke Schleife: zwischen den höchsten Dünen zurück zum Start
  pen.straight(240, -6, 2);
  pen.turn(300, -100, 0, 38);
  pen.straight(b, 0);
  pen.turn(560, 35, 0, 20);
  pen.turn(280, -135, 4, 42);
  pen.mark('canyon');
  pen.straight(540, 0, 4);
  pen.turn(400, -80, 4, 32);
  pen.straight(GAP, 0, 1);
  return pen;
}

/** Die offenen Längen verschieben das Ende geradlinig, also genügt ein Gleichungssystem mit zwei Unbekannten. */
function close(): Pen {
  const [o, p, q] = [draw(400, 400), draw(500, 400), draw(400, 500)];
  const [px, pz] = [(p.at.x - o.at.x) / 100, (p.at.z - o.at.z) / 100];
  const [qx, qz] = [(q.at.x - o.at.x) / 100, (q.at.z - o.at.z) / 100];
  const [x, z] = [START.x - o.at.x, -o.at.z];
  const det = px * qz - qx * pz;
  return draw(400 + (x * qz - qx * z) / det, 400 + (px * z - x * pz) / det);
}

const pen = close();
/** Kontrollpunkte, an denen ein neuer Abschnitt beginnt. */
export const MIRAGE = pen.marks as Record<'dunes' | 'tubeIn' | 'tubeMid' | 'tubeOut' | 'return' | 'bridge' | 'dive' | 'loopIn' | 'loopOut' | 'canyon', number>;
const { dunes, tubeIn, tubeMid, tubeOut, bridge, dive, loopOut, canyon } = MIRAGE;

const dash = (t: number, u0: number, u1: number, length = 0.2): ZoneDef => ({ kind: 'dash', t0: t, t1: t + length, u0, u1 });
/** Platte quer über die Naht an der Unterseite der Röhre. Die Gegner kommen dort nicht hin. */
const below = (t: number): ZoneDef[] => [dash(t, 0.84, 1, 0.36), dash(t, -1, -0.84, 0.36)];

export const mirageMeridian: TrackLayout = {
  name: 'Mirage Meridian',
  points: pen.points,
  rollPerLap: 0,
  startBehindLine: 60,
  zones: [
    ...recharge(1.4, 3.6),
    ...recharge(canyon + 0.3, canyon + 2.9),
    dash(dunes + 4.2, -0.6, -0.2),
    ...below(tubeIn + 3.2),
    ...below(tubeMid + 3.2),
    dash(tubeOut + 17.4, 0.1, 0.5),
    dash(dive + 3.2, -0.6, -0.2),
    dash(dive + 3.2, 0.2, 0.6),
    dash(loopOut + 9.2, 0.2, 0.6),
    // Auf der Brücke gibt es einen Rand ohne Bande. In der geschlossenen Röhre gibt es keins von beidem, das weiß die Strecke selbst
    { kind: 'open', t0: bridge + 1.5, t1: dive - 2.6 },
  ],
};
