import { Vector3 } from 'three';
import type { Dunes } from './dunes';
import { Body, Skin, type Look, type Rgb } from '../../shared/body';
import { BRONZE, GOLD, PALE, SLATE, WARM } from './looks';

const STONE: Look = { skin: Skin.Stone, color: [0.74, 0.66, 0.55] };
const GREEN: Look = { skin: Skin.Stone, color: [0.15, 0.25, 0.07] };
const glass = (color: Rgb, floor = 5, pane = 4): Look => ({ skin: Skin.Glass, color, floor, pane });
/** Kühles Glas bekommt im Shader Rahmen aus Schiefer, warmes welche aus hellem Stein. */
const BLUE: Rgb = [0.34, 0.56, 0.70]; const TEAL: Rgb = [0.36, 0.61, 0.62]; const SAND: Rgb = [0.70, 0.51, 0.32];

/** Ein Turm: Mitte, größter Halbmesser am Boden und Höhe über dem Sand. Jeder hat seine eigene Bauart, alle haben ebene Seiten wie die Häuser der ersten Strecke. */
export interface Tower { name: string; x: number; z: number; r: number; high: number; build(b: Body, x: number, y: number, z: number): void }

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const ease = (t: number): number => t * t * (3 - 2 * t);
/** Ecken eines Grundrisses um die Mitte. */
type Plan = readonly (readonly [number, number])[];
const FLAT = { smooth: false } as const; const OPEN = { smooth: false, caps: false } as const;
/** Rechteck mit abgeschrägten Ecken. */
const cut = (rx: number, rz: number, c: number): Plan => [[rx, rz - c], [rx - c, rz], [c - rx, rz], [-rx, rz - c], [-rx, c - rz], [c - rx, -rz], [rx - c, -rz], [rx, c - rz]];
const gon = (n: number, r: number): Plan => Array.from({ length: n }, (_, i) => { const a = ((i + 0.5) / n) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r]; });
/** Langes Achteck: schmale Stirnen, breite Flanken. */
const wing = (w: number, d: number): Plan => [[w, 0.14 * d], [0.46 * w, d], [-0.46 * w, d], [-w, 0.14 * d], [-w, -0.14 * d], [-0.46 * w, -d], [0.46 * w, -d], [w, -0.14 * d]];
/** Grundriss auf Höhe y um (x, z), um `spin` gedreht. */
const lay = (x: number, y: number, z: number, spin: number, plan: Plan): Vector3[] => { const c = Math.cos(spin); const s = Math.sin(spin); return plan.map(([u, v]) => new Vector3(x + u * c - v * s, y, z + u * s + v * c)); };

/** Schaft aus geraden Stücken, jedes gegen das darunter versetzt. `parts` nennt ihre Anzahl oder ihre Höhen im Verhältnis zueinander. `ring` nennt den Umriss des Stücks auf Höhe y, um `grow` größer. An jeder Fuge liegt oben und unten ein dunkler Gurt. */
function pile(b: Body, y: number, high: number, parts: number | readonly number[], ring: (t: number, y: number, grow: number) => Vector3[], look: Look, belt = SLATE): void {
  const cuts = typeof parts === 'number' ? Array.from({ length: parts }, () => 1) : parts; const unit = high / cuts.reduce((a, c) => a + c, 0); let lo = y;
  for (const [i, cut] of cuts.entries()) { const h = cut * unit; const hi = lo + h; const t = i / Math.max(1, cuts.length - 1); const own = { ...look, floor: h / Math.round(h / look.floor!) }; b.skin([ring(t, lo, 0), ring(t, hi, 0)], own, OPEN); if (i) b.skin([ring(t, lo, 0.9), ring(t, lo + 1.5, 0.9)], belt, FLAT); b.skin([ring(t, hi - 1.5, 0.9), ring(t, hi, 0.9)], belt, FLAT); lo = hi; }
}
/** Mast auf der Spitze. */
const spike = (b: Body, x: number, y: number, z: number, high: number, r: number, look: Look): void => { b.skin([lay(x, y, z, 0, gon(6, r)), lay(x, y + high * 0.45, z, 0, gon(6, r * 0.6)), lay(x, y + high, z, 0, gon(6, 0.3))], look, FLAT); };

