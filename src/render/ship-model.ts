import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  ShaderMaterial,
  Sphere,
  SRGBColorSpace,
  Vector3,
  type Material,
} from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ShipModel, ShipVisualState } from './contracts';

/*
 * "Diapason", die Stimmgabel: zwei Zinken laufen aus einem Joch nach vorn, das Cockpit
 * sitzt in der Gabelwurzel, der Stiel zeigt nach hinten. Jede Zinke läuft durch bis in
 * einen schlanken Triebwerksring und bildet dort den dunklen Kern.
 */

// ---------------------------------------------------------------- Maße (Meter)

/** Seitlicher Abstand von Zinke, Kiel und Triebwerk zur Mittelachse. */
const FORK_X = 1.42;
const ENGINE_Y = 0.25;
const ENGINE_R = 0.62;
const RING_Z = 2.92;
const NOZZLE_Z = 2.95;
const TIP_HINGE_Z = -3.42;
const TIP_END_Z = -4.12;
const BEND_Z = 0.2;
const BEND_DEPTH = 1.02;

const BONE = new Color(0xd0c8b7);
const BONE_SHADE = new Color(0xaaa294);
const VERMILION = new Color(0xd23a17);
const SEAM = new Color(0x15181b);
const GRAPHITE = new Color(0x2b3035);
const GRAPHITE_LIGHT = new Color(0x4a5158);
const CORE_DARK = new Color(0x101315);
const WHITE = new Color(0xffffff);

// ---------------------------------------------------------------- Netzaufbau

type Vec = Vector3;
const vec = (x: number, y: number, z: number): Vec => new Vector3(x, y, z);

/** Sammelt Dreiecke je Material. Die Wicklung richtet sich nach den Normalen. */
class Builder {
  readonly pos: number[] = [];
  readonly nrm: number[] = [];
  readonly col: number[] = [];
  readonly uv: number[] = [];

  tri(p: readonly Vec[], n: readonly Vec[], c: Color, uv?: readonly (readonly [number, number])[]): void {
    const [a, b, d] = p as [Vec, Vec, Vec];
    const face = b.clone().sub(a).cross(d.clone().sub(a));
    if (face.lengthSq() < 1e-14) return;
    const flip = face.dot(n[0]!) + face.dot(n[1]!) + face.dot(n[2]!) < 0;
    for (const i of flip ? [0, 2, 1] : [0, 1, 2]) {
      const v = p[i]!;
      const m = n[i]!;
      this.pos.push(v.x, v.y, v.z);
      this.nrm.push(m.x, m.y, m.z);
      this.col.push(c.r, c.g, c.b);
      this.uv.push(uv?.[i]![0] ?? 0, uv?.[i]![1] ?? 0);
    }
  }

  quad(p: readonly Vec[], n: readonly Vec[], c: Color, uv?: readonly (readonly [number, number])[]): void {
    this.tri([p[0]!, p[1]!, p[2]!], [n[0]!, n[1]!, n[2]!], c, uv && [uv[0]!, uv[1]!, uv[2]!]);
    this.tri([p[0]!, p[2]!, p[3]!], [n[0]!, n[2]!, n[3]!], c, uv && [uv[0]!, uv[2]!, uv[3]!]);
  }

  /** Ebenes Viereck, Normale zeigt von `inside` weg. */
  flat(p: readonly Vec[], inside: Vec, c: Color): void {
    const n = p[1]!.clone().sub(p[0]!).cross(p[2]!.clone().sub(p[0]!)).normalize();
    if (n.dot(p[0]!.clone().sub(inside)) < 0) n.negate();
    this.quad(p, [n, n, n, n], c);
  }

  /** Hängt alles an, was `other` enthält, an der Mittelebene gespiegelt. */
  addMirrored(other: Builder): this {
    for (let i = 0; i < other.pos.length; i += 9) {
      for (const k of [0, 6, 3]) {
        this.pos.push(-other.pos[i + k]!, other.pos[i + k + 1]!, other.pos[i + k + 2]!);
        this.nrm.push(-other.nrm[i + k]!, other.nrm[i + k + 1]!, other.nrm[i + k + 2]!);
        this.col.push(other.col[i + k]!, other.col[i + k + 1]!, other.col[i + k + 2]!);
        const u = ((i + k) / 3) * 2;
        this.uv.push(other.uv[u]!, other.uv[u + 1]!);
      }
    }
    return this;
  }

  add(other: Builder): this {
    for (const key of ['pos', 'nrm', 'col', 'uv'] as const) {
      for (const v of other[key]) this[key].push(v);
    }
    return this;
  }

  geometry(origin?: Vec, withUv = false): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    if (withUv) g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    if (origin) g.translate(-origin.x, -origin.y, -origin.z);
    return mergeVertices(g, 1e-5);
  }
}

