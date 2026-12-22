import { Vector3 } from 'three';
import { L, TILE, type LayerId } from './atlas';
import { GROUND, chamfer, polygon, rect, rounded, type Batch, type Style } from './batch';
import { DARK, N, type District, type RGB } from './palette';

/** Bautypen der Stadt. Jeder hat eine eigene große Form, die man im Vorbeiflug in einer halben Sekunde erkennt. */
export const TYPE_NAMES = ['Rundbau', 'Stufenblock', 'Kristall', 'Kiel', 'Kopfbau', 'Zwillinge', 'Torhaus', 'Terrassen', 'Skelett', 'Lichtschlitz'] as const;
export type TypeName = (typeof TYPE_NAMES)[number];

type Rng = () => number;
type Outline = readonly (readonly [number, number])[];

/** Baukörper eines Turms im eigenen System: Grundriss, Höhen und Streckung je Höhe. */
export interface Body {
  poly: Outline; y0: number; y1: number; scale?: (y: number) => number;
  /** Anteil des Umrisses, der sicher Wand ist und in dem ein Steg enden darf. */
  core?: number;
  /** Offenes Tragwerk: braucht Platz, trägt aber weder Schild noch Steg. */
  open?: boolean;
}
/** Ebene Dachfläche in der Mitte (cx, cz) des obersten Baukörpers, nutzbar bis hx und hz. */
export interface Roof { y: number; cx: number; cz: number; hx: number; hz: number }

/** Was eine Bauform zum Bauen braucht. Lokales -z zeigt zur Straße, x läuft mit der Strecke. */
export interface Draft {
  b: Batch;
  hx: number; hz: number; top: number;
  /** Höhe der nächsten Fahrbahn. */
  road: number;
  r: Rng;
  variant: number;
  /** Gestufter Block: Breite einer Fuge als Anteil der Länge. Er besteht dann aus zwei verschieden hohen Scheiben vor einer gemeinsamen Rückwand. */
  slot?: number | undefined;
  /** Nah an der Strecke: volle Einzelheiten. Sonst nur die große Form. */
  near: boolean;
  /** Hauptfassade und eine zweite in derselben Körperfarbe. */
  main: Style; second: Style;
  /** Farbe von Platten, Gesimsen und Tragwerk. */
  trim: RGB;
  /** Farbe der Lichtkanten. */
  glow: RGB;
  u0: number;
  /** Teile, die nur aus der Nähe zu sehen sind. */
  fine: (build: (f: Batch) => void) => void;
}
export interface Shape { bodies: Body[]; roof: Roof }

export const ROOF: Style = { layer: L.Tech, body: DARK.slate, a: N.amber, ai: 0.5 };
/** Meter je Kachel: die Büros haben höhere Geschosse. */
export const tileOf = (s: Style): number => (s.layer === L.Office ? 40 : TILE);
const light = (color: RGB, power: number): Style => ({ layer: L.Glow, a: color, ai: power * 0.72 });
const P = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** Höhenreihen: genug Stützpunkte für Dunst und Straßenlicht, sonst so wenige wie möglich. */
export function rows(y0: number, y1: number): number[] {
  return [y0, ...[-95, 40, 250].filter((y) => y > y0 + 12 && y < y1 - 12), y1];
}
const move = (poly: Outline, k: number, cx = 0, cz = 0): [number, number][] => poly.map(([x, z]) => [x * k + cx, z * k + cz]);

