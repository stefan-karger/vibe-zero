import { Quaternion, Vector3 } from 'three';
import { createFrame, createSurfacePoint, isTube, type Track, type Zone } from '../track/track';
import type { ShipParams } from './params';

/** Stützpunkte der Linie in Metern Abstand. */
const SPACING = 10;
/** Querlagen, an denen die Krümmung der Fahrbahn vorab gemessen wird, als Anteil der halben Breite. */
const OFFSETS = 9;
/** Mindestabstand der Linie zum Fahrbahnrand: halber Gleiter und etwas Luft für Fehler. */
export const lineRoom = (params: ShipParams): number => params.halfWidth + 3;
/** In einer Röhre bleibt die Linie in der Mitte: oben an der Wand kostet jeder Fehler die Kontrolle. */
const TUBE_CURL = Math.PI / 3;
const TUBE_SHARE = 0.6;

/** Krümmungen werden an diesem Radius gemessen, dann liegen alle Gewichte in der Größenordnung 1. */
const RADIUS = 300;
/** Wie viel ein Meter kürzerer Weg gegen Krümmung zählt. */
const SHORTER = 0.4;
const HOLD = { wall: 40, same: 8, dash: 0.5, open: 0.3, recharge: 0.25 } as const;
/** Der zweite Weg hält so viel Luft zum Rand von Eis oder Hitze und trennt sich so weit davor von der Ideallinie, in Metern. */
const BESIDE = 5;
export const PART = 900;
/** Auf dem Eis bleibt er so viel weiter von der Bande weg als sonst, und noch so lange danach: Was hinausträgt, trägt nach. In Metern. */
const SLIDE = { room: 4, after: 300 } as const;
/** Überhang an beiden Enden der Runde, in Stützpunkten. */
const LAP_PAD = 60;

export interface RacingLine {
  /** Querlage in Metern bei Bogenlänge s. */
  at(s: number): number;
  /** Krümmung des Wegs in 1/m, positiv = nach rechts. */
  bend(s: number): number;
  /** Wie sich diese Krümmung je Meter weiter rechts ändert. In der Röhre trägt die Wand mit, dort ist das viel. */
  ease(s: number): number;
}

/** Tabelle über eine Runde, dazwischen linear. */
class Table implements RacingLine {
  private readonly u: Float32Array;
  private readonly k: Float32Array;
  private readonly d: Float32Array;
  private readonly length: number;

  constructor(u: Float32Array, k: Float32Array, d: Float32Array, length: number) {
    this.u = u;
    this.k = k;
    this.d = d;
    this.length = length;
  }

  private read(table: Float32Array, s: number): number {
    const n = table.length;
    const x = ((((s % this.length) + this.length) % this.length) / this.length) * n;
    const i = Math.floor(x) % n;
    const a = table[i]!;
    return a + (table[(i + 1) % n]! - a) * (x - Math.floor(x));
  }

  at(s: number): number { return this.read(this.u, s); }
  bend(s: number): number { return this.read(this.k, s); }
  ease(s: number): number { return this.read(this.d, s); }
}

/** Fahrbahn als Zahlen: Krümmung und Länge an mehreren Querlagen je Stützpunkt. */
interface Road {
  n: number;
  h: number;
  half: Float64Array;
  /** Zwischen diesen Querlagen darf die Linie liegen. */
  low: Float64Array;
  high: Float64Array;
  /** [Stützpunkt * OFFSETS + Querlage] */
  bend: Float64Array;
  long: Float64Array;
}

