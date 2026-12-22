import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, Group, InstancedBufferAttribute,
  InstancedMesh, DynamicDrawUsage, LinearFilter, LinearMipmapLinearFilter, Mesh, NoColorSpace, ShaderMaterial, Sphere, Vector3, Vector4,
  type IUniform, type Matrix4, type PerspectiveCamera,
} from 'three';
import type { ShipFleet, ShipModel, ShipVisualState } from './contracts';
import { FOG_FRAGMENT, FOG_VERTEX } from './shading';

/*
 * "Limelight": ein einziger geschlossener Rumpf. Vorn ein breites, gespaltenes Kinn, hinter dem
 * Cockpit eine Taille, dahinter zwei Hüften, aus denen kurze Stummelflossen wachsen. Vier eckige
 * Düsen sitzen im Heck. Eine einzelne Finne steht links der Mitte, ein Streifen führt zu ihr hin.
 *
 * Der Rumpf ist eine Fläche über (z, Umfang). Farbfelder, Nummer und Lampen werden als Vielecke
 * in die Dreiecke geschnitten: scharfe Farbkanten in jeder Auflösung, ohne Textur.
 */

/** Startnummer. Bewusst nicht 07: Die gehört in diesem Genre schon zu einem bekannten Gleiter. */
const RACE_NUMBER = '73';

type P3 = readonly [number, number, number];
type P2 = readonly [number, number];

const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a: number, b: number, x: number): number => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const range = (a: number, b: number, n: number): number[] => Array.from({ length: n + 1 }, (_, i) => mix(a, b, i / n));

// ---------------------------------------------------------------- Oberflächen

/** Farbplatz: 0 fest, 1 bis 3 kommen aus dem Lackschema (Haupt-, Zweit-, Akzentfarbe). */
interface Skin {
  rgb: P3;
  slot: number;
  /** Spiegelung bei senkrechtem Blick, 0..1 */
  gloss: number;
  /** Unschärfe der Spiegelung in Mip-Stufen, 0..8 */
  rough: number;
  /** 0 keins, 1 Düse, 2 Positionslicht, 3 Bremslicht, 4 Schwebefeld */
  glow: number;
}
const skin = (rgb: P3, gloss: number, rough: number, slot = 0, glow = 0): Skin => ({ rgb, slot, gloss, rough, glow });

const PAINT = skin([1, 1, 1], 0.10, 0, 1);
const SECOND = skin([1, 1, 1], 0.10, 0, 2);
const ACCENT = skin([1, 1, 1], 0.09, 0, 3);
const GRAPHITE = skin([0.040, 0.046, 0.062], 0.20, 1.6);
const DARK = skin([0.012, 0.013, 0.020], 0.06, 3);
const BEZEL = skin([0.10, 0.11, 0.14], 0.34, 1.2);
const GLASS = skin([0.006, 0.010, 0.016], 0.24, 0);
const HEAT_WALL = skin([0.03, 0.05, 0.30], 0, 0, 0, 1);
const HEAT_EDGE = skin([0.26, 0.05, 1.0], 0, 0, 0, 1);
const HEAT_MID = skin([0.03, 0.62, 1.1], 0, 0, 0, 1);
const HEAT_CORE = skin([1.0, 1.0, 1.0], 0, 0, 0, 1);
const LAMP = skin([0.62, 0.95, 1.0], 0, 0, 0, 2);
const BRAKE = skin([1.0, 0.10, 0.02], 0, 0, 0, 3);
const HOVER = skin([0.10, 0.65, 1.0], 0, 0, 0, 4);

type Scheme = readonly [P3, P3, P3];
const LIMELIGHT: Scheme = [[0.36, 0.80, 0.008], [0.78, 0.80, 0.84], [1.0, 0.15, 0.004]];
/** Lackschemata der Flotte. Kein Limettengelb: Das bleibt dem Spieler. */
const SCHEMES: readonly Scheme[] = [
  [[0.80, 0.02, 0.30], [0.82, 0.84, 0.88], [0.05, 0.70, 0.90]],
  [[0.95, 0.20, 0.010], [0.05, 0.05, 0.07], [0.90, 0.88, 0.80]],
  [[0.03, 0.55, 0.62], [0.88, 0.90, 0.90], [1.0, 0.20, 0.02]],
  [[0.26, 0.05, 0.72], [0.80, 0.80, 0.88], [0.45, 0.90, 0.02]],
  [[0.72, 0.012, 0.02], [0.88, 0.86, 0.82], [0.06, 0.06, 0.08]],
  [[0.76, 0.78, 0.82], [0.62, 0.02, 0.22], [0.05, 0.06, 0.09]],
  [[0.02, 0.50, 0.20], [0.86, 0.88, 0.80], [0.90, 0.05, 0.35]],
  [[0.90, 0.30, 0.42], [0.10, 0.04, 0.22], [0.10, 0.80, 0.95]],
];

// ---------------------------------------------------------------- Netz

interface Vert { p: P3; n: P3; ao: number }
interface Tri { v: [Vert, Vert, Vert]; skin: Skin; flap: number }

const lerpVert = (a: Vert, b: Vert, t: number): Vert => ({
  p: [mix(a.p[0], b.p[0], t), mix(a.p[1], b.p[1], t), mix(a.p[2], b.p[2], t)],
  n: [mix(a.n[0], b.n[0], t), mix(a.n[1], b.n[1], t), mix(a.n[2], b.n[2], t)],
  ao: mix(a.ao, b.ao, t),
});
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: P3): P3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** Ort auf 0,1 mm gerundet, als eine Zahl: 3 x 17 Bit. */
const key = (p: P3): number => ((Math.round(p[0] * 1e4) + 65536) * 131072 + Math.round(p[1] * 1e4) + 65536) * 131072 + Math.round(p[2] * 1e4) + 65536;

type SkinAt = Skin | ((i: number, j: number) => Skin);
type AoAt = number | ((p: P3) => number);

class Shell {
  tris: Tri[] = [];

