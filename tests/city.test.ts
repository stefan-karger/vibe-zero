import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import type { Batch } from '../src/worlds/saltglass/city/batch';
import { buildCity } from '../src/worlds/saltglass/city/build';
import { flatSide, local, type City } from '../src/worlds/saltglass/city/kit';
import { clearance, GATE, RULES, seenFrom, SKELETON, through, unlike, type House } from '../src/worlds/saltglass/city/plan';
import { ALLEY, type Road } from '../src/worlds/saltglass/city/roads';
import { PLUMB } from '../src/worlds/saltglass/city/roadside';
import { AIR, AIRY, type Solid } from '../src/worlds/saltglass/city/solids';
import { TYPES, TYPE_NAMES } from '../src/worlds/saltglass/city/types';
import { NEUTRAL_INPUT, ShipSim } from '../src/sim/ship-sim';
import { saltglassBarrage } from '../src/worlds/saltglass/layout';
import { Track } from '../src/track/track';
import { HANDLING } from '../src/vehicles/limelight/handling';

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

  it('verankert Bahnen und Schilder in einer Wand', () => {
    for (const what of ['Bahn', 'Schild']) expect(city.anchors.some((a) => a.what === what), what).toBe(true);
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

  it('stellt Masten und Spanten neben der geneigten Fahrbahn lotrecht', () => {
    expect(city.masts.length).toBeGreaterThan(150); const bad: string[] = []; const known = new Set(city.masts.filter((m) => m.what === 'Spant').map((m) => m.s));
    for (const { what, s, b, v0, v1 } of city.masts) {
      // Achse aus den fertigen Eckpunkten: Mitte der obersten gegen Mitte der untersten, für Schaft und Leuchtkopf getrennt
      const p = Array.from({ length: v1 - v0 }, (_, i) => new Vector3().fromArray(b.pos, (v0 + i) * 3)); const lo = Math.min(...p.map((q) => q.y)); const hi = Math.max(...p.map((q) => q.y));
      const mid = (y: number): Vector3 => { const l = p.filter((q) => Math.abs(q.y - y) < 0.01); return new Vector3((Math.min(...l.map((q) => q.x)) + Math.max(...l.map((q) => q.x))) / 2, y, (Math.min(...l.map((q) => q.z)) + Math.max(...l.map((q) => q.z))) / 2); };
      const t = mid(hi).sub(mid(lo)); const lean = Math.atan2(Math.hypot(t.x, t.z), t.y) * 180 / Math.PI; if (lean > 1) bad.push(`${what} bei s=${s.toFixed(0)}: ${lean.toFixed(1)} Grad`);
      // Kein Mast frei in der Luft: der Fuß steht am Grund oder steckt im Ausleger, der bis unter die Fahrbahn reicht
      if (lo > -179 && !city.solids.list.some((q) => q.kind === 'spant' && q.hx > 2 && Math.hypot(q.x - mid(lo).x, q.z - mid(lo).z) < q.hx + 1 && q.y0 < lo + 2 && q.y1 > lo - 0.5)) bad.push(`${what} bei s=${s.toFixed(0)} ohne Fuß`);
    }
    expect(bad).toEqual([]);
    // Alle Spanten an flacher bis steiler Fahrbahn sind erfasst, nur Querfahrt und Halbröhre nicht
    for (const s of known) { const f = track.frameAt(s); expect(f.up.y).toBeGreaterThan(PLUMB); expect(Math.abs(f.curl)).toBeLessThan(0.01); }
    const tilted = city.solids.list.filter((q) => { if (q.kind !== 'spant') return false; const n = city.nearest(q.x, q.z); const f = track.frameAt(n.s); return n.d < 45 && Math.abs(q.y1 - f.pos.y) < 40 && f.up.y > PLUMB + 0.1 && f.curl < 0.001 && ![...known].some((s) => Math.abs(s - n.s) < 45); });
    expect(tilted.map((q) => `s=${city.nearest(q.x, q.z).s}`)).toEqual([]);
  });

  it('spannt weder Kabel noch Rohre noch Stege über die Strecke', () => {
    expect(city.solids.list.filter((q) => q.kind === 'steg')).toEqual([]); expect(city.anchors.filter((a) => a.what !== 'Bahn' && a.what !== 'Schild')).toEqual([]);
  });

  it('hängt keine Spanten in die Sprunglücke', () => {
    // Näher als 40 m an der Lücke, sonst träfe es auch Spanten der Gegenrichtung
    const bad = city.solids.list.filter((q) => { if (q.kind !== 'spant') return false; const n = city.nearest(q.x, q.z); return n.d < 40 && city.corridor.inGap(n.s, -10); });
    expect(bad.length).toBe(0);
  });
});

