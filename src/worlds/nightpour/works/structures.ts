import { Vector3 } from 'three';
import type { Track } from '../../../track/track';
import { arch, rib } from '../../shared/arch';
import { outline, Skin, type Body, type Look } from '../../shared/body';
import { seeded } from '../../shared/noise';
import type { Sign } from '../../shared/sign';
import type { Ground } from '../../shared/sunmap';

/** Dunkler Stahl, Verkleidung in Schiefer wie an den Türmen der ersten Strecke, Beton, Weißlicht und was der flüssige Stahl anstrahlt. */
export const STEEL: Look = { skin: Skin.Stone, color: [0.094, 0.097, 0.122], pane: 7, floor: 7 };
export const PLATE: Look = { skin: Skin.Stone, color: [0.150, 0.152, 0.186], pane: 19, floor: 13 };
export const STONE: Look = { skin: Skin.Stone, color: [0.205, 0.202, 0.225], pane: 6, floor: 6 };
export const DARK: Look = { skin: Skin.Stone, color: [0.014, 0.014, 0.022], pane: 60, floor: 60 };
const WHITE: Look = { skin: Skin.Light, color: [0.36, 0.41, 0.46] };
const light = (r: number, g: number, b: number): Look => ({ skin: Skin.Light, color: [r, g, b] });
/** Röhren und Dachkanten im Türkis der Bande, Bernstein für Wegweiser, und das gedämpfte Licht hinter den Fensterbändern. */
export const CYAN = light(0.10, 0.70, 0.78); export const AMBER = light(1.0, 0.44, 0.05); const DIM = light(0.180, 0.215, 0.250); const WARM = light(0.300, 0.240, 0.150);
const POUR = light(0.62, 0.125, 0.028);
/** Rückwand der Rinne unter dem Stahl, nur schwach angestrahlt. */
const SCORCHED = light(0.030, 0.0072, 0.0040);
const CHERRY = [0.050, 0.0036, 0.0022] as const;
/** Glüht nur, solange der Turm heizt: Diese Oberfläche liest `uHeat`, siehe hull.ts. */
const HOT: Look = { skin: Skin.Gold, color: [0.120, 0.110, 0.125], pane: 11, floor: 5 };
export const UP = new Vector3(0, 1, 0);
export const SIGN = { wide: 34, high: 2.9, up: 27.4, out: 4.45, ground: [0.010, 0.009, 0.010], ink: [1.30, 2.10, 2.25] } as const satisfies Sign;

/** Ein Bau um (x, z), um `spin` gedreht: Punkt aus Metern längs, hoch und quer. */
export const place = (land: Ground, x: number, z: number, spin: number, sink = 4): ((u: number, y: number, v: number) => Vector3) => { const y0 = land.height(x, z) - sink; const c = Math.cos(spin); const s = Math.sin(spin); return (u, y, v) => new Vector3(x + u * c - v * s, y0 + y, z + u * s + v * c); };
type Spot = ReturnType<typeof place>;
export const box = (at: Spot, y: number, p: number, q: number): Vector3[] => [[p, q], [p, -q], [-p, -q], [-p, q]].map(([u, v]) => at(u!, y, v!));
const round = (at: Spot, y: number, r: number, n: number, u = 0, v = 0): Vector3[] => outline(0, 0, 0, n, 0, (a) => [Math.cos(a) * r, Math.sin(a) * r]).map((p) => at(u + p.x, y, v + p.z));

/** Vier Beine mit Kreuzen, nach oben schmaler: das Gerüst eines Schachtturms. */
function frame(b: Body, at: Spot, top: number, r0: number, r1: number, n: number, thick = 1): void {
  const half = (t: number): number => r0 + (r1 - r0) * t; const along = at(1, 0, 0).sub(at(0, 0, 0));
  for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) b.beam(at(u * r0, 0, v * r0), at(u * r1, top, v * r1), along, 4.4 * thick, 4.4 * thick, STEEL, 3.2 * thick, 3.2 * thick);
  for (let i = 0; i < n; i++) {
    const [y, q] = [(i / n) * top, ((i + 1) / n) * top]; const [a, d] = [half(i / n), half((i + 1) / n)];
    for (const [u, v, p, w] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]] as const) { b.beam(at(u * d, q, v * d), at(p * d, q, w * d), UP, 2.6 * thick, 1.6, STEEL); if ((i + u + v) % 2 === 0) b.beam(at(u * a, y, v * a), at(p * d, q, w * d), UP, 1.8 * thick, 1.8 * thick, STEEL); else b.beam(at(p * a, y, w * a), at(u * d, q, v * d), UP, 1.8 * thick, 1.8 * thick, STEEL); }
  }
}

