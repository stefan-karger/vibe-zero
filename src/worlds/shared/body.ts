import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

/** Oberflächen der Bauwerke. Was eine davon zeigt, bestimmt der Shader der Strecke, `Cast` ist glühender Guss und kommt nur im Stahlwerk vor. */
export const Skin = { Stone: 0, Glass: 1, Gold: 2, Light: 3, Cast: 4 } as const;
/**
 * Rückt Leuchtflächen in der Tiefe nach vorn, auf 300 m um 10 cm, auf 1400 m um 2 m. So ungenau ist die Tiefe dort, ohne diesen Schritt
 * verschwänden Fenster und Röhren aus der Ferne immer wieder in ihrer Wand. Steht im Vertexshader hinter `gl_Position`.
 */
export const LIFT_LIGHT = 'if (aCol.a > 2.5) gl_Position.z -= 7e-7 * gl_Position.w;';
export type Rgb = readonly [number, number, number];

/** Aussehen einer Fläche. `floor` und `pane` sind Stockwerk und Scheibenbreite in Metern, 0 heißt ohne Fugen. */
export interface Look { skin: (typeof Skin)[keyof typeof Skin]; color: Rgb; floor?: number; pane?: number }

/** Sammelt Flächen in einem Netz. Jeder Punkt kennt Normale, Farbe, Oberfläche und seine Lage auf der Fassade in Metern. */
export class Body {
  private readonly pos: number[] = []; private readonly nrm: number[] = []; private readonly uv: number[] = []; private readonly col: number[] = []; private readonly idx: number[] = [];

  private point(p: Vector3, n: Vector3, u: number, v: number, look: Look): number {
    this.pos.push(p.x, p.y, p.z); this.nrm.push(n.x, n.y, n.z); const { pane = 3, floor = 4 } = look; this.uv.push(pane ? u / pane : 0.5, floor ? v / floor : 0.5); this.col.push(...look.color, look.skin); return this.pos.length / 3 - 1;
  }

  /**
   * Haut über aufeinanderfolgende geschlossene Umrisse mit gleich vielen Punkten. Wie herum sie laufen, ist gleich: Die Flächen zeigen
   * immer nach außen, sonst suchte jede ihren Schatten im Inneren. `smooth` rundet die Kanten rundum, sonst steht jede Seite für sich.
   */
  skin(rings: readonly (readonly Vector3[])[], look: Look, { smooth = true, caps = true }: { smooth?: boolean; caps?: boolean } = {}): this {
    const m = rings[0]!.length; const e1 = new Vector3(); const e2 = new Vector3(); const at = (k: number, j: number): Vector3 => rings[Math.max(0, Math.min(rings.length - 1, k))]![((j % m) + m) % m]!;
    const face = (k: number, j: number): Vector3 => e1.subVectors(at(k, j + 1), at(k, j)).add(e2.subVectors(at(k + 1, j + 1), at(k + 1, j))).cross(e2.subVectors(at(k + 1, j), at(k, j)).add(at(k + 1, j + 1)).sub(at(k, j + 1))).normalize().clone();
    const faces = rings.slice(0, -1).map((_, k) => Array.from({ length: m }, (_, j) => face(k, j)));
    // Von der Achse aus gesehen: Zeigen die Flächen zu ihr, laufen die Umrisse falsch herum
    let out = 0; faces.forEach((row, k) => { const axis = new Vector3(); for (let j = 0; j < m; j++) axis.add(at(k, j)).add(at(k + 1, j)); axis.divideScalar(2 * m); row.forEach((q, j) => { out += e1.addVectors(at(k, j), at(k + 1, j + 1)).multiplyScalar(0.5).sub(axis).dot(q); }); });
    if (out < 0) return this.skin(rings.map((r) => [...r].reverse()), look, { smooth, caps });
    const high = [0]; for (let k = 1; k < rings.length; k++) high.push(high[k - 1]! + Math.max(at(k, 0).distanceTo(at(k - 1, 0)), at(k, m >> 1).distanceTo(at(k - 1, m >> 1))));
    // Breite einer Seite am breitesten Umriss, so laufen die Pfosten senkrecht durch
    const wide = Array.from({ length: m }, (_, j) => Math.max(...rings.map((_, k) => at(k, j).distanceTo(at(k, j + 1))))); const { pane = 3 } = look; const round = [0]; for (let j = 0; j < m; j++) round.push(round[j]! + (pane && Math.round(wide[j]! / pane) * pane));
    const n = new Vector3();
    if (smooth) {
      const from = rings.map((_, k) => Array.from({ length: m + 1 }, (_, j) => {
        n.set(0, 0, 0); for (const a of [k - 1, k]) for (const b of [j - 1, j]) { const f = faces[a]?.[((b % m) + m) % m]; if (f) n.add(f); }
        return this.point(at(k, j), n.normalize(), round[j]!, high[k]!, look);
      }));
      for (let k = 0; k + 1 < rings.length; k++) for (let j = 0; j < m; j++) this.quad(from[k]![j]!, from[k]![j + 1]!, from[k + 1]![j + 1]!, from[k + 1]![j]!);
    } else for (let k = 0; k + 1 < rings.length; k++) for (let j = 0; j < m; j++) {
      const f = faces[k]![j]!; this.quad(this.point(at(k, j), f, round[j]!, high[k]!, look), this.point(at(k, j + 1), f, round[j + 1]!, high[k]!, look), this.point(at(k + 1, j + 1), f, round[j + 1]!, high[k + 1]!, look), this.point(at(k + 1, j), f, round[j]!, high[k + 1]!, look));
    }
    if (caps) { this.cap(rings[0]!, look, true); this.cap(rings[rings.length - 1]!, look, false); }
    return this;
  }

