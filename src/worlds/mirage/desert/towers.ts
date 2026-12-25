import { Vector3 } from 'three';
import type { Dunes } from './dunes';
import { block, Body, circle, lens, outline, Skin, type Look, type Rgb } from '../../shared/body';

const STONE: Look = { skin: Skin.Stone, color: [0.74, 0.66, 0.55] };
const PALE: Look = { skin: Skin.Stone, color: [0.66, 0.60, 0.52] };
const GOLD: Look = { skin: Skin.Gold, color: [0.80, 0.47, 0.17] };
const WARM: Look = { skin: Skin.Light, color: [1.0, 0.62, 0.28] };
const glass = (color: Rgb, floor = 5, pane = 4): Look => ({ skin: Skin.Glass, color, floor, pane });

/** Ein Turm: Mitte, größter Halbmesser am Boden und Höhe über dem Sand. Jeder hat seine eigene Bauart. */
export interface Tower { name: string; x: number; z: number; r: number; high: number; build(b: Body, x: number, y: number, z: number): void }

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const ease = (t: number): number => t * t * (3 - 2 * t);
/** Umrisse von unten nach oben. */
const stack = (n: number, ring: (t: number) => Vector3[]): Vector3[][] => Array.from({ length: n + 1 }, (_, i) => ring(i / n));

/** Aussichtsdeck: Glasrand auf einer Platte mit Lichtkante darunter. */
function deck(b: Body, ring: (grow: number, y: number) => Vector3[], y: number, r: number): void {
  b.skin([ring(-r * 0.35, y - 5), ring(0, y - 1.2), ring(0, y)], PALE); b.skin([ring(-0.6, y - 1.7), ring(-0.6, y - 1.25)], WARM, { caps: false });
  b.skin([ring(-0.8, y), ring(-0.8, y + 2.2)], glass([0.38, 0.62, 0.64], 2.2, 3), { caps: false });
}

/** Zwei Klingen, die sich umeinander nach oben winden und in einer Nadel enden. Der höchste Turm. */
function helix(b: Body, x: number, y: number, z: number, high: number): void {
  for (const side of [0, Math.PI]) {
    const top = high * (side ? 0.80 : 0.92);
    b.skin(stack(34, (t) => { const spin = side + 0.5 + 2.3 * t; const out = mix(20, 5, t); const w = mix(44, 9, t ** 0.85); return outline(x + Math.cos(spin + Math.PI / 2) * out, y + top * t, z + Math.sin(spin + Math.PI / 2) * out, 24, spin, lens(w, w * 0.42)); }), side ? glass([0.42, 0.66, 0.74], 5, 4) : glass([0.74, 0.52, 0.30], 5, 4));
  }
  b.skin(stack(6, (t) => outline(x, y + high * (0.02 + 0.98 * t), z, 10, 0, circle(mix(9, 0.5, t ** 1.3)))), PALE);
  for (const t of [0.24, 0.44, 0.62]) { const r = mix(40, 13, t); deck(b, (g, h) => outline(x, h, z, 28, 0.5 + 2.3 * t, block(r * 1.18 + g, r * 0.95 + g, 2.4)), y + high * t, r); }
}

/** Quadratischer Turm, der sich um ein Drittel dreht. */
function twist(b: Body, x: number, y: number, z: number, high: number): void {
  b.skin(stack(26, (t) => { const r = mix(34, 25, t); return outline(x, y + high * t, z, 28, 0.2 + 1.9 * ease(t), block(r, r, 6)); }), glass([0.70, 0.50, 0.32], 4.6, 3.6));
  b.skin([outline(x, y + high, z, 28, 2.1, block(26.5, 26.5, 6)), outline(x, y + high + 4, z, 28, 2.1, block(26.5, 26.5, 6))], GOLD);
  b.skin(stack(3, (t) => outline(x, y + high + 4 + 46 * t, z, 8, 0, circle(mix(3, 0.4, t)))), PALE);
}

