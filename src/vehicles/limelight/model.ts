import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Group, InstancedInterleavedBuffer, InterleavedBufferAttribute,
  InstancedMesh, DataTexture, DynamicDrawUsage, LinearFilter, LinearMipmapLinearFilter, Mesh, NoColorSpace, ShaderMaterial, Sphere, TextureLoader, Vector3, Vector4,
  type InstancedBufferAttribute, type IUniform, type Texture, type Matrix4, type PerspectiveCamera,
} from 'three';
import type { ShipFleet, ShipModel, ShipVisualState } from '../../render/contracts';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../render/shading';

/*
 * "Limelight": die Form ist streng symmetrisch, nur die Lackierung ist geteilt. Ein schlanker Rumpf mit langer facettierter Glaskanzel, hinten zwei
 * schwere Triebwerksgondeln, die über breite Schultern fest mit ihm verwachsen sind. Vorn endet er in einer
 * geraden Schneide: Vor der Kanzel löst sich je eine scharfe, gepfeilte Vorderkante aus der Bugflanke, läuft in einer Linie
 * bis zur Außenecke der Gondel und teilt als Trennblech ihren Einlauf. Hinter der Kanzel liegt ein dunkler Maschinenrücken.
 *
 * Jeder Körper ist ein Zug aus wenigen ebenen Flächen mit schmalen Fasen, die das Licht fangen.
 * Große Farbfelder werden als Vielecke in die Dreiecke geschnitten: scharf in jeder Auflösung.
 * Fugen, Beschriftung und Gebrauchsspuren stehen in einer einzigen gezeichneten Textur.
 */

type P3 = readonly [number, number, number];
type P2 = readonly [number, number];

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a: number, b: number, x: number): number => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const range = (a: number, b: number, n: number): number[] => Array.from({ length: n + 1 }, (_, i) => (i === n ? b : mix(a, b, i / n)));

// ---------------------------------------------------------------- Oberflächen

/** Farbplatz: 0 fest, 1 bis 3 kommen aus dem Lackschema (Haupt-, Grund-, Trennfarbe). */
interface Skin {
  rgb: P3;
  slot: number;
  /** Spiegelung bei senkrechtem Blick, 0..1; 1 ist Kanzelglas */
  gloss: number;
  /** Unschärfe der Spiegelung in Mip-Stufen, 0..8 */
  rough: number;
  /** 0 keins, 1 Düse, 2 Positionslicht, 3 Bremslicht, 4 Schwebefeld, 5 Kanzelglas, 6 Lichtband in Strahlfarbe */
  glow: number;
}
const skin = (rgb: P3, gloss: number, rough: number, slot = 0, glow = 0): Skin => ({ rgb, slot, gloss, rough, glow });

/** Lack: satiniert unter Klarlack. Die Spiegelung ist weich, die schmale Spitze kommt im Shader dazu. */
const MAIN = skin([1, 1, 1], 0.19, 1.7, 1);
const BASE = skin([1, 1, 1], 0.23, 1.6, 2);
const TRIM = skin([1, 1, 1], 0.16, 1.9, 3);
/** Gleicher Lack wie BASE und MAIN, nur zum Wiederfinden beim Lackieren. */
const WING: Skin = { ...BASE };
const NECK: Skin = { ...MAIN };
const DECK: Skin = { ...MAIN };
/** Heckflossen: gleicher Lack, matter, sonst spiegelt die steile Innenseite nur die Leuchtbanden. */
const FIN_SKIN = skin([1, 1, 1], 0.13, 3.2, 1);
const FIN_TRIM = skin([1, 1, 1], 0.11, 3.2, 3);
/** Blankes Metall ab Glanz 0,4: lebt fast nur von der Spiegelung und färbt sie in der eigenen Farbe. */
const METAL = skin([0.250, 0.258, 0.280], 0.62, 2.5);
const STEEL = skin([0.46, 0.465, 0.48], 0.80, 1.5);
/** Gebürstetes Blech am Heck: heller, breiter Glanz, damit es auch gegen den dunklen Schacht und die Bahn steht. */
const BRUSHED = skin([0.52, 0.53, 0.56], 0.66, 4);
const SHEET = skin([0.31, 0.32, 0.345], 0.60, 4);
/** Sichtcarbon: Unterseite, Maschinenrücken und Schächte. Dunkel und seidig, das Gewebe zeichnet der Shader. */
const DARK = skin([0.030, 0.032, 0.037], 0.10, 4.5);
/** Stirn der Schneide: matt, sonst spiegelt die schmale Fläche nur die Bahn. */
const EDGE = skin([0.140, 0.145, 0.165], 0.03, 4.5);
/** Düsenlamellen: Metall, das nach hinten anläuft. Die Farbe je Punkt kommt aus `temper`. */
const HOT: Skin = { ...METAL };
/** Anlassfarben von kalt (Wurzel) nach heiß (Mündung): grau, strohgelb, purpur, blau. */
const TEMPER: readonly (readonly [number, P3])[] = [[2.98, METAL.rgb], [3.12, [0.36, 0.27, 0.15]], [3.26, [0.27, 0.13, 0.12]], [3.38, [0.12, 0.11, 0.27]], [3.50, [0.10, 0.19, 0.33]]];
function temper(z: number): P3 {
  let i = 0; while (i < TEMPER.length - 2 && z > TEMPER[i + 1]![0]) i++;
  const [z0, a] = TEMPER[i]!; const [z1, b] = TEMPER[i + 1]!; const t = clamp01((z - z0) / (z1 - z0));
  return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
}
const VOID = skin([0.006, 0.007, 0.010], 0, 0);
const GLASS = skin([0.010, 0.016, 0.022], 1, 0, 0, 5);
const HEAT_WALL = skin([0.02, 0.16, 0.55], 0, 0, 0, 1);
const HEAT_EDGE = skin([0.03, 0.22, 1.0], 0, 0, 0, 1);
const HEAT_MID = skin([0.03, 0.42, 0.85], 0, 0, 0, 1);
const HEAT_CORE = skin([0.06, 0.62, 0.95], 0, 0, 0, 1);
const LAMP = skin([0.10, 0.80, 1.0], 0, 0, 0, 2);
const BRAKE = skin([0.115, 0.002, 0.005], 0.02, 4, 0, 3);
/** Innenseite der Bremsklappen. */
const CARBON = skin([0.044, 0.046, 0.052], 0.16, 4.5);
const woven = (s: Skin): boolean => s === DARK || s === CARBON;
const HOVER = skin([0.08, 0.62, 1.0], 0, 0, 0, 4);
/** Kennlicht der Gegner: hält auch dunkle Lackierungen gegen die Bahn sichtbar. */
const BAND = skin([1, 1, 1], 0, 0, 0, 6);

type Scheme = readonly [P3, P3, P3];
/** Farbplätze des Spielers: 1 Weiß, 2 Schwarz, 3 Kobaltblau, 4 Rot. Blau und Rot berühren sich nirgends. */
const PAINT: readonly P3[] = [[0.84, 0.85, 0.87], [0.018, 0.020, 0.025], [0.002, 0.150, 0.600], [0.62, 0.012, 0.018]];
const BLUE = skin([1, 1, 1], 0.22, 1.5, 3);
const RED = skin([1, 1, 1], 0.19, 1.7, 4);
const FIN_BLUE = skin([1, 1, 1], 0.15, 3.0, 3);
/** Lackschemata der Flotte: kräftige Grundfarben. Weiß, Schwarz und Blau als große Flächen bleiben dem Spieler. */
const SCHEMES: readonly Scheme[] = [
  [[0.92, 0.52, 0.015], [0.040, 0.043, 0.054], [0.72, 0.72, 0.70]],
  [[0.95, 0.235, 0.022], [0.085, 0.030, 0.014], [0.80, 0.70, 0.52]],
  [[0.09, 0.62, 0.08], [0.026, 0.135, 0.075], [0.78, 0.82, 0.70]],
  [[0.36, 0.09, 0.90], [0.085, 0.032, 0.240], [0.80, 0.78, 0.88]],
  [[0.02, 0.50, 0.58], [0.010, 0.110, 0.130], [0.95, 0.20, 0.02]],
  [[0.70, 0.015, 0.020], [0.170, 0.008, 0.016], [0.86, 0.72, 0.40]],
  [[0.85, 0.10, 0.36], [0.150, 0.012, 0.085], [0.80, 0.78, 0.80]],
  [[0.60, 0.46, 0.25], [0.075, 0.085, 0.035], [0.50, 0.90, 0.05]],
];

// ---------------------------------------------------------------- Netz

/** `t` liegt auf der Abwicklung des Flächenstücks `chart`, in Metern: der Platz in der gebackenen Textur. */
interface Vert { p: P3; n: P3; ao: number; t: P2 }
/** Farbkante eines Dreiecks: der Lack dahinter und je Ecke der Abstand zu bis zu zwei Kanten in Metern. */
interface Rim { to: Skin; d: readonly [P2, P2, P2] }
interface Tri { v: [Vert, Vert, Vert]; skin: Skin; flap: number; chart: number; mirror: boolean; rim?: Rim }

