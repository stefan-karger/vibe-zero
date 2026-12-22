import type { Vector3 } from 'three';
import { flatSide, v3, type City } from './kit';

/**
 * Linienführung des Straßennetzes, reine Geometrie: ein geschlossener Stadtring, vier Autobahnen von Dunst zu Dunst
 * und Rampen, die beide verbinden. Gebaut wird es in highways.ts.
 */

/** Querschnitt einer Fahrbahn: Mitte, linke und rechte Kante. Alle drei liegen auf der Fahrbahnhöhe. */
export interface Section { p: Vector3; l: Vector3; r: Vector3 }

/** Eine Straße. `openL[i]`, `openR[i]`: Abschnitt i hat dort keine Brüstung, weil eine Rampe anschließt. */
export interface Road {
  name: string; kind: 'ring' | 'autobahn' | 'rampe' | 'tief'; closed: boolean; secs: Section[];
  openL: boolean[]; openR: boolean[];
  /** Straße und Querschnitt, an denen Anfang und Ende anschließen. Eine tiefe Straße mündet quer in die Kante der anderen. */
  joins?: readonly [Join, Join];
}
export interface Join { road: string; at: number }

/** Die Gasse, in der die Strecke quer an einer Hauswand hängt: Streckenmeter, kleinster Abstand der Fassaden, Höhe der Straße, freie Plätze links vor dem ersten Ring. Gebaut wird sie in alley.ts. */
export const ALLEY = { from: 2050, to: 3240, wide: 24, street: 6, ring: [3380, 3460] } as const;

/** Halbe Fahrbahnbreiten. */
export const RING_HW = 9.5;
export const MOTOR_HW = 10.5;
export const RAMP_HW = 5.2;

/** Gleichmäßige kubische B-Spline-Kurve durch die Nähe der Stützpunkte, in Abschnitten von etwa `step` Metern. */
export function curve(keys: readonly Vector3[], closed: boolean, step: number): Vector3[] {
  const n = keys.length; const at = (i: number): Vector3 => (closed ? keys[((i % n) + n) % n]! : i < 0 ? keys[0]!.clone().multiplyScalar(2).sub(keys[1]!) : i >= n ? keys[n - 1]!.clone().multiplyScalar(2).sub(keys[n - 2]!) : keys[i]!);
  const fine: Vector3[] = []; const spans = closed ? n : n - 1;
  for (let i = 0; i < spans; i++) for (let k = 0; k < 40; k++) {
    const t = k / 40; const w = [(1 - t) ** 3, 3 * t ** 3 - 6 * t * t + 4, -3 * t ** 3 + 3 * t * t + 3 * t + 1, t ** 3];
    const p = v3(0, 0, 0); for (let j = 0; j < 4; j++) p.addScaledVector(at(i + j - 1), w[j]! / 6); fine.push(p);
  }
  if (closed) fine.push(fine[0]!.clone()); else fine.push(keys[n - 1]!.clone());
  return even(fine, step);
}

/** Teilt einen Linienzug in gleich lange Abschnitte. */
export function even(line: readonly Vector3[], step: number): Vector3[] {
  const run = [0]; for (let i = 1; i < line.length; i++) run.push(run[i - 1]! + line[i]!.distanceTo(line[i - 1]!));
  const total = run[run.length - 1]!; const n = Math.max(1, Math.round(total / step)); const out: Vector3[] = []; let k = 0;
  for (let i = 0; i <= n; i++) { const q = (total * i) / n; while (k < run.length - 2 && run[k + 1]! < q) k++; out.push(line[k]!.clone().lerp(line[k + 1]!, (q - run[k]!) / (run[k + 1]! - run[k]! || 1))); }
  return out;
}

/** Rechte Seite in der Ebene, je Punkt. */
export function sides(path: readonly Vector3[], closed: boolean): Vector3[] {
  const n = path.length;
  return path.map((_, i) => { const a = i ? path[i - 1]! : closed ? path[n - 2]! : path[0]!; const e = i < n - 1 ? path[i + 1]! : closed ? path[1]! : path[n - 1]!; return v3(a.z - e.z, 0, e.x - a.x).normalize(); });
}

