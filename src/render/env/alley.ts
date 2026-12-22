import { Vector3 } from 'three';
import { L, type LayerId } from './atlas';
import { SUPPORT, type Style } from './batch';
import { City, flatSide, local, solid, v3 } from './kit';
import { DARK, N, type District, type RGB } from './palette';
import { seedOf, type House } from './plan';
import { deck } from './roadside';
import { ALLEY, curve, even } from './roads';
import { blade, front, tower } from './towers';
import type { Body, TypeName } from './types';

/**
 * Die Gasse: eine Straßenschlucht, in der die Strecke quer an der Häuserreihe A hängt. Für den Fahrer liegt die Straße links in der Tiefe,
 * der Himmel rechts, die Reihe B über seinem Kopf. Wo B eine Lücke hat, kragen die Häuser A oben aus: so bleibt überall mindestens `ALLEY.wide` frei.
 */

interface Lot {
  side: 'A' | 'B'; s0: number; s1: number; deep: number; top: number; type: TypeName; variant: number; layer: LayerId; /** Körperfarbe aus dem Viertel, 0 = Leitfarbe. */ body: 0 | 1 | 2 | 3;
  /** A: so weit kragt der Kopf in die Gasse. B: Abstand der Fassaden. */
  gap: number;
  /** Höhe über der Fahrbahn, in der ein Kopfbau auskragt. */
  head?: number;
  /** Anteil einer Fuge an der Länge: teilt das Haus in zwei Scheiben. Ihre Stirnwände tragen je einen Kern, denn der Fahrer sieht sie ganz. */
  slot?: number;
  /** Balkonbänder und Treppenhauskerne, als Anteil der halben Länge. */
  cores?: readonly number[];
}
/** A = Reihe, an der die Strecke hängt, in Fahrtrichtung rechts. B = Gegenseite. */
const LOTS: readonly Lot[] = [
  { side: 'A', s0: 2072, s1: 2176, deep: 46, top: 196, type: 'Kristall', variant: 1, layer: L.Ribbon, body: 2, gap: 0 },
  { side: 'A', s0: 2184, s1: 2306, deep: 54, top: 262, type: 'Rundbau', variant: 0, layer: L.Office, body: 3, gap: 0 },
  { side: 'A', s0: 2338, s1: 2446, deep: 38, top: 178, type: 'Kopfbau', variant: 1, layer: L.Hab, body: 0, gap: 14, head: 25 },
  { side: 'A', s0: 2454, s1: 2560, deep: 58, top: 286, type: 'Kiel', variant: 0, layer: L.Ribbon, body: 2, gap: 0 },
  { side: 'A', s0: 2568, s1: 2640, deep: 44, top: 204, type: 'Terrassen', variant: 0, layer: L.Glass, body: 3, gap: 0 },
  { side: 'A', s0: 2692, s1: 2752, deep: 40, top: 248, type: 'Kopfbau', variant: 1, layer: L.Office, body: 0, gap: 15, head: 25 },
  { side: 'A', s0: 2794, s1: 2912, deep: 46, top: 186, type: 'Kiel', variant: 1, layer: L.Ribbon, body: 3, gap: 0 },
  { side: 'A', s0: 3052, s1: 3092, deep: 36, top: 150, type: 'Kopfbau', variant: 1, layer: L.Fins, body: 1, gap: 13, head: 24 },
  { side: 'A', s0: 3196, s1: 3232, deep: 36, top: 138, type: 'Stufenblock', variant: 1, layer: L.Hab, body: 0, gap: 0 },
  { side: 'B', s0: 2098, s1: 2190, deep: 44, top: 184, type: 'Stufenblock', variant: 1, layer: L.Office, body: 3, gap: 27, cores: [-0.55, 0.2, 0.86] },
  { side: 'B', s0: 2198, s1: 2306, deep: 38, top: 140, type: 'Terrassen', variant: 0, layer: L.Office, body: 0, gap: 25.5, cores: [-0.6, 0, 0.6] },
  { side: 'B', s0: 2450, s1: 2526, deep: 52, top: 230, type: 'Rundbau', variant: 2, layer: L.Office, body: 3, gap: 26.5 },
  { side: 'B', s0: 2533, s1: 2632, deep: 40, top: 146, type: 'Stufenblock', variant: 0, layer: L.Hab, body: 0, gap: 28, slot: 0.14, cores: [-0.57, 0.57] },
  { side: 'B', s0: 2760, s1: 2816, deep: 48, top: 236, type: 'Kopfbau', variant: 0, layer: L.Office, body: 2, gap: 24, head: -45, cores: [-0.45, 0.5] },
  { side: 'B', s0: 2822, s1: 2886, deep: 42, top: 158, type: 'Terrassen', variant: 1, layer: L.Hab, body: 3, gap: 24.4, cores: [-0.4, 0.5] },
];
/** Zwischen den Häusern A tragen zwei Kastenträger die Fahrbahn. */
const SPANS = [[2300, 2344], [2634, 2698], [2746, 2800], [2906, 3058], [3086, 3202]] as const;
/** Einmündungen in die Gassenstraße: Anfang, Querstraße in der Lücke, Ende. */
const CROSS = { start: 1962, middle: 2676, end: 2948 } as const;

