import { createFrame, isTube, type Track } from '../../../track/track';
import { SUN } from './air';

/**
 * Höhe des Dünenmeers. Der Wind weht fast quer zur Sonne weg, deshalb liegen die steilen Leeseiten im Schatten und die Kämme
 * zeichnen scharfe Linien. Die Dünen laufen in Reihen quer zum Wind, Rauschen verbiegt die Reihen und lässt sie an- und abschwellen.
 */
const WIND = 5 * (Math.PI / 180);
const [WX, WZ] = [Math.cos(WIND), Math.sin(WIND)];
/** Abstand der Reihen und Anteil der flachen Luvseite daran. Der Rest ist die Leeseite, so steil, wie Sand liegen bleibt. */
const ROW = 430;
const RISE = 0.80;
/** Platz unter der Fahrbahn und Böschung daneben. Wo sich die Fahrbahn zur Röhre krümmt, fährt man auch darunter: dort vier Meter mehr. */
const CLEAR = 6;
const SLOPE = 0.62;
/** So weit in der Höhe ist die Kante zwischen Düne und Böschung gerundet. */
const ROUND = 15;
/** So weit wirkt die Fahrbahn auf den Sand. */
const REACH = 190;
/** Raster für die Böschung, in Metern. */
const GRID = 12;

/** Mitte der Türme. Dort ist der Sand flach. */
export const CITY = { x: -520, z: -170, inner: 480, outer: 1250, level: 20 } as const;
/** Besonders hohe Dünen, Mitte x, z, Radius und Zuschlag: neben der letzten Geraden und in der ersten Kehre. */
const HIGH = [[-1560, -620, 420, 0.9], [1290, 700, 520, 0.6], [780, 2450, 620, 0.35], [-300, 3900, 700, 0.6]] as const;

