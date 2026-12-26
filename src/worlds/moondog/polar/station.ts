import { Vector3 } from 'three';
import type { Track } from '../../../track/track';
import { circle, outline, Skin, type Body, type Look } from '../../shared/body';
import { seeded } from '../../shared/noise';
import { BLADE, type Blade } from '../../shared/boards';
import type { Sign } from '../../shared/sign';
import type { Ground } from '../../shared/sunmap';
import { SNOW } from './ground';
import { INK } from './signals';
import { BEACON, CYAN, DARK, RED, SLATE, STEEL, STONE, WHITE } from './structures';

/** Warmes Licht gibt es in der Polarnacht nur hier, darum findet das Auge die Station sofort. Daneben eisweiße, schwach beleuchtete und dunkle Fenster. */
const WARM: Look = { skin: Skin.Light, color: [0.46, 0.185, 0.046] };
const DIM: Look = { skin: Skin.Light, color: [0.115, 0.043, 0.011] };
const COLD: Look = { ...WHITE, color: [0.20, 0.27, 0.31] };
const PANES: Readonly<Record<string, Look>> = { w: WARM, d: DIM, i: COLD, o: DARK };
const SHELL: Look = { skin: Skin.Stone, color: SNOW, pane: 60, floor: 60 };
const UP = new Vector3(0, 1, 0);

/** Mitte der Station: Bogenlänge und Abstand links der Fahrbahn. Höhe des Bodens über dem höchsten Schnee darunter. */
const SITE = { s: 315, off: 98, clear: 6.5 } as const;
/** Schrift auf dem Dach der Halle. */
export const STATION = 'Whiteline Station';
export const NAME = { wide: 27, high: 3.0, up: 0, out: 0, ground: [0.010, 0.014, 0.022], ink: [1.30, 2.10, 2.25] } as const satisfies Sign;

/** Teile der Kette: Lage längs, Länge, halbe Breite und Höhe. Das große ist die Halle, in der das Publikum steht. */
const HALL = { u: 0, long: 38, half: 10.5, high: 21 } as const;
const PODS = [{ u: -86, long: 28, half: 6.6, high: 10.5 }, { u: -45, long: 32, half: 6.6, high: 10.5 }, HALL, { u: 45, long: 32, half: 6.6, high: 10.5 }, { u: 84, long: 26, half: 6.6, high: 10.5 }] as const;

/** Umriss eines Teils, halbe Breite und Höhe je 1: unten schmal, oben abgeschrägt, damit kein Schnee liegen bleibt. */
const SHAPE = [[0.62, 0], [1, 0.26], [1, 0.74], [0.56, 1], [-0.56, 1], [-1, 0.74], [-1, 0.26], [-0.62, 0]] as const;

/** Punkt an der Station: Meter in Fahrtrichtung, über ihrem Boden und zur Fahrbahn hin. */
type Spot = (u: number, y: number, v?: number) => Vector3;

/** Wo sie steht und wie hoch ihr Boden liegt. */
function site(track: Track, land: Ground): { at: Spot; ahead: Vector3; right: Vector3; ground: (u: number, v: number) => number } {
  const f = track.frameAt(SITE.s); const ahead = f.tangent.clone().setY(0).normalize(); const right = new Vector3().crossVectors(ahead, UP); const mid = f.pos.clone().addScaledVector(right, -SITE.off);
  const flat = (u: number, v: number): Vector3 => mid.clone().addScaledVector(ahead, u).addScaledVector(right, v); let top = -Infinity;
  for (let u = -100; u <= 100; u += 10) for (const v of [-10, 0, 10]) { const p = flat(u, v); top = Math.max(top, land.height(p.x, p.z)); }
  const base = top + SITE.clear; return { at: (u, y, v = 0) => flat(u, v).setY(base + y), ahead, right, ground: (u, v) => { const p = flat(u, v); return land.height(p.x, p.z) - base; } };
}