/** Hauptturm: breiter Kopf und ein langes schräges Förderband. Der höchste Bau, von fast überall zu sehen. */
export const MAIN = { x: 2030, z: -640, high: 345, spin: 2.1, belt: 300 } as const;
function mainTower(b: Body, land: Ground): void {
  const { x, z, high, spin, belt } = MAIN; const at = place(land, x, z, spin); const top = high * 0.80; frame(b, at, top, 43, 29, 7, 1.4);
  b.skin([[0, 17], [0.16, 17], [0.30, 27], [0.62, 24], [0.86, 14], [1, 14]].map(([t, r]) => round(at, top * t!, r!, 10)), PLATE, { smooth: false });
  b.skin([box(at, top - 4, 34, 34), box(at, top + 9, 46, 46), box(at, high - 12, 46, 46), box(at, high, 34, 34)], PLATE, { smooth: false }); b.beam(at(0, high - 1, 0), at(0, high + 46, 0), at(1, 0, 0).sub(at(0, 0, 0)), 4, 4, STEEL, 1, 1);
  // Um den Kopf läuft ein Gurt, darüber ein Fensterband, oben eine türkise Kante
  b.skin([box(at, top + 13, 47.5, 47.5), box(at, top + 18, 47.5, 47.5)], DARK, { smooth: false }); for (const [y, h, look, a, c] of [[top + 27, 3.4, WHITE, -38, 12], [top + 27, 3.4, DIM, 18, 38], [high - 13.2, 2.2, CYAN, -46, 46]] as const) for (const [p, q] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const e = 46.4; b.beam(at(p * e + q * a, y, q * e + p * a), at(p * e + q * c, y, q * e + p * c), UP, h, 0.8, look); }
  const low = at(-belt, 0, 0); low.y = land.height(low.x, low.z) + 9; const up = at(-30, top + 4, 0); b.beam(low, up, UP, 8, 11, PLATE);
  for (const t of [0.3, 0.62]) { const p = low.clone().lerp(up, t); const y = land.height(p.x, p.z) - 3; for (const k of [-1, 1]) b.beam(at(0, 0, k * 13).sub(at(0, 0, 0)).add(new Vector3(p.x, y, p.z)), p, UP, 2.8, 2.8, STEEL); }
  const foot = place(land, low.x, low.z, spin); b.skin([box(foot, 0, 24, 18), box(foot, 24, 24, 18)], PLATE, { smooth: false });
}

/** Der Turm, der die Kurve heizt: schlank, dicht an der Innenbande. Sein Schacht glüht, vom Kopf fällt ein dickes Rohr zurück zum Boden. */
export const FURNACE = { x: 2992, z: -1693, high: 262, spin: 0.9 } as const;
function furnace(b: Body, land: Ground): void {
  const { x, z, high, spin } = FURNACE; const at = place(land, x, z, spin); const top = high * 0.84; frame(b, at, top, 25, 19, 6);
  b.skin([[0, 13], [0.18, 13], [0.32, 17], [0.66, 15], [0.9, 9], [1, 9]].map(([t, r]) => round(at, top * t!, r!, 10)), HOT, { smooth: false });
  b.skin([box(at, top - 2, 21, 21), box(at, top + 5, 24, 24), box(at, high - 14, 24, 24), box(at, high - 8, 15, 15)], PLATE, { smooth: false });
  for (const [u, v] of [[-8, -8], [8, -8], [8, 8], [-8, 8]] as const) b.pipe([at(u, high - 12, v), at(u, high + 14, v), at(u * 0.2, high + 26, v * 0.2)], () => 2.6, PLATE, 8);
  b.pipe([at(0, high + 26, 0), at(-30, high + 12, 0), at(-46, high - 60, 0), at(-46, 30, 0)], () => 4.2, PLATE, 8); b.skin([round(at, 0, 13, 12, -46), round(at, 30, 13, 12, -46), round(at, 46, 5, 12, -46)], PLATE, { smooth: false });
}