function road(name: string, kind: Road['kind'], path: readonly Vector3[], hw: number, closed: boolean): Road {
  const s = sides(path, closed); const none = Array.from({ length: path.length - 1 }, () => false);
  return { name, kind, closed, openL: none, openR: [...none], secs: path.map((p, i) => ({ p, l: p.clone().addScaledVector(s[i]!, -hw), r: p.clone().addScaledVector(s[i]!, hw) })) };
}

const flat = (v: Vector3): Vector3 => v.setY(0).normalize();
const soft = (q: number): number => q * q * (3 - 2 * q);
/** Von 0 nach 1 mit gleichmäßiger Steigung, nur an den Enden ausgerundet. */
const steady = (t: number): number => { const e = 0.22; const k = 1 / (1 - e); return t < e ? (k * t * t) / (2 * e) : t > 1 - e ? 1 - (k * (1 - t) ** 2) / (2 * e) : k * (t - e / 2); };

interface End { secs: Section[]; gore: Vector3; grade: number; from: number }

/**
 * Anschluss einer Rampe an eine Straße. Sie wächst als Verzögerungsspur aus deren Kante, teilt ihre Kante Punkt für Punkt
 * und löst sich erst, wenn zwischen beiden Platz für zwei Brüstungen ist. `dir` = Fahrtrichtung entlang der Straße,
 * `hand` = Seite der Rampe in Fahrtrichtung, 1 = rechts. `line` = Mittellinie der Rampe, beginnt am Querschnitt `at`.
 */
function attach(main: Road, at: number, dir: 1 | -1, hand: 1 | -1, line: readonly Vector3[], hw: number, taper: number): End {
  const n = main.secs.length - 1; const id = (k: number): number => (main.closed ? ((k % n) + n) % n : k); const secs: Section[] = [];
  const left = hand * dir < 0; const open = left ? main.openL : main.openR; const seg = (k: number): number => (dir > 0 ? id(k) : id(k - 1));
  const edge = (k: number): { inner: Vector3; out: Vector3 } => { const q = main.secs[id(k)]!; const inner = left ? q.l : q.r; return { inner, out: inner.clone().sub(q.p).setY(0).normalize() }; };
  const push = (inner: Vector3, outer: Vector3): void => { secs.push({ p: inner.clone().add(outer).multiplyScalar(0.5), l: hand > 0 ? inner : outer, r: hand > 0 ? outer : inner }); };
  for (let k = -taper; k <= 0; k++) { const { inner, out } = edge(at + k * dir); push(inner.clone(), inner.clone().addScaledVector(out, 2 * hw * soft((k + taper) / taper))); }
  let j = 0;
  for (let k = 1; k < 60; k++) {
    open[seg(at + (k - 1) * dir)] = true;
    const { inner, out } = edge(at + k * dir); const along = v3(-out.z, 0, out.x);
    const over = (q: Vector3): number => (q.x - inner.x) * along.x + (q.z - inner.z) * along.z; const s0 = Math.sign(over(line[j]!)) || 1; while (j < line.length - 2 && over(line[j + 1]!) * s0 > 0) j++;
    const a = over(line[j]!); const b = over(line[j + 1]!); const c = line[j]!.clone().lerp(line[j + 1]!, a / (a - b)); const t = flat(line[j + 1]!.clone().sub(line[j]!)); const wide = hw / Math.max(0.5, Math.abs(t.x * along.x + t.z * along.z));
    const mid = (c.x - inner.x) * out.x + (c.z - inner.z) * out.z; const free = mid - wide > 3.2;
    if (free) open[seg(at + (k - 1) * dir)] = false;
    push(free ? inner.clone().addScaledVector(out, mid - wide) : inner.clone(), inner.clone().addScaledVector(out, mid + wide));
    if (free) { const back = edge(at + (k - 1) * dir).inner; const step = Math.hypot(inner.x - back.x, inner.z - back.z); for (let i = -taper; i < 0; i++) open[seg(at + i * dir)] = true; return { secs, gore: back.clone(), grade: (inner.y - back.y) / step, from: j + 1 }; }
  }
  throw new Error(`Rampe an ${main.name} löst sich nicht`);
}

