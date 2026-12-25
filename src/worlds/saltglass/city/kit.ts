import { BufferAttribute, BufferGeometry, Group, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, Vector3, type ShaderMaterial } from 'three';
import { createFrame, type Track, type TrackFrame } from '../../../track/track';
import { L, type LayerId } from './atlas';
import { Batch, makeRandom, type Style } from './batch';
import type { Corridor } from './clearance';
import { DISTRICTS, type District, type RGB } from './palette';
import type { House } from './plan';
import type { Road } from './roads';
import { Solids, boxSince, type Kind, type Solid } from './solids';

export const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** Leuchtkante in einer Farbe. */
export const solid = (color: RGB, power: number): Style => ({ layer: L.Glow, a: color, ai: power * 0.72 });

/** Lichtspuren, ein Draw Call für alle. */
export class Streaks {
  private readonly from: number[] = [];
  private readonly span: number[] = [];
  private readonly tint: number[] = [];
  private readonly look: number[] = [];

  private push(a: Vector3, span: Vector3, phase: number, rate: number, c: RGB, power: number, width: number, len: number, blink: number, sway: number, wave = 0): void {
    this.from.push(a.x, a.y, a.z, phase); this.span.push(span.x, span.y, span.z, rate);
    this.tint.push(c[0] * power, c[1] * power, c[2] * power, width); this.look.push(len, blink, sway, wave);
  }

  /**
   * Verkehr auf einem Linienzug. Der Takt ist auf allen Stücken gleich, deshalb reißt der Strom an Knicken nicht ab.
   * Lücken und Unterschiede gibt es nur auf geraden Bahnen: an Knicken würden sie als Springen auffallen.
   */
  flow(path: readonly Vector3[], o: { gap: number; speed: number; color: RGB; power?: number; width?: number; len?: number; seed?: number; skip?: number }): void {
    const straight = path.length === 2; const beat = o.speed / o.gap; const r = makeRandom(o.seed ?? 1);
    for (let i = 0; i + 1 < path.length; i++) {
      const a = path[i]!; const d = path[i + 1]!.clone().sub(a);
      const n = Math.max(1, Math.round(d.length() / o.gap));
      for (let k = 0; k < n; k++) {
        if (straight && r() < (o.skip ?? 0)) continue;
        this.push(a, d, k / n, beat / n, o.color, (o.power ?? 3) * (straight ? 0.6 + 0.8 * r() : 1), o.width ?? 0.9, (o.len ?? 9) * (straight ? 0.7 + 0.6 * r() : 1), 0, 0);
      }
    }
  }

  lamp(p: Vector3, c: RGB, power = 3, width = 1.1, blink = 0, phase = 0): void { this.push(p, ZERO, 0, 0, c, power, width, 0, blink, 0, phase); }

  /** Zug: feste Fensterlichter am Fahrweg, durch die ein Lichtfenster läuft. Reißt auch in Kurven nie ab. */
  train(path: readonly Vector3[], c: RGB, o: { speed: number; every: number; width: number; power: number }): void {
    let run = 0;
    for (let i = 0; i + 1 < path.length; i++) {
      const a = path[i]!; const d = path[i + 1]!.clone().sub(a); const len = d.length(); const n = Math.round(len / 9);
      for (let k = 0; k < n; k++) this.push(a, d, (k + 1) / n, 0, c, o.power, o.width, 6.6, o.speed / o.every, 0, -(run + ((k + 1) / n) * len) / o.every);
      run += len;
    }
  }

  /** Suchscheinwerfer. */
  beam(p: Vector3, reach: Vector3, c: RGB, power: number, width: number, sway: number, rate: number, phase: number): void {
    this.push(p, reach, phase, rate, c, power, -width, 0, 0, sway);
  }

  build(m: ShaderMaterial): Mesh {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    for (const [k, a] of [['aFrom', this.from], ['aSpan', this.span], ['aTint', this.tint], ['aLook', this.look]] as const) g.setAttribute(k, new InstancedBufferAttribute(new Float32Array(a), 4));
    g.instanceCount = this.from.length / 4;
    const mesh = new Mesh(g, m);
    mesh.name = 'lichtspuren'; mesh.frustumCulled = false; mesh.renderOrder = 6;
    return mesh;
  }

  /** Bahnen aller bewegten Spuren, für die Korridorprüfung. */
  *paths(): Generator<[Vector3, Vector3]> {
    for (let i = 0; i < this.from.length; i += 4) {
      if (this.tint[i + 3]! < 0) continue;
      const a = v3(this.from[i]!, this.from[i + 1]!, this.from[i + 2]!);
      yield [a, a.clone().add(v3(this.span[i]!, this.span[i + 1]!, this.span[i + 2]!))];
    }
  }
}
const ZERO = new Vector3();