/** Senkrechter Baukörper mit Fassade, trägt sich als Wand ein. */
function block(t: Draft, out: Body[], st: Style, poly: Outline, y0: number, y1: number, o: { cap?: boolean; core?: number; u?: number } = {}): void {
  t.b.style(st).prism(poly, rows(y0, y1), { u0: t.u0 + (o.u ?? 0), capStyle: ROOF, tile: tileOf(st), cap: o.cap ?? true });
  out.push({ poly, y0, y1, ...(o.core ? { core: o.core } : {}) });
}
/** Platte oder Gurt um einen Grundriss. */
function plate(t: Draft, poly: Outline, y0: number, y1: number, floor = true): void {
  t.b.style({ layer: L.Girder, body: t.trim }).prism(poly, [y0, y1], { floor, cap: y1 < t.road + 40, stretch: true, capStyle: { layer: L.Tech, body: DARK.concrete } });
}
/** Leuchtende Kante um einen Grundriss. */
function rim(t: Draft, poly: Outline, y0: number, y1: number, c: RGB, power: number): void { t.b.style(light(c, power)).prism(poly, [y0, y1], { cap: false, stretch: true }); }

/** Rund, aber nie zweimal derselbe: Gesimsbau, Lamellentrommel oder gestapelte Trommeln. */
function round(t: Draft): Shape {
  const { hx, hz, top, road } = t; const bodies: Body[] = [];
  if (t.variant === 0) {
    // Gesimsbau: weiche Ecken, umlaufende Brüstungen, zurückgesetztes Dachgeschoss
    const p = (q: number, n = 3): [number, number][] => rounded(hx * q, hz * q, Math.min(hx, hz) * 0.62 * q, n);
    const y1 = Math.max(road + 12, top - 16 - 16 * t.r());
    block(t, bodies, t.main, p(1), GROUND, y1, { core: 0.8 }); block(t, bodies, t.second, p(0.72), y1, top, { core: 0.8 });
    for (let y = Math.ceil((road - 22) / 10) * 10; y < Math.min(y1 - 3, road + 62); y += 10) t.fine((f) => f.style({ layer: L.Girder, body: t.trim }).prism(p(1.06, 2), [y - 0.6, y + 1.7], { floor: y > road - 6, cap: y < road + 14, stretch: true, capStyle: { layer: L.Tech, body: DARK.concrete } }));
    return { bodies, roof: { y: top, cx: 0, cz: 0, hx: hx * 0.55, hz: hz * 0.55 } };
  }
  if (t.variant === 1) {
    // Lamellentrommel: Kreis mit wenigen breiten Gurten und kegeliger Krone
    const R = Math.min(hx, hz); const cz = R - hz; const p = move(polygon(t.near ? 16 : 10, R), 1, 0, cz); const y1 = Math.max(road + 20, top - 24);
    block(t, bodies, t.main, p, GROUND, y1, { cap: false, core: 0.68 });
    const cone = (y: number): number => 1 - 0.6 * ((y - y1) / (top - y1));
    t.b.style(t.second).prism(p, [y1, top], { shape: (y) => { const k = cone(y); return [k, k, 0, cz * (1 - k)]; }, u0: t.u0, capStyle: ROOF });
    bodies.push({ poly: move(polygon(8, R), 0.68, 0, cz), y0: y1, y1: top, open: true });
    const belt = move(polygon(t.near ? 16 : 10, R), 1.08, 0, cz);
    for (let y = road - 24; y < y1 - 20; y += 44) plate(t, belt, y, y + 4.5);
    plate(t, belt, y1 - 3, y1); rim(t, move(polygon(t.near ? 16 : 10, R), 1.03, 0, cz), y1, y1 + 1.4, t.glow, 1.8);
    return { bodies, roof: { y: top, cx: 0, cz, hx: R * 0.26, hz: R * 0.26 } };
  }
  // Gestapelte Trommeln: drei Ovale, jedes kleiner und versetzt, mit weiter Deckplatte
  const dir = t.r() < 0.5 ? -1 : 1; const base = polygon(t.near ? 14 : 9, hx, hz); let y = GROUND; let roof: Roof = { y: top, cx: 0, cz: 0, hx: 5, hz: 5 };
  [[0.94, 0.36, 0], [0.74, 0.72, 0.16], [0.52, 1, 0.34]].forEach(([k, q, o], i) => {
    const y1 = road + (top - road) * q!; const cx = dir * hx * o!; const p = move(base, k!, cx, 0);
    block(t, bodies, i === 1 ? t.second : t.main, p, y, y1, { core: 0.66 }); plate(t, move(base, k! * 1.07, cx, 0), y1, y1 + 2.4);
    if (i < 2) rim(t, move(base, k! * 1.03, cx, 0), y1 - 1.3, y1, N.warm, 1.2);
    roof = { y: y1, cx, cz: 0, hx: hx * k! * 0.6, hz: hz * k! * 0.6 }; y = y1;
  });
  return { bodies, roof };
}

