import { createFrame, type Track } from '../../../track/track';
import { VALLEY } from '../layout';

/** Wasserspiegel des zugefrorenen Meers. */
export const SEA = VALLEY - 26;
/** So tief unter der Fahrbahn liegt der Hang, über den sie führt. */
const UNDER = 11;
/** Mindestens so viel Luft bleibt unter ihr, und so steil steigt der Hang daneben höchstens. */
const CLEAR = 5;
const SLOPE = 0.55;
/** So weit in der Höhe ist die Kante zwischen Hang und Böschung gerundet. */
const ROUND = 9;
/** So weit reicht die Böschung, und ihr Raster, in Metern. */
const REACH = 170;
const FINE = 12;
/** Raster und Reichweite der Fläche, die zwischen Fahrbahn und Umland gespannt ist. */
const COARSE = 40;
const SPAN = 760;
/** So nah liegt ein Punkt schon unter der Fahrbahn. */
const BENEATH = 46;

/** Gipfel ringsum: Mitte x, z, Radius und Höhe. Sie stehen im Norden und Westen, im Süden liegt das Meer. */
const PEAKS = [[-2300, -4300, 1500, 760], [-600, -5600, 1700, 980], [1700, -5300, 1500, 700], [3900, -4300, 1500, 620], [-3700, -2300, 1300, 560], [-5200, -4300, 1900, 900], [5600, -2600, 1500, 480]] as const;

/** Zufallsrichtungen auf einem Gitter, das sich nach 256 Feldern wiederholt. */
const GRID = new Float32Array(131072);
for (let i = 0, seed = 90210; i < 65536; i++) { seed = (seed * 16807) % 2147483647; const a = (seed / 2147483647) * Math.PI * 2; GRID[i * 2] = Math.cos(a); GRID[i * 2 + 1] = Math.sin(a); }
const smooth = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Wert und Gefälle des Rauschens an der zuletzt gefragten Stelle. */
const at = { v: 0, x: 0, y: 0 };
function noise(x: number, y: number): void {
  const i = Math.floor(x); const j = Math.floor(y); const u = x - i; const v = y - j; const i0 = i & 255; const i1 = (i + 1) & 255; const j0 = (j & 255) << 8; const j1 = ((j + 1) & 255) << 8;
  const a = (j0 | i0) * 2; const b = (j0 | i1) * 2; const c = (j1 | i0) * 2; const d = (j1 | i1) * 2; const ax = GRID[a]!; const ay = GRID[a + 1]!; const bx = GRID[b]!; const by = GRID[b + 1]!; const cx = GRID[c]!; const cy = GRID[c + 1]!; const dx = GRID[d]!; const dy = GRID[d + 1]!;
  const va = ax * u + ay * v; const vb = bx * (u - 1) + by * v; const vc = cx * u + cy * (v - 1); const vd = dx * (u - 1) + dy * (v - 1); const k = va - vb - vc + vd;
  const f = u * u * u * (u * (u * 6 - 15) + 10); const g = v * v * v * (v * (v * 6 - 15) + 10);
  at.v = va + f * (vb - va) + g * (vc - va) + f * g * k;
  at.x = ax + f * (bx - ax) + g * (cx - ax) + f * g * (ax - bx - cx + dx) + 30 * u * u * (u * (u - 2) + 1) * (g * k + vb - va);
  at.y = ay + f * (by - ay) + g * (cy - ay) + f * g * (ay - by - cy + dy) + 30 * v * v * (v * (v - 2) + 1) * (f * k + vc - va);
}