/** Ein Teil auf Kufen: Rumpf mit abgeschrägten Enden, darunter das Fahrgestell und vier oder sechs Beine. */
function pod(b: Body, { at, ahead, right, ground }: ReturnType<typeof site>, { u, long, half, high }: (typeof PODS)[number]): void {
  const ring = (x: number, k: number): Vector3[] => SHAPE.map(([v, y]) => at(u + x, (0.5 + (y - 0.5) * k) * high, v * half * k)); const e = long / 2;
  b.skin([ring(-e + 3.2, 1), ring(e - 3.2, 1)], SLATE, { smooth: false, caps: false }); for (const k of [-1, 1]) { b.skin(k < 0 ? [ring(-e, 0.70), ring(-e + 3.2, 1)] : [ring(e - 3.2, 1), ring(e, 0.70)], RED, { smooth: false, caps: false }); b.skin(k < 0 ? [ring(-e - 0.3, 0.62), ring(-e, 0.70)] : [ring(e, 0.70), ring(e + 0.3, 0.62)], SLATE, { smooth: false }); }
  // Ein rotes Band unter den Fenstern, oben eine türkise Kante
  for (const x of [-e + 4.4, e - 4.4]) b.skin([ring(x - 0.8, 1.035), ring(x + 0.8, 1.035)], STEEL, { smooth: false });
  b.beam(at(u - e + 5.4, high * 0.215, half * 0.95), at(u + e - 5.4, high * 0.215, half * 0.95), UP, high * 0.075, half * 0.13, RED); b.beam(at(u - e + 5.4, high + 0.1, half * 0.56), at(u + e - 5.4, high + 0.1, half * 0.56), UP, 0.35, 0.35, CYAN);
  b.beam(at(u - e + 2, -0.9), at(u + e - 2, -0.9), right, half * 1.15, 1.9, DARK);
  const rows = high > 15 ? [-1, 0, 1] : [-1, 1];
  for (const i of rows) for (const k of [-1, 1]) {
    const x = u + i * (e - 6); const v = k * half * 0.95; const deep = ground(x, v); const knee = at(x, deep + 2.0, v);
    b.beam(at(x, 0.2, k * half * 0.42), knee, ahead, 2.0, 1.7, STEEL, 1.3, 1.1); b.beam(at(x, deep + 3.4, v), at(x, deep + 0.9, v), ahead, 2.3, 2.0, DARK);
    b.beam(at(x - 4.4, ground(x - 4.4, v) + 0.5, v), at(x + 4.4, ground(x + 4.4, v) + 0.5, v), UP, 1.1, 1.9, DARK);
  }
}

/** Fensterreihe auf der Seite zur Fahrbahn, ein Buchstabe je Fenster: w warm, d schwach, i eisweiß, o dunkel, Punkt ohne Fenster. */
function windows(b: Body, { at, ahead }: ReturnType<typeof site>, u: number, y: number, v: number, wide: number, tall: number, row: string): void {
  const pitch = wide + 0.75; for (let i = 0; i < row.length; i++) { const look = PANES[row[i]!]; const x = u + (i - (row.length - 1) / 2) * pitch; if (look) b.beam(at(x, y - tall / 2, v), at(x, y + tall / 2, v), ahead, wide, 0.24, look); }
}

/** Publikum hinter einer Scheibe: dunkle Umrisse, von `y` an aufwärts sieht man Oberkörper, Schultern und Kopf. */
function crowd(b: Body, { at, ahead }: ReturnType<typeof site>, mid: number, y: number, v: number, wide: number, count: number, rnd: () => number): void {
  for (let i = 0; i < count; i++) {
    const u = mid + ((i + 0.25 + 0.5 * rnd()) / count - 0.5) * wide; const tall = 0.95 + 0.3 * rnd(); const bulk = 0.58 + 0.14 * rnd(); const part = (from: number, to: number, w: number, w1 = w): Body => b.beam(at(u, y + from, v), at(u, y + to, v), ahead, w, 0.1, DARK, w1);
    part(0, tall, bulk * 0.78, bulk); part(tall, tall + 0.09, bulk, 0.24); part(tall + 0.09, tall + 0.24, 0.18, 0.31); part(tall + 0.24, tall + 0.42, 0.31, 0.21);
  }
}