/** Gestufter Block: Stufen mittig zurückgesetzt oder als Treppe zu einer Seite. */
function steps(t: Draft): Shape {
  const { hx, hz, top, road, r } = t; const bodies: Body[] = []; const rise = top - road; let y = GROUND; let roof: Roof = { y: top, cx: 0, cz: 0, hx, hz };
  const cuts = rise > 150 ? [0.28, 0.6, 1] : rise > 80 ? [0.42, 1] : [0.6, 1]; const dir = r() < 0.5 ? -1 : 1;
  if (t.slot) {
    const w = (hx * (1 - t.slot)) / 2; const low = road + rise * 0.74;
    block(t, bodies, t.main, rect(w, hz, dir * (hx - w), 0), GROUND, top); block(t, bodies, t.main, rect(w, hz, -dir * (hx - w), 0), GROUND, low, { u: 0.5 }); block(t, bodies, t.second, rect(hx * t.slot, hz * 0.5, 0, hz * 0.5), GROUND, low - 8);
    return { bodies, roof: { y: top, cx: dir * (hx - w), cz: 0, hx: w * 0.9, hz: hz * 0.94 } };
  }
  cuts.forEach((q, i) => {
    const y1 = road + rise * q; const k = t.variant ? 1 - (0.78 * i) / cuts.length : 1 - (0.52 * i) / cuts.length; const ax = hx * k; const az = hz * (1 - (0.36 * i) / cuts.length);
    const poly = t.variant ? rect(ax, az, dir * (hx - ax), 0) : i === 0 ? chamfer(ax, az, Math.min(ax, az) * 0.3) : rect(ax, az);
    block(t, bodies, i % 2 ? t.second : t.main, poly, y, y1); const c = t.variant ? dir * (hx - ax) : 0;
    if (i < cuts.length - 1) plate(t, move(poly.map(([a, b]) => [a - c, b] as const), 1.03, c), y1 - 1.8, y1 + 0.8, false);
    const s = i === 0 && !t.variant ? 0.84 : 0.96; roof = { y: y1, cx: c, cz: 0, hx: ax * s, hz: az * s }; y = y1;
  });
  return { bodies, roof };
}

/** Salzkristall: verwachsene Quader verschiedener Höhe, jeder mit hellem Kopfgeschoss. */
function crystal(t: Draft): Shape {
  const { hx, hz, top, road, r } = t; const bodies: Body[] = []; let roof: Roof = { y: top, cx: 0, cz: 0, hx, hz }; const flip = r() < 0.5 ? -1 : 1;
  [[1, 0.6], [0.66, 0.5], [0.36, 0.5], [0.52, 0.44]].slice(0, t.variant ? 4 : 3).forEach(([k, w], i) => {
    const sx = (i & 1 ? 1 : -1) * flip; const sz = i & 2 ? -1 : 1; const ax = hx * w!; const az = hz * w!; const cx = sx * (hx - ax); const cz = sz * (hz - az);
    const y1 = road + (top - road) * k! - 9; const y2 = y1 + 9;
    block(t, bodies, i % 2 ? t.second : t.main, rect(ax, az, cx, cz), GROUND, y1, { u: i * 0.25 });
    block(t, bodies, i % 2 ? t.main : t.second, rect(ax * 0.7, az * 0.7, cx, cz), y1, y2);
    if (i === 0) roof = { y: y2, cx, cz, hx: ax * 0.66, hz: az * 0.66 };
  });
  return { bodies, roof };
}

