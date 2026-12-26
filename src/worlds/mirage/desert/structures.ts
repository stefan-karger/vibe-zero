import { Vector3 } from 'three';
import { LOOP, MARKS } from '../layout';
import { isTube, type Track } from '../../../track/track';
import type { Dunes } from './dunes';
import type { Body } from '../../shared/body';
import type { Sign } from '../../shared/sign';
import { AMBER, CYAN, DARK, GOLD, SLATE, WARM } from './looks';

const UP = new Vector3(0, 1, 0);

/** Radius der Ringe um die Röhre und wie weit ihre Magnete an die Fahrbahn heranreichen. */
const HOOP = { r: 41, reach: 15, every: 178 } as const;
/** Leuchtröhren vorn auf dem Ring: eine lange, eine kurze, dazwischen eine Lücke, in Metern wie an den Bögen der ersten Strecke. */
const TUBES = [6.3, 2.4] as const; const PAIR = TUBES[0] + TUBES[1] + 2;
/** Bogenlängen der Ringe. */
export function hoopSpots(track: Track): number[] {
  const pipe = track.zones.find((z) => z.kind === 'open' && isTube(track.frameAt((z.s0 + z.s1) / 2)))!; const from = pipe.s0 + 12; const to = pipe.s1 - 12; const n = Math.round((to - from) / HOOP.every);
  return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
}

/** Magnetringe mit dem Licht der Bögen aus der ersten Strecke: Sie stehen im Sand und halten die Röhre in ihrer Mitte in der Schwebe. So bleibt rundherum Platz zum Fahren. */
export function hoops(b: Body, track: Track): void {
  for (const s of hoopSpots(track)) {
    const f = track.frameAt(s); if (!isTube(f)) continue; const tube = f.width / (2 * Math.PI); const c = f.pos.clone().addScaledVector(f.up, -tube);
    const at = (a: number, r: number, along = 0): Vector3 => c.clone().addScaledVector(f.right, Math.sin(a) * r).addScaledVector(f.up, Math.cos(a) * r).addScaledVector(f.tangent, along);
    const m = 36; const rings = Array.from({ length: m + 1 }, (_, k) => { const a = (k / m) * Math.PI * 2; return [[HOOP.r, -2.6], [HOOP.r + 3.4, -3.4], [HOOP.r + 6.4, 0], [HOOP.r + 3.4, 3.4], [HOOP.r, 2.6]].map(([r, z]) => at(a, r!, z!)); });
    b.skin(rings, SLATE, { smooth: false, caps: false });
    // Unterbrochene Leuchtröhre auf der Vorderseite, zum Fahrer hin, außen Bernsteinmarken
    const q = HOOP.r + 1.9; const pairs = Math.round((2 * Math.PI * q) / PAIR); const turn = (2 * Math.PI) / pairs; const bar = (from: number, long: number): void => { const [a, e] = [from, from + long / q]; b.beam(at(a, q, -3.15), at(e, q, -3.15), at((a + e) / 2, 1).sub(at((a + e) / 2, 0)), 2.0, 0.7, CYAN); };
    for (let k = 0; k < pairs; k++) { bar(k * turn, TUBES[0]); bar(k * turn + (TUBES[0] + 1) / q, TUBES[1]); const a = (k + 0.3) * turn; b.beam(at(a - 0.009, HOOP.r + 5.2, -1.5), at(a + 0.009, HOOP.r + 5.2, -1.5), at(a, 1).sub(at(a, 0)), 1.0, 1.2, AMBER); }
    for (let k = 0; k < 6; k++) {
      const a = ((k + 0.5) / 6) * Math.PI * 2; const side = f.right.clone().multiplyScalar(Math.cos(a)).addScaledVector(f.up, -Math.sin(a)); const end = tube + HOOP.reach;
      b.beam(at(a, HOOP.r + 1), at(a, end + 1.6), side, 7.5, 4.6, DARK, 4.2, 2.8); b.beam(at(a, end + 1.6), at(a, end), side, 4.4, 3.0, CYAN, 3.6, 2.2);
    }
  }
}