describe('Sturz in die Stadt', () => {
  const gap = track.zones.find((z) => z.kind === 'gap')!;
  /** Springt mit so viel km/h an der Querlage `lane` ab. Mit `solid` steht die Stadt im Weg. */
  const jump = (kmh: number, lane: number, solid = true): ShipSim => {
    const t = new Track(saltglassBarrage); if (solid) t.solid = (p) => city.solids.inside(p.x, p.y, p.z);
    const sim = new ShipSim(t, HANDLING); sim.placeAt(gap.s0 - 12, lane, kmh / 3.6); let flown = false;
    for (let i = 0; i < 600 && !sim.lost && !(flown && sim.grounded); i++) { sim.step({ ...NEUTRAL_INPUT, throttle: 1 }); flown ||= !sim.grounded; }
    return sim;
  };

  it('endet am Pfeiler statt dahinter', () => {
    const sim = jump(600, 0); expect(sim.lost).toBe(true); expect(sim.speed).toBe(0); expect(sim.pos.y).toBeGreaterThan(10);
    const nose = sim.pos.clone().addScaledVector(sim.forward, 3.5); expect(city.solids.list.some((q) => q.kind === 'pfeiler' && Math.hypot(q.x - nose.x, q.z - nose.z) < 9)).toBe(true);
  });

  it('endet an der Landekante, wenn der Sprung knapp zu kurz ist', () => {
    const sim = jump(690, 0); expect(sim.lost).toBe(true); expect(sim.speed).toBe(0);
    expect(Math.abs(track.delta(gap.s1, sim.local.s))).toBeLessThan(3); expect(sim.local.h).toBeGreaterThan(-3.4); expect(sim.local.h).toBeLessThan(0);
  });

  it('endet sonst im freien Fall, mit Schwung', () => {
    const sim = jump(450, 0.8); expect(sim.lost).toBe(true); expect(sim.speed).toBeGreaterThan(50);
  });

  it('endet auch neben der Strecke an der ersten Wand und nie später als nach zweieinhalb Sekunden', () => {
    const t = new Track(saltglassBarrage); t.solid = (p) => city.solids.inside(p.x, p.y, p.z); const hits = new Set<string>(); let falls = 0; let longest = 0;
    for (const from of [gap.s0 - 60, gap.s1 + 5, gap.s1 + 60, gap.s1 + 140, gap.s1 + 220]) for (const kmh of [300, 600, 1000]) for (const side of [-1, 1]) for (const push of [30, 50]) for (const brake of [0, 1]) {
      const sim = new ShipSim(t, HANDLING); sim.placeAt(from, side * 0.5, kmh / 3.6); sim.push(0, side * push); const nose = new Vector3();
      for (let i = 0; i < 700 && !sim.lost; i++) {
        sim.step({ ...NEUTRAL_INPUT, throttle: 1, steer: side * 0.5, brake });
        nose.copy(sim.pos).addScaledVector(sim.forward, HANDLING.nose); const inside = city.solids.inside(nose.x, nose.y, nose.z) && sim.local.h < -0.4;
        if (inside) { expect(sim.lost).toBe(true); const wall = city.solids.list.find((q) => Math.abs((nose.x - q.x) * q.rx + (nose.z - q.z) * q.rz) < q.hx && Math.abs((nose.z - q.z) * q.rx - (nose.x - q.x) * q.rz) < q.hz && nose.y > q.y0 && nose.y < q.y1); hits.add(wall!.kind); }
      }
      if (sim.lost) { falls++; longest = Math.max(longest, sim.airTime); }
    }
    expect(falls).toBeGreaterThan(60); expect(hits.has('turm')).toBe(true); expect(longest).toBeLessThan(2.5);
  });

  it('ändert an keinem geglückten Sprung etwas', () => {
    for (let kmh = 740; kmh <= 1140; kmh += 40) for (const lane of [-0.8, -0.4, 0, 0.4, 0.8]) {
      const a = jump(kmh, lane); expect(a.lost, `${kmh} km/h, ${lane}`).toBe(false); expect(a.pos.toArray()).toEqual(jump(kmh, lane, false).pos.toArray());
    }
  });
});