/** Kiel: scharfe Kante in Fahrtrichtung oder zur Straße, zur Spitze hin schlanker. */
function keel(t: Draft): Shape {
  const { hx, hz, top, road } = t; const bodies: Body[] = [];
  const poly: Outline = t.variant ? [[hx, hz], [hx, -hz * 0.2], [0, -hz], [-hx, -hz * 0.2], [-hx, hz]] : [[hx, 0], [hx * 0.42, -hz], [-hx * 0.42, -hz], [-hx, 0], [-hx * 0.42, hz], [hx * 0.42, hz]];
  const mid = road + (top - road) * 0.45; const ys = [GROUND, road - 40, mid, top]; const k = [0.8, 0.94, 1, 0.56];
  const line = (y: number): number => { let i = 0; while (i < 2 && y > ys[i + 1]!) i++; return k[i]! + (k[i + 1]! - k[i]!) * ((y - ys[i]!) / (ys[i + 1]! - ys[i]!)); };
  t.b.style(t.main).prism(poly, ys, { shape: (y) => { const q = line(y); return [q, q, 0, 0]; }, u0: t.u0, capStyle: ROOF, tile: tileOf(t.main) });
  for (const y of [road + 16, mid]) if (y < top - 30) plate(t, move(poly, line(y) * 1.05), y, y + 3.4);
  rim(t, move(poly, k[3]! * 1.05), top - 2.2, top - 0.6, t.glow, 1.7);
  bodies.push({ poly, y0: GROUND, y1: top, scale: line, core: 0.42 });
  return { bodies, roof: { y: top, cx: 0, cz: t.variant ? hz * 0.15 : 0, hx: hx * k[3]! * 0.4, hz: hz * k[3]! * 0.5 } };
}

/** Kopfbau: schmaler Schaft, darüber ein ausgekragter Kopf mit heller Unterseite. */
function head(t: Draft): Shape {
  const { hx, hz, top, road } = t; const bodies: Body[] = []; const q = 0.6; const y1 = Math.max(road + 24, road + (top - road) * 0.46); const c = 13; const cz = t.variant ? hz * (1 - q) : 0;
  block(t, bodies, t.main, rect(hx * q, hz * q, 0, cz), GROUND, y1, { cap: false });
  const at = (y: number): number => q + (1 - q) * ((y - y1) / c);
  t.b.style({ layer: L.Under, body: DARK.steel, a: N.office, ai: 0.42 }).prism(rect(hx, hz), [y1, y1 + c], { shape: (y) => { const k = at(y); return [k, k, 0, cz * (1 - (y - y1) / c)]; }, cap: false });
  bodies.push({ poly: rect(hx, hz), y0: y1, y1: y1 + c, open: true }); rim(t, rect(hx * 1.01, hz * 1.01), y1 + c - 0.2, y1 + c + 1.2, t.glow, 1.5);
  block(t, bodies, t.second, rect(hx, hz), y1 + c, top);
  return { bodies, roof: { y: top, cx: 0, cz: 0, hx: hx * 0.96, hz: hz * 0.96 } };
}

/** Zwillinge: zwei schmale Scheiben mit Luft dazwischen, durch Stege verbunden. */
function twins(t: Draft): Shape {
  const { hx, hz, top, road, r } = t; const bodies: Body[] = []; const w = 0.34; const s = r() < 0.5 ? -1 : 1; const y1 = road + (top - road) * 0.74;
  const poly = (q: number): [number, number][] => (t.variant ? rect(hx * w, hz, q * hx * (1 - w), 0) : rect(hx, hz * w, 0, q * hz * (1 - w)));
  block(t, bodies, t.main, poly(s), GROUND, top); block(t, bodies, t.main, poly(-s), GROUND, y1, { u: 0.5 });
  for (let y = road + 18; y < y1 - 10; y += 36) {
    t.b.style({ ...t.second, ai: (t.second.ai ?? 1) * 1.3 }).box(0, y, 0, t.variant ? hx * (1 - 2 * w) + 0.5 : hx * 0.42, 3.4, t.variant ? hz * 0.42 : hz * (1 - 2 * w) + 0.5, {});
  }
  const cx = t.variant ? s * hx * (1 - w) : 0; const cz = t.variant ? 0 : s * hz * (1 - w);
  return { bodies, roof: { y: top, cx, cz, hx: t.variant ? hx * w * 0.9 : hx * 0.94, hz: t.variant ? hz * 0.94 : hz * w * 0.9 } };
}

