import { BufferAttribute, BufferGeometry, Color, Matrix4, Vector3 } from 'three';

/** Oberflächenarten des gemeinsamen Umgebungsshaders, siehe materials.ts. */
export const Kind = {
  Plain: 0,
  Windows: 1,
  Concrete: 2,
  Containers: 3,
  Glass: 4,
  Ground: 5,
  Lamp: 6,
} as const;
export type KindId = (typeof Kind)[keyof typeof Kind];

export interface Style {
  color?: number;
  kind?: KindId;
  /** 0..1: eingebackenes Lampenlicht, bei Kind.Lamp die Leuchtstärke, bei Glas das Innenlicht. */
  glow?: number;
  /** 0..1: Anteil heller Fenster, bei Lampen > 0 = blinkt mit dieser Phase. */
  par?: number;
  ao?: number;
}

export interface Mark { v: number; i: number }

const linear = new Map<number, [number, number, number]>();
const tmpColor = new Color();
function toLinear(hex: number): [number, number, number] {
  let c = linear.get(hex);
  if (!c) {
    tmpColor.set(hex);
    c = [tmpColor.r * 255, tmpColor.g * 255, tmpColor.b * 255];
    linear.set(hex, c);
  }
  return c;
}

/** Verhältnis Fensterraster zu Metern. */
export const WINDOW_PITCH = 2.7;

/** Sammelt Dreiecke in wachsenden Puffern. Alles einer Batch wird ein Draw Call. */
export class Batch {
  vCount = 0;
  iCount = 0;
  pos = new Float32Array(3 * 8192);
  private nrm = new Int8Array(4 * 8192);
  private col = new Uint8Array(4 * 8192);
  /** kind, glow, par, Stützenmarke */
  mat = new Uint8Array(4 * 8192);
  private uv = new Float32Array(2 * 8192);
  index = new Uint32Array(3 * 8192);

  private color: [number, number, number] = [255, 255, 255];
  private kind = 0;
  private glow = 0;
  private par = 0;
  private ao = 1;
  /** Bauteile, die unter der Fahrbahn befestigt sind, dürfen näher heran. */
  support = false;
  /** Verlauf entlang der lokalen Höhe: [y0, Wert0, y1, Wert1]. */
  aoRamp: readonly [number, number, number, number] | null = null;
  glowRamp: readonly [number, number, number, number] | null = null;
  private readonly m = new Matrix4();
  private identity = true;

  style(s: Style): this {
    if (s.color !== undefined) this.color = toLinear(s.color);
    this.kind = s.kind ?? 0;
    this.glow = s.glow ?? 0;
    this.par = s.par ?? 0;
    this.ao = s.ao ?? 1;
    return this;
  }

  /** Lokales Koordinatensystem für die folgenden Formen. */
  at(m: Matrix4 | null): this {
    this.identity = m === null;
    if (m) this.m.copy(m);
    return this;
  }

  place(x: number, y: number, z: number, yaw = 0): this {
    this.identity = false;
    this.m.makeRotationY(yaw).setPosition(x, y, z);
    return this;
  }