const lerpVert = (a: Vert, b: Vert, t: number): Vert => ({
  p: [mix(a.p[0], b.p[0], t), mix(a.p[1], b.p[1], t), mix(a.p[2], b.p[2], t)],
  n: [mix(a.n[0], b.n[0], t), mix(a.n[1], b.n[1], t), mix(a.n[2], b.n[2], t)],
  ao: mix(a.ao, b.ao, t),
  t: [mix(a.t[0], b.t[0], t), mix(a.t[1], b.t[1], t)],
});
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dist = (a: P3, b: P3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const unit = (a: P3): P3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** Ort auf 0,1 mm gerundet, als eine Zahl: 3 x 17 Bit. */
const key = (p: P3): number => ((Math.round(p[0] * 1e4) + 65536) * 131072 + Math.round(p[1] * 1e4) + 65536) * 131072 + Math.round(p[2] * 1e4) + 65536;

/** Lacke, zwischen denen Farbkanten geglättet werden: der Farbplatz, 0 für alles andere. */
const coat = (s: Skin): number => (s.glow ? 0 : s.slot);
/** Größter gespeicherter Abstand zu einer Farbkante in Metern. */
const FAR = 0.5;

type SkinAt = Skin | ((i: number, j: number) => Skin);
type AoAt = number | ((p: P3) => number);

/** Wickelt ein Punktgitter ab: quer die Bogenlänge jeder Reihe um ihre Mitte, längs der mittlere Reihenabstand. */
function unroll(grid: readonly (readonly P3[])[]): P2[][] {
  let v = 0;
  return grid.map((row, i) => {
    if (i) { const above = grid[i - 1]!; v += row.reduce((s, p, j) => s + dist(p, above[j]!), 0) / row.length; }
    let u = 0; const along = row.map((p, j) => (u += j ? dist(p, row[j - 1]!) : 0));
    return along.map((x): P2 => [x - u / 2, v]);
  });
}

/** Ebene Gitter (Deckel, Ringe) behalten ihre wahre Form: Projektion längs der dünnsten Achse, sonst null. */
function planeOf(grid: readonly (readonly P3[])[]): ((p: P3) => P2) | null {
  let axis = 0; let thin = 0.045;
  for (const k of [0, 1, 2] as const) {
    let lo = Infinity; let hi = -Infinity;
    for (const row of grid) for (const p of row) { lo = Math.min(lo, p[k]); hi = Math.max(hi, p[k]); }
    if (hi - lo < thin) { axis = k; thin = hi - lo; }
  }
  if (thin === 0.045) return null;
  return axis === 0 ? (p) => [p[2], p[1]] : axis === 1 ? (p) => [p[0], p[2]] : (p) => [p[0], p[1]];
}

let charts = 0;
type Station = readonly [y: number, z: number, left: number, right: number];

class Shell {
  tris: Tri[] = [];

  /**
   * Fläche über ein Punktgitter. Innerhalb der Fläche weich schattiert, zu anderen Flächen eine Kante.
   * Außen ist dort, wo (Spalte × Zeile) hinzeigt.
   */
  patch(grid: readonly (readonly P3[])[], paint: SkinAt, ao: AoAt = 1, flap = 0): this {
    const sums = new Map<number, [number, number, number]>();
    const faces: (readonly [P3, P3, P3, Skin, P2, P2, P2])[] = [];
    const chart = charts++; let flat = unroll(grid);
    const plane = planeOf(grid);
    if (plane) flat = grid.map((row) => row.map(plane));
    for (let i = 0; i + 1 < grid.length; i++) {
      const a = grid[i]!; const b = grid[i + 1]!;
      for (let j = 0; j + 1 < a.length; j++) {
        const s = typeof paint === 'function' ? paint(i, j) : paint;
        const q = [a[j]!, a[j + 1]!, b[j + 1]!, b[j]!] as const;
        const w = [flat[i]![j]!, flat[i]![j + 1]!, flat[i + 1]![j + 1]!, flat[i + 1]![j]!] as const;
        // Kürzere Diagonale, damit gebogene Flächen nicht knicken
        const d0 = sub(q[2], q[0]); const d1 = sub(q[3], q[1]);
        const swap = Math.hypot(...d1) < Math.hypot(...d0) - 1e-6;
        for (const t of swap ? [[0, 1, 3], [1, 2, 3]] as const : [[0, 1, 2], [0, 2, 3]] as const) {
          faces.push([q[t[0]], q[t[1]], q[t[2]], s, w[t[0]], w[t[1]], w[t[2]]]);
        }
      }
    }
    for (const [a, b, c] of faces) {
      const n = cross(sub(b, a), sub(c, a));
      for (const p of [a, b, c]) {
        const k = key(p); const s = sums.get(k);
        if (s) { s[0] += n[0]; s[1] += n[1]; s[2] += n[2]; } else sums.set(k, [n[0], n[1], n[2]]);
      }
    }
    const vert = (p: P3, t: P2): Vert => ({ p, t, n: unit(sums.get(key(p))!), ao: typeof ao === 'number' ? ao : ao(p) });
    for (const [a, b, c, s, x, y, z] of faces) {
      if (Math.hypot(...cross(sub(b, a), sub(c, a))) < 1e-7) continue;
      this.tris.push({ v: [vert(a, x), vert(b, y), vert(c, z)], skin: s, flap, chart, mirror: false });
    }
    return this;
  }

  /**
   * Körper aus Ringen gleicher Punktzahl. Jede Seite zwischen zwei Ecken ist eine eigene ebene Bahn, an den
   * Ecken liegt eine schmale Fase, deren Normalen von Bahn zu Bahn überblenden: ein rundes Glanzlicht je Kante.
   * Außen ist (Umlauf × Reihe). `matt` nennt Ecken, deren Fase wie die folgende Bahn schimmert statt zu glänzen. `crease` nennt Reihen, an denen die Bahnen quer brechen. Gibt die Endringe zurück.
   */
  loft(rows: readonly (readonly P3[])[], paint: (side: number, row: number) => Skin | null, o: { bevel?: number; matt?: (corner: number, row: number) => boolean; crease?: readonly number[]; ao?: AoAt; flap?: number } = {}): { first: P3[]; last: P3[] } {
    const { bevel = 0, matt, crease = [], ao = 1, flap = 0 } = o; const n = rows[0]!.length;
    const toward = (p: P3, q: P3): P3 => { const l = dist(p, q); const t = l < 1e-6 ? 0 : Math.min(bevel / l, 0.3); return [mix(p[0], q[0], t), mix(p[1], q[1], t), mix(p[2], q[2], t)]; };
    const A = rows.map((r) => r.map((p, k) => toward(p, r[(k + 1) % n]!)));
    const B = rows.map((r) => r.map((p, k) => toward(r[(k + 1) % n]!, p)));
    const stops = [0, ...crease, rows.length - 1];
    const shade = typeof ao === 'number' ? (): number => ao : ao;
    // Abwicklung je Zugstück: einmal um den Ring, Bahnen und Fasen hängen zusammen
    const rolled = unroll(rows.map((_, r) => [...A[r]!.flatMap((p, k) => [p, B[r]![k]!]), A[r]![0]!]));
    let chart = 0;
    const quad = (p: readonly P3[], m: readonly P3[], w: readonly P2[], s: Skin): void => {
      const v = p.map((x, i): Vert => ({ p: x, n: m[i]!, ao: shade(x), t: w[i]! }));
      const flip = dist(p[1]!, p[3]!) < dist(p[0]!, p[2]!) - 1e-6;
      for (const [a, b, c] of flip ? [[0, 1, 3], [1, 2, 3]] as const : [[0, 1, 2], [0, 2, 3]] as const) {
        if (Math.hypot(...cross(sub(p[b]!, p[a]!), sub(p[c]!, p[a]!))) > 1e-7) this.tris.push({ v: [v[a]!, v[b]!, v[c]!], skin: s, flap, chart, mirror: false });
      }
    };
    for (let s = 0; s + 1 < stops.length; s++) {
      const from = stops[s]!; const to = stops[s + 1]!; chart = charts++;
      const normals = range(from, to, to - from).map((r) => rows[0]!.map((_, k): P3 => {
        let x = 0; let y = 0; let z = 0;
        for (const q of [r - 1, r]) {
          if (q < from || q >= to) continue;
          const g = cross(sub(B[q + 1]![k]!, A[q]![k]!), sub(A[q + 1]![k]!, B[q]![k]!));
          x += g[0]; y += g[1]; z += g[2];
        }
        return unit([x, y, z]);
      }));
      for (let r = from; r < to; r++) {
        const m = normals[r - from]!; const w = normals[r - from + 1]!;
        for (let k = 0; k < n; k++) {
          const u = rolled[r]!; const d = rolled[r + 1]!; const g = 2 * k; const h = k ? g - 1 : 2 * n - 1; const e = k ? g : 2 * n;
          const own = paint(k, r); const j = (k + n - 1) % n; const prev = paint(j, r);
          if (own) quad([A[r]![k]!, B[r]![k]!, B[r + 1]![k]!, A[r + 1]![k]!], [m[k]!, m[k]!, w[k]!, w[k]!], [u[g]!, u[g + 1]!, d[g + 1]!, d[g]!], own);
          if (bevel > 0 && own && prev) quad([B[r]![j]!, A[r]![k]!, A[r + 1]![k]!, B[r + 1]![j]!], [m[matt?.(k, r) ? k : j]!, m[k]!, w[k]!, w[matt?.(k, r + 1) ? k : j]!], [u[h]!, u[e]!, d[e]!, d[h]!], own);
        }
      }
    }
    const ring = (r: number): P3[] => {
      const out: P3[] = [];
      for (let k = 0; k < n; k++) for (const p of [A[r]![k]!, B[r]![k]!]) if (!out.length || dist(p, out[out.length - 1]!) > 1e-6) out.push(p);
      if (dist(out[0]!, out[out.length - 1]!) > 1e-6) out.push(out[0]!);
      return out;
    };
    return { first: ring(0), last: ring(rows.length - 1) };
  }

  /** Schließt einen Endring eben ab. `flip` für den ersten Ring eines Zuges. */
  cap(ring: readonly P3[], paint: Skin, flip = false, ao: AoAt = 1, flap = 0): this {
    const c: [number, number, number] = [0, 0, 0]; const m = ring.length - 1;
    for (let i = 0; i < m; i++) for (let k = 0; k < 3; k++) c[k as 0 | 1 | 2] += ring[i]![k as 0 | 1 | 2] / m;
    return this.fan(flip ? [...ring].reverse() : ring, c, paint, ao, flap);
  }

  /** Quader mit abgeschrägter Oberseite, für Aggregate und Leisten. */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, paint: Skin, slope = 0.02, top: Skin = paint, flap = 0): this {
    const c = Math.min(slope, (x1 - x0) * 0.4, (z1 - z0) * 0.4);
    const ring = (y: number, i: number): P3[] => [[x0 + i, y, z0 + i], [x0 + i, y, z1 - i], [x1 - i, y, z1 - i], [x1 - i, y, z0 + i]];
    const e = this.loft([ring(y0, 0), ring(y1 - c, 0), ring(y1, c)], () => paint, { crease: [1], flap });
    return this.cap(e.last, top, false, 1, flap);
  }

  /** Querträger: ein Profil von oben vorn über hinten nach unten, je Punkt y, z, linkes und rechtes Ende. Vorn bleibt er offen. */
  bar(profile: readonly Station[], paint: (face: number) => Skin, ends?: Skin): this {
    for (let i = 0; i + 1 < profile.length; i++) this.patch([profile[i]!, profile[i + 1]!].map(([y, z, l, r]): P3[] => [[r, y, z], [l, y, z]]), paint(i));
    if (!ends) return this;
    const right = profile.map(([y, z, , r]): P3 => [r, y, z]); const left = profile.map(([y, z, l]): P3 => [l, y, z]);
    return this.cap([...right, right[0]!], ends).cap([...left, left[0]!], ends, true);
  }

  /** Schließt einen Ring mit einem Fächer. */
  fan(ring: readonly P3[], centre: P3, paint: Skin, ao: AoAt = 1, flap = 0): this {
    return this.patch([ring, ring.map(() => centre)], paint, ao, flap);
  }

  /** Nimmt die rechte Hälfte und ergänzt die linke. `swap` ordnet der linken Seite andere Klappen zu. */
  mirrored(other: Shell, swap: (flap: number) => number = (f) => f): this {
    const flip = (v: Vert): Vert => ({ p: [-v.p[0], v.p[1], v.p[2]], n: [-v.n[0], v.n[1], v.n[2]], ao: v.ao, t: v.t });
    for (const t of other.tris) {
      this.tris.push(t, { v: [flip(t.v[0]), flip(t.v[2]), flip(t.v[1])], skin: t.skin, flap: swap(t.flap), chart: t.chart, mirror: !t.mirror });
    }
    return this;
  }

  add(other: Shell): this { for (const t of other.tris) this.tris.push(t); return this; }

  /**
   * Schneidet ein konvexes Vieleck in die Haut und färbt das Innere um. Ohne Farbe bleibt der Lack, `flap` macht das Stück beweglich.
   * `axis` ist die Blickrichtung, `sign` die Seite, von der aus gestempelt wird.
   */
  stamp(axis: 0 | 1 | 2, sign: number, poly: readonly P2[], paint: Skin | null, only: (t: Tri) => boolean, flap = 0): this {
    const u = axis === 0 ? 2 : 0; const w = axis === 1 ? 2 : 1;
    let area = 0;
    for (let i = 0; i < poly.length; i++) { const a = poly[i]!; const b = poly[(i + 1) % poly.length]!; area += a[0] * b[1] - a[1] * b[0]; }
    const planes = poly.map((a, i) => {
      const b = poly[(i + 1) % poly.length]!;
      const dx = b[0] - a[0]; const dy = b[1] - a[1]; const l = Math.hypot(dx, dy) * Math.sign(area);
      return [-dy / l, dx / l, (a[0] * dy - a[1] * dx) / l] as const;
    });
    const out: Tri[] = [];
    for (const t of this.tris) {
      if ((t.v[0].n[axis] + t.v[1].n[axis] + t.v[2].n[axis]) * sign < 0.25 || !only(t)) { out.push(t); continue; }
      let inside: Vert[] = [...t.v];
      const rest: Vert[][] = [];
      for (const [nx, ny, d] of planes) {
        const keep: Vert[] = []; const cut: Vert[] = [];
        const dist = inside.map((v) => { const s = v.p[u] * nx + v.p[w] * ny + d; return Math.abs(s) < 1e-5 ? 0 : s; });
        for (let i = 0; i < inside.length; i++) {
          const k = (i + 1) % inside.length;
          const a = inside[i]!; const b = inside[k]!; const da = dist[i]!; const db = dist[k]!;
          if (da >= 0) keep.push(a);
          if (da <= 0) cut.push(a);
          if (da * db < 0) {
            // Immer in derselben Richtung rechnen, dann treffen sich Nachbardreiecke genau
            const m = key(a.p) < key(b.p) ? lerpVert(a, b, da / (da - db)) : lerpVert(b, a, db / (db - da));
            keep.push(m); cut.push(m);
          }
        }
        if (cut.length > 2 && dist.some((s) => s < 0)) rest.push(cut);
        inside = dist.some((s) => s > 0) ? keep : [];
        if (inside.length < 3) break;
      }
      if (inside.length < 3) { out.push(t); continue; }
      const emit = (f: Vert[], s: Skin, flap: number): void => {
        for (let i = 1; i + 1 < f.length; i++) out.push({ ...t, v: [f[0]!, f[i]!, f[i + 1]!], skin: s, flap });
      };
      emit(inside, paint ?? t.skin, flap || t.flap);
      for (const f of rest) emit(f, t.skin, t.flap);
    }
    this.tris = out;
    return this;
  }

  /**
   * Merkt sich, wo zwei Lacke aneinanderstoßen. Der Shader mischt sie dort über einen Bildpunkt, sonst treppen die Streifen:
   * Das Bild hat keine Kantenglättung für Geometrie. `line` gibt für Kanten mitten in einer Fläche den Lack dahinter und den Abstand.
   */
  outline(line: (t: Tri) => Rim | undefined): this {
    const edges = new Map<string, Tri[]>(); const name = (a: Vert, b: Vert): string => `${key(a.p)}|${key(b.p)}`;
    for (const t of this.tris) if (coat(t.skin)) for (let i = 0; i < 3; i++) { const k = name(t.v[i]!, t.v[(i + 1) % 3]!); const e = edges.get(k); if (e) e.push(t); else edges.set(k, [t]); }
    for (const t of this.tris) {
      if (!coat(t.skin)) continue;
      const area = Math.hypot(...cross(sub(t.v[1].p, t.v[0].p), sub(t.v[2].p, t.v[0].p))); const far: P2 = [FAR, FAR];
      const d: [P2, P2, P2] = [far, far, far]; let to: Skin | null = null; let n = 0;
      for (let i = 0; i < 3 && n < 2; i++) {
        const a = t.v[i]!; const b = t.v[(i + 1) % 3]!; const other = edges.get(name(b, a))?.find((o) => coat(o.skin) !== coat(t.skin));
        if (!other || (to && coat(to) !== coat(other.skin))) continue;
        const h = Math.min(area / dist(a.p, b.p), FAR); const slot = n++; to = other.skin;
        for (let j = 0; j < 3; j++) { const x = j === (i + 2) % 3 ? h : 0; d[j as 0 | 1 | 2] = slot ? [d[j]![0], x] : [x, FAR]; }
      }
      const rim = to ? { to, d } : line(t); if (rim) t.rim = rim;
    }
    return this;
  }

  /** Teilt Kanten dort, wo ein Nachbar schon einen Punkt hat: sonst blitzt es an den Schnitten durch. */
  seal(): this {
    for (let pass = 0; pass < 6; pass++) {
      const ids = new Map<number, number>(); const edges = new Set<number>(); const loose = new Map<number, P3>();
      const id = (p: P3): number => { const k = key(p); let i = ids.get(k); if (i === undefined) ids.set(k, i = ids.size); return i; };
      const corners = this.tris.map((t) => [id(t.v[0].p), id(t.v[1].p), id(t.v[2].p)] as const);
      const open = (a: number, b: number): boolean => !edges.has(b * 65536 + a);
      for (const c of corners) for (let i = 0; i < 3; i++) edges.add(c[i]! * 65536 + c[(i + 1) % 3]!);
      this.tris.forEach((t, n) => {
        const c = corners[n]!;
        for (let i = 0; i < 3; i++) {
          const k = (i + 1) % 3;
          if (open(c[i]!, c[k]!)) { loose.set(c[i]!, t.v[i]!.p); loose.set(c[k]!, t.v[k]!.p); }
        }
      });
      const points = [...loose.values()].sort((a, b) => a[2] - b[2]);
      const from = (z: number): number => { let lo = 0; let hi = points.length; while (lo < hi) { const m = (lo + hi) >> 1; if (points[m]![2] < z) lo = m + 1; else hi = m; } return lo; };
      const out: Tri[] = [];
      let hits = 0;
      for (const [n, t] of this.tris.entries()) {
        let done = false;
        for (let i = 0; i < 3 && !done; i++) {
          const a = t.v[i]!; const b = t.v[(i + 1) % 3]!; const c = t.v[(i + 2) % 3]!;
          if (!open(corners[n]![i]!, corners[n]![(i + 1) % 3]!)) continue;
          const d = sub(b.p, a.p); const l2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
          const on: (readonly [number, P3])[] = [];
          const end = Math.max(a.p[2], b.p[2]) + 3e-4;
          for (let q = from(Math.min(a.p[2], b.p[2]) - 3e-4); q < points.length && points[q]![2] <= end; q++) {
            const p = points[q]!;
            const e = sub(p, a.p); const s = (e[0] * d[0] + e[1] * d[1] + e[2] * d[2]) / l2;
            if (s < 1e-4 || s > 1 - 1e-4) continue;
            if (Math.hypot(e[0] - d[0] * s, e[1] - d[1] * s, e[2] - d[2] * s) < 2e-4) on.push([s, p]);
          }
          if (!on.length) continue;
          on.sort((x, y) => x[0] - y[0]);
          let last = a;
          for (const [s, p] of on) {
            if (key(last.p) === key(p)) continue;
            const m: Vert = { ...lerpVert(a, b, s), p };
            out.push({ ...t, v: [last, m, c] });
            last = m;
          }
          out.push({ ...t, v: [last, b, c] });
          done = true; hits++;
        }
        if (!done) out.push(t);
      }
      this.tris = out;
      if (!hits) break;
    }
    return this;
  }

  /**
   * Legt die Abwicklungen dicht in ein Quadrat von `size` Pixeln: zeilenweise, hohe zuerst, im größten Maßstab, der passt.
   * Rechte und linke Hälfte teilen sich ihren Platz. Gibt je Flächenstück Maßstab und Versatz zurück.
   */
  private pack(size: number, gap: number): Map<number, readonly [number, number, number]> {
    const box = new Map<number, [number, number, number, number]>();
    for (const t of this.tris) for (const v of t.v) {
      const b = box.get(t.chart);
      if (!b) box.set(t.chart, [v.t[0], v.t[1], v.t[0], v.t[1]]);
      else { b[0] = Math.min(b[0], v.t[0]); b[1] = Math.min(b[1], v.t[1]); b[2] = Math.max(b[2], v.t[0]); b[3] = Math.max(b[3], v.t[1]); }
    }
    const mm = (x: number): number => Math.round(x * 1e3) / 1e3;
    const list = [...box].map(([id, b]) => ({ id, x: b[0], y: b[1], w: mm(b[2] - b[0]), h: mm(b[3] - b[1]) })).sort((a, b) => b.h - a.h || b.w - a.w || a.id - b.id);
    for (let scale = size; ; scale = Math.floor(scale * 0.985)) {
      const place = new Map<number, readonly [number, number, number]>();
      // Regale: Jedes Stück kommt in das erste, in dem noch Platz ist
      const shelves: { y: number; h: number; x: number }[] = []; let top = 0; let fits = true;
      for (const c of list) {
        const w = Math.ceil(c.w * scale) + gap * 2; const h = Math.ceil(c.h * scale) + gap * 2;
        let shelf = shelves.find((q) => q.h >= h && q.x + w <= size);
        if (!shelf) { if (top + h > size || w > size) { fits = false; break; } shelf = { y: top, h, x: 0 }; shelves.push(shelf); top += h; }
        place.set(c.id, [scale, shelf.x + gap - c.x * scale, shelf.y + gap - c.y * scale]);
        shelf.x += w;
      }
      if (fits) return place;
    }
  }

  /** `size` ist die Kantenlänge der gebackenen Textur, 0 ohne. `hide` lässt Flächen weg, `lift` hebt sie an, beides ohne die Packung zu ändern. */
  geometry(size: number, hide: (t: Tri) => boolean, lift: (t: Tri) => number = () => 0): BufferGeometry {
    const place = size ? this.pack(size, size > 1024 ? 4 : size > 512 ? 3 : 2) : null; const bake: number[] = [];
    const index: number[] = []; const seen = new Map<string, number>();
    const pos: number[] = []; const nrm: number[] = []; const col: number[] = []; const surf: number[] = []; const id: number[] = []; const map: number[] = []; const rim: number[] = [];
    // Dunkle Farben brauchen Stufen: als Wurzel gespeichert, im Shader quadriert
    const byte = (x: number): number => Math.round(clamp01(x) * 255);
    for (const t of this.tris) {
      const [ka, kb, kc] = [key(t.v[0].p), key(t.v[1].p), key(t.v[2].p)];
      if (ka === kb || kb === kc || kc === ka || hide(t)) continue;
      const s = t.skin; const cloth = woven(s) ? fold(t) : -1; const at = mapping(t); const spot = place?.get(t.chart) ?? [0, 0, 0];
      for (const [c, v] of t.v.entries()) {
        const e = t.rim ? t.rim.d[c]!.map((x) => Math.round((clamp01(x / FAR * 0.5 + 0.5)) * 65535)) : [65535, 65535]; const to = t.rim ? coat(t.rim.to) : 0;
        const n = unit(v.n).map((x) => Math.round(x * 127)); const rgb = s === HOT ? temper(v.p[2]) : s.rgb;
        const k = `${key(v.p)}|${n.join()}|${rgb.join()}|${s.slot}|${s.gloss}|${s.rough}|${s.glow}|${t.flap}|${byte(v.ao)}|${at}|${cloth}|${to}|${e.join()}|${place ? `${t.chart}|${v.t.map((x) => Math.round(x * 1e4)).join()}|${t.mirror}` : ''}`;
        let i = seen.get(k);
        if (i === undefined) {
          i = pos.length / 3; seen.set(k, i);
          pos.push(v.p[0], v.p[1] + lift(t), v.p[2]); nrm.push(n[0]!, n[1]!, n[2]!, 0);
          col.push(byte(Math.sqrt(rgb[0])), byte(Math.sqrt(rgb[1])), byte(Math.sqrt(rgb[2])), byte(v.ao));
          surf.push(byte(s.gloss), byte(s.rough / 8), woven(s) ? 255 : 0, to); rim.push(e[0]!, e[1]!);
          const [mu, mv] = cloth < 0 ? mapPoint(at, v.p) : clothPoint(cloth, v.p); map.push(Math.round(clamp01(mu) * 65535), Math.round(clamp01(mv) * 65535));
          bake.push(...[0, 1].map((q) => Math.round(clamp01((v.t[q]! * spot[0] + spot[q + 1]!) / (size || 1)) * 65535)));
          id.push(s.slot, t.flap, s.glow, t.flap ? 1 : t.mirror ? 0 : 2);
        }
        index.push(i);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Int8Array(nrm), 4, true));
    g.setAttribute('aColor', new BufferAttribute(new Uint8Array(col), 4, true));
    g.setAttribute('aSurf', new BufferAttribute(new Uint8Array(surf), 4, true));
    g.setAttribute('aId', new BufferAttribute(new Uint8Array(id), 4));
    if (size) g.setAttribute('aRim', new BufferAttribute(new Uint16Array(rim), 2, true));
    g.setAttribute('aMap', new BufferAttribute(new Uint16Array(map), 2, true));
    if (place) g.setAttribute('aBake', new BufferAttribute(new Uint16Array(bake), 2, true));
    g.setIndex(new BufferAttribute(pos.length / 3 < 65536 ? new Uint16Array(index) : new Uint32Array(index), 1));
    g.boundingSphere = new Sphere(new Vector3(0, 0.1, 0), 4.4);
    return g;
  }
}

// ---------------------------------------------------------------- Zeichnung: Fugen, Schrift, Gebrauchsspuren

/** Startnummer des Spielers. Die Gegner tragen keine. */
export const RACE_NUMBER = '25';
/** Aufteilung der Textur in Pixeln: oben die Draufsicht, darunter die rechte und die linke Seitenansicht. */
const MAP = { w: 1024, h: 2048, top: 222, side: 138, right: 1650, left: 1850, x: 2.3, z: 3.85, y: 0.85 } as const;
type Mapping = 0 | 1 | 2 | 3;
/** 0 keine Zeichnung, 1 Draufsicht, 2 rechte Seite, 3 linke Seite. */
function mapping(t: Tri): Mapping {
  if (t.skin.glow || t.skin === VOID || t.skin === STEEL || t.skin === BRUSHED || t.skin === SHEET || t.skin === CARBON || t.skin === DARK || t.skin === HOT || t.skin === FIN_SKIN || t.skin === FIN_TRIM || t.skin === FIN_BLUE) return 0;
  const x = t.v[0].n[0] + t.v[1].n[0] + t.v[2].n[0]; const y = t.v[0].n[1] + t.v[1].n[1] + t.v[2].n[1];
  return y > 1.2 ? 1 : t.skin === METAL ? 0 : x > 1.1 ? 2 : x < -1.1 ? 3 : 0;
}
/** Richtung, aus der das Carbongewebe auf ein Dreieck gelegt wird: die Achse, der es am meisten zugewandt ist. */
function fold(t: Tri): number {
  const n = [0, 1, 2].map((i) => Math.abs(t.v[0].n[i]! + t.v[1].n[i]! + t.v[2].n[i]!)); return n[1]! >= n[0]! && n[1]! >= n[2]! ? 1 : n[0]! > n[2]! ? 0 : 2;
}
/** Lage im Gewebe: Meter, verschoben und durch 8 geteilt, damit alles zwischen 0 und 1 liegt. */
const clothPoint = (axis: number, p: P3): P2 => [((axis === 0 ? p[2] : p[0]) + 4) / 8, ((axis === 1 ? p[2] : p[1]) + 4) / 8];
function mapPoint(at: Mapping, p: P3): P2 {
  if (at === 0) return [0.5, 1646 / MAP.h];
  if (at === 1) return [((p[0] + MAP.x) * MAP.top) / MAP.w, ((p[2] + MAP.z) * MAP.top) / MAP.h];
  return [((at === 2 ? MAP.z - p[2] : p[2] + MAP.z) * MAP.side) / MAP.w, ((at === 2 ? MAP.right : MAP.left) + (MAP.y - p[1]) * MAP.side) / MAP.h];
}