describe('Bebauungsplan', () => {
  const row = (side: number): House[] => city.houses.filter((h) => h.row === 1 && h.side === side).sort((a, b) => a.s - b.s);
  const both = (): House[][] => [row(-1), row(1)];
  /** `n` aufeinanderfolgende Türme ab `i`, über die Ziellinie hinweg. */
  const run = (r: House[], i: number, n: number): House[] => Array.from({ length: n }, (_, k) => r[(i + k) % r.length]!);
  const at = (h: House): string => `${h.type} bei s=${h.s.toFixed(0)}`;

  it('erfasst jedes Haus, das an der Strecke über die Fahrbahn ragt', () => {
    const missing = city.houses.filter((h) => h.row !== 1 && h.dist < 75 && h.top > h.road + 12); expect(missing.map(at)).toEqual([]);
    // Und kein Turm steht außerhalb des Plans: Überbauung und Aussichtsscheiben zählen nicht als Häuser
    const known = new Set(city.houses.map((h) => `${h.x.toFixed(0)},${h.z.toFixed(0)}`)); expect(known.size).toBe(city.houses.length);
    const n = row(-1).length + row(1).length; expect(n).toBeGreaterThan(120); expect(city.houses.filter((h) => h.dist < 75).length).toBeLessThanOrEqual(189);
  });

  it('stellt nie zwei gleiche Bautypen nebeneinander oder gegenüber', () => {
    const bad: string[] = []; const [l, r] = both() as [House[], House[]];
    for (const q of [l, r]) q.forEach((h, i) => { const n = run(q, i, 2)[1]!; if (n.type === h.type) bad.push(`${at(h)} neben ${at(n)}`); });
    for (const a of l) for (const b of r) { const d = Math.abs(a.s - b.s); if (Math.min(d, track.length - d) < RULES.across && a.type === b.type) bad.push(`${at(a)} gegenüber ${at(b)}`); }
    expect(bad).toEqual([]);
  });

  it('zeigt in jedem Fenster von acht Türmen mindestens fünf Bautypen', () => {
    for (const r of both()) r.forEach((h, i) => expect(new Set(run(r, i, RULES.window).map((q) => q.type)).size, at(h)).toBeGreaterThanOrEqual(RULES.kinds));
  });

  it('lässt keinen Bautyp überhandnehmen und den Rundbau nie zweimal gleich folgen', () => {
    const all = both().flat(); for (const t of TYPE_NAMES) { const n = all.filter((h) => h.type === t).length / all.length; expect(n, t).toBeLessThanOrEqual(t === 'Rundbau' ? RULES.round : RULES.share); expect(n, t).toBeGreaterThan(t === 'Skelett' ? 0.01 : 0.03); }
    const round = all.filter((h) => h.type === 'Rundbau').sort((a, b) => a.s - b.s); expect(new Set(round.map((h) => h.variant)).size).toBe(TYPES.Rundbau.layers.length);
    round.forEach((h, i) => { if (i) expect(h.variant, at(h)).not.toBe(round[i - 1]!.variant); });
    // Auch in der Skyline bleibt der Rundbau selten
    expect(city.houses.filter((h) => h.type === 'Rundbau').length / city.houses.length).toBeLessThan(RULES.round);
  });

  it('gibt Nachbarn nie dieselbe Fassadenlage in derselben Körperfarbe', () => {
    const bad: string[] = []; for (const r of both()) r.forEach((h, i) => { const n = run(r, i, 2)[1]!; if (n.layer === h.layer && n.body === h.body) bad.push(`${at(h)} und ${at(n)}`); });
    expect(bad).toEqual([]);
  });

  it('wechselt zwischen niedrigen, mittleren und hohen Türmen', () => {
    for (const r of both()) r.forEach((h, i) => {
      const rise = run(r, i, 8).map((q) => q.top - q.road); expect(Math.max(...rise) - Math.min(...rise), at(h)).toBeGreaterThan(80);
      expect(new Set(run(r, i, 5).map((q) => q.level)).size, at(h)).toBeGreaterThan(1);
    });
  });

  it('gibt jedem Viertel eigene Leitfarbe und vier bis sieben Bautypen', () => {
    const all = both().flat(); const leads = new Set<string>();
    for (const d of new Set(all.map((h) => h.d))) { const own = all.filter((h) => h.d === d); const n = new Set(own.map((h) => h.type)).size; expect(n, d.name).toBeGreaterThanOrEqual(4); expect(n, d.name).toBeLessThanOrEqual(7); leads.add(d.bodies[0].join()); expect(own.filter((h) => h.body === d.bodies[0]).length / own.length, d.name).toBeGreaterThan(0.25); expect(own.some((h) => h.type === d.mark), d.name).toBe(true); }
    expect(leads.size).toBe(10);
  });

  it('stellt jeden Turm senkrecht', () => {
    // Die schiefen Türme waren Stapel versetzter Scheiben. Der Kopf eines Hauses darf nie über seinen Fuß hinausrücken
    const by = new Map<number, Solid[]>(); for (const q of city.solids.list) if (q.kind === 'turm') { const l = by.get(q.owner); if (l) l.push(q); else by.set(q.owner, [q]); }
    const bad: string[] = []; for (const l of by.values()) { const y0 = Math.min(...l.map((q) => q.y0)); const feet = l.filter((q) => q.y0 < y0 + 1); const high = l.reduce((a, b) => (b.y1 > a.y1 ? b : a)); if (!feet.some((q) => Math.hypot(high.x - q.x, high.z - q.z) < Math.hypot(q.hx, q.hz) * 1.6)) bad.push(spot(new Vector3(high.x, 0, high.z))); }
    expect(bad).toEqual([]);
  });

  it('zeigt nie zwei nahe Lichtschlitze in einem Bild und wechselt Bauart und Farbe', () => {
    const slits = city.houses.filter((h) => h.type === 'Lichtschlitz' && seenFrom(city, h).length).sort((a, b) => a.s - b.s); expect(slits.length).toBeGreaterThan(8);
    const by = new Map<number, string>(); const bad: string[] = [];
    for (const h of slits) for (const i of seenFrom(city, h)) { const o = by.get(i); if (o) bad.push(`${at(h)} und ${o} aus s=${i * 20}`); by.set(i, at(h)); }
    slits.forEach((h, i) => { const o = slits[i + 1]; if (o && o.s - h.s < 600 && (o.variant === h.variant || !unlike(o.glow!, h.glow!))) bad.push(`${at(h)} wie ${at(o)}`); });
    expect(bad).toEqual([]);
  });

  it('stellt Skelette nur so weit weg, dass man das ganze Haus sieht', () => {
    const near = city.houses.filter((h) => h.type === 'Skelett' && h.row !== 3 && clearance(city, h) < SKELETON.apart); expect(near.map(at)).toEqual([]);
  });

  it('hält die Öffnung jedes Torhauses aus der Anfahrt frei', () => {
    const gates = city.houses.filter((h) => h.row !== 3 && h.type === 'Torhaus'); expect(gates.filter((h) => h.row === 1).length).toBeGreaterThan(5);
    for (const h of gates) { const v = GATE.from.map((d) => through(city, h, d, city.houses)); expect(Math.max(...v.map((q) => q.back)), at(h)).toBeLessThan(0.15); expect(Math.max(...v.map((q) => q.clear)), at(h)).toBeGreaterThan(0.44); }
  });
});

