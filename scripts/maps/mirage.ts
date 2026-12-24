import { execFileSync } from 'node:child_process';
import type { BufferGeometry } from 'three';
import type { Plan } from './plan.ts';
import '../ts-resolve.mjs';
const { Track, createSurfacePoint } = await import('../../src/track/track.ts');
const { MARKS, mirageMeridian } = await import('../../src/worlds/mirage/layout.ts');
const { Dunes } = await import('../../src/worlds/mirage/desert/dunes.ts');
const { SUN, SUNLIGHT, SKYLIGHT, BOUNCE } = await import('../../src/worlds/mirage/desert/air.ts');
const { Skin } = await import('../../src/worlds/mirage/desert/kit.ts');
const { hoopSpots } = await import('../../src/worlds/mirage/desert/structures.ts');
const { buildBodies } = await import('../../src/worlds/mirage/environment.ts');

const track = new Track(mirageMeridian);
/** Bildpunkte je Pixel auf dem Blatt: anderthalbfach für die Ausgabe, doppelt gegen Treppen. */
const FINE = 3;
/** Raster der Dünenhöhe und der Schatten in Metern. */
const GRID = 4;
/** Sand im Schatten und in voller Sonne. Abend statt Nachmittag, sonst leuchtete die Strecke nicht. */
const COOL = [44, 44, 70] as const;
const GOLD = [186, 134, 84] as const;

type Corner = readonly [number, number, number];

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