  mark(): Mark { return { v: this.vCount, i: this.iCount }; }
  rollback(m: Mark): void { this.vCount = m.v; this.iCount = m.i; }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u = 0, v = 0): number {
    const k = this.vCount++;
    if (k * 3 + 3 > this.pos.length) this.growVertices();
    let ao = this.ao;
    let glow = this.glow;
    const a = this.aoRamp;
    if (a) ao *= a[1] + (a[3] - a[1]) * Math.min(1, Math.max(0, (y - a[0]) / (a[2] - a[0])));
    const g = this.glowRamp;
    if (g) glow = g[1] + (g[3] - g[1]) * Math.min(1, Math.max(0, (y - g[0]) / (g[2] - g[0])));
    if (!this.identity) {
      const e = this.m.elements;
      const X = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!;
      const Y = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!;
      const Z = e[2]! * x + e[6]! * y + e[10]! * z + e[14]!;
      const NX = e[0]! * nx + e[4]! * ny + e[8]! * nz;
      const NY = e[1]! * nx + e[5]! * ny + e[9]! * nz;
      const NZ = e[2]! * nx + e[6]! * ny + e[10]! * nz;
      x = X; y = Y; z = Z; nx = NX; ny = NY; nz = NZ;
    }
    const l = 127 / (Math.hypot(nx, ny, nz) || 1);
    const p3 = k * 3;
    const p4 = k * 4;
    this.pos[p3] = x; this.pos[p3 + 1] = y; this.pos[p3 + 2] = z;
    this.nrm[p4] = nx * l; this.nrm[p4 + 1] = ny * l; this.nrm[p4 + 2] = nz * l;
    this.col[p4] = this.color[0]; this.col[p4 + 1] = this.color[1]; this.col[p4 + 2] = this.color[2];
    this.col[p4 + 3] = ao * 255;
    this.mat[p4] = this.kind; this.mat[p4 + 1] = glow * 255; this.mat[p4 + 2] = this.par * 255;
    this.mat[p4 + 3] = this.support ? 1 : 0;
    this.uv[k * 2] = u; this.uv[k * 2 + 1] = v;
    return k;
  }

  tri(a: number, b: number, c: number): void {
    if (this.iCount + 3 > this.index.length) {
      const n = new Uint32Array(this.index.length * 2);
      n.set(this.index);
      this.index = n;
    }
    this.index[this.iCount++] = a;
    this.index[this.iCount++] = b;
    this.index[this.iCount++] = c;
  }

  private growVertices(): void {
    const f = <T extends Float32Array | Int8Array | Uint8Array>(a: T, make: (n: number) => T): T => {
      const b = make(a.length * 2);
      b.set(a);
      return b;
    };
    this.pos = f(this.pos, (n) => new Float32Array(n));
    this.nrm = f(this.nrm, (n) => new Int8Array(n));
    this.col = f(this.col, (n) => new Uint8Array(n));
    this.mat = f(this.mat, (n) => new Uint8Array(n));
    this.uv = f(this.uv, (n) => new Float32Array(n));
  }

  /** Viereck a-b-c-d mit ebener Normale. uv in Metern / Fensterraster, sofern nicht angegeben. */
  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, u0 = 0, v0 = 0, u1?: number, v1?: number): void {
    // Über die Diagonalen, damit auch zum Dreieck entartete Vierecke eine Normale haben.
    const px = c.x - a.x; const py = c.y - a.y; const pz = c.z - a.z;
    const qx = d.x - b.x; const qy = d.y - b.y; const qz = d.z - b.z;
    const nx = py * qz - pz * qy;
    const ny = pz * qx - px * qz;
    const nz = px * qy - py * qx;
    const U = u1 ?? u0 + a.distanceTo(b) / WINDOW_PITCH;
    const V = v1 ?? v0 + a.distanceTo(d) / WINDOW_PITCH;
    const i = this.vertex(a.x, a.y, a.z, nx, ny, nz, u0, v0);
    this.vertex(b.x, b.y, b.z, nx, ny, nz, U, v0);
    this.vertex(c.x, c.y, c.z, nx, ny, nz, U, V);
    this.vertex(d.x, d.y, d.z, nx, ny, nz, u0, V);
    this.tri(i, i + 1, i + 2);
    this.tri(i, i + 2, i + 3);
  }

  /** Achsparallele Kiste (Mittelpunkt, halbe Maße). `uvUnit` = Meter je Rastereinheit in x, y, z. */
  box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, uvx = WINDOW_PITCH, uvy = WINDOW_PITCH, uvz = WINDOW_PITCH): void {
    const face = (
      ox: number, oy: number, oz: number, ax: number, ay: number, az: number,
      bx: number, by: number, bz: number, nx: number, ny: number, nz: number, U: number, V: number,
    ): void => {
      const i = this.vertex(ox - ax - bx, oy - ay - by, oz - az - bz, nx, ny, nz, 0, 0);
      this.vertex(ox + ax - bx, oy + ay - by, oz + az - bz, nx, ny, nz, U, 0);
      this.vertex(ox + ax + bx, oy + ay + by, oz + az + bz, nx, ny, nz, U, V);
      this.vertex(ox - ax + bx, oy - ay + by, oz - az + bz, nx, ny, nz, 0, V);
      this.tri(i, i + 1, i + 2);
      this.tri(i, i + 2, i + 3);
    };
    const ux = (2 * hx) / uvx; const uy = (2 * hy) / uvy; const uz = (2 * hz) / uvz;
    face(cx + hx, cy, cz, 0, 0, -hz, 0, hy, 0, 1, 0, 0, uz, uy);
    face(cx - hx, cy, cz, 0, 0, hz, 0, hy, 0, -1, 0, 0, uz, uy);
    face(cx, cy, cz + hz, hx, 0, 0, 0, hy, 0, 0, 0, 1, ux, uy);
    face(cx, cy, cz - hz, -hx, 0, 0, 0, hy, 0, 0, 0, -1, ux, uy);
    face(cx, cy + hy, cz, hx, 0, 0, 0, 0, -hz, 0, 1, 0, ux, uz);
    face(cx, cy - hy, cz, hx, 0, 0, 0, 0, hz, 0, -1, 0, ux, uz);
  }

  /**
   * Drehkörper um die lokale y-Achse. `profile` = [Radius, Höhe] von unten nach oben.
   * `n` > 2 macht aus dem Kreis ein abgerundetes Rechteck mit den Streckungen sx, sz.
   */
  lathe(cx: number, cz: number, profile: readonly (readonly [number, number])[], segs: number,
    o: { sx?: number; sz?: number; n?: number; a0?: number; a1?: number; cols?: number } = {}): void {
    const { sx = 1, sz = 1, n = 2, a0 = 0, a1 = Math.PI * 2 } = o;
    let rMax = 0;
    for (const p of profile) rMax = Math.max(rMax, p[0]);
    const cols = o.cols ?? Math.max(1, Math.round((rMax * (sx + sz) * 0.5 * (a1 - a0)) / WINDOW_PITCH));
    const count = profile.length;
    const segN: [number, number][] = [];
    for (let i = 0; i < count - 1; i++) {
      const dr = profile[i + 1]![0] - profile[i]![0];
      const dy = profile[i + 1]![1] - profile[i]![1];
      const l = Math.hypot(dr, dy) || 1;
      segN.push([dy / l, -dr / l]);
    }
    const smooth = (i: number, j: number): [number, number] => {
      const a = segN[i]!;
      const b = segN[j];
      if (!b || a[0] * b[0] + a[1] * b[1] < 0.72) return a;
      return [a[0] + b[0], a[1] + b[1]];
    };
    for (let i = 0; i < count - 1; i++) {
      const p = profile[i]!; const q = profile[i + 1]!;
      const np = smooth(i, i - 1); const nq = smooth(i, i + 1);
      const base = this.vCount;
      for (let k = 0; k <= segs; k++) {
        const t = a0 + ((a1 - a0) * k) / segs + (n > 2 ? Math.PI / segs : 0);
        const c = Math.cos(t); const s = Math.sin(t);
        let x = c; let z = s; let nx = c / sx; let nz = s / sz;
        if (n > 2) {
          const ac = Math.abs(c); const as = Math.abs(s);
          x = Math.sign(c) * Math.pow(ac, 2 / n); z = Math.sign(s) * Math.pow(as, 2 / n);
          nx = (Math.sign(c) * Math.pow(ac, 2 - 2 / n)) / sx; nz = (Math.sign(s) * Math.pow(as, 2 - 2 / n)) / sz;
        }
        const nl = Math.hypot(nx, nz) || 1;
        nx /= nl; nz /= nl;
        const u = (cols * k) / segs;
        this.vertex(cx + x * p[0] * sx, p[1], cz + z * p[0] * sz, nx * np[0], np[1], nz * np[0], u, p[1] / WINDOW_PITCH);
        this.vertex(cx + x * q[0] * sx, q[1], cz + z * q[0] * sz, nx * nq[0], nq[1], nz * nq[0], u, q[1] / WINDOW_PITCH);
        if (k > 0) {
          const v = base + k * 2;
          if (p[0] > 1e-3) this.tri(v - 2, v, v + 1);
          if (q[0] > 1e-3) this.tri(v - 2, v + 1, v - 1);
        }
      }
    }
  }

  /** Kantiger Träger von a nach b. */
  beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number, h = w): void {
    const dx = bx - ax; const dy = by - ay; const dz = bz - az;
    const l = Math.hypot(dx, dy, dz) || 1;
    const tx = dx / l; const ty = dy / l; const tz = dz / l;
    let sx: number; let sy: number; let sz: number;
    if (Math.abs(ty) > 0.98) { sx = 1; sy = 0; sz = 0; } else { const k = Math.hypot(tx, tz); sx = -tz / k; sy = 0; sz = tx / k; }
    const ux = sy * tz - sz * ty; const uy = sz * tx - sx * tz; const uz = sx * ty - sy * tx;
    const hw = w / 2; const hh = h / 2;
    for (let f = 0; f < 4; f++) {
      const ca = f === 0 ? 1 : f === 2 ? -1 : 0; const sa = f === 1 ? 1 : f === 3 ? -1 : 0;
      const nx = sx * ca + ux * sa; const ny = sy * ca + uy * sa; const nz = sz * ca + uz * sa;
      const ex = -sx * sa + ux * ca; const ey = -sy * sa + uy * ca; const ez = -sz * sa + uz * ca;
      const d = ca !== 0 ? hw : hh; const e = ca !== 0 ? hh : hw;
      const i = this.vertex(ax + nx * d - ex * e, ay + ny * d - ey * e, az + nz * d - ez * e, nx, ny, nz, 0, 0);
      this.vertex(bx + nx * d - ex * e, by + ny * d - ey * e, bz + nz * d - ez * e, nx, ny, nz, l / WINDOW_PITCH, 0);
      this.vertex(bx + nx * d + ex * e, by + ny * d + ey * e, bz + nz * d + ez * e, nx, ny, nz, l / WINDOW_PITCH, 1);
      this.vertex(ax + nx * d + ex * e, ay + ny * d + ey * e, az + nz * d + ez * e, nx, ny, nz, 0, 1);
      this.tri(i, i + 1, i + 2);
      this.tri(i, i + 2, i + 3);
    }
  }

  beamV(a: Vector3, b: Vector3, w: number, h = w): void { this.beam(a.x, a.y, a.z, b.x, b.y, b.z, w, h); }

  /** Rohr entlang eines Linienzugs, Radius je Punkt oder konstant. */
  tube(path: readonly Vector3[], radius: number | readonly number[], segs = 6, uPer = WINDOW_PITCH): void {
    const n = path.length;
    let sx = 0; let sy = 0; let sz = 0;
    let base = 0;
    let len = 0;
    for (let i = 0; i < n; i++) {
      const p = path[i]!;
      const a = path[Math.max(0, i - 1)]!; const b = path[Math.min(n - 1, i + 1)]!;
      let tx = b.x - a.x; let ty = b.y - a.y; let tz = b.z - a.z;
      const l = Math.hypot(tx, ty, tz) || 1;
      tx /= l; ty /= l; tz /= l;
      if (i === 0) {
        if (Math.abs(ty) > 0.95) { sx = 1; sy = 0; sz = 0; } else { sx = -tz; sy = 0; sz = tx; }
      }
      const d = sx * tx + sy * ty + sz * tz;
      sx -= tx * d; sy -= ty * d; sz -= tz * d;
      const k = Math.hypot(sx, sy, sz) || 1;
      sx /= k; sy /= k; sz /= k;
      const ux = sy * tz - sz * ty; const uy = sz * tx - sx * tz; const uz = sx * ty - sy * tx;
      const r = typeof radius === 'number' ? radius : radius[i]!;
      if (i > 0) len += p.distanceTo(path[i - 1]!);
      const row = this.vCount;
      for (let j = 0; j <= segs; j++) {
        const t = (j / segs) * Math.PI * 2;
        const c = Math.cos(t); const s = Math.sin(t);
        const nx = sx * c + ux * s; const ny = sy * c + uy * s; const nz = sz * c + uz * s;
        this.vertex(p.x + nx * r, p.y + ny * r, p.z + nz * r, nx, ny, nz, len / uPer, (j / segs) * 8);
        if (i > 0 && j > 0) {
          this.tri(base + j - 1, base + j, row + j);
          this.tri(base + j - 1, row + j, row + j - 1);
        }
      }
      base = row;
    }
  }

  /**
   * Fläche aus Reihen gleicher Punktzahl. Jede Profilkante bleibt scharf, längs wird geglättet.
   * `glowAt` erlaubt eingebackenes Licht je Punkt.
   */
  sheet(rows: readonly (readonly Vector3[])[], flip = false, glowAt?: (row: number, k: number) => number, closed = false): void {
    const n = rows.length; const m = rows[0]!.length;
    const keep = this.glow;
    for (let k = 0; k < m - 1; k++) {
      let len = 0;
      const first = this.vCount;
      for (let i = 0; i < n; i++) {
        const a = rows[i]![k]!; const b = rows[i]![k + 1]!;
        const p = rows[closed ? (i - 1 + n - 1) % (n - 1) : Math.max(0, i - 1)]![k]!;
        const q = rows[closed ? (i + 1) % (n - 1) : Math.min(n - 1, i + 1)]![k]!;
        if (i > 0) len += a.distanceTo(rows[i - 1]![k]!);
        const tx = q.x - p.x; const ty = q.y - p.y; const tz = q.z - p.z;
        const ex = b.x - a.x; const ey = b.y - a.y; const ez = b.z - a.z;
        const s = flip ? -1 : 1;
        const nx = (ty * ez - tz * ey) * s; const ny = (tz * ex - tx * ez) * s; const nz = (tx * ey - ty * ex) * s;
        if (glowAt) this.glow = glowAt(i, k);
        this.vertex(a.x, a.y, a.z, nx, ny, nz, len / WINDOW_PITCH, 0);
        if (glowAt) this.glow = glowAt(i, k + 1);
        this.vertex(b.x, b.y, b.z, nx, ny, nz, len / WINDOW_PITCH, a.distanceTo(b) / WINDOW_PITCH);
        if (i > 0) {
          const v = first + i * 2;
          this.tri(v - 2, v, v + 1);
          this.tri(v - 2, v + 1, v - 1);
        }
      }
    }
    this.glow = keep;
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    const n = this.vCount;
    g.setAttribute('position', new BufferAttribute(this.pos.slice(0, n * 3), 3));
    g.setAttribute('normal', new BufferAttribute(this.nrm.slice(0, n * 4), 4, true));
    g.setAttribute('aCol', new BufferAttribute(this.col.slice(0, n * 4), 4, true));
    g.setAttribute('aMat', new BufferAttribute(this.mat.slice(0, n * 4), 4));
    g.setAttribute('uv', new BufferAttribute(this.uv.slice(0, n * 2), 2));
    g.setIndex(new BufferAttribute(n < 65536 ? new Uint16Array(this.index.subarray(0, this.iCount)) : this.index.slice(0, this.iCount), 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** Kleiner deterministischer Zufallsgenerator, damit die Stadt bei jedem Start gleich aussieht. */
export function makeRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