/** Schlanker Schaft mit runden Logen in verschiedenen Höhen: die Plätze direkt über dem Start. */
function lodges(b: Body, x: number, y: number, z: number, high: number): void {
  b.skin(stack(10, (t) => outline(x, y + high * t, z, 14, 0, circle(mix(13, 6, t) + 9 * (1 - t) ** 6))), PALE);
  for (const [t, r, h, off, turn] of [[0.19, 33, 15, 12, -2.2], [0.40, 25, 11, 7, 0.4], [0.60, 30, 13, 9, -1.4], [0.80, 20, 10, 4, 1.7], [0.955, 27, 12, 0, 0]] as const) {
    const cx = x + Math.cos(turn) * off; const cz = z + Math.sin(turn) * off; const cy = y + high * t; const at = (dy: number, q: number): Vector3[] => outline(cx, cy + dy, cz, 32, 0, circle(q));
    b.skin([at(-h * 1.1, r * 0.22), at(-h * 0.55, r * 0.70), at(0, r)], GOLD); b.skin([at(0, r), at(h * 0.55, r * 1.02)], glass([0.36, 0.60, 0.62], h * 0.28, 3.2), { caps: false });
    b.skin([at(h * 0.55, r * 1.07), at(h * 0.66, r * 1.07), at(h * 0.95, r * 0.60), at(h * 1.05, r * 0.18)], PALE); b.skin([at(-0.7, r * 1.012), at(-0.1, r * 1.012)], WARM, { caps: false });
  }
  b.skin(stack(3, (t) => outline(x, y + high * (0.98 + 0.17 * t), z, 8, 0, circle(mix(2.6, 0.3, t)))), PALE);
}

/** Schmale Scheibe mit gebogenem Grundriss, oben schräg geschnitten, davor eine goldene Kante. */
function blade(b: Body, x: number, y: number, z: number, high: number): void {
  const bow = (w: number, d: number, bend: number) => (a: number): readonly [number, number] => { const [u, v] = block(w, d, 3.2)(a); return [u, v + bend * (u / 40) ** 2]; }; const spin = 0.95;
  b.skin(stack(16, (t) => outline(x, y + high * t, z, 32, spin, bow(mix(46, 34, t), mix(12, 8, t), 17)).map((p) => { const along = (p.x - x) * Math.cos(spin) + (p.z - z) * Math.sin(spin); p.y += t ** 4 * along * 1.5; return p; })), glass([0.34, 0.56, 0.70], 5.2, 4.4));
  for (const side of [-1, 1]) {
    const edge = (t: number): Vector3 => { const w = mix(46, 34, t) + 1.5; const v = 17 * (w / 40) ** 2; return new Vector3(x + side * w * Math.cos(spin) - v * Math.sin(spin), y + high * t + t ** 4 * side * w * 1.5 + (t === 1 ? 7 : 0), z + side * w * Math.sin(spin) + v * Math.cos(spin)); };
    b.pipe(Array.from({ length: 17 }, (_, i) => edge(i / 16)), (k) => mix(3.4, 1.6, k / 16), side > 0 ? GOLD : PALE);
  }
}

/** Taille wie eine Sanduhr, außen ein Netz aus schrägen Streben. */
function hourglass(b: Body, x: number, y: number, z: number, high: number): void {
  const r = (t: number): number => 21 + 26 * Math.abs(t - 0.62) ** 1.35 * 1.75; const n = 14;
  b.skin(stack(18, (t) => outline(x, y + high * t, z, 28, 0, circle(r(t) - 2.4))), glass([0.38, 0.62, 0.60], 5, 3.8));
  for (let k = 0; k < n; k++) for (const way of [-1, 1]) b.pipe(Array.from({ length: 13 }, (_, i) => { const t = i / 12; const a = (k / n) * Math.PI * 2 + way * t * 1.75; return new Vector3(x + Math.cos(a) * r(t), y + high * t, z + Math.sin(a) * r(t)); }), () => 1.05, PALE, 4);
  deck(b, (g, h) => outline(x, h, z, 32, 0, circle(r(1) + 5 + g)), y + high + 2, 30);
}

