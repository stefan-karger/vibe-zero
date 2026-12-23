import type { Vector3 } from 'three';
import type { Batch } from './batch';

/** Art eines Bauteils. Bahn = Hochstraße, Steg = Brücke oder Rohr zwischen zwei Wänden. */
export type Kind = 'turm' | 'bahn' | 'pfeiler' | 'schiene' | 'mast' | 'spant' | 'bogen' | 'steg' | 'schild' | 'anbau';

/** Umriss eines Bauteils: gedrehter Kasten, lokales x zeigt nach (rx, rz). `owner` = Bauwerk, zu dem es gehört. */
export interface Solid { kind: Kind; owner: number; x: number; z: number; rx: number; rz: number; hx: number; hz: number; y0: number; y1: number }

/** Massive Teile. Bögen, Masten und Schilder sind schmal, ihre Kästen aber groß. */
export const MASSIVE: ReadonlySet<Kind> = new Set(['turm', 'bahn', 'steg', 'anbau', 'pfeiler']);

const CELL = 48;
/** So tief dürfen sich zwei Kästen berühren, ohne dass es auffällt. */
const SKIN = 0.35;

/** So viel Luft bleibt mindestens zwischen Teilen, die einander im Vorbeiflug sonst zu berühren scheinen. */
export const AIR = 3;
export const AIRY: Partial<Record<Kind, readonly Kind[]>> = {
  bahn: ['bahn', 'schiene', 'schild', 'mast', 'spant', 'bogen'], schiene: ['bahn', 'schild', 'mast', 'pfeiler'], schild: ['bahn', 'schiene', 'bogen'], mast: ['bahn', 'schiene'], spant: ['bahn', 'schiene'], pfeiler: ['schiene'], bogen: ['bahn', 'schild'],
};

/** Anbauten am eigenen Bauwerk dürfen einander nicht treffen, alles andere vom selben Bauwerk gehört zusammen. */
const attached = (k: Kind): boolean => k === 'schild' || k === 'anbau';

/** Dürfen die beiden Teile einander durchdringen? */
function joined(a: Solid, b: Solid): boolean {
  if (a.owner === b.owner) {
    if (attached(a.kind) && attached(b.kind)) return false;
    // Ein Pfeiler trägt die eigene Fahrbahn von unten. Ragt er höher, stößt er durch eine tiefere Windung
    const p = a.kind === 'pfeiler' ? a : b.kind === 'pfeiler' ? b : null; const r = a.kind === 'bahn' ? a : b.kind === 'bahn' ? b : null;
    return !(p && r && p.y1 > r.y1 + 1);
  }
  // Auch Stege: ihr Kasten endet vor der Wand, in der sie stecken
  return false;
}

function overlap(a: Solid, b: Solid): boolean {
  if (a.y0 + SKIN >= b.y1 || b.y0 + SKIN >= a.y1) return false;
  const dx = b.x - a.x; const dz = b.z - a.z; const c = Math.abs(a.rx * b.rx + a.rz * b.rz); const s = Math.abs(a.rx * b.rz - a.rz * b.rx);
  return Math.abs(dx * a.rx + dz * a.rz) + SKIN < a.hx + b.hx * c + b.hz * s && Math.abs(dz * a.rx - dx * a.rz) + SKIN < a.hz + b.hx * s + b.hz * c
    && Math.abs(dx * b.rx + dz * b.rz) + SKIN < b.hx + a.hx * c + a.hz * s && Math.abs(dz * b.rx - dx * b.rz) + SKIN < b.hz + a.hx * s + a.hz * c;
}

/** Verzeichnis aller Bauteile im Blickfeld der Strecke, damit Pfeiler, Bahnen, Schilder und Türme einander ausweichen. */
export class Solids {
  readonly list: Solid[] = [];
  private readonly cells = new Map<number, number[]>();
  private seen = new Uint32Array(1024);
  private turn = 0;
  private owners = 0;

  /** Nummer für ein neues Bauwerk. */
  owner(): number { return ++this.owners; }

  private each(a: Solid, f: (k: number) => boolean): boolean {
    const ex = Math.abs(a.rx) * a.hx + Math.abs(a.rz) * a.hz; const ez = Math.abs(a.rz) * a.hx + Math.abs(a.rx) * a.hz;
    for (let i = Math.floor((a.x - ex) / CELL); i <= Math.floor((a.x + ex) / CELL); i++) for (let k = Math.floor((a.z - ez) / CELL); k <= Math.floor((a.z + ez) / CELL); k++) if (f((i + 512) * 1024 + k + 512)) return true;
    return false;
  }

