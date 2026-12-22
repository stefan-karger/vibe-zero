import { BufferAttribute, BufferGeometry, Matrix4, Sphere, Vector3 } from 'three';
import { TILE, type LayerId } from './atlas';
import type { RGB } from './palette';
import { DUSK } from '../shading';

/** Straßenniveau der Stadt. Die Strecke liegt 190 bis 320 m darüber. */
export const GROUND = -180;

export const Mode = { None: 0, ScrollU: 1, ScrollV: 2, Blink: 3, Frames: 4, Flicker: 5 } as const;
export type ModeId = (typeof Mode)[keyof typeof Mode];
/** Merker im vierten Byte von aFx. */
export const SUPPORT = 1;
export const HORIZON = 2;
export const FOCAL = 3;
/** Hochstraßen, nur damit die Entwicklerseite sie im Bild zählen kann. */
export const HIGHWAY = 4;

const BLACK: RGB = [0, 0, 0];

export interface Style {
  layer: LayerId;
  /** Grundfarbe, linear, mal Atlaskanal B. */
  body?: RGB;
  /** Leuchtfarbe der Kanäle R und G und ihre Stärke. */
  a?: RGB; ai?: number;
  b?: RGB; bi?: number;
  mode?: ModeId;
  /** Umläufe pro Sekunde, -4 bis 4. */
  rate?: number;
  phase?: number;
}

export interface Mark { v: number; i: number }

const byte = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 255 : Math.round(x * 255));

/** Sammelt Dreiecke in wachsenden Puffern. Alles einer Batch wird ein Draw Call. */
export class Batch {
  vCount = 0;
  iCount = 0;
  pos = new Float32Array(3 * 1024);
  uv = new Float32Array(2 * 1024);
  body = new Uint8Array(4 * 1024);
  a = new Uint8Array(4 * 1024);
  b = new Uint8Array(4 * 1024);
  fx = new Uint8Array(4 * 1024);
  index = new Uint32Array(3 * 1024);

  flags = 0;
  /** Straßenlicht des Viertels, das von unten auf die Wände fällt. */
  street: RGB = BLACK;
  private readonly m = new Matrix4();
  private identity = true;
  private bodyColor: RGB = BLACK;
  private readonly enc = new Uint8Array(13);

  style(s: Style): this {
    const e = this.enc;
    this.bodyColor = s.body ?? BLACK;
    e[3] = s.layer;
    const a = s.a ?? BLACK; const b = s.b ?? BLACK;
    for (let i = 0; i < 3; i++) { e[4 + i] = byte(Math.sqrt(a[i]!)); e[8 + i] = byte(Math.sqrt(b[i]!)); }
    e[7] = byte((s.ai ?? 0) / 8);
    e[11] = byte((s.bi ?? 0) / 8);
    this.mode = s.mode ?? 0;
    this.rate = Math.max(0, Math.min(255, Math.round((s.rate ?? 0) * 32 + 128)));
    this.phase = byte((s.phase ?? 0) % 1);
    return this;
  }

  private mode = 0;
  private rate = 0;
  private phase = 0;

  /** Lokales Koordinatensystem für die folgenden Formen. */
  at(m: Matrix4 | null): this {
    this.identity = m === null;
    if (m) this.m.copy(m);
    return this;
  }

  /** Senkrecht stehendes System: lokales x zeigt nach (rx, rz), lokales z nach (-rz, rx). */
  stand(x: number, y: number, z: number, rx = 1, rz = 0): this {
    this.identity = false;
    this.m.set(rx, 0, -rz, x, 0, 1, 0, y, rz, 0, rx, z, 0, 0, 0, 1);
    return this;
  }

