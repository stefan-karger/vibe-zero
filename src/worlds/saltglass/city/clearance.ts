import { InstancedMesh, Matrix4, Mesh, Vector3, type Object3D } from 'three';
import { createFrame, type Track, type TrackFrame } from '../../../track/track';
import { SUPPORT, type Batch, type Mark } from './batch';
import type { Streaks } from './kit';

const CELL = 16;
const STEP = 6;
const HALF = 3.8;
const GRID = 1024;
const key = (ix: number, iz: number): number => (ix + 512) * GRID + iz + 512;

/** Freizuhaltender Raum um die Fahrbahn. */
export const SIDE_MARGIN = 4;
export const BELOW = 4;
export const ABOVE = 16;
const ABOVE_OPEN = 45;
const ABOVE_GAP = 60;

interface Cell { frames: number[]; y0: number; y1: number }

/** Prüft Punkte und Körper gegen den Fahrkorridor der ganzen Runde, nicht nur gegen das nächste s. */
export class Corridor {
  private readonly frames: TrackFrame[] = [];
  private readonly above: number[] = [];
  private readonly cloud: Float32Array[] = [];
  private readonly cells = new Map<number, Cell>();
  private readonly gap: { s0: number; s1: number } | undefined;

  readonly track: Track;

  constructor(track: Track) {
    this.track = track;
    this.gap = track.zones.find((z) => z.kind === 'gap');
    const open = track.zones.find((z) => z.kind === 'open');
    const n = Math.ceil(track.length / STEP);
    const p = new Vector3();
    const sp = { pos: new Vector3(), normal: new Vector3(), lateral: new Vector3() };
    for (let i = 0; i < n; i++) {
      const f = track.frameAt((i / n) * track.length, createFrame());
      let above = ABOVE;
      if (open && f.s > open.s0 && f.s < open.s1) above = ABOVE_OPEN;
      if (this.gap && f.s > this.gap.s0 - 20 && f.s < this.gap.s1 + 20) above = ABOVE_GAP;
      this.frames.push(f);
      this.above.push(above);
      const nh = Math.ceil((above + BELOW) / 5);
      const pts = new Float32Array(9 * (nh + 1) * 3);
      let c = 0;
      let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity; let z0 = Infinity; let z1 = -Infinity;
      for (let a = 0; a <= 8; a++) {
        for (let b = 0; b <= nh; b++) {
          track.surface(f, ((a - 4) / 4) * (f.width / 2 + SIDE_MARGIN), -BELOW + ((above + BELOW) * b) / nh, sp);
          p.copy(sp.pos);
          pts[c++] = p.x; pts[c++] = p.y; pts[c++] = p.z;
          x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x);
          y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
          z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z);
        }
      }
      this.cloud.push(pts);
      for (let ix = Math.floor((x0 - 5) / CELL); ix <= Math.floor((x1 + 5) / CELL); ix++) {
        for (let iz = Math.floor((z0 - 5) / CELL); iz <= Math.floor((z1 + 5) / CELL); iz++) {
          const k = key(ix, iz);
          let cell = this.cells.get(k);
          if (!cell) this.cells.set(k, (cell = { frames: [], y0: Infinity, y1: -Infinity }));
          cell.frames.push(i);
          cell.y0 = Math.min(cell.y0, y0 - 5);
          cell.y1 = Math.max(cell.y1, y1 + 5);
        }
      }
    }
  }

  inGap(s: number, pad = 0): boolean {
    const w = this.track.wrap(s);
    return !!this.gap && w > this.gap.s0 - pad && w < this.gap.s1 + pad;
  }

  /** Bogenlänge der Verletzung oder -1. `support`: unter der Fahrbahn befestigt. */
  hit(x: number, y: number, z: number, support: boolean, margin: number): number {
    const cell = this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!cell || y < cell.y0 || y > cell.y1) return -1;
    for (const i of cell.frames) {
      const f = this.frames[i]!;
      const dx = x - f.pos.x; const dy = y - f.pos.y; const dz = z - f.pos.z;
      if (Math.abs(dx * f.tangent.x + dy * f.tangent.y + dz * f.tangent.z) > HALF) continue;
      const lx = dx * f.right.x + dy * f.right.y + dz * f.right.z;
      const ly = dx * f.up.x + dy * f.up.y + dz * f.up.z;
      let u = lx; let h = ly;
      if (Math.abs(f.curl) > 1e-3) {
        const r = f.width / f.curl; const sg = Math.sign(r);
        u = r * Math.atan2(lx * sg, (r - ly) * sg);
        h = r - sg * Math.hypot(lx, r - ly);
      }
      const side = f.width / 2 + SIDE_MARGIN + margin;
      if (Math.abs(u) < side && h < this.above[i]! + margin && h > (support ? -0.8 : -BELOW - margin)) return f.s;
    }
    return -1;
  }

  /**
   * Tiefster Punkt des Fahrkorridors über einem gedrehten Rechteck, oberhalb von y0. Infinity = frei.
   * (rx, rz) ist die Richtung der halben Breite hx, siehe Batch.stand().
   */
  lowest(x: number, z: number, rx: number, rz: number, hx: number, hz: number, y0: number, margin = 4): number {
    const ex = Math.abs(rx) * hx + Math.abs(rz) * hz + margin; const ez = Math.abs(rz) * hx + Math.abs(rx) * hz + margin;
    let low = Infinity;
    for (let ix = Math.floor((x - ex) / CELL); ix <= Math.floor((x + ex) / CELL); ix++) {
      for (let iz = Math.floor((z - ez) / CELL); iz <= Math.floor((z + ez) / CELL); iz++) {
        const cell = this.cells.get(key(ix, iz));
        if (!cell || cell.y0 > low || cell.y1 < y0) continue;
        for (const i of cell.frames) {
          const c = this.cloud[i]!;
          for (let k = 0; k < c.length; k += 3) {
            const y = c[k + 1]!;
            if (y >= low || y < y0) continue;
            const dx = c[k]! - x; const dz = c[k + 2]! - z;
            if (Math.abs(dx * rx + dz * rz) < hx + margin && Math.abs(dz * rx - dx * rz) < hz + margin) low = y;
          }
        }
      }
    }
    return low;
  }

  private triHit(
    ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number,
    support: boolean, margin: number,
  ): number {
    let any = false;
    const y0 = Math.min(ay, by, cy); const y1 = Math.max(ay, by, cy);
    const i1 = Math.floor(Math.max(ax, bx, cx) / CELL); const k1 = Math.floor(Math.max(az, bz, cz) / CELL);
    for (let i = Math.floor(Math.min(ax, bx, cx) / CELL); i <= i1 && !any; i++) {
      for (let k = Math.floor(Math.min(az, bz, cz) / CELL); k <= k1; k++) {
        const cell = this.cells.get(key(i, k));
        if (cell && y1 >= cell.y0 && y0 <= cell.y1) { any = true; break; }
      }
    }
    if (!any) return -1;
    const l = Math.max(Math.hypot(bx - ax, by - ay, bz - az), Math.hypot(cx - ax, cy - ay, cz - az), Math.hypot(cx - bx, cy - by, cz - bz));
    if (l > 90) {
      // Große Dreiecke erst teilen, damit die Zellenprüfung wieder greift.
      const px = (ax + bx) / 2; const py = (ay + by) / 2; const pz = (az + bz) / 2;
      const qx = (bx + cx) / 2; const qy = (by + cy) / 2; const qz = (bz + cz) / 2;
      const rx = (ax + cx) / 2; const ry = (ay + cy) / 2; const rz = (az + cz) / 2;
      const t = [
        this.triHit(ax, ay, az, px, py, pz, rx, ry, rz, support, margin),
        this.triHit(px, py, pz, bx, by, bz, qx, qy, qz, support, margin),
        this.triHit(rx, ry, rz, qx, qy, qz, cx, cy, cz, support, margin),
        this.triHit(px, py, pz, qx, qy, qz, rx, ry, rz, support, margin),
      ];
      return Math.max(...t);
    }
    const n = Math.max(1, Math.ceil(l / 4));
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= n - i; j++) {
        const u = i / n; const v = j / n; const w = 1 - u - v;
        const s = this.hit(ax * w + bx * u + cx * v, ay * w + by * u + cy * v, az * w + bz * u + cz * v, support, margin);
        if (s >= 0) return s;
      }
    }
    return -1;
  }

  /** Verletzt irgendein Dreieck seit `from` den Korridor? */
  batchHit(b: Batch, from: Mark, margin = 0.4): number {
    const p = b.pos;
    for (let i = from.i; i < b.iCount; i += 3) {
      const a = b.index[i]! * 3; const c = b.index[i + 1]! * 3; const d = b.index[i + 2]! * 3;
      const s = this.triHit(p[a]!, p[a + 1]!, p[a + 2]!, p[c]!, p[c + 1]!, p[c + 2]!, p[d]!, p[d + 1]!, p[d + 2]!,
        b.fx[b.index[i]! * 4 + 3] === SUPPORT, margin);
      if (s >= 0) return s;
    }
    return -1;
  }

  /** Baut ein Teil und nimmt es zurück, falls es in den Korridor ragt. */
  attempt(b: Batch, build: () => void): boolean {
    const m = b.mark();
    build();
    if (this.batchHit(b, m) < 0) return true;
    b.rollback(m);
    return false;
  }

  /** Vollständige Prüfung aller fertigen Netze, nur für die Entwicklerseite. */
  verify(root: Object3D): string[] {
    const out: string[] = [];
    const m = new Matrix4();
    const v = [new Vector3(), new Vector3(), new Vector3()] as const;
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!(o instanceof Mesh) || o.userData.solid !== true) return;
      const pos = o.geometry.getAttribute('position');
      const mat = o.geometry.getAttribute('aFx');
      const idx = o.geometry.getIndex()!;
      const count = o instanceof InstancedMesh ? o.count : 1;
      for (let n = 0; n < count; n++) {
        if (o instanceof InstancedMesh) { o.getMatrixAt(n, m); m.premultiply(o.matrixWorld); } else m.copy(o.matrixWorld);
        for (let i = 0; i < idx.count; i += 3) {
          for (let k = 0; k < 3; k++) v[k as 0].fromBufferAttribute(pos, idx.getX(i + k)).applyMatrix4(m);
          const s = this.triHit(v[0].x, v[0].y, v[0].z, v[1].x, v[1].y, v[1].z, v[2].x, v[2].y, v[2].z,
            !!mat && o.name !== 'hologramme' && mat.getW(idx.getX(i)) === SUPPORT, 0);
          if (s >= 0) {
            out.push(`${o.name}[${n}] bei s=${s.toFixed(0)} (${v[0].toArray().map((x) => x.toFixed(0)).join(', ')})`);
            break;
          }
        }
      }
    });
    return out;
  }

  /** Lichtspuren dürfen ebenfalls nicht durch den Korridor laufen. */
  verifyPaths(streaks: Streaks): string[] {
    const out: string[] = [];
    for (const [a, b] of streaks.paths()) {
      const n = Math.max(1, Math.ceil(a.distanceTo(b) / 4));
      for (let i = 0; i <= n; i++) {
        const k = i / n;
        const s = this.hit(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k, false, 0);
        if (s >= 0) { out.push(`Lichtspur bei s=${s.toFixed(0)}`); break; }
      }
    }
    return out;
  }
}
