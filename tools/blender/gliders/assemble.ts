/**
 * Macht aus den Dreiecken von export.py fertige Netze: Lack, Farbkanten, Lichter, Abwicklung, Zeichnung.
 * Läuft in Node (build.mjs), nicht im Spiel.
 */
import type { BufferGeometry } from 'three';
import { BAKE, type Jet, type Level } from '../../../src/vehicles/shared/form';
import type { P2, P3 } from '../../../src/vehicles/shared/math';
import { Shell, unit, type Plan, type Tri } from '../../../src/vehicles/shared/shell';
import { BASE, BRAKE, CARBON, DARK, GLASS, HOVER, LAMP, MAIN, METAL, skin, VOID, type Skin } from '../../../src/vehicles/shared/skins';

export interface Raw {
  form: string; level: Level; jets: Jet[]; seat: P3; reach: number; names: string[]; materials: string[];
  seams: { parts: string[]; z: number; lean: number; sweep: number; x: P2 }[];
  joints: { hinge: P3; axis: P3; angle: number }[];
  tris: { p: [P3, P3, P3]; n: [P3, P3, P3]; t: [P2, P2, P2]; c: number; m: number; b: number; a?: P3 }[];
}

/** Malt auf der rechten Hälfte, die linke entsteht gespiegelt. */
export interface Brush {
  own: boolean; level: Level;
  /** Farbfeld von oben (x, z), von der Seite außen oder innen (z, y) oder von unten (x, z), nur auf den genannten Körpern. */
  top(parts: string, paint: Skin, ...poly: P2[]): void;
  side(parts: string, paint: Skin, ...poly: P2[]): void;
  inner(parts: string, paint: Skin, ...poly: P2[]): void;
  under(parts: string, paint: Skin, ...poly: P2[]): void;
  /** Von hinten (x, y), nur was steil nach hinten zeigt. */
  back(parts: string, paint: Skin, ...poly: P2[]): void;
  /** Band von oben zwischen zwei Linien mit gleich vielen Punkten. Einzelne Felder müssen konvex sein, ein Band darf sich biegen. */
  strip(parts: string, paint: Skin, a: readonly P2[], b: readonly P2[]): void;
  /** Dasselbe Band, aber senkrecht durch den ganzen Körper: Rundet er sich weg, liefen Ober- und Unterseite sonst in Zacken auseinander. */
  through(parts: string, paint: Skin, a: readonly P2[], b: readonly P2[]): void;
  /** Von der Seite (z, y) quer durch den ganzen Körper. */
  across(parts: string, paint: Skin, ...poly: P2[]): void;
  /** Alles jenseits einer schrägen Ebene, ihre Normale und ihr Abstand vom Ursprung. */
  beyond(parts: string, paint: Skin, normal: P3, d: number): void;
  /** Ganze Dreiecke nach Richtung und Mitte, ohne zu schneiden. */
  facing(parts: string, paint: Skin, test: (n: P3, p: P3) => boolean): void;
}
export interface Livery {
  number: string;
  /** Grundlack je Körper, alles Übrige bekommt MAIN. */
  coats: Record<string, Skin>;
  fields(b: Brush): void;
  /** Glut: 0 am Rand, 1 im Kern. */
  heat?(p: P3): number;
  /** Runder Körper, um den sich die Zeichnung legt: Achshöhe und Radius. */
  wrap?: { part: string; y: number; r: number };
  /** Körper ohne Zeichnung, weil sie unter der Nummer eines anderen liegen. */
  plain?: readonly string[];
  /** Zeichnung in Metern: Linien von oben, dunkle Schlitze, helle Zeichen, Nummer. Alles rechts, links gespiegelt. */
  lines?: readonly (readonly P2[])[];
  slots?: readonly (readonly [x: number, z: number, w: number, l: number])[];
  marks?: readonly (readonly [x: number, z: number, w: number, l: number])[];
  digits: { x: number; z: number; h: number; wide: number; bold: number };
}