/** `margin` = Mindestabstand zum Rand, siehe lineRoom(). */
function survey(track: Track, margin: number): Road {
  const n = Math.round(track.length / SPACING);
  const h = track.length / n;
  const road: Road = {
    n, h, half: new Float64Array(n), low: new Float64Array(n), high: new Float64Array(n), bend: new Float64Array(n * OFFSETS), long: new Float64Array(n * OFFSETS),
  };
  const frame = createFrame();
  // Je Querlage: Fahrtrichtung in der Fläche und Normale, eine halbe Teilung vor und hinter dem Stützpunkt
  const make = () => Array.from({ length: OFFSETS }, () => ({ way: new Vector3(), long: 0, point: createSurfacePoint() }));
  let before = make();
  let after = make();
  const from = createSurfacePoint();
  const turn = new Quaternion();
  const carried = new Vector3();
  const across = (j: number): number => (j / (OFFSETS - 1)) * 2 - 1;
  const measure = (s: number, out: ReturnType<typeof make>): void => {
    for (let j = 0; j < OFFSETS; j++) {
      const o = out[j]!;
      track.frameAt(s - h / 2, frame);
      const u = across(j) * frame.width / 2;
      track.surface(frame, u, 0, from);
      track.frameAt(s + h / 2, frame);
      track.surface(frame, u, 0, o.point);
      o.way.subVectors(o.point.pos, from.pos);
      track.frameAt(s, frame);
      track.surface(frame, u, 0, o.point);
      o.long = o.way.length() / h;
      o.way.addScaledVector(o.point.normal, -o.way.dot(o.point.normal)).normalize();
    }
  };
  measure(-h / 2, before);
  for (let i = 0; i < n; i++) {
    const s = i * h;
    measure(s + h / 2, after);
    track.frameAt(s, frame);
    const half = frame.width / 2;
    road.half[i] = half;
    const room = half - margin;
    road.high[i] = Math.abs(frame.curl) > TUBE_CURL ? Math.min(room, half * TUBE_SHARE) : room;
    road.low[i] = -road.high[i]!;
    for (let j = 0; j < OFFSETS; j++) {
      // Wie in ShipSim: Die Fahrtrichtung dreht sich mit der Fläche mit. Was danach zur neuen Richtung fehlt, muss gelenkt werden
      const [p, q] = [before[j]!, after[j]!];
      turn.setFromUnitVectors(p.point.normal, q.point.normal);
      carried.copy(p.way).applyQuaternion(turn);
      const long = (p.long + q.long) / 2;
      road.long[i * OFFSETS + j] = long;
      road.bend[i * OFFSETS + j] = -(carried.dot(q.point.lateral) - q.way.dot(q.point.lateral)) / (h * long);
    }
    [before, after] = [after, before];
  }
  return road;
}

/** Wert und Steigung einer Messreihe an der Querlage u. */
function sample(road: Road, table: Float64Array, i: number, u: number, out: { v: number; d: number }): void {
  const half = road.half[i]!;
  const x = Math.max(0, Math.min(OFFSETS - 1.001, ((u / half + 1) / 2) * (OFFSETS - 1)));
  const j = Math.floor(x);
  const a = table[i * OFFSETS + j]!;
  const b = table[i * OFFSETS + j + 1]!;
  out.v = a + (b - a) * (x - j);
  out.d = ((b - a) * (OFFSETS - 1)) / (2 * half);
}

/** Löst A x = b für symmetrisches A mit zwei Nebendiagonalen (Hauptdiagonale d, daneben e und f). Überschreibt alles, x liegt in b. */
function solveBand(d: Float64Array, e: Float64Array, f: Float64Array, b: Float64Array): void {
  const n = d.length;
  for (let i = 0; i < n; i++) {
    if (i >= 1) d[i]! -= e[i - 1]! * e[i - 1]! * d[i - 1]!;
    if (i >= 2) d[i]! -= f[i - 2]! * f[i - 2]! * d[i - 2]!;
    if (i + 1 < n) e[i] = (e[i]! - (i >= 1 ? e[i - 1]! * f[i - 1]! * d[i - 1]! : 0)) / d[i]!;
    if (i + 2 < n) f[i] = f[i]! / d[i]!;
  }
  for (let i = 0; i < n; i++) b[i]! -= (i >= 1 ? e[i - 1]! * b[i - 1]! : 0) + (i >= 2 ? f[i - 2]! * b[i - 2]! : 0);
  for (let i = n - 1; i >= 0; i--) b[i] = b[i]! / d[i]! - (i + 1 < n ? e[i]! * b[i + 1]! : 0) - (i + 2 < n ? f[i]! * b[i + 2]! : 0);
}