/** Additive Bildflächen im Raum. */
export class Holograms {
  readonly pos: number[] = [];
  private readonly uv: number[] = [];
  readonly tint: number[] = [];
  private readonly move: number[] = [];
  readonly fx: number[] = [];
  readonly index: number[] = [];

  /** Fläche aus vier Ecken, `cell` = Bild 0..3 einer 2x2-Lage oder null für die ganze Lage. */
  quad(p: readonly [Vector3, Vector3, Vector3, Vector3], layer: LayerId, c: RGB, power: number, o: {
    uv?: readonly [number, number, number, number]; frames?: number; phase?: number; rate?: number; move?: readonly (Vector3 | null)[];
  } = {}): void {
    const v = this.pos.length / 3; const [u0, v0, u1, v1] = o.uv ?? [0, 0, 1, 1];
    p.forEach((q, i) => {
      this.pos.push(q.x, q.y, q.z);
      this.uv.push(i === 0 || i === 3 ? u0 : u1, i < 2 ? v0 : v1);
      this.tint.push(c[0], c[1], c[2], power);
      const m = o.move?.[i] ?? ZERO;
      this.move.push(m.x, m.y, m.z, o.rate ?? 0.1);
      this.fx.push(o.frames ? 1 : 0, o.frames ?? 0, o.phase ?? 0, layer);
    });
    this.index.push(v, v + 1, v + 2, v, v + 2, v + 3);
  }

  build(m: ShaderMaterial): Mesh {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('aA', new BufferAttribute(new Float32Array(this.tint), 4));
    g.setAttribute('aMove', new BufferAttribute(new Float32Array(this.move), 4));
    g.setAttribute('aFx', new BufferAttribute(new Float32Array(this.fx), 4));
    g.setIndex(this.index);
    const mesh = new Mesh(g, m);
    mesh.name = 'hologramme'; mesh.frustumCulled = false; mesh.renderOrder = 5;
    mesh.userData.solid = true;
    return mesh;
  }
}

/** Grundriss-Belegung im 8-m-Raster, damit Häuser, Hochstraßen und Plätze einander nicht durchdringen. */
class Occupancy {
  private readonly bits = new Uint8Array(1024 * 1024);
  private each(x: number, z: number, rx: number, rz: number, hx: number, hz: number, f: (k: number) => boolean): boolean {
    const nx = Math.max(1, Math.ceil(hx / 4)); const nz = Math.max(1, Math.ceil(hz / 4));
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const a = (i / nx) * 2 * hx - hx; const b = (j / nz) * 2 * hz - hz;
      const ix = Math.floor((x + rx * a - rz * b) / 8) + 512; const iz = Math.floor((z + rz * a + rx * b) / 8) + 512;
      if (ix < 0 || iz < 0 || ix > 1023 || iz > 1023) continue;
      if (f(iz * 1024 + ix)) return true;
    }
    return false;
  }
  taken(x: number, z: number, rx: number, rz: number, hx: number, hz: number): boolean { return this.each(x, z, rx, rz, hx, hz, (k) => this.bits[k] !== 0); }
  take(x: number, z: number, rx: number, rz: number, hx: number, hz: number): void { this.each(x, z, rx, rz, hx, hz, (k) => { this.bits[k] = 1; return false; }); }
}

/** Kantenlänge der Stadtstücke: grob für die Baumassen, fein für die Einzelheiten. */
const MASS = 730;
const FINE = 460;
/** Ab hier entfallen Einzelheiten. */
const FINE_RANGE = 400;

/** Senkrechter Baukörper, lokales x zeigt nach (rx, rz). */
export interface Wall { x: number; z: number; rx: number; rz: number; hx: number; hz: number; y0: number; y1: number }

interface Piece { mesh: Mesh; x: number; z: number; r: number; range: number }

