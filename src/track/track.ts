import { Vector3 } from 'three';
import { evalClosed } from './spline';
import type { TrackLayout, ZoneKind } from './layout';

const DEG = Math.PI / 180;
const WORLD_UP = new Vector3(0, 1, 0);

/** Lokales Koordinatensystem der Fahrbahnmitte an einer Bogenlänge s. */
export interface TrackFrame {
  s: number;
  pos: Vector3;
  /** Fahrtrichtung. */
  tangent: Vector3;
  /** Senkrecht zur Fahrbahnmitte. */
  up: Vector3;
  right: Vector3;
  width: number;
  /** Wölbung in Radiant über die ganze Breite. */
  curl: number;
}

export interface SurfacePoint {
  pos: Vector3;
  normal: Vector3;
  /** Querrichtung in der Fläche, nach rechts. */
  lateral: Vector3;
}

export interface TrackLocal {
  s: number;
  /** Querlage in Metern entlang der Fläche, 0 = Mitte, positiv = rechts. */
  u: number;
  /** Abstand zur Fläche entlang ihrer Normalen. */
  h: number;
  frame: TrackFrame;
}

export interface Zone {
  kind: ZoneKind;
  s0: number;
  s1: number;
  /** Querlage als Anteil der halben Breite. */
  u0: number;
  u1: number;
  /** Nur in dieser Stufe des Rennens, sonst immer. */
  stage?: number | undefined;
}

export function createFrame(): TrackFrame {
  return {
    s: 0, pos: new Vector3(), tangent: new Vector3(), up: new Vector3(), right: new Vector3(),
    width: 0, curl: 0,
  };
}

export function createSurfacePoint(): SurfacePoint {
  return { pos: new Vector3(), normal: new Vector3(), lateral: new Vector3() };
}

/** Ist die Fahrbahn hier rundherum geschlossen? Dann hat sie keinen Rand, von dem man fallen könnte. */
const ROUND = 2 * Math.PI;
export const isTube = (frame: TrackFrame): boolean => Math.abs(frame.curl) > 2 * Math.PI - 0.02;

/** Wie weit `to` rechts von `from` liegt, beides Querlagen. In der Röhre zählt der kürzere Weg herum. */
export function aside(frame: TrackFrame, from: number, to: number): number {
  const d = to - from;
  return isTube(frame) ? d - frame.width * Math.round(d / frame.width) : d;
}

export class Track {
  readonly name: string;
  readonly length: number;
  readonly count: number;
  readonly step: number;
  readonly zones: readonly Zone[];
  readonly startS: number;
  /** Steckt dieser Punkt in etwas Massivem neben oder unter der Strecke? Kommt von der Umgebung, ohne sie ist alles frei. */
  solid: ((at: Vector3) => boolean) | null = null;
  private readonly frames: TrackFrame[] = [];
  /** Bogenlänge an jedem Kontrollpunkt-Parameter, fein abgetastet. */
  private readonly sOfT: Float64Array;
  private readonly tSamples: number;
  private readonly d = new Vector3();