  /**
   * Fläche über ein Punktgitter. Innerhalb der Fläche weich schattiert, zu anderen Flächen eine Kante.
   * Außen ist dort, wo (Spalte × Zeile) hinzeigt.
   */
  patch(grid: readonly (readonly P3[])[], paint: SkinAt, ao: AoAt = 1, flap = 0): this {
    const sums = new Map<number, [number, number, number]>();
    const faces: (readonly [P3, P3, P3, Skin])[] = [];
    for (let i = 0; i + 1 < grid.length; i++) {
      const a = grid[i]!; const b = grid[i + 1]!;
      for (let j = 0; j + 1 < a.length; j++) {
        const s = typeof paint === 'function' ? paint(i, j) : paint;
        const q = [a[j]!, a[j + 1]!, b[j + 1]!, b[j]!] as const;
        // Kürzere Diagonale, damit gebogene Flächen nicht knicken
        const d0 = sub(q[2], q[0]); const d1 = sub(q[3], q[1]);
        const swap = Math.hypot(...d1) < Math.hypot(...d0) - 1e-6;
        for (const t of swap ? [[0, 1, 3], [1, 2, 3]] as const : [[0, 1, 2], [0, 2, 3]] as const) {
          faces.push([q[t[0]], q[t[1]], q[t[2]], s]);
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
    const vert = (p: P3): Vert => ({ p, n: unit(sums.get(key(p))!), ao: typeof ao === 'number' ? ao : ao(p) });
    for (const [a, b, c, s] of faces) {
      if (Math.hypot(...cross(sub(b, a), sub(c, a))) < 1e-7) continue;
      this.tris.push({ v: [vert(a), vert(b), vert(c)], skin: s, flap });
    }
    return this;
  }

  /** Schließt einen Ring mit einem Fächer. */
  fan(ring: readonly P3[], centre: P3, paint: Skin, ao: AoAt = 1, flap = 0): this {
    return this.patch([ring, ring.map(() => centre)], paint, ao, flap);
  }

  /** Nimmt die rechte Hälfte und ergänzt die linke. `swap` ordnet der linken Seite andere Klappen zu. */
  mirrored(other: Shell, swap: (flap: number) => number = (f) => f): this {
    const flip = (v: Vert): Vert => ({ p: [-v.p[0], v.p[1], v.p[2]], n: [-v.n[0], v.n[1], v.n[2]], ao: v.ao });
    for (const t of other.tris) {
      this.tris.push(t, { v: [flip(t.v[0]), flip(t.v[2]), flip(t.v[1])], skin: t.skin, flap: swap(t.flap) });
    }
    return this;
  }

  add(other: Shell): this { for (const t of other.tris) this.tris.push(t); return this; }

  /**
   * Schneidet ein konvexes Vieleck in die Haut und färbt das Innere um.
   * `axis` ist die Blickrichtung, `sign` die Seite, von der aus gestempelt wird.
   */
  stamp(axis: 0 | 1 | 2, sign: number, poly: readonly P2[], paint: Skin, only: (t: Tri) => boolean = (t) => t.skin === PAINT): this {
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
      const emit = (f: Vert[], s: Skin): void => {
        for (let i = 1; i + 1 < f.length; i++) out.push({ v: [f[0]!, f[i]!, f[i + 1]!], skin: s, flap: t.flap });
      };
      emit(inside, paint);
      for (const f of rest) emit(f, t.skin);
    }
    this.tris = out;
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
      const points = [...loose.values()];
      const out: Tri[] = [];
      let hits = 0;
      for (const [n, t] of this.tris.entries()) {
        let done = false;
        for (let i = 0; i < 3 && !done; i++) {
          const a = t.v[i]!; const b = t.v[(i + 1) % 3]!; const c = t.v[(i + 2) % 3]!;
          if (!open(corners[n]![i]!, corners[n]![(i + 1) % 3]!)) continue;
          const d = sub(b.p, a.p); const l2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
          const on: (readonly [number, P3])[] = [];
          for (const p of points) {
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
            out.push({ v: [last, m, c], skin: t.skin, flap: t.flap });
            last = m;
          }
          out.push({ v: [last, b, c], skin: t.skin, flap: t.flap });
          done = true; hits++;
        }
        if (!done) out.push(t);
      }
      this.tris = out;
      if (!hits) break;
    }
    return this;
  }

  geometry(): BufferGeometry {
    const index: number[] = []; const seen = new Map<string, number>();
    const pos: number[] = []; const nrm: number[] = []; const col: number[] = []; const surf: number[] = []; const id: number[] = [];
    // Dunkle Farben brauchen Stufen: als Wurzel gespeichert, im Shader quadriert
    const byte = (x: number): number => Math.round(clamp01(x) * 255);
    for (const t of this.tris) {
      const s = t.skin;
      for (const v of t.v) {
        const n = unit(v.n).map((x) => Math.round(x * 127));
        const k = `${key(v.p)}|${n.join()}|${s.rgb.join()}|${s.slot}|${s.gloss}|${s.rough}|${s.glow}|${t.flap}|${byte(v.ao)}`;
        let i = seen.get(k);
        if (i === undefined) {
          i = pos.length / 3; seen.set(k, i);
          pos.push(...v.p); nrm.push(n[0]!, n[1]!, n[2]!, 0);
          col.push(byte(Math.sqrt(s.rgb[0])), byte(Math.sqrt(s.rgb[1])), byte(Math.sqrt(s.rgb[2])), byte(v.ao));
          surf.push(byte(s.gloss), byte(s.rough / 8));
          id.push(s.slot, t.flap, s.glow, 0);
        }
        index.push(i);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Int8Array(nrm), 4, true));
    g.setAttribute('aColor', new BufferAttribute(new Uint8Array(col), 4, true));
    g.setAttribute('aSurf', new BufferAttribute(new Uint8Array(surf.flatMap((x, i) => (i % 2 ? [x, 0, 0] : [x]))), 4, true));
    g.setAttribute('aId', new BufferAttribute(new Uint8Array(id), 4));
    g.setIndex(new BufferAttribute(pos.length / 3 < 65536 ? new Uint16Array(index) : new Uint32Array(index), 1));
    g.boundingSphere = new Sphere(new Vector3(0, 0.1, 0), 4.4);
    return g;
  }
}

// ---------------------------------------------------------------- Rumpfform

/** Monotone kubische Kurve durch Stützstellen: keine Überschwinger zwischen den Spanten. */
function curve(keys: readonly P2[]): (x: number) => number {
  const n = keys.length;
  const slope = keys.map((_, i) => {
    if (i === 0 || i === n - 1) return 0;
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

const NOSE = -3.62;
const TAIL = 3.45;
/** Spanten von vorn nach hinten: Breite am Gürtel, Höhe Gürtel, Kamm der Hüfte, Tal, Mitte, Boden. */
const FRAMES: readonly (readonly number[])[] = [
  //  z     xw     ys     xt     yt     yv     yc     xb     yb
  [-3.62, 1.46, -0.24, 1.02, 0.03, -0.01, -0.03, 1.22, -0.39],
  [-3.30, 1.61, -0.23, 1.12, 0.09, 0.01, 0.00, 1.34, -0.42],
  [-2.40, 1.65, -0.19, 1.14, 0.18, 0.06, 0.09, 1.34, -0.46],
  [-1.20, 1.52, -0.15, 1.08, 0.27, 0.13, 0.27, 1.22, -0.50],
  [0.00, 1.33, -0.10, 1.00, 0.34, 0.21, 0.36, 1.06, -0.50],
  [0.60, 1.38, -0.06, 1.02, 0.40, 0.25, 0.38, 1.08, -0.49],
  [1.50, 1.74, 0.00, 1.20, 0.54, 0.29, 0.38, 1.28, -0.46],
  [2.40, 1.92, 0.02, 1.38, 0.61, 0.33, 0.38, 1.46, -0.43],
  [3.00, 1.92, 0.02, 1.43, 0.59, 0.35, 0.38, 1.50, -0.40],
  [3.45, 1.88, 0.01, 1.42, 0.53, 0.35, 0.37, 1.48, -0.37],
];
const frame = [1, 2, 3, 4, 5, 6, 7, 8].map((c) => curve(FRAMES.map((r) => [r[0]!, r[c]!] as const)));
/** Stummelflosse: Ausladung über die Rumpfbreite hinaus. */
const finOut = curve([[1.2, 0], [1.9, 0.09], [2.75, 0.23], [3.2, 0.24], [3.45, 0.21]]);
const VALLEY = 0.6;

/** Schulterkante zwischen Flanke und Hüftdeck, als Anteil von Kamm (0) bis Gürtel (1) und in der Höhe. */
const SHOULDER_X = 0.86;
const SHOULDER_Y = 0.74;
/** Flanke von Gürtel (t = 0) über die Schulter (t = 0,5) zum Kamm (t = 1): zwei gespannte Bögen mit einer Kante. */
function flank(t: number): P2 {
  if (t <= 0.5) { const a = t * 2; return [mix(1, SHOULDER_X, a) + 0.10 * a * (1 - a), SHOULDER_Y * a]; }
  const a = t * 2 - 1;
  return [mix(SHOULDER_X, 0, a), mix(SHOULDER_Y, 1, 1 - (1 - a) * (1 - a))];
}

/** Verzieht das fertige Netz: Kerbe im Kinn, Heck nach vorn geneigt, damit die Düsen zur Kamera zeigen. */
function bend(x: number, y: number, z: number): P3 {
  const front = 1 - smooth(NOSE, -2.0, z);
  // Unten bleibt eine Lippe stehen: Das Kinn ist gespalten, aber nicht offen
  const cleft = (1 - smooth(0.06, 0.38, Math.abs(x))) * mix(0.25, 1, smooth(-0.36, -0.22, y));
  const rear = smooth(2.2, TAIL, z);
  // Ecken leicht zurückgenommen, damit das breite Kinn nach vorn drängt
  const sweep = 0.30 * Math.pow(Math.abs(x) / 1.5, 2.5);
  return [x, y - 0.09 * front * cleft, z + front * (0.46 * cleft + sweep) - rear * 0.42 * (y + 0.05)];
}

interface Detail { z: readonly number[]; bottom: number; side: number; band: number; fender: number; deck: number }

/** Ein Spant als Ring: Boden Mitte, rechts hoch, Deck Mitte, links herunter. */
function ringAt(z: number, d: Detail): P3[] {
  const [xw0, ys0, xt0, yt0, yv0, yc0, xb0, yb0] = frame.map((f) => f(z)) as [number, number, number, number, number, number, number, number];
  // Runde Bugkante: Höhe läuft zum Ende hin elliptisch zusammen
  const s = clamp01((z - NOSE) / 0.42);
  const k = mix(0.58, 1, Math.sqrt(1 - (1 - s) * (1 - s)));
  const mid = ys0 - 0.02;
  const h = (y: number): number => mid + (y - mid) * k;
  const ys = h(ys0); const yt = h(yt0); const yv = h(yv0); const yc = h(yc0); const yb = h(yb0);
  const out = finOut(z);
  const half = (0.026 + 0.05 * clamp01(out / 0.3)) * k;
  const right: P2[] = [];
  for (let j = 0; j <= d.bottom; j++) { const a = j / d.bottom; right.push([xb0 * a, yb + 0.035 * a * a * a]); }
  for (let j = 1; j <= d.side; j++) {
    const a = j / d.side;
    right.push([mix(xb0, xw0, Math.pow(a, 0.85)) + out * a * a * a, mix(yb + 0.035, ys - half, a)]);
  }
  for (let j = 1; j <= d.band; j++) right.push([xw0 + out, ys - half + (2 * half * j) / d.band]);
  for (let j = 1; j <= d.fender; j++) {
    const [x, y] = flank(j / d.fender);
    right.push([mix(xt0, xw0, x) + out * Math.pow(clamp01(1 - (2 * j) / d.fender), 2), mix(ys + half, yt, y)]);
  }
  const deck = (a: number): number => (a > VALLEY
    ? mix(yv, yt, Math.pow((a - VALLEY) / (1 - VALLEY), 1.7))
    : mix(yv, yc, 1 - smooth(0, VALLEY, a)));
  for (let j = 1; j <= d.deck; j++) { const a = 1 - j / d.deck; right.push([xt0 * a, deck(a)]); }
  const ring: P3[] = right.map(([x, y]) => bend(x, y, z));
  for (let j = right.length - 2; j >= 0; j--) { const [x, y] = right[j]!; ring.push(bend(-x, y, z)); }
  return ring;
}

/** Höhe des Decks bei (x, z), vor der Verformung. Für Teile, die auf dem Deck sitzen. */
function deckHeight(x: number, z: number): number {
  const xt = frame[2]!(z); const yt = frame[3]!(z); const yv = frame[4]!(z); const yc = frame[5]!(z);
  const a = Math.min(1, Math.abs(x) / xt);
  return a > VALLEY ? mix(yv, yt, Math.pow((a - VALLEY) / (1 - VALLEY), 1.7)) : mix(yv, yc, 1 - smooth(0, VALLEY, a));
}

const hullAo = (p: P3): number => mix(0.35, 1, smooth(-0.52, -0.05, p[1]));

/** Abgerundetes Rechteck als Superellipse, gegen den Uhrzeigersinn von unten beginnend. */
function roundRect(hw: number, hh: number, n: number, e: number): P2[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2; const c = Math.cos(a); const s = Math.sin(a);
    const r = Math.pow(Math.pow(Math.abs(c), e) + Math.pow(Math.abs(s), e), -1 / e);
    return [c * r * hw, s * r * hh] as const;
  });
}

// ---------------------------------------------------------------- Heck

const TRANSOM_Y = 0.02;
const RECESS = 0.34;
interface Jet { x: number; y: number; hw: number; hh: number }
const JETS: readonly Jet[] = [
  { x: -1.29, y: 0.03, hw: 0.27, hh: 0.165 },
  { x: -0.48, y: 0.03, hw: 0.45, hh: 0.225 },
  { x: 0.48, y: 0.03, hw: 0.45, hh: 0.225 },
  { x: 1.29, y: 0.03, hw: 0.27, hh: 0.165 },
];
const tilt = (y: number): number => -0.42 * (y + 0.05);

function buildTransom(s: Shell, outer: readonly P3[], level: number): void {
  // Öffnung: Trapez mit runden Ecken, Punkt für Punkt in Richtung der Außenkante
  const opening = (p: P3, inset: number): P2 => {
    const dx = p[0]; const dy = p[1] - TRANSOM_Y;
    const hw = 1.66 - inset; const hh = (dy > 0 ? 0.315 : 0.300) - inset;
    const a = Math.atan2(dy / hh, dx / hw); const c = Math.cos(a); const v = Math.sin(a);
    const r = Math.pow(Math.pow(Math.abs(c), 6) + Math.pow(Math.abs(v), 6), -1 / 6);
    const y = TRANSOM_Y + v * r * hh;
    return [c * r * hw * (1 + 0.10 * (y - TRANSOM_Y)), y];
  };
  const lip = outer.map((p): P3 => { const [x, y] = opening(p, 0); return [x, y, TAIL + tilt(y)]; });
  const lip2 = outer.map((p): P3 => { const [x, y] = opening(p, 0.02); return [x, y, TAIL - 0.03 + tilt(y)]; });
  const deep = outer.map((p): P3 => { const [x, y] = opening(p, 0.03); return [x, y, TAIL - RECESS + tilt(y)]; });
  // Der Lack zieht sich als Wulst um die Heckkante, darunter Graphit
  const roll = outer.map((p, i): P3 => [mix(p[0], lip[i]![0], 0.42), mix(p[1], lip[i]![1], 0.42), mix(p[2], lip[i]![2], 0.42) + 0.045]);
  s.patch([outer, roll], (_, j) => (outer[j]![1] > 0.06 && outer[j + 1]![1] > 0.06 ? PAINT : GRAPHITE), 0.95);
  s.patch([roll, lip], GRAPHITE, 0.9);
  s.patch([lip, lip2], BEZEL, 1);
  s.patch([lip2, deep], DARK, 0.5);
  s.fan(deep, [0, TRANSOM_Y, TAIL - RECESS + tilt(TRANSOM_Y)], DARK, 0.5);
  // Bremslichter: schmale Streifen über der Öffnung
  if (level < 3) for (const k of [1, -1]) s.stamp(2, 1, [[k * 0.80, 0.385], [k * 1.62, 0.385], [k * 1.60, 0.350], [k * 0.80, 0.350]], BRAKE, (t) => t.skin === GRAPHITE);

  const n = level === 0 ? 28 : level === 1 ? 20 : level === 2 ? 12 : 4;
  for (const j of JETS) {
    const loop = (k: number, z: number): P3[] => roundRect(j.hw * k - (1 - k) * 0, j.hh * k, n, level === 3 ? 1 : 4.5)
      .map(([x, y]) => [j.x + x, j.y + y, TAIL + z + tilt(j.y + y)] as const);
    const inset = (d: number, z: number): P3[] => roundRect(j.hw - d, j.hh - d, n, level === 3 ? 1 : 4.5)
      .map(([x, y]) => [j.x + x, j.y + y, TAIL + z + tilt(j.y + y)] as const);
    const centre: P3 = [j.x, j.y, TAIL - RECESS + 0.06 + tilt(j.y)];
    if (level === 3) {
      const quad: P3[] = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([x, y]) => [j.x + x! * j.hw * 0.85, j.y + y! * j.hh * 0.8, TAIL - 0.05 + tilt(j.y + y! * j.hh)] as const);
      s.fan(quad, [j.x, j.y, TAIL - 0.05 + tilt(j.y)], HEAT_MID);
      continue;
    }
    s.patch([inset(0, -RECESS), inset(0, -0.06)], GRAPHITE, 0.6);
    s.patch([inset(0, -0.06), inset(0.018, -0.035), inset(0.045, -0.035)], BEZEL);
    s.patch([inset(0.045, -0.035), inset(0.06, -RECESS + 0.06)], HEAT_WALL);
    s.patch([inset(0.06, -RECESS + 0.06), loop(0.66, -RECESS + 0.06)], HEAT_EDGE);
    s.patch([loop(0.66, -RECESS + 0.06), loop(0.46, -RECESS + 0.06)], HEAT_MID);
    s.fan(loop(0.46, -RECESS + 0.06), centre, HEAT_CORE);
  }
}

// ---------------------------------------------------------------- Aufbauten

/** Gewölbter Körper auf dem Deck. Unten offen, die Unterkante steckt im Rumpf. */
function arch(z: number, w: number, y0: number, y1: number, n: number, e = 2.3): P3[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * Math.PI; const c = Math.cos(a); const s = Math.sin(a);
    const r = Math.pow(Math.pow(Math.abs(c), e) + Math.pow(Math.abs(s), e), -1 / e);
    return [c * r * w, y0 + s * r * (y1 - y0), z] as const;
  });
}

