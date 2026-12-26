import { execFileSync } from 'node:child_process';
import type { Body } from '../../src/worlds/shared/body.ts';
import type { Ground, Lamp } from '../../src/worlds/shared/sunmap.ts';
import type { Plan, Sheet } from './plan.ts';
import '../ts-resolve.mjs';
const { createSurfacePoint } = await import('../../src/track/track.ts');
const { groundShade, shadeAt } = await import('../../src/worlds/shared/sunmap.ts');

/** Bildpunkte je Pixel auf dem Blatt: anderthalbfach für die Ausgabe, doppelt gegen Treppen. */
const FINE = 3;
/** Raster der Geländehöhe in Metern. */
const GRID = 4;
/** Raster seiner Schatten. */
const SHADE = 4;

type Corner = readonly [number, number, number];

/** Eine Landschaft und wie sie aussieht. Farben von 0 bis 255. */
export interface Landscape {
  land: Ground;
  /** Sonne oder Mond. */
  lamp: Lamp;
  /** So weit von der Mitte aus wirft das Gelände Schatten, längs des Lichts in Metern. */
  reach: number;
  /** So viele Meter unter der Schattengrenze wird es allmählich hell. Nur darunter, sonst wären auch besonnte Hänge halb dunkel. */
  soft: number;
  /** Bauwerke, aus ihren echten Netzen gezeichnet. */
  bodies: readonly Body[];
  /** Boden: `lit` 0 im Schatten bis 1 im vollen Licht, `n` senkrecht zur Fläche, dazu Ort und Höhe. */
  ground(lit: number, n: Corner, x: number, y: number, z: number): readonly number[];
  /** Bauwerk: Farbe von 0 bis 1 und Stoff. */
  wall(color: Corner, skin: number, lit: number, n: Corner): readonly number[];
}

/** Leinwand mit Tiefe: Vorn liegt, was die größere Tiefe hat. */
class Canvas {
  readonly depth: Float32Array;
  /** Nummer der Fläche + 1, 0 = nichts. */
  readonly what: Int32Array;
  readonly w: number;
  readonly h: number;
  constructor(w: number, h: number) {
    this.w = w; this.h = h; this.depth = new Float32Array(w * h).fill(-1e9); this.what = new Int32Array(w * h);
  }

  /** Dreieck aus Ecken [quer, hoch, Tiefe]. */
  fill(a: Corner, b: Corner, c: Corner, id: number): void {
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (Math.abs(area) < 1e-6) return;
    const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))); const x1 = Math.min(this.w - 1, Math.floor(Math.max(a[0], b[0], c[0])));
    const y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]))); const y1 = Math.min(this.h - 1, Math.floor(Math.max(a[1], b[1], c[1])));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const v = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area; const w = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area; const u = 1 - v - w;
      if (u < 0 || v < 0 || w < 0) continue;
      const d = u * a[2] + v * b[2] + w * c[2]; const o = y * this.w + x;
      if (d > this.depth[o]!) { this.depth[o] = d; this.what[o] = id + 1; }
    }
  }
}

