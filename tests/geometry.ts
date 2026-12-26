import { Vector3, type BufferGeometry } from 'three';
import { isTube, type Track, type TrackFrame } from '../src/track/track';
import { Body } from '../src/worlds/shared/body';
import type { Ground } from '../src/worlds/shared/sunmap';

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

interface Part { name: string; min: Vector3; max: Vector3; dots: Vector3[]; hulls: { n: Vector3; d: number }[][]; grounded: boolean }

const holds = (q: Part, p: Vector3, gap: number): boolean => p.x > q.min.x - gap && p.x < q.max.x + gap && p.y > q.min.y - gap && p.y < q.max.y + gap && p.z > q.min.z - gap && p.z < q.max.z + gap && q.hulls.some((h) => h.every(({ n, d }) => n.dot(p) < d + gap));

/** Sammelt jeden Aufruf als eigenes Teil und findet, was nirgends anliegt. Zwei Teile hängen zusammen, wenn eine Kante des einen im anderen steckt oder höchstens `gap` davor endet. */
export class Parts extends Body {
  readonly parts: Part[] = [];
  readonly pipes: { path: readonly Vector3[]; r: number }[] = [];
  private readonly land: Ground;
  constructor(land: Ground) { super(); this.land = land; }

  override pipe(...args: Parameters<Body['pipe']>): this { this.pipes.push({ path: args[0], r: args[1](0) }); return super.pipe(...args); }

  override skin(...args: Parameters<Body['skin']>): this {
    const rings = args[0]; const all = rings.flat(); const min = all[0]!.clone(); const max = all[0]!.clone(); for (const p of all) { min.min(p); max.max(p); }
    const dots: Vector3[] = []; const line = (a: Vector3, b: Vector3): void => { const n = Math.ceil(a.distanceTo(b) / 0.8); for (let i = 0; i <= n; i++) dots.push(a.clone().lerp(b, i / Math.max(1, n))); };
    const hulls: Part['hulls'] = [];
    for (const [i, r] of rings.entries()) {
      for (const [k, p] of r.entries()) line(p, r[(k + 1) % r.length]!); const next = rings[i + 1]; if (!next) break; r.forEach((p, k) => line(p, next[k]!));
      // Ein Abschnitt zwischen zwei Ringen, von Ebenen begrenzt, die nach außen zeigen
      const mid = [...r, ...next].reduce((s, p) => s.add(p), new Vector3()).divideScalar(r.length * 2); const planes: { n: Vector3; d: number }[] = [];
      const plane = (a: Vector3, b: Vector3, c: Vector3): void => { const n = b.clone().sub(a).cross(c.clone().sub(a)); if (n.lengthSq() < 1e-8) return; n.normalize(); let d = n.dot(a); if (n.dot(mid) > d) { n.negate(); d = -d; } planes.push({ n, d }); };
      r.forEach((p, k) => { const q = (k + 1) % r.length; plane(p, r[q]!, next[k]!); plane(next[q]!, next[k]!, r[q]!); }); if (r.length > 2) { plane(r[0]!, r[1]!, r[2]!); plane(next[0]!, next[1]!, next[2]!); }
      hulls.push(planes);
    }
    this.parts.push({ name: `${all[0]!.x.toFixed(0)},${all[0]!.y.toFixed(0)},${all[0]!.z.toFixed(0)}`, min, max, dots, hulls, grounded: all.some((p) => p.y < this.land.height(p.x, p.z)) });
    return super.skin(...args);
  }

  /** Das längste Stück eines Rohrs, unter dem nichts liegt, was es trägt. */
  span(): number {
    let most = 0;
    for (const { path, r } of this.pipes) { let free = 0; for (let i = 1; i < path.length; i++) { const long = path[i]!.distanceTo(path[i - 1]!); const n = Math.ceil(long); for (let k = 0; k < n; k++) {
      const p = path[i - 1]!.clone().lerp(path[i]!, k / n); p.y -= r + 0.2; free = this.parts.some((q) => holds(q, p, 0)) ? 0 : free + long / n; most = Math.max(most, free); } } }
    return most;
  }

  /** Teile, die über keine Berührung mit dem Boden verbunden sind. */
  floating(gap = 0.05): string[] {
    const { parts } = this; const held = new Set(parts.filter((p) => p.grounded)); const queue = [...held]; const near = (a: Part, b: Part): boolean => a.min.x < b.max.x + gap && b.min.x < a.max.x + gap && a.min.y < b.max.y + gap && b.min.y < a.max.y + gap && a.min.z < b.max.z + gap && b.min.z < a.max.z + gap;
    const inside = (a: Part, b: Part): boolean => a.dots.some((p) => holds(b, p, gap));
    while (queue.length) { const a = queue.pop()!; for (const b of parts) if (!held.has(b) && near(a, b) && (inside(a, b) || inside(b, a))) { held.add(b); queue.push(b); } }
    return parts.filter((p) => !held.has(p)).map((p) => p.name);
  }
}