/** Drei Winderhitzer: hohe Zylinder mit Kuppel, oben durch ein Rohr verbunden. */
function stoves(b: Body, land: Ground, x: number, z: number, spin: number, high: number, r: number): void {
  const at = place(land, x, z, spin); const gap = r * 2.7;
  for (const k of [-1, 0, 1]) b.skin([[0, 1], [0.84, 1], [0.92, 0.86], [0.975, 0.55], [1, 0.12]].map(([t, q]) => round(at, high * t!, r * q!, 12, k * gap)), PLATE, { smooth: false });
  for (const k of [-1, 0, 1]) for (const y of [0.26, 0.62]) b.skin([round(at, high * y, r * 1.05, 12, k * gap), round(at, high * (y + 0.035), r * 1.05, 12, k * gap)], DARK, { smooth: false });
  b.pipe([at(-gap, high * 0.985, 0), at(-gap, high * 1.09, 0), at(gap, high * 1.09, 0), at(gap, high * 0.985, 0)], () => r * 0.16, STEEL, 8); b.pipe([at(-gap * 1.5, high * 0.12, r * 1.2), at(gap * 1.5, high * 0.12, r * 1.2)], () => r * 0.24, STEEL, 8);
}

export const HOLDER = { x: 2390, z: -1010, r: 88, high: 118, posts: 14 } as const;
/** Gasometer: flacher Zylinder in einem Kranz aus Führungssäulen. */
function gasholder(b: Body, land: Ground): void {
  const { x, z, r, high, posts: n } = HOLDER;
  const at = place(land, x, z, 0, 6); b.skin([round(at, 0, r, 28), round(at, high * 0.62, r, 28), round(at, high * 0.70, r * 0.55, 28)], PLATE, { smooth: false });
  const p = (i: number, y: number): Vector3 => { const a = (i / n) * Math.PI * 2; return at(Math.cos(a) * (r + 5), y, Math.sin(a) * (r + 5)); };
  for (let i = 0; i < n; i++) { b.beam(p(i, 0), p(i, high), UP, 2.4, 2.4, STEEL); for (const y of [0.55, 1]) b.beam(p(i, high * y), p(i + 1, high * y), UP, 2.2, 1.6, STEEL); }
}

/** Lange Halle mit Sägedach auf dunklem Sockel, unter dem Dach ein Gurt. Dazwischen lange Fensterbänder, jedes anders lang, manche dunkel. `slots` weiße Schlitze auf beiden Längsseiten. */
function hall(b: Body, land: Ground, x: number, z: number, long: number, wide: number, high: number, spin: number, slots = 0, look = STEEL, bands = !slots): void {
  const at = place(land, x, z, spin, 5); b.skin([box(at, 0, long / 2, wide / 2), box(at, high, long / 2, wide / 2)], look, { smooth: false });
  b.skin([box(at, 0, long / 2 + 1.2, wide / 2 + 1.2), box(at, high * 0.15, long / 2 + 1.2, wide / 2 + 1.2)], DARK, { smooth: false }); b.skin([box(at, high * 0.80, long / 2 + 1, wide / 2 + 1), box(at, high * 0.86, long / 2 + 1, wide / 2 + 1)], DARK, { smooth: false });
  const rnd = seeded(Math.round(Math.abs(x * 3 + z))); if (bands) for (const side of [-1, 1]) for (let u = -long / 2 + 14; u < long / 2 - 30;) { const e = Math.min(u + 18 + rnd() * 74, long / 2 - 12); const lit = rnd(); if (lit > 0.35) b.beam(at(u, high * 0.70, side * (wide / 2 + 0.3)), at(e, high * 0.70, side * (wide / 2 + 0.3)), UP, 3.2, 0.8, lit > 0.82 ? WHITE : DIM); u = e + 9 + rnd() * 30; }
  const n = Math.round(long / 46); for (let i = 0; i < n; i++) { const u = -long / 2 + ((i + 0.5) * long) / n; b.beam(at(u - 9, high + 7, -wide / 2), at(u - 9, high + 7, wide / 2), UP, 16, 5, look); }
  for (let i = 0; i < slots; i++) for (const side of [-1, 1]) { const u = (i - (slots - 1) / 2) * long * 0.27; b.beam(at(u, high * 0.22, side * (wide / 2 + 0.4)), at(u, high * 0.86, side * (wide / 2 + 0.4)), at(1, 0, 0).sub(at(0, 0, 0)), 5.5, 1, WHITE); }
}

