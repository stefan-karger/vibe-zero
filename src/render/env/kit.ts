import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, Points, Vector2, Vector3, type ShaderMaterial, type WebGLRenderer } from 'three';
import { createFrame, type Track, type TrackFrame } from '../../track/track';
import { Batch } from './batch';
import type { Corridor } from './clearance';
import { SIGN_ROWS, type SignId } from './materials';

export const C = {
  salt: 0xeadfce, cream: 0xd8c7ac, terra: 0xb4573a, terraDark: 0x84402d, sand: 0xc29a70,
  concrete: 0x9aa19d, concreteDark: 0x636b6a, steel: 0x33454b, steelTeal: 0x2d6264, rust: 0x7b4630,
  green: 0x86a070, white: 0xf3ece0,
  warm: 0xffb066, amber: 0xff8a3c, teal: 0x4ff0d2, coral: 0xff5a3c,
} as const;

const tmp = new Color();

/** Alle Lampen der Umgebung: Lichthöfe und Spiegelungen auf dem Wasser. */
export class Lights {
  private readonly p: number[] = [];
  private readonly l: number[] = [];
  private readonly b: number[] = [];
  private readonly sp: number[] = [];
  private readonly sl: number[] = [];

  add(x: number, y: number, z: number, color: number, radius = 5, power = 1, blink = 0): void {
    tmp.set(color).multiplyScalar(power);
    this.p.push(x, y, z);
    this.l.push(tmp.r, tmp.g, tmp.b, radius);
    this.b.push(blink);
  }

  streak(x: number, z: number, height: number, color: number, width = 4, power = 1): void {
    tmp.set(color).multiplyScalar(power);
    this.sp.push(x, height, z);
    this.sl.push(tmp.r, tmp.g, tmp.b, width);
  }

  /** Lampe mit Spiegelung. */
  over(x: number, y: number, z: number, color: number, radius = 5, power = 1): void {
    this.add(x, y, z, color, radius, power);
    this.streak(x, z, y, color, 3.5, power * 0.8);
  }

  build(flare: ShaderMaterial, streak: ShaderMaterial): [Points, Mesh] {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('aLight', new BufferAttribute(new Float32Array(this.l), 4));
    g.setAttribute('aBlink', new BufferAttribute(new Float32Array(this.b), 1));
    const points = new Points(g, flare);
    points.frustumCulled = false;
    points.renderOrder = 3;
    const size = new Vector2();
    const view = flare.uniforms.uView!.value as Vector2;
    points.onBeforeRender = (renderer: WebGLRenderer) => {
      const rt = renderer.getRenderTarget();
      if (rt) view.set(rt.width, rt.height); else view.copy(renderer.getDrawingBufferSize(size));
      flare.uniformsNeedUpdate = true;
    };
    const q = new InstancedBufferGeometry();
    q.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
    q.setAttribute('aAt', new InstancedBufferAttribute(new Float32Array(this.sp), 3));
    q.setAttribute('aLight', new InstancedBufferAttribute(new Float32Array(this.sl), 4));
    q.setIndex([0, 1, 2, 0, 2, 3]);
    q.instanceCount = this.sp.length / 3;
    const mesh = new Mesh(q, streak);
    mesh.frustumCulled = false;
    mesh.renderOrder = -8;
    return [points, mesh];
  }
}

/** Senkrechte Wasserflächen, ein Draw Call. */
export class Falls {
  private readonly p: number[] = [];
  private readonly u: number[] = [];
  private readonly f: number[] = [];
  private readonly i: number[] = [];

  /** Zeilen von oben nach unten, jede Zeile links und rechts. */
  add(rows: readonly (readonly [Vector3, Vector3])[], opacity = 1): void {
    let len = 0;
    for (let k = 1; k < rows.length; k++) len += rows[k]![0].distanceTo(rows[k - 1]![0]);
    let d = 0;
    rows.forEach(([a, b], k) => {
      if (k > 0) d += a.distanceTo(rows[k - 1]![0]);
      const w = a.distanceTo(b);
      const v = this.p.length / 3;
      this.p.push(a.x, a.y, a.z, b.x, b.y, b.z);
      const off = a.x * 0.37 + a.z * 0.71;
      this.u.push(off, d / len, off + w, d / len);
      this.f.push(len, opacity, len, opacity);
      if (k > 0) this.i.push(v - 2, v - 1, v + 1, v - 2, v + 1, v);
    });
  }

