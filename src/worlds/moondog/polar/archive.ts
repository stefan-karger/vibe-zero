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
    // Gurte in großem Abstand gliedern die Wand
    for (let y = 19; y < top - 8; y += 13) b.skin([ring(x, z, w + 0.5, d + 0.5, y), ring(x, z, w + 0.5, d + 0.5, y + 1.1)], DARK, { smooth: false });
    for (const k of [-1, 1]) b.beam(at(x - w + 2, top - 4.2, z + k * (d + 0.05)), at(x + w - 2, top - 4.2, z + k * (d + 0.05)), UP, 0.9, 0.3, CYAN);
  }
  // Der Schlitz: tief in der Fuge zwischen der hohen und der linken Scheibe, davor Sprossen
  const slit = -11.3; for (const k of [-1, 1]) { b.beam(at(slit, 8, k * 9.5), at(slit, 64, k * 9.5), right, 2.5, 0.4, CYAN); for (let y = 12; y < 64; y += 6.5) b.beam(at(slit - 1.4, y, k * 10), at(slit + 1.4, y, k * 10), UP, 0.8, 0.5, DARK); }
  // Wenige kalte Lichter, in kurzen Reihen wie an laufenden Maschinen
  for (const [x, y, n, front] of [[-7, 27, 6, 15], [7, 27, 3, 15], [-5, 40, 4, 15], [3, 53, 5, 15], [-7, 66, 3, 15], [6, 79, 3, 15], [-26, 27, 4, 11], [-22, 40, 3, 11], [20, 27, 3, 8], [-6, 40, 4, -15], [4, 66, 4, -15], [-25, 53, 3, -15]] as const) for (let i = 0; i < n; i++) b.beam(at(x + i * 2.1, y, front + Math.sign(front) * 0.1), at(x + i * 2.1 + 1.4, y, front + Math.sign(front) * 0.1), UP, 1.3, 0.2, WHITE);
  // Tor im Sockel und Antennen
  b.beam(at(-5, 1, 19.1), at(-5, 5, 19.1), right, 7, 0.5, DARK); b.beam(at(-8.4, 5.4, 19.3), at(-1.6, 5.4, 19.3), UP, 0.4, 0.4, WHITE);
  for (const [x, h] of [[-2, 16], [8, 9]] as const) b.beam(at(x, 91, -4), at(x, 92 + h, -4), right, 0.9, 0.9, STEEL, 0.4, 0.4); b.beam(at(-2, 108, -4), at(-2, 109.6, -4), right, 1.5, 1.5, BEACON);
}
