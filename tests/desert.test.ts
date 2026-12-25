import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3, type BufferGeometry } from 'three';
import { buildBodies, solidAt } from '../src/worlds/mirage/environment';
import { CITY, Dunes } from '../src/worlds/mirage/desert/dunes';
import { DAY, SUN } from '../src/worlds/mirage/desert/air';
import { sandTiles } from '../src/worlds/mirage/desert/ground';
import { hoopSpots, type Post } from '../src/worlds/mirage/desert/structures';
import { groundShade, shadeAt } from '../src/worlds/shared/sunmap';
import { TOWERS } from '../src/worlds/mirage/desert/towers';
import { MARKS, mirageMeridian } from '../src/worlds/mirage/layout';
import { isTube, Track, type TrackFrame } from '../src/track/track';

/** Alle Dreiecke in der Nähe der Fahrbahn, nach Kacheln sortiert. Prüft die fertige Geometrie, nicht die Absicht der Bauteile. */
class Triangles {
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

const track = new Track(mirageMeridian); const at = (name: keyof typeof MARKS): number => track.sAtT(MARKS[name]);
const STEP = 5; let frames: TrackFrame[]; let dunes: Dunes; let posts: Post[]; let built: Triangles; let sand: Triangles; let tiles: BufferGeometry[]; let sandCount = 0;
beforeAll(() => {
  dunes = new Dunes(track); const n = Math.floor(track.length / STEP); frames = Array.from({ length: n }, (_, i) => track.frameAt((i / n) * track.length));
  const close = new Set<number>(); for (const f of frames) for (let i = -2; i <= 2; i++) for (let k = -2; k <= 2; k++) close.add((Math.floor(f.pos.x / 32) + i + 512) * 1024 + Math.floor(f.pos.z / 32) + k + 512);
  const near = (x: number, z: number, r: number): boolean => r > 16 || close.has((Math.floor(x / 32) + 512) * 1024 + Math.floor(z / 32) + 512);
  const b = buildBodies(track, dunes); posts = b.posts; built = new Triangles([b.city, b.rings, b.under].map((q) => q.geometry()), near);
  tiles = sandTiles(track, dunes); sandCount = tiles.reduce((n0, g) => n0 + g.attributes.position!.count, 0); sand = new Triangles(tiles, near);
}, 30000);

/** Stellen, an denen auf den Bahnen der Gleiter und der Kamera etwas im Weg ist. Die Kamera schwebt höchstens sechs Meter über der Fahrbahn. */
function blocked(mesh: Triangles, heights: readonly number[], beyond: number): string[] {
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

describe('Wüste', () => {
  it('hält Türme, Stützen, Ringe und Bögen von Gleitern und Kamera fern', () => {
    expect(built.count).toBeGreaterThan(10000);
    expect(blocked(built, [0.3, 2, 4, 6], 2.5)).toEqual([]);
  });

  it('hält den Sand von der Fahrbahn fern, auch darunter', () => {
    expect(blocked(sand, [0.3, 3, 6], 2.5)).toEqual([]);
    // Die Unterseite der Fahrbahn liegt frei, die der Röhre auch
    const buried = frames.filter((f) => !isTube(f) && f.up.y > 0.5 && [-1, 0, 1].some((k) => { const p = f.pos.clone().addScaledVector(f.right, k * (f.width / 2)).addScaledVector(f.up, -2.5); return p.y < dunes.height(p.x, p.z); }));
    expect(buried.map((f) => f.pos.toArray().map(Math.round).join(','))).toEqual([]);
  });

  it('stellt jede Stütze unter die eigene Fahrbahn und in den Sand', () => {
    expect(posts.length).toBeGreaterThan(50);
    for (const [x, z, r, top] of posts) {
      expect(top).toBeGreaterThan(dunes.height(x, z));
      // Nirgends geht eine Stütze durch eine andere, tiefere Fahrbahn
      const through = frames.filter((f) => Math.hypot(f.pos.x - x, f.pos.z - z) < f.width / 2 + r && f.pos.y < top - 8); expect(through.length, `Stütze ${x.toFixed(0)},${z.toFixed(0)}`).toBe(0);
    }
    expect(posts.some(([x, z]) => TOWERS.some((t) => t.r > 0 && Math.hypot(x - t.x, z - t.z) < t.r * 1.34 + 6))).toBe(false);
  });

  it('lässt keine langen Stücke der Fahrbahn ohne Halt', () => {
    // Die Röhre halten Ringe, den Looping Bögen, alles andere Stützen
    const rings = hoopSpots(track); for (const s of rings) expect(isTube(track.frameAt(s))).toBe(true);
    let gap = 0; let worst = 0; let where = 0;
    frames.forEach((f, i) => { const s = (i / frames.length) * track.length; const held = rings.some((r) => Math.abs(r - s) < 14) || (s > at('loopIn') - 120 && s < at('loopOut') + 120) || posts.some(([x, z]) => Math.hypot(f.pos.x - x, f.pos.z - z) < 14); gap = held ? 0 : gap + STEP; if (gap > worst) { worst = gap; where = s; } });
    expect(worst, `bei s=${where.toFixed(0)}`).toBeLessThan(260);
  });

  it('baut nur beim Start hoch, der Rest ist Sand', () => {
    for (const t of TOWERS) expect(Math.hypot(t.x - CITY.x, t.z - CITY.z), t.name).toBeLessThan(1000);
    const far = frames.filter((f) => Math.min(...TOWERS.map((t) => Math.hypot(f.pos.x - t.x, f.pos.z - t.z))) > 700).length; expect(far / frames.length).toBeGreaterThan(0.5);
  });

  it('meldet Sand, Türme und Stützen als fest, die Fahrbahn nicht', () => {
    for (const f of frames) for (const h of [0.5, 4]) { const p = track.surface(f, 0, h).pos; expect(solidAt(p, dunes, posts)).toBe(false); }
    const [x, z, , top] = posts[10]!; expect(solidAt({ x, y: top - 4, z }, dunes, posts)).toBe(true); expect(solidAt({ x, y: dunes.height(x, z) - 1, z }, dunes, [])).toBe(true);
    for (const t of TOWERS) if (t.r) expect(solidAt({ x: t.x, y: dunes.height(t.x, t.z) + 40, z: t.z }, dunes, []), t.name).toBe(true);
  });

  it('hat nirgends einen Absatz im Sand, nur die Kämme sind Kanten', () => {
    let worst = 0;
    for (let i = 0; i < 40000; i++) { const x = -2500 + ((i * 0.618034) % 1) * 5000; const z = -2000 + ((i * 0.754878) % 1) * 6500; const a = (i * 2.4) % 6.283; worst = Math.max(worst, Math.abs(dunes.height(x + Math.cos(a) * 0.5, z + Math.sin(a) * 0.5) - dunes.height(x, z)) / 0.5); }
    expect(worst).toBeLessThan(1.6);
  });

  it('wirft Dünenschatten dorthin, wo ein Strahl zur Sonne auf Sand trifft', () => {
    const top = groundShade(dunes, DAY); const flat = Math.hypot(SUN.x, SUN.z); let same = 0; let count = 0; let dark = 0;
    for (let i = 0; i < 3000; i++) {
      const x = -1700 + ((i * 0.618034) % 1) * 3100; const z = -1200 + ((i * 0.754878) % 1) * 4900; const y = dunes.height(x, z); const over = y - shadeAt(DAY, top, x, z); if (Math.abs(over) < 1.5) continue;
      let free = true; for (let t = 6; t < 900 && free; t += 4) free = y + (SUN.y / flat) * t > dunes.height(x + (SUN.x / flat) * t, z + (SUN.z / flat) * t); count++; if (free === over > 0) same++; if (!free) dark++;
    }
    expect(count).toBeGreaterThan(2000); expect(dark / count).toBeGreaterThan(0.1); expect(dark / count).toBeLessThan(0.6); expect(same / count).toBeGreaterThan(0.985);
  });

  it('bleibt auch für Smartphones klein genug', () => {
    expect(sandCount).toBeLessThan(360000); expect(tiles.length).toBeLessThan(300); expect(built.count).toBeLessThan(60000);
  });
});