/** Breiter Kegel aus versetzten Terrassen, die sich hinaufschrauben. Auf jeder wächst ein Garten. */
function terraces(b: Body, x: number, y: number, z: number, high: number): void {
  const GREEN: Look = { skin: Skin.Stone, color: [0.10, 0.17, 0.055] }; const n = 13;
  for (let i = 0; i < n; i++) {
    const t = i / n; const h = high / n; const r = mix(72, 15, t ** 0.72); const a = i * 0.72; const cx = x + Math.cos(a) * r * 0.13; const cz = z + Math.sin(a) * r * 0.13; const cy = y + high * t; const at = (dy: number, q: number): Vector3[] => outline(cx, cy + dy, cz, 32, a, block(q, q * 0.86, 2.6));
    b.skin([at(i ? 0 : -3, r * 0.93), at(h - 3.4, r * 0.93)], glass([0.52, 0.52, 0.44], (h - 3.4) / Math.round((h - 3.4) / 4.6), 4), { caps: false }); b.skin([at(h - 3.4, r * 0.9), at(h - 2.4, r + 2.5), at(h - 0.6, r + 2.5), at(h, r + 1.6)], PALE); b.skin([at(h, r * 0.99), at(h + 1.7, r * 0.96), at(h + 2.4, r * 0.86)], GREEN);
  }
  b.skin(stack(4, (t) => outline(x, y + high * (1 + 0.26 * t), z, 10, 0, circle(mix(5, 0.4, t)))), GOLD);
}

/** Drei Nadeln verschiedener Höhe auf einem Sockel, die höchste trägt eine Kanzel. */
function needles(b: Body, x: number, y: number, z: number, high: number): void {
  [[0, 1, 13], [2.2, 0.72, 11], [4.4, 0.52, 10]].forEach(([a, tall, r], i) => {
    const cx = x + Math.cos(a!) * 19; const cz = z + Math.sin(a!) * 19; const top = high * tall!;
    b.skin(stack(12, (t) => outline(cx, y + top * t, cz, 18, a!, lens(mix(r! * 1.35, 1.2, t ** 1.7), mix(r!, 1, t ** 1.7)))), i === 1 ? glass([0.72, 0.52, 0.32], 5, 3.4) : glass([0.40, 0.64, 0.74], 5, 3.4));
  });
  const y0 = y + high * 0.60; deck(b, (g, h) => outline(x + 19, h, z, 24, 0, circle(17 + g)), y0, 17);
}

/** Zwei Türme beiderseits der Startgeraden, oben durch ein Himmelsdeck verbunden. Jeder fährt darunter hindurch. */
function portal(b: Body, x: number, y: number, z: number, high: number): void {
  for (const side of [-1, 1]) b.skin(stack(20, (t) => { const lean = 82 - 20 * ease(t); return outline(x, y + high * t, z + side * lean, 26, 0, block(mix(30, 19, t), mix(19, 14, t), 3.6)); }), glass(side < 0 ? [0.40, 0.62, 0.72] : [0.68, 0.52, 0.34], 5, 4));
  const deckAt = (t: number, w: number, h: number, look: Look): void => { const lean = 82 - 20 * ease(t) - 4; const cy = y + high * t; const ring = (zz: number, sag: number): Vector3[] => [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([i, k]) => new Vector3(x + i! * w, cy + k! * h - sag, zz)); b.skin(Array.from({ length: 9 }, (_, i) => { const u = i / 8; return ring(z - lean + 2 * lean * u, -9 * Math.sin(Math.PI * u)); }), look, { smooth: false }); };
  deckAt(0.52, 11, 6, glass([0.38, 0.62, 0.68], 4, 4)); deckAt(0.545, 13, 1.1, PALE); deckAt(0.493, 12, 1.3, GOLD); deckAt(0.93, 8, 4.5, glass([0.68, 0.52, 0.34], 4, 4)); deckAt(0.953, 9.5, 1, PALE);
}

