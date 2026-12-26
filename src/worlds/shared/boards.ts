import { BufferAttribute, BufferGeometry, CanvasTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, NoColorSpace, ShaderMaterial, Vector3 } from 'three';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../render/shading';
import type { TrackFrame } from '../../track/track';
import type { Body, Look } from './body';
import { dashes, frame, glyph, minis } from './glyphs';
import type { Ground } from './sunmap';

const UP = new Vector3(0, 1, 0);
/** Abstand der Tafeln von der Fahrbahnkante. */
const BESIDE = 14;

/** Punkt neben der Fahrbahn: nach rechts, nach oben über ihre Kante und dem Fahrer entgegen. `low` ist die Tiefe des Bodens. In der Kurve liegt die äußere Kante bis zu 9 m über der Mitte. */
function beside(f: TrackFrame, land: Ground, side: number, away: number): { at: (x: number, y: number, z?: number) => Vector3; low: (x: number) => number; right: Vector3; back: Vector3 } {
  const back = f.tangent.clone().setY(0).normalize().negate(); const right = new Vector3().crossVectors(UP, back); const o = f.pos.clone().addScaledVector(f.right, side * f.width / 2).addScaledVector(right, side * away);
  const at = (x: number, y: number, z = 0): Vector3 => o.clone().addScaledVector(right, x).addScaledVector(UP, y).addScaledVector(back, z); return { at, low: (x) => { const p = at(x, 0); return land.height(p.x, p.z) - o.y - 2; }, right, back };
}

/** Pfeiltafel außen an einer Kurve, wie in der ersten Strecke: dunkle Tafel auf einem Mast, drei Winkel. `dir` -1 = links. */
export function chevrons(b: Body, f: TrackFrame, land: Ground, side: number, dir: number, frameLook: Look, ink: Look, high = 13): void {
  const { at, low, right, back } = beside(f, land, side, BESIDE);
  b.beam(at(-8.5, high), at(8.5, high), UP, 7.2, 1, frameLook); b.beam(at(0, low(0), -0.9), at(0, high + 2.6, -0.9), right, 1.8, 1.4, frameLook);
  for (let i = -1; i <= 1; i++) for (const q of [-1, 1]) { const c = i * 5.2; b.beam(at(c + dir * 1.9, high, 0.6), at(c - dir * 1.5, high + q * 2.7, 0.6), back, 0.3, 1.1, ink); }
}

/** Vierkantige Stange am Fahrbahnrand, nur der Kopf leuchtet. */
export function pole(b: Body, f: TrackFrame, land: Ground, side: number, shaft: Look, head: Look, away = 6, high = 6.5): void {
  const { at, low, right } = beside(f, land, side, away);
  b.beam(at(0, low(0)), at(0, high), right, 0.8, 0.8, shaft); b.beam(at(0, high), at(0, high + 2.0), right, 0.95, 0.95, head); b.beam(at(0, high + 2.0), at(0, high + 2.4), right, 1.1, 1.1, shaft);
}

/** Hochkant stehende Zeichentafel. `kind` 0 bis 2 trägt ein, zwei oder drei Rauten, 3 keine. */
export interface Blade { pos: Vector3; out: Vector3; kind: number; ink: readonly [number, number, number] }
export const BLADE = { wide: 4.2, high: 19 } as const;

/** Tafel neben der Fahrbahn auf einem Mast, Unterkante `up` über ihrer Kante. Baut das Gehäuse und nennt die Leuchtfläche. */
export function blade(b: Body, f: TrackFrame, land: Ground, side: number, kind: number, ink: Blade['ink'], housing: Look, up = 5, away = BESIDE): Blade {
  const { at, low, right, back } = beside(f, land, side, away); const { wide, high } = BLADE; const mast = side * 2.9;
  b.beam(at(0, up - 0.5), at(0, up + high + 0.5), right, wide + 0.9, 0.7, housing); b.beam(at(mast, low(mast)), at(mast, up + high + 2.2), right, 0.9, 1.1, housing);
  return { pos: at(0, up + high / 2), out: back, kind, ink };
}

/** Alle Leuchtflächen einer Strecke in einem Netz: beide Seiten, ein Zeichenaufruf. */
export function bladeMesh(blades: readonly Blade[]): Mesh {
  const [W, H] = [256, 1160]; const canvas = document.createElement('canvas'); canvas.width = W * 4; canvas.height = H; const c = canvas.getContext('2d')!; c.fillStyle = '#000'; c.fillRect(0, 0, W * 4, H);
  for (let k = 0; k < 4; k++) {
    c.save(); c.translate(k * W, 0); c.fillStyle = c.strokeStyle = '#fff'; frame(c, 12, 12, W - 24, H - 24, 7, 34);
    // Vier Felder, abwechselnd Schrift auf Dunkel und Schrift aus dem Licht gespart
    for (let i = 0; i < 4; i++) { const y = 262 + i * 212; const full = i % 2 === k % 2; if (full) { c.fillRect(34, y - 94, W - 68, 188); c.fillStyle = c.strokeStyle = '#000'; } glyph(c, k * 5 + i * 3 + 1, W / 2, y, 148); c.fillStyle = c.strokeStyle = '#fff'; }
    if (k < 3) for (let i = 0; i <= k; i++) { const x = W / 2 + (i - k / 2) * 58; c.beginPath(); c.moveTo(x, 62); c.lineTo(x + 24, 88); c.lineTo(x, 114); c.lineTo(x - 24, 88); c.fill(); } else minis(c, 4, 3, W / 2, 88, 58, 44);
    dashes(c, k, 40, 1034, W - 80, 14); minis(c, k * 4, 4, W / 2, 1084, 44, 32); c.restore();
  }
  const map = new CanvasTexture(canvas); map.colorSpace = NoColorSpace; map.minFilter = LinearMipmapLinearFilter; map.magFilter = LinearFilter; map.anisotropy = 4;
  const pos: number[] = []; const uv: number[] = []; const ink: number[] = []; const idx: number[] = [];
  for (const { pos: p, out, kind, ink: color } of blades) for (const face of [1, -1]) {
    const right = new Vector3().crossVectors(UP, out).multiplyScalar(face); const n = pos.length / 3;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { const v = p.clone().addScaledVector(right, (x * BLADE.wide) / 2).addScaledVector(UP, (y * BLADE.high) / 2).addScaledVector(out, face * 0.4); pos.push(v.x, v.y, v.z); uv.push((kind + 0.5 + x * 0.5) / 4, 0.5 + y * 0.5); ink.push(...color); }
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const g = new BufferGeometry(); for (const [name, data, size] of [['position', pos, 3], ['uv', uv, 2], ['aInk', ink, 3]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(data), size)); g.setIndex(idx);
  const mesh = new Mesh(g, new ShaderMaterial({
    // Aus 800 m trennt die Tiefe nur noch 12 cm. Ohne den Versatz schlüge das Gehäuse durch, und die Tafel flackerte
    name: 'zeichen', uniforms: { uAir: shared.uAir, uText: { value: map } }, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8,
    vertexShader: `attribute vec3 aInk; ${FOG_VERTEX} varying vec2 vUv; varying vec3 vInk; void main() { vUv = uv; vInk = aInk; vFog = fogAt(position); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `${FOG_FRAGMENT} uniform sampler2D uText; varying vec2 vUv; varying vec3 vInk; void main() { gl_FragColor = vec4(applyFog(vec3(0.012, 0.014, 0.022) + vInk * (0.03 + texture2D(uText, vUv).r), vFog), 1.0); }`,
  }));
  mesh.name = 'zeichen'; mesh.frustumCulled = false; return mesh;
}