describe('Gasse', () => {
  const within = (q: Solid): boolean => { const n = city.nearest(q.x, q.z); return n.d < 300 && n.s > ALLEY.from - 100 && n.s < ALLEY.to + 100; };
  const stations = (): number[] => Array.from({ length: Math.floor((ALLEY.to - ALLEY.from) / 6) }, (_, i) => ALLEY.from + 6 * i);

  it('steht überschneidungsfrei und vollständig', () => {
    expect(city.solids.clashes().filter(([a, b]) => within(a) || within(b)).map(([a, b]) => `${a.kind} und ${b.kind} bei s=${city.nearest(a.x, a.z).s}`)).toEqual([]);
    expect(city.missed).toEqual([]);
  });

  it('lässt über der Fahrbahn mindestens 16 m frei', () => {
    const bad: string[] = [];
    for (const s of stations()) { const f = city.frame(s); for (const u of [-1, -0.5, 0, 0.5, 1]) if (mesh.hits(local(f, (u * f.width) / 2, 0.5), local(f, (u * f.width) / 2, 16))) bad.push(`s=${s} bei u=${u}`); }
    expect(bad).toEqual([]);
  });

  it('hält zwischen den Häuserreihen mindestens 24 m Abstand, Balkone und Treppenhäuser eingerechnet', () => {
    const row = city.solids.list.filter((q) => q.kind === 'turm' && within(q)); let seen = 0; const bad: string[] = [];
    const inside = (p: Vector3): boolean => row.some((q) => { const dx = p.x - q.x; const dz = p.z - q.z; return p.y > q.y0 && p.y < q.y1 && Math.abs(dx * q.rx + dz * q.rz) < q.hx && Math.abs(dz * q.rx - dx * q.rz) < q.hz; });
    for (const s of stations()) { const f = city.frame(s); const o = flatSide(f); for (const dy of [-30, 0, 30, 60]) {
      const p = (q: number): Vector3 => f.pos.clone().addScaledVector(o, q).add(new Vector3(0, dy, 0));
      // Wand der Reihe A, an der die Fahrbahn hängt: von der Gasse aus gesehen das erste Haus
      let a = -12; while (a < 30 && !inside(p(a))) a += 0.5; if (a >= 30) continue; seen++;
      // Reihe B an der fertigen Geometrie gemessen, ab 12 m über der Fahrbahn: bis dahin reichen die Haken der Konsolen. Vor einem auskragenden Kopf beginnt die Messung an ihm
      const from = Math.min(-12, a - 1); if (a - 0.5 - ALLEY.wide < from && walls.hits(p(from), p(a - 0.5 - ALLEY.wide))) bad.push(`s=${s}, ${dy} m`);
    } }
    expect(seen).toBeGreaterThan(250); expect(bad).toEqual([]);
  });
});