const CANOPY_Z = [-2.12, 0.30] as const;
function buildCanopy(s: Shell, level: number): void {
  const nz = [18, 14, 7, 4][level]!; const n = [20, 16, 8, 4][level]!;
  const top = curve([[0, 0.02], [0.06, 0.20], [0.2, 0.50], [0.38, 0.735], [0.52, 0.80], [0.7, 0.75], [1, 0.50]]);
  const wide = curve([[0, 0.02], [0.05, 0.20], [0.2, 0.42], [0.42, 0.55], [0.6, 0.55], [0.8, 0.46], [1, 0.32]]);
  const rows = range(0, 1, nz).map((t) => {
    const u = t * t * 0.35 + t * 0.65; const z = mix(CANOPY_Z[0], CANOPY_Z[1], u);
    return arch(z, wide(u), Math.min(-0.02, top(u) - 0.02), top(u), n, 2.15);
  });
  s.patch(rows, GLASS);
  s.fan(rows[rows.length - 1]!, [0, 0.1, CANOPY_Z[1]], DARK, 0.4);
}

function buildScoop(s: Shell, level: number): void {
  const nz = [10, 8, 4, 1][level]!; const n = [16, 12, 8, 4][level]!;
  const z0 = 0.16; const z1 = 3.1;
  const top = curve([[0, 0.725], [0.12, 0.73], [0.4, 0.65], [0.75, 0.53], [1, 0.455]]);
  const wide = curve([[0, 0.58], [0.15, 0.60], [0.5, 0.56], [1, 0.47]]);
  // Maul nach vorn geneigt: oben weiter vorn als unten
  const lean = (p: P3, k: number): P3 => [p[0], p[1], p[2] - 0.30 * (p[1] - 0.45) * k];
  const rows = range(0, 1, nz).map((t) => arch(mix(z0, z1, t), wide(t), mix(0.1, 0.345, smooth(0.5, 0.8, t)), top(t), n, 4.5).map((p) => lean(p, 1 - t)));
  s.patch(rows, GRAPHITE);
  s.fan(rows[nz]!, [0, 0.345, z1], DARK, 0.6);
  const lip = arch(z0, 0.545, 0.1, 0.695, n, 4.5).map((p) => lean(p, 1));
  const lip0 = arch(z0 - 0.025, 0.575, 0.1, 0.725, n, 4.5).map((p) => lean(p, 1));
  const deep = arch(z0 + 0.35, 0.50, 0.1, 0.64, n, 4.5).map((p) => lean(p, 1));
  s.patch([lip, lip0, rows[0]!], ACCENT);
  s.patch([deep, lip], DARK, 0.6);
  s.fan([...deep].reverse(), [0, 0.1, z0 + 0.4], DARK, 0.3);
}