/**
 * Ideallinie: möglichst wenig Krümmung und kurzer Weg zwischen den Banden, über die Schubplatten, auf Wunsch über die Ladestreifen.
 * Gesucht ist die Querlage u(s), deren Weg sich mit bend(s, u) + u'' krümmt. Das ist je Schritt ein lineares Ausgleichsproblem
 * mit fünf Diagonalen und in wenigen Millisekunden direkt gelöst.
 */
export function racingLines(track: Track, params: ShipParams): { line: RacingLine; charge: RacingLine; ways: Way[] } {
  const road = survey(track, lineRoom(params));
  const line = findLine(track, road, false);
  const ways = track.zones.filter((z) => z.kind === 'ice' || z.kind === 'heat').map((z) => ({ zone: z, line: findLine(track, fence(road, z), false, { zone: z, line }) }));
  return { line, charge: findLine(track, road, true), ways };
}

/** Zweiter Weg durch einen Abschnitt: über das Eis, oder außen an der Hitze vorbei. */
export interface Way {
  zone: Zone;
  line: RacingLine;
}

/** Dieselbe Fahrbahn, aber neben dem Feld ist kein Platz für die Linie, bei Hitze auf ihm. */
function fence(road: Road, zone: Zone): Road {
  const low = road.low.slice();
  const high = road.high.slice();
  const left = zone.u0 + zone.u1 < 0;
  const ice = zone.kind === 'ice';
  if (ice) for (let i = Math.ceil(zone.s0 / road.h); i * road.h < zone.s1 + SLIDE.after; i++) {
    const k = i % road.n;
    if (left) low[k]! += SLIDE.room;
    else high[k]! -= SLIDE.room;
  }
  for (let i = Math.ceil(zone.s0 / road.h); i * road.h < zone.s1; i++) {
    const k = i % road.n;
    const half = road.half[k]!;
    // Der Rand des Felds, der zur Mitte zeigt. Auf dem Eis bleibt die Linie auf seiner Seite, bei Hitze auf der anderen
    if (ice === left) high[k] = Math.min(high[k]!, (left ? zone.u1 : zone.u0) * half - BESIDE);
    else low[k] = Math.max(low[k]!, (left ? zone.u1 : zone.u0) * half + BESIDE);
  }
  return { ...road, low, high };
}