/** Ein Tor ist breiter als tief: wäre es länger, verdeckte es aus der Anfahrt schräg gesehen die eigene Öffnung. */
const gateDepth = (hx: number): number => Math.min(hx, 13);
/** Füße eines Torhauses im eigenen System, als [x, z, halbe Länge, halbe Tiefe]: zwei Scheiben oder vier Ecken. */
export const gateLegs = (wide: number, hz: number, variant: number): [number, number, number, number][] => { const hx = gateDepth(wide); const lz = hz * 0.16; const lx = variant ? hx * 0.19 : hx; return [-1, 1].flatMap((sz) => (variant ? [-1, 1] : [0]).map((sx): [number, number, number, number] => [sx * (hx - lx), sz * (hz - lz), lx, lz])); };
/** Öffnung eines Torhauses: Höhen und halbe Breite quer zur Durchsicht. */
export const gateSpan = (road: number, top: number, hz: number): { y0: number; y1: number; half: number } => ({ y0: road - 14, y1: road + Math.min(54, Math.max(32, (top - road) * 0.46)), half: hz * 0.68 });

/** Torhaus: ein Block auf zwei Scheiben oder vier Füßen. In Fahrtrichtung sieht man durch die Öffnung hindurch. */
function gate(t: Draft): Shape {
  const { hz, top, road } = t; const hx = gateDepth(t.hx); const bodies: Body[] = []; const { y0: yb, y1: yo } = gateSpan(road, top, hz); const four = t.variant === 1;
  const lz = hz * 0.16; const lx = four ? hx * 0.19 : hx; const zi = hz - 2 * lz; const e = Math.min(6, zi * 0.36); const c = 8;
  block(t, bodies, t.main, rect(t.hx, hz), GROUND, yb);
  for (const sz of [-1, 1]) for (const sx of four ? [-1, 1] : [0]) {
    const cx = sx * (hx - lx); const cz = sz * (hz - lz);
    block(t, bodies, t.second, rect(lx, lz, cx, cz), yb, yo, { cap: false });
    // Voute: die Füße weiten sich nach oben in die Öffnung hinein, die Außenkante bleibt
    const kz = (lz + e / 2) / lz; const kx = four ? (lx + e / 2) / lx : 1;
    t.b.style({ layer: L.Wall, body: t.trim }).prism(rect(lx, lz, cx, cz), [yo - c, yo], { shape: (y) => { const q = Math.max(0, (y - yo + c) / c); const X = 1 + (kx - 1) * q; const Z = 1 + (kz - 1) * q; return [X, Z, cx - (sx * e * q) / 2 - cx * X, cz - (sz * e * q) / 2 - cz * Z]; }, cap: false });
  }
  t.b.style({ layer: L.Under, body: DARK.steel, a: N.office, ai: 0.9 }).prism(rect(hx, hz), [yo, yo + 1.4], { floor: true, cap: false });
  // Licht nur am Sturz: der Durchblick selbst soll wirken, nicht sein Rahmen
  t.b.style(light(t.glow, 1.6));
  for (const s of [-1, 1]) { const x = s * (hx + 0.25); t.b.beam(P(x, yo - c, -zi), P(x, yo, e - zi), 0.7, 0.9, 1e6); t.b.beam(P(x, yo - c, zi), P(x, yo, zi - e), 0.7, 0.9, 1e6); t.b.beam(P(x, yo + 0.4, e - zi), P(x, yo + 0.4, zi - e), 0.7, 0.9, 1e6); }
  const step = top - yo > 60 ? yo + (top - yo) * 0.62 : top;
  block(t, bodies, t.main, rect(hx, hz), yo + 1.4, step);
  if (step < top) block(t, bodies, t.second, rect(hx, hz * 0.62), step, top);
  return { bodies, roof: { y: top, cx: 0, cz: 0, hx: hx * 0.95, hz: hz * (step < top ? 0.58 : 0.95) } };
}

