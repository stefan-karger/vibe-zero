import { Vector3, type BufferGeometry } from 'three';
import { isTube, type Track, type TrackFrame } from '../src/track/track';

/** Alle Dreiecke in der Nähe der Fahrbahn, nach Kacheln sortiert. Prüft die fertige Geometrie, nicht die Absicht der Bauteile. */
export class Triangles {
  private readonly cells = new Map<number, number[]>(); private readonly p: number[] = []; count = 0;
  constructor(shapes: readonly BufferGeometry[], near: (x: number, z: number, r: number) => boolean) {
    for (const g of shapes) {
      const index = g.index!.array; const pos = g.attributes.position!.array; this.count += index.length / 3;
      for (let i = 0; i < index.length; i += 3) {
        let x0 = Infinity; let x1 = -Infinity; let z0 = Infinity; let z1 = -Infinity;
        for (let k = 0; k < 3; k++) { const v = index[i + k]! * 3; x0 = Math.min(x0, pos[v]!); x1 = Math.max(x1, pos[v]!); z0 = Math.min(z0, pos[v + 2]!); z1 = Math.max(z1, pos[v + 2]!); }
        if (!near((x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2)) continue;
        const at = this.p.length; for (let k = 0; k < 3; k++) { const v = index[i + k]! * 3; this.p.push(pos[v]!, pos[v + 1]!, pos[v + 2]!); }
        for (let a = Math.floor(x0 / 32); a <= Math.floor(x1 / 32); a++) for (let c = Math.floor(z0 / 32); c <= Math.floor(z1 / 32); c++) { const key = (a + 512) * 1024 + c + 512; const l = this.cells.get(key); if (l) l.push(at); else this.cells.set(key, [at]); }
      }
    }
  }
  /** Trifft die Strecke von a nach b ein Dreieck? */
  hits(a: Vector3, b: Vector3): boolean {
    const p = this.p; const dx = b.x - a.x; const dy = b.y - a.y; const dz = b.z - a.z;
    for (let i = Math.floor(Math.min(a.x, b.x) / 32); i <= Math.floor(Math.max(a.x, b.x) / 32); i++) for (let k = Math.floor(Math.min(a.z, b.z) / 32); k <= Math.floor(Math.max(a.z, b.z) / 32); k++) for (const t of this.cells.get((i + 512) * 1024 + k + 512) ?? []) {
      const ex = p[t + 3]! - p[t]!; const ey = p[t + 4]! - p[t + 1]!; const ez = p[t + 5]! - p[t + 2]!; const fx = p[t + 6]! - p[t]!; const fy = p[t + 7]! - p[t + 1]!; const fz = p[t + 8]! - p[t + 2]!;
      const hx = dy * fz - dz * fy; const hy = dz * fx - dx * fz; const hz = dx * fy - dy * fx; const g = ex * hx + ey * hy + ez * hz; if (Math.abs(g) < 1e-9) continue;
      const sx = a.x - p[t]!; const sy = a.y - p[t + 1]!; const sz = a.z - p[t + 2]!; const u = (sx * hx + sy * hy + sz * hz) / g; if (u < 0 || u > 1) continue;
      const qx = sy * ez - sz * ey; const qy = sz * ex - sx * ez; const qz = sx * ey - sy * ex; const v = (dx * qx + dy * qy + dz * qz) / g; if (v < 0 || u + v > 1) continue;
      const w = (fx * qx + fy * qy + fz * qz) / g; if (w >= 0 && w <= 1) return true;
    }
    return false;
  }
}

/** Sagt, ob etwas mit Mitte x, z und Radius r der Fahrbahn nahe kommt. Große Teile zählen immer. */
export function nearRoad(frames: readonly TrackFrame[]): (x: number, z: number, r: number) => boolean {
  const close = new Set<number>(); for (const f of frames) for (let i = -2; i <= 2; i++) for (let k = -2; k <= 2; k++) close.add((Math.floor(f.pos.x / 32) + i + 512) * 1024 + Math.floor(f.pos.z / 32) + k + 512);
  return (x, z, r) => r > 16 || close.has((Math.floor(x / 32) + 512) * 1024 + Math.floor(z / 32) + 512);
}

/** Stellen, an denen auf den Bahnen der Gleiter und der Kamera etwas im Weg ist. Die Kamera schwebt höchstens sechs Meter über der Fahrbahn. */
export function blocked(track: Track, frames: readonly TrackFrame[], mesh: Triangles, heights: readonly number[], beyond: number): string[] {
  const bad: string[] = []; const a = new Vector3(); const b = new Vector3(); const L = track.length;
  frames.forEach((f, i) => {
    const g = frames[(i + 1) % frames.length]!; const tube = isTube(f) && isTube(g); const lanes = Math.ceil((f.width + (tube ? 0 : 2 * beyond)) / 2.5);
    for (let k = 0; k <= lanes; k++) for (const h of heights) {
      const share = (k / lanes) * 2 - 1; const u = (q: TrackFrame): number => share * (q.width / 2 + (tube ? 0 : beyond));
      a.copy(track.surface(f, u(f), h).pos); b.copy(track.surface(g, u(g), h).pos); if (mesh.hits(a, b)) bad.push(`s=${((i / frames.length) * L).toFixed(0)} u=${u(f).toFixed(0)} h=${h}`);
    }
  });
  return bad;
}