/** Monotone kubische Interpolation durch Stützstellen, schwingt nicht über. */
function curve(keys: readonly (readonly [number, number])[]): (s: number) => number {
  const n = keys.length;
  const slope = keys.slice(1).map((k, i) => (k[1] - keys[i]![1]) / (k[0] - keys[i]![0]));
  const tangent = keys.map((_, i) => {
    if (i === 0) return slope[0]!;
    if (i === n - 1) return slope[n - 2]!;
    const a = slope[i - 1]!;
    const b = slope[i]!;
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (s) => {
    if (s <= keys[0]![0]) return keys[0]![1];
    if (s >= keys[n - 1]![0]) return keys[n - 1]![1];
    let i = 0;
    while (s > keys[i + 1]![0]) i++;
    const h = keys[i + 1]![0] - keys[i]![0];
    const t = (s - keys[i]![0]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      keys[i]![1] * (2 * t3 - 3 * t2 + 1) +
      tangent[i]! * h * (t3 - 2 * t2 + t) +
      keys[i + 1]![1] * (3 * t2 - 2 * t3) +
      tangent[i + 1]! * h * (t3 - t2)
    );
  };
}

interface ProfilePoint {
  x: number;
  y: number;
  nx: number;
  ny: number;
  /** Kante des Vielecks, zu der das Segment ab diesem Punkt gehört. */
  edge: number;
}

/** Konvexes Vieleck gegen den Uhrzeigersinn, Ecken mit Radius gebrochen. Eckpunkte: [x, y, Radius]. */
function rounded(corners: readonly (readonly [number, number, number])[], seg = 3): ProfilePoint[] {
  const n = corners.length;
  const out: ProfilePoint[] = [];
  for (let i = 0; i < n; i++) {
    const [px, py] = corners[(i + n - 1) % n]!;
    const [cx, cy, radius] = corners[i]!;
    const [qx, qy] = corners[(i + 1) % n]!;
    const la = Math.hypot(cx - px, cy - py) || 1e-6;
    const lb = Math.hypot(qx - cx, qy - cy) || 1e-6;
    const ax = (cx - px) / la;
    const ay = (cy - py) / la;
    const bx = (qx - cx) / lb;
    const by = (qy - cy) / lb;
    const a0 = Math.atan2(-ax, ay);
    let turn = Math.atan2(-bx, by) - a0;
    while (turn < 0) turn += Math.PI * 2;
    if (turn > Math.PI) turn = 0;
    const tan = Math.tan(turn / 2) || 1e-6;
    const d = Math.min(radius * tan, la * 0.48, lb * 0.48);
    const r = d / tan;
    const ox = cx - ax * d - Math.cos(a0) * r;
    const oy = cy - ay * d - Math.sin(a0) * r;
    for (let k = 0; k <= seg; k++) {
      const a = a0 + (turn * k) / seg;
      const nx = Math.cos(a);
      const ny = Math.sin(a);
      out.push({ x: ox + nx * r, y: oy + ny * r, nx, ny, edge: k < seg / 2 ? (i + n - 1) % n : i });
    }
  }
  return out;
}

interface Section {
  o: Vec;
  /** Achse der Profil-x-Richtung. */
  u: Vec;
  /** Achse der Profil-y-Richtung. */
  v: Vec;
  profile: ProfilePoint[];
}

type Paint = (edge: number, s: number) => readonly [Builder, Color];

interface LoftOptions {
  from: number;
  to: number;
  steps: number;
  section(s: number): Section;
  paint: Paint;
  /** Fugen quer zur Laufrichtung, als echte Nuten. */
  cuts?: readonly number[];
  cutWidth?: number;
  /** Positiv: vertieft, negativ: aufgesetzter Spant. */
  cutDepth?: number;
  cutColor?: Color;
  cutBuilder?: Builder;
  /** Zusätzliche Stützstellen, etwa für scharfe Farbgrenzen. */
  extra?: readonly number[];
  capStart?: Color;
  capEnd?: Color;
}

function loft(opt: LoftOptions): void {
  const { from, to, section, paint } = opt;
  const half = (opt.cutWidth ?? 0.028) / 2;
  const depth = opt.cutDepth ?? 0.016;
  const cuts = opt.cuts ?? [];
  const inCut = (s: number): boolean => cuts.some((c) => Math.abs(s - c) < half + 0.004);

  const rows: { s: number; inset: number }[] = [];
  for (let i = 0; i <= opt.steps; i++) rows.push({ s: from + ((to - from) * i) / opt.steps, inset: 0 });
  for (const s of opt.extra ?? []) rows.push({ s, inset: 0 });
  const plain = rows.filter((r) => !inCut(r.s));
  const eps = 0.0004;
  for (const c of cuts) {
    plain.push(
      { s: c - half, inset: 0 },
      { s: c - half + eps, inset: depth },
      { s: c + half - eps, inset: depth },
      { s: c + half, inset: 0 },
    );
  }
  plain.sort((a, b) => a.s - b.s);

  const place = (sec: Section, j: number, inset: number): Vec => {
    const p = sec.profile[j]!;
    return sec.o
      .clone()
      .addScaledVector(sec.u, p.x - p.nx * inset)
      .addScaledVector(sec.v, p.y - p.ny * inset);
  };

  // Normalen kommen immer von der ungestörten Fläche, damit Nuten die Reflexion nicht verziehen.
  const h = (to - from) * 0.002;
  const grid = plain.map(({ s, inset }) => {
    const sec = section(s);
    const before = section(s - h);
    const after = section(s + h);
    return {
      s,
      inset,
      sec,
      p: sec.profile.map((_, j) => place(sec, j, inset)),
      n: sec.profile.map((q, j) => {
        const out = sec.u.clone().multiplyScalar(q.nx).addScaledVector(sec.v, q.ny);
        const along = place(after, j, 0).sub(place(before, j, 0));
        const side = sec.u.clone().multiplyScalar(-q.ny).addScaledVector(sec.v, q.nx);
        const n = side.cross(along);
        if (n.lengthSq() < 1e-16) return out;
        n.normalize();
        return n.dot(out) < 0 ? n.negate() : n;
      }),
    };
  });

  const count = grid[0]!.p.length;
  for (let i = 0; i + 1 < grid.length; i++) {
    const a = grid[i]!;
    const b = grid[i + 1]!;
    const mid = (a.s + b.s) / 2;
    const groove = a.inset !== 0 || b.inset !== 0;
    for (let j = 0; j < count; j++) {
      const k = (j + 1) % count;
      const [builder, color] = paint(a.sec.profile[j]!.edge, mid);
      (groove ? (opt.cutBuilder ?? builder) : builder).quad(
        [a.p[j]!, a.p[k]!, b.p[k]!, b.p[j]!],
        [a.n[j]!, a.n[k]!, b.n[k]!, b.n[j]!],
        groove ? (opt.cutColor ?? SEAM) : color,
      );
    }
  }

  const cap = (row: (typeof grid)[number], inner: (typeof grid)[number], color: Color): void => {
    const c = row.p.reduce((m, p) => m.add(p), vec(0, 0, 0)).multiplyScalar(1 / count);
    const n = row.sec.u.clone().cross(row.sec.v).normalize();
    if (n.dot(row.sec.o.clone().sub(inner.sec.o)) < 0) n.negate();
    const [builder] = paint(0, row.s);
    for (let j = 0; j < count; j++) builder.tri([c, row.p[j]!, row.p[(j + 1) % count]!], [n, n, n], color);
  };
  if (opt.capStart) cap(grid[0]!, grid[1]!, opt.capStart);
  if (opt.capEnd) cap(grid[grid.length - 1]!, grid[grid.length - 2]!, opt.capEnd);
}

/** Drehkörper um eine Achse parallel zu z. Punkte: [z, Radius, Farbe des Segments danach]. */
function revolve(
  b: Builder,
  cx: number,
  cy: number,
  pts: readonly (readonly [number, number, Color])[],
  outward: 1 | -1,
  sides = 36,
): void {
  const seg = pts.slice(1).map((p, i) => {
    const dz = p[0] - pts[i]![0];
    const dr = p[1] - pts[i]![1];
    const l = Math.hypot(dz, dr) || 1;
    // Links der Laufrichtung (+z) liegt außen.
    return { nz: (-dr / l) * outward, nr: (dz / l) * outward };
  });
  const blend = (i: number, j: number): { nz: number; nr: number } => {
    const a = seg[i]!;
    const c = seg[j];
    if (!c || a.nz * c.nz + a.nr * c.nr < 0.8) return a;
    const l = Math.hypot(a.nz + c.nz, a.nr + c.nr);
    return { nz: (a.nz + c.nz) / l, nr: (a.nr + c.nr) / l };
  };
  for (let i = 0; i < seg.length; i++) {
    const n0 = blend(i, i - 1);
    const n1 = blend(i, i + 1);
    const [z0, r0, color] = pts[i]!;
    const [z1, r1] = pts[i + 1]!;
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const c = ((k + 1) / sides) * Math.PI * 2;
      const at = (ang: number, r: number, z: number): Vec => vec(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r, z);
      const no = (ang: number, m: { nz: number; nr: number }): Vec =>
        vec(Math.cos(ang) * m.nr, Math.sin(ang) * m.nr, m.nz);
      b.quad([at(a, r0, z0), at(c, r0, z0), at(c, r1, z1), at(a, r1, z1)], [no(a, n0), no(c, n0), no(c, n1), no(a, n1)], color);
    }
  }
}

/** Ebene Platte mit gefasten Kanten. Umriss konvex in (z, y), Dicke entlang x. */
function plate(b: Builder, x: number, outline: readonly (readonly [number, number])[], half: number, bevel: number, color: Color): void {
  const n = outline.length;
  const mz = outline.reduce((m, p) => m + p[0], 0) / n;
  const my = outline.reduce((m, p) => m + p[1], 0) / n;
  const centre = vec(x, my, mz);
  const inner = outline.map(([z, y]) => {
    const l = Math.hypot(z - mz, y - my) || 1;
    return [z - ((z - mz) / l) * bevel, y - ((y - my) / l) * bevel] as const;
  });
  for (const side of [-1, 1]) {
    const nrm = vec(side, 0, 0);
    const top = inner.map(([z, y]) => vec(x + side * half, y, z));
    for (let i = 1; i + 1 < n; i++) b.tri([top[0]!, top[i]!, top[i + 1]!], [nrm, nrm, nrm], color);
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % n;
      const lo = (j: number): Vec => vec(x + side * half * 0.25, outline[j]![1], outline[j]![0]);
      b.flat([top[i]!, top[k]!, lo(k), lo(i)], centre, color);
    }
  }
  for (let i = 0; i < n; i++) {
    const k = (i + 1) % n;
    const e = (j: number, side: number): Vec => vec(x + side * half * 0.25, outline[j]![1], outline[j]![0]);
    b.flat([e(i, -1), e(k, -1), e(k, 1), e(i, 1)], centre, color);
  }
}