/** Aussichtsdeck: Glasrand auf einer dunklen Platte mit Lichtkante darunter. */
function deck(b: Body, ring: (grow: number, y: number) => Vector3[], y: number, r: number): void {
  b.skin([ring(-r * 0.35, y - 5), ring(0, y - 1.2), ring(0, y)], SLATE, FLAT); b.skin([ring(-0.6, y - 2.2), ring(-0.6, y - 1.25)], WARM, OPEN);
  b.skin([ring(-0.8, y), ring(-0.8, y + 2.2)], glass(TEAL, 2.2, 3), OPEN);
}

/** Zwei gleich breite Scheiben mit einem offenen Spalt dazwischen, in dem Licht steht. Sie drehen sich in fünf Stücken leicht mit, die eine endet auf zwei Dritteln, beide sind oben schräg geschnitten. Der höchste Turm. */
function helix(b: Body, x: number, y: number, z: number, high: number): void {
  const tall = high * 0.93; const turn = (u: number): number => 0.42 * Math.floor(u * 5 - 1e-6) / 4 - 1.25; // im Verhältnis zur hohen Scheibe
  /** Umriss auf der Höhe `u` des Stücks, `off` quer zu den Scheiben versetzt. */
  const at = (u: number, h: number, off: number, plan: Plan): Vector3[] => lay(x - Math.sin(turn(u)) * off, h, z + Math.cos(turn(u)) * off, turn(u), plan);
  for (const [side, share, look, belt] of [[1, 1, glass(SAND), BRONZE], [-1, 0.6, glass(BLUE), SLATE]] as const) {
    const n = 5 * share; const slab = (h: number, g: number): Vector3[] => { const u = Math.min(1, ((h - y) / tall)); const w = mix(40, 31, u) + g; return at(u, h, side * 22, cut(w, 13 + g, 5)); };
    pile(b, y, tall * share, n, (k, h, g) => { const u = (Math.round(k * (n - 1)) + 0.5) / 5; const w = mix(40, 31, u) + g; return at(u, h, side * 22, cut(w, 13 + g, 5)); }, look, belt);
    // Schräger Schnitt, die Spitzen zeigen auseinander
    const top = y + tall * share; const low = slab(top, 0); const tip = slab(top, 0); const c = low.reduce((a, p) => a.add(p), new Vector3()).divideScalar(low.length); const e = low[0]!.clone().sub(c); const dir = new Vector3(Math.cos(turn(share)), 0, Math.sin(turn(share))); const long = Math.abs(e.dot(dir));
    for (const p of tip) p.y += (long + side * p.clone().sub(c).dot(dir)) * 1.1 + 0.5; b.skin([low, tip], look, FLAT);
  }
  // Im Spalt ein schmaler Kern mit Lichtkanten, dazu vier Stege
  const slit = 0.6 * tall; for (let i = 0; i < 3; i++) { const u = (i + 0.5) / 5; const [lo, hi] = [y + (slit * i) / 3, y + (slit * (i + 1)) / 3]; b.skin([lo, hi].map((h) => at(u, h, 0, cut(16, 7, 3))), SLATE, FLAT); for (const s of [-1, 1]) b.skin([lo, hi].map((h) => at(u, h, 0, [[s * 17.2, 1.1], [s * 15.5, 1.1], [s * 15.5, -1.1], [s * 17.2, -1.1]])), WARM, FLAT); }
  for (const u of [0.13, 0.33, 0.52]) b.skin([0, 8].map((h) => at(u, y + tall * u + h, 0, cut(26, 12, 3))), BRONZE, FLAT);
}

/** Sechs verschieden hohe Blöcke, abwechselnd nach links und nach rechts verdreht, wie aufeinandergestellte Kisten. */
function twist(b: Body, x: number, y: number, z: number, high: number): void {
  const box = (k: number, h: number, g: number): Vector3[] => { const r = mix(35, 26, k / 5) + g; const way = k % 2 ? 1 : -1; return lay(x + way * 4, h, z - way * 3, 0.3 + way * 0.35, cut(r * (k % 2 ? 0.86 : 1.06), r, 5)); };
  pile(b, y, high, [5, 2.6, 4, 2, 3.4, 1.8], (t, h, g) => box(Math.round(t * 5), h, g), glass(SAND, 4.6, 3.6), BRONZE);
  b.skin([box(5, y + high, 1.5), box(5, y + high + 4, 1.5)], GOLD, FLAT);
}