  /** Erstes Bauteil, das `a` unerlaubt durchdringt. */
  hit(a: Solid): Solid | null {
    let found: Solid | null = null; const turn = ++this.turn;
    this.each(a, (c) => {
      const cell = this.cells.get(c); if (!cell) return false;
      for (const i of cell) { if (this.seen[i] === turn) continue; this.seen[i] = turn; const b = this.list[i]!; if (overlap(a, b) && !joined(a, b)) { found = b; return true; } }
      return false;
    });
    return found;
  }

  /** Steht ein fremdes Bauteil der Arten `kinds` näher als `gap` Meter neben `a`? Hält Teile auseinander, die im Bild sonst ineinander zu stecken scheinen. */
  near(a: Solid, gap: number, kinds: readonly Kind[]): boolean {
    const w = { ...a, hx: a.hx + gap, hz: a.hz + gap, y0: a.y0 - gap, y1: a.y1 + gap };
    return this.each(w, (c) => (this.cells.get(c) ?? []).some((i) => { const b = this.list[i]!; return b.owner !== a.owner && kinds.includes(b.kind) && overlap(w, b); }));
  }

  /** Wie hit(), verlangt aber zusätzlich Luft zwischen Fahrbahnen, Schienen, Schildern und Masten verschiedener Bauwerke. */
  tight(a: Solid): boolean { const k = AIRY[a.kind]; return this.hit(a) !== null || (k !== undefined && this.near(a, AIR, k)); }

  /** Steckt dieser Punkt in einem massiven Teil? */
  inside(x: number, y: number, z: number): boolean {
    const cell = this.cells.get((Math.floor(x / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512);
    if (cell) for (const i of cell) {
      const b = this.list[i]!; const dx = x - b.x; const dz = z - b.z;
      if (y > b.y0 && y < b.y1 && MASSIVE.has(b.kind) && Math.abs(dx * b.rx + dz * b.rz) < b.hx && Math.abs(dz * b.rx - dx * b.rz) < b.hz) return true;
    }
    return false;
  }

  add(a: Solid): void {
    const i = this.list.push(a) - 1;
    if (i >= this.seen.length) { const n = new Uint32Array(this.seen.length * 2); n.set(this.seen); this.seen = n; }
    this.each(a, (c) => { const cell = this.cells.get(c); if (cell) cell.push(i); else this.cells.set(c, [i]); return false; });
  }

  /** Alle unerlaubten Durchdringungen, für die Prüfung. */
  clashes(): [Solid, Solid][] {
    const out: [Solid, Solid][] = [];
    this.list.forEach((a, i) => {
      const turn = ++this.turn;
      this.each(a, (c) => { for (const k of this.cells.get(c) ?? []) { if (k <= i || this.seen[k] === turn) continue; this.seen[k] = turn; const b = this.list[k]!; if (overlap(a, b) && !joined(a, b)) out.push([a, b]); } return false; });
    });
    return out;
  }
}

/** Kasten um Eckpunkte, ausgerichtet nach (rx, rz). `p` = x, y, z hintereinander. */
export function boxOf(kind: Kind, owner: number, rx: number, rz: number, p: ArrayLike<number>, from = 0, to = p.length): Solid {
  let a0 = Infinity; let a1 = -Infinity; let c0 = Infinity; let c1 = -Infinity; let y0 = Infinity; let y1 = -Infinity;
  for (let i = from; i < to; i += 3) {
    const a = p[i]! * rx + p[i + 2]! * rz; const c = p[i + 2]! * rx - p[i]! * rz; const y = p[i + 1]!;
    if (a < a0) a0 = a; if (a > a1) a1 = a; if (c < c0) c0 = c; if (c > c1) c1 = c; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const a = (a0 + a1) / 2; const c = (c0 + c1) / 2;
  return { kind, owner, x: a * rx - c * rz, z: a * rz + c * rx, rx, rz, hx: (a1 - a0) / 2, hz: (c1 - c0) / 2, y0, y1 };
}

/** Kasten um alles, was seit Eckpunkt `v` in die Batch kam. */
export const boxSince = (kind: Kind, owner: number, rx: number, rz: number, b: Batch, v: number): Solid => boxOf(kind, owner, rx, rz, b.pos, v * 3, b.vCount * 3);

/** Kasten um eine Strecke von a nach b mit halber Breite `w`, von `down` unter bis `up` über der Linie. */
export function boxAlong(kind: Kind, owner: number, a: Vector3, b: Vector3, w: number, down: number, up: number): Solid {
  const dx = b.x - a.x; const dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1;
  return { kind, owner, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, rx: dx / l, rz: dz / l, hx: l / 2, hz: w, y0: Math.min(a.y, b.y) - down, y1: Math.max(a.y, b.y) + up };
}