/** Ausschnitt eines Zylindermantels um die Triebwerksachse, als dünne Schale oder Aufkleber. */
function sector(
  b: Builder,
  a0: number,
  a1: number,
  z0: number,
  z1: number,
  r: number,
  thickness: number,
  top: Color,
  under: Color,
): void {
  const n = 10;
  const at = (a: number, rad: number, z: number): Vec =>
    vec(FORK_X + Math.cos(a) * rad, ENGINE_Y + Math.sin(a) * rad, z);
  const no = (a: number, s: number): Vec => vec(Math.cos(a) * s, Math.sin(a) * s, 0);
  const R = r + thickness;
  const mid = at((a0 + a1) / 2, r + thickness / 2, (z0 + z1) / 2);
  for (let i = 0; i < n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    const c = a0 + ((a1 - a0) * (i + 1)) / n;
    b.quad([at(a, R, z0), at(c, R, z0), at(c, R, z1), at(a, R, z1)], [no(a, 1), no(c, 1), no(c, 1), no(a, 1)], top);
    if (thickness === 0) continue;
    b.quad([at(a, r, z0), at(c, r, z0), at(c, r, z1), at(a, r, z1)], [no(a, -1), no(c, -1), no(c, -1), no(a, -1)], under);
    for (const z of [z0, z1]) b.flat([at(a, r, z), at(c, r, z), at(c, R, z), at(a, R, z)], mid, SEAM);
  }
  for (const a of [a0, a1]) b.flat([at(a, r, z0), at(a, R, z0), at(a, R, z1), at(a, r, z1)], mid, SEAM);
}

// ---------------------------------------------------------------- Rumpfteile

/** Zinkenprofil: außen scharfe Lichtkante, innen eine senkrechte Wange. */
function prongProfile(w: number, h: number): ProfilePoint[] {
  const r = Math.min(0.045, w * 0.2);
  return rounded([
    [w * 0.98, h * 0.08, r * 0.6], // 0: Lichtkante außen -> Schulter
    [w * 0.4, h, r], // 1: Deck
    [-w * 0.6, h, r], // 2: Fase innen
    [-w * 0.92, h * 0.5, r * 0.8], // 3: Innenwange
    [-w * 0.92, -h * 0.42, r * 0.8], // 4: Fase unten innen
    [-w * 0.42, -h, r], // 5: Bauch
    [w * 0.42, -h, r], // 6: Unterseite außen
  ]);
}

const prongW = curve([
  [-3.42, 0.225],
  [-2.4, 0.285],
  [-1.0, 0.345],
  [0.2, 0.375],
  [1.0, 0.42],
  [2.0, 0.44],
]);
const prongH = curve([
  [-3.42, 0.135],
  [-2.4, 0.18],
  [-1.0, 0.235],
  [0.2, 0.275],
  [1.0, 0.26],
  [2.0, 0.235],
]);
const prongY = curve([
  [-3.42, 0.0],
  [-1.0, 0.04],
  [0.2, 0.1],
  [1.0, 0.16],
  [2.0, 0.19],
]);

/**
 * Halbe Stimmgabel als ein Zug: gerade Zinke bis BEND_Z (Parameter = z), danach der
 * Viertelbogen zum Joch (Parameter BEND_Z .. BEND_Z + 1.8).
 */
const ARC = 1.8;
function forkSection(s: number): Section {
  const w = s <= BEND_Z ? prongW(s) : prongW(BEND_Z + ((s - BEND_Z) / ARC) * 1.8);
  const h = s <= BEND_Z ? prongH(s) : prongH(BEND_Z + ((s - BEND_Z) / ARC) * 1.8);
  const y = s <= BEND_Z ? prongY(s) : prongY(BEND_Z + ((s - BEND_Z) / ARC) * 1.8);
  const profile = prongProfile(w, h);
  const v = vec(0, 1, 0);
  if (s <= BEND_Z) return { o: vec(FORK_X, y, s), u: vec(1, 0, 0), v, profile };
  const a = ((s - BEND_Z) / ARC) * (Math.PI / 2);
  // Tangente der Ellipse (-x rx sin, rz cos), u steht nach außen.
  const tx = -FORK_X * Math.sin(a);
  const tz = BEND_DEPTH * Math.cos(a);
  const l = Math.hypot(tx, tz);
  return {
    o: vec(FORK_X * Math.cos(a), y, BEND_Z + BEND_DEPTH * Math.sin(a)),
    u: vec(tz / l, 0, -tx / l),
    v,
    profile,
  };
}