/** Werkzeugkasten, den alle Bauabschnitte teilen. */
export class City {
  readonly streaks = new Streaks();
  readonly holo = new Holograms();
  readonly plan = new Occupancy();
  /** s-Lagen naher Objekte neben und über der Fahrbahn, für die Tempomessung. */
  readonly passers: number[] = [];
  /** Standorte der Schilderwand. Türme gleich daneben bleiben dunkel, damit jedes Gerüst für sich steht. */
  readonly scaffolds: { x: number; z: number }[] = [];
  readonly track: Track;
  readonly corridor: Corridor;
  readonly S: (t: number) => number;
  /** Sichtachsen auf die Blickfänge: im Umkreis `half` der Strecke a-b bleiben Dächer unter y. */
  readonly sights: { ax: number; az: number; bx: number; bz: number; half: number; y: number }[] = [];
  /** Gebaute Türme. */
  private readonly walls: Wall[] = [];
  /** Alles Gebaute als Kästen: so weichen die Teile einander aus. */
  readonly solids = new Solids();
  /** Prüfpunkte für den Test. Füße müssen auf einem Dach stehen, jede Verankerung muss zwischen a und b auf eine Wand treffen. */
  readonly feet: Vector3[] = [];
  readonly anchors: { what: string; a: Vector3; b: Vector3 }[] = [];
  /** Masten und Spanten: Eckpunkte v0 bis v1 von Schaft oder Kopf in ihrer Batch, für die Lotprüfung. */
  readonly masts: { what: string; s: number; b: Batch; v0: number; v1: number }[] = [];
  /** Bogenlängen aller Bögen und Ringe, die dicht um die Fahrbahn stehen. */
  readonly arches: number[] = [];
  /** Lücken in der ersten Häuserreihe: [s von, s bis, Seite]. Dort sieht man Himmel, Skyline und in die Tiefe. */
  readonly windows: (readonly [number, number, number])[] = [];
  /** Alle Straßen: Ring, Autobahn, Rampen und die tiefen Straßen am Grund der Stadt. */
  readonly roads: Road[] = [];
  /** Pfeiler der Straßen, werden gebaut, wenn alle Fahrbahnen liegen. */
  readonly piers: (() => void)[] = [];
  /** Stellen, an denen eine Straße etwas trifft. Muss leer bleiben. */
  readonly missed: string[] = [];
  /** Alle Häuser nach Bebauungsplan. */
  readonly houses: House[] = [];
  /** Häuser, die schon vor dem Plan stehen, weil ein Bahngleis in ihnen endet. */
  readonly fixed: House[] = [];
  /** Schmuck der Türme, wird nach allen Häusern gebaut. */
  readonly later: (() => void)[] = [];
  /** Offene Enden von Hochstraßen, für die Entwicklerseite. */
  readonly openEnds: string[] = [];
  readonly horizon = new Batch();
  private readonly mass = new Map<string, Batch>();
  private readonly fine = new Map<string, Batch>();
  private readonly pieces: Piece[] = [];
  private readonly spots: { x: number; z: number; y: number; s: number }[] = [];
  private readonly from: { s: number; d: District }[];

  constructor(track: Track, corridor: Corridor) {
    this.track = track; this.corridor = corridor;
    this.S = (t) => track.sAtT(t);
    this.from = DISTRICTS.map((d) => ({ s: track.sAtT(d.t0), d }));
    const f = createFrame();
    for (let s = 0; s < track.length; s += 40) { track.frameAt(s, f); this.spots.push({ x: f.pos.x, z: f.pos.z, y: f.pos.y, s }); }
  }

  private readonly frames = new Map<number, TrackFrame>();
  /** Wie frame(), aber gemerkt: für Stellen, die immer wieder gebraucht werden. */
  view(s: number): TrackFrame { let f = this.frames.get(s); if (!f) this.frames.set(s, (f = this.frame(s))); return f; }

  frame(s: number): TrackFrame { return this.track.frameAt(s, createFrame()); }

  district(s: number): District {
    const w = this.track.wrap(s); let d = this.from[0]!.d;
    for (const e of this.from) if (w >= e.s) d = e.d;
    return d;
  }

  /** Läuft unter der Stelle s, seitlich bis 170 m, ein anderes Stück der Strecke? Von dort sieht man die Unterseite. */
  above(s: number): boolean { const p = this.frame(s).pos; const len = this.track.length; return this.spots.some((q) => { const d = Math.abs(q.s - s); return Math.min(d, len - d) > 500 && q.y < p.y - 35 && Math.hypot(q.x - p.x, q.z - p.z) < 170; }); }