/** Mast mit dem Horn, das man im Ziel hört: Fachwerk, oben zwei Trichter zur Bahn und ein rotes Licht. */
function mast(b: Body, { at, ahead, ground }: ReturnType<typeof site>, u: number, v: number): void {
  const top = 43; const low = ground(u, v) - 1; const corner = (k: number, y: number): Vector3 => { const r = 3.6 - (2.6 * (y - low)) / (top - low); return at(u + (k % 3 ? r : -r), y, v + (k < 2 ? r : -r)); };
  for (let k = 0; k < 4; k++) b.beam(corner(k, low), corner(k, top), ahead, 0.75, 0.75, STEEL, 0.5, 0.5);
  const bays = 7; for (let i = 0; i < bays; i++) { const y0 = low + ((top - low) * i) / bays; const y1 = low + ((top - low) * (i + 1)) / bays; for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; b.beam(corner(i % 2 ? j : k, y0), corner(i % 2 ? k : j, y1), UP, 0.4, 0.4, STEEL); b.beam(corner(k, y1), corner(j, y1), UP, 0.4, 0.4, STEEL); } }
  b.beam(at(u - 3.4, top, v), at(u + 3.4, top, v), UP, 0.5, 3.4, DARK);
  for (const k of [-1, 1]) { const axis = (z: number, r: number): Vector3[] => Array.from({ length: 12 }, (_, j) => { const a = (j / 12) * Math.PI * 2; return at(u + k * 2.0 + Math.cos(a) * r + k * z * 0.12, top + 2.4 + Math.sin(a) * r, v + z); }); b.skin([axis(-2.6, 0.5), axis(0.8, 0.62), axis(3.4, 1.1), axis(4.8, 1.95)], STONE, { caps: false }); b.skin([axis(4.4, 1.5), axis(4.45, 0.1)], DARK, { caps: false }); }
  b.beam(at(u, top, v), at(u, top + 7.5, v), ahead, 0.4, 0.4, STEEL); b.beam(at(u, top + 7.5, v), at(u, top + 8.9, v), ahead, 1.3, 1.3, BEACON);
}

/** Kantige Kuppel, in der sich die Antenne dreht, mit dunklen Rippen, auf einem eigenen Schlitten am Ende der Kette. */
function radome(b: Body, { at, ahead, right, ground }: ReturnType<typeof site>, u: number, v: number): void {
  const spin = Math.atan2(ahead.z, ahead.x) + Math.PI / 8; const oct = (y: number, k: number): Vector3[] => { const p = at(u, y, v); return outline(p.x, p.y, p.z, 8, spin, circle(k)); };
  const rings = [oct(3.0, 5.0), oct(6.2, 7.4), oct(11.2, 7.4), oct(14.6, 5.0), oct(16.0, 1.6)]; b.skin(rings, SHELL, { smooth: false });
  for (let j = 0; j < 8; j++) for (let k = 0; k + 1 < rings.length; k++) b.beam(rings[k]![j]!, rings[k + 1]![j]!, UP, 0.42, 0.42, STEEL);
  b.skin([oct(-0.4, 5.6), oct(2.2, 5.6), oct(3.1, 5.0)], RED, { smooth: false }); b.beam(at(u - 6.5, -0.9, v), at(u + 6.5, -0.9, v), right, 9.6, 1.4, DARK);
  for (const i of [-1, 1]) for (const k of [-1, 1]) { const x = u + i * 5; const z = v + k * 4.2; const deep = ground(x, z); b.beam(at(x, -0.5, z), at(x, deep + 0.6, z), ahead, 1.3, 1.3, STEEL); b.beam(at(x - 2.8, ground(x - 2.8, z) + 0.45, z), at(x + 2.8, ground(x + 2.8, z) + 0.45, z), UP, 1.0, 1.7, DARK); }
}

/** Raupe, die zwischen Station und Bahn wartet, mit eingeschaltetem Licht. */
function crawler(b: Body, { at, ahead, ground }: ReturnType<typeof site>, u: number, v: number): void {
  const y = ground(u, v); for (const k of [-1, 1]) b.pipe([at(u - 4, y + 1.5, v + k * 1.9), at(u - 3, y + 0.7, v + k * 1.9), at(u + 3, y + 0.7, v + k * 1.9), at(u + 4.2, y + 1.7, v + k * 1.9)], () => 0.8, DARK, 6);
  b.beam(at(u - 4, y + 2.6, v), at(u + 3.8, y + 2.6, v), UP, 2.0, 3.6, RED); b.beam(at(u + 0.2, y + 4.5, v), at(u + 3.4, y + 4.5, v), UP, 2.2, 3.2, RED, 1.9, 3.0); b.beam(at(u + 1.1, y + 4.7, v + 1.63), at(u + 2.7, y + 4.7, v + 1.63), UP, 1.0, 0.16, WARM);
  for (const k of [-1, 1]) b.beam(at(u + 3.85, y + 2.4, v + k * 1.2), at(u + 3.85, y + 3.1, v + k * 1.2), ahead, 0.3, 0.8, WARM);
}

