import type { Vector3 } from 'three';
import { FIXED_DT, type ShipSim } from './ship-sim';

/** Alle so viele Ticks wird die Lage festgehalten, das sind 20 Punkte je Sekunde. Dazwischen liegt eine weiche Kurve. */
const EVERY = 6;
const BEAT = EVERY * FIXED_DT;
/** Ort, Nase, Normale, Schräglage, Schub (0 bis 1, 2 = Boost, -1 = gerade abgestürzt) und Weg seit der Linie. */
const SIZE = 12;
const [NOSE, UP, ROLL, POWER, WAY] = [3, 6, 9, 10, 11] as const;

/** Eine gefahrene Runde aus dem Stand: Zeit von Grün bis ins Ziel und die Lage in festen Abständen. */
export interface Run {
  time: number;
  /** Kurzname des Gleiters. */
  glider: string;
  /** Länge der Strecke. Wurde sie umgebaut, passt der Geist nicht mehr auf die Fahrbahn. */
  length: number;
  data: Float32Array;
}

export interface GhostPose {
  pos: Vector3;
  forward: Vector3;
  normal: Vector3;
  roll: number;
  power: number;
  /** Nach einem Sturz ist er kurz weg. */
  gone: boolean;
}

/** Schreibt eine Fahrt mit. */
export class Recorder {
  private data = new Float32Array(SIZE * 2048);
  private count = 0;
  private wait = 0;

  /** Von vorn, mit der Lage in der Aufstellung. */
  start(sim: ShipSim): void {
    this.count = 0;
    this.wait = EVERY;
    this.write(sim, 0);
  }

  /** Nach jedem Tick seit Grün. */
  step(sim: ShipSim, throttle: number): void {
    if (--this.wait > 0) return;
    this.wait = EVERY;
    this.write(sim, throttle);
  }

  /** Die Runde bis hierher, gleich nach der Zieldurchfahrt. */
  finish({ track }: ShipSim, time: number, glider: string): Run {
    return { time, glider, length: track.length, data: this.data.slice(0, this.count * SIZE) };
  }

  private write(sim: ShipSim, throttle: number): void {
    const o = this.count++ * SIZE;
    if (o === this.data.length) {
      const more = new Float32Array(o * 2);
      more.set(this.data);
      this.data = more;
    }
    const { data } = this;
    sim.pos.toArray(data, o);
    sim.forward.toArray(data, o + NOSE);
    sim.normal.toArray(data, o + UP);
    data[o + ROLL] = sim.bank;
    data[o + POWER] = sim.lost ? -1 : sim.boosting ? 2 : throttle;
    data[o + WAY] = sim.distance;
  }
}

/** Spielt eine Runde ab. */
export class Playback {
  readonly run: Run;
  private readonly last: number;
  /** Wo timeAt() zuletzt fündig wurde. */
  private near = 0;

  constructor(run: Run) {
    this.run = run;
    this.last = run.data.length / SIZE - 1;
  }

  /** Lage zu einer Zeit seit Grün. Hinter dem letzten Punkt gleitet er geradeaus weiter. */
  at(time: number, out: GhostPose): void {
    const { run: { data }, last } = this;
    const x = Math.max(0, time / BEAT);
    const i = Math.min(Math.floor(x), last - 1);
    const t = x - i;
    const u = Math.min(1, t);
    const a = i * SIZE;
    const b = a + SIZE;
    out.gone = data[a + POWER]! < 0 || data[b + POWER]! < 0;
    out.power = Math.max(0, mix(data[a + POWER]!, data[b + POWER]!, u));
    out.roll = mix(data[a + ROLL]!, data[b + ROLL]!, u);
    // Bei 1000 km/h liegen 14 m zwischen zwei Punkten. Gerade verbunden schnitte er in Kurven sichtbar die Ecken ab
    const before = i > 0 && data[a - SIZE + POWER]! >= 0;
    const after = i + 2 <= last && data[b + SIZE + POWER]! >= 0;
    const axis = (k: number): number => {
      const p = data[a + k]!;
      const q = data[b + k]!;
      return t > 1 ? mix(p, q, t) : curve(before ? data[a - SIZE + k]! : 2 * p - q, p, q, after ? data[b + SIZE + k]! : 2 * q - p, t);
    };
    const blend = (v: Vector3, k: number): Vector3 =>
      v.set(mix(data[a + k]!, data[b + k]!, u), mix(data[a + k + 1]!, data[b + k + 1]!, u), mix(data[a + k + 2]!, data[b + k + 2]!, u)).normalize();
    out.pos.set(axis(0), axis(1), axis(2));
    blend(out.normal, UP);
    // Dazwischen stehen beide nicht mehr genau senkrecht aufeinander
    blend(out.forward, NOSE).addScaledVector(out.normal, -out.forward.dot(out.normal)).normalize();
  }

  /** Wann war er so weit? In Sekunden seit Grün, `way` ist der Weg seit der Linie. */
  timeAt(way: number): number {
    const { run: { data, time }, last } = this;
    const at = (i: number): number => data[i * SIZE + WAY]!;
    let i = this.near;
    while (i > 0 && at(i) > way) i--;
    while (i < last - 1 && at(i + 1) <= way) i++;
    this.near = i;
    const step = at(i + 1) - at(i);
    return Math.max(0, Math.min(time, (i + (step > 1e-3 ? (way - at(i)) / step : 0)) * BEAT));
  }
}

/** Reicht das, um etwas abzuspielen? */
export const playable = ({ data, time }: Run): boolean => time > 0 && data.length >= 2 * SIZE && data.length % SIZE === 0;

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Kurve durch b und c, die an ihren Nachbarn a und d ausgerichtet ist. */
function curve(a: number, b: number, c: number, d: number, t: number): number {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}
