import { Vector3 } from 'three';
import type { Body, Look } from '../../shared/body';
import type { Ground } from '../../shared/sunmap';
import { BEACON, CYAN, DARK, SLATE, STEEL, WHITE } from './structures';

/** Ort des Datenarchivs: Auf dem Aufstieg liegt es 1200 m lang genau voraus, dann biegt die Strecke davor ab. */
const SITE = { x: 930, z: -1990, face: new Vector3(0.766, 0, 0.643) } as const;
const UP = new Vector3(0, 1, 0);
/** Scheiben, aus denen es besteht: Mitte quer und längs, halbe Breite und Tiefe, Höhe. Oben gestuft, damit die Silhouette nicht aussieht wie eine Kiste. */
const SLABS = [{ x: 3, z: 0, w: 13, d: 15, top: 92 }, { x: -20.6, z: -2, w: 8.0, d: 13, top: 68 }, { x: 23.5, z: -3, w: 6.5, d: 11, top: 47 }] as const;
const PLATE: Look = { ...SLATE, pane: 4, floor: 3 };
const STATUS: Look = { ...WHITE, color: [0.15, 0.29, 0.35] };

/** Datenarchiv im Eis: drei dunkle Scheiben auf einem Sockel, dazwischen ein senkrechter Lichtschlitz. */
export function archive(b: Body, land: Ground): void {
  const { face } = SITE; const right = new Vector3().crossVectors(UP, face); const flat = (x: number, z: number): Vector3 => new Vector3(SITE.x, 0, SITE.z).addScaledVector(right, x).addScaledVector(face, z);
  let low = Infinity; let high = -Infinity; for (let x = -34; x <= 34; x += 6) for (let z = -20; z <= 22; z += 6) { const p = flat(x, z); const y = land.height(p.x, p.z); low = Math.min(low, y); high = Math.max(high, y); }
  const base = 0.55 * low + 0.45 * high; // halb im Hang
  const at = (x: number, y: number, z: number): Vector3 => flat(x, z).setY(base + y);
  // Ecken gefast
  const ring = (x: number, z: number, w: number, d: number, y: number, cut = 2): Vector3[] => [[w, -d + cut], [w - cut, -d], [-w + cut, -d], [-w, -d + cut], [-w, d - cut], [-w + cut, d], [w - cut, d], [w, d - cut]].map(([p, q]) => at(x + p!, y, z + q!));
  b.skin([ring(0, 0, 34, 19, low - base - 4, 4), ring(0, 0, 34, 19, 5, 4), ring(0, 0, 31.5, 16.5, 7.5, 4)], STEEL, { smooth: false });
  for (const { x, z, w, d, top } of SLABS) {
    b.skin([ring(x, z, w, d, 5), ring(x, z, w, d, top - 4), ring(x, z, w - 1.6, d - 1.6, top)], PLATE, { smooth: false });
    // Gurte in großem Abstand gliedern die Wand. Man sieht das Archiv meist aus über 1000 m, dünner als 2 m wären sie und die Lichter dort schmaler als ein Bildpunkt und flimmerten
    for (let y = 19; y < top - 8; y += 13) b.skin([ring(x, z, w + 0.5, d + 0.5, y), ring(x, z, w + 0.5, d + 0.5, y + 2.2)], DARK, { smooth: false });
  }
  // Eine türkise Kante oben am höchsten Teil
  for (const k of [-1, 1]) b.beam(at(-8, 87, k * 15.4), at(14, 87, k * 15.4), UP, 2.0, 0.9, CYAN);
  // Der Schlitz zwischen der hohen und der linken Scheibe, vorn tief in der Fuge und mit Sprossen. Hinten steht er bündig, dort sieht man ihn nur schräg
  const slit = -11.3; b.beam(at(slit, 8, 9.5), at(slit, 64, 9.5), right, 2.5, 0.4, CYAN); b.beam(at(slit, 8, -15.2), at(slit, 64, -15.2), right, 2.6, 0.4, CYAN);
  for (let y = 16; y < 60; y += 13) b.beam(at(slit - 1.4, y, 10.4), at(slit + 1.4, y, 10.4), UP, 2.2, 0.6, DARK);
  // Lange, schmale Statuslichter, je Feld zwischen den Gurten höchstens eines und jedes anders lang: ein Speicher, kein Bürohaus
  const status = (from: Vector3, to: Vector3): void => { b.beam(from, to, UP, 2.0, 1.0, STATUS); };
  for (const [x0, x1, y, z] of [[-8, 3, 26.5, 15], [4, 14, 39.5, 15], [-8, -1, 65.5, 15], [2, 14, 78.5, 15], [-26, -16, 39.5, 11], [20, 27, 26.5, 8]] as const) status(at(x0, y, z + 0.4), at(x1, y, z + 0.4));
  // Von der zweiten Kehre aus sieht man es von hinten und von links
  for (const [x0, x1, y] of [[-6, 6, 39.5], [4, 14, 65.5], [-26, -19, 26.5]] as const) status(at(x0, y, -15.4), at(x1, y, -15.4)); for (const [z0, z1, y] of [[-11, 0, 52.5], [-2, 8, 26.5]] as const) status(at(-29, y, z0), at(-29, y, z1));
  // Tor im Sockel und Antennen
  b.beam(at(-5, 1, 19.1), at(-5, 5, 19.1), right, 7, 0.5, DARK); b.beam(at(-8.4, 5.4, 19.5), at(-1.6, 5.4, 19.5), UP, 0.4, 0.8, WHITE);
  for (const [x, h] of [[-2, 16], [8, 9]] as const) b.beam(at(x, 91, -4), at(x, 92 + h, -4), right, 1.5, 1.5, STEEL, 0.9, 0.9); b.beam(at(-2, 108, -4), at(-2, 111, -4), right, 3, 3, BEACON);
}