function buildFork(paint: Builder, metal: Builder): void {
  loft({
    from: TIP_HINGE_Z + 0.05,
    to: BEND_Z + ARC,
    steps: 34,
    section: forkSection,
    extra: [-2.62, -1.42, -0.08],
    cuts: [-2.62, -1.42, -0.08, 0.95],
    capStart: SEAM,
    paint: (edge, s) => {
      if (edge === 3) return [metal, GRAPHITE];
      if (edge === 4 || edge === 5) return [metal, GRAPHITE];
      if (edge === 6) return [paint, BONE_SHADE];
      // Die Innenfase zieht die Gabelform als durchgehende Linie nach.
      if (edge === 2) return [paint, VERMILION];
      if (edge === 0 && s > -2.62 && s < -1.42) return [paint, VERMILION];
      return [paint, BONE];
    },
  });

  // Zinke läuft hinter dem Abzweig gerade weiter zum Ring
  const tailW = curve([[-0.3, 0.3], [0.2, 0.36], [1.0, 0.31], [1.95, 0.235]]);
  const tailH = curve([[-0.3, 0.2], [0.2, 0.268], [1.0, 0.265], [1.95, 0.225]]);
  const tailY = curve([[-0.3, 0.08], [0.2, 0.1], [1.0, 0.17], [1.95, ENGINE_Y]]);
  loft({
    from: -0.3,
    to: 1.95,
    steps: 14,
    cuts: [1.5],
    section: (s) => ({ o: vec(FORK_X, tailY(s), s), u: vec(1, 0, 0), v: vec(0, 1, 0), profile: prongProfile(tailW(s), tailH(s)) }),
    capEnd: SEAM,
    paint: (edge, s) => {
      if (s > 1.5 || edge === 4 || edge === 5) return [metal, GRAPHITE];
      return [paint, edge === 6 ? BONE_SHADE : BONE];
    },
  });

  // Gelenk der Zinkenspitze
  loft({
    from: TIP_HINGE_Z - 0.12,
    to: TIP_HINGE_Z + 0.12,
    steps: 2,
    section: (s) => ({ o: vec(FORK_X, 0, s), u: vec(1, 0, 0), v: vec(0, 1, 0), profile: prongProfile(0.17, 0.09) }),
    paint: () => [metal, GRAPHITE_LIGHT],
  });

  // Schiene an der Innenwange, betont die Länge der Gabel
  loft({
    from: -3.2,
    to: 0.1,
    steps: 12,
    section: (s) => ({
      o: vec(FORK_X - prongW(s) * 0.92, prongY(s), s),
      u: vec(1, 0, 0),
      v: vec(0, 1, 0),
      profile: rounded([[0.02, -0.03, 0.01], [0.02, 0.03, 0.01], [-0.03, 0.022, 0.01], [-0.03, -0.022, 0.01]], 2),
    }),
    capStart: GRAPHITE_LIGHT,
    paint: () => [metal, GRAPHITE_LIGHT],
  });

  // Kühlschlitze auf der Schulter
  for (let i = 0; i < 5; i++) {
    const z = -0.98 + i * 0.13;
    const w = prongW(z);
    const h = prongH(z);
    const y = prongY(z);
    const dir = vec(-w * 0.58, h * 0.92, 0).normalize();
    const nrm = vec(dir.y, -dir.x, 0);
    const mid = vec(FORK_X + w * 0.69, y + h * 0.54, z).addScaledVector(nrm, 0.002);
    loft({
      from: -0.12,
      to: 0.12,
      steps: 1,
      section: (s) => ({
        o: mid.clone().addScaledVector(dir, s).add(vec(0, 0, s * 0.45)),
        u: vec(0, 0, 1),
        v: nrm,
        profile: rounded([[0.026, -0.02, 0.004], [0.026, 0.004, 0.004], [-0.026, 0.016, 0.004], [-0.026, -0.02, 0.004]], 1),
      }),
      capStart: SEAM,
      capEnd: SEAM,
      paint: () => [metal, SEAM],
    });
  }
}

/** Bewegliche Zinkenspitze: stumpf wie eine Stimmgabel, vorn angefast. */
function buildTip(paint: Builder): void {
  const w = curve([[-4.12, 0.12], [-4.06, 0.165], [-3.42, 0.225]]);
  const h = curve([[-4.12, 0.055], [-4.06, 0.085], [-3.42, 0.135]]);
  loft({
    from: TIP_END_Z,
    to: TIP_HINGE_Z,
    steps: 7,
    extra: [-4.06],
    cuts: [-3.62],
    section: (s) => ({ o: vec(FORK_X, 0, s), u: vec(1, 0, 0), v: vec(0, 1, 0), profile: prongProfile(w(s), h(s)) }),
    capStart: GRAPHITE,
    capEnd: SEAM,
    paint: (edge, s) => [paint, edge >= 3 && edge <= 5 ? GRAPHITE : s > -3.62 ? BONE : VERMILION],
  });
}

const podW = curve([[-1.5, 0.05], [-1.42, 0.12], [-1.0, 0.27], [-0.3, 0.4], [0.5, 0.45], [1.1, 0.42], [1.7, 0.27], [2.4, 0.16], [3.2, 0.1]]);
const podTop = curve([[-1.5, 0.03], [-1.42, 0.075], [-1.0, 0.18], [-0.3, 0.33], [0.5, 0.45], [1.1, 0.53], [1.7, 0.53], [2.4, 0.46], [3.2, 0.36]]);
const podBottom = curve([[-1.5, -0.04], [-1.42, -0.09], [-1.0, -0.18], [-0.3, -0.27], [0.5, -0.28], [1.1, -0.2], [1.7, 0.02], [2.4, 0.2], [3.2, 0.25]]);

function podSection(s: number): Section {
  const w = podW(s);
  const t = podTop(s);
  const b = podBottom(s);
  const m = b + (t - b) * 0.5;
  const r = w * 0.3;
  return {
    o: vec(0, 0, s),
    u: vec(1, 0, 0),
    v: vec(0, 1, 0),
    profile: rounded([
      [w, m, r * 0.35], // 0: Flanke
      [w * 0.52, t, r], // 1: Rücken
      [-w * 0.52, t, r], // 2: Flanke
      [-w, m, r * 0.35], // 3
      [-w * 0.55, b, r], // 4
      [w * 0.55, b, r], // 5
    ], 4),
  };
}