const FIN_X = -0.74;
const FIN_HINGE = 2.80;
/** Einzelne Finne links der Mitte. Der hintere Teil ist das Seitenruder. */
function buildFin(s: Shell, level: number): void {
  const y0 = 0.345; const y1 = 0.885; // Wurzel dicht unter dem Deck, darunter liegt schon der Düsenschacht
  const nose = (y: number): number => mix(1.62, 2.45, Math.pow((y - y0) / (y1 - y0), 0.85));
  const tail = (y: number): number => mix(3.24, 3.42, (y - y0) / (y1 - y0));
  const thick = (y: number): number => mix(0.105, 0.055, (y - y0) / (y1 - y0));
  const ys = range(y0, y1 - 0.03, level === 0 ? 4 : level === 1 ? 3 : 1); ys.push(y1);
  /** Umriss eines Höhenschnitts zwischen den Tiefen a und b, gegen den Uhrzeigersinn von oben. */
  const section = (y: number, from: number, to: number, n: number): P3[] => {
    const a = nose(y); const b = tail(y); const lipIn = y === y1 ? 0.55 : 1;
    const side = (t: number): number => thick(y) * lipIn * Math.min(1, Math.sqrt(clamp01(t / 0.28))) * mix(1, 0.62, smooth(0.5, 1, t));
    const ts = range(from, to, n).map((t) => (from === 0 ? (t * t) / to : t));
    const pt = (t: number, k: number): P3 => [FIN_X + k * side(t), y, mix(a, b, t)];
    return [...ts.map((t) => pt(t, -1)), ...[...ts].reverse().map((t) => pt(t, 1)), pt(ts[0]!, -1)];
  };
  const split = (y: number): number => (FIN_HINGE - nose(y)) / (tail(y) - nose(y));
  const n = [6, 5, 3, 2][level]!;
  const body = (from: (y: number) => number, to: (y: number) => number, paint: Skin, flap: number): void => {
    const rows = ys.map((y) => section(y, from(y), to(y), n));
    const g = rows[0]!.map((_, i) => rows.map((r) => r[i]!));
    // Flanken getrennt, damit Vorder- und Hinterkante scharf bleiben
    s.patch(g.slice(0, n + 1), paint, 1, flap);
    s.patch(g.slice(n, n + 2), paint, 1, flap);
    s.patch(g.slice(n + 1, 2 * n + 2), paint, 1, flap);
    s.patch(g.slice(2 * n + 1), paint, 1, flap);
    const top = rows[rows.length - 1]!;
    const mid = top[Math.floor(n * 0.6)]!;
    s.fan([...top].reverse(), [FIN_X, y1, mid[2]], paint, 1, flap);
  };
  if (level >= 2) { body(() => 0, () => 1, ACCENT, 0); return; }
  body(() => 0, (y) => split(y) - 0.006, PAINT, 0);
  body((y) => split(y) + 0.006, () => 1, ACCENT, level === 0 ? 3 : 0);
}