/** Zwei geneigte Bögen, die den Looping zwischen sich halten. Alle Streben greifen von außen an, wo niemand fährt. */
export function cradle(b: Body, track: Track, dunes: Dunes): void {
  const a = track.frameAt(track.sAtT(MARKS.loopIn)); const d = a.tangent.clone().setY(0).normalize(); const r = new Vector3().crossVectors(d, UP); const c = a.pos.clone().addScaledVector(r, LOOP.aside / 2);
  const wide = 218; const high = LOOP.radius * 2 + 34; const arch = (side: number, t: number): Vector3 => { const h = Math.sin(t * Math.PI); return c.clone().addScaledVector(d, -Math.cos(t * Math.PI) * wide * (1 - 0.10 * h)).addScaledVector(r, side * (33 + 92 * (1 - h) ** 1.05)).setY(c.y - 34 + (high + 34) * h ** 0.86); };
  for (const side of [-1, 1]) {
    const path = Array.from({ length: 41 }, (_, i) => arch(side, i / 40)); for (const end of [0, 40]) path[end]!.y = Math.min(path[end]!.y, dunes.height(path[end]!.x, path[end]!.z) - 8);
    b.pipe(path, (k) => 6.2 - 2.9 * Math.sin((k / 40) * Math.PI), SLATE, 6); b.pipe(path.slice(3, 38).map((p, i, all) => { const q = i / (all.length - 1); return p.clone().addScaledVector(r, side * (4.4 - 1.9 * Math.sin(q * Math.PI))); }), () => 0.9, GOLD, 4);
  }
  const s0 = track.sAtT(MARKS.loopIn); const s1 = track.sAtT(MARKS.loopOut);
  // Der Looping steigt in Fahrtrichtung vorn auf, dort endet der Bogen: Die erste Strebe greift darum nahe seinem Ende an
  for (const [t, u] of [[0.26, 0.80], [0.35, 0.68], [0.43, 0.57], [0.57, 0.43], [0.65, 0.32], [0.74, 0.20]] as const) for (const side of [-1, 1]) {
    // Von der Außenkante der Fahrbahn nach außen zum Bogen auf derselben Seite, nie quer durch den Looping
    const f = track.frameAt(s0 + (s1 - s0) * t); const p = f.pos.clone().addScaledVector(f.up, -1.9).addScaledVector(f.right, side * (f.right.dot(r) > 0 ? 1 : -1) * (f.width / 2 - 1.5)); b.beam(p, arch(side, u), d, 3.4, 2.2, SLATE, 2.6, 1.8);
  }
  // Querträger unter der Fahrbahn im Scheitel und auf halber Höhe: Er liegt an der Rückseite an
  for (const t of [0.35, 0.5, 0.65]) { const f = track.frameAt(s0 + (s1 - s0) * t); const at = (x: number): Vector3 => f.pos.clone().addScaledVector(f.up, -3.2).addScaledVector(f.right, x * (f.width / 2 + 1)); b.beam(at(-1), at(1), f.tangent, 5, 2, GOLD); }
}

/** Schild am Balken des Starttors: Breite und Höhe, wie hoch und wie weit vor der Linie es hängt, Grund und Schrift. */
export const SIGN = { wide: 34, high: 2.9, up: 27.2, out: 4.02, ground: [0.020, 0.022, 0.028], ink: [2.4, 1.35, 0.50] } as const satisfies Sign;

/** Starttor: zwei schlanke Blätter und ein Balken, an dem die Ampel hängt. */
export function gate(b: Body, track: Track, dunes: Dunes): void {
  const f = track.frameAt(0); const w = f.width / 2 + 8; const at = (x: number, y: number, z = 0): Vector3 => f.pos.clone().addScaledVector(f.right, x).addScaledVector(UP, y).addScaledVector(f.tangent, z - 1.6);
  for (const side of [-1, 1]) {
    const foot = at(side * (w + 3), 0); const deep = dunes.height(foot.x, foot.z) - foot.y - 6;
    b.skin([[deep, 3, 5, 2.4], [6, 1.6, 4.2, 2.0], [24, 0, 3.4, 1.6], [33, -1.5, 3.0, 1.2], [41, -6, 1.4, 0.8]].map(([y, x, d, t]) => [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([i, k]) => at(side * (w + x!) + i! * t!, y!, k! * d!))), SLATE, { smooth: false });
  }
  b.beam(at(-w - 0.5, 27.2), at(w + 0.5, 27.2), f.tangent, 4.2, 5.0, SLATE); b.beam(at(-SIGN.wide / 2 - 0.6, 27.2, -2.0), at(SIGN.wide / 2 + 0.6, 27.2, -2.0), f.tangent, 0.7, SIGN.high + 0.8, DARK); b.beam(at(-w + 1, 24.55), at(w - 1, 24.55), f.tangent, 3.0, 0.4, WARM); b.beam(at(-w - 0.5, 30.0), at(w + 0.5, 30.0), f.tangent, 4.8, 0.6, GOLD);
}