/** Kanzelrumpf, läuft hinten als Stiel der Stimmgabel zwischen den Ringen aus. */
function buildPod(paint: Builder, metal: Builder, glass: Builder): void {
  loft({
    from: -1.5,
    to: 3.2,
    steps: 44,
    extra: [-1.46, -1.42],
    cuts: [-0.98, 1.24, 2.62],
    section: podSection,
    capStart: GRAPHITE,
    capEnd: SEAM,
    paint: (edge, s) => {
      if (edge >= 3) return [metal, GRAPHITE];
      if (s > 2.62) return [paint, VERMILION];
      if (edge === 1 && s > 1.24) return [paint, VERMILION];
      return [paint, BONE];
    },
  });
  // Kugel am Stielende
  revolve(metal, 0, 0.305, [
    [3.16, 0.045, GRAPHITE_LIGHT], [3.24, 0.045, GRAPHITE_LIGHT], [3.25, 0.075, GRAPHITE_LIGHT], [3.29, 0.09, GRAPHITE_LIGHT],
    [3.34, 0.09, GRAPHITE_LIGHT], [3.38, 0.07, GRAPHITE_LIGHT], [3.4, 0.0, GRAPHITE_LIGHT],
  ], 1, 20);

  const canopyW = curve([[-0.86, 0.03], [-0.7, 0.13], [-0.2, 0.225], [0.3, 0.245], [0.8, 0.2], [1.2, 0.12]]);
  const canopyTop = curve([[-0.86, 0.19], [-0.7, 0.27], [-0.2, 0.52], [0.25, 0.665], [0.7, 0.68], [1.2, 0.56]]);
  const canopy = (grow: number, drop: number) => (s: number): Section => {
    const w = canopyW(s) + grow;
    const t = canopyTop(s) - drop;
    const b = podTop(s) - 0.09;
    return {
      o: vec(0, 0, s),
      u: vec(1, 0, 0),
      v: vec(0, 1, 0),
      profile: rounded([
        [w, b, 0.01],
        [w * 0.94, b + (t - b) * 0.55, w * 0.5],
        [w * 0.42, t, w * 0.5],
        [-w * 0.42, t, w * 0.5],
        [-w * 0.94, b + (t - b) * 0.55, w * 0.5],
        [-w, b, 0.01],
      ], 4),
    };
  };
  loft({
    from: -0.86,
    to: 1.2,
    steps: 26,
    section: canopy(0, 0),
    cuts: [-0.18, 0.74],
    cutWidth: 0.045,
    cutDepth: -0.012,
    cutColor: GRAPHITE,
    cutBuilder: metal,
    paint: () => [glass, WHITE],
  });
  // Rahmen: gleiche Form, flach und etwas breiter, schaut nur am Rand heraus
  loft({
    from: -0.93,
    to: 1.24,
    steps: 22,
    section: (s) => {
      const c = Math.min(1.19, Math.max(-0.85, s));
      const w = canopyW(c) + 0.035;
      const t = podTop(s) + 0.022;
      return {
        o: vec(0, 0, s),
        u: vec(1, 0, 0),
        v: vec(0, 1, 0),
        profile: rounded([[w, t - 0.1, 0.01], [w, t, 0.012], [-w, t, 0.012], [-w, t - 0.1, 0.01]], 2),
      };
    },
    capStart: GRAPHITE,
    capEnd: GRAPHITE,
    paint: () => [metal, GRAPHITE],
  });
}

function buildEngine(paint: Builder, metal: Builder, glow: Builder): void {
  const R = ENGINE_R;
  // Ring mit Tragflächenprofil: vorn runde Lippe, hinten schmale Kante mit Leuchtspalt
  revolve(paint, FORK_X, ENGINE_Y, [
    [1.95, 0.505, BONE], [1.957, 0.53, BONE], [1.985, 0.556, BONE], [2.04, 0.583, BONE], [2.13, R - 0.01, BONE], [2.24, R, BONE],
    [2.64, R, SEAM], [2.641, R - 0.016, SEAM], [2.67, R - 0.016, SEAM],
  ], 1);
  revolve(metal, FORK_X, ENGINE_Y, [
    [2.67, R - 0.016, GRAPHITE], [2.672, R - 0.006, GRAPHITE], [2.8, R - 0.018, GRAPHITE], [2.9, R - 0.04, GRAPHITE_LIGHT],
    [2.935, R - 0.052, GRAPHITE_LIGHT], [2.94, R - 0.066, GRAPHITE_LIGHT], [2.9, R - 0.07, CORE_DARK],
  ], 1);
  revolve(paint, FORK_X, ENGINE_Y, [[1.95, 0.505, BONE], [1.957, 0.485, BONE], [1.975, 0.474, BONE]], -1);
  revolve(metal, FORK_X, ENGINE_Y, [[1.975, 0.474, CORE_DARK], [2.06, 0.46, CORE_DARK], [2.88, 0.44, GRAPHITE], [2.94, 0.45, GRAPHITE_LIGHT]], -1);
  revolve(metal, FORK_X, ENGINE_Y, [[2.94, 0.468, GRAPHITE_LIGHT], [2.94, 0.45, GRAPHITE_LIGHT]], 1);

  // Kern
  revolve(metal, FORK_X, ENGINE_Y, [
    [1.9, 0.2, GRAPHITE], [2.0, 0.225, GRAPHITE], [2.55, 0.225, GRAPHITE], [2.58, 0.2, CORE_DARK], [2.85, 0.165, CORE_DARK],
    [3.05, 0.1, CORE_DARK], [3.14, 0.045, CORE_DARK], [3.15, 0, CORE_DARK],
  ], 1, 28);

  // Dunkle Blende: hinter dem Leuchtspalt soll nichts Helles durchscheinen
  revolve(metal, FORK_X, ENGINE_Y, [[2.38, 0.465, SEAM], [2.38, 0.2, SEAM]], 1);
  revolve(metal, FORK_X, ENGINE_Y, [[2.37, 0.2, SEAM], [2.37, 0.465, SEAM]], 1);

  // Verdrehte Leitschaufeln tragen den Ring
  const blades = 11;
  for (let i = 0; i < blades; i++) {
    const at = (r: number, k: number, s: number): Vec => {
      const a = ((i + 0.55 * k) / blades) * Math.PI * 2;
      return vec(FORK_X + Math.cos(a) * r - Math.sin(a) * s, ENGINE_Y + Math.sin(a) * r + Math.cos(a) * s, 2.2 + k * 0.34);
    };
    const mid = at(0.34, 0.5, 0);
    for (const s of [-0.011, 0.011]) metal.flat([at(0.2, 0, s), at(0.47, 0, s), at(0.47, 1, s), at(0.2, 1, s)], mid, GRAPHITE);
    for (const k of [0, 1]) metal.flat([at(0.2, k, -0.011), at(0.47, k, -0.011), at(0.47, k, 0.011), at(0.2, k, 0.011)], mid, GRAPHITE_LIGHT);
  }

  // Leuchtspalt, in der Mitte am hellsten
  const rim = new Color(0.4, 0.4, 0.4);
  revolve(glow, FORK_X, ENGINE_Y, [
    [RING_Z - 0.012, R - 0.066, rim], [RING_Z, R - 0.085, WHITE], [RING_Z, 0.49, rim], [RING_Z - 0.012, 0.468, rim],
  ], 1);

  // Vertiefung unter der Bremsklappe
  sector(paint, Math.PI / 2 - 0.56, Math.PI / 2 + 0.56, 2.12, 2.62, R + 0.003, 0, SEAM, SEAM);
}