/** Rampe von `a` nach `b`, beide Male tangential. `at` = Punkt in der Ebene, in dessen Nähe sie abzweigt oder mündet. */
function ramp(name: string, a: { road: Road; at: readonly [number, number]; dir: 1 | -1; hand: 1 | -1; taper: number }, b: typeof a, bow = 0.55): Road {
  const hw = RAMP_HW; const pick = ({ road: m, at }: typeof a): number => { let best = 0; let d = Infinity; m.secs.forEach(({ p }, i) => { const q = Math.hypot(p.x - at[0], p.z - at[1]); if (q < d) { d = q; best = i; } }); return best; };
  const start = ({ road: m, dir, hand }: typeof a, i: number): { p: Vector3; t: Vector3 } => { const q = m.secs[i]!; const s = q.r.clone().sub(q.l).setY(0).normalize(); const w = q.r.distanceTo(q.l) / 2; return { p: q.p.clone().addScaledVector(s, hand * dir * (w + hw)), t: v3(s.z * dir, 0, -s.x * dir) }; };
  const ia = pick(a); const ib = pick(b); const A = start(a, ia); const B = start(b, ib);
  // Bézierbogen mit Griffen bis nahe an den Schnittpunkt beider Tangenten, das ergibt fast einen Kreisbogen
  const cross = A.t.x * B.t.z - A.t.z * B.t.x; const dx = B.p.x - A.p.x; const dz = B.p.z - A.p.z; const far = Math.hypot(dx, dz);
  const la = Math.abs(cross) > 0.3 ? (dx * B.t.z - dz * B.t.x) / cross : far * 0.6; const lb = Math.abs(cross) > 0.3 ? (dx * A.t.z - dz * A.t.x) / -cross : far * 0.6;
  const q1 = A.p.clone().addScaledVector(A.t, Math.max(la, far * 0.3) * bow); const q2 = B.p.clone().addScaledVector(B.t, -Math.max(-lb, far * 0.3) * bow);
  const line = Array.from({ length: 401 }, (_, i) => { const t = i / 400; const u = 1 - t; return A.p.clone().multiplyScalar(u ** 3).addScaledVector(q1, 3 * u * u * t).addScaledVector(q2, 3 * u * t * t).addScaledVector(B.p, t ** 3); });
  const s = attach(a.road, ia, a.dir, a.hand, line, hw, a.taper); const e = attach(b.road, ib, b.dir === 1 ? -1 : 1, b.hand === 1 ? -1 : 1, [...line].reverse(), hw, b.taper);
  // Dazwischen frei, mit stetiger Steigung an beiden Enden
  const p0 = s.secs[s.secs.length - 1]!.p; const p1 = e.secs[e.secs.length - 1]!.p; const free = even([p0, ...line.slice(s.from + 6, line.length - e.from - 6), p1].map((p) => p.clone().setY(0)), 16);
  const len = free.slice(1).reduce((q, p, i) => q + p.distanceTo(free[i]!), 0); const g0 = s.grade * len; const g1 = -e.grade * len; const sd = sides(free, false);
  const mid = free.map((p, i): Section => { const t = i / (free.length - 1); const y = p0.y + (p1.y - p0.y) * steady(t) + g0 * (t ** 3 - 2 * t * t + t) + g1 * (t ** 3 - t * t); const c = p.clone().setY(y); return { p: c, l: c.clone().addScaledVector(sd[i]!, -hw), r: c.clone().addScaledVector(sd[i]!, hw) }; }).slice(1, -1);
  const back = e.secs.map((q): Section => ({ p: q.p, l: q.r, r: q.l })).reverse(); const secs = [...s.secs, ...mid, ...back]; const m = secs.length - 1;
  const inner = Array.from({ length: m }, (_, i) => i < s.secs.length - 2 || i > m - e.secs.length + 1); const none = inner.map(() => false);
  // Die Seite zur Straße liegt gegenüber der Hand, auf der sie abzweigt
  const openL = none.map((_, i) => (inner[i]! && (i < m / 2 ? a.hand > 0 : b.hand > 0))); const openR = none.map((_, i) => (inner[i]! && (i < m / 2 ? a.hand < 0 : b.hand < 0)));
  return { name, kind: 'rampe', closed: false, secs, openL, openR, joins: [{ road: a.road.name, at: ia }, { road: b.road.name, at: ib }] };
}