/** Station Whiteline: fünf Teile auf Kufen links neben der Startgeraden, in der Mitte die Halle mit der Glaswand zur Bahn. */
export function station(b: Body, track: Track, land: Ground): Blade {
  const here = site(track, land); const { at, right } = here; const [v0, h0] = [HALL.half, HALL.high];
  for (const p of PODS) pod(b, here, p);
  // Übergänge
  for (let i = 1; i < PODS.length; i++) { const [p, q] = [PODS[i - 1]!, PODS[i]!]; const a = p.u + p.long / 2 - 1; const c = q.u - q.long / 2 + 1; b.pipe([at(a, 5), at(c, 5)], () => 2.5, STONE, 8); for (const x of [0.3, 0.7]) b.pipe([at(a + (c - a) * x - 0.4, 5), at(a + (c - a) * x + 0.4, 5)], () => 2.85, DARK, 8); }
  // Die Halle: drei Ränge hinter Glas, oben nur in der Mitte. Unten steht das Publikum am dichtesten
  const rnd = seeded(7); for (const [k, row] of ['wwdwwiww', 'iwwwdwwi', '..wdwi..'].entries()) { const y = h0 * [0.345, 0.505, 0.665][k]!; windows(b, here, 0, y, v0 + 0.05, 2.75, 2.75, row); for (let i = 0; i < 8; i++) if (row[i] !== '.') crowd(b, here, (i - 3.5) * 3.5, y - 1.37, v0 + 0.24, 2.4, [4, 3, 2][k]! - (rnd() < 0.35 ? 1 : 0), rnd); }
  b.beam(at(-14.4, h0 * 0.255, v0 + 0.8), at(14.4, h0 * 0.255, v0 + 0.8), UP, 0.7, 2.2, STONE); b.beam(at(-14.4, h0 * 0.765, v0 + 0.5), at(14.4, h0 * 0.765, v0 + 0.5), UP, 0.6, 1.6, STONE);
  // Die Wohnteile: zwei Geschosse, nicht hinter jedem Fenster brennt Licht
  for (const [i, rows] of [['owdoo', 'oooiw'], ['ooiwoo', 'wdooow'], [], ['owoodo', 'oiiowo'], ['doow', 'oiow']].entries()) rows.forEach((row, k) => windows(b, here, PODS[i]!.u, PODS[i]!.high * (0.40 + 0.25 * k), PODS[i]!.half + 0.05, 2.3, 1.7, row));
  // Schrift auf dem Dach, siehe NAME
  const sign = at(0, h0 + 2.3, v0 * 0.5); for (const x of [-12, -4, 4, 12]) b.beam(at(x, h0 - 0.4, v0 * 0.5 - 0.5), at(x, h0 + 3.4, v0 * 0.5 - 0.5), right, 0.5, 0.5, STEEL); b.beam(sign.clone().addScaledVector(here.ahead, -NAME.wide / 2 - 0.5).addScaledVector(right, -0.25), sign.clone().addScaledVector(here.ahead, NAME.wide / 2 + 0.5).addScaledVector(right, -0.25), UP, NAME.high + 0.7, 0.4, DARK);
  mast(b, here, 27, -13); radome(b, here, -118, -4); crawler(b, here, 34, 30);
  // Zeichentafel an der Ecke der Halle, dem Feld entgegen, von zwei Armen gehalten
  const pos = at(-HALL.long / 2 - 0.6, 7.8, v0 + 4.4); b.beam(pos.clone().setY(pos.y - 10), pos.clone().setY(pos.y + 10), right, BLADE.wide + 0.9, 0.7, DARK); for (const y of [6, 14.5]) b.beam(at(-HALL.long / 2 + 0.2, y, v0 * 0.5), at(-HALL.long / 2 - 0.2, y, v0 + 3), UP, 0.8, 0.8, STEEL);
  return { pos, out: here.ahead.clone().negate(), kind: 3, ink: INK.ice };
}

/** Ort und Blickrichtung der Schrift. */
export function signAt(track: Track, land: Ground): { pos: Vector3; out: Vector3 } {
  const { at, right } = site(track, land); return { pos: at(0, HALL.high + 2.3, HALL.half * 0.5 + 0.02), out: right };
}