  /** Lange Kaskade entlang eines Linienzugs. */
  curtain(line: readonly Vector3[], drop: readonly Vector3[], opacity = 1): void {
    let u = 0;
    line.forEach((a, k) => {
      const b = drop[k]!;
      if (k > 0) u += a.distanceTo(line[k - 1]!);
      const v = this.p.length / 3;
      this.p.push(a.x, a.y, a.z, b.x, b.y, b.z);
      this.u.push(u, 0, u, 1);
      const l = a.distanceTo(b);
      this.f.push(l, opacity, l, opacity);
      if (k > 0) this.i.push(v - 2, v - 1, v + 1, v - 2, v + 1, v);
    });
  }

  build(m: ShaderMaterial): Mesh {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.u), 2));
    g.setAttribute('aFall', new BufferAttribute(new Float32Array(this.f), 2));
    g.setIndex(this.i);
    const mesh = new Mesh(g, m);
    mesh.name = 'falls';
    mesh.renderOrder = 1;
    mesh.userData.solid = true;
    return mesh;
  }
}

export class Signs {
  private readonly p: number[] = [];
  private readonly u: number[] = [];
  private readonly i: number[] = [];

  /** Schild mit Mittelpunkt c, Breitenachse x (halb) und Höhenachse y (halb). `part` = Ausschnitt der Zeile. */
  add(c: Vector3, x: Vector3, y: Vector3, id: SignId, u0 = 0, u1 = 1): void {
    const v = this.p.length / 3;
    const row = SIGN_ROWS.indexOf(id);
    const v1 = 1 - row / 8 - 0.004; const v0 = 1 - (row + 1) / 8 + 0.004;
    const put = (a: number, b: number, s: number, t: number): void => {
      this.p.push(c.x + x.x * a + y.x * b, c.y + x.y * a + y.y * b, c.z + x.z * a + y.z * b);
      this.u.push(s, t);
    };
    put(-1, -1, u0, v0); put(1, -1, u1, v0); put(1, 1, u1, v1); put(-1, 1, u0, v1);
    this.i.push(v, v + 1, v + 2, v, v + 2, v + 3);
  }

  build(m: ShaderMaterial): Mesh {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.u), 2));
    g.setIndex(this.i);
    const mesh = new Mesh(g, m);
    mesh.name = 'signs';
    mesh.userData.solid = true;
    return mesh;
  }
}

/** Werkzeugkasten, den alle Bauabschnitte teilen. */
export interface Kit {
  track: Track;
  corridor: Corridor;
  lights: Lights;
  falls: Falls;
  signs: Signs;
  /** Batch nach Name, wird am Ende ein Netz. */
  batch(name: string): Batch;
  S(t: number): number;
}

export const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** Punkt im Fahrbahnsystem: a nach rechts, h entlang der lokalen Hochachse, l nach vorn. */
export function local(f: TrackFrame, a: number, h: number, l = 0): Vector3 {
  return f.pos.clone().addScaledVector(f.right, a).addScaledVector(f.up, h).addScaledVector(f.tangent, l);
}

/** Rundet einen Linienzug und seine Radien, `n` Teilstücke je Abschnitt. */
export function rounded(pts: readonly Vector3[], radii: readonly number[], n = 3): [Vector3[], number[]] {
  const c = new CatmullRomCurve3([...pts], false, 'centripetal');
  const count = (pts.length - 1) * n;
  const path: Vector3[] = []; const r: number[] = [];
  for (let i = 0; i <= count; i++) {
    const x = i / n; const k = Math.min(pts.length - 2, Math.floor(x));
    path.push(c.getPoint(i / count));
    r.push(radii[k]! + (radii[k + 1]! - radii[k]!) * (x - k));
  }
  return [path, r];
}

/** Matrix mit x = rechts, y = oben, z = entgegen der Fahrt. */
export function frameMatrix(f: TrackFrame): Matrix4 {
  return new Matrix4().makeBasis(f.right, f.up, f.tangent.clone().negate()).setPosition(f.pos);
}

/** Waagerechtes System quer zur Fahrt: `side` zeigt nach rechts, ohne Höhenanteil. */
export function flatSide(f: TrackFrame): Vector3 {
  return new Vector3(-f.tangent.z, 0, f.tangent.x).normalize();
}

export function frame(track: Track, s: number): TrackFrame {
  return track.frameAt(s, createFrame());
}