/** Wand der Reihe A neben der Stelle s, in Metern quer zur Strecke. */
function wallOff(city: City, s: number): number {
  const f = city.frame(s); const o = flatSide(f); let m = 0;
  for (const u of [-1, 1]) m = Math.max(m, local(f, u * (f.width / 2 + 4), -4).sub(f.pos).dot(o));
  return m + 1.4;
}

interface Built { lot: Lot; h: House; bodies: readonly Body[]; /** Vorderkante der Wand über der Mitte des Grundstücks, im System des Hauses. */ face: number }

/** Baut ein Haus der Gasse. Es zählt im Bebauungsplan als fester Nachbar. */
function house(city: City, lot: Lot): Built {
  const { side, s0, s1, deep, top, type, variant, layer } = lot; const sm = (s0 + s1) / 2; const f = city.frame(sm); const o = flatSide(f); const out = side === 'A' ? o : o.clone().negate(); const d = city.district(sm); const body = d.bodies[lot.body];
  const wall = wallOff(city, sm); let near = side === 'A' ? wall : lot.gap - wall;
  for (let s = s0; s <= s1; s += 6) { const g = city.frame(s); for (const u of [-1, 0, 1]) for (const h of [-4, 16]) near = Math.max(near, local(g, u * (g.width / 2 + 4), h).sub(f.pos).dot(out) + (side === 'A' ? 1.2 : 1.6)); }
  // Bänder und Kerne ragen 2,2 m vor, die Gesimse des Rundbaus etwas weniger: die Wand rückt um so viel zurück
  if (lot.cores) near += 2.2; else if (type === 'Rundbau') near += 1.8;
  const hx = (s1 - s0) / 2; const hz = deep / 2; const off = near + hz - (side === 'A' && lot.head !== undefined ? lot.gap : 0); const x = f.pos.x + out.x * off; const z = f.pos.z + out.z * off;
  const head = lot.head === undefined ? {} : { base: (f.pos.y + lot.head - 0.46 * top) / 0.54 };
  const h: House = { x, z, rx: out.z, rz: -out.x, hx, hz, limit: top, top, road: f.pos.y, s: sm, side: side === 'A' ? 1 : -1, dist: Math.abs(off), d, row: 1, street: false, seed: seedOf(x, z), level: 1, type, variant, layer, body, fixed: true, lit: true, ...head, ...(lot.slot ? { slot: lot.slot } : {}) };
  const bodies = tower(city, h); city.fixed.push(h); city.plan.take(x, z, h.rx, h.rz, hx + 5, hz + 6);
  return { lot, h, bodies, face: near - off };
}

/** Erdgeschoss: ein Sockel mit hellen Schaufenstern und Vordach. Er macht den Gassenboden als Straße lesbar. */
function shops(city: City, { h, face }: Built, c: RGB): void {
  const { x, z, rx, rz, hx, d } = h; const b = city.massAt(x, z, d).stand(x, 0, z, rx, rz); const w = hx * 0.98; const y = ALLEY.street;
  b.style({ layer: L.Tech, body: DARK.concrete }).box(0, y + 1, face / 2 - 0.2, w, 11, -face / 2 + 0.2, { floor: false, capStyle: { layer: L.Tech, body: DARK.slate } });
  const front = face - 0.55; b.style({ layer: L.Module, body: DARK.soot, a: N.warm, ai: 2.6 }).quad(v3(w, y + 0.4, front), v3(-w, y + 0.4, front), v3(-w, y + 8.6, front), v3(w, y + 8.6, front), 0, 0, Math.round(w / 7) / 2, 0.25);
  b.style({ layer: L.Tech, body: DARK.steel }).box(0, y + 9.6, face - 1.3, w, 0.5, 1.2, {}); b.style(solid(c, 2.2)).box(0, y + 9.6, face - 2.6, w, 0.3, 0.12, {}); b.at(null);
}