/** Eigene eckige Ziffern: Striche auf einem Raster von 4 x 6. Die 2 hat eine Schräge, damit sie nicht wie eine gespiegelte 5 aussieht. */
const GLYPHS: Record<string, string> = { 2: '0,0 4,0 4,2.5 0,4.6 0,6 4,6', 5: '4,0 0,0 0,2.7 4,2.7 4,6 0,6' };

let drawing: CanvasTexture | null = null;
/** Rot: 0,5 neutral, darunter Fuge, darüber blankes Metall. Nur für den Spieler: Grün graue Trennlinien und technische Zeichen, Blau die Nummer. */
/** `grooves`: nur Fugen fürs Backen. Die gemalten Schatten würden dort als Rillen gelesen. */
function drawingTexture(grooves = false): CanvasTexture {
  if (drawing && !grooves) return drawing;
  const canvas = document.createElement('canvas'); canvas.width = MAP.w; canvas.height = MAP.h;
  const g = canvas.getContext('2d')!;
  g.fillStyle = 'rgb(128,0,0)'; g.fillRect(0, 0, MAP.w, MAP.h);
  g.lineJoin = 'miter'; g.lineCap = 'butt';
  const SEAM = 'rgb(72,0,0)'; const DEEP = 'rgb(34,0,0)'; const MARK = 'rgb(128,220,0)'; const OWN = 'rgb(128,0,255)';
  const path = (pts: readonly P2[], close = false): void => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); };
  /** Ziffern, um die Mitte herum gesetzt. */
  const digits = (text: string, x: number, y: number, h: number, wide: number, bold: number): void => {
    const u = h / 6; const step = 5.7 * u * wide;
    g.save(); g.translate(x, y); g.translate((-text.length * step + 1.7 * u * wide) / 2, -h / 2);
    g.strokeStyle = OWN; g.lineWidth = h * bold;
    for (const ch of text) {
      path((GLYPHS[ch] ?? '').split(' ').map((p): P2 => { const [a, b] = p.split(','); return [Number(a) * u * wide, Number(b) * u]; })); g.stroke();
      g.translate(step, 0);
    }
    g.restore();
  };

  // Draufsicht, in Metern; `both` zeichnet gespiegelt mit
  const at = (x: number, z: number): P2 => [(x + MAP.x) * MAP.top, (z + MAP.z) * MAP.top];
  const both = (pts: readonly P2[], width = 2.2, color = SEAM): void => {
    g.strokeStyle = color; g.lineWidth = width;
    for (const s of [1, -1]) { path(pts.map(([x, z]) => at(x * s, z))); g.stroke(); }
  };
  const slot = (x: number, z: number, w: number, l: number, color = SEAM): void => {
    g.fillStyle = color;
    for (const s of [1, -1]) { const [a, b] = at(x * s, z); g.fillRect(a - (w * MAP.top) / 2, b, w * MAP.top, l * MAP.top); }
  };
  const line = (pts: readonly P2[], width: number, color: string): void => { g.strokeStyle = color; g.lineWidth = width; path(pts.map(([x, z]) => at(x, z))); g.stroke(); };
  // Fugen nur dort, wo man Bleche trennen würde: quer um den Bug, vom Kanzelrahmen zum Flügel, über den Sattel, vor und hinter der Gondelhaut
  both([[0, -2.66], [0.6, -2.66]]); both([[0.42, -0.89], [0.74, -0.70], [0.88, -0.70]]); both([[0.42, 0.19], [0.76, 0.36]]); both([[0.50, 1.90], [0.98, 1.90]]);
  both([[0.88, 0.80], [2.0, 0.90]]); both([[0.98, 2.60], [1.95, 2.60]]);
  // Flügel: Holm längs, dazu die Nasenleiste, an der auch das rote Feld endet
  both([[0.74, -1.98], [0.88, -0.70], [0.98, 0.45]]); both(EDGE_STRIP); both([[0.88, -0.70], [1.17, -0.70]]);
  // Einlauflippe und die Stöße der Farbfelder: das rechte Feld beginnt hinter der Lippe, das linke endet vor der Nummer
  both([[0.7, LIP(0.7)], [2.2, LIP(2.2)]]);
  if (!grooves) { line([[0.7, 0.95], [2.2, 1.40]], 2.2, SEAM); line([[-0.7, 1.86], [-2.2, 1.40]], 2.2, SEAM); }
  // Je Seite eine Luke auf Bug und Flügel, Lüftungsschlitze auf Flügel und Düsenkragen, ein versenkter Lufteinlass
  const hatch = (x: number, z: number, w: number, l: number, cut = 0.035): void => both([[x - w + cut, z - l], [x + w - cut, z - l], [x + w, z - l + cut], [x + w, z + l - cut], [x + w - cut, z + l], [x - w + cut, z + l], [x - w, z + l - cut], [x - w, z - l + cut], [x - w + cut, z - l]], 2);
  hatch(1.05, -0.46, 0.075, 0.13); hatch(0.20, -2.40, 0.08, 0.11, 0.02);
  for (let i = 0; i < 5; i++) slot(1.12, -0.145 + i * 0.045, 0.14, 0.020);
  for (const x of [1.20, 1.40, 1.60]) slot(x, 2.70, 0.05, 0.12, DEEP);
  g.fillStyle = DEEP; for (const k of [1, -1]) { path([[0.955, -1.24], [0.985, -1.02], [0.925, -1.02]].map(([x, z]) => at(x! * k, z!)), true); g.fill(); }
  // Nieten entlang Holm und Nasenleiste
  const rivets = (a: P2, b: P2, n: number): void => { g.fillStyle = SEAM; for (const k of [1, -1]) for (let i = 0; i <= n; i++) { const [x, y] = at(mix(a[0], b[0], i / n) * k, mix(a[1], b[1], i / n)); g.beginPath(); g.arc(x, y, 1.7, 0, 7); g.fill(); } };
  rivets([0.775, -1.92], [0.90, -0.78], 11); rivets([0.91, -0.62], [1.01, 0.38], 10); rivets([1.03, -0.91], [1.60, 0.27], 13); rivets([0.10, -2.70], [0.42, -2.70], 4);
  // Schatten in den Kehlen zwischen den Körpern
  if (!grooves) for (const [w, a] of [[34, 0.16], [22, 0.18], [12, 0.22]] as const) {
    const shade = `rgba(20,0,0,${a})`;
    both([[0.82, 0.5], [0.83, 0.9], [0.81, 2.2], [0.66, 3.2]], w, shade); both([[0.90, 0.2], [0.87, 1.0], [0.85, 1.7], [0.89, 3.1]], w, shade);
    both([[0.18, -1.9], [0.33, -1.4], [0.45, -0.6], [0.46, 0.2], [0.40, 0.9], [0.55, 1.3], [0.57, 2.6], [0.50, 3.2]], w * 0.7, shade);
  }
  // Nummer, dazu Trennlinie zwischen Weiß und Schwarz auf dem Bug und ein paar technische Zeichen ohne Text
  for (const k of [1, -1]) digits(RACE_NUMBER, ...at(1.40 * k, 2.17), 0.57 * MAP.top, 0.61, 0.13);
  line(NOSE_LINE, 4, MARK);
  g.fillStyle = MARK;
  for (const k of [1, -1]) {
    path([[0.50, -1.70], [0.56, -1.70], [0.53, -1.64]].map(([x, z]) => at(x! * k, z!)), true); g.fill(); // Pfeil zum Haubenriegel
    for (const i of [0, 1, 2]) { const [x, y] = at(1.05 * k, -0.29 + i * 0.035); g.fillRect(x - 11, y, 22, 2.5); } // Strichmarke an der Luke
  }
  // Seitenansichten
  for (const [side, top] of [[1, MAP.right], [-1, MAP.left]] as const) {
    const to = (z: number, y: number): P2 => [(side > 0 ? MAP.z - z : z + MAP.z) * MAP.side, top + (MAP.y - y) * MAP.side];
    const seam = (...pts: P2[]): void => { g.strokeStyle = SEAM; g.lineWidth = 1.6; path(pts.map(([z, y]) => to(z, y))); g.stroke(); };
    seam([0.90, 0.45], [0.90, -0.45]); seam([2.6, 0.45], [2.6, -0.45]); seam([-2.66, 0.3], [-2.66, -0.5]);
    if (!grooves) { const z = side > 0 ? 1.32 : 1.46; seam([z, 0.1], [z - 0.20, -0.5]); }
  }
  drawing = new CanvasTexture(canvas);
  drawing.flipY = false; drawing.colorSpace = NoColorSpace; drawing.anisotropy = 4;
  drawing.minFilter = LinearMipmapLinearFilter; drawing.magFilter = LinearFilter;
  return drawing;
}

// ---------------------------------------------------------------- Rumpfform