/** Größe der Zeichnung. Oben die Draufsicht, darunter eine Seitenansicht für beide Seiten. */
const W = 1024; const H = 2048; const DEEP = 1690;
interface Room { x: number; z0: number; y1: number; top: number; side: number }
function room(raw: Raw): Room {
  let x = 0; let z0 = 9; let z1 = -9; let y0 = 9; let y1 = -9;
  for (const t of raw.tris) for (const p of t.p) { x = Math.max(x, p[0]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  x += 0.03; z0 -= 0.03; z1 += 0.03; y1 += 0.02;
  return { x, z0, y1, top: Math.min(W / (2 * x), DEEP / (z1 - z0)), side: Math.min(W / (z1 - z0), (H - DEEP - 14) / (y1 - y0 + 0.02)) };
}
const plan = (r: Room, part: Map<number, string>, { wrap, plain }: Livery): Plan => ({
  of: (t) => {
    if (!t.skin.slot || t.skin.glow || plain?.includes(part.get(t.chart)!)) return 0;
    if (wrap && part.get(t.chart) === wrap.part) return t.v.every((v) => v.p[1] > wrap.y - 0.1) ? 3 : 0;
    const x = t.v[0].n[0] + t.v[1].n[0] + t.v[2].n[0]; const y = t.v[0].n[1] + t.v[1].n[1] + t.v[2].n[1];
    return y > 1.2 ? 1 : Math.abs(x) > 1.1 ? 2 : 0;
  },
  at: (view, p) => (view === 0 ? [1 - 2 / W, 1 - 2 / H] : view !== 2 ? [((((view === 3 ? Math.atan2(p[0], p[1] - wrap!.y) * wrap!.r : p[0]) + r.x) * r.top) / W), ((p[2] - r.z0) * r.top) / H] : [((p[2] - r.z0) * r.side) / W, (DEEP + 8 + (r.y1 - p[1]) * r.side) / H]),
});

const HEAT_EDGE: P3 = [0.03, 0.23, 1.0]; const HEAT_CORE: P3 = [0.06, 0.62, 0.95];
/** Schächte und Schlitze: so dunkel wie DARK, aber kein Pinsel färbt sie um. */
const PIT: Skin = { ...DARK };
const clamp = (x: number): number => Math.max(0, Math.min(1, x));
const inside = (poly: readonly P2[], [x, y]: P2): boolean => poly.reduce((odd, [ax, ay], i) => { const [bx, by] = poly[(i + 1) % poly.length]!; return ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax) ? !odd : odd; }, false);
/** Von der Mitte der nächsten Düse zum Rand. */
const glowOf = (jets: readonly Jet[]) => (p: P3): number => clamp(1.15 - Math.min(...jets.map((j) => Math.hypot((p[0] - j.x) / (j.r * (j.stretch?.[0] ?? 1)), (p[1] - j.y) / (j.r * (j.stretch?.[1] ?? 1))))));

/** `whole` ist die feinste Stufe: Nach ihr richtet sich die Aufteilung der Zeichnung, sonst rutschten die Fugen der anderen. `apart` hebt die Klappen fürs Backen ab. */
export function assemble(raw: Raw, whole: Raw, livery: Livery, apart = false): { geometry: BufferGeometry; svg: string } {
  const { level } = raw; const own = level === 0; const heat = livery.heat ?? glowOf(raw.jets);
  const hot: Skin = { ...skin([0, 0, 0], 0, 0, 0, 1), at: (p) => { const k = heat(p); return [0, 1, 2].map((i) => HEAT_EDGE[i]! + (HEAT_CORE[i]! - HEAT_EDGE[i]!) * k) as unknown as P3; } };
  const stuff: Record<string, Skin> = { second: BASE, dark: PIT, metal: METAL, glass: GLASS, heat: hot, brake: BRAKE, lamp: LAMP, void: VOID };
  const right = new Shell(); const part = new Map<number, string>();
  for (const t of raw.tris) {
    const name = raw.names[t.b]!; const material = raw.materials[t.m]!; part.set(t.c, name);
    const lid = /^klappe(\d)/.exec(name); const under = lid && t.n[0][1] + t.n[1][1] + t.n[2][1] < 0.3;
    const paint = under ? CARBON : stuff[material] ?? livery.coats[lid ? 'klappe' : name] ?? MAIN;
    right.tris.push({ v: [0, 1, 2].map((i) => ({ p: t.p[i]!, n: unit(t.n[i]!), ao: t.a ? 0.35 + 0.65 * t.a[i]! : 1, t: t.t[i]! })) as unknown as Tri['v'], skin: paint, flap: lid ? 2 * Number(lid[1]) : 0, chart: t.c, mirror: false });
  }
  const on = (parts: string) => { const names = new Set(parts.split(' ')); return (t: Tri): boolean => names.has(part.get(t.chart)!.replace(/^(klappe)\d/, '$1')) && (t.skin.slot > 0 || t.skin === DARK) && !t.skin.glow; };
  // Ganz fern lohnt kein Schnitt: Dort bekommt jedes Dreieck die Farbe seiner Mitte
  const field = (axis: 0 | 1 | 2, sign: number, steep = 0) => (parts: string, paint: Skin, ...poly: P2[]): void => {
    const own = on(parts); const mine = (t: Tri): boolean => own(t) && (!sign || (t.v[0].n[axis] + t.v[1].n[axis] + t.v[2].n[axis]) * sign >= steep);
    if (level < 3) { right.stamp(axis, sign, poly, paint, mine); return; }
    const u = axis === 0 ? 2 : 0; const w = axis === 1 ? 2 : 1;
    for (const t of right.tris) if (mine(t) && (!sign || (t.v[0].n[axis] + t.v[1].n[axis] + t.v[2].n[axis]) * sign >= 0.25) && inside(poly, [(t.v[0].p[u] + t.v[1].p[u] + t.v[2].p[u]) / 3, (t.v[0].p[w] + t.v[1].p[w] + t.v[2].p[w]) / 3])) t.skin = paint;
  };
  const top = field(1, 1);
  const band = (paint: typeof top): Brush['strip'] => (parts, skin, a, b) => { for (let i = 0; i + 1 < a.length; i++) paint(parts, skin, a[i]!, a[i + 1]!, b[i + 1]!, b[i]!); };
  const middle = (t: Tri, of: 'p' | 'n'): P3 => [0, 1, 2].map((i) => (t.v[0][of][i]! + t.v[1][of][i]! + t.v[2][of][i]!) / 3) as unknown as P3;
  const facing: Brush['facing'] = (parts, paint, test) => { const mine = on(parts); for (const t of right.tris) if (mine(t) && test(middle(t, 'n'), middle(t, 'p'))) t.skin = paint; };
  const beyond: Brush['beyond'] = (parts, paint, [a, b, c], d) => { const plane = (p: P3): number => p[0] * a + p[1] * b + p[2] * c - d; if (level < 3) right.carve([plane], paint, on(parts)); else facing(parts, paint, (_, p) => plane(p) > 0); };
  livery.fields({ own, level, top, strip: band(top), through: band(field(1, 0)), across: field(0, 0), beyond, facing, under: field(1, -1), side: field(0, 1), inner: field(0, -1), back: field(2, 1, 1.5) });
  const ship = new Shell().mirrored(right, (f) => (f ? f - 1 : 0));
  if (level < 2) ship.seal().outline(() => undefined);
  const r = room(whole); const views = plan(r, part, livery);
  const geometry = ship.geometry(BAKE[level], views, raw.reach, undefined, (t) => (apart && t.flap ? 4 : 0));
  return { geometry, svg: draw(raw, livery, r, views, right, part) };
}

/** Eigene eckige Ziffern: Striche auf einem Raster von 4 x 6. */
const GLYPHS: Record<string, string> = {
  1: '0.9,0.9 2.3,0 2.3,6', 4: '3,6 3,0 0,3.9 0,4.3 4.2,4.3', 6: '4,0 0,2.6 0,6 4,6 4,2.9 0.4,2.9', 7: '0,0.3 4,0.3 1.3,6',
};
const SEAM = 'rgb(72,0,0)'; const DARKER = 'rgb(34,0,0)'; const MARK = 'rgb(128,220,0)'; const OWN = 'rgb(128,0,255)';

/** Rot: 0,5 neutral, darunter Fuge. Grün technische Zeichen, Blau die Nummer: beides nur beim Spieler sichtbar. */
function draw(raw: Raw, l: Livery, r: Room, views: Plan, right: Shell, part: Map<number, string>): string {
  const out: string[] = []; const n = (x: number): string => x.toFixed(2);
  const at = (x: number, z: number): P2 => [(x + r.x) * r.top, (z - r.z0) * r.top];
  const line = (pts: readonly P2[], width: number, color: string): void => { out.push(`<path d="M${pts.map((p) => p.map(n).join(' ')).join('L')}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="square" stroke-linejoin="miter"/>`); };
  // Fugen: wo die Haut die Ebene der Fuge schneidet
  for (const s of raw.seams) {
    const d = (p: P3): number => p[2] - s.z - s.lean * p[1] - s.sweep * Math.abs(p[0]);
    for (const t of right.tris) {
      const view = views.of(t); if (!view || view === 3 || !s.parts.includes(part.get(t.chart)!)) continue;
      const cut: P3[] = [];
      for (let i = 0; i < 3; i++) {
        const a = t.v[i]!.p; const b = t.v[(i + 1) % 3]!.p; const da = d(a); const db = d(b);
        if (da < 0 !== db < 0) { const k = da / (da - db); cut.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]); }
      }
      if (cut.length < 2 || cut.some((p) => p[0] < s.x[0] || p[0] > s.x[1])) continue;
      for (const k of view === 1 ? [1, -1] : [1]) line(cut.map((p): P2 => { const [u, v] = views.at(view, [p[0] * k, p[1], p[2]]); return [u * W, v * H]; }), view === 1 ? 2.2 : 1.6, SEAM);
    }
  }
  for (const k of raw.level ? [] : [1, -1]) {
    for (const pts of l.lines ?? []) line(pts.map(([x, z]) => at(x * k, z)), 2.2, SEAM);
    for (const [list, color] of [[l.slots, DARKER], [l.marks, MARK]] as const) for (const [x, z, w, h] of list ?? []) { const [a, b] = at(x * k, z); out.push(`<rect x="${n(a - (w * r.top) / 2)}" y="${n(b)}" width="${n(w * r.top)}" height="${n(h * r.top)}" fill="${color}"/>`); }
    // Nummer, um ihre Mitte gesetzt
    const { x, z, h, wide, bold } = l.digits; const u = (h * r.top) / 6; const step = 5.7 * u * wide; let [cx, cy] = at(x * k, z); cy -= (h * r.top) / 2; cx -= (l.number.length * step - 1.7 * u * wide) / 2;
    for (const ch of l.number) { line(GLYPHS[ch]!.split(' ').map((q): P2 => { const [a, b] = q.split(',').map(Number); return [cx + a! * u * wide, cy + b! * u]; }), h * r.top * bold, OWN); cx += step; }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="rgb(128,0,0)"/>${out.join('').replaceAll('stroke-linecap="square"', 'stroke-linecap="butt"')}</svg>`;
}

/** Packt die Netze einer Datei: Kopf als JSON, dahinter je Netz und Merkmal die Bytes spaltenweise, das packt gzip besser. */
export function pack(list: readonly BufferGeometry[]): Buffer {
  const blobs: Buffer[] = []; const head: { vertices: number; index: number; wide: boolean; keys: [string, string, number, boolean][] }[] = [];
  const columns = (a: { buffer: ArrayBufferLike; byteOffset: number; byteLength: number; BYTES_PER_ELEMENT: number }, stride: number): Buffer => {
    const from = Buffer.from(a.buffer, a.byteOffset, a.byteLength); const rows = from.length / stride; const to = Buffer.alloc(from.length);
    for (let c = 0; c < stride; c++) for (let r = 0; r < rows; r++) to[c * rows + r] = from[r * stride + c]!;
    return to;
  };
  for (const g of list) {
    const keys: [string, string, number, boolean][] = [];
    for (const [name, a] of Object.entries(g.attributes) as [string, { array: Float32Array; itemSize: number; normalized: boolean }][]) {
      // Orte auf ein Sechstel Millimeter genau
      const data = name === 'position' ? Int16Array.from(a.array, (x) => Math.round(x * 6000)) : a.array;
      keys.push([name, data.constructor.name, a.itemSize, a.normalized]); blobs.push(columns(data as never, a.itemSize * data.BYTES_PER_ELEMENT));
    }
    const index = g.index!.array as Uint16Array; head.push({ vertices: g.attributes.position!.count, index: index.length, wide: index.BYTES_PER_ELEMENT > 2, keys }); blobs.push(columns(index, index.BYTES_PER_ELEMENT));
  }
  const text = Buffer.from(JSON.stringify(head)); const size = Buffer.alloc(4); size.writeUInt32LE(text.length);
  return Buffer.concat([size, text, ...blobs]);
}
