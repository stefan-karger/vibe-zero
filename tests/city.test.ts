import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import type { Batch } from '../src/render/env/batch';
import { buildCity } from '../src/render/env/build';
import type { City } from '../src/render/env/kit';
import type { Road } from '../src/render/env/roads';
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

  it('verankert Bahnen, Stege, Kabel und Schilder in einer Wand', () => {
    for (const what of ['Bahn', 'Steg', 'Rohr', 'Kabel', 'Schild']) expect(city.anchors.some((a) => a.what === what), what).toBe(true);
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


  it('hängt keine Spanten in die Sprunglücke', () => {
    // Näher als 40 m an der Lücke, sonst träfe es auch Spanten der Gegenrichtung
    const bad = city.solids.list.filter((q) => { if (q.kind !== 'spant') return false; const n = city.nearest(q.x, q.z); return n.d < 40 && city.corridor.inGap(n.s, -10); });
    expect(bad.length).toBe(0);
  });
});

describe('Straßennetz', () => {
  const flat = (a: Vector3, b: Vector3): Vector3 => b.clone().sub(a).setY(0).normalize();
  /** Kleinster Abstand zur Strecke in der Ebene. */
  const away = (p: Vector3): number => { let d = Infinity; for (let s = 0; s < track.length; s += 10) { const q = track.frameAt(s).pos; d = Math.min(d, Math.hypot(q.x - p.x, q.z - p.z)); } return d; };
  /** Schnittpunkte zweier Straßen im Grundriss, mit den Höhen beider Fahrbahnen. */
  const crossings = (a: Road, b: Road): { p: Vector3; dy: number }[] => {
    const out: { p: Vector3; dy: number }[] = []; const same = a === b; const n = a.secs.length - 1;
    for (let i = 0; i < n; i++) for (let k = same ? i + 2 : 0; k + 1 < b.secs.length; k++) {
      if (same && i === 0 && k === n - 1) continue;
      const p = a.secs[i]!.p; const p1 = a.secs[i + 1]!.p; const q = b.secs[k]!.p; const q1 = b.secs[k + 1]!.p;
      const c = (p1.x - p.x) * (q1.z - q.z) - (p1.z - p.z) * (q1.x - q.x); if (Math.abs(c) < 1e-9) continue;
      const u = ((q.x - p.x) * (q1.z - q.z) - (q.z - p.z) * (q1.x - q.x)) / c; const v = ((q.x - p.x) * (p1.z - p.z) - (q.z - p.z) * (p1.x - p.x)) / c; if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      const at = p.clone().lerp(p1, u); out.push({ p: at, dy: Math.abs(at.y - (q.y + (q1.y - q.y) * v)) });
    }
    return out;
  };

  it('besteht aus einem Ring, einer oder zwei Autobahnen und ein bis zwei Anschlüssen', () => {
    const n = (kind: Road['kind']): number => city.roads.filter((r) => r.kind === kind).length;
    expect(n('ring')).toBe(1); expect(n('autobahn')).toBeGreaterThanOrEqual(1); expect(n('autobahn')).toBeLessThanOrEqual(2); expect(n('rampe')).toBeGreaterThanOrEqual(1); expect(n('rampe')).toBeLessThanOrEqual(2);
    // Jede gebaute Fahrbahn steht im Verzeichnis, sonst prüften die Tests hier nur einen Teil
    expect(city.solids.list.filter((q) => q.kind === 'bahn').length).toBe(city.roads.reduce((a, r) => a + r.secs.length - 1, 0));
  });

  it('schließt den Stadtring ohne Lücke und ohne Knick', () => {
    const { secs, closed } = city.roads.find((r) => r.kind === 'ring')!; const n = secs.length - 1; expect(closed).toBe(true);
    for (const k of ['p', 'l', 'r'] as const) expect(secs[0]![k].distanceTo(secs[n]![k])).toBeLessThan(0.01);
    for (let i = 0; i < n; i++) { const a = secs[i]!.p; const b = secs[i + 1]!.p; const c = secs[i + 1 === n ? 1 : i + 2]!.p; expect(a.distanceTo(b)).toBeLessThan(30); expect(flat(a, b).dot(flat(b, c))).toBeGreaterThan(0.97); }
  });

  it('lässt keine Straße im Blickfeld enden: jedes Ende schließt an oder liegt im Dunst', () => {
    const bad: string[] = [];
    for (const r of city.roads) { if (r.closed) continue;
      for (const end of [0, 1] as const) {
        const i = end ? r.secs.length - 1 : 0; const p = r.secs[i]!.p; const t = flat(p, r.secs[end ? i - 1 : 1]!.p); const join = r.joins?.[end];
        if (!join) { const d = away(p); if (d < 1600) bad.push(`${r.name} endet ${d.toFixed(0)} m neben der Strecke`); continue; }
        // Der Anschluss beginnt mit Breite null auf der Kante der anderen Straße und läuft in deren Richtung
        const main = city.roads.find((q) => q.name === join.road)!; let near = Infinity; let dir = 0;
        main.secs.forEach((q, k) => { const d = Math.min(q.l.distanceTo(p), q.r.distanceTo(p)); if (d < near) { near = d; const e = main.secs[Math.min(main.secs.length - 1, k + 1)]!.p; const a = main.secs[Math.max(0, k - 1)]!.p; dir = Math.abs(flat(a, e).dot(t)); } });
        if (near > 0.05 || dir < 0.99) bad.push(`${r.name} trifft ${join.road} nicht: ${near.toFixed(2)} m, Richtung ${dir.toFixed(3)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('führt Rampen ohne Stufe und ohne Spalt an die Straße', () => {
    const bad: string[] = [];
    for (const r of city.roads) for (let i = 0; i + 1 < r.secs.length; i++) for (const [open, side] of [[r.openL, 'l'], [r.openR, 'r']] as const) {
      if (!open[i] || r.kind !== 'rampe') continue;
      // Wo die Brüstung fehlt, teilen beide Fahrbahnen dieselben Kantenpunkte
      for (const q of [r.secs[i]![side], r.secs[i + 1]![side]]) if (!city.roads.some((m) => m !== r && m.secs.some((e) => e.l.distanceTo(q) < 0.01 || e.r.distanceTo(q) < 0.01))) bad.push(`${r.name} Abschnitt ${i}`);
    }
    expect(bad).toEqual([]);
    // Und umgekehrt: gleich viele offene Abschnitte an Straßen und Rampen
    const count = (l: Road[]): number => l.reduce((a, r) => a + [...r.openL, ...r.openR].filter(Boolean).length, 0); const ramps = city.roads.filter((r) => r.kind === 'rampe');
    expect(count(ramps)).toBeGreaterThan(0); expect(count(city.roads.filter((r) => r.kind !== 'rampe'))).toBe(count(ramps));
  });

  it('führt keine Straße durch ein Gebäude, einen Pfeiler oder eine andere Straße', () => {
    expect(city.missed).toEqual([]);
    // Strahlen längs durch den Raum über und unter der Fahrbahn, gegen die fertigen Dreiecke
    const { mass, fine } = city.batches(); const all = new Mesh([...mass, ...fine, city.horizon]); const bad: string[] = [];
    for (const r of city.roads) for (let i = 0; i + 1 < r.secs.length; i++) {
      const a = r.secs[i]!; const e = r.secs[i + 1]!; if (Math.min(a.l.distanceTo(a.r), e.l.distanceTo(e.r)) < 3) continue;
      const at = (s: typeof a, q: number, y: number): Vector3 => { const p = s.p.clone().lerp(q < 0 ? s.l : s.r, Math.abs(q)); p.y += y; return p; };
      // Knapp vor den Querschnitten enden: dort stehen an den Anschlüssen die eigenen Stirnplatten
      const clear = (q: number, y: number): boolean => { const p = at(a, q, y); const o = at(e, q, y); return !all.hits(p.clone().lerp(o, 0.01), p.clone().lerp(o, 0.99)); };
      if ([-0.8, -0.4, 0, 0.4, 0.8].some((q) => [-0.7, 0.6, 2.4, 5].some((y) => !clear(q, y)))) bad.push(`${r.name} ${spot(a.p)}`);
    }
    expect(bad).toEqual([]);
  });

  it('hält kreuzende Straßen mindestens 10 m auseinander', () => {
    const bad: string[] = [];
    city.roads.forEach((a, i) => { for (const b of city.roads.slice(i)) for (const { p, dy } of crossings(a, b)) if (dy < 10) bad.push(`${a.name} und ${b.name}: ${dy.toFixed(1)} m bei ${spot(p)}`); });
    expect(bad).toEqual([]);
  });

  it('quert die Strecke höchstens sechsmal, quer statt schleifend und nie kurz hintereinander', () => {
    const line: Road = { name: 'Strecke', kind: 'tief', closed: true, openL: [], openR: [], secs: Array.from({ length: 1201 }, (_, i) => { const p = track.frameAt((i / 1200) * track.length).pos.clone(); return { p, l: p, r: p }; }) };
    const over = city.roads.filter((r) => r.kind === 'ring' || r.kind === 'autobahn').flatMap((r) => crossings(r, line).map(({ p }) => ({ r, p, s: city.nearest(p.x, p.z).s }))).sort((a, b) => a.s - b.s);
    expect(over.length).toBeGreaterThanOrEqual(2); expect(over.length).toBeLessThanOrEqual(6);
    over.forEach(({ r, p, s }, i) => {
      let k = 0; r.secs.forEach((q, n) => { if (n < r.secs.length - 1 && q.p.distanceTo(p) < r.secs[k]!.p.distanceTo(p)) k = n; }); const t = flat(r.secs[k]!.p, r.secs[k + 1]!.p); const f = track.frameAt(s).tangent.clone().setY(0).normalize();
      expect(Math.abs(t.dot(f)), `${r.name} bei s=${s}`).toBeLessThan(Math.SQRT1_2);
      const next = over[(i + 1) % over.length]!.s - s; expect(next > 0 ? next : next + track.length).toBeGreaterThan(1000);
    });
  });
});