const BRAKE_Z = [2.22, 3.12] as const;
const brakeEdge = (z: number): P2 => { const t = (z - BRAKE_Z[0]) / (BRAKE_Z[1] - BRAKE_Z[0]); return [mix(1.06, 1.10, t), mix(1.50, 1.62, t)]; };

/** Oberfläche des Rumpfs über (x, z): vom Kamm nach außen fällt die Hüfte ab. */
function skinHeight(x: number, z: number): number {
  const xt = frame[2]!(z); const ax = Math.abs(x);
  if (ax <= xt) return deckHeight(x, z);
  const xw = frame[0]!(z); const ys = frame[1]!(z); const yt = frame[3]!(z);
  const a = 1 - clamp01((ax - xt) / (xw - xt)) / SHOULDER_X;
  return mix(ys, yt, mix(SHOULDER_Y, 1, 1 - (1 - a) * (1 - a)));
}

/** Rechte Bremsklappe: folgt der Hüfte und liegt einen Fingerbreit über ihr. */
function buildBrakeFlap(s: Shell): void {
  const nz = 6; const nx = 8;
  const at = (i: number, j: number, lift: number): P3 => {
    const z = mix(BRAKE_Z[0], BRAKE_Z[1], i / nz); const [a, b] = brakeEdge(z); const x = mix(a, b, j / nx);
    const p = bend(x, skinHeight(x, z), z);
    return [p[0], p[1] + lift, p[2]];
  };
  const grid = (lift: number): P3[][] => Array.from({ length: nz + 1 }, (_, i) => Array.from({ length: nx + 1 }, (_, j) => at(i, nx - j, lift)));
  const top = grid(0.022); const low = grid(-0.02);
  s.patch(top, (i) => (i >= nz - 1 ? ACCENT : PAINT), 1, 2);
  s.patch(low.map((r) => [...r].reverse()), DARK, 0.6, 2);
  const rim = (g: P3[][]): P3[] => [...g[0]!, ...g.slice(1).map((r) => r[nx]!), ...[...g[nz]!].reverse().slice(1), ...g.slice(0, nz).reverse().map((r) => r[0]!)];
  s.patch([rim(low), rim(top)], GRAPHITE, 0.8, 2);
}

// ---------------------------------------------------------------- Lackierung

/** Ziffern aus sieben Balken: oben, rechts oben, rechts unten, unten, links unten, links oben, Mitte. */
const DIGITS = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
function digitBars(digit: number): P2[][] {
  const w = 1; const h = 1.7; const b = 0.30; const m = h / 2;
  const box = (x0: number, y0: number, x1: number, y1: number): P2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const bars: Record<string, P2[]> = {
    a: box(0, h - b, w, h), d: box(0, 0, w, b), g: box(digit === 4 ? 0 : 0.12, m - b / 2, w, m + b / 2),
    b: box(w - b, m, w, h), c: box(w - b, 0, w, m), f: box(0, m, b, h), e: box(0, 0, b, m),
  };
  if (digit === 7) return [bars['a']!, [[0.16, 0], [0.50, 0], [w, h - b], [w - 0.36, h - b]]];
  return [...DIGITS[digit]!].map((k) => bars[k]!);
}

/** Setzt die Startnummer. `at` bildet Zahlenkoordinaten (Breite, Höhe) auf die Stempelebene ab. */
function stampNumber(s: Shell, axis: 0 | 1, sign: number, at: (u: number, v: number) => P2, paint: Skin, only: (t: Tri) => boolean): void {
  let u0 = 0;
  for (const ch of RACE_NUMBER) {
    for (const bar of digitBars(Number(ch))) s.stamp(axis, sign, bar.map(([u, v]) => at(u0 + u, v)), paint, only);
    u0 += 1.28;
  }
}

const flipX = (poly: readonly P2[]): P2[] => poly.map(([x, z]) => [-x, z] as const);

function paintHull(s: Shell, level: number): void {
  const onPaint = (t: Tri): boolean => t.skin === PAINT;
  const both = (poly: readonly P2[], paint: Skin, only = onPaint): void => { s.stamp(1, 1, poly, paint, only).stamp(1, 1, flipX(poly), paint, only); };
  // Streifen links der Mitte, vom Kinn bis zur Finne
  s.stamp(1, 1, [[-0.90, -3.7], [-0.56, -3.7], [-0.60, 3.5], [-0.88, 3.5]], SECOND);
  if (level < 2) s.stamp(1, 1, [[-0.51, -3.7], [-0.45, -3.7], [-0.49, 3.5], [-0.54, 3.5]], ACCENT);
  // Schräge Felder über den Hüften
  both([[1.02, 1.02], [2.3, 1.86], [2.3, 2.16], [1.02, 1.42]], SECOND);
  if (level < 2) both([[1.02, 1.52], [2.3, 2.24], [2.3, 2.32], [1.02, 1.60]], ACCENT);
  if (level < 2) {
    // Schacht unter den Bremsklappen
    const [a0, b0] = brakeEdge(BRAKE_Z[0]); const [a1, b1] = brakeEdge(BRAKE_Z[1]);
    if (level === 0) both([[a0 - 0.02, BRAKE_Z[0] - 0.07], [b0 + 0.02, BRAKE_Z[0] - 0.07], [b1 + 0.02, BRAKE_Z[1] - 0.2], [a1 - 0.02, BRAKE_Z[1] - 0.2]], DARK);
    // Lampen im Kinn
    for (const k of [1, -1]) {
      const lamp: P2[] = [[k * 0.56, -0.185], [k * 1.20, -0.13], [k * 1.14, -0.075], [k * 0.62, -0.115]];
      s.stamp(2, -1, lamp, LAMP, (t) => t.v[0].p[2] < -2.9 && t.skin !== LAMP);
    }
  }
}