/** Montagehalle an der letzten Kurve, hier bekommen die Bögen ihre Röhren. Die Nachtschicht arbeitet: drei Reihen Fenster zur Bahn hin, in Gruppen erleuchtet, warm und eisweiß gemischt wie in der Stadt. */
function assembly(b: Body, land: Ground): void {
  const [x, z, long, wide, high, spin] = [-1185, -150, 500, 96, 88, -0.62] as const; hall(b, land, x, z, long, wide, high, spin, 0, PLATE, false); const at = place(land, x, z, spin, 5); const rnd = seeded(41); const step = 10.4; const n = Math.floor((long - 30) / step);
  for (const y of [0.30, 0.45, 0.60]) for (let i = 0; i < n;) { const run = 1 + Math.floor(rnd() * 6); const q = rnd(); if (q > 0.36) for (let k = i; k < Math.min(n, i + run); k++) { const u = (k - (n - 1) / 2) * step; b.beam(at(u - 3.6, high * y, wide / 2 + 0.3), at(u + 3.6, high * y, wide / 2 + 0.3), UP, 5.4, 0.8, q > 0.62 ? WARM : q > 0.5 ? WHITE : DIM); } i += run + 1; }
}

/** Ein Lichtbogen, wie er in Saltglass über der Fahrbahn steht, noch ohne Röhren und glühend, auf zwei Sockeln, quer zur z-Achse. */
function casting(b: Body, land: Ground, x: number, z: number, color: Look['color']): void {
  const y = land.height(x, z); rib(b, { pos: new Vector3(x, y + 4, z), tangent: new Vector3(0, 0, 1), width: 62 }, land, { skin: Skin.Cast, color });
  for (const k of [-1, 1]) b.beam(new Vector3(x + k * 46, y - 3, z), new Vector3(x + k * 46, y + 6, z), UP, 14, 14, STONE);
}

/** Kühlreihe: Frisch gegossene Bögen verlöschen einer nach dem anderen, vom Gießen weg immer dunkler. */
function coolingRow(b: Body, land: Ground): void {
  const n = 9; const shades = [[0.250, 0.0300, 0.0075], [0.130, 0.0100, 0.0040], [0.045, 0.0036, 0.0022], [0.0060, 0.0022, 0.0020]] as const;
  for (let i = 0; i < n; i++) { const q = (i / (n - 1)) * 3; const k = Math.min(2, Math.floor(q)); const c = shades[k]!.map((v, j) => v + (shades[k + 1]![j]! - v) * (q - k)); casting(b, land, 2130 - i * 165, 1345, [c[0]!, c[1]!, c[2]!]); }
  hall(b, land, 2440, 1520, 380, 170, 105, 0, 0, PLATE);
}

