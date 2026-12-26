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
/** Stützen unter der Fahrbahn: ein Blatt, das sich nach oben zur Fahrbahnbreite öffnet. Hohe stehen weiter auseinander. */
export function pillars(b: Body, track: Track, land: Ground, look: Look): Post[] {
  const posts: Post[] = []; const p = new Vector3(); const L = track.length; const low = new Vector3();
  for (let s = 40; s < L - 40;) {
    const f = track.frameAt(s); const ground = land.height(f.pos.x, f.pos.z); const h = f.pos.y - ground; const next = h > 60 ? 190 : 118;
    // Nicht im Looping, nicht in der Röhre und nicht auf einer Fahrbahn, die darunter kreuzt
    let free = f.up.y > 0.72 && Math.abs(f.tangent.y) < 0.3 && f.curl > ROLLED && f.curl < 0.4;
    if (free) for (let q = 0; q < L && free; q += 14) { if (Math.abs(track.delta(q, s)) < 260) continue; track.frameAt(q).pos.toArray(XYZ); if (Math.hypot(XYZ[0]! - f.pos.x, XYZ[2]! - f.pos.z) < 44 && XYZ[1]! < f.pos.y) free = false; }
    if (!free) { s += 24; continue; }
    // Schräge Fahrbahn: Der Kopf folgt ihrer Neigung, der Fuß steht senkrecht darunter
    const top = f.pos.clone().addScaledVector(f.up, -2.1); const flat = f.tangent.clone().setY(0).normalize(); const side = f.right; const across = new Vector3().crossVectors(flat, UP); low.set(top.x, ground - 5, top.z); const tall = Math.min(1, h / 90);
    const ring = (t: number, w: number, d: number): Vector3[] => { const m = Math.max(0, (t - 0.55) / 0.45); p.lerpVectors(low, top, t); const c = p.clone(); const u = across.clone().lerp(side, m * m).normalize(); return Array.from({ length: 14 }, (_, j) => { const a = (-j / 14) * Math.PI * 2; const co = Math.cos(a); const si = Math.sin(a); const x = Math.sign(co) * Math.abs(co) ** 0.7 * w; return c.clone().addScaledVector(u, x).addScaledVector(flat, Math.sign(si) * Math.abs(si) ** 0.8 * d).addScaledVector(f.up, -m * sag(x)); }); };
    // Unter einer gewölbten Fahrbahn reicht die Stütze von innen an den Scheitel: Ihr Kopf ist schmaler und folgt der Wölbung
    const bow = f.width / Math.max(Math.abs(f.curl), 1e-3) - 2.1; const head = Math.min(15.5, 0.6 * bow); const sag = (x: number): number => bow - Math.sqrt(Math.max(0, bow * bow - x * x));
    const w0 = Math.min(4 + 3.5 * tall, 0.55 * head); const d0 = 1.8 + 1.8 * tall; const flare = Math.max(0.35, 1 - 22 / Math.max(h, 10));
    b.skin([0, flare * 0.5, flare, flare + (1 - flare) * 0.45, flare + (1 - flare) * 0.78, 1].map((t, i) => ring(t, [w0, w0 * 0.86, w0 * 0.80, w0 * 1.15, Math.min(w0 * 2.0, head * 0.86), head][i]!, [d0, d0 * 0.86, d0 * 0.80, d0 * 0.80, d0 * 0.85, d0][i]!)), look, { caps: false });
    posts.push([f.pos.x, f.pos.z, w0, f.pos.y - 3]); s += next;
  }
  return posts;
}