/** Bergformen, 0 bis etwa 1. Wo es schon steil ist, kommen feine Formen schwächer dazu: So bleiben glatte Flanken und klare Grate. */
function rock(x: number, z: number, octaves: number): number {
  let amp = 0.75; let sum = 0.5; let sx = 0; let sz = 0; let c = 1; let e = 0;
  for (let o = 0; o < octaves; o++) {
    noise(x, z); sx += (at.x * c - at.y * e) * 1.25; sz += (at.x * e + at.y * c) * 1.25; sum += (amp * at.v) / (1 + sx * sx + sz * sz); amp *= 0.5;
    const t = x * 1.6 + z * 1.2; z = z * 1.6 - x * 1.2; x = t; const q = c * 0.8 - e * 0.6; e = c * 0.6 + e * 0.8; c = q; // jede Stufe doppelt so fein und gedreht
  }
  return sum;
}

/** Schroffe Grate, 0 bis etwa 1: Jede Stufe hat ihren Kamm dort, wo das Rauschen null wird, und wirkt vor allem auf den Kämmen der vorigen. */
function crags(x: number, z: number, octaves: number): number {
  let amp = 0.5; let sum = 0; let weight = 1;
  for (let o = 0; o < octaves; o++) { noise(x, z); let r = 1 - Math.min(1, Math.abs(at.v) * 1.9); r *= r * weight; sum += r * amp; weight = Math.min(1, r * 1.7); amp *= 0.55; const t = x * 1.66 + z * 1.22; z = z * 1.66 - x * 1.22; x = t; }
  return sum;
}

/** Raster von Höhen, rund interpoliert, sonst zeigte das streifende Mondlicht seine Kanten. */
class Sheet {
  readonly data: Float32Array; readonly x0: number; readonly z0: number; readonly nx: number; readonly nz: number; readonly cell: number;
  constructor([x0, x1, z0, z1]: readonly number[], margin: number, cell: number) {
    this.cell = cell; this.x0 = x0! - margin; this.z0 = z0! - margin; this.nx = Math.ceil((x1! - x0! + 2 * margin) / cell) + 1; this.nz = Math.ceil((z1! - z0! + 2 * margin) / cell) + 1; this.data = new Float32Array(this.nx * this.nz);
  }
  /** Liegt die Stelle weit genug innen? */
  has(x: number, z: number): boolean { const { cell } = this; return x > this.x0 + cell && z > this.z0 + cell && x < this.x0 + (this.nx - 2) * cell && z < this.z0 + (this.nz - 2) * cell; }
  read(x: number, z: number): number {
    const u = (x - this.x0) / this.cell; const v = (z - this.z0) / this.cell; const i = Math.round(u); const k = Math.round(v); const p = u - i; const q = v - k;
    const a0 = 0.5 * (0.5 - p) ** 2; const a1 = 0.75 - p * p; const a2 = 0.5 * (0.5 + p) ** 2; const { data, nx } = this; const o = k * nx + i;
    const row = (from: number): number => data[from - 1]! * a0 + data[from]! * a1 + data[from + 1]! * a2;
    return row(o - nx) * 0.5 * (0.5 - q) ** 2 + row(o) * (0.75 - q * q) + row(o + nx) * 0.5 * (0.5 + q) ** 2;
  }
}

/** Der Gletscherberg: Der Hang folgt der Fahrbahn wie ein gespanntes Tuch, weiter draußen beginnen Gebirge und Meer. */
export class Mountain {
  /** Gespannte Fläche und Entfernung zur Fahrbahn. */
  private readonly base: Sheet;
  private readonly far: Sheet;
  /** Höchste Oberkante, die die Fahrbahn zulässt. */
  private readonly top: Sheet;