describe('Straßennetz', () => {
  const flat = (a: Vector3, b: Vector3): Vector3 => b.clone().sub(a).setY(0).normalize();
  /** Abstand eines Punkts zur nächsten Fahrbahnkante einer Straße. */
  const edge = (r: Road, p: Vector3): number => { let d = Infinity; for (let i = 0; i + 1 < r.secs.length; i++) for (const k of ['l', 'r'] as const) { const a = r.secs[i]![k]; const e = r.secs[i + 1]![k].clone().sub(a); const u = Math.max(0, Math.min(1, p.clone().sub(a).dot(e) / e.lengthSq())); d = Math.min(d, a.clone().addScaledVector(e, u).distanceTo(p)); } return d; };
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
        const line = city.roads.find((q) => q.name === join.road)!;
        // Eine tiefe Straße mündet quer: beide Ecken ihres Endes liegen auf der Kante der anderen, auf gleicher Höhe
        if (r.kind === 'tief') { for (const c of [r.secs[i]!.l, r.secs[i]!.r]) { const d = edge(line, c); if (d > 0.7 || Math.abs(c.y - line.secs[0]!.p.y) > 0.01) bad.push(`${r.name} mündet ${d.toFixed(2)} m neben ${join.road}`); } continue; }
        // Der Anschluss beginnt mit Breite null auf der Kante der anderen Straße und läuft in deren Richtung
        const main = line; let near = Infinity; let dir = 0;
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