/** Aufrechte, stumpfe Leitwerke: von hinten wiederholen sie die Zinken der Gabel. */
const FIN_ROOT = vec(FORK_X + 0.61, ENGINE_Y + 0.13, 2.36);
const FIN_AXIS = vec(0.17, 1, 0.1).normalize();

function buildFin(paint: Builder): void {
  const v = vec(FIN_AXIS.y, -FIN_AXIS.x, 0).normalize();
  loft({
    from: 0,
    to: 1,
    steps: 7,
    extra: [0.955],
    cuts: [0.5],
    section: (s) => {
      const round = Math.max(0, s - 0.95);
      const chord = 0.36 - 0.12 * s - round * 0.7;
      const th = 0.044 - 0.018 * s - round * 0.25;
      return {
        o: FIN_ROOT.clone().addScaledVector(FIN_AXIS, -0.06 + s * 0.76).add(vec(0, 0, s * 0.2)),
        u: vec(0, 0, 1),
        v,
        profile: rounded([[chord, 0, 0.004], [chord * 0.35, th, 0.12], [-chord * 0.45, th, 0.12], [-chord, 0, 0.006], [-chord * 0.45, -th, 0.12], [chord * 0.35, -th, 0.12]], 2),
      };
    },
    capEnd: VERMILION,
    paint: (_e, s) => [paint, s > 0.5 ? VERMILION : BONE],
  });
}

const FLAP_HINGE = vec(FORK_X, ENGINE_Y + ENGINE_R, 2.14);

function buildKeels(metal: Builder, glow: Builder): void {
  const blades = [
    { front: -2.95, back: -1.12, rake: 0.42, tail: 0.16, bottom: -0.47, top: -0.02 },
    { front: -0.86, back: 3.02, rake: 0.5, tail: 0.14, bottom: -0.55, top: -0.02 },
  ];
  for (const k of blades) {
    const strip = k.bottom + 0.05;
    const slope = (y: number): number => (k.top - y) / (k.top - k.bottom);
    const zf = (y: number): number => k.front + k.rake * slope(y);
    const zb = (y: number): number => k.back - k.tail * slope(y);
    // Unter dem Ring bleibt nur eine flache Finne, sonst schnitte der Kiel durch die Düse.
    const end = Math.min(zb(k.top), 1.88);
    plate(metal, FORK_X, [[zf(k.top), k.top], [end, k.top], [Math.min(zb(strip), end), strip], [zf(strip), strip]], 0.028, 0.02, GRAPHITE);
    if (zb(k.top) > end) {
      const y = ENGINE_Y - ENGINE_R + 0.03;
      plate(metal, FORK_X, [[end - 0.08, y], [zb(y), y], [zb(strip), strip], [end - 0.08, strip]], 0.024, 0.01, GRAPHITE);
    }
    plate(glow, FORK_X, [[zf(strip), strip], [zb(strip), strip], [zb(k.bottom), k.bottom], [zf(k.bottom), k.bottom]], 0.03, 0.012, WHITE);
  }
  // Hinterkante der langen Flosse leuchtet mit, sonst wäre der Kiel von hinten unsichtbar
  plate(glow, FORK_X, [[2.915, -0.31], [2.955, -0.31], [2.9, -0.5], [2.86, -0.5]], 0.03, 0.004, WHITE);
}

/** Wärmetauscher und Leitungen hinter dem Joch, zwischen den Ringen. */
function buildYokeMechanics(metal: Builder): void {
  const box = (cx: number, cy: number, w: number, h: number, z0: number, z1: number, c: Color): void =>
    loft({
      from: z0,
      to: z1,
      steps: 1,
      extra: [z1 - 0.02],
      section: (s) => {
        const k = s > z1 - 0.01 ? 0.015 : 0;
        return {
          o: vec(cx, cy, s),
          u: vec(1, 0, 0),
          v: vec(0, 1, 0),
          profile: rounded([[w - k, -h + k, 0.015], [w - k, h - k, 0.015], [-w + k, h - k, 0.015], [-w + k, -h + k, 0.015]], 2),
        };
      },
      capEnd: c,
      paint: () => [metal, c],
    });
  box(0, 0.12, 0.8, 0.15, 1.4, 1.8, CORE_DARK);
  for (let i = 0; i < 4; i++) box(0, 0.015 + i * 0.07, 0.82, 0.014, 1.4, 1.9, GRAPHITE_LIGHT);
}

// ---------------------------------------------------------------- Beschriftung

const DECAL_NUMBER = [0, 0, 0.625, 1] as const;
const DECAL_GLYPH = [0.64, 0, 1, 1] as const;

/** Startnummer 07 und Stimmgabelzeichen, selbst gezeichnet statt aus einer Schriftart. */
function decalTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const g = canvas.getContext('2d')!;
  g.lineJoin = 'miter';
  g.lineCap = 'butt';
  g.strokeStyle = '#1c2024';
  g.lineWidth = 44;
  g.beginPath();
  g.moveTo(66, 42);
  g.lineTo(112, 42);
  g.lineTo(134, 64);
  g.lineTo(134, 256);
  g.lineTo(112, 278);
  g.lineTo(58, 278);
  g.lineTo(36, 256);
  g.lineTo(36, 64);
  g.lineTo(58, 42);
  g.closePath();
  g.stroke();
  g.beginPath();
  g.moveTo(172, 42);
  g.lineTo(276, 42);
  g.lineTo(276, 84);
  g.lineTo(216, 298);
  g.stroke();
  g.strokeStyle = '#c93414';
  g.lineWidth = 26;
  g.beginPath();
  g.moveTo(368, 20);
  g.lineTo(368, 128);
  g.arc(420, 128, 52, Math.PI, 0, true);
  g.lineTo(472, 20);
  g.moveTo(420, 180);
  g.lineTo(420, 268);
  g.stroke();
  g.fillStyle = '#c93414';
  g.beginPath();
  g.arc(420, 280, 24, 0, Math.PI * 2);
  g.fill();
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Legt einen Ausschnitt der Textur auf eine Fläche. `at(i, j)`: i nach rechts, j nach oben, je 0..1. */
function decal(b: Builder, uv: readonly [number, number, number, number], nu: number, nv: number, at: (i: number, j: number) => { p: Vec; n: Vec }): void {
  const tex = (i: number, j: number): [number, number] => [uv[0] + (uv[2] - uv[0]) * i, uv[1] + (uv[3] - uv[1]) * j];
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, d]) => [a! / nu, d! / nv] as const);
      const q = c.map(([a, d]) => at(a, d));
      b.quad(q.map((e) => e.p), q.map((e) => e.n), WHITE, c.map(([a, d]) => tex(a, d)));
    }
  }
}