/** Reihe B von nahem: Balkonbänder alle 22 m Höhe laufen mit der Fahrt, Treppenhauskerne stehen quer dazu und geben den Takt. */
function relief(city: City, { lot, h, bodies, face }: Built): void {
  if (!lot.cores) return; const { x, z, rx, rz, hx, d, road, top } = h; const b = city.massAt(x, z, d); const s = (px: number): number => h.s + px * h.side;
  const ahead = (px: number, y: number): number => front(bodies, px, y); const at = lot.cores.map((q) => q * hx); const half = 2.6; const rail: Style = { layer: L.Girder, body: DARK.concrete };
  for (const px of at) {
    // So hoch, wie hinter dem Kern noch die vordere Wand steht
    let y1 = road; while (y1 < top - 4 && [-half, half].every((q) => ahead(px + q, y1 + 4) < face + 7)) y1 += 4; if (y1 < road + 20) continue;
    b.stand(x, 0, z, rx, rz).style({ layer: L.Tech, body: DARK.concrete }).box(px, (ALLEY.street + y1 + 2) / 2, face + 1.4, half, (y1 + 2 - ALLEY.street) / 2, 3.6, { floor: false });
    // Treppenhausfenster: ein Feld je Geschoss
    const q = face - 2.35; b.style({ layer: L.Module, body: DARK.soot, a: N.office, ai: 1.7 }).quad(v3(px + 1.5, ALLEY.street + 14, q), v3(px - 1.5, ALLEY.street + 14, q), v3(px - 1.5, y1, q), v3(px + 1.5, y1, q), 0.02, 0, 0.1, (y1 - ALLEY.street - 14) / 48);
    b.at(null); city.passers.push(city.track.wrap(s(px)));
  }
  if (lot.slot) for (const e of [-1, 1]) {
    const px = e * (hx - 2); const pz = face + lot.deep * 0.24; let y1 = road; while (y1 < top - 4 && ahead(px, y1 + 4) < face + 1) y1 += 4;
    b.stand(x, 0, z, rx, rz).style({ layer: L.Tech, body: DARK.concrete }).box(e * hx, (ALLEY.street + y1 + 2) / 2, pz, 2, (y1 + 2 - ALLEY.street) / 2, half, { floor: false }); b.at(null);
  }
  // Die Decks der Terrassen sind schon Balkone
  if (lot.type === 'Terrassen') return;
  const gaps = at.map((px) => [px - half, px + half]); if (lot.slot) gaps.push([-hx * lot.slot, hx * lot.slot]); const cuts = [-hx * 0.97, ...gaps.sort((p, q) => p[0]! - q[0]!).flat(), hx * 0.97];
  for (const dy of [-44, -22, 0, 22, 44]) for (let i = 0; i < cuts.length; i += 2) {
    const a = cuts[i]!; const e = cuts[i + 1]!; if (e - a < 4) continue; const y = road + dy; const n = Math.ceil((e - a) / 5); let solidWall = true;
    for (let k = 0; k <= n; k++) if (!(ahead(a + 0.2 + ((e - a - 0.4) * k) / n, y) < face + 1)) solidWall = false; if (!solidWall) continue;
    b.stand(x, 0, z, rx, rz).style(rail).box((a + e) / 2, y, face - 0.9, (e - a) / 2, 0.95, 1.1, { stretch: true, capStyle: { layer: L.Tech, body: DARK.concrete } }); b.at(null);
  }
}

/**
 * Konsolen: alle 26 m fasst ein Haken die rechte Bandenkante. An den Häusern A läuft er als schräger Strebepfeiler in die Wand zurück, so sieht der Fahrer, woran die Fahrbahn hängt.
 * Zwischen den Häusern stützt er sich auf den Kastenträger. Vor den auskragenden Köpfen fehlt er: dort steht die Wand selbst neben der Bande.
 */
