import { Vector3 } from 'three';
import type { Track } from '../../../track/track';
import { Skin, type Body, type Look } from '../../shared/body';
import type { Post } from '../../shared/pillars';
import type { Sign } from '../../shared/sign';
import type { Ground } from '../../shared/sunmap';
import { SNOW } from './ground';

/** Blech in Anthrazit, Signalrot und kaltes Licht. */
export const STEEL: Look = { skin: Skin.Stone, color: [0.045, 0.060, 0.085], pane: 6, floor: 6 };
/** Stützen: roher, bereifter Beton, heller als das Blech. */
export const STONE: Look = { skin: Skin.Stone, color: [0.30, 0.335, 0.38], pane: 6, floor: 6 };
export const DARK: Look = { skin: Skin.Stone, color: [0.010, 0.013, 0.020], pane: 60, floor: 60 };
export const RED: Look = { skin: Skin.Stone, color: [0.42, 0.022, 0.038], pane: 60, floor: 60 };
const HEAP: Look = { skin: Skin.Stone, color: SNOW, pane: 60, floor: 60 };
/** Verkleidung der großen Bauten: Schiefer, wie die Türme der ersten Strecke. */
export const SLATE: Look = { skin: Skin.Stone, color: [0.092, 0.112, 0.150], pane: 5, floor: 3 };
const light = (r: number, g: number, b: number): Look => ({ skin: Skin.Light, color: [r, g, b] });
export const ICY = light(0.30, 0.86, 0.92);
/** Röhren und Kanten im Türkis der Bande, Bernstein für Wegweiser, Eisweiß für Fenster und Maschinen, Rot nur für Blinklichter. */
export const CYAN = light(0.10, 0.70, 0.78); export const AMBER = light(1.0, 0.44, 0.05); export const WHITE = light(0.40, 0.47, 0.52); export const BEACON = light(1, 0.05, 0.035);
const UP = new Vector3(0, 1, 0);

/** Schild am Balken des Starttors. */
export const SIGN = { wide: 34, high: 2.9, up: 27.4, out: 4.45, ground: [0.010, 0.014, 0.022], ink: [1.30, 2.10, 2.25] } as const satisfies Sign;

/** Starttor: zwei gespreizte Böcke auf Kufen, darüber ein Fachwerkträger, an dem die Ampel hängt. */
export function gate(b: Body, track: Track, land: Ground): void {
  const f = track.frameAt(0); const w = f.width / 2 + 8; const at = (x: number, y: number, z = 0): Vector3 => f.pos.clone().addScaledVector(f.right, x).addScaledVector(UP, y).addScaledVector(f.tangent, z - 1.6);
  for (const side of [-1, 1]) {
    for (const k of [-1, 1]) {
      const foot = at(side * (w + 9), 0, k * 11); const deep = land.height(foot.x, foot.z) - f.pos.y; const knee = at(side * (w + 4.6), 12, k * 5.6);
      b.beam(at(side * (w + 9), deep + 1.6, k * 11), knee, f.tangent, 2.6, 2.6, STEEL, 2.2, 2.2); b.beam(knee, at(side * (w + 0.6), 31, k * 1.6), f.tangent, 2.2, 2.2, STEEL, 1.6, 1.6);
      b.beam(at(side * (w + 4.9), 11, k * 5.9), at(side * (w + 4.3), 13.2, k * 5.3), f.tangent, 2.9, 2.9, RED, 2.8, 2.8);
    }
    // Kufe: liegt längs im Schnee, vorn hochgebogen. Der Querholm hält die Beine zusammen
    const ground = (z: number): number => { const p = at(side * (w + 9), 0, z); return land.height(p.x, p.z) - f.pos.y; };
    b.pipe([-18, -14, 0, 14, 18].map((z) => at(side * (w + 9), ground(z) + (Math.abs(z) > 15 ? 3.0 : 1.0), z)), () => 1.3, DARK, 6);
    b.beam(at(side * (w + 4.6), 12, -5.6), at(side * (w + 4.6), 12, 5.6), UP, 1.4, 1.4, STEEL);
  }
  const high = [24.9, 31]; for (const y of high) for (const z of [-1.9, 1.9]) b.beam(at(-w - 1.2, y, z), at(w + 1.2, y, z), f.tangent, 0.9, 0.9, STEEL);
  // Streben im Zickzack auf der Rückseite, auf der Vorderseite hängt das Schild an Stielen zwischen den Gurten
  const n = 10; for (let i = 0; i < n; i++) { const x0 = -w + (2 * w * i) / n; const x1 = -w + (2 * w * (i + 1)) / n; b.beam(at(x0, high[i % 2]!, 1.9), at(x1, high[(i + 1) % 2]!, 1.9), f.tangent, 0.6, 0.6, STEEL); if (i) b.beam(at(x0, high[i % 2]!, -1.9), at(x0, high[i % 2]!, 1.9), UP, 0.6, 0.6, STEEL); }
  for (let i = 0; i <= n; i += 2) { const x = -w + (2 * w * i) / n; b.beam(at(x, high[0]!, -1.95), at(x, high[1]!, -1.95), f.tangent, 0.8, 0.8, STEEL); }
  b.beam(at(-SIGN.wide / 2 - 0.7, SIGN.up, -2.45), at(SIGN.wide / 2 + 0.7, SIGN.up, -2.45), f.tangent, 0.7, SIGN.high + 0.9, DARK);
  b.beam(at(-w + 1, 24.35, 0), at(w - 1, 24.35, 0), f.tangent, 3.2, 0.3, ICY);
}

/** Innerster Ring einer Schneewehe, in Halbmessern der Stütze: Er liegt in ihr, damit kein Loch bleibt. */
const CORE = 0.3;
/** Schneewehen am Fuß der Stützen, in Windrichtung lang gezogen. Sie laufen flach aus und bekommen denselben Stoff wie der Boden. */
export function banks(b: Body, posts: readonly Post[], land: Ground): void {
  for (const [x, z, r] of posts) {
    const y = land.height(x, z); const ring = (k: number, up: number): Vector3[] => Array.from({ length: 14 }, (_, j) => { const a = (-j / 14) * Math.PI * 2; const c = Math.cos(a) * r * k; const px = x + c * (c > 0 && k > 0.5 ? 1.5 : 1); const pz = z + Math.sin(a) * r * k; return new Vector3(px, land.height(px, pz) + up, pz); });
    const high = 2.0 + 0.6 * Math.sin(y); b.skin([ring(3.0, -0.25), ring(2.4, 0.05 * high), ring(1.75, 0.24 * high), ring(1.05, 0.70 * high), ring(CORE, high)], HEAP, { caps: false });
  }
}