/** Wüstenplan: Relief der Dünen mit Sonne und Schatten, darin Türme, Ringe und Stützen aus ihren echten Netzen. */
export const mirage: Plan = {
  track,
  file: 'docs/desert-map.webp',
  about: 'circuit through the desert of Neo Dubai',
  span: 5350,
  at: [-60, 1225],
  lean: 0.26,
  sections: [
    [3.2, -1, 'Skydeck', 'Recharge strip below the spectator towers'],
    [MARKS.dunes + 2, -1, 'Dune sea', 'Fast bends between slopes of sand'],
    [MARKS.tubeMid + 1, -1, 'Pipe', 'Drive on the outside, all the way around'],
    [MARKS.return - 2.5, -1, 'Far bend', 'The towers appear on the horizon'],
    [MARKS.bridge - 5, 1, 'Climb', 'Wide sweeps back to the towers'],
    [MARKS.bridge + 4, 1, 'Bridge', 'No walls, high above the sand'],
    [MARKS.loopIn + 9, 1, 'Loop', 'Off the bridge and once upside down'],
    [MARKS.canyon + 1.6, 1, 'Canyon', 'Last recharge between the highest dunes'],
  ],
  key: [['#7fefff', 'Track'], ['#a4f04a', 'Recharge strip'], ['#ffd866', 'Boost pad'], ['#ff4fc3', 'No walls', 'edges'], ['#7fefff', 'Pipe', 'pipe']],
  open: [[track.sAtT(MARKS.bridge + 1.5), track.sAtT(MARKS.dive - 2.6)]],
  over: [[track.sAtT(MARKS.dive + 0.7), track.sAtT(MARKS.dive + 1.9)]],
  plain: [[track.sAtT(MARKS.loopIn + 2), track.sAtT(MARKS.loopOut + 2)]],
  rings: hoopSpots(track),

  backdrop({ k, X, Y, MAP, H }) {
    const dunes = new Dunes(track);
    const [w, h] = [MAP * FINE, H * FINE];
    // Höhen und Schatten der Dünen auf einem Raster, das auch das noch enthält, was von links hereinragt
    const x0 = mirage.at[0] - mirage.span / 2 - 600; const z0 = mirage.at[1] - mirage.span / 2 - 400; const n = Math.ceil((mirage.span + 900) / GRID);
    const high = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) high[j * n + i] = dunes.height(x0 + i * GRID, z0 + j * GRID);
    const read = (map: Float32Array, x: number, z: number): number => {
      const u = Math.max(0, Math.min(n - 1.001, (x - x0) / GRID)); const v = Math.max(0, Math.min(n - 1.001, (z - z0) / GRID)); const i = Math.floor(u); const j = Math.floor(v); const p = u - i; const q = v - j; const o = j * n + i;
      return (map[o]! * (1 - p) + map[o + 1]! * p) * (1 - q) + (map[o + n]! * (1 - p) + map[o + n + 1]! * p) * q;
    };
    const sunny = new Float32Array(n * n); const top = high.reduce((a, b) => Math.max(a, b), 0); const flat = Math.hypot(SUN.x, SUN.z); const rise = SUN.y / flat;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = x0 + i * GRID; const z = z0 + j * GRID; const y = high[j * n + i]!; let open = 1;
      for (let t = 8; y + t * rise < top && open > 0; t += 8) open = Math.min(open, 0.5 + (y + t * rise - read(high, x + (SUN.x / flat) * t, z + (SUN.z / flat) * t)) / (3 + t * 0.03));
      sunny[j * n + i] = Math.max(0, open);
    }

    // Bauwerke: Dreiecke mit Farbe und Richtung
    const { city, rings, under } = buildBodies(track, dunes);
    const faces: { p: [Corner, Corner, Corner]; n: Corner; color: Corner; skin: number }[] = [];
    const take = (g: BufferGeometry): void => {
      const [pos, nrm, col] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('aCol')]; const idx = g.index!;
      for (let t = 0; t < idx.count; t += 3) {
        const at = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)] as const; const corner = (i: number): Corner => [pos.getX(i), pos.getY(i), pos.getZ(i)];
        faces.push({ p: [corner(at[0]), corner(at[1]), corner(at[2])], n: [0, 1, 2].map((c) => at.reduce((s, i) => s + nrm.getComponent(i, c), 0) / 3 / 127 * (nrm.normalized ? 127 : 1)) as unknown as Corner, color: [0, 1, 2].map((c) => (col.getComponent(at[0], c) / 255) ** 2) as unknown as Corner, skin: col.getComponent(at[0], 3) });
      }
    };
    for (const body of [city, rings, under]) take(body.geometry());

    // Was die Sonne sieht: Bauwerke und Fahrbahn werfen Schatten
    const M = 1.3; const shade = new Canvas(6200, 2900); const across: Corner = [-SUN.z / flat, 0, SUN.x / flat]; const mid = mirage.at;
    const seen = (x: number, y: number, z: number): Corner => { const e = x - mid[0]; const o = z - mid[1]; const along = (e * SUN.x + o * SUN.z) / flat; return [(e * across[0] + o * across[2]) / M + 3100, (y * flat - along * SUN.y) / M + 1450, along * flat + y * SUN.y]; };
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
      const o = r * w + c; const [px, py] = [c / FINE - zero[0], zero[1] - r / FINE];
      // Der Sand liegt dort, wo die Höhe zur Verschiebung passt
      let y = 30; for (let i = 0; i < 5; i++) y = read(high, (px - y * leanX) / k, (py + y * leanY) / k);
      const id = view.what[o]!; 
      if (id && view.depth[o]! > y) {
        y = view.depth[o]!; const { n: m, color, skin } = faces[id - 1]!; const [x, z] = [(px - y * leanX) / k, (py + y * leanY) / k];
        const face = Math.max(0, m[0] * SUN.x + m[1] * SUN.y + m[2] * SUN.z) * lit(x, y, z, 12); const sky = 0.55 + 0.45 * m[1];
        for (let i = 0; i < 3; i++) out[o * 3 + i] = Math.round(235 * (1 - Math.exp(-1.7 * color[i]! * (skin === Skin.Light ? 1.4 : SUNLIGHT[i]! * face + SKYLIGHT[i]! * sky * 1.4 + BOUNCE[i]! * (1 - sky)))) ** (1 / 2.2));
      } else {
        const [x, z] = [(px - y * leanX) / k, (py + y * leanY) / k]; const e = 5; const dx = (read(high, x + e, z) - read(high, x - e, z)) / (2 * e); const dz = (read(high, x, z + e) - read(high, x, z - e)) / (2 * e); const l = Math.hypot(dx, 1, dz);
        const face = Math.max(0, (SUN.y - dx * SUN.x - dz * SUN.z) / l) * read(sunny, x, z) * (0.3 + 0.7 * lit(x, y, z, 12)); const t = Math.min(1, face / 0.6) ** 0.8;
        for (let i = 0; i < 3; i++) out[o * 3 + i] = Math.round(COOL[i]! * (0.75 + 0.25 / l) + (GOLD[i]! - COOL[i]!) * t);
      }
    }
    const png = execFileSync('magick', ['-size', `${w}x${h}`, '-depth', '8', 'rgb:-', '-resize', '50%', '-quality', '93', 'jpg:-'], { input: out, maxBuffer: 1 << 28 });
    console.log(`${faces.length} Flächen, Bild ${(png.length / 1e6).toFixed(1)} MB`);
    return `<image width="${MAP}" height="${H}" href="data:image/jpeg;base64,${png.toString('base64')}"/>`;
  },
};