  constructor(layout: TrackLayout, spacing = 2) {
    this.name = layout.name;
    const n = layout.points.length;
    const xs = layout.points.map((p) => p.p[0]);
    const ys = layout.points.map((p) => p.p[1]);
    const zs = layout.points.map((p) => p.p[2]);
    const rolls = layout.points.map((p) => p.roll);
    const widths = layout.points.map((p) => p.width);
    const curls = layout.points.map((p) => p.curl);
    const ups = layout.points.every((p) => p.up) ? [0, 1, 2].map((k) => layout.points.map((p) => p.up![k]!)) : null;

    const fine = 200;
    this.tSamples = n * fine;
    this.sOfT = new Float64Array(this.tSamples + 1);
    let px = evalClosed(xs, 0);
    let py = evalClosed(ys, 0);
    let pz = evalClosed(zs, 0);
    for (let i = 1; i <= this.tSamples; i++) {
      const t = i / fine;
      const x = evalClosed(xs, t);
      const y = evalClosed(ys, t);
      const z = evalClosed(zs, t);
      this.sOfT[i] = this.sOfT[i - 1]! + Math.hypot(x - px, y - py, z - pz);
      px = x; py = y; pz = z;
    }
    this.length = this.sOfT[this.tSamples]!;
    this.count = Math.round(this.length / spacing);
    this.step = this.length / this.count;

    let cursor = 0;
    for (let i = 0; i < this.count; i++) {
      const s = i * this.step;
      while (this.sOfT[cursor + 1]! < s) cursor++;
      const a = this.sOfT[cursor]!;
      const b = this.sOfT[cursor + 1]!;
      const t = (cursor + (b > a ? (s - a) / (b - a) : 0)) / fine;
      const f = createFrame();
      f.s = s;
      f.pos.set(evalClosed(xs, t), evalClosed(ys, t), evalClosed(zs, t));
      const e = 1e-3;
      f.tangent.set(
        evalClosed(xs, t + e) - evalClosed(xs, t - e),
        evalClosed(ys, t + e) - evalClosed(ys, t - e),
        evalClosed(zs, t + e) - evalClosed(zs, t - e),
      ).normalize();
      if (ups) {
        f.up.set(evalClosed(ups[0]!, t), evalClosed(ups[1]!, t), evalClosed(ups[2]!, t));
        f.up.addScaledVector(f.tangent, -f.up.dot(f.tangent)).normalize();
      } else {
        const roll = evalClosed(rolls, t, layout.rollPerLap) * DEG;
        const flatRight = new Vector3().crossVectors(f.tangent, WORLD_UP).normalize();
        const flatUp = new Vector3().crossVectors(flatRight, f.tangent);
        f.up.copy(flatUp).multiplyScalar(Math.cos(roll)).addScaledVector(flatRight, Math.sin(roll));
      }
      f.right.crossVectors(f.tangent, f.up);
      f.width = evalClosed(widths, t);
      f.curl = Math.max(-ROUND, Math.min(ROUND, evalClosed(curls, t) * DEG));
      this.frames.push(f);
    }

    this.zones = [...this.closed(), ...layout.zones.map((z) => ({
      kind: z.kind, s0: this.sAtT(z.t0), s1: this.sAtT(z.t1), u0: z.u0 ?? -1, u1: z.u1 ?? 1, stage: z.stage,
    }))];
    for (const z of this.zones) if (z.s1 <= z.s0) throw new Error(`${layout.name}: ${z.kind} reicht über die Ziellinie oder ist leer`);
    this.startS = this.wrap(-layout.startBehindLine);
  }

  /** Wo die Fahrbahn rundherum geschlossen ist, gibt es keinen Rand und keine Bande: Man kommt rechts herum und links wieder hoch. */
  private closed(): Zone[] {
    const zones: Zone[] = []; const { frames } = this;
    frames.forEach((f, i) => {
      if (!isTube(f)) return;
      if (i > 0 && isTube(frames[i - 1]!)) zones.at(-1)!.s1 = f.s;
      else zones.push({ kind: 'open', s0: f.s, s1: f.s, u0: -1, u1: 1 });
    });
    return zones;
  }

  /** Bogenlänge zum Kontrollpunkt-Parameter t. */
  sAtT(t: number): number {
    const x = (t / (this.tSamples / 200)) * this.tSamples;
    const i = Math.min(this.tSamples - 1, Math.max(0, Math.floor(x)));
    return this.sOfT[i]! + (this.sOfT[i + 1]! - this.sOfT[i]!) * (x - i);
  }

  wrap(s: number): number {
    return ((s % this.length) + this.length) % this.length;
  }

  /** Kürzester vorzeichenbehafteter Weg von a nach b entlang der Strecke. */
  delta(a: number, b: number): number {
    const d = this.wrap(b - a);
    return d > this.length / 2 ? d - this.length : d;
  }