  /** Nächster Streckenpunkt in der Ebene. */
  nearest(x: number, z: number): { d: number; s: number; y: number } {
    let best = Infinity; let hit = this.spots[0]!;
    for (const p of this.spots) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; hit = p; } }
    return { d: Math.sqrt(best), s: hit.s, y: hit.y };
  }

  wall(w: Wall): void { this.walls.push(w); }
  /** Höchstes Dach im Umkreis, für Scheinwerfer. */
  roofNear(x: number, z: number, r: number): Vector3 | null {
    let best: Wall | null = null; for (const w of this.walls) if (Math.hypot(w.x - x, w.z - z) < r && w.y1 < 400 && (!best || w.y1 > best.y1)) best = w;
    return best && v3(best.x, best.y1, best.z);
  }

  /** Liegt die Stelle s auf der Seite `side` in einer Lücke der ersten Häuserreihe? */
  window(s: number, side: number): boolean { return this.windows.some(([a, b, q]) => q === side && s > a && s < b); }

  /** Höchste erlaubte Dachhöhe an einer Stelle. */
  roofLimit(x: number, z: number): number {
    let y = Infinity;
    for (const q of this.sights) {
      const dx = q.bx - q.ax; const dz = q.bz - q.az; const t = Math.max(0, Math.min(1, ((x - q.ax) * dx + (z - q.az) * dz) / (dx * dx + dz * dz)));
      if (Math.hypot(x - q.ax - dx * t, z - q.az - dz * t) < q.half) y = Math.min(y, q.y);
    }
    return y;
  }

  private static pick(map: Map<string, Batch>, x: number, z: number, size: number): Batch {
    const k = `${Math.floor(x / size)},${Math.floor(z / size)}`;
    let b = map.get(k);
    if (!b) map.set(k, (b = new Batch()));
    return b;
  }
  /** Baumasse: bis in den Dunst sichtbar. */
  massAt(x: number, z: number, d: District): Batch { const b = City.pick(this.mass, x, z, MASS).at(null); b.street = d.street; b.flags = 0; return b; }
  /** Einzelheiten: nur in der Nähe. */
  fineAt(x: number, z: number, d: District): Batch { const b = City.pick(this.fine, x, z, FINE).at(null); b.street = d.street; b.flags = 0; return b; }

  /** Baut ein Teil, wenn es den Fahrkorridor frei lässt. */
  put(b: Batch, build: () => void): boolean { const ok = this.corridor.attempt(b, build); b.at(null); return ok; }
  /** Wie put(), prüft das Teil aber auch gegen alles Gebaute und trägt es ein. (rx, rz) = Ausrichtung seines Kastens. */
  claim(b: Batch, kind: Kind, owner: number, rx: number, rz: number, build: () => void): boolean {
    const m = b.mark(); if (!this.put(b, build)) return false;
    const box = boxSince(kind, owner, rx, rz, b, m.v); if (this.solids.tight(box)) { b.rollback(m); return false; }
    this.solids.add(box); return true;
  }
  /** Wie claim(), aber mit vorgegebenen Kästen für schräge und gebogene Teile. */
  fit(b: Batch, boxes: readonly Solid[], build: () => void): boolean {
    for (const q of boxes) if (this.solids.tight(q)) { b.at(null); return false; }
    if (!this.put(b, build)) return false;
    for (const q of boxes) this.solids.add(q);
    return true;
  }
  /** Zählt ein Teil als nahes Objekt, wenn es gebaut wurde. */
  count(ok: boolean, s: number): boolean { if (ok) this.passers.push(this.track.wrap(s)); return ok; }
  /** Wie put(), zählt das Teil aber als nahes Objekt. */
  pass(b: Batch, s: number, build: () => void): boolean { const ok = this.put(b, build); if (ok) this.passers.push(this.track.wrap(s)); return ok; }

  /** Rohgeometrie für Prüfungen ohne Browser. */
  batches(): { mass: Batch[]; fine: Batch[] } { return { mass: [...this.mass.values()], fine: [...this.fine.values()] }; }

  finish(root: Group, material: ShaderMaterial): void {
    for (const [map, name, range] of [[this.mass, 'masse', Infinity], [this.fine, 'fein', FINE_RANGE]] as const) {
      for (const [k, b] of map) {
        if (!b.iCount) continue;
        const mesh = new Mesh(b.geometry(), material);
        mesh.name = `${name} ${k}`; mesh.renderOrder = 1; mesh.userData.solid = true;
        const box = mesh.geometry.boundingBox!;
        this.pieces.push({ mesh, x: (box.min.x + box.max.x) / 2, z: (box.min.z + box.max.z) / 2, r: Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) / 2, range });
        root.add(mesh);
      }
    }
    if (this.horizon.iCount) {
      const mesh = new Mesh(this.horizon.geometry(), material);
      mesh.name = 'horizont'; mesh.renderOrder = 2; mesh.userData.solid = true;
      root.add(mesh);
    }
  }

  /** Blendet Stücke außerhalb ihrer Reichweite aus. */
  cull(x: number, z: number, end: number): void {
    for (const p of this.pieces) p.mesh.visible = Math.hypot(p.x - x, p.z - z) - p.r < Math.min(p.range, end);
  }
}

/** Punkt im Fahrbahnsystem: a nach rechts, h entlang der lokalen Hochachse, l nach vorn. */
export function local(f: TrackFrame, a: number, h: number, l = 0): Vector3 {
  return f.pos.clone().addScaledVector(f.right, a).addScaledVector(f.up, h).addScaledVector(f.tangent, l);
}

/** Matrix mit x = rechts, y = oben, z = entgegen der Fahrt. */
export function frameMatrix(f: TrackFrame): Matrix4 {
  return new Matrix4().makeBasis(f.right, f.up, f.tangent.clone().negate()).setPosition(f.pos);
}

/** Waagerechte Querrichtung, zeigt in Fahrtrichtung nach rechts. */
export function flatSide(f: TrackFrame): Vector3 {
  return new Vector3(-f.tangent.z, 0, f.tangent.x).normalize();
}
