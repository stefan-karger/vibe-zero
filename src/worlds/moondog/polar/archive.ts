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

/** Datenarchiv im Eis: drei dunkle Scheiben auf einem Sockel, dazwischen ein senkrechter Lichtschlitz. */
export function archive(b: Body, land: Ground): void {
  const { face } = SITE; const right = new Vector3().crossVectors(UP, face); const flat = (x: number, z: number): Vector3 => new Vector3(SITE.x, 0, SITE.z).addScaledVector(right, x).addScaledVector(face, z);
  let low = Infinity; let high = -Infinity; for (let x = -34; x <= 34; x += 6) for (let z = -20; z <= 22; z += 6) { const p = flat(x, z); const y = land.height(p.x, p.z); low = Math.min(low, y); high = Math.max(high, y); }
  const base = 0.55 * low + 0.45 * high; // halb im Hang
  const at = (x: number, y: number, z: number): Vector3 => flat(x, z).setY(base + y);
  // Von oben gesehen im Uhrzeigersinn, Ecken gefast
  const ring = (x: number, z: number, w: number, d: number, y: number, cut = 2): Vector3[] => [[w, -d + cut], [w - cut, -d], [-w + cut, -d], [-w, -d + cut], [-w, d - cut], [-w + cut, d], [w - cut, d], [w, d - cut]].map(([p, q]) => at(x + p!, y, z + q!)).reverse();
  b.skin([ring(0, 0, 34, 19, low - base - 4, 4), ring(0, 0, 34, 19, 5, 4), ring(0, 0, 31.5, 16.5, 7.5, 4)], STEEL, { smooth: false });
  for (const { x, z, w, d, top } of SLABS) {
    b.skin([ring(x, z, w, d, 5), ring(x, z, w, d, top - 4), ring(x, z, w - 1.6, d - 1.6, top)], PLATE, { smooth: false });
    // Gurte in großem Abstand gliedern die Wand. Man sieht das Archiv meist aus über 1000 m, dünner als 2 m wären sie und die Lichter dort schmaler als ein Bildpunkt und flimmerten
    for (let y = 19; y < top - 8; y += 13) b.skin([ring(x, z, w + 0.9, d + 0.9, y), ring(x, z, w + 0.9, d + 0.9, y + 2.2)], DARK, { smooth: false });
    for (const k of [-1, 1]) b.beam(at(x - w + 2, top - 5.2, z + k * (d + 0.4)), at(x + w - 2, top - 5.2, z + k * (d + 0.4)), UP, 2.2, 0.9, CYAN);
  }
  // Der Schlitz: tief in der Fuge zwischen der hohen und der linken Scheibe, davor Sprossen
  const slit = -11.3; for (const k of [-1, 1]) { b.beam(at(slit, 8, k * 9.5), at(slit, 64, k * 9.5), right, 2.5, 0.4, CYAN); for (let y = 16; y < 60; y += 13) b.beam(at(slit - 1.4, y, k * 10.4), at(slit + 1.4, y, k * 10.4), UP, 2.2, 0.6, DARK); }
  // Kalte Lichter in kurzen Reihen wie an laufenden Maschinen. Sie stehen 0,9 m vor der Wand, damit man sie auch von schräg sieht
  const row = (from: Vector3, dir: Vector3, out: Vector3, n: number): void => { for (let i = 0; i < n; i++) { const p = from.clone().addScaledVector(dir, i * 4.5).addScaledVector(out, 0.4); b.beam(p, p.clone().addScaledVector(dir, 3.4), UP, 2.6, 1.0, WHITE); } }; const back = face.clone().negate(); const left = right.clone().negate();
  for (const [x, y, n, z] of [[-8, 26.5, 4, 15], [-3.5, 39.5, 3, 15], [5.5, 52.5, 2, 15], [-8, 65.5, 2, 15], [1, 78.5, 3, 15], [-26, 26.5, 2, 11], [-21.5, 39.5, 1, 11], [19, 26.5, 2, 8]] as const) row(at(x, y, z), right, face, n);
  // Von der zweiten Kehre aus sieht man es von hinten und von links
  for (const [x, y, n, z] of [[-8, 26.5, 3, -15], [1, 39.5, 3, -15], [-8, 52.5, 2, -15], [-3.5, 65.5, 4, -15], [5.5, 78.5, 2, -15], [-26, 26.5, 2, -15], [-26, 52.5, 2, -15], [19, 39.5, 2, -14]] as const) row(at(x, y, z), right, back, n);
  for (const [z, y, n] of [[-12, 26.5, 3], [-7.5, 39.5, 2], [-12, 52.5, 4]] as const) row(at(-28.6, y, z), face, left, n); row(at(-10, 78.5, -11), face, left, 3);
  // Tor im Sockel und Antennen
  b.beam(at(-5, 1, 19.1), at(-5, 5, 19.1), right, 7, 0.5, DARK); b.beam(at(-8.4, 5.4, 19.5), at(-1.6, 5.4, 19.5), UP, 0.4, 0.8, WHITE);
  for (const [x, h] of [[-2, 16], [8, 9]] as const) b.beam(at(x, 91, -4), at(x, 92 + h, -4), right, 1.5, 1.5, STEEL, 0.9, 0.9); b.beam(at(-2, 108, -4), at(-2, 110, -4), right, 2.2, 2.2, BEACON);
}