/** Terrassenturm: gegeneinander versetzte Decks mit weiten Platten, im Zickzack oder als Wendel. */
function terraces(t: Draft): Shape {
  const { hx, hz, top, road } = t; const bodies: Body[] = []; const y0 = road - 26; block(t, bodies, t.main, rect(hx * 0.94, hz * 0.94), GROUND, y0);
  const n = Math.max(3, Math.min(t.near ? 9 : 4, Math.round((top - y0) / 23))); const h = (top - y0) / n; let roof: Roof = { y: top, cx: 0, cz: 0, hx, hz };
  for (let i = 0; i < n; i++) {
    const k = 0.8 - 0.3 * (i / n) ** 1.3; const a = t.variant ? i * 1.05 : 0; const ox = t.variant ? Math.cos(a) : i & 1 ? 1 : -1; const oz = t.variant ? Math.sin(a) : (i >> 1) & 1 ? 0.6 : -0.6;
    const cx = ox * hx * (0.94 - k); const cz = oz * hz * (0.94 - k); const y = y0 + i * h; const ax = hx * k; const az = hz * k;
    plate(t, rect(ax + hx * 0.06, az + hz * 0.06, cx, cz), y, y + 2.6);
    if (t.near && i % 2 === 0) rim(t, rect(ax + hx * 0.045, az + hz * 0.045, cx, cz), y - 0.9, y, N.warm, 1.5);
    block(t, bodies, i % 3 === 1 ? t.second : t.main, rect(ax, az, cx, cz), y + 2.6, y + h, { cap: true, u: i * 0.19 });
    roof = { y: y + h, cx, cz, hx: ax * 0.95, hz: az * 0.95 };
  }
  return { bodies, roof };
}

/** Tragskelett: dunkler Glaskern, davor ein kräftiges helles Tragwerk aus Kreuzen oder Rauten, das über das Dach hinausragt. */
function skeleton(t: Draft): Shape {
  const { hx, hz, top, road, b } = t; const bodies: Body[] = []; const y0 = road - 34; const k = 0.76; const roofY = top - 13;
  block(t, bodies, t.second, rect(hx, hz), GROUND, y0); block(t, bodies, t.main, rect(hx * k, hz * k), y0, roofY); bodies.push({ poly: rect(hx, hz), y0, y1: top, open: true });
  const X = hx - 1.4; const Z = hz - 1.4; const n = Math.max(2, Math.round((top - y0) / (t.near ? 38 : 84))); const h = (top - y0) / n; const w = 2.7;
  b.style({ layer: L.Wall, body: t.trim });
  const sides: [Vector3, Vector3][] = [[P(-X, 0, -Z), P(X, 0, -Z)], [P(X, 0, -Z), P(X, 0, Z)], [P(-X, 0, Z), P(-X, 0, -Z)], [P(X, 0, Z), P(-X, 0, Z)]];
  const at = ([p, q]: [Vector3, Vector3], u: number, y: number): Vector3 => p.clone().lerp(q, u).setY(y);
  if (t.variant === 0) for (const [x, z] of [[X, Z], [X, -Z], [-X, -Z], [-X, Z]] as const) b.beam(P(x, y0, z), P(x, top, z), 3.4, 3.4, 40);
  for (let i = 0; i < n; i++) {
    const ya = y0 + i * h; const yb = ya + h;
    for (const e of sides) {
      if (t.variant === 0) { b.beam(at(e, 0, ya), at(e, 1, yb), w, w, 40); if (t.near) b.beam(at(e, 1, ya), at(e, 0, yb), w, w, 40); }
      else { const u = i & 1; b.beam(at(e, u ? 0 : 0.5, ya), at(e, u ? 0.5 : 0, yb), w, w, 40); b.beam(at(e, u ? 1 : 0.5, ya), at(e, u ? 0.5 : 1, yb), w, w, 40); }
      if (i === n - 1 || t.variant === 0 || i % 2 === 1) b.beam(at(e, 0, yb - 1.2), at(e, 1, yb - 1.2), w * 0.9, w, 40);
    }
  }
  const ring = rect(hx * k + 0.5, hz * k + 0.5); rim(t, ring, roofY - 1.6, roofY, t.glow, 1.7);
  return { bodies, roof: { y: roofY, cx: 0, cz: 0, hx: hx * k * 0.8, hz: hz * k * 0.8 } };
}