export const TOWERS: readonly Tower[] = [
  { name: 'Doppelklinge', x: 20, z: -330, r: 60, high: 690, build(b, x, y, z) { helix(b, x, y, z, this.high); } },
  { name: 'Drehturm', x: -770, z: -340, r: 48, high: 400, build(b, x, y, z) { twist(b, x, y, z, this.high); } },
  { name: 'Logenturm', x: -395, z: 135, r: 45, high: 285, build(b, x, y, z) { lodges(b, x, y, z, this.high); } },
  { name: 'Scheibe', x: -985, z: -640, r: 60, high: 470, build(b, x, y, z) { blade(b, x, y, z, this.high); } },
  { name: 'Sanduhr', x: -645, z: -730, r: 50, high: 330, build(b, x, y, z) { hourglass(b, x, y, z, this.high); } },
  { name: 'Terrassen', x: 90, z: 330, r: 82, high: 250, build(b, x, y, z) { terraces(b, x, y, z, this.high); } },
  { name: 'Nadeln', x: 390, z: -190, r: 36, high: 430, build(b, x, y, z) { needles(b, x, y, z, this.high); } },
  { name: 'Himmelstor', x: -120, z: 0, r: 0, high: 300, build(b, x, y, z) { portal(b, x, y, z, this.high); } },
];

/** Sockel: flache Terrasse, die aus dem Sand kommt. Sie überspielt, dass der Sand unter dem Turm uneben ist. */
function base(b: Body, x: number, y: number, z: number, r: number, spin: number): void {
  const at = (dy: number, q: number): Vector3[] => outline(x, y + dy, z, 36, spin, block(q, q * 0.92, 3)); b.skin([at(-14, r * 1.34), at(1.6, r * 1.30), at(2.2, r * 1.27)], STONE); b.skin([at(2.2, r * 1.12), at(5.6, r * 1.10), at(6.2, r * 1.06)], PALE);
}

export function buildTowers(b: Body, dunes: Dunes): void {
  TOWERS.forEach((t, i) => {
    if (t.r) { const y = dunes.height(t.x, t.z); base(b, t.x, y, t.z, t.r, i * 0.7); t.build(b, t.x, y, t.z); return; }
    const y = Math.min(dunes.height(t.x, 82), dunes.height(t.x, -82)); for (const side of [-1, 1]) base(b, t.x, dunes.height(t.x, side * 82), side * 82, 31, 0); t.build(b, t.x, y, t.z);
  });
}

/** Steht der Punkt in einem Turm? Zylinder um die Mitte, nach oben schmaler. */
export function inTower(x: number, y: number, z: number, dunes: Dunes): boolean {
  for (const t of TOWERS) {
    if (Math.hypot(x - t.x, z - t.z) > Math.max(t.r, 100) * 1.25) continue;
    const up = (y - dunes.height(t.x, t.r ? t.z : Math.sign(z) * 82)) / t.high; if (up > 1.1) continue;
    if (t.r) { if (Math.hypot(x - t.x, z - t.z) < t.r * (up < 0.05 ? 1.25 : 1 - 0.55 * up)) return true; continue; }
    // Himmelstor: zwei Türme und dazwischen zwei Brücken, unter denen die Strecke hindurchführt
    const lean = 82 - 20 * up; if (Math.abs(x - t.x) < 26 && Math.abs(Math.abs(z) - lean) < 17) return true;
    if (Math.abs(x - t.x) < 13 && Math.abs(z) < lean && (Math.abs(up - 0.5) < 0.06 || Math.abs(up - 0.92) < 0.05)) return true;
  }
  return false;
}