/** Schlanker Schaft mit Logen in verschiedenen Höhen: die Plätze direkt über dem Start. */
function lodges(b: Body, x: number, y: number, z: number, high: number): void {
  b.skin([0, 0.08, 0.2, 0.6, 1].map((t) => lay(x, y + high * t, z, 0, gon(16, mix(14, 6.6, t) + 9 * (1 - t) ** 6).map(([u, v], i) => { const q = i % 2 ? 0.76 : 1; return [u * q, v * q] as const; }))), SLATE, FLAT);
  for (const [t, r, h, off, turn] of [[0.19, 33, 15, 12, -2.2], [0.40, 25, 11, 7, 0.4], [0.60, 30, 13, 9, -1.4], [0.80, 20, 10, 4, 1.7], [0.955, 27, 12, 0, 0]] as const) {
    const cx = x + Math.cos(turn) * off; const cz = z + Math.sin(turn) * off; const cy = y + high * t; const at = (dy: number, q: number): Vector3[] => lay(cx, cy + dy, cz, turn, gon(12, q));
    b.skin([at(-h * 1.1, r * 0.22), at(-h * 0.55, r * 0.70), at(-1.6, r)], BRONZE, FLAT); b.skin([at(-1.6, r * 1.012), at(0, r * 1.012)], GOLD, OPEN); b.skin([at(0, r), at(h * 0.55, r * 1.02)], glass(TEAL, h * 0.28, 3.2), OPEN);
    b.skin([at(h * 0.55, r * 1.07), at(h * 0.66, r * 1.07), at(h * 0.95, r * 0.60), at(h * 1.05, r * 0.18)], PALE, FLAT); b.skin([at(-2.3, r * 0.985), at(-1.7, r * 0.985)], WARM, OPEN);
  }
  spike(b, x, y + high * 0.98, z, high * 0.17, 2.6, SLATE);
}

/** Schmale Scheibe mit geknicktem Grundriss, oben schräg geschnitten, davor eine goldene Kante. */
function blade(b: Body, x: number, y: number, z: number, high: number): void {
  const spin = 0.95; const [c, s] = [Math.cos(spin), Math.sin(spin)]; const bow = (u: number): number => 17 * (u / 40) ** 2; const FOLDS = [-1, -0.6, -0.2, 0.2, 0.6, 1]; const STEPS = [0, 0.4, 0.75, 1];
  const plan = (t: number): Plan => { const w = mix(46, 34, t); const d = mix(12, 8, t); return [...FOLDS.map((k) => [k * w, bow(k * w) + d * (Math.abs(k) === 1 ? 0.45 : 1)] as const), ...[...FOLDS].reverse().map((k) => [k * w, bow(k * w) - d * (Math.abs(k) === 1 ? 0.45 : 1)] as const)]; };
  const slant = (p: Vector3, t: number): Vector3 => { if (t === 1) p.y += ((p.x - x) * c + (p.z - z) * s) * 1.5; return p; };
  b.skin(STEPS.map((t) => lay(x, y + high * t, z, spin, plan(t)).map((p) => slant(p, t))), glass(BLUE, 5.2, 4.4), FLAT);
  for (const t of STEPS.slice(1, 3)) b.skin([-1, 1].map((k) => lay(x, y + high * t + k, z, spin, plan(t)).map((p) => p.add(new Vector3(p.x - x, 0, p.z - z).setLength(0.9)))), SLATE, FLAT);
  for (const side of [-1, 1]) b.pipe(STEPS.map((t) => { const w = side * (mix(46, 34, t) + 1.5); const p = slant(lay(x, y + high * t, z, spin, [[w, bow(w)]])[0]!, t); if (t === 1) p.y += 7; return p; }), (k) => mix(3.4, 1.6, k / 3), side > 0 ? GOLD : SLATE);
}