/** Schmaler Lichtschacht zwischen zwei Wänden, 2 m hinter der Fassade: Stücke zwischen Geschossdecken, oben am hellsten oder unten, zum anderen Ende dunkler. */
function shaft(t: Draft, arms: readonly Outline[], decks: readonly Outline[], y0: number, y1: number, up: boolean): void {
  const n = Math.max(2, Math.round((y1 - y0) / (t.near ? 9 : 34))); const h = (y1 - y0) / n;
  for (let i = 0; i < n; i++) {
    const q = (i + 0.5) / n; const y = y0 + i * h; t.b.style(light(t.glow, 0.12 + 1.35 * (up ? q : 1 - q) ** 1.6));
    for (const p of arms) t.b.prism(p, [y + (t.near ? 0.5 : 0), y + h - (t.near ? 0.5 : 0)], { cap: false, stretch: true });
    if (t.near && i) for (const p of decks) t.b.style({ layer: L.Wall, body: t.trim }).prism(p, [y - 0.55, y + 0.55], { floor: true, stretch: true });
  }
}

/** Lichtschlitz: sehr schlank und der Höhe nach geteilt. Im Spalt liegt ein Lichtschacht, der auf einem Sockel über der Fahrbahn beginnt und unter der Dachkante endet. */
function slit(t: Draft): Shape {
  const { hx, hz, top, road, r } = t; const bodies: Body[] = []; const ax = Math.min(hx, 15); const az = Math.min(hz, 14); const oz = az - hz; const g = 0.95; const deep = 2; const dir = r() < 0.5 ? -1 : 1; const high = top - 9; const rise = high - road; const foot = road + 12;
  /** Sockel und Abschluss schließen den Spalt sichtbar mit dem Haus. */
  const close = (p: readonly Outline[], y1: number): void => { for (const q of p) { t.b.style({ layer: L.Wall, body: t.trim }).prism(q, [GROUND, foot], { stretch: true }); t.b.prism(q, [y1, y1 + 2.2], { floor: true, stretch: true }); } };
  if (t.variant === 0) {
    // Kreuzschlitz: vier Kanten verschiedener Höhe um einen Lichtkern
    [1, 0.86, 0.6, 0.74].forEach((q, i) => {
      const sx = (i & 1 ? 1 : -1) * dir; const sz = i & 2 ? -1 : 1; const wx = (ax - g) / 2; const wz = (az - g) / 2;
      block(t, bodies, i % 3 ? t.second : t.main, rect(wx, wz, sx * (g + wx), oz + sz * (g + wz)), GROUND, road + rise * q, { u: i * 0.25 });
    });
    const slot = (d: number): Outline[] => [rect(ax - d, g + 0.05, 0, oz), rect(g + 0.05, az - d, 0, oz)]; const y1 = road + rise * 0.6 - 2.2; close(slot(0.3), y1); shaft(t, slot(deep), slot(0.5), foot, y1, true);
    const w = (ax - g) / 2; return { bodies, roof: { y: high, cx: -dir * (g + w), cz: oz + (az + g) / 2, hx: w * 0.8, hz: ((az - g) / 2) * 0.8 } };
  }
  // Zwei Schalen, der Schlitz zeigt in Fahrtrichtung
  const wz = (az - g) / 2; [1, 0.82].forEach((q, i) => block(t, bodies, i ? t.second : t.main, rect(ax, wz, 0, oz + (i ? -1 : 1) * dir * (g + wz)), GROUND, road + rise * q, { u: i * 0.5 }));
  const slot = (d: number): Outline[] => [rect(ax - d, g + 0.05, 0, oz)]; const y1 = road + rise * 0.82 - 2.2; close(slot(0.3), y1); shaft(t, slot(deep), slot(0.5), foot, y1, false);
  return { bodies, roof: { y: high, cx: 0, cz: oz + dir * (g + wz), hx: ax * 0.9, hz: wz * 0.8 } };
}

