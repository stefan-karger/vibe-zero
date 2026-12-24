import { BufferAttribute, BufferGeometry, Sphere, Vector3 } from 'three';
import { clamp01, mix, range, type P2, type P3 } from './math';
import { woven, type Skin } from './skins';

/** `t` liegt auf der Abwicklung des Flächenstücks `chart`, in Metern: der Platz in der gebackenen Textur. */
export interface Vert { p: P3; n: P3; ao: number; t: P2 }
/** Farbkante eines Dreiecks: der Lack dahinter und je Ecke der Abstand zu bis zu zwei Kanten in Metern. */
export interface Rim { to: Skin; d: readonly [P2, P2, P2] }
export interface Tri { v: [Vert, Vert, Vert]; skin: Skin; flap: number; chart: number; mirror: boolean; rim?: Rim }

export const lerpVert = (a: Vert, b: Vert, t: number): Vert => ({
  p: [mix(a.p[0], b.p[0], t), mix(a.p[1], b.p[1], t), mix(a.p[2], b.p[2], t)],
  n: [mix(a.n[0], b.n[0], t), mix(a.n[1], b.n[1], t), mix(a.n[2], b.n[2], t)],
  ao: mix(a.ao, b.ao, t),
  t: [mix(a.t[0], b.t[0], t), mix(a.t[1], b.t[1], t)],
});
export const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dist = (a: P3, b: P3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const unit = (a: P3): P3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** Ort auf 0,1 mm gerundet, als eine Zahl: 3 x 17 Bit. */
export const key = (p: P3): number => ((Math.round(p[0] * 1e4) + 65536) * 131072 + Math.round(p[1] * 1e4) + 65536) * 131072 + Math.round(p[2] * 1e4) + 65536;

/** Lacke, zwischen denen Farbkanten geglättet werden: der Farbplatz, 0 für alles andere. */
export const coat = (s: Skin): number => (s.glow ? 0 : s.slot);
/** Größter gespeicherter Abstand zu einer Farbkante in Metern. */
export const FAR = 0.5;

/** Legt die Zeichnung aus Fugen und Schrift auf den Rumpf. */
export interface Plan {
  /** Ansicht, in der das Dreieck gezeichnet ist, 0 = gar nicht. */
  of(t: Tri): number;
  /** Platz eines Punkts in dieser Ansicht, 0 bis 1. */
  at(view: number, p: P3): P2;
}

/** Richtung, aus der das Carbongewebe auf ein Dreieck gelegt wird: die Achse, der es am meisten zugewandt ist. */
function fold(t: Tri): number {
  const n = [0, 1, 2].map((i) => Math.abs(t.v[0].n[i]! + t.v[1].n[i]! + t.v[2].n[i]!)); return n[1]! >= n[0]! && n[1]! >= n[2]! ? 1 : n[0]! > n[2]! ? 0 : 2;
}
/** Lage im Gewebe: Meter, verschoben und durch 8 geteilt, damit alles zwischen 0 und 1 liegt. */
const clothPoint = (axis: number, p: P3): P2 => [((axis === 0 ? p[2] : p[0]) + 4) / 8, ((axis === 1 ? p[2] : p[1]) + 4) / 8];

export type SkinAt = Skin | ((i: number, j: number) => Skin);
export type AoAt = number | ((p: P3) => number);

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

/** Nummer des nächsten Flächenstücks. Zählt weiter, bis ein neuer Gleiter beginnt. */
export const charts = { next: 0 };
export type Station = readonly [y: number, z: number, left: number, right: number];

export class Shell {
  tris: Tri[] = [];

  /**
   * Fläche über ein Punktgitter. Innerhalb der Fläche weich schattiert, zu anderen Flächen eine Kante.
   * Außen ist dort, wo (Spalte × Zeile) hinzeigt.
   */
  patch(grid: readonly (readonly P3[])[], paint: SkinAt, ao: AoAt = 1, flap = 0): this {
    const sums = new Map<number, [number, number, number]>();
    const faces: (readonly [P3, P3, P3, Skin, P2, P2, P2])[] = [];
    const chart = charts.next++; let flat = unroll(grid);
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
      const from = stops[s]!; const to = stops[s + 1]!; chart = charts.next++;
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
      const nx = -dy / l; const ny = dx / l; const d = (a[0] * dy - a[1] * dx) / l;
      return (p: P3): number => p[u]! * nx + p[w]! * ny + d;
    });
    return this.carve(planes, paint, (t) => (!sign || (t.v[0].n[axis] + t.v[1].n[axis] + t.v[2].n[axis]) * sign >= 0.25) && only(t), flap);
  }

  /** Lackiert, was vor allen `planes` liegt, und schneidet die Dreiecke dafür genau an ihnen durch. Jede nennt den Abstand eines Punktes, davor ist er positiv. */
  carve(planes: readonly ((p: P3) => number)[], paint: Skin | null, only: (t: Tri) => boolean, flap = 0): this {
    const out: Tri[] = [];
    for (const t of this.tris) {
      if (!only(t)) { out.push(t); continue; }
      let inside: Vert[] = [...t.v];
      const rest: Vert[][] = [];
      for (const plane of planes) {
        const keep: Vert[] = []; const cut: Vert[] = [];
        const dist = inside.map((v) => { const s = plane(v.p); return Math.abs(s) < 1e-5 ? 0 : s; });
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

  /** `size` ist die Kantenlänge der gebackenen Textur, 0 ohne. `reach` der Umkreis, `hide` lässt Flächen weg, `lift` hebt sie an, beides ohne die Packung zu ändern. */
  geometry(size: number, plan: Plan, reach: number, hide: (t: Tri) => boolean = () => false, lift: (t: Tri) => number = () => 0): BufferGeometry {
    const place = size ? this.pack(size, size > 1024 ? 4 : size > 512 ? 3 : 2) : null; const bake: number[] = [];
    const index: number[] = []; const seen = new Map<string, number>();
    const pos: number[] = []; const nrm: number[] = []; const col: number[] = []; const surf: number[] = []; const id: number[] = []; const map: number[] = []; const rim: number[] = [];
    // Dunkle Farben brauchen Stufen: als Wurzel gespeichert, im Shader quadriert
    const byte = (x: number): number => Math.round(clamp01(x) * 255);
    for (const t of this.tris) {
      const [ka, kb, kc] = [key(t.v[0].p), key(t.v[1].p), key(t.v[2].p)];
      if (ka === kb || kb === kc || kc === ka || hide(t)) continue;
      const s = t.skin; const cloth = woven(s) ? fold(t) : -1; const at = plan.of(t); const spot = place?.get(t.chart) ?? [0, 0, 0];
      for (const [c, v] of t.v.entries()) {
        const e = t.rim ? t.rim.d[c]!.map((x) => Math.round((clamp01(x / FAR * 0.5 + 0.5)) * 65535)) : [65535, 65535]; const to = t.rim ? coat(t.rim.to) : 0;
        const n = unit(v.n).map((x) => Math.round(x * 127)); const rgb = s.at?.(v.p) ?? s.rgb;
        const k = `${key(v.p)}|${n.join()}|${rgb.join()}|${s.slot}|${s.gloss}|${s.rough}|${s.glow}|${t.flap}|${byte(v.ao)}|${at}|${cloth}|${to}|${e.join()}|${place ? `${t.chart}|${v.t.map((x) => Math.round(x * 1e4)).join()}|${t.mirror}` : ''}`;
        let i = seen.get(k);
        if (i === undefined) {
          i = pos.length / 3; seen.set(k, i);
          pos.push(v.p[0], v.p[1] + lift(t), v.p[2]); nrm.push(n[0]!, n[1]!, n[2]!, 0);
          col.push(byte(Math.sqrt(rgb[0])), byte(Math.sqrt(rgb[1])), byte(Math.sqrt(rgb[2])), byte(v.ao));
          surf.push(byte(s.gloss), byte(s.rough / 8), woven(s) ? 255 : 0, to); rim.push(e[0]!, e[1]!);
          const [mu, mv] = cloth < 0 ? plan.at(at, v.p) : clothPoint(cloth, v.p); map.push(Math.round(clamp01(mu) * 65535), Math.round(clamp01(mv) * 65535));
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
    g.boundingSphere = new Sphere(new Vector3(0, 0.1, 0), reach);
    return g;
  }
}