  constructor(track: Track) {
    const n = Math.round(track.length / 10); const f = createFrame(); const road: [x: number, z: number, y: number, low: number, half: number][] = []; const box = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < n; i++) {
      const { pos: { x, y, z }, right, width } = track.frameAt((i / n) * track.length, f); const half = width / 2; road.push([x, z, y, y - 2.5 - Math.abs(right.y) * half - CLEAR, half * Math.hypot(right.x, right.z) + 7]);
      box[0] = Math.min(box[0]!, x); box[1] = Math.max(box[1]!, x); box[2] = Math.min(box[2]!, z); box[3] = Math.max(box[3]!, z);
    }
    const top = this.top = new Sheet(box, REACH + 2 * FINE, FINE); top.data.fill(1e4); const m = Math.ceil(REACH / FINE);
    for (const [x, z, , low, half] of road) {
      const ci = Math.round((x - top.x0) / FINE); const ck = Math.round((z - top.z0) / FINE);
      for (let k = ck - m; k <= ck + m; k++) for (let i = ci - m; i <= ci + m; i++) { const y = low + SLOPE * Math.max(0, Math.hypot(top.x0 + i * FINE - x, top.z0 + k * FINE - z) - half); const o = k * top.nx + i; if (y < top.data[o]!) top.data[o] = y; }
    }
    const base = this.base = new Sheet(box, SPAN + 6 * COARSE, COARSE); const far = this.far = new Sheet(box, SPAN + 6 * COARSE, COARSE); const { nx, nz, data } = base; const free = new Uint8Array(nx * nz);
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
      const x = base.x0 + i * COARSE; const z = base.z0 + k * COARSE; let near = Infinity; let y = 0; for (const r of road) { const q = (x - r[0]) ** 2 + (z - r[1]) ** 2; if (q < near) { near = q; y = r[2]; } }
      const o = k * nx + i; const d = far.data[o] = Math.sqrt(near); const out = d > SPAN || i < 1 || k < 1 || i >= nx - 1 || k >= nz - 1; data[o] = out ? wild(x, z) : y - UNDER; if (!out && d > BENEATH) free[o] = 1;
    }
    // Spannen: Jeder freie Punkt rückt auf das Mittel seiner Nachbarn, überzogen, damit es schneller geht
    for (let round = 0; round < 260; round++) for (let k = 1; k < nz - 1; k++) for (let i = 1; i < nx - 1; i++) { const o = k * nx + i; if (free[o]) data[o] = data[o]! + 1.7 * ((data[o - 1]! + data[o + 1]! + data[o - nx]! + data[o + nx]!) / 4 - data[o]!); }
  }

  /** Höhe des Bodens. */
  height(x: number, z: number): number {
    if (!this.base.has(x, z)) return wild(x, z);
    const d = this.far.read(x, z); const base = this.base.read(x, z); const out = smooth(SPAN * 0.45, SPAN - 30, d); let y = base;
    // Neben der Fahrbahn ist der Hang glatt, nach draußen wird er rauer. Auf dem Meer gibt es nichts zu formen
    const rough = smooth(50, 330, d) * (1 - out) * smooth(SEA + 16, SEA + 90, base); if (rough > 0) y += rough * 95 * (rock(x / 640 + 3.1, z / 640 + 6.4, 5) - 0.52);
    if (out > 0) y += (wild(x, z) - y) * out;
    if (!this.top.has(x, z)) return y; const top = this.top.read(x, z); const over = y - top; if (over <= -ROUND) return y; if (over >= ROUND) return top;
    const k = (over + ROUND) / (2 * ROUND); return y + (top - y) * k - ROUND * k * (1 - k);
  }

  /** Entfernung zur Fahrbahn, grob. */
  away(x: number, z: number): number { return this.far.has(x, z) ? this.far.read(x, z) : 1e4; }
}

/** Das Umland, wo keine Fahrbahn mehr ist: Meer, Küste und Gebirge. */
function wild(x: number, z: number): number {
  noise(x / 1700 + 4.2, 3.3); const inland = smooth(700, -900, z + 0.10 * x + 260 * at.v); if (inland === 0) return SEA;
  let high = 0; for (const [px, pz, r, h] of PEAKS) { const q = ((x - px) ** 2 + (z - pz) ** 2) / (r * r); if (q < 9) high += h * Math.exp(-q * 1.4); }
  return SEA + inland * (40 + high * (0.22 + 1.25 * crags(x / 2100 + 1.7, z / 2100 + 8.2, 6)) + 200 * rock(x / 1500 + 5, z / 1500 + 2, 6));
}