/** Das Abstichhaus am Ende der Gießrinne. Von hier gehen die Pfannen zur Halle. */
export const TAP = { x: 3300, z: 420, spin: 0.1, deep: 40 } as const;
/** Alle Bauten des Werks. */
export function works(b: Body, land: Ground): void {
  mainTower(b, land); furnace(b, land); stoves(b, land, 1650, -240, 0.95, 150, 24); stoves(b, land, -1120, 940, 1.45, 235, 40); gasholder(b, land);
  hall(b, land, 1500, 330, 460, 120, 78, 0.10, 3, PLATE);
  // Hinter dieser dunklen Zeile steht die offene Gießhalle, von ihr sieht man nur den Schein im Dampf. Zwei schlanke Kamine überragen sie
  hall(b, land, 3790, -760, 760, 150, 120, Math.PI / 2 + 0.05); hall(b, land, 3860, 220, 900, 150, 96, Math.PI / 2 - 0.08); hall(b, land, 3960, -330, 420, 90, 150, Math.PI / 2);
  for (const [x, z, h] of [[3930, -30, 290], [3985, 60, 255]] as const) { const at = place(land, x, z, 0); b.skin([round(at, 0, 11, 12), round(at, h * 0.7, 7.5, 12), round(at, h, 7, 12)], STEEL); }
  hall(b, land, 1500, 2350, 1300, 140, 92, 0.05); hall(b, land, -1900, 720, 900, 130, 88, Math.PI / 2 + 0.1); hall(b, land, 3050, -2850, 900, 140, 96, 0.5);
  coolingRow(b, land); assembly(b, land);
  // Gießrinne: aufgeständert, von einem Abstichhaus zum nächsten. Man sieht nur die Rückwand, oben hell, nach unten verrußt
  { const [a, c] = [new Vector3(3440, 60, -1050), new Vector3(TAP.x, 60, TAP.z)]; const side = c.clone().sub(a).cross(UP).normalize().multiplyScalar(-1); const wall = (y: number, d: number, high: number, look: Look): void => { const o = side.clone().multiplyScalar(d).add(new Vector3(0, y, 0)); b.beam(a.clone().add(o), c.clone().add(o), UP, high, 1.4, look); };
    b.beam(a, c, UP, 7, 17, STEEL); wall(5, -7.5, 5, STEEL); wall(9, 7.6, 13, PLATE); wall(12.4, 6.6, 2.2, POUR); wall(8.6, 6.6, 5.2, SCORCHED); wall(16.6, 7.6, 2, STEEL);
    for (let i = 0; i <= 14; i++) { const p = a.clone().lerp(c, i / 14); b.beam(new Vector3(p.x, land.height(p.x, p.z) - 3, p.z), p, UP, 6, 9, STONE); }
    for (const p of [a, c]) { const at = place(land, p.x, p.z, TAP.spin); b.skin([box(at, 0, 34, TAP.deep), box(at, 74, 34, TAP.deep), box(at, 88, 20, TAP.deep)], PLATE, { smooth: false }); } }
  // Ein fertiger Bogen, noch dunkelrot, unter seinem Portalkran
  { const [x, z] = [760, 440]; const y = land.height(x, z); casting(b, land, x, z, CHERRY);
    for (const k of [-1, 1]) { b.beam(new Vector3(x + k * 22, y + 43, z), new Vector3(x + k * 22, y + 70, z), UP, 1, 1, STEEL); for (const v of [-10, 10]) b.beam(new Vector3(x + k * 62, y - 3, z + v), new Vector3(x + k * 58, y + 70, z + v * 0.4), UP, 4, 4, STEEL); }
    b.beam(new Vector3(x - 74, y + 73, z), new Vector3(x + 74, y + 73, z), UP, 8, 9, STEEL); }
  // Flutlichter auf wenigen Masten im Gleisfeld
  for (const [x, z] of [[420, 330], [980, 640], [-120, 470], [2050, 470]] as const) { const y = land.height(x, z); b.beam(new Vector3(x, y - 2, z), new Vector3(x, y + 46, z), UP, 1.6, 1.6, STEEL); b.beam(new Vector3(x - 7, y + 47, z), new Vector3(x + 7, y + 47, z), UP, 2.2, 1.4, WHITE); }
}

/** Höhe der Heißwindleitung über der Fahrbahn, hoch genug, dass man darunter hindurch in die Kurve sieht. */
const MAINS = 17;
/** Bogenlänge und Unterkante des Portals, an dem steht, wie breit die Hitze ist. */
export const PORTAL = { ahead: 110, low: 17, high: 9 } as const;