/** Zwei gerade Blöcke übereinander, der obere quer zum unteren und mit Überstand. Dazwischen eine dunkle Fuge mit Licht, davor aufrechte Rippen, die über das Dach hinausragen. */
function crossed(b: Body, x: number, y: number, z: number, high: number): void {
  const spin = 0.35; const block = (rx: number, rz: number, off: number, lo: number, hi: number, crown: number): void => {
    const at = (h: number, g: number): Vector3[] => lay(x + Math.cos(spin) * off, y + h, z + Math.sin(spin) * off, spin, cut(rx + g, rz + g, 4));
    b.skin([at(lo, 0), at(hi, 0)], glass(TEAL, (hi - lo) / Math.round((hi - lo) / 5), 3.8), OPEN);
    for (const [h, tall] of [[lo, 5], [hi - 3, 5]] as const) b.skin([at(h, 1), at(h + tall, 1)], SLATE, FLAT);
    const ribs = (n: number, put: (u: number) => readonly [number, number]): void => { for (let i = 0; i < n; i++) { const [u, v] = put((i + 0.5) / n * 2 - 1); const plan: Plan = [[u + 0.9, v + 0.9], [u - 0.9, v + 0.9], [u - 0.9, v - 0.9], [u + 0.9, v - 0.9]]; b.skin([lo - 2, hi + crown].map((h) => lay(x + Math.cos(spin) * off, y + h, z + Math.sin(spin) * off, spin, plan)), PALE, FLAT); } };
    for (const s of [-1, 1]) { ribs(Math.round(rx / 5), (u) => [u * (rx - 4), s * (rz + 1.6)]); ribs(Math.round(rz / 5), (u) => [s * (rx + 1.6), u * (rz - 4)]); }
  };
  const [seam, step] = [high * 0.52, 11]; const core = (h: number, g: number): Vector3[] => lay(x, y + h, z, spin, cut(18 + g, 18 + g, 4));
  block(37, 23, 0, 0, seam, 0); b.skin([core(seam, 0), core(seam + step, 0)], SLATE, FLAT); b.skin([core(seam + 4, 0.8), core(seam + 6.5, 0.8)], WARM, OPEN); block(22, 35, 5, seam + step, high, 9);
}

/** Sechs weit gestufte Terrassen, jede gegen die darunter verschoben und niedriger. Von jeder hängt ein Garten über die Kante. */
function terraces(b: Body, x: number, y: number, z: number, high: number): void {
  const steps = [3, 2.5, 2.1, 1.8, 1.5, 1.2]; const unit = high / 12.1; let cy = y;
  steps.forEach((step, i) => {
    const h = step * unit; const r = 76 - 11.5 * i; const a = 0.5 + i * 2.1; const cx = x + Math.cos(a) * 6; const cz = z + Math.sin(a) * 6; const base = cy; const at = (dy: number, q: number): Vector3[] => lay(cx, base + dy, cz, 0.3 + i * 0.22, cut(q, q * 0.80, q * 0.30));
    b.skin([at(i ? 0 : -3, r * 0.95), at(h - 4, r * 0.95)], glass(i % 2 ? TEAL : SAND, (h - 4) / Math.round((h - 4) / 4.6), 4), OPEN); b.skin([at(h - 4, r * 0.95 + 1), at(h, r * 0.95 + 1)], i % 2 ? BRONZE : PALE, FLAT);
    b.skin([at(h - 2.6, r * 0.95 + 1.6), at(h + 0.8, r * 0.95 + 2.2), at(h + 3.4, r * 0.90), at(h + 4.2, r * 0.70)], GREEN, FLAT); cy += h;
  });
  const roof = (dy: number, q: number): Vector3[] => lay(x, cy + dy, z, 1.4, cut(q, q * 0.7, 2.5)); b.skin([roof(2, 10), roof(12, 10)], glass(TEAL, 5, 3), OPEN); b.skin([roof(12, 12), roof(13.6, 12)], GOLD, FLAT);
}

