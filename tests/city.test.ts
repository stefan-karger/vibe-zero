import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import type { Batch } from '../src/render/env/batch';
import { buildCity } from '../src/render/env/build';
import type { City } from '../src/render/env/kit';
import { AIR, AIRY } from '../src/render/env/solids';
import { saltglassBarrage } from '../src/track/layout';
import { Track } from '../src/track/track';

/** Alle Dreiecke der Baumassen, nach Kacheln sortiert. Prüft die fertige Geometrie, nicht die Absicht der Bauteile. */
class Mesh {
  private readonly cells = new Map<number, number[]>();
  private readonly p: number[] = [];
  constructor(batches: Iterable<Batch>) {
    for (const b of batches) for (let i = 0; i < b.iCount; i += 3) {
      const at = this.p.length; let x0 = Infinity; let x1 = -Infinity; let z0 = Infinity; let z1 = -Infinity;
      for (let k = 0; k < 3; k++) { const v = b.index[i + k]! * 3; const x = b.pos[v]!; const z = b.pos[v + 2]!; this.p.push(x, b.pos[v + 1]!, z); x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      for (let a = Math.floor(x0 / 32); a <= Math.floor(x1 / 32); a++) for (let c = Math.floor(z0 / 32); c <= Math.floor(z1 / 32); c++) { const key = (a + 512) * 1024 + c + 512; const l = this.cells.get(key); if (l) l.push(at); else this.cells.set(key, [at]); }
    }
  }
  /** Trifft die Strecke von a nach b ein Dreieck? */
  hits(a: Vector3, b: Vector3): boolean {
    const d = b.clone().sub(a); const e = new Vector3(); const f = new Vector3(); const h = new Vector3(); const s = new Vector3(); const q = new Vector3(); const p = this.p;
    for (let i = Math.floor(Math.min(a.x, b.x) / 32); i <= Math.floor(Math.max(a.x, b.x) / 32); i++) for (let k = Math.floor(Math.min(a.z, b.z) / 32); k <= Math.floor(Math.max(a.z, b.z) / 32); k++) for (const t of this.cells.get((i + 512) * 1024 + k + 512) ?? []) {
      e.set(p[t + 3]! - p[t]!, p[t + 4]! - p[t + 1]!, p[t + 5]! - p[t + 2]!); f.set(p[t + 6]! - p[t]!, p[t + 7]! - p[t + 1]!, p[t + 8]! - p[t + 2]!);
      h.crossVectors(d, f); const g = e.dot(h); if (Math.abs(g) < 1e-9) continue;
      s.set(a.x - p[t]!, a.y - p[t + 1]!, a.z - p[t + 2]!); const u = s.dot(h) / g; if (u < 0 || u > 1) continue;
      q.crossVectors(s, e); const v = d.dot(q) / g; if (v < 0 || u + v > 1) continue;
      const w = f.dot(q) / g; if (w >= 0 && w <= 1) return true;
    }
    return false;
  }
}

const track = new Track(saltglassBarrage); let city: City; let mesh: Mesh; let walls: Mesh;
beforeAll(() => {
  city = buildCity(track); const { mass, fine } = city.batches();
  mesh = new Mesh([...mass, ...fine]); walls = new Mesh(mass);
});
const spot = (p: Vector3): string => `${p.toArray().map((x) => x.toFixed(0)).join(',')} bei s=${city.nearest(p.x, p.z).s}`;

describe('Stadt', () => {
  it('lässt den Fahrkorridor frei', () => {
    const { mass, fine } = city.batches(); expect([...mass, ...fine].filter((b) => city.corridor.batchHit(b, { v: 0, i: 0 }, 0) >= 0).length).toBe(0);
  });

  it('stellt jeden Dachaufbau auf ein Dach', () => {
    expect(city.feet.length).toBeGreaterThan(1000);
    const bad = city.feet.filter((p) => !walls.hits(p.clone().setY(p.y + 0.4), p.clone().setY(p.y - 0.4)));
    expect(bad.map(spot)).toEqual([]);
  });

  it('verankert Straßen, Stege, Kabel und Schilder in einer Wand', () => {
    for (const what of ['Straße', 'Steg', 'Rohr', 'Kabel', 'Schild']) expect(city.anchors.some((a) => a.what === what), what).toBe(true);
    const bad = city.anchors.filter(({ a, b }) => !mesh.hits(a, b));
    expect(bad.map((q) => `${q.what} ${spot(q.b)}`)).toEqual([]);
  });

  it('lässt Pfeiler, Bahnen, Schilder, Bögen und Türme einander nicht durchdringen', () => {
    expect(city.solids.list.length).toBeGreaterThan(5000);
    expect(city.solids.clashes().map(([a, b]) => `${a.kind} und ${b.kind} bei s=${city.nearest(a.x, a.z).s}`)).toEqual([]);
  });

  it('hält Fahrbahnen, Schienen, Schilder und Masten sichtbar auseinander', () => {
    // Etwas weniger als beim Bauen verlangt, damit Rundung nicht zählt
    const bad = city.solids.list.filter((q) => AIRY[q.kind] && city.solids.near(q, AIR - 1, AIRY[q.kind]!));
    expect(bad.map((q) => `${q.kind} bei s=${city.nearest(q.x, q.z).s}`)).toEqual([]);
  });

  it('findet für fast alle Hochstraßen einen Platz', () => { expect(city.missed.length, city.missed.join(', ')).toBeLessThanOrEqual(2); });

  it('hängt keine Spanten in die Sprunglücke', () => {
    // Näher als 40 m an der Lücke, sonst träfe es auch Spanten der Gegenrichtung
    const bad = city.solids.list.filter((q) => { if (q.kind !== 'spant') return false; const n = city.nearest(q.x, q.z); return n.d < 40 && city.corridor.inGap(n.s, -10); });
    expect(bad.length).toBe(0);
  });
});