  frameAt(s: number, out: TrackFrame = createFrame()): TrackFrame {
    const w = this.wrap(s);
    const x = w / this.step;
    const i = Math.floor(x) % this.count;
    const f = x - Math.floor(x);
    const a = this.frames[i]!;
    const b = this.frames[(i + 1) % this.count]!;
    out.s = w;
    out.pos.lerpVectors(a.pos, b.pos, f);
    out.tangent.lerpVectors(a.tangent, b.tangent, f).normalize();
    out.up.lerpVectors(a.up, b.up, f);
    out.up.addScaledVector(out.tangent, -out.up.dot(out.tangent)).normalize();
    out.right.crossVectors(out.tangent, out.up);
    out.width = a.width + (b.width - a.width) * f;
    out.curl = a.curl + (b.curl - a.curl) * f;
    return out;
  }

  /** Punkt auf der Fahrbahn bei Querlage u (Meter), optional h Meter darüber. */
  surface(frame: TrackFrame, u: number, h = 0, out: SurfacePoint = createSurfacePoint()): SurfacePoint {
    if (Math.abs(frame.curl) < 1e-3) {
      out.normal.copy(frame.up);
      out.lateral.copy(frame.right);
      out.pos.copy(frame.pos).addScaledVector(frame.right, u);
    } else {
      const r = frame.width / frame.curl;
      const a = u / r;
      const sin = Math.sin(a);
      const cos = Math.cos(a);
      out.normal.copy(frame.up).multiplyScalar(cos).addScaledVector(frame.right, -sin);
      out.lateral.copy(frame.right).multiplyScalar(cos).addScaledVector(frame.up, sin);
      out.pos.copy(frame.pos).addScaledVector(frame.right, r * sin).addScaledVector(frame.up, r * (1 - cos));
    }
    out.pos.addScaledVector(out.normal, h);
    return out;
  }

  /** Projiziert einen Weltpunkt auf die Strecke. `hint` ist die letzte bekannte Bogenlänge. */
  locate(pos: Vector3, hint: number, out: TrackLocal): TrackLocal {
    let s = hint;
    const frame = out.frame;
    for (let i = 0; i < 4; i++) {
      this.frameAt(s, frame);
      const along = this.d.subVectors(pos, frame.pos).dot(frame.tangent);
      s += along;
      if (Math.abs(along) < 1e-3) break;
    }
    this.frameAt(s, frame);
    this.d.subVectors(pos, frame.pos);
    const x = this.d.dot(frame.right);
    const y = this.d.dot(frame.up);
    out.s = frame.s;
    if (Math.abs(frame.curl) < 1e-3) {
      out.u = x;
      out.h = y;
    } else {
      const r = frame.width / frame.curl;
      const sign = Math.sign(r);
      out.u = r * Math.atan2(x * sign, (r - y) * sign);
      out.h = r - sign * Math.hypot(x, r - y);
    }
    return out;
  }

  inZone(z: Zone, s: number, uFrac: number): boolean {
    return s >= z.s0 && s < z.s1 && uFrac >= z.u0 && uFrac <= z.u1;
  }

  zoneAt(kind: ZoneKind, s: number, uFrac = 0, stage = 0): Zone | undefined {
    // Schleife statt find(): läuft pro Gleiter mehrfach je Tick und soll keinen Müll erzeugen.
    for (let i = 0; i < this.zones.length; i++) {
      const z = this.zones[i]!;
      if (z.kind === kind && this.inZone(z, s, uFrac) && (z.stage === undefined || z.stage === stage)) return z;
    }
    return undefined;
  }

  /** Krümmung in 1/m: seitlich (positiv = Rechtskurve) und normal (positiv = Senke). */
  curvatureAt(s: number, ds = 6): { lateral: number; normal: number } {
    const a = this.frameAt(s - ds);
    const b = this.frameAt(s + ds);
    const m = this.frameAt(s);
    const dT = b.tangent.clone().sub(a.tangent).divideScalar(2 * ds);
    return { lateral: dT.dot(m.right), normal: dT.dot(m.up) };
  }
}