// ---------------------------------------------------------------- Zusammenbau

const DETAIL: readonly Detail[] = [
  { z: [...range(0, 1, 7).map((t) => NOSE + 0.44 * t * t), ...range(-3.0, 1.0, 13), ...range(1.2, TAIL, 13)], bottom: 5, side: 4, band: 1, fender: 8, deck: 13 },
  { z: [...range(0, 1, 5).map((t) => NOSE + 0.44 * t * t), ...range(-2.9, 1.0, 9), ...range(1.3, TAIL, 9)], bottom: 4, side: 3, band: 1, fender: 6, deck: 10 },
  { z: [NOSE, -3.52, -3.2, -2.3, -1.1, 0.2, 1.2, 1.9, 2.6, TAIL], bottom: 3, side: 1, band: 1, fender: 2, deck: 5 },
  { z: [NOSE, -3.3, -1.6, 0.2, 1.6, 2.6, TAIL], bottom: 1, side: 1, band: 0, fender: 2, deck: 2 },
];

/** Stufe 0 = Spieler, 1 bis 3 = Flotte nah, mittel, fern. */
function buildShip(level: number): BufferGeometry {
  const d = DETAIL[level]!;
  const rings = d.z.map((z) => ringAt(z, d));
  const hull = new Shell();
  const total = rings[0]!.length - 1;
  const cols = (from: number, to: number): P3[][] => rings.map((r) => r.slice(from, to + 1));
  const chine = d.bottom; const belt = chine + d.side; const top = belt + d.band; const crown = top + d.fender;
  const pad = (_: number, j: number): Skin => (j === Math.floor(d.bottom * 0.6) || j === 2 * d.bottom - 1 - Math.floor(d.bottom * 0.6) ? HOVER : DARK);
  hull.patch(rings.map((r) => [...r.slice(total - chine, total), ...r.slice(0, chine + 1)]), level < 3 ? pad : DARK, 0.6);
  for (const [a, b, c, e] of [[chine, belt, top, crown], [total - belt, total - chine, total - crown, total - top]] as const) {
    hull.patch(cols(a, b), GRAPHITE, hullAo);
    const m = (c + e) / 2;
    if (d.fender % 2) hull.patch(cols(c, e), PAINT, hullAo);
    else hull.patch(cols(c, m), PAINT, hullAo).patch(cols(m, e), PAINT, hullAo);
  }
  if (d.band) { hull.patch(cols(belt, top), ACCENT); hull.patch(cols(total - top, total - belt), ACCENT); }
  hull.patch(cols(crown, total - crown), PAINT, hullAo);
  // Der schmale Schlitz zwischen Ober- und Unterkiefer
  const nose = rings[0]!; const noseY = frame[1]!(NOSE) - 0.02;
  hull.patch([nose.map((p): P3 => [p[0] * 0.02, noseY, bend(0, 0, NOSE)[2] + 0.06]), nose.map((p): P3 => [p[0] * 0.94, mix(noseY, p[1], 0.62), p[2] + 0.05]), nose], (i) => (i ? GRAPHITE : DARK), 0.8);
  buildScoop(hull, level);
  buildFin(hull, level);
  paintHull(hull, level);
  if (level < 2) {
    // Nummer groß auf der Motorhaube, für die Verfolgerkamera in die Tiefe gestreckt
    stampNumber(hull, 1, 1, (u, v) => [(u - 1.14 + (v - 0.85) * 0.10) * 0.34, 2.96 - v * 0.52], SECOND, (t) => t.skin === GRAPHITE && t.v[0].p[1] > 0.4);
  }
  const rest = new Shell();
  buildTransom(rest, rings[rings.length - 1]!, level);
  buildCanopy(rest, level);
  if (level === 0) {
    const flap = new Shell();
    buildBrakeFlap(flap);
    rest.mirrored(flap, (f) => (f === 2 ? 1 : f));
  }
  hull.add(rest);
  if (level < 2) hull.seal();
  return hull.geometry();
}

// ---------------------------------------------------------------- Spiegelwelt

let reflection: CanvasTexture | null = null;
/**
 * Die Stadt, wie sie sich im Lack spiegelt: 128 Pixel, Mitte = Blick längs der Strecke,
 * oben = Himmel. Gespeichert als Wurzel, im Shader quadriert und verstärkt.
 */
function reflectionTexture(): CanvasTexture {
  if (reflection) return reflection;
  const n = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const g = canvas.getContext('2d')!;
  const y = (up: number): number => (1 - (up * 0.5 + 0.5)) * n;
  const sky = g.createLinearGradient(0, 0, 0, n);
  const stop = (up: number, c: string): void => sky.addColorStop(clamp01(y(up) / n), c);
  stop(1, '#1a1c3c'); stop(0.5, '#14153a'); stop(0.2, '#221a44'); stop(0.06, '#6a3478'); stop(0.0, '#5a2a60'); stop(-0.03, '#120c1e'); stop(-1, '#0a0812');
  g.fillStyle = sky;
  g.fillRect(0, 0, n, n);
  /** Lichtband entlang der Strecke: In der Kugelabbildung ein Bogen durch die Mitte. */
  const band = (from: number, to: number, height: number, thick: number, color: string): void => {
    g.strokeStyle = color; g.lineWidth = thick; g.beginPath();
    g.moveTo((from * 0.5 + 0.5) * n, y(height * 0.25)); g.lineTo((to * 0.5 + 0.5) * n, y(height)); g.stroke();
  };
  band(-0.12, -1, 0.62, 5, '#19c8f0');
  band(-0.10, -1, 0.34, 3, '#0e7fc0');
  band(0.12, 1, 0.62, 5, '#f0289c');
  band(0.10, 1, 0.34, 3, '#b01c86');
  // Lichttore über der Strecke
  g.fillStyle = '#e8f0ff'; g.fillRect(n * 0.30, y(0.78), n * 0.40, 3);
  g.fillStyle = '#7f8cf0'; g.fillRect(n * 0.36, y(0.50), n * 0.28, 2);
  // Heller Horizont
  g.fillStyle = '#ffd9c2'; g.fillRect(0, y(0.065), n, 3);
  g.fillStyle = '#ff7fb0'; g.fillRect(0, y(0.115), n, 2);
  reflection = new CanvasTexture(canvas);
  reflection.colorSpace = NoColorSpace;
  reflection.minFilter = LinearMipmapLinearFilter;
  reflection.magFilter = LinearFilter;
  return reflection;
}

// ---------------------------------------------------------------- Material

const FLAPS = 4;
const f = (x: number): string => x.toFixed(4);