/** Drei Nadeln verschiedener Höhe auf einem Sockel, die höchste trägt eine Kanzel. */
function needles(b: Body, x: number, y: number, z: number, high: number): void {
  [[0, 1, 13], [2.2, 0.72, 11], [4.4, 0.52, 10]].forEach(([a, tall, r], i) => {
    const cx = x + Math.cos(a!) * 19; const cz = z + Math.sin(a!) * 19; const top = high * tall!; const look = glass(i === 1 ? SAND : BLUE, 5, 3.4);
    b.skin([0, 0.35, 0.65, 0.86, 1].map((t) => lay(cx, y + top * t, cz, a!, wing(mix(r! * 1.35, 1.2, t ** 1.7), mix(r!, 1, t ** 1.7)))), look, FLAT);
  });
  deck(b, (g, h) => lay(x + 19, h, z, 0, gon(10, 17 + g)), y + high * 0.60, 17);
}

/** Zwei Türme beiderseits der Startgeraden, oben durch ein Himmelsdeck verbunden. Jeder fährt darunter hindurch. */
function portal(b: Body, x: number, y: number, z: number, high: number): void {
  const lean = (t: number): number => 82 - 20 * ease(t);
  for (const side of [-1, 1]) {
    const at = (t: number, g = 0, up = 0): Vector3[] => lay(x, y + high * t + up, z + side * lean(t), 0, cut(mix(30, 19, t) + g, mix(19, 14, t) + g, 6));
    b.skin([0, 0.26, 0.52, 0.76, 1].map((t) => at(t)), glass(side < 0 ? BLUE : SAND), FLAT); for (const t of [0.26, 0.76, 1]) b.skin([at(t, 0.9, -1.2), at(t, 0.9, 1.2)], side < 0 ? SLATE : BRONZE, FLAT);
  }
  const deckAt = (t: number, w: number, h: number, look: Look): void => { const out = lean(t) - 4; const cy = y + high * t; const ring = (zz: number, sag: number): Vector3[] => [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([i, k]) => new Vector3(x + i! * w, cy + k! * h - sag, zz)); b.skin(Array.from({ length: 9 }, (_, i) => { const u = i / 8; return ring(z - out + 2 * out * u, -9 * Math.sin(Math.PI * u)); }), look, FLAT); };
  deckAt(0.52, 11, 6, glass(TEAL, 4, 4)); deckAt(0.545, 13, 1.1, SLATE); deckAt(0.493, 12, 1.3, BRONZE); deckAt(0.93, 8, 4.5, glass(SAND, 4, 4)); deckAt(0.953, 9.5, 1, SLATE);
}

export const TOWERS: readonly Tower[] = [
  { name: 'Doppelklinge', x: 20, z: -330, r: 60, high: 690, build(b, x, y, z) { helix(b, x, y, z, this.high); } },
  { name: 'Drehturm', x: -770, z: -340, r: 48, high: 400, build(b, x, y, z) { twist(b, x, y, z, this.high); } },
  { name: 'Logenturm', x: -395, z: 135, r: 45, high: 285, build(b, x, y, z) { lodges(b, x, y, z, this.high); } },
  { name: 'Scheibe', x: -985, z: -640, r: 60, high: 470, build(b, x, y, z) { blade(b, x, y, z, this.high); } },
  { name: 'Querblock', x: -645, z: -730, r: 50, high: 330, build(b, x, y, z) { crossed(b, x, y, z, this.high); } },
  { name: 'Terrassen', x: 90, z: 330, r: 82, high: 250, build(b, x, y, z) { terraces(b, x, y, z, this.high); } },
  { name: 'Nadeln', x: 390, z: -190, r: 36, high: 430, build(b, x, y, z) { needles(b, x, y, z, this.high); } },
  { name: 'Himmelstor', x: -120, z: 0, r: 0, high: 300, build(b, x, y, z) { portal(b, x, y, z, this.high); } },
];

/** Sockel: flache Terrasse, die aus dem Sand kommt. Sie überspielt, dass der Sand unter dem Turm uneben ist. */
function base(b: Body, x: number, y: number, z: number, r: number, spin: number): void {
  const at = (dy: number, q: number): Vector3[] => lay(x, y + dy, z, spin, cut(q, q * 0.92, q * 0.5)); b.skin([at(-14, r * 1.34), at(1.6, r * 1.30), at(2.2, r * 1.27)], STONE, FLAT); b.skin([at(2.2, r * 1.12), at(5.6, r * 1.10), at(6.2, r * 1.06)], SLATE, FLAT);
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