interface Type {
  build: (t: Draft) => Shape;
  /** Fassadenlagen je Variante. Die Zahl der Einträge ist die Zahl der Varianten. */
  layers: readonly (readonly LayerId[])[];
  /** Kleinstes Grundstück (halbe Breite, halbe Tiefe) und kleinste Höhe über der Fahrbahn. */
  hx: number; hz: number; rise: number;
  /** Wie gut der Typ als niedriger, mittlerer und hoher Turm wirkt, 0 = am besten. */
  level: readonly [number, number, number];
}
export const TYPES: Record<TypeName, Type> = {
  Rundbau: { build: round, layers: [[L.Office], [L.Fins, L.Block], [L.Ribbon, L.Glass]], hx: 12, hz: 11, rise: 40, level: [10, 0, 6] },
  Stufenblock: { build: steps, layers: [[L.Office, L.Hab, L.Block], [L.Hab, L.Ribbon, L.Office]], hx: 10, hz: 9, rise: 0, level: [0, 0, 8] },
  Kristall: { build: crystal, layers: [[L.Block, L.Hab, L.Module], [L.Module, L.Block, L.Fins]], hx: 14, hz: 12, rise: 40, level: [0, 0, 6] },
  Kiel: { build: keel, layers: [[L.Glass, L.Ribbon, L.Fins], [L.Fins, L.Glass, L.Ribbon]], hx: 13, hz: 12, rise: 60, level: [20, 0, 0] },
  Kopfbau: { build: head, layers: [[L.Office, L.Fins, L.Hab], [L.Hab, L.Office, L.Fins]], hx: 12, hz: 11, rise: 66, level: [20, 0, 4] },
  Zwillinge: { build: twins, layers: [[L.Ribbon, L.Block, L.Hab], [L.Block, L.Ribbon, L.Fins]], hx: 13, hz: 13, rise: 56, level: [14, 0, 0] },
  Torhaus: { build: gate, layers: [[L.Office, L.Hab, L.Ribbon], [L.Ribbon, L.Office, L.Fins]], hx: 14, hz: 15, rise: 64, level: [6, 0, 6] },
  Terrassen: { build: terraces, layers: [[L.Office, L.Ribbon, L.Glass], [L.Ribbon, L.Glass, L.Office]], hx: 13, hz: 12, rise: 44, level: [0, 0, 8] },
  Skelett: { build: skeleton, layers: [[L.Glass, L.Ribbon, L.Block], [L.Ribbon, L.Glass, L.Hab]], hx: 14, hz: 13, rise: 70, level: [18, 0, 0] },
  Lichtschlitz: { build: slit, layers: [[L.Fins, L.Block, L.Hab], [L.Block, L.Fins, L.Hab]], hx: 9, hz: 9, rise: 84, level: [30, 4, 0] },
};

/** Fenster und Leuchten eines Turms in Körperfarbe `body`. */
export function skinOf(d: District, r: Rng, layer: LayerId, body: RGB, power: number): Style {
  const q = r(); const neon = r() < 0.10;
  return { layer, body, a: d.win[q < 0.62 ? 0 : q < 0.86 ? 1 : 2]!, ai: power, b: layer === L.Office ? N.cyan : r() < 0.62 ? d.key : d.second, bi: layer === L.Office ? 0.8 * power : neon ? 1.4 : 0 };
}