function buildDecals(b: Builder): void {
  for (const side of [1, -1]) {
    // Nummer außen auf den Ringen, von der Seite lesbar
    decal(b, DECAL_NUMBER, 4, 8, (i, j) => {
      const a = -0.7 + j * 0.64;
      const r = ENGINE_R + 0.005;
      const z = side > 0 ? 2.58 - i * 0.42 : 2.16 + i * 0.42;
      return {
        p: vec(side * (FORK_X + Math.cos(a) * r), ENGINE_Y + Math.sin(a) * r, z),
        n: vec(side * Math.cos(a), Math.sin(a), 0),
      };
    });
    // Nummer auf dem Zinkendeck, aus der Verfolgerkamera lesbar
    decal(b, DECAL_NUMBER, 1, 4, (i, j) => {
      const z = -0.2 - j * 0.62;
      return { p: vec(side * (FORK_X - 0.035) + (i - 0.5) * 0.3, prongY(z) + prongH(z) + 0.005, z), n: vec(0, 1, 0) };
    });
  }
  // Zeichen auf dem Bug
  decal(b, DECAL_GLYPH, 1, 4, (i, j) => {
    const z = -0.99 - j * 0.3;
    return { p: vec((i - 0.5) * 0.14, podTop(z) + 0.006, z), n: vec(0, 1, -0.3).normalize() };
  });
}

// ---------------------------------------------------------------- Abgasstrahl

const PLUME_VERTEX = /* glsl */ `
attribute float aLayer;
attribute float aSide;
uniform float uLength;
uniform float uBoost;
varying float vT;
varying float vLayer;
varying vec3 vNormalV;
varying vec3 vViewV;
varying vec3 vAxisV;
void main() {
  float t = position.z;
  float inner = aLayer;
  float r0 = mix(0.525, 0.4, inner);
  float r1 = mix(0.2, 0.05, inner);
  float swell = sin(min(t * 3.5, 1.0) * 3.14159) * 0.05 * uBoost;
  float r = mix(r0, r1, pow(t, mix(0.75, 0.6, inner))) + swell;
  float len = uLength * mix(1.0, 0.62, inner);
  vec3 p = vec3(aSide * ${FORK_X.toFixed(3)} + position.x * r, ${ENGINE_Y.toFixed(3)} + position.y * r, ${(RING_Z + 0.02).toFixed(3)} + t * len);
  vec3 n = normalize(vec3(position.xy, (r0 - r1) / max(len, 0.2)));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vT = t;
  vLayer = inner;
  vNormalV = normalMatrix * n;
  vViewV = -mv.xyz;
  vAxisV = normalMatrix * vec3(0.0, 0.0, 1.0);
  gl_Position = projectionMatrix * mv;
}`;