  mark(): Mark { return { v: this.vCount, i: this.iCount }; }
  rollback(m: Mark): void { this.vCount = m.v; this.iCount = m.i; }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, dim = 1): number {
    const k = this.vCount++;
    if (k * 3 + 3 > this.pos.length) this.growVertices();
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
    this.pos[k * 3] = x; this.pos[k * 3 + 1] = y; this.pos[k * 3 + 2] = z;
    this.uv[k * 2] = u; this.uv[k * 2 + 1] = v;
    // Eingebackenes Licht: blauer Himmel von oben, Nachglühen von der Seite, Straßenlicht von unten.
    const sky = 0.40 + 0.25 * ny + 0.05 * nx;
    const sun = 0.62 * Math.max(0, nx * DUSK.sun[0] + nz * DUSK.sun[1]);
    const g = Math.exp((GROUND - y) / 95) * (0.85 - 0.6 * ny) + 0.05 * Math.max(0, -ny);
    const p = k * 4; const e = this.enc; const c = this.bodyColor; const s = this.street;
    for (let i = 0; i < 3; i++) this.body[p + i] = byte(Math.sqrt(c[i]! * (SKY[i]! * sky + SUN[i]! * sun) + (c[i]! + 0.05) * s[i]! * g * 0.9));
    this.body[p + 3] = e[3]!;
    for (let i = 0; i < 3; i++) { this.a[p + i] = e[4 + i]!; this.b[p + i] = e[8 + i]!; }
    this.a[p + 3] = e[7]! * dim; this.b[p + 3] = e[11]! * dim;
    this.fx[p] = this.mode; this.fx[p + 1] = this.rate; this.fx[p + 2] = this.phase; this.fx[p + 3] = this.flags;
    return k;
  }

  tri(a: number, b: number, c: number): void {
    if (this.iCount + 3 > this.index.length) {
      const n = new Uint32Array(this.index.length * 2);
      n.set(this.index);
      this.index = n;
    }
    this.index[this.iCount++] = a; this.index[this.iCount++] = b; this.index[this.iCount++] = c;
  }

  private growVertices(): void {
    const n = this.vCount * 2;
    const f = (a: Float32Array<ArrayBuffer>, w: number): Float32Array<ArrayBuffer> => { const b = new Float32Array(n * w); b.set(a); return b; };
    const g = (a: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> => { const b = new Uint8Array(n * 4); b.set(a); return b; };
    this.pos = f(this.pos, 3); this.uv = f(this.uv, 2);
    this.body = g(this.body); this.a = g(this.a); this.b = g(this.b); this.fx = g(this.fx);
  }

  /** Viereck a-b-c-d, von außen gesehen gegen den Uhrzeigersinn. a trägt (u0, v0), c trägt (u1, v1). */
  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, u0: number, v0: number, u1: number, v1: number, dimTop = 1): void {
    const px = c.x - a.x; const py = c.y - a.y; const pz = c.z - a.z;
    const qx = d.x - b.x; const qy = d.y - b.y; const qz = d.z - b.z;
    let nx = py * qz - pz * qy; let ny = pz * qx - px * qz; let nz = px * qy - py * qx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const i = this.vertex(a.x, a.y, a.z, nx, ny, nz, u0, v0);
    this.vertex(b.x, b.y, b.z, nx, ny, nz, u1, v0);
    this.vertex(c.x, c.y, c.z, nx, ny, nz, u1, v1, dimTop);
    this.vertex(d.x, d.y, d.z, nx, ny, nz, u0, v1, dimTop);
    this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3);
  }

  /**
   * Säule über einem konvexen Grundriss (Punkte im Uhrzeigersinn von +y gesehen, siehe polygon()).
   * `ys` sind die Höhen der Reihen, `shape(k)` liefert Streckung und Versatz je Reihe.
   */
  prism(poly: readonly (readonly [number, number])[], ys: readonly number[], o: {
    shape?: (y: number) => readonly [number, number, number, number]; u0?: number; v0?: number;
    cap?: boolean; floor?: boolean; capStyle?: Style; smooth?: boolean; tile?: number; stretch?: boolean;
  } = {}): void {
    const n = poly.length; const tile = o.tile ?? TILE;
    let u = o.u0 ?? 0;
    const v0 = o.v0 ?? 0;
    const y0 = ys[0]!; const y1 = ys[ys.length - 1]!;
    for (let e = 0; e < n; e++) {
      const p = poly[e]!; const q = poly[(e + 1) % n]!;
      const dx = q[0] - p[0]; const dz = q[1] - p[1];
      const len = Math.hypot(dx, dz);
      if (len < 1e-4) continue;
      const nx = -dz / len; const nz = dx / len;
      const du = o.stretch ? 1 : Math.max(1, Math.round((len / tile) * 16)) / 16;
      const first = this.vCount;
      for (let k = 0; k < ys.length; k++) {
        const y = ys[k]!;
        const s = o.shape?.(y) ?? ONE;
        const v = o.stretch ? (y - y0) / (y1 - y0) : v0 + y / tile;
        this.vertex(p[0] * s[0] + s[2], y, p[1] * s[1] + s[3], nx, 0, nz, u, v);
        this.vertex(q[0] * s[0] + s[2], y, q[1] * s[1] + s[3], nx, 0, nz, u + du, v);
        if (k > 0) { const i = first + k * 2; this.tri(i - 2, i - 1, i + 1); this.tri(i - 2, i + 1, i); }
      }
      if (!o.stretch) u += du;
    }
    if (o.capStyle) this.style(o.capStyle);
    const face = (y: number, up: number): void => {
      const s = o.shape?.(y) ?? ONE; const first = this.vCount;
      for (const p of poly) { const x = p[0] * s[0] + s[2]; const z = p[1] * s[1] + s[3]; this.vertex(x, y, z, 0, up, 0, x / tile + 0.5, z / tile + 0.5); }
      for (let e = 1; e < n - 1; e++) if (up > 0) this.tri(first, first + e, first + e + 1); else this.tri(first, first + e + 1, first + e);
    };
    if (o.cap !== false) face(y1, 1);
    if (o.floor) face(y0, -1);
  }

  /** Achsparallele Kiste im lokalen System. */
  box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, o: { cap?: boolean; floor?: boolean; tile?: number; stretch?: boolean; capStyle?: Style; u0?: number } = {}): void {
    this.prism([[cx + hx, cz + hz], [cx + hx, cz - hz], [cx - hx, cz - hz], [cx - hx, cz + hz]], [cy - hy, cy + hy], { floor: true, ...o });
  }

  /** Kantiger Träger von a nach b. `uPer` = Meter je Kachel in Längsrichtung. */
  beam(a: Vector3, b: Vector3, w: number, h = w, uPer = TILE): void {
    const t = T.subVectors(b, a); const l = t.length() || 1; t.divideScalar(l);
    const side = Math.abs(t.y) > 0.98 ? S.set(1, 0, 0) : S.set(-t.z, 0, t.x).normalize();
    const up = U.crossVectors(side, t);
    for (let f = 0; f < 4; f++) {
      const c = f === 0 ? 1 : f === 2 ? -1 : 0; const s = f === 1 ? 1 : f === 3 ? -1 : 0;
      const nx = side.x * c + up.x * s; const ny = side.y * c + up.y * s; const nz = side.z * c + up.z * s;
      const ex = -side.x * s + up.x * c; const ey = -side.y * s + up.y * c; const ez = -side.z * s + up.z * c;
      const d = (c !== 0 ? w : h) / 2; const e = (c !== 0 ? h : w) / 2;
      const i = this.vertex(a.x + nx * d - ex * e, a.y + ny * d - ey * e, a.z + nz * d - ez * e, nx, ny, nz, 0, 0);
      this.vertex(b.x + nx * d - ex * e, b.y + ny * d - ey * e, b.z + nz * d - ez * e, nx, ny, nz, l / uPer, 0);
      this.vertex(b.x + nx * d + ex * e, b.y + ny * d + ey * e, b.z + nz * d + ez * e, nx, ny, nz, l / uPer, 1);
      this.vertex(a.x + nx * d + ex * e, a.y + ny * d + ey * e, a.z + nz * d + ez * e, nx, ny, nz, 0, 1);
      this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3);
    }
  }

  /**
   * Fläche aus Punktreihen. uv: u entlang der Reihen (Meter / uPer), v quer von 0 bis vSpan.
   * `flip` dreht die sichtbare Seite.
   */
  sheet(rows: readonly (readonly Vector3[])[], o: { flip?: boolean; uPer?: number; vPer?: number; v0?: number } = {}): void {
    const n = rows.length; const m = rows[0]!.length;
    const uPer = o.uPer ?? TILE; const vPer = o.vPer ?? TILE; const sgn = o.flip ? -1 : 1;
    for (let k = 0; k < m - 1; k++) {
      let len = 0; const first = this.vCount;
      let v0 = o.v0 ?? 0;
      for (let j = 0; j < k; j++) v0 += rows[0]![j]!.distanceTo(rows[0]![j + 1]!) / vPer;
      const v1 = v0 + rows[0]![k]!.distanceTo(rows[0]![k + 1]!) / vPer;
      for (let i = 0; i < n; i++) {
        const a = rows[i]![k]!; const b = rows[i]![k + 1]!;
        const p = rows[Math.max(0, i - 1)]![k]!; const q = rows[Math.min(n - 1, i + 1)]![k]!;
        if (i > 0) len += a.distanceTo(rows[i - 1]![k]!);
        T.subVectors(q, p); S.subVectors(b, a); U.crossVectors(T, S).normalize().multiplyScalar(sgn);
        this.vertex(a.x, a.y, a.z, U.x, U.y, U.z, len / uPer, v0);
        this.vertex(b.x, b.y, b.z, U.x, U.y, U.z, len / uPer, v1);
        if (i > 0) {
          const v = first + i * 2;
          if (o.flip) { this.tri(v - 2, v + 1, v); this.tri(v - 2, v - 1, v + 1); } else { this.tri(v - 2, v, v + 1); this.tri(v - 2, v + 1, v - 1); }
        }
      }
    }
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry(); const n = this.vCount;
    g.setAttribute('position', new BufferAttribute(this.pos.slice(0, n * 3), 3));
    g.setAttribute('uv', new BufferAttribute(this.uv.slice(0, n * 2), 2));
    g.setAttribute('aBody', new BufferAttribute(this.body.slice(0, n * 4), 4, true));
    g.setAttribute('aA', new BufferAttribute(this.a.slice(0, n * 4), 4, true));
    g.setAttribute('aB', new BufferAttribute(this.b.slice(0, n * 4), 4, true));
    g.setAttribute('aFx', new BufferAttribute(this.fx.slice(0, n * 4), 4));
    g.setIndex(new BufferAttribute(n < 65536 ? new Uint16Array(this.index.subarray(0, this.iCount)) : this.index.slice(0, this.iCount), 1));
    // Kugel um den Kasten: billiger und für längliche Stücke meist enger als die Mittelwertkugel.
    g.computeBoundingBox();
    g.boundingSphere = g.boundingBox!.getBoundingSphere(new Sphere());
    return g;
  }
}