function consoles(city: City, row: readonly Built[], d: District): void {
  for (let s: number = ALLEY.from + 26; s < ALLEY.to; s += 26) {
    const f = city.frame(s); const o = flatSide(f); const b = city.massAt(f.pos.x, f.pos.z, d); const w = f.width / 2; const tip = local(f, w + 6.4, 5); const back = f.tangent.clone().multiplyScalar(-1.1);
    const own = row.find((q) => q.lot.side === 'A' && s > q.lot.s0 + 3 && s < q.lot.s1 - 3);
    /** Waagerecht von p bis in die Hauswand. null, wenn dort keine steht oder sie zu weit weg ist. */
    const reach = (p: Vector3): Vector3 | null => { if (!own) return null; const { h, bodies } = own; const dx = p.x - h.x; const dz = p.z - h.z; const px = dx * h.rx + dz * h.rz; const pz = dz * h.rx - dx * h.rz; const far = front(bodies, px, p.y) - pz; return far > -2 && far < 27 ? p.clone().addScaledVector(o, Math.max(0, far) + 1.2) : null; };
    b.flags = SUPPORT;
    for (const u of [-13, 13]) { const p = local(f, u, -1.8); const e = reach(p); if (e) city.put(b, () => b.style({ layer: L.Tech, body: DARK.concrete }).beam(p, e, 2, 3, 20)); }
    b.flags = 0;
    const lamp = (e: Vector3): void => { b.style(solid(N.amber, 2)).beam(tip.clone().add(back), tip.clone().lerp(e, Math.min(1, 4 / tip.distanceTo(e))).add(back), 0.4, 0.5, 1e6); };
    const wall = [30, 22, 14].map((q) => reach(local(f, w + q, -1))).find((q) => q);
    if (wall) city.count(city.put(b, () => { b.style({ layer: L.Tech, body: DARK.concrete }).beam(tip, wall, 2, 2.2, 20); b.style({ layer: L.Tech, body: DARK.steel }).beam(tip.clone().addScaledVector(o, 0.6), local(f, w + 5.8, 0.6), 1.2, 1.4, 20); lamp(wall); }), s);
    else if (SPANS.some(([a, e]) => s > a && s < e)) { const low = local(f, w + 20, -6); city.count(city.put(b, () => { b.style({ layer: L.Tech, body: DARK.concrete }).beam(tip, low, 2, 2.2, 20); b.beam(low, local(f, 13, -6), 2, 2.2, 20); lamp(low); }), s); }
  }
  for (const [a, e] of SPANS) { const n = Math.ceil((e - a) / 14); for (let i = 0; i < n; i++) {
    const p = city.frame(a + ((e - a) * i) / n); const q = city.frame(a + ((e - a) * (i + 1)) / n); const b = city.massAt(p.pos.x, p.pos.z, d); b.flags = SUPPORT;
    city.put(b, () => { b.style({ layer: L.Girder, body: DARK.concrete, b: N.amber, bi: 1.6 }); for (const u of [-13, 13]) b.beam(local(p, u, -3), local(q, u, -3), 3, 4, 20); }); b.flags = 0;
  } }
}