/** Zeichnet das Gelände von schräg oben, mit Licht und Schatten, darin alle Bauwerke. Ergebnis ist ein Bild für das Blatt. */
export function relief({ k, X, Y, MAP, H }: Sheet, { track, at: mid, span }: Plan, { land, lamp, reach, soft, bodies, ground, wall }: Landscape): string {
  const [w, h] = [MAP * FINE, H * FINE];
  // Höhen des Geländes auf einem Raster, das auch das noch enthält, was von links hereinragt
  const x0 = mid[0] - span / 2 - 600; const z0 = mid[1] - span / 2 - 400; const n = Math.ceil((span + 900) / GRID);
  const high = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) high[j * n + i] = land.height(x0 + i * GRID, z0 + j * GRID);
  const read = (x: number, z: number): number => {
    const u = Math.max(0, Math.min(n - 1.001, (x - x0) / GRID)); const v = Math.max(0, Math.min(n - 1.001, (z - z0) / GRID)); const i = Math.floor(u); const j = Math.floor(v); const p = u - i; const q = v - j; const o = j * n + i;
    return (high[o]! * (1 - p) + high[o + 1]! * p) * (1 - q) + (high[o + n]! * (1 - p) + high[o + n + 1]! * p) * q;
  };
  // Schatten des Geländes: dieselbe Rechnung wie im Spiel, nur feiner und über das ganze Blatt
  const { dir: light } = lamp; const flat = Math.hypot(light.x, light.z); const cells = (half: number): number => Math.ceil((2 * half) / SHADE); const whole = { ...lamp, shade: { along: reach, across: span, n: cells(reach), m: cells(span) } }; const hill = groundShade(land, whole);
  const free = (x: number, y: number, z: number): number => { const t = Math.max(0, Math.min(1, (y - shadeAt(whole, hill, x, z)) / soft + 1)); return t * t * (3 - 2 * t); };

  // Bauwerke: Dreiecke mit Farbe und Richtung
  const faces: { p: [Corner, Corner, Corner]; n: Corner; color: Corner; skin: number }[] = [];
  for (const body of bodies) {
    const g = body.geometry(); const [pos, nrm, col] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('aCol')]; const idx = g.index!;
    for (let t = 0; t < idx.count; t += 3) {
      const at = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)] as const; const corner = (i: number): Corner => [pos.getX(i), pos.getY(i), pos.getZ(i)];
      faces.push({ p: [corner(at[0]), corner(at[1]), corner(at[2])], n: [0, 1, 2].map((c) => at.reduce((s, i) => s + nrm.getComponent(i, c), 0) / 3) as unknown as Corner, color: [0, 1, 2].map((c) => (col.getComponent(at[0], c) / 255) ** 2) as unknown as Corner, skin: col.getComponent(at[0], 3) });
    }
  }

  // Was das Licht sieht: Bauwerke und Fahrbahn werfen Schatten
  const M = 1.3; const shade = new Canvas(6200, 2900); const across: Corner = [-light.z / flat, 0, light.x / flat];
  const seen = (x: number, y: number, z: number): Corner => { const e = x - mid[0]; const o = z - mid[1]; const along = (e * light.x + o * light.z) / flat; return [(e * across[0] + o * across[2]) / M + 3100, (y * flat - along * light.y) / M + 1450, along * flat + y * light.y]; };
  for (const { p } of faces) shade.fill(seen(...p[0]), seen(...p[1]), seen(...p[2]), 0);
  const spot = createSurfacePoint(); let last: Corner[] = [];
  for (let s = 0; s <= track.length; s += 4) {
    const f = track.frameAt(track.wrap(s)); const row = Array.from({ length: 13 }, (_, i): Corner => { track.surface(f, ((i / 6) - 1) * (f.width / 2), 0, spot); return seen(spot.pos.x, spot.pos.y, spot.pos.z); });
    if (last.length) for (let i = 0; i < 12; i++) { shade.fill(last[i]!, last[i + 1]!, row[i]!, 0); shade.fill(last[i + 1]!, row[i + 1]!, row[i]!, 0); }
    last = row;
  }
  const lit = (x: number, y: number, z: number, slack: number): number => {
    const [a, b, d] = seen(x, y, z); let sum = 0;
    for (const [i, j] of [[-1.2, -0.4], [0.4, -1.2], [-0.4, 1.2], [1.2, 0.4]] as const) { const u = Math.round(a + i); const v = Math.round(b + j); if (u < 0 || v < 0 || u >= shade.w || v >= shade.h || shade.depth[v * shade.w + u]! < d + slack) sum += 0.25; }
    return sum;
  };

  // Von oben: höher heißt näher
  const view = new Canvas(w, h); const paper = ([x, y, z]: Corner): Corner => [X(x, y) * FINE, Y(z, y) * FINE, y];
  faces.forEach(({ p }, i) => view.fill(paper(p[0]), paper(p[1]), paper(p[2]), i));
  const out = Buffer.alloc(w * h * 3); const zero = [X(0, 0), Y(0, 0)] as const; const [leanX, leanY] = [X(0, 1) - zero[0], Y(0, 1) - zero[1]];
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    const o = r * w + c; const [px, py] = [c / FINE - zero[0], r / FINE - zero[1]]; let color: readonly number[];
    // Der Boden liegt dort, wo die Höhe zur Verschiebung passt
    let y = 30; for (let i = 0; i < 5; i++) y = read((px - y * leanX) / k, (py - y * leanY) / k);
    const id = view.what[o]!;
    if (id && view.depth[o]! > y) {
      y = view.depth[o]!; const face = faces[id - 1]!; const [x, z] = [(px - y * leanX) / k, (py - y * leanY) / k]; const { n: m } = face;
      color = wall(face.color, face.skin, Math.max(0, m[0] * light.x + m[1] * light.y + m[2] * light.z) * free(x, y, z) * lit(x, y, z, 12), m);
    } else {
      const [x, z] = [(px - y * leanX) / k, (py - y * leanY) / k]; const e = 5; const dx = (read(x + e, z) - read(x - e, z)) / (2 * e); const dz = (read(x, z + e) - read(x, z - e)) / (2 * e); const l = Math.hypot(dx, 1, dz);
      color = ground(Math.max(0, (light.y - dx * light.x - dz * light.z) / l) * free(x, y, z) * (0.3 + 0.7 * lit(x, y, z, 12)), [-dx / l, 1 / l, -dz / l], x, y, z);
    }
    for (let i = 0; i < 3; i++) out[o * 3 + i] = Math.round(color[i]!);
  }
  const png = execFileSync('magick', ['-size', `${w}x${h}`, '-depth', '8', 'rgb:-', '-resize', '50%', '-quality', '93', 'jpg:-'], { input: out, maxBuffer: 1 << 28 });
  console.log(`${faces.length} Flächen, Bild ${(png.length / 1e6).toFixed(1)} MB`);
  return `<image width="${MAP}" height="${H}" href="data:image/jpeg;base64,${png.toString('base64')}"/>`;
}
