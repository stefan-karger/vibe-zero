import { Vector3 } from 'three';
import type { Track } from '../../track/track';
import type { Body, Look } from './body';
import type { Ground } from './sunmap';

const UP = new Vector3(0, 1, 0);
const XYZ = [0, 0, 0];

/** Alle Fußpunkte der Stützen: x, z, Halbmesser, Oberkante. Für die Kollision und die Tests. */
export type Post = readonly [number, number, number, number];

/** Bis zu dieser Wölbung passt eine Stütze zwischen die Ränder der Fahrbahn, die sich zur Röhre einrollt. */
const ROLLED = -4.9;
/** Querschnitt einer Stütze, halbe Breite und Tiefe je 1: ein Blatt mit gefasten Ecken. Die Punkte in der Mitte folgen einer gewölbten Fahrbahn. */
const BLADE = [[1, -0.42], [0.74, -1], [0, -1], [-0.74, -1], [-1, -0.42], [-1, 0.42], [-0.74, 1], [0, 1], [0.74, 1], [1, 0.42]] as const;
/** Kantige Stützen unter der Fahrbahn wie in der ersten Strecke: gerader Schaft, Manschette, dann öffnet sich der Kopf in einem Zug zur Fahrbahnbreite. Hohe stehen weiter auseinander. */
export function pillars(b: Body, track: Track, land: Ground, look: Look, cuff: Look): Post[] {
  const posts: Post[] = []; const p = new Vector3(); const L = track.length; const low = new Vector3();
  for (let s = 40; s < L - 40;) {
    const f = track.frameAt(s); const ground = land.height(f.pos.x, f.pos.z); const h = f.pos.y - ground; const next = h > 60 ? 190 : 118;
    // Nicht im Looping, nicht in der Röhre und nicht auf einer Fahrbahn, die darunter kreuzt
    let free = f.up.y > 0.72 && Math.abs(f.tangent.y) < 0.3 && f.curl > ROLLED && f.curl < 0.4;
    if (free) for (let q = 0; q < L && free; q += 14) { if (Math.abs(track.delta(q, s)) < 260) continue; track.frameAt(q).pos.toArray(XYZ); if (Math.hypot(XYZ[0]! - f.pos.x, XYZ[2]! - f.pos.z) < 44 && XYZ[1]! < f.pos.y) free = false; }
    if (!free) { s += 24; continue; }
    // Schräge Fahrbahn: Der Kopf folgt ihrer Neigung, der Fuß steht senkrecht darunter
    const top = f.pos.clone().addScaledVector(f.up, -2.1); const flat = f.tangent.clone().setY(0).normalize(); const side = f.right; const across = new Vector3().crossVectors(flat, UP); low.set(top.x, ground - 5, top.z); const tall = Math.min(1, h / 90);
    const ring = (t: number, w: number, d: number): Vector3[] => { const m = Math.max(0, (t - 0.55) / 0.45); p.lerpVectors(low, top, t); const c = p.clone(); const u = across.clone().lerp(side, m * m).normalize(); return BLADE.map(([x, z]) => c.clone().addScaledVector(u, x * w).addScaledVector(flat, z * d).addScaledVector(f.up, -m * sag(x * w))); };
    // Unter einer gewölbten Fahrbahn reicht die Stütze von innen an den Scheitel: Ihr Kopf ist schmaler und folgt der Wölbung
    const bow = f.width / Math.max(Math.abs(f.curl), 1e-3) - 2.1; const head = Math.min(15.5, 0.6 * bow); const sag = (x: number): number => bow - Math.sqrt(Math.max(0, bow * bow - x * x));
    const w0 = Math.min(4 + 3.5 * tall, 0.55 * head); const d0 = 1.8 + 1.8 * tall; const flare = Math.max(0.45, 1 - 22 / Math.max(h, 10));
    const lip = Math.max((1 + flare) / 2, 1 - 1.6 / Math.max(h, 3)); const band = Math.min(0.04, 1.5 / Math.max(h, 10)); const w1 = w0 * 0.82; const d1 = d0 * 0.82;
    b.skin([ring(0, w0, d0), ring(flare, w1, d1), ring(lip, head, d0), ring(1, head, d0)], look, { smooth: false, caps: false });
    b.skin([ring(flare - band, w1 * 1.13, d1 * 1.22), ring(flare + band, w1 * 1.13, d1 * 1.22)], cuff, { smooth: false });
    posts.push([f.pos.x, f.pos.z, w0, f.pos.y - 3]); s += next;
  }
  return posts;
}