  /** Deckel über einen Umriss, sternförmig aus der Mitte. */
  cap(ring: readonly Vector3[], look: Look, down: boolean): void {
    const plain: Look = { ...look, skin: look.skin === Skin.Glass ? Skin.Stone : look.skin }; const m = ring.length; const c = ring.reduce((a, p) => a.add(p), new Vector3()).divideScalar(m); const n = new Vector3(); const e = new Vector3();
    for (let j = 0; j < m; j++) n.add(e.subVectors(ring[j]!, c).cross(new Vector3().subVectors(ring[(j + 1) % m]!, c))); n.normalize(); if (down) n.negate(); if (!(n.lengthSq() > 0.5)) return;
    const mid = this.point(c, n, 0, 0, plain); const rim = ring.map((p) => this.point(p, n, 0, 0, plain));
    for (let j = 0; j < m; j++) { const a = rim[j]!; const b = rim[(j + 1) % m]!; if (down) this.idx.push(mid, b, a); else this.idx.push(mid, a, b); }
  }

  private quad(a: number, b: number, c: number, d: number): void { this.idx.push(a, d, b, b, d, c); }

  /** Balken von a nach b mit rechteckigem Querschnitt, `w` längs `side`, `t` quer dazu. Am Ende optional andere Maße. Läuft er selbst längs `side`, zählt x, ersatzweise z. */
  beam(a: Vector3, b: Vector3, side: Vector3, w: number, t: number, look: Look, w1 = w, t1 = t): this {
    const d = b.clone().sub(a).normalize(); const s = side.clone().addScaledVector(d, -side.dot(d)); if (s.lengthSq() < 1e-6 * side.lengthSq()) { s.set(Math.abs(d.x) < 0.9 ? 1 : 0, 0, Math.abs(d.x) < 0.9 ? 0 : 1); s.addScaledVector(d, -s.dot(d)); } s.normalize(); const q = d.clone().cross(s);
    const ring = (p: Vector3, x: number, y: number): Vector3[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, k]) => p.clone().addScaledVector(s, (i! * x) / 2).addScaledVector(q, (k! * y) / 2));
    return this.skin([ring(a, w, t), ring(b, w1, t1)], look, { smooth: false });
  }

  /** Rohr mit sechs Ecken entlang eines Wegs. `radius` je Punkt. */
  pipe(path: readonly Vector3[], radius: (k: number) => number, look: Look, sides = 6, closed = false): this {
    const up = new Vector3(0, 1, 0); const side = new Vector3(); const over = new Vector3(); const d = new Vector3(); const n = path.length;
    const rings = path.map((p, i) => {
      d.subVectors(path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]!, path[closed ? (i + n - 1) % n : Math.max(0, i - 1)]!).normalize(); if (i === 0) side.crossVectors(d, Math.abs(d.y) > 0.9 ? new Vector3(1, 0, 0) : up); side.addScaledVector(d, -side.dot(d)).normalize(); over.crossVectors(d, side);
      return Array.from({ length: sides }, (_, j) => { const a = (j / sides) * Math.PI * 2; return p.clone().addScaledVector(side, Math.cos(a) * radius(i)).addScaledVector(over, Math.sin(a) * radius(i)); });
    });
    if (closed) rings.push(rings[0]!);
    return this.skin(rings, look, { caps: !closed });
  }

  get empty(): boolean { return this.idx.length === 0; }

  geometry(): BufferGeometry {
    const g = new BufferGeometry(); const n = this.pos.length / 3;
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3)); g.setAttribute('normal', new BufferAttribute(Int8Array.from(this.nrm, (x) => Math.round(x * 127)), 3, true));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('aCol', new BufferAttribute(Uint8Array.from(this.col, (x, i) => (i % 4 === 3 ? x : Math.round(Math.sqrt(Math.min(1, x)) * 255))), 4));
    g.setIndex(new BufferAttribute(n > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1)); g.computeBoundingSphere(); return g;
  }
}

/** Umriss in der Ebene um (x, z) auf Höhe y, Radius je Winkel, um `spin` gedreht. */
export function outline(x: number, y: number, z: number, count: number, spin: number, shape: (a: number) => readonly [number, number]): Vector3[] {
  const c = Math.cos(spin); const s = Math.sin(spin);
  return Array.from({ length: count }, (_, j) => { const [u, v] = shape((-j / count) * Math.PI * 2); return new Vector3(x + u * c - v * s, y, z + u * s + v * c); });
}
export const circle = (r: number) => (a: number): readonly [number, number] => [Math.cos(a) * r, Math.sin(a) * r];
/** Rechteck mit runden Ecken (Superellipse), je höher `k`, desto eckiger. */
export const block = (rx: number, rz: number, k = 5) => (a: number): readonly [number, number] => { const c = Math.cos(a); const s = Math.sin(a); return [Math.sign(c) * Math.abs(c) ** (2 / k) * rx, Math.sign(s) * Math.abs(s) ** (2 / k) * rz]; };
/** Linse aus zwei Kreisbögen: halbe Länge und halbe Dicke. */
export const lens = (rx: number, rz: number) => (a: number): readonly [number, number] => { const c = Math.cos(a); return [c * rx, Math.sign(Math.sin(a)) * (1 - Math.abs(c) ** 2.2) * rz]; };