/** `base`: Außerhalb dieses Felds bleibt sie auf jener Linie. */
function findLine(track: Track, road: Road, recharge: boolean, base?: { zone: Zone; line: RacingLine }): RacingLine {
  const { n, h } = road;
  const hold = new Float64Array(n);
  const goal = new Float64Array(n);
  const u = new Float64Array(n);
  // Die Lücke hat zwei Platten nebeneinander, die Linie nimmt die, die sie von selbst fast trifft
  for (const pass of [0, 1]) {
    hold.fill(0);
    for (const z of track.zones) {
      const weight = z.kind === 'dash' ? HOLD.dash : z.kind === 'recharge' && recharge ? HOLD.recharge : 0;
      if (!weight) continue;
      const middle = Math.round((z.s0 + z.s1) / 2 / h) % n;
      const centre = ((z.u0 + z.u1) / 2) * road.half[middle]!;
      if (Math.abs(centre) > road.high[middle]!) continue; // unten an der Röhre, dort fährt nur der Spieler
      const twin = track.zones.some((o) => o !== z && o.kind === z.kind && o.s0 === z.s0 && Math.abs(((o.u0 + o.u1) / 2) * road.half[middle]! - u[middle]!) < Math.abs(centre - u[middle]!));
      if (twin || (pass === 0 && track.zones.some((o) => o !== z && o.kind === z.kind && o.s0 === z.s0))) continue;
      // Einen Tick vor und hinter der Zone schon auf der Spur sein
      for (let i = Math.floor((z.s0 - 6) / h); i <= Math.ceil((z.s1 + 6) / h); i++) {
        const k = (i + n) % n;
        const share = (z.u0 + z.u1) / 2;
        hold[k] = weight;
        goal[k] = share * road.half[k]!;
      }
    }
    // Ohne Banden Abstand zur Kante halten, und vom Absprung bis hinter die Landung geradeaus fahren
    for (const z of track.zones) {
      if (z.kind !== 'open' || isTube(track.frameAt((z.s0 + z.s1) / 2))) continue;
      const plate = track.zones.find((o) => o.kind === 'dash' && track.wrap(z.s0 - o.s1) < 300);
      const share = plate ? Math.abs(plate.u0 + plate.u1) / 2 : 0;
      for (let i = Math.floor((z.s0 - 150) / h); i <= Math.ceil((z.s1 + 140) / h); i++) {
        const k = (i + n) % n;
        hold[k] = HOLD.open;
        goal[k] = (u[k]! < 0 ? -1 : 1) * share * road.half[k]!;
      }
    }
    if (base) for (let i = 0; i < n; i++) {
      if (track.wrap(i * h - base.zone.s0 + PART) < base.zone.s1 - base.zone.s0 + 2 * PART) continue;
      hold[i] = HOLD.same;
      goal[i] = base.line.at(i * h);
    }
    relax(road, hold, goal, u);
  }
  const bend = new Float32Array(n);
  const ease = new Float32Array(n);
  const s = { v: 0, d: 0 };
  for (let i = 0; i < n; i++) {
    sample(road, road.bend, i, u[i]!, s);
    bend[i] = s.v + (u[(i + 1) % n]! - 2 * u[i]! + u[(i + n - 1) % n]!) / (h * h);
    ease[i] = s.d;
  }
  return new Table(Float32Array.from(u), bend, ease, track.length);
}

function relax(road: Road, hold: Float64Array, goal: Float64Array, u: Float64Array): void {
  const { n, h } = road;
  // Eine Runde mit Überhang an beiden Enden, dann passt der Anfang ans Ende
  const N = n + 2 * LAP_PAD;
  const [d, e, f, b] = [new Float64Array(N), new Float64Array(N), new Float64Array(N), new Float64Array(N)];
  const a = RADIUS / (h * h);
  const k = { v: 0, d: 0 };
  const l = { v: 0, d: 0 };
  for (let round = 0; round < 14; round++) {
    d.fill(1e-6);
    e.fill(0);
    f.fill(0);
    b.fill(0);
    for (let q = 0; q < N; q++) {
      const i = (q - LAP_PAD + n) % n;
      const now = u[i]!;
      if (now > road.high[i]! || now < road.low[i]!) {
        d[q]! += HOLD.wall;
        b[q]! += HOLD.wall * (now > road.high[i]! ? road.high[i]! : road.low[i]!);
      }
      d[q]! += hold[i]!;
      b[q]! += hold[i]! * goal[i]!;
      sample(road, road.long, i, now, l);
      b[q]! -= SHORTER * l.d * h * 0.5;
      if (q === 0 || q === N - 1) continue;
      // Zeile der Krümmung: a u[-1] + m u[0] + a u[+1] + c, möglichst null
      sample(road, road.bend, i, now, k);
      const m = -2 * a + RADIUS * k.d;
      const c = RADIUS * (k.v - k.d * now);
      d[q - 1]! += a * a;
      d[q]! += m * m;
      d[q + 1]! += a * a;
      e[q - 1]! += a * m;
      e[q]! += m * a;
      f[q - 1]! += a * a;
      b[q - 1]! -= a * c;
      b[q]! -= m * c;
      b[q + 1]! -= a * c;
    }
    solveBand(d, e, f, b);
    for (let i = 0; i < n; i++) u[i] = b[i + LAP_PAD]!;
  }
  for (let i = 0; i < n; i++) u[i] = Math.max(road.low[i]! - 0.6, Math.min(road.high[i]! + 0.6, u[i]!));
}
