import { Vector3 } from 'three';
import type { TrackFrame } from '../../track/track';
import type { Body, Look } from './body';
import type { Ground } from './sunmap';

const UP = new Vector3(0, 1, 0);
/** Länge der Röhren im Wechsel und Lücke dazwischen, in Metern: eine lange, eine kurze. */
const TUBES = [6.3, 2.4] as const; const GAP = 1.0;
/** Breite in Fahrtrichtung, Dicke, Zahl der Segmente und Abstand der Bernsteinmarken in Metern. */
const WIDE = 4.6; const THICK = 3.8; const SEGS = 26; const TICKS = 10.5;

type Spot = Pick<TrackFrame, 'pos' | 'tangent' | 'width'>;
/** `at` macht aus Winkel, Halbmesser und Metern in Fahrtrichtung einen Punkt. */
interface Curve { r: number; right: Vector3; at(a: number, q: number, z: number): Vector3 }
function curve(f: Spot, wide: number): Curve {
  const ahead = f.tangent.clone().setY(0).normalize(); const right = new Vector3().crossVectors(ahead, UP);
  return { r: f.width / 2 + wide, right, at: (a, q, z) => f.pos.clone().addScaledVector(right, Math.cos(a) * q).addScaledVector(UP, 1 + Math.sin(a) * q).addScaledVector(ahead, z) };
}

/** Der blanke Bogen ohne Licht, die Beine gerade weiter bis in den Boden. */
export function rib(b: Body, f: Spot, land: Ground, steel: Look, wide = 13): void {
  const { r, at } = curve(f, wide);
  const box = (a: number, drop = 0): Vector3[] => [[r, -WIDE / 2], [r + THICK, -WIDE / 2], [r + THICK, WIDE / 2], [r, WIDE / 2]].map(([q, z]) => at(a, q!, z!).addScaledVector(UP, -drop));
  const deep = (a: number): number => { const p = at(a, r + THICK / 2, 0); return Math.max(2, p.y - land.height(p.x, p.z) + 3); };
  // Der Ring läuft von links nach rechts, damit die Flächen nach außen zeigen
  b.skin([box(Math.PI, deep(Math.PI)), ...Array.from({ length: SEGS + 1 }, (_, i) => box(Math.PI * (1 - i / SEGS))), box(0, deep(0))], steel, { smooth: false, caps: false });
}

export interface ArchLook { steel: Look; tube: Look; tick: Look }

/**
 * Lichtbogen wie in der ersten Strecke: ein Halbkreis aus dunklem Stahl über der Fahrbahn, vorn, hinten und innen eine unterbrochene
 * Leuchtröhre, außen Bernsteinmarken. Die Beine gehen gerade weiter bis in den Boden. `wide` ist der Abstand der Beine von der Fahrbahnkante.
 */
export function arch(b: Body, f: TrackFrame, land: Ground, { steel, tube, tick }: ArchLook, wide = 13): void {
  const { r, right, at } = curve(f, wide); rib(b, f, land, steel, wide);
  /** Röhre auf einem Bein: `side` -1 links, `s` und `e` in Metern ab dem Scheitel. Unter der Mitte des Halbkreises läuft sie gerade am Bein weiter. */
  const quarter = (Math.PI * r) / 2; const on = (side: number, s: number, q: number, z: number): Vector3 => at(Math.PI / 2 - (side * Math.min(s, quarter)) / r, q, z).addScaledVector(UP, -Math.max(0, s - quarter));
  const bar = (side: number, s: number, e: number): void => { const out = on(side, (s + e) / 2, 1, 0).sub(on(side, (s + e) / 2, 0, 0)); for (const z of [-1, 1]) b.beam(on(side, s, r + 1.2, z * (WIDE / 2 + 0.15)), on(side, e, r + 1.2, z * (WIDE / 2 + 0.15)), out, 1.3, 0.6, tube); b.beam(on(side, s, r, 0), on(side, e, r, 0), out, 0.5, 1.4, tube); };
  // Von der langen Röhre im Scheitel nach beiden Seiten gleich, bis hinter die Bande. In einer geneigten Kurve liegt die auf jeder Seite anders hoch
  bar(1, -TUBES[0] / 2, TUBES[0] / 2);
  for (const side of [-1, 1]) { const edge = quarter + 1 - (side * f.right.y * f.width) / 2; for (let k = 1, s = TUBES[0] / 2 + GAP; s < edge; k++) { const e = s + TUBES[k % 2]!; bar(side, s, e); s = e + GAP; } }
  for (let k = -Math.floor(quarter / TICKS); k * TICKS < quarter; k++) for (const z of [-1, 1]) { const a = (quarter + k * TICKS) / r; b.beam(at(a - 0.008, r + THICK * 0.8, z * (WIDE / 2 + 0.15)), at(a + 0.008, r + THICK * 0.8, z * (WIDE / 2 + 0.15)), at(a, 1, 0).sub(at(a, 0, 0)), 0.5, 0.6, tick); }
  // Schuh, in dem das Bein steht
  for (const a of [0, Math.PI]) { const foot = at(a, r + THICK / 2, 0); const y = land.height(foot.x, foot.z); b.beam(foot.clone().setY(y - 2), foot.clone().setY(y + 1.6), right, THICK + 2.6, WIDE + 2.6, steel, THICK + 1.4, WIDE + 1.4); }
}