/** Monotone kubische Kurve durch Stützstellen: keine Überschwinger zwischen den Spanten. */
function curve(keys: readonly P2[]): (x: number) => number {
  const n = keys.length;
  const slope = keys.map((_, i) => {
    if (i === 0 || i === n - 1) { const [x0, y0] = keys[i ? i - 1 : 0]!; const [x1, y1] = keys[i || 1]!; return (y1 - y0) / (x1 - x0); }
    const [x0, y0] = keys[i - 1]!; const [x1, y1] = keys[i]!; const [x2, y2] = keys[i + 1]!;
    const a = (y1 - y0) / (x1 - x0); const b = (y2 - y1) / (x2 - x1);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (x) => {
    if (x <= keys[0]![0]) return keys[0]![1];
    if (x >= keys[n - 1]![0]) return keys[n - 1]![1];
    let i = 0;
    while (x > keys[i + 1]![0]) i++;
    const [x0, y0] = keys[i]!; const [x1, y1] = keys[i + 1]!; const h = x1 - x0; const t = (x - x0) / h;
    const t2 = t * t; const t3 = t2 * t;
    return y0 * (2 * t3 - 3 * t2 + 1) + slope[i]! * h * (t3 - 2 * t2 + t) + y1 * (3 * t2 - 2 * t3) + slope[i + 1]! * h * (t3 - t2);
  };
}

/** Grenze zwischen Weiß und Schwarz auf dem Bug (x, z): schräg von rechts vorn zur linken Kante der Kanzel. */
const NOSE_LINE: readonly P2[] = [[0.24, -4], [-0.16, -1.94]];
/** Rotes Feld an der Vorderkante, innen begrenzt (x, z). */
const EDGE_STRIP: readonly P2[] = [[1.05, -2.0], [1.05, -0.96], [1.72, 0.44]];
/** Hinterkante der Einlauflippe. */
const LIP = (x: number): number => 0.36 + (x - 0.7) * 0.067;

const TAIL = 3.22;
/** Rumpfquerschnitt rechts: Kiel, breiteste Stelle, Schulter, Deckkante. Je Zeile: z, x und y der vier Ecken. */
type Rows = readonly (readonly number[])[];
/** Nase des Spielers: ein Meißel mit gerader Schneide. */
const CHISEL: Rows = [
  [-3.70, 0.135, -0.350, 0.200, -0.318, 0.190, -0.268, 0.135, -0.250],
  [-3.40, 0.205, -0.385, 0.305, -0.285, 0.262, -0.180, 0.170, -0.150],
  [-2.90, 0.280, -0.425, 0.440, -0.228, 0.375, -0.066, 0.250, -0.004],
];
/** Nase der Gegner: läuft spitz zu. */
const SPIKE: Rows = [
  [-3.80, 0.030, -0.335, 0.050, -0.308, 0.040, -0.284, 0.024, -0.274],
  [-3.40, 0.165, -0.385, 0.265, -0.280, 0.222, -0.188, 0.150, -0.150],
  [-2.90, 0.265, -0.425, 0.430, -0.228, 0.365, -0.072, 0.258, -0.010],
];
const BODY: Rows = [
  [-2.30, 0.34, -0.45, 0.56, -0.18, 0.48, 0.03, 0.345, 0.11],
  [-1.20, 0.39, -0.49, 0.67, -0.12, 0.575, 0.17, 0.41, 0.25],
  [0.0, 0.46, -0.50, 0.78, -0.07, 0.675, 0.27, 0.475, 0.345],
  [1.1, 0.50, -0.50, 0.82, -0.04, 0.71, 0.33, 0.52, 0.41],
  [2.2, 0.48, -0.47, 0.80, -0.02, 0.68, 0.34, 0.50, 0.42],
  [TAIL, 0.40, -0.38, 0.62, -0.03, 0.55, 0.27, 0.42, 0.345],
];
const lines = (nose: Rows): ((z: number) => number)[] => range(1, 8, 7).map((c) => curve([...nose, ...BODY].map((r): P2 => [r[0]!, r[c]!])));
const PLAYER_HULL = lines(CHISEL); const FLEET_HULL = lines(SPIKE);
/** Der Rumpf, an dem gerade gebaut wird. buildShip stellt um. */
let hullAt = PLAYER_HULL;
const half = (z: number): P2[] => [0, 2, 4, 6].map((c): P2 => [hullAt[c]!(z), hullAt[c + 1]!(z)]);
/** Höhe des Decks auf der Mittellinie. */
const deckY = (z: number): number => hullAt[7]!(z);

/** Ganzer Ring aus der rechten Hälfte, gegen den Uhrzeigersinn von hinten gesehen, unten beginnend. */
const whole = (right: readonly P2[], z: number): P3[] => [...right.map(([x, y]): P3 => [x, y, z]), ...[...right].reverse().map(([x, y]): P3 => [-x, y, z])];

type Level = 0 | 1 | 2 | 3;
const pick = <T>(level: Level, ...of: readonly T[]): T => of[Math.min(level, of.length - 1)]!;

/** Wie weit die Stirn der Schneide hinter ihrer Oberkante liegt: Ecken schräg gekappt, nach unten leicht unterschnitten. */
const cutBack = (x: number, y: number): number => Math.max(0, x - 0.135) + Math.max(0, -0.25 - y) * 0.3;
/** Rumpfring des Spielers. Zur Schneide hin rücken seine Ecken auf ihren eigenen Rumpfkanten nach hinten, so bleibt der Umriss glatt. */
const cutRing = (z: number): P3[] => {
  const right = [0, 2, 4, 6].map((c): P3 => {
    const far = 1 - smooth(CHISEL[0]![0]!, -2.9, z); let q = z;
    for (let i = 0; i < 12; i++) q = z + far * cutBack(hullAt[c]!(q), hullAt[c + 1]!(q));
    return [hullAt[c]!(q), hullAt[c + 1]!(q), q];
  });
  return [...right, ...[...right].reverse().map(([x, y, q]): P3 => [-x, y, q])];
};

function buildFuselage(s: Shell, level: Level): void {
  const NOSE = (level === 0 ? CHISEL : SPIKE)[0]![0]!;
  const zs = pick<number[]>(level, [NOSE, -3.54, -3.3, -3.1, -2.7, -2.3, -1.75, -1.2, -0.6, 0, 0.55, 1.1, 1.65, 2.2, 2.75, TAIL], [NOSE, -3.4, -2.9, -2.3, -1.2, 0, 1.1, 2.2, TAIL], [NOSE, -3.2, -2.3, -1.2, 1.1, TAIL], [NOSE, -2.6, 0, TAIL]);
  const e = s.loft(zs.map((z) => (level === 0 ? cutRing(z) : whole(half(z), z))), (k) => {
    if (k === 7) return DARK;
    if (k === 0 || k === 6) return DARK;
    return k === 1 || k === 5 ? BASE : MAIN;
  }, { bevel: pick(level, 0.026, 0.055, 0) });
  s.cap(e.last, METAL);
  // Stirn der Schneide: drei ebene Flächen. Im Ring liegen je Ecke zwei Punkte, 15, 0 bis 6 rechts und 7 bis 14 links
  if (level > 0) s.cap(e.first, DARK, true);
  else for (const face of [[15, 6, 7, 14], [15, 0, 1, 2, 3, 4, 5, 6], [7, 8, 9, 10, 11, 12, 13, 14]]) s.cap([...face, face[0]!].map((i) => e.first[i]!), EDGE, true);

  // Kragen um das Glas, dann die Kanzel selbst: fünf ebene Scheiben je Abschnitt
  const cab = (z: number, grow: number): P3[] => {
    const w = cabHalf(z) + grow; const h = cabRise(z); const y = deckY(z);
    return whole([[w, y - 0.10], [w * 0.90, y + h * 0.48], [w * 0.47, y + h]], z);
  };
  const glass = pick<number[]>(level, [-1.85, -1.45, -1.0, -0.94, -0.35, 0.1, 0.48, 0.55, 0.95, 1.02, 1.42], [-1.85, -1.0, -0.94, -0.2, 0.48, 0.55, 0.95, 1.02, 1.42], [-1.85, -0.9, -0.1, 1.02, 1.42], [-1.85, -0.2, 1.42]);
  const frame = (r: number): boolean => { const a = glass[r]!; return a === -1.0 || a === 0.48 || a === 0.95; };
  const shut = s.loft(glass.map((z) => cab(z, 0)), (k, r) => (k === 5 ? null : level < 2 && frame(r) ? METAL : GLASS), { bevel: pick(level, 0.016, 0.016, 0) });
  s.cap(shut.last, METAL);
  if (level < 2) {
    const zc = pick<number[]>(level, [-2.02, -1.85, -1.4, -0.8, -0.2, 0.4, 1.0, 1.44], [-2.02, -1.0, -0.2, 0.6, 1.44]);
    const e2 = s.loft(zc.map((z) => { const w = cabHalf(z) + 0.055; const y = deckY(z); const h = smooth(-2.02, -1.6, z); return whole([[w + 0.03, y - 0.12], [w + 0.03, y + 0.012 * h], [w - 0.052, y + 0.088 * h]], z); }), (k) => (k === 5 ? null : METAL), { bevel: 0.014 });
    s.cap(e2.last, METAL);
  }
}
const cabHalf = curve([[-2.02, 0.07], [-1.85, 0.12], [-1.35, 0.255], [-0.6, 0.365], [0.1, 0.385], [0.8, 0.335], [1.44, 0.235]]);
const cabRise = curve([[-2.02, 0.0], [-1.85, 0.025], [-1.35, 0.13], [-0.6, 0.275], [-0.1, 0.330], [0.45, 0.335], [1.0, 0.275], [1.44, 0.17]]);

/** Maschinenrücken: zwei lackierte Holme, dazwischen Aggregate, Rohre und Rippen. */
function buildSpine(s: Shell, level: Level): void {
  const d = (z: number): number => deckY(z);
  // Holme: beginnen flach an der Kanzel und laufen als zwei Klingen über das Heck hinaus
  const rail = new Shell();
  const rise = curve([[0.75, -0.03], [1.5, 0.10], [2.6, 0.15], [2.9, 0.13], [3.40, -0.07]]);
  const zs = pick<number[]>(level, [0.75, 1.1, 1.5, 2.0, 2.6, 2.9, 3.15, 3.40], [0.75, 1.5, 2.6, 2.9, 3.40], [0.75, 1.5, 2.8, 3.40], [0.75, 2.2, 3.40]);
  const e = rail.loft(zs.map((z): P3[] => {
    const y = d(Math.min(z, TAIL)); const h = rise(z); const t = smooth(2.8, 3.4, z) * 0.10; const i = mix(0.42, 0.225, smooth(0.75, 1.5, z)); const o = 0.53 - t;
    return [[o + 0.03, y - 0.16, z], [o, y + h * 0.72, z], [o - 0.09, y + h, z], [i + 0.03, y + h, z], [i, y - 0.05, z], [i + 0.05, y - 0.16, z]];
  }), (k) => (k === 5 ? DARK : k === 4 || k === 3 ? METAL : BASE), { bevel: pick(level, 0.045, 0.045, 0) });
  rail.cap(e.last, METAL);
  s.mirrored(rail);
  if (level > 1) return;
  // Nacken: führt die Kanzellinie weiter und fällt dann in den Schacht ab
  const neck = s.loft([[1.36, 0.215, 0.175], [1.52, 0.205, 0.180], [1.70, 0.165, 0.140], [1.78, 0.150, 0.075]].map(([z, w, h]) => whole([[w!, d(z!) - 0.06], [w! * 0.94, d(z!) + h! * 0.55], [w! * 0.52, d(z!) + h!]], z!)), (k) => (k === 5 ? null : NECK), { bevel: pick(level, 0.018, 0.018) });
  s.cap(neck.last, DARK);
  if (level === 1) {
    s.box(-0.13, 0.13, d(2) - 0.05, d(2) + 0.10, 1.86, 2.18, METAL, 0.04); s.box(-0.055, 0.055, d(2.4) - 0.05, d(2.4) + 0.06, 2.22, 2.66, HOVER, 0.01);
    s.box(-0.14, 0.14, d(2.8) - 0.05, d(2.8) + 0.09, 2.70, 3.12, METAL, 0.05, DARK); return;
  }
  /** Liegender Zylinder längs, mit Deckeln. */
  const drum = (to: Shell, x: number, y: number, r: number, z0: number, z1: number, paint: Skin, ends: Skin, n = 10): void => {
    const e = to.loft([z0, z0 + r * 0.3, z1 - r * 0.3, z1].map((z, i) => circle(x, y, z, i % 3 ? r : r * 0.72, n).slice(0, n)), () => paint, { crease: [1, 2] });
    to.cap(e.first, ends, true).cap(e.last, ends);
  };
  const gear = new Shell();
  // Druckspeicher mit Schellen
  drum(gear, 0.098, d(2) + 0.045, 0.052, 1.84, 2.18, STEEL, DARK);
  for (const z of [1.92, 2.08]) gear.box(0.034, 0.162, d(2) - 0.05, d(2) + 0.108, z, z + 0.028, DARK, 0.012);
  // Kühlrippen, in der Mitte offen über dem glühenden Kern; jede zweite höher
  for (let i = 0; i < 6; i++) { const z = 2.25 + i * 0.072; gear.box(0.052, i % 2 ? 0.135 : 0.165, d(z) - 0.05, d(z) + (i % 2 ? 0.075 : 0.112), z, z + 0.030, i % 2 ? DARK : METAL, 0.012, i % 2 ? METAL : STEEL); }
  // Seitliche Kästen und Ventile hinter den Rippen
  gear.box(0.112, 0.178, d(2.8) - 0.05, d(2.8) + 0.070, 2.70, 2.88, DARK, 0.016, METAL);
  gear.box(0.125, 0.165, d(2.8) + 0.06, d(2.8) + 0.092, 2.75, 2.80, STEEL, 0.008);
  gear.box(0.03, 0.10, d(1.95) - 0.05, d(1.95) + 0.03, 1.79, 1.835, METAL, 0.008);
  s.mirrored(gear);
  s.box(-0.030, 0.030, d(2) - 0.05, d(2) + 0.085, 1.82, 2.20, METAL, 0.02, DARK);
  s.box(-0.018, 0.018, d(2) + 0.08, d(2) + 0.125, 1.96, 2.02, STEEL, 0.008);
  s.box(-0.055, 0.055, d(2.4) - 0.05, d(2.4) + 0.050, 2.22, 2.68, HOVER, 0.01);
  // Stehender Lader, dahinter der abgestufte Abschlussblock
  const lader = [[-0.04, 0.100], [0.085, 0.100], [0.105, 0.082], [0.105, 0.050], [0.085, 0.040]].map(([y, r]) => circle(0, 0, 0, r!, 14).slice(0, 14).map(([x, q]): P3 => [x, d(2.8) + y!, 2.79 - q]));
  s.cap(s.loft(lader, (_, r) => (r === 3 ? DARK : r === 2 ? STEEL : METAL), { crease: [1, 2, 3] }).last, VOID);
  s.box(-0.160, 0.160, d(3) - 0.06, d(3) + 0.055, 2.92, 3.19, METAL, 0.03, DARK);
  for (let i = 0; i < 3; i++) s.box(-0.125, 0.125, d(3) + 0.04, d(3) + 0.105 - i * 0.012, 2.95 + i * 0.075, 2.985 + i * 0.075, METAL, 0.012, STEEL);
  const pipe = new Shell();
  const tube = (z: number, x: number, y: number): P3[] => range(0, 5, 5).map((i): P3 => { const a = (i / 6) * Math.PI * 2; return [x + Math.cos(a) * 0.026, y + Math.sin(a) * 0.026, z]; });
  pipe.loft([[1.66, 0.12], [1.80, 0.185], [2.15, 0.19], [2.7, 0.19], [2.86, 0.13]].map(([z, x]) => tube(z!, x!, d(z!) + 0.045)), () => STEEL, { bevel: 0.008 });
  // Zwei dünnere Leitungen springen vom Nacken über die Druckspeicher zum Lader
  const hose = [[1.74, 0.060, 0.050], [1.84, 0.066, 0.118], [2.10, 0.050, 0.128], [2.24, 0.036, 0.100], [2.60, 0.036, 0.090], [2.72, 0.060, 0.050]] as const;
  pipe.loft(hose.map(([z, x, y]) => range(0, 4, 4).map((i): P3 => { const a = (i / 5) * Math.PI * 2; return [x + Math.cos(a) * 0.014, d(z) + y + Math.sin(a) * 0.014, z]; })), () => STEEL, { bevel: 0.005 });
  s.mirrored(pipe);
}

// ---------------------------------------------------------------- Gondeln

const NX = 1.40;
/** Schacht vorn, Düse hinten. */
const MOUTH = 0.30;
const POD_END = 2.94;
const POD: readonly P2[] = [[-0.28, -0.44], [0.26, -0.44], [0.53, -0.21], [0.575, 0.07], [0.36, 0.345], [-0.37, 0.425], [-0.54, 0.24], [-0.54, -0.22]];
const podX = curve([[MOUTH, 0.84], [0.8, 1.01], [1.5, 1.09], [2.2, 1.06], [POD_END, 0.89]]);
const podY = curve([[MOUTH, 0.85], [0.8, 1.03], [1.5, 1.12], [2.2, 1.11], [POD_END, 1.0]]);
/** Ecke k der rechten Gondel bei z. Das Maul ist schräg angeschnitten: Oberkante und Innenseite stehen vor. */
function pod(k: number, z: number, inset = 0): P3 {
  const [px, py] = POD[k]!; const x = px * podX(z) * (1 - inset); const y = py * podY(z) * (1 - inset);
  const rake = (0.36 * y - 0.30 * x) * (1 - smooth(MOUTH, 1.3, z));
  return [NX + x, y, z - rake];
}
const podRing = (z: number, inset = 0): P3[] => POD.map((_, k) => pod(k, z, inset));

interface Jet { x: number; y: number; r: number }
const POD_JET: Jet = { x: NX, y: -0.02, r: 0.335 };
/** Zwei große Triebwerke, immer gespiegelt. */
const JETS: readonly Jet[] = [{ ...POD_JET, x: -NX }, POD_JET];
const EXIT = 3.50;
const HEARTH = 3.0;

function buildPod(s: Shell, level: Level): void {
  const zs = pick<number[]>(level, [MOUTH, 0.5, 0.9, 1.3, 1.75, 2.2, 2.62, POD_END], [MOUTH, 0.8, 1.5, 2.2, 2.62, POD_END], [MOUTH, 0.9, 1.6, 2.62, POD_END], [MOUTH, 1.6, POD_END]);
  // Ein Zug: vom Verdichter durch den Trichter nach vorn, um die Lippe herum und außen nach hinten
  const flat = (z: number, k: number): P3[] => POD.map(([x, y]): P3 => [NX + x * k, y * k, z]);
  const inner = level < 3 ? [flat(1.15, 0.62), podRing(MOUTH, 0.10).map(([x, y, z]): P3 => [x, y, z + 0.03])] : [];
  const skip = inner.length;
  const e = s.loft([...inner, ...zs.map((z) => podRing(z))], (k, row) => {
    const r = row - skip;
    if (r < -1) return DARK;
    if (r < 0) return METAL;
    const z = zs[r]!;
    if (level < 3 && z >= 2.6) return METAL;
    return k === 7 || k === 0 || k === 1 ? DARK : k === 5 || k === 6 ? DECK : BASE;
  }, { bevel: pick(level, 0.10, 0.10, 0), crease: skip ? [1, 2] : [], ao: (p) => (level === 3 ? 1 : mix(0.4, 1, Math.hypot(p[0] - NX, p[1]) < 0.40 ? smooth(1.1, 0.2, p[2]) : 1)) });
  s.cap(e.last, DARK);
  s.cap(e.first, VOID, true);
  if (level < 2) {
    // Verdichter mit leuchtendem Ring; das Trennblech davor ist der Auslauf des Flügels
    const n = pick(level, 20, 12);
    s.patch([circle(NX, 0, 1.10, 0.17, n), circle(NX, 0, 1.10, 0.205, n)], HOVER);
    s.patch([circle(NX, 0, 0.92, 0.012, n), circle(NX, 0, 1.12, 0.17, n)], METAL);
  }
  buildNozzle(s, POD_JET, level);
}

const circle = (x: number, y: number, z: number, r: number, n: number): P3[] => range(0, n, n).map((i): P3 => { const a = (i / n) * Math.PI * 2; return [x + Math.cos(a) * r, y + Math.sin(a) * r, z]; });

/** Runde Schubdüse aus zwölf Lamellen um einen glühenden Schlund. */
function buildNozzle(s: Shell, j: Jet, level: Level): void {
  if (level === 3) { s.patch([circle(j.x, j.y, 2.9, 0.44, 8), circle(j.x, j.y, EXIT, 0.38, 8)], HOT); s.fan(circle(j.x, j.y, EXIT, 0.38, 8), [j.x, j.y, EXIT - 0.1], HEAT_MID); return; }
  const n = 12;
  // Ring je Lamelle: Anfang, Ende, zwei Punkte in der Fuge
  const petals = (z: number, r: number, deep: number): P3[] => Array.from({ length: n }, (_, i) => [[0.10, 0], [0.90, 0], [0.93, 1], [1.07, 1]].map(([t, g]): P3 => {
    const a = ((i + t!) / n) * Math.PI * 2; const q = r - g! * deep;
    return [j.x + Math.cos(a) * q, j.y + Math.sin(a) * q, z];
  })).flat();
  if (level < 2) {
    s.loft([circle(j.x, j.y, 2.84, 0.475, 24).slice(0, 24), circle(j.x, j.y, 3.0, 0.47, 24).slice(0, 24), circle(j.x, j.y, 3.03, 0.45, 24).slice(0, 24)], () => METAL, {});
    s.patch([circle(j.x, j.y, 3.03, 0.45, 24), circle(j.x, j.y, 3.03, 0.345, 24)], VOID); // nur ein Ring: dahinter liegt die Glut
    const rows = [petals(2.98, 0.415, 0.05), petals(3.10, 0.452, 0.05), petals(3.30, 0.436, 0.045), petals(EXIT, 0.378, 0.035)];
    s.loft(rows, (k) => (k % 4 === 0 ? HOT : k % 4 === 2 ? VOID : DARK), {});
    s.loft([petals(EXIT - 0.02, 0.352, 0.012), petals(EXIT, 0.378, 0.035)], () => HOT);
  } else s.patch([circle(j.x, j.y, 2.9, 0.46, 12), circle(j.x, j.y, 3.15, 0.45, 12), circle(j.x, j.y, EXIT, 0.378, 12), circle(j.x, j.y, EXIT, 0.352, 12)], HOT);
  // Schlund: von innen gesehen, hell am Grund
  const m = pick(level, 26, 20, 12);
  const deep = (p: P3): number => mix(1, 0.04, Math.sqrt(smooth(HEARTH, EXIT - 0.10, p[2])));
  s.patch([[EXIT - 0.02, 0.354], [mix(HEARTH, EXIT, 0.5), 0.345], [mix(HEARTH, EXIT, 0.2), 0.338], [HEARTH, 0.335]].map(([z, q]) => circle(j.x, j.y, z!, q!, m)), HEAT_WALL, deep);
  s.patch([circle(j.x, j.y, HEARTH, 0.335, m), circle(j.x, j.y, HEARTH, 0.29, m)], HEAT_EDGE);
  s.patch([circle(j.x, j.y, HEARTH, 0.29, m), circle(j.x, j.y, HEARTH, 0.21, m)], HEAT_MID, (p) => (Math.hypot(p[0] - j.x, p[1] - j.y) > 0.25 ? 0.55 : 1));
  s.fan(circle(j.x, j.y, HEARTH, 0.21, m), [j.x, j.y, HEARTH - 0.04], HEAT_CORE, (p) => (Math.hypot(p[0] - j.x, p[1] - j.y) > 0.1 ? 0.85 : 1));
}

/**
 * Verkleidung zwischen Rumpf und Gondel: ein durchgehender Sattel, der auf der Rumpfschulter beginnt, flach
 * durchhängt und oben auf der Gondel ausläuft. Vorn taucht er in Flügelhöhe aus der Haut auf.
 */
function buildShoulder(s: Shell, level: Level): void {
  const width = curve([[-0.75, 0.60], [-0.2, 0.80], [0.3, 0.92], [1.0, 0.94], [1.5, 1.12], [3.08, 1.10]]);
  const low = curve([[-0.75, -0.02], [-0.2, 0.09], [0.2, 0.165], [0.5, 0.20], [3.08, 0.20]]);
  const reach = curve([[-0.75, 0.60], [-0.2, 0.79], [0.25, 0.94], [0.7, 0.97], [1.2, 1.00], [2.5, 1.01], [3.08, 0.96]]);
  const up = curve([[-0.35, 0], [0.90, 1], [2.45, 1], [3.08, 0]]);
  const zs = pick<number[]>(level, [-0.75, -0.2, 0.2, 0.5, 0.85, 1.4, 2.1, 2.7, 3.08], [-0.75, -0.2, 0.4, 0.85, 1.6, 2.5, 3.08], [-0.75, 0.3, 1.0, 2.5, 3.08], [-0.75, 1.0, 3.08]);
  const cols = pick<number[]>(level, [1, 0.64, 0.28], [1, 0.45], [1, 0.45], [1]);
  const e = s.loft(zs.map((z): P3[] => {
    const w = width(z); const h = up(z); const xo = reach(z); const xi = 0.60;
    const a = pod(5, Math.max(z, 0.5)); const b = pod(6, Math.max(z, 0.5)); // Innenflanke der Gondel, daran läuft der Sattel aus
    const yo = mix(low(z) - 0.02, mix(b[1], a[1], clamp01((xo - b[0]) / (a[0] - b[0]))) - 0.005, h);
    const yi = mix(low(z) + 0.02, hullAt[5]!(z) - 0.004, h);
    return [[0.2, -0.43, z], [w - 0.16, -0.43, z], [w, -0.12, z], ...cols.map((t): P3 => [mix(xi, xo, t), mix(yi, yo, t * t) - 0.040 * h * Math.sin(Math.PI * t), z]), [0.2, yi, z]];
  }), (k) => (k === 3 + cols.length ? null : k < 2 ? DARK : k === 2 ? BASE : DECK), { bevel: pick(level, 0.06, 0.05, 0), matt: (k, r) => k === 3 && zs[r]! > 0.8 }); // unter der Gondel ohne Glanz: Er stand als helle Haarlinie in der Kehle
  const mid: P3 = [0.72, -0.14, 3.08];
  const inner = e.last.map((p): P3 => { const l = dist(p, mid); const t = Math.min(0.055 / l, 0.5); return [mix(p[0], mid[0], t), mix(p[1], mid[1], t), p[2]]; });
  s.patch([e.last, inner], BASE).cap(inner, STEEL);
  if (level < 2) buildBridge(s);
}

/** Heckschräge zwischen Mitte und Gondel: nimmt Neigung und Unterkante des Heckspiegels auf, zwei Rippen tragen hinüber. */
function buildBridge(s: Shell): void {
  const y0 = 0.125; const y1 = -0.290; const z0 = 3.075; const z1 = 3.235;
  const inner = (y: number): number => mix(0.34, 0.52, (y - y1) / (y0 - y1)); const outer = (y: number): number => mix(0.985, 0.925, (y - y1) / (y0 - y1));
  const at = (y: number, z: number): Station => [y, z, inner(y), outer(y)];
  s.bar([at(y0 + 0.03, z0 - 0.02), at(y0, z0 + 0.015), at(y1, z1), at(y1 - 0.045, z1), at(-0.42, z0 - 0.02)], (i) => (i === 1 ? SHEET : i === 3 ? METAL : BRUSHED), METAL);
  for (const [x, slant] of [[0.680, 0.30], [0.850, 0.12]] as const) {
    const rib = (y: number, z: number): Station => [y, z, x + slant * (y + 0.08) - 0.030, x + slant * (y + 0.08) + 0.030];
    s.bar([rib(y0 + 0.02, z0), rib(y0 - 0.02, z0 + 0.076), rib(y1 + 0.02, z1 + 0.036), rib(y1 - 0.03, z1 + 0.036), rib(y1 - 0.045, z1 - 0.02)], () => BRUSHED, METAL);
  }
}

// ---------------------------------------------------------------- Flossen

/** Löst sich vor der Kanzel aus der Bugflanke und trifft die vordere Außenecke der Gondel. */
const wingLead = curve([[0.42, -2.70], [0.50, -2.55], [0.60, -2.34], [0.76, -1.98], [1.00, -1.47], [1.34, -0.77], [1.62, -0.18], [1.87, 0.34]]);
const wingTrail = curve([[0.42, 0.70], [1.05, 0.70], [1.42, 0.62], [1.87, 0.52]]);
const wingTop = curve([[0.42, 0.165], [0.92, 0.135], [1.38, 0.090], [1.70, 0.045], [1.87, 0.030]]);
/**
 * Flügel in einem Stück mit dem Rumpf: Die Oberseite steigt in einer Hohlkehle bis auf die Rumpfschulter,
 * die Vorderkante steigt in einer Linie von der Bugflanke bis zur Ecke der Gondel, die Hinterkante verschwindet als Trennblech im Einlauf.
 */
function buildWing(s: Shell, level: Level): void {
  const xs = pick<number[]>(level, [0.42, 0.50, 0.60, 0.70, 0.80, 0.94, 1.10, 1.28, 1.46, 1.62, 1.76, 1.87], [0.42, 0.60, 0.80, 1.10, 1.50, 1.87], [0.42, 0.74, 1.34, 1.87], [0.42, 0.90, 1.87]);
  const fine = level < 2;
  const e = s.loft(xs.map((x): P3[] => {
    const a = wingLead(x); const b = wingTrail(x); const c = b - a; const t = wingTop(x); const lip = Math.min(0.20, c * 0.2);
    const root = (z: number): number => { const q = clamp01((x - hullAt[4]!(z) + 0.02) / 0.62); return (1 - q) * (1 - q) * (1 - q); };
    const rise = mix(hullAt[3]!(a) + 0.02, 0.045, smooth(0.42, 1.87, x));
    const edge = (z: number): P3 => [x, rise, z];
    const over = (z: number, h: number): P3 => [x, mix(rise + t * h, Math.max(rise + t * h, hullAt[5]!(z) - 0.012 - 0.06 * (1 - smooth(-2.3, -1.4, z))), root(z)), z];
    const under = (z: number, h: number): P3 => { const q = clamp01((x - 0.42) / 0.75); return [x, mix(rise - t * 0.85 * h, -0.34, (1 - q) * (1 - q)), z]; };
    return [edge(a), over(a + lip, 0.58), ...(fine ? [over(a + c * 0.34, 1), over(a + c * 0.68, 0.94)] : [over(a + c * 0.5, 1)]), over(b - lip, 0.42), edge(b), under(b - lip, 0.42), ...(fine ? [under(a + c * 0.5, 1)] : []), under(a + lip, 0.58)];
  }), (k) => { const back = fine ? 4 : 3; return k === back ? METAL : k < back ? WING : DARK; }, { bevel: pick(level, 0.035, 0.035, 0) });
  s.cap(e.last, METAL);
}

/**
 * Aufrechte Heckflosse, eine hohe schlanke Klinge knapp außen neben der Startnummer. Lange
 * schräge Vorderkante, gepfeilte Hinterkante, gekappte Spitze. Höhen zählen ab der Oberkante der Gondel.
 */
const FIN = { h: 1.14, chop: 0.07, root: 2.82, back: 3.08, inset: 0.02 } as const;
const FIN_LEAN = Math.tan((12.5 * Math.PI) / 180);
const finLead = curve([[0, 1.54], [0.05, 1.68], [0.15, 1.84], [FIN.h - FIN.chop, 2.65], [FIN.h, 2.76]]);
const finBack = (h: number): number => mix(FIN.root, FIN.back, h / FIN.h) - Math.max(0, h - FIN.h + FIN.chop) * 0.8;
function buildFin(s: Shell, level: Level): void {
  // Fuß aus dunklem Metall, folgt der Gondelkante und steckt mit der Unterseite in ihr
  if (level < 2) {
    const zs = pick(level, [1.50, 1.66, 2.1, 2.5, FIN.root + 0.05], [1.50, 1.66, 2.3, FIN.root + 0.05]);
    const foot = s.loft(zs.map((z, i): P3[] => {
      const [px, y] = pod(4, z); const x = px - FIN.inset; const w = i ? 1 : 0.15; const up = i ? 0.016 : -0.10;
      return [[x - 0.054 * w, y - 0.16, z], [x - 0.010 * w, y - 0.20, z], [x + 0.050 * w, y - (i ? 0.045 : 0.13), z], [x + 0.036 * w, y + up, z], [x - 0.036 * w, y + up + 0.006, z], [x - 0.050 * w, y - (i ? 0.010 : 0.12), z]];
    }), () => METAL, { bevel: pick(level, 0.010, 0) });
    s.cap(foot.last, METAL);
  }
  const hs = pick<number[]>(level, [0, 0.05, 0.15, 0.50, FIN.h - FIN.chop, FIN.h], [0, 0.05, 0.15, FIN.h - FIN.chop, FIN.h], [0, 0.15, FIN.h - FIN.chop, FIN.h], [0.05, FIN.h]);
  const first = s.tris.length;
  const e = s.loft(hs.map((h): P3[] => {
    const t = h / FIN.h; const a = finLead(h); const b = finBack(h); const w = mix(0.042, 0.020, t);
    const at = (z: number, side: number): P3 => {
      const [x, y] = pod(4, mix(z, 2.35, 0.6)); const rise = h + 0.12 * t * (z - b); // Spitze fällt nach vorn ab
      return [x - FIN.inset + rise * FIN_LEAN + side * w, y + rise, z];
    };
    const c = b - a; const lip = Math.min(0.08, c * 0.25); const tail = Math.min(0.06, c * 0.2);
    return level < 2
      ? [at(a, 0), at(a + lip, -1), at(b - tail, -1), at(b, -0.6), at(b, 0.6), at(b - tail, 1), at(a + lip, 1)]
      : [at(a, 0), at(b - c * 0.3, -1), at(b, 0), at(b - c * 0.3, 1)];
  }), (k) => (level < 2 ? (k === 3 ? DARK : FIN_SKIN) : k === 1 || k === 2 ? (level < 3 ? DARK : FIN_SKIN) : FIN_SKIN), { bevel: pick(level, 0.010, 0) });
  // Die fast senkrechten Flanken bekämen kaum Himmelslicht: Normalen aufrichten, damit ihr Lack von hinten leuchtet
  for (const t of s.tris.slice(first)) for (const v of t.v) if (Math.abs(v.n[0]) > 0.5) v.n = unit([v.n[0], v.n[0] > 0 ? 0.35 : 0.6, v.n[2]]);
  s.cap(e.last, level < 2 ? METAL : FIN_SKIN);
}

/** Wie weit der Lack der Gondelflanke auf die Kante herüberläuft, als Anteil ihrer Oberseite. */
const HEM = curve([[0.95, 0.30], [1.3, 0.42], [1.6, 0.27], [2.1, 0.20], [2.5, 0.17], [2.76, 0]]);
/**
 * Farbkante auf der Oberseite der Gondelkante. Die Haut der Gondel taucht dort fast parallel ein und schnitt eine gezackte Linie:
 * Jetzt liegt der Farbwechsel als gerade Linie knapp daneben auf der glatten Fläche.
 */
function skirt(t: Tri, own: boolean): Rim | undefined {
  // Beim Spieler ist die Kante schwarz wie die linke Flanke, nur rechts läuft das Blau herauf
  if (t.skin !== (own ? BASE : MAIN) || (own && t.v.some(({ p }) => p[0] < 0 || p[2] < 1.315)) || t.v.some(({ p }) => p[1] < -0.02) || t.v[0].n[1] + t.v[1].n[1] + t.v[2].n[1] < 0.9) return undefined;
  const d = t.v.map(({ p }): P2 => [Math.max(-FAR, Math.min(FAR, ((0.125 - p[1]) / 0.138 - HEM(p[2])) * 0.17)), FAR]);
  return { to: own ? BLUE : BASE, d: [d[0]!, d[1]!, d[2]!] };
}
/** Kante außen an der Gondel: beginnt flach in der Flanke, wird nach hinten breiter und endet vor der Düse. */
function buildChine(s: Shell, level: Level): void {
  const reach = curve([[0.95, -0.03], [1.5, 0.030], [2.35, 0.075], [2.72, 0.085], [2.92, 0.02]]);
  const zs = pick<number[]>(level, [0.95, 1.3, 1.7, 2.1, 2.5, 2.76, 2.92], [0.95, 1.6, 2.74, 2.92], [0.95, 2.4, 2.92]);
  const e = s.loft(zs.map((z): P3[] => { const w = NX + 0.575 * podX(z); const x = w + reach(z); const h = 0.022; return [[w - 0.06, -0.20, z], [x, -0.035 - h, z], [x, -0.035 + h, z], [w - 0.06, 0.125, z]]; }),
    (k) => (k === 3 ? null : k === 0 ? DARK : k === 1 ? (level ? BAND : METAL) : MAIN), { bevel: pick(level, 0.010, 0) });
  s.cap(e.last, METAL);
}

// ---------------------------------------------------------------- Bremsklappen

/** Umriss der rechten Klappe von oben (x, z), Scharnier vorn. Sie wird aus der Deckhaut geschnitten und liegt deshalb bündig. */
const FLAP_PLAN: readonly P2[] = [[1.14, 0.92], [1.65, 0.92], [1.655, 1.46], [1.60, 1.52], [1.19, 1.52], [1.135, 1.46]];
const FLAP_OPEN = (52 * Math.PI) / 180;
/** Stößel: Fußpunkt hinter dem Scharnier, Tiefe der Achse unter der Haut, Länge. Der Kopf gleitet auf der Innenseite. */
const STRUT = { foot: 0.13, deep: 0.052, long: 0.33 } as const;
/** Drehachse und Drehpunkte rechts, beim Bau aus der Deckhaut abgelesen. */
const joint: { axis: P3; hinge: P3; foot: P3 } = { axis: [-1, 0, 0], hinge: [0, 0, 0], foot: [0, 0, 0] };

function buildBrakeFlap(s: Shell): void {
  const skinAbove = s.tris.filter((t) => t.v[0].n[1] > 0.6);
  /** Höhe der Deckhaut über einem Punkt des Grundrisses. */
  const deck = (x: number, z: number): number => {
    let y = -1;
    for (const { v: [a, b, c] } of skinAbove) {
      const [ax, az, bx, bz] = [b.p[0] - a.p[0], b.p[2] - a.p[2], c.p[0] - a.p[0], c.p[2] - a.p[2]]; const d = ax * bz - az * bx;
      if (Math.abs(d) < 1e-9) continue;
      const u = ((x - a.p[0]) * bz - (z - a.p[2]) * bx) / d; const w = (ax * (z - a.p[2]) - az * (x - a.p[0])) / d;
      if (u > -1e-6 && w > -1e-6 && u + w < 1 + 1e-6) y = Math.max(y, a.p[1] + u * (b.p[1] - a.p[1]) + w * (c.p[1] - a.p[1]));
    }
    return y;
  };
  const middle: P2 = [1.395, 1.22];
  const ring = (inset: number, drop: number): P3[] => {
    const r = FLAP_PLAN.map(([x, z]): P3 => { const px = x + Math.sign(middle[0] - x) * inset; const pz = z + Math.sign(middle[1] - z) * inset; return [px, deck(px, pz) - drop, pz]; });
    return [...r, r[0]!];
  };
  const sides = (to: Shell, a: readonly P3[], b: readonly P3[], paint: Skin, flap: number): void => { for (let i = 0; i + 1 < a.length; i++) to.patch([[a[i]!, a[i + 1]!], [b[i]!, b[i + 1]!]], paint, 1, flap); };
  // Klappe: Kanten und Innenseite. Oben schließt die Haut selbst ab, die paintHull ausschneidet
  const lid = new Shell(); const under = ring(0.012, 0.030); const inner = (t: Tri): boolean => t.skin !== BRUSHED;
  // Die Wände beginnen 2 mm unter der Haut: Genau auf der Schnittkante gewinnen sie sonst einzelne Bildpunkte, schwarz im hellen Lack
  sides(lid, ring(0.002, 0.002), under, BRUSHED, 2);
  lid.cap(under, METAL, false, 1, 2);
  lid.stamp(1, -1, [[1.185, 0.96], [1.605, 0.96], [1.605, 1.48], [1.185, 1.48]], CARBON, inner);
  lid.stamp(1, -1, [[1.185, 1.40], [1.605, 1.40], [1.605, 1.465], [1.185, 1.465]], BRAKE, inner);
  s.add(lid);
  // Mulde darunter
  const rim = [...ring(-0.002, 0.002)].reverse(); const floor = [...ring(0.004, 0.085)].reverse();
  sides(s, rim, floor, METAL, 0); s.cap(floor, CARBON);
  // Achsen im Raum der Klappe: u quer, n nach oben, e nach hinten
  const [a, b] = [ring(0, 0)[0]!, ring(0, 0)[1]!]; const o: P3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const u = unit(sub(b, a)); const c = sub([middle[0], deck(middle[0], 1.52), 1.52], o); const k = c[0] * u[0] + c[1] * u[1] + c[2] * u[2];
  const e = unit([c[0] - u[0] * k, c[1] - u[1] * k, c[2] - u[2] * k]); const n = cross(e, u);
  const at = (x: number, y: number, z: number): P3 => [0, 1, 2].map((i) => o[i]! + u[i]! * x + n[i]! * y + e[i]! * z) as unknown as P3;
  joint.axis = [-u[0], -u[1], -u[2]]; joint.hinge = o; joint.foot = at(0, -STRUT.deep, STRUT.foot);
  // Ein Stößel mit Gabelkopf, der Fuß sitzt in der Mulde
  const bar = (z0: number, z1: number, w: number, y0: number, y1: number, paint: Skin, flap: number): void => {
    const f = s.loft([z0, z1].map((z) => [at(-w, y0, z), at(w, y0, z), at(w, y1, z), at(-w, y1, z)]), () => paint, { flap });
    s.cap(f.first, paint, true, 1, flap).cap(f.last, paint, false, 1, flap);
  };
  const tip = STRUT.foot + STRUT.long;
  bar(STRUT.foot - 0.02, tip - 0.02, 0.024, -0.072, -0.034, BRUSHED, 4);
  bar(tip - 0.045, tip + 0.025, 0.050, -0.074, -0.032, METAL, 4);
  bar(STRUT.foot - 0.045, STRUT.foot + 0.045, 0.055, -0.095, -0.060, METAL, 0);
}

/** Winkel des Stößels, bei dem sein Kopf auf der Innenseite der um `open` geöffneten Klappe liegt. */
const strutAngle = (open: number): number => open + Math.asin((STRUT.foot * Math.sin(open) + STRUT.deep * Math.cos(open) - STRUT.deep) / STRUT.long);

// ---------------------------------------------------------------- Lackierung

type Only = (t: Tri) => boolean;
type Field = (poly: readonly P2[], paint: Skin, only: Only) => void;
const midX = (t: Tri): number => (t.v[0].p[0] + t.v[1].p[0] + t.v[2].p[0]) / 3;
const midZ = (t: Tri): number => (t.v[0].p[2] + t.v[1].p[2] + t.v[2].p[2]) / 3;
/** Farbfeld von oben gesehen, auf beiden Seiten gleich. */
const mirroredField = (s: Shell): Field => (poly, paint, only) => { s.stamp(1, 1, poly, paint, only).stamp(1, 1, poly.map(([x, z]) => [-x, z] as const), paint, only); };
/** Punkt auf der Seitenansicht der Heckflosse: Höhe über der Gondel und Abstand hinter der Vorderkante. */
const FIN_FOOT = pod(4, 2.3)[1];
const FIN_SLOPE = (finLead(0.9) - finLead(0.2)) / 0.7;
const onFin = (h: number, off: number): P2 => [finLead(0.2) + (h - 0.2) * FIN_SLOPE + off, FIN_FOOT + h];
function finField(s: Shell, poly: readonly P2[], paint: Skin): void {
  for (const k of [1, -1]) for (const side of [1, -1]) s.stamp(0, k, poly, paint, (t) => t.skin === FIN_SKIN && t.v.every((v) => v.p[0] * side > 0));
}

/** Der Spieler: links Weiß, rechts Schwarz, dazu Blau in kantigen Feldern und Rot als Akzent. */
function paintPlayer(s: Shell): void {
  const both = mirroredField(s);
  const one = (poly: readonly P2[], paint: Skin, only: Only): void => { s.stamp(1, 1, poly, paint, only); };
  const all = (paint: Skin, only: Only): void => { for (const t of s.tris) if (only(t)) t.skin = paint; };
  const wing = new Set(s.tris.filter((t) => t.skin === WING).map((t) => t.chart));
  const necks = new Set(s.tris.filter((t) => t.skin === NECK).map((t) => t.chart));
  const ledge = new Set(s.tris.filter((t) => t.skin === MAIN && Math.abs(midX(t)) > 1.8).map((t) => t.chart)); // Kante außen an der Gondel
  const lacquer: Only = (t) => t.skin.slot > 0 && t.skin !== FIN_SKIN && t.flap === 0;
  const dark: Only = (t) => midX(t) > 0 || necks.has(t.chart) || ledge.has(t.chart);
  const onWing: Only = (t) => lacquer(t) && wing.has(t.chart);
  const nose: Only = (t) => lacquer(t) && !onWing(t) && midZ(t) < -1.0 && t.v.every((v) => Math.abs(v.p[0]) < 0.72);
  const skins = new Set(s.tris.filter((t) => lacquer(t) && !wing.has(t.chart) && !ledge.has(t.chart) && t.v.some((v) => Math.abs(v.p[0]) > 1.2)).map((t) => t.chart)); // Haut der Gondeln
  const pods: Only = (t) => lacquer(t) && skins.has(t.chart) && t.v.every((v) => v.p[2] > -0.1 && v.p[2] < 2.7);
  /** Steile Außenwand der Gondel; die schräge Bahn darüber färben schon die Felder von oben. */
  const wall = (side: number): Only => (t) => pods(t) && midX(t) * side > NX && t.v[0].n[1] + t.v[1].n[1] + t.v[2].n[1] < 0.9;
  const side = (k: number): Only => (t) => pods(t) && midX(t) * k > 0;

  // Grund: links Weiß, rechts Schwarz. Der schmale Nacken hinter der Kanzel ist ganz schwarz, die Grenze verschwindet unter dem Glas
  all(BASE, (t) => lacquer(t) && dark(t)); all(MAIN, (t) => lacquer(t) && !dark(t));
  const [front, back] = NOSE_LINE as readonly [P2, P2];
  one([[-0.8, -4], front, back, [-0.8, back[1]]], MAIN, nose); one([front, [0.8, -4], [0.8, back[1]], back], BASE, nose);
  one([[-0.8, back[1]], [0, back[1]], [0, -0.5], [-0.8, -0.5]], MAIN, nose); one([[0, back[1]], [0.8, back[1]], [0.8, -0.5], [0, -0.5]], BASE, nose); // ab hier unter dem Kanzelrahmen
  // Rot: Vorderkanten und Einlauflippen
  both([...EDGE_STRIP, [2.3, 0.44], [2.3, -2.0]], RED, onWing);
  // Die Stirn der Vorderkante steht zu steil für das Feld von oben: von der Seite färben, vom selben Punkt an
  for (const k of [1, -1]) s.stamp(0, k, [[-1.37, 1], [-1.37, -1], [1, -1], [1, 1]], RED, (t) => onWing(t) && midX(t) * k > 0 && t.v[0].n[1] + t.v[1].n[1] + t.v[2].n[1] < 0.25);
  // Rechte Gondel: Blau hinter schwarzem Kragen. Linke: weißer Kragen, blaues Feld, Schwarz unter der Nummer
  one([[0.7, 0.95], [2.2, 1.40], [2.2, 2.8], [0.7, 2.8]], BLUE, side(1)); s.stamp(0, 1, [[1.353, 0.2], [1.12, -0.5], [2.8, -0.5], [2.8, 0.2]], BLUE, wall(1));
  // Die Kante daneben in einem Schnitt quer durch, sonst springt die Grenze an ihren Fasen
  for (const [axis, cut] of [[1, [[1.6, 1.32], [2.4, 1.32], [2.4, 2.6], [1.6, 2.6]]], [0, [[1.32, -0.5], [2.6, -0.5], [2.6, 0.5], [1.32, 0.5]]]] as const) s.stamp(axis, 1, cut, BLUE, (t) => lacquer(t) && ledge.has(t.chart) && midX(t) > 0);
  one([[-0.7, 0.784], [-2.2, 0.918], [-2.2, 1.40], [-0.7, 1.86]], BLUE, side(-1)); s.stamp(0, -1, [[0.888, 0.2], [0.90, -0.5], [1.26, -0.5], [1.493, 0.2]], BLUE, wall(-1));
  one([[-0.7, 1.86], [-2.2, 1.40], [-2.2, 2.8], [-0.7, 2.8]], BASE, side(-1)); s.stamp(0, -1, [[1.493, 0.2], [1.26, -0.5], [2.8, -0.5], [2.8, 0.2]], BASE, wall(-1));
  both([[0.7, -0.2], [2.2, -0.2], [2.2, LIP(2.2)], [0.7, LIP(0.7)]], RED, pods);
  // Heckflossen: Blau hinter einer weißen Vorderkante
  finField(s, [onFin(-0.1, 0.20), onFin(1.4, 0.20), [4, FIN_FOOT + 1.4], [4, FIN_FOOT - 0.1]], FIN_BLUE);
  // Die Bremsklappe ist ein Stück der Gondelhaut: gleicher Lack, gleiche Textur, nur beweglich
  s.stamp(1, 1, FLAP_PLAN, null, pods, 2).stamp(1, 1, FLAP_PLAN.map(([x, z]) => [-x, z] as const), null, pods, 1);
}

/** Die Gegner: Hauptfarbe vorn und außen, Grundfarbe am Bug und unter dem Heck, dazwischen helle Winkel. */
function paintFleet(s: Shell, level: Level): void {
  const both = mirroredField(s);
  const painted: Only = (t) => t.skin === MAIN || t.skin === BASE || t.skin === TRIM;
  const nose: Only = (t) => painted(t) && Math.abs(midX(t)) < 0.62;
  both([[-0.01, -4], [0.7, -4], [0.7, -1.72], [-0.01, -2.18]], BASE, nose);
  both([[-0.01, -4], [0.7, -4], [0.7, -3.02], [-0.01, -3.46]], MAIN, nose);
  if (level < 3) both([[-0.01, -2.18], [0.7, -1.72], [0.7, -1.56], [-0.01, -2.02]], TRIM, nose);
  // Flügel: Hauptfarbe an der Vorderkante, helle Schräge, innen die Grundfarbe des Rumpfs
  const wing: Only = (t) => t.skin === WING;
  both([[0.90, -2.2], [0.90, -1.25], [1.60, 0.44], [2.3, 0.44], [2.3, -2.2]], MAIN, wing);
  if (level < 2) both([[0.90, -1.25], [1.60, 0.44], [1.42, 0.44], [0.72, -1.25]], TRIM, wing);
  // Die Schulter taucht in der Grundfarbe aus dem Flügel auf und wechselt erst am Einlauf
  both([[-0.01, -0.9], [1.2, -0.9], [1.2, 0.52], [-0.01, 0.10]], BASE, (t) => t.skin === DECK && t.v.every((v) => v.p[1] > 0 || Math.abs(v.p[0]) < 0.95));
  // Gondeln: vorn Hauptfarbe, heller Winkel, dahinter die Grundfarbe
  const pods: Only = (t) => painted(t) && t.v.some((v) => Math.abs(v.p[0]) > 0.97) && Math.abs(midX(t)) > 0.84 && t.v.every((v) => v.p[2] > -0.1 && v.p[2] < 2.7);
  const flanks = (poly: readonly P2[], paint: Skin): void => { s.stamp(0, 1, poly, paint, pods).stamp(0, -1, poly, paint, pods); };
  both([[0.7, -0.2], [2.2, -0.2], [2.2, 0.75], [1.40, 1.62], [0.7, 1.62]], MAIN, pods);
  flanks([[-0.2, 0.5], [-0.2, -0.5], [0.56, -0.5], [0.96, 0.5]], MAIN);
  if (level < 3) {
    both([[0.7, 1.62], [1.40, 1.62], [1.40, 1.80], [0.7, 1.80]], TRIM, pods); both([[1.40, 1.62], [2.2, 0.75], [2.2, 0.93], [1.40, 1.80]], TRIM, pods);
    flanks([[0.96, 0.5], [0.56, -0.5], [0.74, -0.5], [1.14, 0.5]], TRIM);
    finField(s, [onFin(-0.1, 0.10), onFin(1.4, 0.10), onFin(1.4, 0.24), onFin(-0.1, 0.24)], FIN_TRIM);
  }
}

/** Für alle gleich: Maschinenrücken zwischen den Holmen, Positionslichter, Schwebefeld. */
function paintLights(s: Shell, level: Level): void {
  const lacquer: Only = (t) => t.skin.slot > 0 && !t.skin.glow;
  s.stamp(1, 1, [[-0.30, 1.36], [0.30, 1.36], [0.30, 3.6], [-0.30, 3.6]], DARK, (t) => lacquer(t) && t.v[0].n[1] > 0.9 && t.v.every((v) => v.p[1] < 0.43 && Math.abs(v.p[0]) < 0.7));
  const top = FIN_FOOT + FIN.h;
  for (const k of [1, -1]) {
    s.stamp(0, k, [[-3.36, -0.252], [-3.02, -0.205], [-2.96, -0.176], [-3.36, -0.226]], LAMP, (t) => lacquer(t) && Math.abs(midX(t)) < 0.62);
    if (level < 2) s.stamp(2, 1, [[k * 1.6, top - 0.27], [k * 2.4, top - 0.27], [k * 2.4, top - 0.09], [k * 1.6, top - 0.09]], LAMP, (t) => t.skin === DARK && t.v[0].n[2] > 0.6 && t.v.every((v) => v.p[1] > 0.3 && Math.abs(v.p[0]) > 1.6));
  }
  const under: Only = (t) => t.skin === DARK && t.v.every((v) => v.p[1] < -0.35);
  s.stamp(1, -1, [[-0.09, -2.2], [0.09, -2.2], [0.09, 2.6], [-0.09, 2.6]], HOVER, under);
  for (const k of [1, -1]) s.stamp(1, -1, [[k * 1.24, 0.9], [k * 1.52, 0.9], [k * 1.52, 2.4], [k * 1.24, 2.4]], HOVER, under);
}

/**
 * Heckspiegel: Der Rumpf läuft in einem nach unten verjüngten Trapez aus, dessen Fläche sich nach oben neigt.
 * Darin drei breite helle Lamellen vor dunklem Schacht, darüber das Bremslicht.
 */
function buildTail(s: Shell): void {
  const low = -0.335; const top = 0.012;
  const lean = (y: number): number => mix(3.46, 3.32, (y - low) / (top - low));
  const ring = (right: readonly P2[], z: (y: number) => number): P3[] => whole(right, 0).map(([x, y]): P3 => [x, y, z(y)]);
  const body = s.loft([ring([[0.385, -0.372], [0.602, -0.045], [0.560, 0.012]], () => 3.14), ring([[0.275, low], [0.480, -0.035], [0.440, top]], lean)], (k) => (k === 1 || k === 4 ? BASE : METAL), { bevel: 0.022 });
  const shaft = body.last.map(([x, y]): P3 => { const v = mix(y, -0.170, 0.22); return [x * 0.80, v, lean(v) - 0.012]; });
  const deep = shaft.map(([x, y]): P3 => [x, y, 3.24]);
  s.patch([body.last, shaft], METAL).patch([shaft, deep], DARK).cap(deep, VOID);
  // Lamellen: Die obere schließt an den Rahmen an, die untere läuft in ihn aus. Dazwischen bleiben zwei dunkle Bänder,
  // breit genug für die Verfolgerkamera: Schmale Schlitze zerfallen dort in Punkte.
  const wide = (y: number): number => mix(0.215, 0.385, clamp01((y + 0.305) / 0.27));
  for (const [upper, lower] of [[-0.018, -0.084], [-0.128, -0.190], [-0.238, -0.306]] as const) {
    const z = lean(lower) - 0.020; const at = (v: number, d: number): Station => [v, z + d, -wide(v), wide(v)];
    s.bar([at(upper, -0.046), at(lower, 0), at(lower - 0.004, -0.06)], () => BRUSHED);
  }
  // Senkrechte Leuchten folgen den schrägen Flanken
  const side = new Shell(); const lamp = (x: number, y: number): P3 => [x, y, lean(y) + 0.006];
  side.patch([[lamp(0.248, -0.288), lamp(0.283, -0.288)], [lamp(0.405, -0.052), lamp(0.440, -0.052)]], LAMP);
  s.mirrored(side);
  // Bremslicht: eine einzige Fläche über die ganze Breite, zum Verfolger geneigt, in dunkler Fassung
  const band = (y: number, z: number, w: number): Station => [y, z, -w, w];
  s.bar([band(0.142, 3.17, 0.425), band(0.136, 3.235, 0.425), band(0.012, 3.295, 0.445)], () => DARK, DARK);
  s.bar([band(0.126, 3.225, 0.405), band(0.124, 3.252, 0.405), band(0.026, 3.300, 0.420), band(0.020, 3.285, 0.420)], (i) => (i === 1 ? BRAKE : DARK), DARK);
  // Darüber laufen zwei gleiche Lamellen zwischen den Holmen zum Rücken hinauf
  const step = (y: number, z: number): Station => [y, z, -0.215, 0.215];
  s.bar([step(0.335, 3.14), step(0.315, 3.17), step(0.155, 3.28), step(0.135, 3.28), step(0.135, 3.16)], () => DARK, DARK);
  for (const [y, z] of [[0.247, 3.258], [0.150, 3.318]] as const) {
    const at = (v: number, d: number): Station => [v, z + d, -0.200, 0.200];
    s.bar([at(y + 0.056, -0.052), at(y, 0), at(y - 0.004, -0.06)], () => BRUSHED, METAL);
  }
}

// ---------------------------------------------------------------- Zusammenbau

/** Kantenlänge der gebackenen Texturen je Stufe; die fernste kommt ohne aus. */
const BAKE = [2048, 1024, 512, 0] as const;

/** Stufe 0 = Spieler, 1 bis 3 = Flotte nah, mittel, fern. Ohne `fins` fehlen nur die Heckflossen, die Texturen passen weiter.
 * `apart` zieht Klappe, Stößel und Mulde fürs Backen auseinander: Geschlossen lägen sie einander im Schatten. */
function buildShip(level: Level, fins = true, apart = false): BufferGeometry {
  charts = 0; hullAt = level === 0 ? PLAYER_HULL : FLEET_HULL;
  const hull = new Shell(); const right = new Shell();
  buildFuselage(hull, level);
  buildSpine(hull, level);
  buildShoulder(right, level);
  buildPod(right, level);
  buildWing(right, level);
  const edge = charts; buildChine(right, level); const edged = charts;
  const from = charts; buildFin(right, level); const to = charts;
  const lid = charts; if (level === 0) buildBrakeFlap(right); const end = charts;
  if (level < 2) buildTail(hull);
  // Klappe 1 links, 2 rechts
  hull.mirrored(right, (f) => (f ? f - 1 : 0));
  if (level === 0) paintPlayer(hull); else paintFleet(hull, level);
  if (level < 3) paintLights(hull, level);
  if (level < 2) hull.seal().outline((t) => (t.chart >= edge && t.chart < edged ? skirt(t, level === 0) : undefined));
  return hull.geometry(BAKE[level], (t) => !fins && t.chart >= from && t.chart < to,
    (t) => (apart && t.chart >= lid && t.chart < end ? (t.flap === 0 ? 8 : t.flap < 3 ? 4 : 12) : 0));
}

/** Alles, was tools/blender/bake-ship.mjs zum Backen braucht. Im Spiel ruft das niemand auf. */
export function shipBakeSource(level: Level): { size: number; drawing: string; index: number[]; attributes: Record<string, number[]> } {
  const g = buildShip(level, true, true);
  // Carbon hat keine Fugen: Fürs Backen zeigt es auf die leere Stelle der Zeichnung
  const plan = g.attributes.aMap!; const surf = g.attributes.aSurf!; const [u, v] = mapPoint(0, [0, 0, 0]);
  for (let i = 0; i < plan.count; i++) if (surf.getZ(i) > 0.5) plan.setXY(i, u, v);
  const attributes = Object.fromEntries(['position', 'normal', 'aBake', 'aMap', 'aId', 'aColor'].map((k) => [k, Array.from(g.attributes[k]!.array)]));
  return { size: BAKE[level], drawing: (drawingTexture(true).image as HTMLCanvasElement).toDataURL(), index: Array.from(g.index!.array), attributes };
}

// ---------------------------------------------------------------- Spiegelwelt

let reflection: CanvasTexture | null = null;
/**
 * Die Stadt, wie sie sich im Lack spiegelt: 128 Pixel, Mitte = Blick längs der Strecke,
 * oben = Himmel. Gespeichert als Wurzel, im Shader quadriert und verstärkt.
 */
function reflectionTexture(): CanvasTexture {
  if (reflection) return reflection;
  const n = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const g = canvas.getContext('2d')!;
  const y = (up: number): number => (1 - (up * 0.5 + 0.5)) * n; const x = (to: number): number => (to * 0.5 + 0.5) * n;
  const sky = g.createLinearGradient(0, 0, 0, n);
  const stop = (up: number, c: string): void => sky.addColorStop(clamp01(y(up) / n), c);
  // Himmel der blauen Stunde: oben hell genug für klare Flächen im Klarlack, zum Horizont hin Glut, darunter dunkle Bahn
  stop(1, '#1d2338'); stop(0.80, '#161a2e'); stop(0.55, '#141930'); stop(0.36, '#26284a'); stop(0.20, '#5c4d62'); stop(0.11, '#94766e'); stop(0.0, '#40374a');
  stop(-0.07, '#221a2c'); stop(-0.30, '#0e0b16'); stop(-1, '#08070e');
  g.fillStyle = sky; g.fillRect(0, 0, n, n);
  // Häuserzeile links und rechts: harte dunkle Kanten vor dem Himmel, darin Fensterbänder und Leuchtschilder
  let seed = 11; const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const side of [-1, 1]) for (let i = 0; i < 9; i++) {
    const a = side * (0.30 + i * 0.076); const top = 0.16 + 0.05 * i + 0.16 * rnd(); const w = 0.040 + 0.022 * rnd();
    g.fillStyle = '#10111f'; g.fillRect(x(a) - (w * n) / 2, y(top), w * n, (top + 0.04) * 0.5 * n);
    g.fillStyle = rnd() > 0.5 ? '#6f5f4c' : '#3d5268'; for (let k = 0; k < 3; k++) g.fillRect(x(a) - w * n * 0.35, y(top * (0.85 - k * 0.24)), w * n * 0.7, 1);
    if (i % 3 === 1) { g.fillStyle = side > 0 ? '#d0509c' : '#2fb6cf'; g.fillRect(x(a + side * 0.03), y(top * 0.9), 3, top * 0.32 * n); }
  }
  /** Leuchtlinie längs der Bahn: läuft als schmaler Strich über Schulter und Flanke. */
  const neon = (points: readonly P2[], thick: number, color: string): void => { g.strokeStyle = color; g.lineWidth = thick; g.beginPath(); points.forEach(([a, b], i) => (i ? g.lineTo(x(a), y(b)) : g.moveTo(x(a), y(b)))); g.stroke(); };
  // Nur die Glasbanden knapp unter dem Horizont: Sie stehen wirklich überall an der Strecke. Alles andere kommt aus light.ts der Strecke
  neon([[-0.10, 0.0], [-0.95, -0.10]], 4, '#35b0be'); neon([[0.10, 0.0], [0.95, -0.10]], 4, '#35b0be');
  reflection = new CanvasTexture(canvas);
  reflection.colorSpace = NoColorSpace;
  reflection.minFilter = LinearMipmapLinearFilter;
  reflection.magFilter = LinearFilter;
  return reflection;
}

// ---------------------------------------------------------------- Gebackenes

/** Backt tools/blender/bake-ship.mjs. Gelten nur für genau diese Form: Nach jeder Änderung am Netz neu backen. */
const SHADE = [new URL('./player-shade.webp', import.meta.url).href, new URL('./near-shade.webp', import.meta.url).href, new URL('./middle-shade.webp', import.meta.url).href] as const;
const RELIEF = new URL('./player-relief.webp', import.meta.url).href;

/** Ein Pixel, der nichts verändert: Bis das Bild da ist, steht der Gleiter einfach ohne Feinschatten da. */
function plain(r: number, g: number, b: number): Texture { const t = new DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return t; }
const loading: Promise<void>[] = [];
/** Fertig, sobald alle bisher angeforderten Bilder da sind oder endgültig fehlen. */
export function shipTexturesReady(): Promise<unknown> { return Promise.all(loading); }
/** Lädt im Hintergrund und tauscht dann das Bild im Uniform aus. */
function baked(url: string, rest: Texture): IUniform<Texture> {
  const slot = { value: rest };
  loading.push(new TextureLoader().loadAsync(url).then((t) => {
    t.flipY = false; t.colorSpace = NoColorSpace; t.anisotropy = 4;
    t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter;
    slot.value = t; rest.dispose();
  }, () => console.warn(`Gleitertextur fehlt: ${url}`)));
  return slot;
}

// ---------------------------------------------------------------- Material

const FLAPS = 4;
/** Breite eines Carbonbands in Metern. */
const TOW = 0.022;

/** Strahlfarben der Flotte, passend zu SCHEMES. Der Spieler fliegt immer eisblau. */
const TINTS = [[0.05, 0.72, 1.25], [0.95, 0.10, 0.95], [0.08, 1.05, 0.32], [0.42, 0.16, 1.35], [0.05, 0.80, 1.10], [1.25, 0.42, 0.04], [1.10, 0.12, 0.62], [0.10, 0.60, 1.30]];
const TINT_GLSL = `const vec3 TINT[${TINTS.length}] = vec3[](${TINTS.map((c) => `vec3(${c.map((x) => x.toFixed(3)).join(', ')})`).join(', ')});`;

/** Lackschema und Leistung stecken in der letzten Zeile der Matrix, die sonst immer 0, 0, 0, 1 wäre: spart einen Puffer. */
const INSTANCE_GLSL = 'vec2 aShip = vec2(instanceMatrix[0].w, instanceMatrix[1].w); mat4 place = mat4(vec4(instanceMatrix[0].xyz, 0.0), vec4(instanceMatrix[1].xyz, 0.0), vec4(instanceMatrix[2].xyz, 0.0), vec4(instanceMatrix[3].xyz, 1.0));';

const HULL_VERTEX = /* glsl */ `
  attribute vec4 aColor; attribute vec4 aSurf; attribute vec4 aId; attribute vec2 aMap;
  #ifdef BAKED
    attribute vec2 aBake; varying vec3 vBake;
    attribute vec2 aRim; varying vec2 vRim; varying vec3 vNext;
  #endif
  varying vec3 vN; varying vec3 vV; varying vec4 vColor; varying vec3 vSurf; varying vec3 vEmit; varying vec2 vMap;
  ${FOG_VERTEX}
  uniform vec4 uGlow; // Düse, Positionslicht, Bremslicht, Schwebefeld
  uniform mat3 uFrame; // Das Licht rollt mit der Strecke: oben ist, wo kein Asphalt liegt
  #ifdef USE_INSTANCING
    uniform vec3 uPaint[${SCHEMES.length * 3}];
    ${TINT_GLSL}
  #else
    uniform vec3 uPaint[4];
    uniform vec4 uAlarm; // Warnfarbe und wie weit sie das Eisblau verdrängt
    uniform vec4 uFlap[${FLAPS}]; // Drehachse, Winkel
    uniform vec3 uHinge[${FLAPS}];
    vec3 turn(vec3 p, vec4 r) {
      float c = cos(r.w); float s = sin(r.w);
      return p * c + cross(r.xyz, p) * s + r.xyz * dot(r.xyz, p) * (1.0 - c);
    }
  #endif
  void main() {
    vec3 p = position; vec3 n = normal;
    vec4 glow = uGlow;
    int slot = int(aId.x + 0.5);
    vec3 base = aColor.rgb * aColor.rgb;
    #ifdef USE_INSTANCING
      ${INSTANCE_GLSL}
      if (slot > 0) base = uPaint[int(aShip.x + 0.5) * 3 + slot - 1];
      glow.x = 0.55 + 0.85 * min(aShip.y, 1.0) + 0.7 * max(aShip.y - 1.0, 0.0);
      mat4 world = modelMatrix * place;
    #else
      if (slot > 0) base = uPaint[slot - 1];
      if (aId.z > 0.5 && aId.z < 4.5 && abs(aId.z - 3.0) > 0.5) base = mix(base, uAlarm.rgb * (aId.z < 1.5 ? base.b : 1.0), uAlarm.a); // Glut, Positionslicht und Schwebefeld, nicht das Bremslicht
      int flap = int(aId.y + 0.5);
      // Geschlossen nicht drehen: Schon der Rundungsfehler reißt Haarrisse, durch die der Schacht als schwarzer Punkt blitzt
      if (flap > 0 && abs(uFlap[flap - 1].w) > 0.002) { p = turn(p - uHinge[flap - 1], uFlap[flap - 1]) + uHinge[flap - 1]; n = turn(n, uFlap[flap - 1]); }
      mat4 world = modelMatrix;
    #endif
    vec4 w = world * vec4(p, 1.0);
    vN = uFrame * (mat3(world) * n);
    vV = uFrame * (cameraPosition - w.xyz);
    int kind = int(aId.z + 0.5);
    #ifdef USE_INSTANCING
      if (kind == 1 && base.r < 0.5) base = TINT[int(aShip.x + 0.5)] * base.b;
    #endif
    float e = kind == 0 ? 0.0 : kind == 1 ? glow.x : kind == 2 ? glow.y : kind == 3 ? glow.z : kind == 4 ? glow.w : 0.0;
    if (kind == 1 && aColor.g < 0.45) e *= 0.5 * e; // Schlundwand: ohne Gas dunkel
    #ifdef USE_INSTANCING
      if (kind == 6) { base = TINT[int(aShip.x + 0.5)] + 0.12; e = 0.9; }
    #endif
    if (kind == 2) e *= smoothstep(0.35, 0.70, dot(normalize(vN), normalize(vV))); // Streifend gesehen zerfiele der schmale Schlitz in Punkte
    vEmit = kind == 5 ? vec3(0.0) : kind == 3 ? vec3(1.0, 0.007, 0.004) * e : base * e * aColor.a;
    vColor = vec4(kind == 0 || kind == 3 || kind == 5 ? base : vec3(0.0), aColor.a);
    vSurf = vec3(aSurf.x, aSurf.y * 8.0, aSurf.z);
    vMap = aMap;
    #ifdef BAKED
      // Farbkante: Abstand und der Lack dahinter
      vRim = (aRim * 2.0 - 1.0) * ${FAR.toFixed(1)}; int next = int(aSurf.w * 255.0 + 0.5); vNext = base;
      #ifdef USE_INSTANCING
        if (next > 0 && next < 4) vNext = uPaint[int(aShip.x + 0.5) * 3 + next - 1];
      #else
        if (next > 0) vNext = uPaint[next - 1];
      #endif
      vBake = vec3(aBake, aId.w - 1.0); // rechte Hälfte 1, gespiegelte -1, Klappen 0
    #endif
    #ifndef USE_INSTANCING
      // Kanzelglas: Ort und Blick im Gleiter, damit das Cockpit dahinter Tiefe bekommt
      if (kind == 5) { vEmit = p; vColor.rgb = transpose(mat3(world)) * (cameraPosition - world[3].xyz) - p; }
    #endif
    vFog = fogAt(w.xyz);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const HULL_FRAGMENT = /* glsl */ `
  uniform sampler2D uSky; uniform sampler2D uDrawing; uniform float uOwn;
  uniform mat3 uFrame; uniform mat3 uShine; uniform float uOpen; // Licht der Umgebung, siehe shading.ts
  #ifdef BAKED
    uniform sampler2D uShade; varying vec3 vBake; varying vec2 vRim; varying vec3 vNext;
    #ifndef FLEET
      uniform sampler2D uRelief; uniform mat4 modelMatrix; uniform float uWeave;
    #endif
  #endif
  varying vec3 vN; varying vec3 vV; varying vec4 vColor; varying vec3 vSurf; varying vec3 vEmit; varying vec2 vMap;
  ${FOG_FRAGMENT}
  #ifndef FLEET
  /** Cockpit hinter dem Glas: Boden, Instrumente und Helm, vom Blickstrahl getroffen. */
  vec3 cockpit(vec3 p, vec3 toEye) {
    vec3 d = -normalize(toEye); d.y = min(d.y, -0.06);
    vec3 c = vec3(0.004, 0.007, 0.011);
    float t = (0.40 - p.y) / d.y; // Ebene der Instrumente
    if (t > 0.0) {
      vec2 q = p.xz + d.xz * t; vec2 a = vec2(abs(q.x), q.y);
      float panel = step(a.x, 0.21 - 0.12 * (a.y + 0.62)) * step(-0.86, a.y) * step(a.y, -0.52);
      float rows = step(0.45, fract(a.y * 26.0)) * step(0.25, fract(q.x * 17.0 + floor(a.y * 26.0) * 0.37));
      c += vec3(0.02, 0.60, 0.80) * panel * (0.10 + 0.75 * rows);
      c += vec3(0.02, 0.45, 0.62) * step(abs(a.x - 0.255), 0.010) * step(-0.95, a.y) * step(a.y, 0.75);
      c += vec3(0.75, 0.05, 0.40) * step(abs(a.x - 0.215), 0.016) * step(0.16, a.y) * step(a.y, 0.40);
      c += vec3(0.035, 0.050, 0.065) * step(a.x, 0.17) * step(-0.10, a.y) * step(a.y, 0.62); // Sitz
    }
    float w = (-0.50 - p.z) / d.z; // Schwebeanzeige vor dem Piloten
    if (w > 0.0) {
      vec2 q = p.xy + d.xy * w - vec2(0.0, 0.535); vec2 a = abs(q * 1.25);
      float frame = step(a.x, 0.19) * step(a.y, 0.075) * (1.0 - step(a.x, 0.175) * step(a.y, 0.060));
      c += vec3(0.03, 0.75, 1.0) * (frame + 0.7 * step(a.x, 0.14) * step(a.y, 0.045) * step(0.55, fract(q.y * 30.0)) * step(0.3, fract(q.x * 14.0)) + 0.10 * step(max(a.x - 0.19, a.y - 0.075), 0.0));
    }
    // Pilot: Helm und Schultern, durch die getönte Scheibe nur als Umriss mit Lichtsaum
    vec3 e = vec3(8.7, 7.4, 6.9); vec3 m = (p - vec3(0.0, 0.500, 0.05)) * e; vec3 k = d * e; float a2 = dot(k, k); float b = dot(m, k) / a2; float h = b * b - (dot(m, m) - 1.0) / a2;
    vec3 es = vec3(4.6, 11.0, 8.0); vec3 ms = (p - vec3(0.0, 0.365, 0.09)) * es; vec3 ks = d * es; float as = dot(ks, ks); float bs = dot(ms, ks) / as; float hs = bs * bs - (dot(ms, ms) - 1.0) / as;
    float near = 1e3;
    if (hs > 0.0) { near = -bs - sqrt(hs); vec3 n = normalize((ms + ks * near) * es); c = vec3(0.006, 0.008, 0.011) + vec3(0.004, 0.10, 0.14) * pow(1.0 - abs(dot(n, d)), 3.0); }
    if (h > 0.0 && -b - sqrt(h) < near) {
      near = -b - sqrt(h); vec3 q = m + k * near; vec3 n = normalize(q * e);
      float visor = step(q.z, -0.30) * step(abs(q.y - 0.02), 0.42);
      c = mix(vec3(0.012, 0.014, 0.018) * (1.0 + 2.0 * max(n.y, 0.0)), vec3(0.002, 0.030, 0.042) + vec3(0.0, 0.20, 0.28) * smoothstep(0.24, 0.42, q.y), visor);
      c += vec3(0.030, 0.033, 0.038) * step(abs(q.x), 0.16) * step(0.0, q.y) * (1.0 - visor) + vec3(0.005, 0.16, 0.22) * pow(1.0 - abs(dot(n, d)), 3.0);
    }
    vec3 el = vec3(7.4, 5.6, 11.0); vec3 ml = (p - vec3(0.0, 0.405, 0.27)) * el; vec3 kl = d * el; // Sitzlehne, rund gepolstert
    float al = dot(kl, kl); float bl = dot(ml, kl) / al; float hl = bl * bl - (dot(ml, ml) - 1.0) / al; float enter = -bl - sqrt(max(hl, 0.0));
    if (hl > 0.0 && enter > 0.0 && enter < near) {
      vec3 q = ml + kl * enter; vec3 n = normalize(q * el);
      c = vec3(0.030, 0.034, 0.044) * (0.5 + 0.9 * max(n.y, 0.0)) * (1.0 - 0.5 * step(abs(abs(q.x) - 0.42), 0.035)) + vec3(0.004, 0.10, 0.14) * pow(1.0 - abs(dot(n, d)), 3.0);
    }
    return c * 0.72;
  }
  #endif
  void main() {
    vec3 n = vN; vec3 v = normalize(vV);
    float ao = vColor.a; vec3 worn = vec3(1.0, 0.0, 0.0);
    #ifndef BAKED
      ao *= 0.88; // so hell wie die Stufen mit gebackenem Schatten im Mittel
    #endif
    #ifdef BAKED
      worn = texture2D(uShade, vBake.xy).rgb; // Verschattung, blanke Kanten, Schmutz
      ao *= worn.r;
      #ifndef FLEET
        // Runde Kanten, Fugen und Schlitze als Abweichung der Normalen
        vec3 relief = (texture2D(uRelief, vBake.xy).rgb * 255.0 - 128.0) / 127.0;
        relief *= step(vSurf.x, 0.95); // Glas bleibt glatt
        n = normalize(n) + uFrame * (mat3(modelMatrix) * vec3(relief.x * vBake.z, relief.yz * abs(vBake.z)));
      #endif
    #endif
    n = normalize(n);
    bool glass = vSurf.x > 0.95; float shine = glass ? 0.35 : vSurf.x;
    float metal = glass ? 0.0 : smoothstep(0.30, 0.38, shine);
    float paint = glass ? 0.0 : (1.0 - metal) * (1.0 - vSurf.z) * step(0.03, shine);
    // Klarlack verläuft über kleine Unebenheiten: Er spiegelt mit der ruhigeren Normale
    vec3 top = normalize(mix(n, normalize(vN), paint + 0.5 * metal));
    float nv = dot(top, v);
    vec3 r = 2.0 * nv * top - v;
    // Unschärfe fest nach Stoff, aber nie feiner als ein Bildpunkt: sonst flimmert es in der Ferne
    vec2 at = r.xy * 0.495 + 0.5; vec2 sx = dFdx(at) * 256.0; vec2 sy = dFdy(at) * 256.0;
    float haze = 0.5 * log2(max(dot(sx, sx), dot(sy, sy)) + 1e-6);
    vec3 sky = textureLod(uSky, at, max(vSurf.y, haze)).rgb;
    sky *= sky * 4.0;
    float edge = 1.0 - clamp(nv, 0.0, 1.0);
    float fresnel = edge * edge; fresnel *= fresnel;
    float gloss = shine + max(0.50 - shine, 0.0) * fresnel * smoothstep(0.03, 0.10, shine) * (1.0 - 0.6 * vSurf.z);
    // Kühles Licht von oben, warmer Widerschein von der Bahn
    vec3 light = mix(vec3(0.05, 0.035, 0.07), vec3(0.34, 0.37, 0.42), clamp(n.y * 0.85 + 0.15, 0.0, 1.0))
      + vec3(0.56, 0.55, 0.50) * pow(max(dot(n, vec3(-0.12, 0.90, 0.31)), 0.0), 2.6); // fast mittig, sonst steht immer dieselbe Finne im Dunkeln
    // Unter Dächern und in der Gasse fehlt der Himmel, dafür scheint die Stadt: links, rechts und oben je eine Farbe
    light *= uOpen; vec3 side = max(vec3(-n.x, n.x, n.y) * 0.75 + 0.25, 0.0); vec3 neon = uShine * (side * side);
    vec3 wash = mix(vec3(dot(neon, vec3(0.4, 0.4, 0.2))), neon, 0.4); // im Lack nur halb gefärbt, sonst kippt der Lack neben Magenta um
    // Das Schwebefeld leuchtet die Unterseite an und füllt die Schatten zwischen Flügel und Kiel
    float below = max(-n.y, 0.0); light += vec3(0.05, 0.17, 0.23) * below; ao = mix(ao, 1.0, 0.55 * below);
    // Hauptlicht im Spiegel, von breit (hoch 8) bis spitz (hoch 128)
    float spark = max(dot(r, vec3(-0.41, 0.76, -0.50)), 0.0);
    spark *= spark; spark *= spark; spark *= spark; float broad = spark;
    spark *= spark; spark *= spark; float halo = spark; spark *= spark; spark *= spark;
    // Lack: breiter seidiger Schein, darin die schmale Spitze. Neon spiegelt sich gedämpft
    float lobe = paint * (0.075 * broad + 0.24 * halo + 2.0 * spark) + (glass ? 0.25 * (1.5 * spark + 0.16 * halo) : 0.0) + vSurf.z * (0.05 * broad + 0.05 * halo) + metal * 0.40 * broad;
    // Auf den steilen Flanken läuft der Glanz gegen eine Grenze, sonst brennt der Schriftzug aus
    lobe = mix(lobe, lobe / (1.0 + 3.0 * lobe), paint * smoothstep(0.50, 0.80, abs(top.x)));
    sky = mix(sky, sky / (1.0 + 0.9 * max(sky.r, max(sky.g, sky.b))), paint);
    // Neon zeichnet sonst einzelne farbige Striche in den Lack: halb entsättigt, auf schmalen Rundungen ganz grau
    sky = mix(sky, vec3(dot(sky, vec3(0.3, 0.6, 0.1)) * 0.7), paint * max(0.5, smoothstep(0.7, 2.0, haze)));
    lobe *= uOpen; sky *= mix(1.0, uOpen, 0.7);
    // Metall: offener Himmel über den Dächern hell, darunter dunkel. Das trennt jede Fläche hart von der nächsten
    sky = mix(sky, vec3(dot(sky, vec3(0.3, 0.6, 0.1))) * vec3(0.94, 1.0, 1.05), 0.78 * metal);
    sky += metal * (vec3(0.56, 0.62, 0.71) * smoothstep(0.18, 0.95, r.y) - 0.5 * sky * smoothstep(0.05, -0.25, r.y));
    // Zeichnung: Fugen dunkel, Kratzer blank, die Nummer hell auf dunklem und dunkel auf hellem Lack
    vec3 mark = mix(texture2D(uDrawing, vMap).rgb, vec3(0.5, 0.0, 0.0), vSurf.z);
    vec3 base = vColor.rgb; vec3 emit = vEmit;
    #ifdef BAKED
      // Farbkanten der Streifen: über einen Bildpunkt gemischt statt getreppt
      vec4 slope = vec4(dFdx(vRim), dFdy(vRim)); vec2 inside = vRim / max(sqrt(slope.xy * slope.xy + slope.zw * slope.zw), 1e-5);
      base = mix(vNext, base, clamp(min(inside.x, inside.y) + 0.5, 0.0, 1.0));
    #endif
    #ifndef FLEET
      if (glass) { emit = cockpit(vEmit, vColor.rgb); base = vec3(0.004, 0.006, 0.008); }
    #endif
    float ink = dot(base, vec3(0.3, 0.6, 0.1));
    base *= 0.22 + 0.78 * min(mark.r * 2.0, 1.0);
    base = mix(base, vec3(0.30, 0.29, 0.28), max(mark.r * 2.0 - 1.0, 0.0) * 0.8);
    base = mix(base, vec3(0.27, 0.28, 0.30), mark.g * uOwn * (1.0 - metal));
    base = mix(base, ink > 0.30 ? vec3(0.018, 0.020, 0.025) : vec3(0.74), mark.b * uOwn * (1.0 - metal)); // nur auf Lack: Auf dem Metallfuß der Flosse zerfiel sie in Punkte
    // Nur Lack und Metall altern, Glut und Glas nicht
    base = mix(base, vec3(0.36, 0.36, 0.37), worn.g * 0.75);
    base *= 1.0 - (0.55 - 0.25 * metal) * worn.b; gloss *= 1.0 - (0.6 - 0.35 * metal) * worn.b;
    vec3 tint = mix(vec3(1.0), base * 2.6, metal); base *= 1.0 - 0.72 * metal; // Metall streut kaum und färbt, was es spiegelt
    #if defined(BAKED) && !defined(FLEET)
      if (vSurf.z > 0.5) {
        // Köpergewebe: zwei Bänder drüber, zwei drunter. Unter drei Bildpunkten je Band blendet es in seinen Mittelwert aus
        vec2 q = vMap * uWeave; vec2 w = fwidth(q); vec2 cell = floor(q);
        float over = step(mod(cell.x + cell.y, 4.0), 1.5); vec2 f = fract(q) - 0.5; float across = mix(f.x, f.y, over);
        float weave = (over - 0.5) * 0.9 + 0.35 - 4.2 * across * across;
        weave *= 1.0 - smoothstep(0.16, 0.34, max(w.x, w.y));
        base *= 1.0 + 0.55 * weave; gloss *= 1.0 + 0.75 * weave; lobe *= 1.0 + 0.9 * weave;
      }
    #endif
    // Der Schein färbt den Lack und legt sich als Hauch auf den Klarlack, stärker wo man flach darauf schaut
    vec3 c = base * (light + wash) * ao + neon * (glass ? 0.0 : (0.16 + 0.34 * edge * edge) * ao) + (sky * gloss + vec3(1.0, 0.97, 0.90) * lobe) * tint * mix(ao, 1.0, 0.25) + emit;
    #ifdef FLEET
      c += (vec3(0.05, 0.07, 0.10) + vColor.rgb * 0.35) * edge * edge * ao * step(0.001, vSurf.x); // Saum: hebt dunkle Gegner von der Bahn ab
    #endif
    gl_FragColor = vec4(applyFog(c, vFog), 1.0);
  }`;

function hullMaterial(schemes: readonly (readonly P3[])[], own: number, shade: IUniform<Texture> | null, uniforms: Record<string, IUniform>): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: HULL_VERTEX, fragmentShader: HULL_FRAGMENT, // Three.js setzt USE_INSTANCING nur im Vertex-Shader, deshalb ein eigener Schalter für die Flotte
    defines: { ...(shade ? { BAKED: 1 } : {}), ...(own ? {} : { FLEET: 1 }) },
    uniforms: {
      uAir: shared.uAir, uFrame: shared.uFrame, uShine: shared.uShine, uOpen: shared.uOpen,
      uSky: { value: reflectionTexture() }, uDrawing: { value: drawingTexture() }, uOwn: { value: own },
      uPaint: { value: schemes.flatMap((s) => s.map((c) => new Vector3(...c))) },
      uGlow: { value: new Vector4(1, 1.5, 0, 0.8) },
      ...(shade ? { uShade: shade } : {}), ...uniforms,
    },
  });
}

// ---------------------------------------------------------------- Abgasstrahl

/*
 * Ein Strahl ist eine einzige Kegelhülle, je Pixel genau einmal gezeichnet. Der Shader sucht den Punkt der
 * Düsenachse, dem der Blickstrahl am nächsten kommt, und färbt nach diesem Abstand. So bleibt der Kern aus
 * jedem Winkel gleich schmal und brennt auch beim Blick längs der Achse nicht aus.
 */
const PLUME_VERTEX = /* glsl */ `
  attribute vec4 aJet; // Mitte x, Mitte y, Radius, Mündung
  attribute float aDepth; // Tiefe des Schlunds
  varying vec3 vP; varying vec3 vD; varying vec4 vJet; varying vec2 vPower; varying vec3 vTint;
  ${FOG_VERTEX}
  uniform vec2 uPower; // Gas, Boost
  uniform vec4 uAlarm;
  uniform float uTime;
  #ifdef USE_INSTANCING
    ${TINT_GLSL}
  #endif
  void main() {
    #ifdef USE_INSTANCING
      ${INSTANCE_GLSL}
      vec2 power = vec2(min(aShip.y, 1.0), clamp(aShip.y - 1.0, 0.0, 1.0));
      float phase = aShip.x * 1.7;
      mat4 world = modelMatrix * place;
      vTint = TINT[int(aShip.x + 0.5)];
    #else
      vec2 power = uPower; float phase = 0.0;
      mat4 world = modelMatrix;
      vTint = mix(vec3(0.02, 0.50, 1.10), uAlarm.rgb * 1.1, uAlarm.a); // nur der Mantel warnt, der Kern bleibt weiß
    #endif
    float big = 0.04 + 2.72 * aJet.z; // große Düse, langer Strahl
    // Beide Seiten flackern im Takt, sonst sind die Strahlen nie gleich lang
    float flicker = 1.0 + 0.030 * sin(uTime * 61.0 + phase) + 0.018 * sin(uTime * 97.0 + phase);
    float len = (0.28 + 1.17 * power.x + 2.10 * power.y) * big * flicker;
    // Die Hülle umschließt den Mantel knapp: im Schlund ein Rohr, dahinter spitz zulaufend
    float s = max(position.z, 0.0);
    float hull = mix(0.93 * (1.0 - s), 1.05 * (1.0 - s * s), power.y) + 0.03;
    vec3 p = vec3(position.xy * hull * aJet.z, position.z < 0.0 ? -aDepth : position.z * len);
    vec4 w = world * vec4(aJet.xy + p.xy, aJet.w + p.z, 1.0);
    vP = p; vD = transpose(mat3(world)) * (w.xyz - cameraPosition);
    vJet = vec4(aJet.z, len, aDepth, uTime + phase); vPower = power;
    vFog = fogAt(w.xyz);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const PLUME_FRAGMENT = /* glsl */ `
  varying vec3 vP; varying vec3 vD; varying vec4 vJet; varying vec2 vPower; varying vec3 vTint;
  ${FOG_FRAGMENT}
  void main() {
    float len = vJet.y; float boost = vPower.y;
    // Punkt der Achse, dem der Blickstrahl am nächsten kommt, und sein Abstand in Düsenradien
    float across = dot(vD.xy, vD.xy); float full = across + vD.z * vD.z;
    float z = clamp(vP.z - vD.z * dot(vP.xy, vD.xy) / max(across, 1e-4 * full), -vJet.z, len);
    vec3 off = vP - vec3(0.0, 0.0, z); off -= vD * (dot(off, vD) / full);
    float b = length(off) / vJet.x;
    float s = max(z, 0.0) / len;
    // Zug nach hinten: feine Schlieren, zu schwach und zu dicht für einzelne Knoten
    float rush = 0.6 * sin(z * 11.0 - vJet.w * 71.0) + 0.4 * sin(z * 23.0 - vJet.w * 113.0 + 1.7);
    float shell = mix(0.76 + 0.16 * exp(-s * 6.0), 1.0, boost) * (1.0 - pow(s, 1.0 + 0.65 * boost)) + 0.01;
    float lance = 0.35 * (1.0 - pow(min(s / mix(0.78, 0.88, boost), 1.0), 1.3)) + 0.001;
    float m = clamp(1.0 - b / shell, 0.0, 1.0);
    float core = (1.0 - smoothstep(0.62, 1.0, b / lance)) * smoothstep(0.0, 0.30, vPower.x); // ohne Gas kein Kern
    // Mantel in Strahlfarbe, Violett am Saum und zur Spitze hin
    vec3 tint = vTint * mix(vec3(1.0), vec3(2.0, 1.10, 1.18), boost);
    vec3 violet = tint * vec3(1.0, 0.16, 0.85) + vec3(0.09, 0.0, 0.06);
    float body = smoothstep(0.0, mix(0.40, 0.26, boost), m);
    vec3 c = mix(violet, tint, body * (1.0 - s * s * mix(1.0, s, boost))) * body * (0.42 + 0.42 * m + boost * (0.95 - 0.50 * s)) * (1.0 + 0.07 * rush);
    // Kern kühlt nach hinten ab: Weiß, Eisblau, Strahlfarbe. Boost heizt ihn auf und schiebt das Weiß nach hinten
    vec3 hot = mix(vec3(0.85, 1.05, 1.15), vec3(1.55, 1.75, 1.80), boost) + vTint * 0.12;
    float cool = smoothstep(mix(0.05, 0.35, boost), mix(0.85, 1.0, boost), s);
    c = mix(c, mix(hot, vTint * 1.15 + 0.10, cool) * (1.0 + 0.04 * rush), core);
    c *= 1.0 - smoothstep(0.88, 1.0, s); // Spitze läuft aus, statt als Pixelfaden zu flimmern
    c *= 0.05 + 0.95 * vPower.x;
    gl_FragColor = vec4(c * vFog.a, 1.0);
  }`;

function plumeGeometry(jets: readonly Jet[], round: number): BufferGeometry {
  const pos: number[] = []; const jet: number[] = []; const depth: number[] = []; const index: number[] = [];
  const wide = 1 / Math.cos(Math.PI / round); // Ecken so weit außen, dass die Kanten den Mantel nicht beschneiden
  for (const j of jets) {
    const base = pos.length / 3;
    for (const z of [-1, 0, 0.35, 0.7, 1]) for (let k = 0; k < round; k++) {
      const a = (k / round) * Math.PI * 2;
      pos.push(Math.cos(a) * wide, Math.sin(a) * wide, z); jet.push(j.x, j.y, j.r, EXIT); depth.push(EXIT - HEARTH - 0.01);
    }
    for (let i = 0; i < 4; i++) for (let k = 0; k < round; k++) {
      const a = base + i * round + k; const b = base + i * round + ((k + 1) % round);
      index.push(a, b, b + round, a, b + round, a + round);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aJet', new BufferAttribute(new Float32Array(jet), 4));
  g.setAttribute('aDepth', new BufferAttribute(new Float32Array(depth), 1));
  g.setIndex(index);
  // Die Form entsteht im Shader, deshalb hier von Hand
  g.boundingSphere = new Sphere(new Vector3(0, 0, 5.5), 4);
  return g;
}

function plumeMaterial(power: IUniform, time: IUniform<number>, alarm: IUniform<Vector4>): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: PLUME_VERTEX, fragmentShader: PLUME_FRAGMENT, uniforms: { uAir: shared.uAir, uPower: power, uTime: time, uAlarm: alarm },
    blending: AdditiveBlending, transparent: true, depthWrite: false,
  });
}

// ---------------------------------------------------------------- Spieler

/** Anteil, um den sich ein Wert in dt seinem Ziel nähert, unabhängig von der Bildrate. */
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

/** Warnfarben bei wenig Energie: Bernstein, dann Orangerot. */
const WARN: readonly P3[] = [[1.0, 0.30, 0.025], [1.0, 0.045, 0.030]];

/** `fins: false` ist nur zum Messen da (dev/ship.html?flossen=0). */
export function createShipModel(fins = true): ShipModel {
  const shape = buildShip(0, fins);
  // 1 und 2: Bremsklappen links und rechts, 3 und 4: ihre Stößel. Die linke Seite ist gespiegelt
  const { axis, hinge, foot } = joint;
  const left = (): Vector4 => new Vector4(axis[0], -axis[1], -axis[2], 0); const right = (): Vector4 => new Vector4(...axis, 0);
  const flaps = [left(), right(), left(), right()] as const;
  const glow = new Vector4(1, 1.5, 0, 0.8);
  const power = { value: new Vector4() }; const time01 = { value: 0 };
  const alarm = { value: new Vector4(...WARN[0], 0) };
  const material = hullMaterial([PAINT], 1, baked(SHADE[0], plain(255, 0, 0)), {
    uAlarm: alarm,
    uRelief: baked(RELIEF, plain(128, 128, 128)),
    uWeave: { value: 8 / TOW },
    uGlow: { value: glow },
    uFlap: { value: flaps },
    uHinge: { value: [hinge, foot].flatMap((p) => [new Vector3(-p[0], p[1], p[2]), new Vector3(...p)]) },
  });
  const object = new Group();
  object.name = 'Limelight';
  const hull = new Mesh(shape, material);
  hull.name = 'hull';
  const plumes = new Mesh(plumeGeometry(JETS, 16), plumeMaterial(power, time01, alarm));
  plumes.name = 'plumes';
  plumes.renderOrder = 2;
  object.add(hull, plumes);

  let throttle = 0; let boost = 0; let brake = 0; let lamp = 0; let speed = 0; let ground = 1; let warn = 0;
  const update = (state: ShipVisualState, dt: number, time: number): void => {
    throttle += (state.throttle - throttle) * ease(7, dt);
    boost += (state.boost - boost) * ease(state.boost > boost ? 14 : 5, dt);
    brake += (state.brake - brake) * ease(12, dt);
    lamp += (state.brake - lamp) * ease(26, dt); // Licht in rund 90 ms, die Klappen folgen etwas träger
    speed += (state.speed - speed) * ease(4, dt);
    ground += ((state.airborne ? 0 : 1) - ground) * ease(8, dt);

    const flicker = 1 + 0.03 * Math.sin(time * 47) + 0.02 * Math.sin(time * 83 + 1.3);
    glow.x = (1.05 + 0.65 * throttle + 0.7 * boost) * flicker;
    glow.z = 0.035 + 2.1 * lamp; // aus: dunkles Rubinrot
    glow.w = (0.35 + 0.9 * Math.min(speed, 1.45)) * (0.3 + 0.7 * ground);
    // Warnung: Schwebelicht, Positionslichter und Strahlmantel stehen in der Warnfarbe, nur ihre Helligkeit pulsiert (gemischt mit Eisblau würde Rot lila). Das Bremslicht bleibt frei
    const level = state.alarm ?? 0; const pulse = state.pulse ?? 0;
    warn += ((level > 0 ? 1 : 0) - warn) * ease(level > 0 ? 12 : 40, dt);
    if (level > 0) { const [r, g, b] = WARN[level - 1]!; const k = 0.35 + 0.65 * pulse; alarm.value.set(r * k, g * k, b * k, 0); }
    alarm.value.w = warn;
    glow.y = 1.5 + warn * 1.3 * pulse;
    glow.w += warn * (1.2 * pulse - 0.1);
    power.value.set(throttle, Math.min(1, Math.max(0, boost)), 0, 0);
    time01.value = time % 1000;

    const open = FLAP_OPEN * brake; const strut = strutAngle(open);
    flaps[0].w = flaps[1].w = open; flaps[2].w = flaps[3].w = strut;
  };
  update({ throttle: 0, boost: 0, brake: 0, steer: 0, lean: 0, speed: 0, airborne: false }, 0, 0);

  return { object, nozzles: JETS.map((j) => new Vector3(j.x, j.y, EXIT)), update };
}

// ---------------------------------------------------------------- Flotte

/** Höchstzahl je Detailstufe; der Rest rutscht eine Stufe tiefer. */
const NEAR_MAX = 4;
const MID_MAX = 9;
const RADIUS = 4.4;
const PLUME_REACH = 9;

export function createShipFleet(capacity: number): ShipFleet {
  const object = new Group();
  object.name = 'fleet';
  const matrices = new Float32Array(capacity * 16);
  const powers = new Float32Array(capacity);
  const depth = new Float32Array(capacity);
  const order = new Int32Array(capacity);
  const time01 = { value: 0 };
  const hull = (level: 0 | 1 | 2 | 3): ShaderMaterial => hullMaterial(SCHEMES, 0, level < 3 ? baked(SHADE[level as 1 | 2], plain(255, 0, 0)) : null, {});
  // Zwei Puffer je Bild statt acht: Alle drei Rumpfstufen lesen aus demselben, jede ab ihrem festen Platz
  const nearMax = Math.min(NEAR_MAX, capacity); const midMax = Math.min(MID_MAX, capacity);
  const stream = (count: number): InstancedInterleavedBuffer => new InstancedInterleavedBuffer(new Float32Array(count * 16), 16, 1).setUsage(DynamicDrawUsage) as InstancedInterleavedBuffer;
  const hulls = stream(nearMax + midMax + capacity); const jets = stream(capacity);
  const layer = (geometry: BufferGeometry, material: ShaderMaterial, buffer: InstancedInterleavedBuffer, first: number, name: string): InstancedMesh<BufferGeometry, ShaderMaterial> => {
    const mesh = new InstancedMesh(geometry, material, 0);
    mesh.instanceMatrix = new InterleavedBufferAttribute(buffer, 16, first * 16) as unknown as InstancedBufferAttribute;
    mesh.frustumCulled = false;
    mesh.name = name;
    object.add(mesh);
    return mesh;
  };
  const near = layer(buildShip(1), hull(1), hulls, 0, 'near');
  const middle = layer(buildShip(2), hull(2), hulls, nearMax, 'middle');
  const far = layer(buildShip(3), hull(3), hulls, nearMax + midMax, 'far');
  const plumes = layer(plumeGeometry(JETS, 8), plumeMaterial({ value: new Vector4() }, time01, { value: new Vector4() }), jets, 0, 'plumes');
  plumes.renderOrder = 2;
  const layers = [near, middle, far, plumes];

  const put = (mesh: InstancedMesh, to: Float32Array, first: number, i: number): void => {
    const o = (first + mesh.count++) * 16; const s = i * 16;
    for (let k = 0; k < 16; k++) to[o + k] = matrices[s + k]!;
    to[o + 3] = i % SCHEMES.length; to[o + 7] = powers[i]!; // liest INSTANCE_GLSL
  };
  const hullData = hulls.array as Float32Array; const jetData = jets.array as Float32Array;

  return {
    object,
    set(index: number, matrix: Matrix4, power: number): void {
      if (index < 0 || index >= capacity) return;
      matrix.toArray(matrices, index * 16);
      powers[index] = power;
    },
    commit(count: number, camera: PerspectiveCamera, time: number): void {
      time01.value = time % 1000;
      for (const m of layers) m.count = 0;
      camera.updateMatrixWorld(); // sonst sortiert die Flotte nach der Kamera des letzten Bildes
      const v = camera.matrixWorldInverse.elements;
      const tanY = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom; const tanX = tanY * camera.aspect;
      const lenY = Math.sqrt(1 + tanY * tanY); const lenX = Math.sqrt(1 + tanX * tanX);
      let visible = 0;
      const n = Math.min(count, capacity);
      for (let i = 0; i < n; i++) {
        const o = i * 16;
        // Mittelpunkt zwischen Rumpf und Strahlspitze
        const reach = powers[i]! > 1 ? PLUME_REACH * 0.25 : 0.5;
        const x = matrices[o + 12]! + matrices[o + 8]! * reach; const y = matrices[o + 13]! + matrices[o + 9]! * reach; const z = matrices[o + 14]! + matrices[o + 10]! * reach;
        const cx = v[0]! * x + v[4]! * y + v[8]! * z + v[12]!;
        const cy = v[1]! * x + v[5]! * y + v[9]! * z + v[13]!;
        const cz = -(v[2]! * x + v[6]! * y + v[10]! * z + v[14]!);
        const r = RADIUS + reach;
        if (cz < -r + camera.near || cz > camera.far + r) continue;
        if (Math.abs(cx) > cz * tanX + r * lenX || Math.abs(cy) > cz * tanY + r * lenY) continue;
        const d = (cx * cx + cy * cy + cz * cz) * tanY * tanY;
        // Einsortieren nach Bildgröße: nah zuerst, das spart auch verdeckte Pixel
        let k = visible++;
        while (k > 0 && depth[k - 1]! > d) { depth[k] = depth[k - 1]!; order[k] = order[k - 1]!; k--; }
        depth[k] = d; order[k] = i;
      }
      for (let k = 0; k < visible; k++) {
        const i = order[k]!; const d = depth[k]!;
        if (d < 14 * 14 && near.count < nearMax) put(near, hullData, 0, i);
        else if (d < 42 * 42 && middle.count < midMax) put(middle, hullData, nearMax, i);
        else put(far, hullData, nearMax + midMax, i);
        if (d < 220 * 220) put(plumes, jetData, 0, i);
      }
      for (const m of layers) m.visible = m.count > 0;
      if (visible) { hulls.needsUpdate = true; jets.needsUpdate = true; }
    },
  };
}