/** Straßen: eine lange Straße läuft von Dunst zu Dunst um den Block B herum. Gassenstraße und Querstraße münden an beiden Enden bündig in sie. */
function streets(city: City, d: District): void {
  const owner = city.solids.owner(); const y = ALLEY.street;
  const by = (s: number, a: number): Vector3 => { const f = city.frame(s); return f.pos.clone().addScaledVector(flatSide(f), a).setY(y); }; const lane = (s: number): Vector3 => by(s, wallOff(city, s) - 13);
  const BACK = -135; const FAR = 1660; const hw = 11;
  const main = curve([FAR, 1300, 900, 600, 400, 250, 130, 40, -40].map((a) => by(CROSS.start, a)).concat([by(CROSS.start + 4, BACK), by(2110, BACK), by(2230, BACK), by(2380, BACK), by(2530, BACK), by(2680, BACK), by(2800, BACK), by(CROSS.end - 6, BACK)], [-40, 40, 130, 250, 400, 600, 900, 1300, FAR].map((a) => by(CROSS.end, a))), false, 40);
  deck(city, 'Blockstraße', main, 2 * hw, d, { seed: 300, gap: 30, speed: 58, owner, bend: true, glow: 1.4 });
  // deck() schneidet die Enden genau auf die Kante der Straße zu, in die sie münden
  const t0 = city.frame(CROSS.start).tangent.clone().setY(0).normalize(); const t1 = city.frame(CROSS.end).tangent.clone().setY(0).normalize(); const joins = [{ road: 'Blockstraße', at: 0 }, { road: 'Blockstraße', at: 1 }] as const;
  const mid = Array.from({ length: 26 }, (_, k) => lane(CROSS.start + 30 + ((CROSS.end - CROSS.start - 60) * k) / 25)); const alley = even([lane(CROSS.start).addScaledVector(t0, hw + 3), ...mid, lane(CROSS.end).addScaledVector(t1, -hw - 3)], 36);
  deck(city, 'Gassenstraße', alley, 21, d, { seed: 310, gap: 40, speed: 50, owner, bend: true, glow: 1.8, joins });
  const o = flatSide(city.frame(CROSS.middle)); const from = lane(CROSS.middle).addScaledVector(o, -13); const to = by(CROSS.middle, BACK + hw + 5); const n = 3;
  deck(city, 'Querstraße', Array.from({ length: n + 1 }, (_, i) => from.clone().lerp(to, i / n)), 16, d, { seed: 320, gap: 24, speed: 44, owner, bend: true, glow: 1.6, joins: [{ road: 'Gassenstraße', at: 0 }, { road: 'Blockstraße', at: 1 }] });
}

/** Baut die ganze Schlucht: Häuser, Straßen, Träger und wenige Schilder an Hauskanten. */
export function buildAlley(city: City): void {
  const d = city.district((ALLEY.from + ALLEY.to) / 2); const row = LOTS.map((lot) => house(city, lot));
  row.forEach((q, i) => { if (q.lot.s1 < CROSS.end) shops(city, q, [N.warm, N.cyan, N.magenta][i % 3]!); relief(city, q); });
  streets(city, d); consoles(city, row, d);
  // Fünf Ausleger im ganzen Abschnitt, jeder an der Hauskante, die der Fahrer kommen sieht: [Haus, Höhe über der Fahrbahn, Breite, Felder, Farbe]
  for (const [i, dy, w, cells, c] of [[9, 30, 4.6, 5, N.magenta], [2, 44, 5, 5, N.cyan], [11, 32, 5.2, 6, N.amber], [5, 58, 5, 6, N.magenta], [13, 31, 4.4, 5, N.cyan]] as const) {
    const { h, bodies } = row[i]!; const b = city.massAt(h.x, h.z, d);
    for (const q of [0.94, 0.88, 0.8, 0.7, 0.6, 0.5]) {
      const px = -h.side * h.hx * q; const y = h.road + dy; const len = w * cells; const near = [0.2, 0.5, 0.8].map((k) => front(bodies, px, y + len * k)); if (!near.every((e) => Math.abs(e - near[0]!) < 0.5)) continue;
      b.stand(h.x, 0, h.z, h.rx, h.rz); if (!city.claim(b, 'schild', city.solids.owner(), h.rx, h.rz, () => blade(b, px, y, near[0]! - 0.05, w, len, c, N.ice, i % 8, (i % 4) / 4))) continue;
      const p = (e: number): Vector3 => v3(h.x + h.rx * px - h.rz * e, y + len / 2, h.z + h.rz * px + h.rx * e); city.anchors.push({ what: 'Schild', a: p(near[0]! - 0.6), b: p(near[0]! + 0.6) }); city.passers.push(city.track.wrap(h.s + px * h.side)); break;
    }
  }
  // Hinter den Lücken beider Reihen und hinter der Ausfahrt tritt die Stadt zurück: dort öffnet sich der Blick
  for (const [a, e, deep] of [[2316, 2440, 170], [2644, 2742, 170], [2896, 3330, 230], [2644, 2688, -110], [2760, 2788, -110], [2920, 3044, -110], [3100, 3188, -110]] as const) for (let s: number = a; s <= e; s += 12) { const f = city.frame(s); const o = flatSide(f); city.plan.take(f.pos.x - (o.x * deep) / 2, f.pos.z - (o.z * deep) / 2, o.x, o.z, Math.abs(deep) / 2, 8); }
  // Auch die zweite Reihe bleibt vom Platz vor dem ersten Ring weg
  city.plan.take(1768, 648, 1, 0, 50, 45);
}