const HULL_VERTEX = /* glsl */ `
  attribute vec4 aColor; attribute vec4 aSurf; attribute vec4 aId;
  varying vec3 vN; varying vec3 vV; varying vec4 vColor; varying vec2 vSurf; varying vec3 vEmit;
  ${FOG_VERTEX}
  uniform vec4 uGlow; // Düse, Positionslicht, Bremslicht, Schwebefeld
  #ifdef USE_INSTANCING
    attribute vec2 aShip; // Lackschema, Leistung
    uniform vec3 uPaint[${SCHEMES.length * 3}];
  #else
    uniform vec3 uPaint[3];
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
      if (slot > 0) base = uPaint[int(aShip.x + 0.5) * 3 + slot - 1];
      glow.x = 0.55 + 0.85 * min(aShip.y, 1.0) + 1.3 * max(aShip.y - 1.0, 0.0);
      mat4 world = modelMatrix * instanceMatrix;
    #else
      if (slot > 0) base = uPaint[slot - 1];
      int flap = int(aId.y + 0.5);
      if (flap > 0) { p = turn(p - uHinge[flap - 1], uFlap[flap - 1]) + uHinge[flap - 1]; n = turn(n, uFlap[flap - 1]); }
      mat4 world = modelMatrix;
    #endif
    vec4 w = world * vec4(p, 1.0);
    vN = mat3(world) * n;
    vV = cameraPosition - w.xyz;
    int kind = int(aId.z + 0.5);
    float e = kind == 0 ? 0.0 : kind == 1 ? glow.x : kind == 2 ? glow.y : kind == 3 ? glow.z : glow.w;
    vEmit = base * e;
    vColor = vec4(kind == 0 ? base : vec3(0.0), aColor.a);
    vSurf = vec2(aSurf.x, aSurf.y * 8.0);
    vFog = fogAt(w.xyz);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const HULL_FRAGMENT = /* glsl */ `
  uniform sampler2D uSky;
  varying vec3 vN; varying vec3 vV; varying vec4 vColor; varying vec2 vSurf; varying vec3 vEmit;
  ${FOG_FRAGMENT}
  void main() {
    vec3 n = normalize(vN); vec3 v = normalize(vV);
    float nv = dot(n, v);
    vec3 r = 2.0 * nv * n - v;
    vec3 sky = texture2D(uSky, r.xy * 0.495 + 0.5, vSurf.y).rgb;
    sky *= sky * 4.0;
    float edge = 1.0 - clamp(nv, 0.0, 1.0);
    float fresnel = edge * edge; fresnel *= fresnel;
    float gloss = vSurf.x + (0.55 - vSurf.x) * fresnel * step(0.001, vSurf.x);
    // Kühles Licht von oben, warmer Widerschein von der Bahn
    vec3 light = mix(vec3(0.13, 0.08, 0.16), vec3(0.34, 0.37, 0.42), n.y * 0.5 + 0.5)
      + vec3(0.42, 0.41, 0.37) * max(dot(n, vec3(-0.36, 0.86, 0.36)), 0.0);
    float spark = max(dot(r, vec3(-0.41, 0.76, -0.50)), 0.0);
    spark *= spark; spark *= spark; spark *= spark; spark *= spark; spark *= spark; spark *= spark; spark *= spark; spark *= spark;
    vec3 c = vColor.rgb * light * vColor.a + (sky * gloss + vec3(1.0, 0.97, 0.90) * spark * vSurf.x * 22.0) * vColor.a + vEmit;
    gl_FragColor = vec4(applyFog(c, vFog), 1.0);
  }`;

function hullMaterial(schemes: readonly Scheme[], uniforms: Record<string, IUniform>): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: HULL_VERTEX, fragmentShader: HULL_FRAGMENT,
    uniforms: {
      uSky: { value: reflectionTexture() },
      uPaint: { value: schemes.flatMap((s) => s.map((c) => new Vector3(...c))) },
      uGlow: { value: new Vector4(1, 2.2, 0.35, 0.8) },
      ...uniforms,
    },
  });
}

// ---------------------------------------------------------------- Abgasstrahl

const PLUME_VERTEX = /* glsl */ `
  attribute vec4 aJet; // Mitte x, Mitte y, halbe Breite, halbe Höhe
  attribute float aLayer;
  varying vec3 vN; varying vec3 vV; varying vec3 vAxis; varying vec4 vJet;
  ${FOG_VERTEX}
  uniform vec2 uPower; // Gas, Boost
  uniform float uTime;
  #ifdef USE_INSTANCING
    attribute vec2 aShip;
  #endif
  void main() {
    float t = position.z;
    #ifdef USE_INSTANCING
      vec2 power = vec2(min(aShip.y, 1.0), max(aShip.y - 1.0, 0.0));
      float phase = aShip.x * 1.7;
      mat4 world = modelMatrix * instanceMatrix;
    #else
      vec2 power = uPower; float phase = 0.0;
      mat4 world = modelMatrix;
    #endif
    float big = aJet.w / 0.225;
    float flicker = 1.0 + 0.05 * sin(uTime * 61.0 + aJet.x * 9.0 + phase) + 0.03 * sin(uTime * 97.0 + phase);
    float len = (0.30 + 0.95 * power.x + 3.2 * power.y) * big * flicker * mix(1.0, 0.55, aLayer);
    // Aus dem Rechteck wird zum Ende hin eine runde Spitze
    float taper = mix(1.0, 0.10, pow(t, mix(0.8, 1.15, power.y))) * mix(0.94, 0.60, aLayer) + 0.10 * power.y * sin(min(t * 4.0, 1.0) * 3.1416);
    vec2 size = mix(aJet.zw, vec2(min(aJet.z, aJet.w * 1.25), aJet.w), t);
    vec3 p = vec3(aJet.xy + position.xy * size * taper, 0.0);
    p.z = ${f(TAIL - 0.12)} - 0.42 * (p.y + 0.05) * (1.0 - t) + t * len;
    vec4 w = world * vec4(p, 1.0);
    vN = mat3(world) * vec3(position.xy / size, 0.25);
    vV = cameraPosition - w.xyz;
    vAxis = mat3(world) * vec3(0.0, 0.0, 1.0);
    vJet = vec4(t, aLayer, power);
    vFog = fogAt(w.xyz);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const PLUME_FRAGMENT = /* glsl */ `
  varying vec3 vN; varying vec3 vV; varying vec3 vAxis; varying vec4 vJet;
  uniform float uTime;
  ${FOG_FRAGMENT}
  void main() {
    float t = vJet.x; float inner = vJet.y; vec2 power = vJet.zw;
    // Quer zur Achse gemessen: Die Mitte des Strahls ist dicht, der Rand dünn
    vec3 axis = normalize(vAxis); vec3 v = normalize(vV);
    float along = dot(v, axis);
    vec3 side = v - axis * along;
    vec3 n = normalize(vN - axis * dot(vN, axis));
    float facing = abs(dot(n, side)) / max(length(side), 0.05);
    float body = facing * facing;
    float fade = pow(1.0 - t, mix(1.8, 1.35, power.y)) * smoothstep(0.0, 0.05, t);
    float pulse = 1.0 + 0.22 * power.y * sin(t * 26.0 - uTime * 50.0);
    vec3 cyan = vec3(0.05, 0.72, 1.25); vec3 violet = vec3(0.55, 0.12, 1.30); vec3 white = vec3(1.25, 1.45, 1.6);
    vec3 outer = mix(violet, cyan, smoothstep(0.15, 0.85, facing) * (1.0 - 0.75 * t));
    vec3 c = mix(outer, mix(white, cyan, t * 0.9), inner);
    c *= body * fade * pulse * (0.10 + 0.55 * power.x + 0.75 * power.y);
    // Blick in den Strahl hinein: zurücknehmen, sonst verschwindet das Heck im Weiß
    c *= mix(1.0, 0.45, smoothstep(0.80, 0.99, along));
    gl_FragColor = vec4(c * vFog.a, 1.0);
  }`;

function plumeGeometry(around: number, along: number, layers: number): BufferGeometry {
  const pos: number[] = []; const jet: number[] = []; const layer: number[] = []; const index: number[] = [];
  const outline = roundRect(1, 1, around, 3.2);
  for (const j of JETS) {
    for (let l = 0; l < layers; l++) {
      const base = pos.length / 3;
      for (let i = 0; i <= along; i++) {
        for (let k = 0; k <= around; k++) {
          pos.push(outline[k]![0], outline[k]![1], i / along);
          jet.push(j.x, j.y, j.hw - 0.05, j.hh - 0.05); layer.push(l);
          if (i === along || k === around) continue;
          const a = base + i * (around + 1) + k; const b = a + around + 1;
          index.push(a, a + 1, b + 1, a, b + 1, b);
        }
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aJet', new BufferAttribute(new Float32Array(jet), 4));
  g.setAttribute('aLayer', new BufferAttribute(new Float32Array(layer), 1));
  g.setIndex(index);
  // Die Form entsteht im Shader, deshalb hier von Hand
  g.boundingSphere = new Sphere(new Vector3(0, 0, 5.5), 4);
  return g;
}

function plumeMaterial(power: IUniform, time: IUniform<number>): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: PLUME_VERTEX, fragmentShader: PLUME_FRAGMENT, uniforms: { uPower: power, uTime: time },
    blending: AdditiveBlending, transparent: true, depthWrite: false, side: DoubleSide,
  });
}

// ---------------------------------------------------------------- Spieler

/** Anteil, um den sich ein Wert in dt seinem Ziel nähert, unabhängig von der Bildrate. */
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

export function createShipModel(): ShipModel {
  // Klappen 1 und 2: Bremsen links und rechts, 3: Seitenruder
  const flapL = new Vector4(1, 0, 0, 0); const flapR = new Vector4(1, 0, 0, 0); const rudder = new Vector4(0, 1, 0, 0); const spare = new Vector4(1, 0, 0, 0);
  const hingeZ = BRAKE_Z[0]; const hinge = bend(1.2, skinHeight(1.2, hingeZ), hingeZ);
  const glow = new Vector4(1, 2.2, 0.3, 0.8);
  const power = { value: new Vector4() }; const time01 = { value: 0 };
  const material = hullMaterial([LIMELIGHT], {
    uGlow: { value: glow },
    uFlap: { value: [flapL, flapR, rudder, spare] },
    uHinge: { value: [new Vector3(-hinge[0], hinge[1], hinge[2]), new Vector3(...hinge), new Vector3(FIN_X, 0, FIN_HINGE), new Vector3()] },
  });
  const object = new Group();
  object.name = 'Limelight';
  const hull = new Mesh(buildShip(0), material);
  hull.name = 'hull';
  const plumes = new Mesh(plumeGeometry(16, 9, 2), plumeMaterial(power, time01));
  plumes.name = 'plumes';
  plumes.renderOrder = 2;
  object.add(hull, plumes);

  let throttle = 0; let boost = 0; let brake = 0; let steer = 0; let lean = 0; let speed = 0; let ground = 1;
  const update = (state: ShipVisualState, dt: number, time: number): void => {
    throttle += (state.throttle - throttle) * ease(7, dt);
    boost += (state.boost - boost) * ease(state.boost > boost ? 14 : 5, dt);
    brake += (state.brake - brake) * ease(12, dt);
    steer += (state.steer - steer) * ease(11, dt);
    lean += (state.lean - lean) * ease(11, dt);
    speed += (state.speed - speed) * ease(4, dt);
    ground += ((state.airborne ? 0 : 1) - ground) * ease(8, dt);

    const flicker = 1 + 0.03 * Math.sin(time * 47) + 0.02 * Math.sin(time * 83 + 1.3);
    glow.x = (0.55 + 0.85 * throttle + 1.3 * boost) * flicker;
    glow.z = 0.25 + 3.2 * brake;
    glow.w = (0.35 + 0.9 * Math.min(speed, 1.45)) * (0.3 + 0.7 * ground);
    power.value.set(throttle, Math.min(1, Math.max(0, boost)), 0, 0);
    time01.value = time % 1000;

    // Beim Lenken und beim Seitenschub hebt sich die kurveninnere Klappe
    const turn = 0.55 * steer + 0.45 * lean;
    flapL.w = -0.85 * brake - 0.42 * Math.max(0, -turn);
    flapR.w = -0.85 * brake - 0.42 * Math.max(0, turn);
    rudder.w = 0.34 * steer + 0.10 * lean;
  };
  update({ throttle: 0, boost: 0, brake: 0, steer: 0, lean: 0, speed: 0, airborne: false }, 0, 0);

  return { object, nozzles: JETS.map((j) => new Vector3(j.x, j.y, TAIL + tilt(j.y))), update };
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
  const hull = hullMaterial(SCHEMES, {});
  const layer = (geometry: BufferGeometry, material: ShaderMaterial, max: number, name: string): InstancedMesh<BufferGeometry, ShaderMaterial> => {
    const g = geometry;
    const ship = new InstancedBufferAttribute(new Float32Array(max * 2), 2);
    ship.setUsage(DynamicDrawUsage);
    g.setAttribute('aShip', ship);
    const mesh = new InstancedMesh(g, material, max);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.name = name;
    mesh.count = 0;
    object.add(mesh);
    return mesh;
  };
  const near = layer(buildShip(1), hull, Math.min(NEAR_MAX, capacity), 'near');
  const middle = layer(buildShip(2), hull, Math.min(MID_MAX, capacity), 'middle');
  const far = layer(buildShip(3), hull, capacity, 'far');
  const plumes = layer(plumeGeometry(8, 5, 1), plumeMaterial({ value: new Vector4() }, time01), capacity, 'plumes');
  plumes.renderOrder = 2;
  const layers = [near, middle, far, plumes];

  const put = (mesh: InstancedMesh, i: number): void => {
    const at = mesh.count++;
    const to = mesh.instanceMatrix.array; const o = at * 16; const s = i * 16;
    for (let k = 0; k < 16; k++) to[o + k] = matrices[s + k]!;
    const ship = mesh.geometry.attributes['aShip'] as InstancedBufferAttribute;
    ship.array[at * 2] = i % SCHEMES.length;
    ship.array[at * 2 + 1] = powers[i]!;
  };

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
        if (d < 14 * 14 && near.count < NEAR_MAX) put(near, i);
        else if (d < 42 * 42 && middle.count < MID_MAX) put(middle, i);
        else put(far, i);
        if (d < 220 * 220) put(plumes, i);
      }
      for (const m of layers) {
        m.visible = m.count > 0;
        if (!m.visible) continue;
        m.instanceMatrix.needsUpdate = true;
        m.geometry.attributes['aShip']!.needsUpdate = true;
      }
    },
  };
}