const ONE = [1, 1, 0, 0] as const;
const SKY = [0.62, 1.0, 1.36] as const;
const SUN = [0.92, 0.72, 0.60] as const;
const T = new Vector3(); const S = new Vector3(); const U = new Vector3();

/** Regelmäßiges Vieleck im richtigen Umlaufsinn, `turn` in Ecken. */
export function polygon(n: number, rx: number, rz = rx, turn = 0.5): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const a = -((i + turn) / n) * Math.PI * 2;
    return [Math.cos(a) * rx, Math.sin(a) * rz];
  });
}

export const rect = (hx: number, hz: number, cx = 0, cz = 0): [number, number][] =>
  [[cx + hx, cz + hz], [cx + hx, cz - hz], [cx - hx, cz - hz], [cx - hx, cz + hz]];

/** Rechteck mit abgeschrägten Ecken. */
export const chamfer = (hx: number, hz: number, c: number): [number, number][] =>
  [[hx, hz - c], [hx, -hz + c], [hx - c, -hz], [-hx + c, -hz], [-hx, -hz + c], [-hx, hz - c], [-hx + c, hz], [hx - c, hz]];

/** Rechteck mit runden Ecken, `n` Stücke je Ecke. */
export function rounded(hx: number, hz: number, r: number, n = 3): [number, number][] {
  const out: [number, number][] = [];
  for (const [sx, sz, a0] of [[1, -1, 0], [-1, -1, 1], [-1, 1, 2], [1, 1, 3]] as const)
    for (let i = 0; i <= n; i++) { const a = -(a0 + i / n) * (Math.PI / 2); out.push([sx * (hx - r) + Math.cos(a) * r, sz * (hz - r) + Math.sin(a) * r]); }
  return out;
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