/** Zufallswerte auf einem Gitter, das sich nach 256 Feldern wiederholt. */
const TABLE = new Float32Array(65536);
for (let i = 0, seed = 4711; i < 65536; i++) TABLE[i] = (seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1;
/** Glattes Rauschen, -1 bis 1. */
export function noise(x: number, y: number): number {
  const i = Math.floor(x); const j = Math.floor(y); let u = x - i; let v = y - j; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v);
  const i0 = i & 255; const i1 = (i + 1) & 255; const j0 = (j & 255) << 8; const j1 = ((j + 1) & 255) << 8;
  const p = TABLE[j0 | i0]!; const q = TABLE[j1 | i0]!;
  const top = p + (TABLE[j0 | i1]! - p) * u;
  return top + (q + (TABLE[j1 | i1]! - q) * u - top) * v;
}
const smooth = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Dunes {
  /** Höchste Oberkante des Sands auf einem Raster um die Strecke, unendlich wo die Fahrbahn weit weg ist. */
  private readonly top: Float32Array;
  private readonly x0: number; private readonly z0: number; private readonly nx: number; private readonly nz: number;

  constructor(track: Track) {
    const n = Math.round(track.length / 10); const f = createFrame(); const road = new Float32Array(n * 4); let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < n; i++) {
      track.frameAt((i / n) * track.length, f); const half = f.width / 2; const tube = Math.abs(f.curl) > 3; const { x, y, z } = f.pos;
      // Die Röhre reicht um ihren Durchmesser tiefer, die flache Fahrbahn mit ihrer tieferen Kante
      const r = tube ? f.width / Math.abs(f.curl) : half; const low = y - (tube ? r * (isTube(f) ? 2 : 1 - Math.cos(f.curl / 2)) : 2.5 + Math.abs(f.right.y) * half);
      road.set([x, z, low - CLEAR - 4 * Math.min(1, Math.abs(f.curl)), r * Math.hypot(f.right.x, f.right.z) + 7], i * 4); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    this.x0 = x0 - REACH - GRID; this.z0 = z0 - REACH - GRID; this.nx = Math.ceil((x1 - x0 + 2 * REACH) / GRID) + 3; this.nz = Math.ceil((z1 - z0 + 2 * REACH) / GRID) + 3;
    this.top = new Float32Array(this.nx * this.nz).fill(1e4); const m = Math.ceil(REACH / GRID);
    for (let q = 0; q < road.length; q += 4) {
      const ci = Math.round((road[q]! - this.x0) / GRID); const ck = Math.round((road[q + 1]! - this.z0) / GRID);
      for (let k = ck - m; k <= ck + m; k++) for (let i = ci - m; i <= ci + m; i++) {
        const y = road[q + 2]! + SLOPE * Math.max(0, Math.hypot(this.x0 + i * GRID - road[q]!, this.z0 + k * GRID - road[q + 1]!) - road[q + 3]!); const o = k * this.nx + i; if (y < this.top[o]!) this.top[o] = y;
      }
    }
  }

  /** Lage in der Dünenreihe: ganze Zahl = Nummer der Reihe, Nachkomma = 0 am Fuß der Luvseite, RISE am Kamm. */
  private phase(x: number, z: number): number {
    const a = x * WX + z * WZ; const b = z * WX - x * WZ;
    return (a + 210 * noise(b / 690 + 3.7, a / 1300) + 58 * noise(b / 210, a / 640 + 9.1)) / ROW;
  }

  /** Höhe ohne Rücksicht auf die Fahrbahn. Läuft beim Aufbau zwei Millionen Mal, deshalb wird übersprungen, was an der Stelle nichts ausmacht. */
  free(x: number, z: number, phase = this.phase(x, z)): number {
    const b = z * WX - x * WZ; const row = Math.floor(phase); const p = phase - row;
    const shape = p < RISE ? Math.sin((p / RISE) * (Math.PI / 2)) ** 1.45 : ((1 - p) / (1 - RISE)) ** 1.12;
    let high = 1; for (let i = 0; i < HIGH.length; i++) { const h = HIGH[i]!; const u = x - h[0]; const v = z - h[1]; const q = (u * u + v * v) / (h[2] * h[2]); if (q < 20) high += h[3] * Math.exp(-q); }
    const size = Math.max(3, 31 + 40 * noise(b / 820 + row * 5.3, row * 3.17)) * high;
    const fine = 5.5 * (0.5 + 0.5 * noise(b / 300, x / 420)) * Math.sin(((x + 0.45 * z + 30 * noise(x / 160, z / 160)) / 128) * Math.PI) ** 2 * (p < RISE ? 0.35 + 0.65 * Math.sin((p / RISE) * Math.PI) : 0.35); // rund und ohne Sprung am Fuß der Düne
    const base = 13 + 9 * noise(x / 1500 + 5, z / 1500);
    const cx = x - CITY.x; const cz = z - CITY.z; const wild = smooth(CITY.inner, CITY.outer, Math.sqrt(cx * cx + cz * cz)); const fx = x + 125; const fz = (z - 1275) * 0.75; const far = 1 + 1.1 * smooth(2600, 5200, Math.sqrt(fx * fx + fz * fz));
    return base * wild + CITY.level * (1 - wild) + (size * shape * far + fine) * (0.10 + 0.90 * wild);
  }

  /** Oberkante, die die Fahrbahn an dieser Stelle zulässt. Rund interpoliert, sonst zeigte das streifende Licht das Raster. */
  private cap(x: number, z: number): number {
    const u = (x - this.x0) / GRID; const v = (z - this.z0) / GRID; const i = Math.round(u); const k = Math.round(v); if (i < 1 || k < 1 || i >= this.nx - 1 || k >= this.nz - 1) return 1e4;
    const p = u - i; const q = v - k; const a0 = 0.5 * (0.5 - p) ** 2; const a1 = 0.75 - p * p; const a2 = 0.5 * (0.5 + p) ** 2; const { top, nx } = this; const o = k * nx + i;
    const row = (at: number): number => top[at - 1]! * a0 + top[at]! * a1 + top[at + 1]! * a2;
    return row(o - nx) * 0.5 * (0.5 - q) ** 2 + row(o) * (0.75 - q * q) + row(o + nx) * 0.5 * (0.5 + q) ** 2;
  }

  /** Höhe des Sands. `near` = false überspringt die Fahrbahn, wenn sie sicher weit weg ist. */
  height(x: number, z: number, near = true): number {
    const y = this.free(x, z); if (!near) return y; const top = this.cap(x, z);
    // Weicher Übergang zwischen Düne und Böschung
    const d = y - top; if (d <= -ROUND) return y; if (d >= ROUND) return top; const k = (d + ROUND) / (2 * ROUND); return y + (top - y) * k - ROUND * k * (1 - k);
  }

  /** Entfernung bis zum Kamm der Reihe, längs des Winds. Positiv = der Kamm liegt in Windrichtung voraus. */
  crest(x: number, z: number): number {
    let t = 0; const row = Math.floor(this.phase(x, z));
    for (let i = 0; i < 4; i++) t += (row + RISE - this.phase(x + t * WX, z + t * WZ)) * ROW * 0.9;
    return t;
  }

  /** Scheint die Sonne auf diese Stelle, oder steht die nächste Düne davor? 0 bis 1. */
  lit(x: number, z: number, y: number, near = true): number {
    // Zur Sonne hin bis zum Kamm der vorigen Reihe
    const p = this.phase(x, z); const p0 = p - Math.floor(p); const behind = p0 > RISE ? p0 - RISE : p0 + 1 - RISE; let t = behind * ROW; const goal = p - behind;
    for (let i = 0; i < 3; i++) t += (this.phase(x + SUN.x * t, z + SUN.z * t) - goal) * ROW * 0.9;
    if (t < 2) return 1; const [cx, cz] = [x + SUN.x * t, z + SUN.z * t];
    return smooth(-1.5, 2.5, y + SUN.y * t - this.height(cx, cz, near));
  }

  /** Richtung des Winds in der Ebene. */
  static readonly wind = [WX, WZ] as const;
}