const PLUME_FRAGMENT = /* glsl */ `
uniform float uPower;
uniform float uBoost;
uniform float uTime;
varying float vT;
varying float vLayer;
varying vec3 vNormalV;
varying vec3 vViewV;
varying vec3 vAxisV;
void main() {
  // Von hinten streift der Blick die Wand: der dunkle Kern bleibt sichtbar.
  float facing = abs(dot(normalize(vNormalV), normalize(vViewV)));
  float body = pow(facing, mix(1.7, 2.2, vLayer));
  float fade = pow(max(1.0 - vT, 0.0), mix(1.9, 1.3, uBoost)) * smoothstep(0.0, mix(0.06, 0.4, vLayer), vT);
  float pulse = 1.0 + 0.16 * sin(vT * 34.0 - uTime * 42.0) * (0.35 + uBoost);
  vec3 teal = vec3(0.02, 0.78, 0.62);
  vec3 hot = vec3(0.72, 1.0, 0.94);
  vec3 coral = vec3(1.0, 0.24, 0.12);
  vec3 outer = mix(teal, mix(hot, coral, (1.0 - smoothstep(0.3, 0.9, facing)) + vT * 0.35), uBoost);
  vec3 inner = mix(mix(teal, hot, 0.45), hot, uBoost);
  vec3 c = mix(outer, inner, vLayer);
  // Blick längs der Achse: Schleier zurücknehmen, damit der Ring einen dunklen Kern behält.
  float axial = abs(dot(normalize(vAxisV), normalize(vViewV)));
  c *= 1.0 - mix(0.8, 0.6, uBoost) * smoothstep(0.75, 0.96, axial) * (1.0 - 0.6 * vT);
  float gain = mix(0.8, 0.35 + 0.15 * uBoost, vLayer) * uPower;
  gl_FragColor = vec4(c * body * fade * pulse * gain, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function plumeGeometry(): BufferGeometry {
  const pos: number[] = [];
  const layer: number[] = [];
  const sides: number[] = [];
  const idx: number[] = [];
  const around = 22;
  const along = 10;
  for (const side of [-1, 1]) {
    for (const l of [0, 1]) {
      const base = pos.length / 3;
      for (let j = 0; j <= along; j++) {
        for (let i = 0; i <= around; i++) {
          const a = (i / around) * Math.PI * 2;
          pos.push(Math.cos(a), Math.sin(a), j / along);
          layer.push(l);
          sides.push(side);
          if (i === around || j === along) continue;
          const p = base + j * (around + 1) + i;
          idx.push(p, p + 1, p + around + 1, p + 1, p + around + 2, p + around + 1);
        }
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aLayer', new Float32BufferAttribute(layer, 1));
  g.setAttribute('aSide', new Float32BufferAttribute(sides, 1));
  g.setIndex(idx);
  // Die Form entsteht im Shader, deshalb hier von Hand.
  g.boundingSphere = new Sphere(vec(0, ENGINE_Y, 5), 4);
  return g;
}

// ---------------------------------------------------------------- Modell

/** Anteil, um den sich ein Wert in dt seinem Ziel nähert, unabhängig von der Bildrate. */
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

export function createShipModel(): ShipModel {
  const paint = new Builder();
  const metal = new Builder();
  const ringGlow = new Builder();
  const keelGlow = new Builder();
  const glass = new Builder();
  const decals = new Builder();

  const halfPaint = new Builder();
  const halfMetal = new Builder();
  const halfRing = new Builder();
  const halfKeel = new Builder();
  buildFork(halfPaint, halfMetal);
  buildEngine(halfPaint, halfMetal, halfRing);
  buildKeels(halfMetal, halfKeel);
  paint.add(halfPaint).addMirrored(halfPaint);
  metal.add(halfMetal).addMirrored(halfMetal);
  ringGlow.add(halfRing).addMirrored(halfRing);
  keelGlow.add(halfKeel).addMirrored(halfKeel);
  buildPod(paint, metal, glass);
  buildYokeMechanics(metal);
  buildDecals(decals);

  const paintMat = new MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 0.6 });
  const metalMat = new MeshStandardMaterial({ vertexColors: true, metalness: 0.75, roughness: 0.42 });
  const glassMat = new MeshPhysicalMaterial({ color: 0x0b1113, metalness: 0.1, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03 });
  const ringMat = new MeshBasicMaterial({ vertexColors: true });
  const keelMat = new MeshBasicMaterial({ vertexColors: true });
  const decalMat = new MeshStandardMaterial({
    map: decalTexture(),
    transparent: true,
    depthWrite: false,
    roughness: 0.55,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const plumeUniforms = {
    uLength: { value: 0.3 },
    uPower: { value: 0 },
    uBoost: { value: 0 },
    uTime: { value: 0 },
  };
  const plumeMat = new ShaderMaterial({
    uniforms: plumeUniforms,
    vertexShader: PLUME_VERTEX,
    fragmentShader: PLUME_FRAGMENT,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });

  const object = new Group();
  object.name = 'Diapason';
  const put = (g: BufferGeometry, m: Material, name: string, solid = true): Mesh => {
    const mesh = new Mesh(g, m);
    mesh.name = name;
    mesh.castShadow = solid;
    mesh.receiveShadow = solid;
    object.add(mesh);
    return mesh;
  };
  put(paint.geometry(), paintMat, 'hull');
  put(metal.geometry(), metalMat, 'mechanics');
  put(glass.geometry(), glassMat, 'canopy');
  put(ringGlow.geometry(), ringMat, 'thruster-rings', false);
  put(keelGlow.geometry(), keelMat, 'keel-edges', false);
  put(decals.geometry(undefined, true), decalMat, 'markings', false).receiveShadow = true;
  put(plumeGeometry(), plumeMat, 'plumes', false).renderOrder = 2;

  /** Bewegliches Teil, einmal gebaut und für links gespiegelt. */
  const pair = (build: (b: Builder) => void, pivot: Vec, name: string): readonly [Mesh, Mesh] => {
    const right = new Builder();
    build(right);
    const mirrored = pivot.clone().setX(-pivot.x);
    const r = put(right.geometry(pivot), paintMat, `${name}-right`);
    const l = put(new Builder().addMirrored(right).geometry(mirrored), paintMat, `${name}-left`);
    r.position.copy(pivot);
    l.position.copy(mirrored);
    return [l, r];
  };
  const [tipL, tipR] = pair(buildTip, vec(FORK_X, 0, TIP_HINGE_Z), 'tip');
  const [finL, finR] = pair(buildFin, FIN_ROOT, 'fin');
  const [flapL, flapR] = pair(
    (b) => sector(b, Math.PI / 2 - 0.5, Math.PI / 2 + 0.5, 2.145, 2.595, ENGINE_R + 0.006, 0.028, BONE, VERMILION),
    FLAP_HINGE,
    'airbrake',
  );
  const finAxisR = FIN_AXIS.clone();
  const finAxisL = FIN_AXIS.clone().setX(-FIN_AXIS.x);

  let throttle = 0;
  let boost = 0;
  let brake = 0;
  let steer = 0;
  let lean = 0;
  let speed = 0;
  let ground = 1;

  const update = (state: ShipVisualState, dt: number, time: number): void => {
    throttle += (state.throttle - throttle) * ease(7, dt);
    boost += (state.boost - boost) * ease(state.boost > boost ? 14 : 5, dt);
    brake += (state.brake - brake) * ease(12, dt);
    steer += (state.steer - steer) * ease(11, dt);
    lean += (state.lean - lean) * ease(11, dt);
    speed += (state.speed - speed) * ease(4, dt);
    ground += ((state.airborne ? 0 : 1) - ground) * ease(8, dt);

    const flicker = 1 + 0.035 * Math.sin(time * 47) + 0.025 * Math.sin(time * 83 + 1.3);

    const ring = (0.35 + 0.95 * throttle + 0.6 * boost) * flicker;
    ringMat.color.setRGB(ring * (0.05 + 0.75 * boost), ring * 1.15, ring * (0.86 + 0.2 * boost));

    const keel = (0.22 + 0.85 * Math.min(speed, 1.45)) * (0.18 + 0.82 * ground) * (1 + 0.04 * Math.sin(time * 9));
    keelMat.color.setRGB(keel * 0.05, keel * 1.05, keel * 0.8);

    plumeUniforms.uLength.value = (0.35 + 1.5 * throttle + 2.6 * boost) * flicker;
    plumeUniforms.uPower.value = 0.12 + 0.88 * throttle + 0.15 * boost;
    plumeUniforms.uBoost.value = Math.min(1, Math.max(0, boost));
    plumeUniforms.uTime.value = time % 1000;

    tipL.rotation.set(0.14 * lean, -0.2 * steer - 0.08 * lean, 0);
    tipR.rotation.set(-0.14 * lean, -0.2 * steer - 0.08 * lean, 0);
    // Mehr Ausschlag, und die Finnenwurzel stieße durch die Ringwand.
    const rudder = 0.25 * steer + 0.07 * lean;
    finL.quaternion.setFromAxisAngle(finAxisL, rudder + 0.08 * brake);
    finR.quaternion.setFromAxisAngle(finAxisR, rudder - 0.08 * brake);
    const flap = -0.92 * brake;
    flapL.rotation.x = flap;
    flapR.rotation.x = flap;
  };
  update({ throttle: 0, boost: 0, brake: 0, steer: 0, lean: 0, speed: 0, airborne: false }, 0, 0);

  return {
    object,
    nozzles: [vec(-FORK_X, ENGINE_Y, NOZZLE_Z), vec(FORK_X, ENGINE_Y, NOZZLE_Z)],
    update,
  };
}