/** Portal vor der heißen Kurve und die Leitung, die ihr innen folgt. Von ihr kommt die Hitze, der Turm speist sie. */
export function mains(b: Body, track: Track, land: Ground): void {
  const hot = track.zones.find((z) => z.kind === 'heat')!; const p = new Vector3(); const start = hot.s0 - PORTAL.ahead;
  const f = track.frameAt(start); const w = f.width / 2 + 7; const at = (x: number, y: number, z = 0): Vector3 => f.pos.clone().addScaledVector(f.right, x).addScaledVector(UP, y).addScaledVector(f.tangent, z); const { low, high } = PORTAL;
  for (const side of [-1, 1]) { const foot = at(side * w, 0); foot.y = land.height(foot.x, foot.z) - 3; b.beam(foot, at(side * w, low + high + 3), f.tangent, 4.2, 4.2, PLATE); }
  for (const y of [low - 1.2, low + high + 1.2]) b.beam(at(-w, y, 1.4), at(w, y, 1.4), UP, 2.2, 3.4, PLATE); b.beam(at(-w, low + high / 2, 1.6), at(w, low + high / 2, 1.6), UP, high + 1, 0.8, STEEL);
  const line: Vector3[] = [at(w, low + high / 2)]; for (let s = start + 40; s <= hot.s1; s += 30) { const g = track.frameAt(s); line.push(g.pos.clone().addScaledVector(p.copy(g.right).setY(0).normalize(), g.width / 2 + 11).setY(g.pos.y + MAINS)); }
  b.pipe(line, () => 3.1, HOT, 8);
  for (let i = 2; i < line.length; i += 3) { const q = line[i]!; const y = land.height(q.x, q.z) - 3; b.beam(new Vector3(q.x, y, q.z), new Vector3(q.x, q.y - 2.6, q.z), UP, 2.6, 2.6, STEEL); b.beam(new Vector3(q.x, q.y - 3.4, q.z), new Vector3(q.x, q.y - 2.2, q.z), new Vector3(1, 0, 0), 6, 6, STEEL); }
  // Abzweig zum Turm, und am Ende hinunter zum Boden
  const near = line.reduce((a, q) => (Math.hypot(q.x - FURNACE.x, q.z - FURNACE.z) < Math.hypot(a.x - FURNACE.x, a.z - FURNACE.z) ? q : a)); b.pipe([near, new Vector3(FURNACE.x, near.y + 4, FURNACE.z)], () => 3.6, HOT, 8);
  const end = line.at(-1)!; b.pipe([end, end.clone().add(new Vector3(-14, -3, 0)), new Vector3(end.x - 18, land.height(end.x, end.z) - 2, end.z)], () => 3.1, HOT, 8);
}

/** Bogenlänge des fertigen Lichtbogens über der Startgeraden, er steht dort wie in Saltglass. */
export const FINISHED = 480;
export const finished = (b: Body, track: Track, land: Ground): void => arch(b, track.frameAt(FINISHED), land, { steel: STEEL, tube: CYAN, tick: AMBER });

/** Starttor: ein schwerer Portalkran, an dem Ampel und Schild hängen. */
export function gate(b: Body, track: Track, land: Ground): void {
  const f = track.frameAt(0); const w = f.width / 2 + 9; const at = (x: number, y: number, z = 0): Vector3 => f.pos.clone().addScaledVector(f.right, x).addScaledVector(UP, y).addScaledVector(f.tangent, z - 1.6);
  for (const side of [-1, 1]) for (const k of [-1, 1]) { const foot = at(side * (w + 6), 0, k * 12); foot.y = land.height(foot.x, foot.z) - 3; b.beam(foot, at(side * w, 29, k * 3), f.tangent, 4.4, 4.4, PLATE, 3, 3); }
  b.beam(at(-w - 5, 32.6), at(w + 5, 32.6), f.tangent, 8, 9, PLATE); b.beam(at(-SIGN.wide / 2 - 0.7, SIGN.up, -2.45), at(SIGN.wide / 2 + 0.7, SIGN.up, -2.45), f.tangent, 0.7, SIGN.high + 0.9, STEEL);
  for (const x of [-15, 15]) b.beam(at(x, 28, -2.2), at(x, 30, -2.2), f.tangent, 1, 1, STEEL); b.beam(at(-w + 2, 28, 1.5), at(w - 2, 28, 1.5), f.tangent, 2.2, 0.4, WHITE);
}