/**
 * Das ganze Netz, bewusst sparsam: vier Übergänge über die Strecke je Runde, alle quer und weit auseinander.
 * Der Ring bleibt sonst hinter den Häuserreihen, die Autobahn kreuzt nur und läuft nie mit.
 */
export function planRoads(city: City): Road[] {
  /** Punkt im Lauf der Strecke: Kontrollpunkt, Meter nach außen, Höhe. */
  const by = (t: number, a: number, y: number): Vector3 => city.frame(city.S(t)).pos.clone().addScaledVector(flatSide(city.frame(city.S(t))), a).setY(y);
  const ring = road('Stadtring', 'ring', curve([
    // Hinter der Häuserzeile des Boulevards nach Süden, um die Mole und weit innen an der Gasse und am Schleusenrad vorbei
    by(0, -150, 68), by(1.4, -150, 68), by(2.8, -150, 69), by(4.2, -150, 71), by(5.2, -158, 73), by(6.0, -190, 74), by(7.4, -250, 75), by(9.4, -285, 77), by(11.2, -250, 84), by(12.8, -235, 90), by(14.6, -200, 96), by(16.4, -220, 101), by(18.2, -245, 105), by(20, -275, 107), by(21.6, -300, 106),
    // Am Becken bleibt der Blick frei: dort liegt der Ring zwei Blöcke weiter innen, erst am Kai kommt er wieder näher
    v3(1770, 103, 90), v3(1690, 100, -160), v3(1660, 97, -420), v3(1700, 92, -680), v3(1790, 87, -900), v3(1858, 83, -1120), v3(1862, 81, -1300), v3(1800, 81, -1440), v3(1670, 83, -1525), v3(1490, 87, -1562), v3(1290, 92, -1545), v3(1100, 99, -1470), v3(970, 106, -1395), v3(850, 113, -1362), v3(757, 119, -1395), v3(712, 123, -1480), v3(700, 125, -1590),
    // Über die Abfahrt und außen um die Halbröhre, hinter dem Gezeitensegel
    v3(694, 122, -1700), v3(665, 115, -1810), v3(600, 107, -1900), v3(450, 98, -1975), v3(230, 89, -2025), v3(-40, 82, -2060), v3(-310, 76, -2080), v3(-570, 75, -2070), v3(-800, 74, -2010), v3(-960, 73, -1870), v3(-1020, 73, -1670), v3(-1010, 73, -1470), v3(-930, 73, -1280), v3(-790, 74, -1150), v3(-620, 74, -1085),
    // Vor der Schilderwand zurück nach innen
    v3(-440, 74, -1070), v3(-270, 72, -1060), v3(-100, 70, -1010), v3(50, 69, -900), v3(130, 68, -740), v3(150, 68, -520),
  ], true, 24), RING_HW, true);
  const motor = road('Diagonale', 'autobahn', curve(([[470, 100, 2950], [400, 100, 2450], [320, 100, 1950], [246, 98, 1560], [205, 96, 1280], [310, 97, 980], [540, 102, 610], [830, 105, 200], [1130, 106, -220], [1420, 105, -640], [1680, 103, -1020], [1885, 101, -1340], [2025, 97, -1600], [2075, 96, -1800], [2088, 98, -2040], [2115, 102, -2400], [2200, 107, -2850], [2380, 108, -3350], [2580, 108, -3850]] as const).map(([x, y, z]) => v3(x, y, z)), false, 40), MOTOR_HW, false);
  return [ring, motor,
    ramp('Anschluss Mole', { road: ring, at: [156, 640], dir: 1, hand: 1, taper: 4 }, { road: motor, at: [208, 1262], dir: -1, hand: 1, taper: 3 }),
    ramp('Anschluss Kai', { road: ring, at: [1850, -1060], dir: 1, hand: 1, taper: 4 }, { road: motor, at: [2050, -1690], dir: 1, hand: 1, taper: 3 }),
  ];
}
