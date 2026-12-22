import type { Vector3 } from 'three';
import { L, TILE, type LayerId } from './atlas';
import { GROUND, Mode, chamfer, makeRandom, polygon, rect, rounded, type Batch, type Style } from './batch';
import { City, flatSide, solid, v3 } from './kit';
import { DARK, N, type District, type RGB } from './palette';
import type { Solid } from './solids';

type Rng = () => number;
const pick = <T,>(r: Rng, a: readonly T[]): T => a[Math.min(a.length - 1, Math.floor(r() * a.length))]!;
const BODIES = [DARK.wall, DARK.slate, DARK.soot, DARK.rust, DARK.steel] as const;
const FACADES: readonly LayerId[] = [L.Hab, L.Hab, L.Ribbon, L.Ribbon, L.Fins, L.Fins, L.Glass, L.Slit, L.Module];
/** Direkt an der Strecke: Bürogeschosse mit tiefen Fensterbändern und viel Beton. */
const STREET: readonly LayerId[] = [L.Office, L.Office, L.Office, L.Office, L.Ribbon, L.Fins, L.Slit, L.Tech];
/** Meter je Kachel: die Büros haben höhere Geschosse. */
const tileOf = (s: Style): number => (s.layer === L.Office ? 40 : TILE);

export interface Site {
  x: number; z: number;
  /** Richtung der Fassade. Lokales -z zeigt zur Straße. */
  rx: number; rz: number;
  hx: number; hz: number;
  top: number;
  /** Höhe der nächsten Fahrbahn. */
  road: number;
  s: number;
  d: District;
}

/** Fassadenstil passend zum Viertel. */
export function facade(d: District, r: Rng, layer: LayerId = pick(r, FACADES), power = 1): Style {
  const q = r();
  // Jeder fünfte Turm ist fast unbeleuchtet und steht als reine Masse im Dunst
  if (r() < 0.20) power *= 0.14;
  // Neon ist Akzent: nur wenige Fassaden tragen Leuchtrohre
  const neon = r() < 0.12;
  return {
    layer, body: pick(r, BODIES), a: d.win[q < 0.62 ? 0 : q < 0.86 ? 1 : 2]!, ai: power * (0.70 + 0.45 * r()),
    b: layer === L.Office ? N.cyan : r() < 0.62 ? d.key : d.second, bi: layer === L.Office ? 0.8 * power : neon ? 1.5 : 0,
  };
}
const ROOF: Style = { layer: L.Tech, body: DARK.slate, a: N.amber, ai: 0.5 };

/** Höhenreihen: genug Stützpunkte für Dunst und Straßenlicht, sonst so wenige wie möglich. */
export function rows(y0: number, y1: number): number[] {
  return [y0, ...[-95, 40, 250].filter((y) => y > y0 + 12 && y < y1 - 12), y1];
}

/** Leuchtende Kante um einen Grundriss. */
function rim(b: Batch, poly: readonly (readonly [number, number])[], y: number, c: RGB, power: number, h = 1.1, grow = 1.02): void {
  b.style(solid(c, power));
  b.prism(poly.map(([x, z]) => [x * grow, z * grow] as const), [y - h, y], { cap: false, stretch: true, u0: 0 });
}

/** Schild quer zur Fassade: ragt aus der Wand bei z zur Straße, von beiden Seiten lesbar. */
export function blade(b: Batch, x: number, y: number, z: number, w: number, h: number, c: RGB, c2: RGB, col: number, v0: number, scroll = 0): void {
  const z0 = z - w; const y1 = y + h; const kind = col % 4; const lit = kind === 0;
  b.style({ layer: (L.Fine0 + kind) as LayerId, body: DARK.steel, a: c, ai: lit ? 1.25 : 2.6, b: c2, bi: 2.2, mode: scroll ? Mode.ScrollV : Mode.None, rate: scroll });
  // Stücke zu zwei Feldern, abwechselnd aus beiden Spalten. Laufende Schilder bleiben in einer Spalte.
  // Die Feldhöhe wird leicht angepasst, damit kein Feld am Ende angeschnitten ist
  const cell = h / Math.max(1, Math.round(h / w)); const piece = scroll ? h : 2 * cell; const start = v0 < 0.5 ? 0 : 1;
  for (let y0 = y, i = start; y0 < y1 - 0.3; y0 += piece, i++) {
    const e = Math.min(y1, y0 + piece); const u0 = (i & 1) / 2 + 0.004; const u1 = u0 + 0.492; const v1 = (e - y0) / (2 * cell);
    b.quad(v3(x + 0.35, y0, z), v3(x + 0.35, y0, z0), v3(x + 0.35, e, z0), v3(x + 0.35, e, z), u0, 0, u1, v1);
    b.quad(v3(x - 0.35, y0, z0), v3(x - 0.35, y0, z), v3(x - 0.35, e, z), v3(x - 0.35, e, z0), u0, 0, u1, v1);
  }
  b.style(solid(c, 1.6));
  b.quad(v3(x + 0.35, y, z0), v3(x - 0.35, y, z0), v3(x - 0.35, y1, z0), v3(x + 0.35, y1, z0), 0, 0, 1, 1);
}

/** Schildwand flach vor der Fassade, zeigt zur Straße. */
export function board(b: Batch, x: number, y: number, z: number, w: number, h: number, c: RGB, c2: RGB, kind: number, phase: number): void {
  const p = [v3(x + w / 2, y, z), v3(x - w / 2, y, z), v3(x - w / 2, y + h, z), v3(x + w / 2, y + h, z)] as const;
  panel(b, p, c, c2, kind, phase);
}
export function panel(b: Batch, p: readonly [Vector3, Vector3, Vector3, Vector3], c: RGB, c2: RGB, kind: number, phase: number): void {
  const k = kind % 7; const base = { body: DARK.steel, a: c, ai: 1.7, b: c2, bi: 1.9, phase };
  if (k < 3) {
    b.style({ ...base, layer: [L.Tide, L.Kite, L.Lattice][k] as LayerId, mode: Mode.Frames, rate: 0.32 + 0.2 * phase });
    b.quad(...p, 0.004, 0.504, 0.496, 0.996);
  } else {
    const f = k - 3; const u = (f & 1) / 2; const v = 0.5 - (f >> 1) / 2;
    b.style({ ...base, layer: L.Posters, mode: phase > 0.7 ? Mode.Flicker : Mode.None, rate: 0.7 });
    b.quad(...p, u + 0.004, v + 0.004, u + 0.496, v + 0.496);
  }
}

/** Hohe Bildtafel im Verhältnis 1:2, `i` wählt eines von vier Motiven. */
export function banner(b: Batch, x: number, y: number, z: number, w: number, i: number, c: RGB, c2: RGB): void {
  const u = (i & 1) / 2; const h = w * 2;
  b.style({ layer: i < 2 ? L.BannerA : L.BannerB, body: DARK.steel, a: c, ai: 2.1, b: c2, bi: 2 });
  b.quad(v3(x + w / 2, y, z), v3(x - w / 2, y, z), v3(x - w / 2, y + h, z), v3(x + w / 2, y + h, z), u + 0.004, 0.002, u + 0.496, 0.998);
}

/** Ebene Dachfläche in der Mitte (cx, cz) des obersten Baukörpers, nutzbar bis hx und hz. */
interface Roof { y: number; cx: number; cz: number; hx: number; hz: number }

/** Antennengruppe und Aufbauten auf einem Dach. Alles bleibt innerhalb der Dachfläche. */
function crown(city: City, site: Site, roof: Roof, r: Rng): void {
  const { d } = site; const { y, hx, hz } = roof; const f = city.fineAt(site.x, site.z, d);
  const world = (x: number, z: number, h: number): Vector3 => v3(site.x + site.rx * x - site.rz * z, h, site.z + site.rz * x + site.rx * z);
  // Unter einer Straße bleibt das Dach leer, wo Aufbau oder Antenne an den Träger stießen
  const under = (x: number, z: number, w: number, h: number): boolean => { const p = world(x, z, y); return city.solids.near({ kind: 'anbau', owner: 0, x: p.x, z: p.z, rx: site.rx, rz: site.rz, hx: w, hz: w, y0: y, y1: y + h }, 3, ['bahn']); };
  const n = 2 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const wx = Math.min(2 + r() * 5, hx * 0.45); const wz = Math.min(2 + r() * 5, hz * 0.45); const h = 5 + r() * 9;
    const x = roof.cx + (r() * 2 - 1) * (hx - wx); const z = roof.cz + (r() * 2 - 1) * (hz - wz);
    if (under(x, z, Math.max(wx, wz), h)) continue;
    f.stand(site.x, 0, site.z, site.rx, site.rz);
    if (city.put(f, () => f.style({ ...ROOF, ai: 0.9 }).box(x, y + h / 2 - 1, z, wx, h / 2, wz, { floor: false, cap: y < site.road + 40 }))) for (const [q, w] of [[-1, -1], [1, 1], [1, -1], [-1, 1]] as const) city.feet.push(world(x + q * wx * 0.95, z + w * wz * 0.95, y));
  }
  const m = city.massAt(site.x, site.z, d);
  const k = 1 + Math.floor(r() * 2);
  for (let i = 0; i < k; i++) {
    const x = roof.cx + (r() * 2 - 1) * hx * 0.7; const z = roof.cz + (r() * 2 - 1) * hz * 0.7; const h = 18 + r() * 44; if (under(x, z, 1, h)) continue;
    m.stand(site.x, 0, site.z, site.rx, site.rz);
    if (!city.put(m, () => m.style({ layer: L.Tech, body: DARK.steel }).prism(polygon(3, 0.9), [y - 1, y + h], { shape: (q) => (q > y ? [0.25, 0.25, x, z] : [1, 1, x, z]), cap: false }))) continue;
    const p = world(x, z, y + h); city.feet.push(world(x, z, y));
    if (city.corridor.hit(p.x, p.y, p.z, false, 3) < 0) city.streaks.lamp(p, N.red, 3.2, 1.7, 0.42, r());
  }
}

/** Baukörper eines Turms im eigenen System: Grundriss, Höhen und Streckung je Höhe. */
interface Body { poly: readonly (readonly [number, number])[]; y0: number; y1: number; scale?: (y: number) => number }

/** Straßenseite des Turms an der Stelle (px, y) als z-Wert, oder NaN, wenn dort keine Wand steht. */
function front(bodies: readonly Body[], px: number, y: number): number {
  let best = Infinity;
  for (const { poly, y0, y1, scale } of bodies) {
    if (y < y0 || y > y1) continue; const k = scale?.(y) ?? 1; const x = px / k;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!; const e = poly[(i + 1) % poly.length]!; if ((a[0] - x) * (e[0] - x) > 0 || a[0] === e[0]) continue;
      best = Math.min(best, (a[1] + ((x - a[0]) / (e[0] - a[0])) * (e[1] - a[1])) * k);
    }
  }
  return best < Infinity ? best : NaN;
}
/** Vorderste und hinterste Wandtiefe hinter einem Schildfeld. null, wenn die Wand dort Lücken hat oder mehr als `max` springt. */
function backing(bodies: readonly Body[], x0: number, x1: number, y0: number, y1: number, max: number): { near: number; far: number } | null {
  let near = Infinity; let far = -Infinity; const n = Math.max(2, Math.ceil((x1 - x0) / 5)); const m = Math.max(2, Math.ceil((y1 - y0) / 8));
  for (let i = 0; i <= n; i++) for (let k = 0; k <= m; k++) { const z = front(bodies, x0 + ((x1 - x0) * i) / n, y0 + 0.2 + ((y1 - y0 - 0.4) * k) / m); if (!(z < Infinity)) return null; near = Math.min(near, z); far = Math.max(far, z); }
  return far - near <= max ? { near, far } : null;
}

/** Ein Turm. `street` = steht direkt an der Strecke und bekommt Schilder und Einzelheiten. `plain` = geschlossener Block, in dem eine Hochstraße verschwindet. */
export function tower(city: City, site: Site, r: Rng, street: boolean, o: { plain?: boolean; owner?: number } = {}): void {
  site.top = Math.min(site.top, city.roofLimit(site.x, site.z));
  const { x, z, rx, rz, hx, hz, d } = site; const owner = o.owner ?? city.solids.owner();
  const b = city.massAt(x, z, d); const at = (q: Batch): Batch => q.stand(x, 0, z, rx, rz);
  const top = site.top; const h = top - GROUND;
  const key = r() < 0.6 ? d.key : d.second; const main = facade(d, r, pick(r, street ? STREET : FACADES), street ? 0.8 : 1); const u0 = Math.floor(r() * 16) / 16;
  const kind = o.plain ? 0 : r(); const tall = h > 210;
  at(b);
  const bodies: Body[] = []; let roof: Roof = { y: top, cx: 0, cz: 0, hx, hz };

  if (street && r() < 0.42) {
    // Rundbau: runde Ecken, umlaufende Betonbrüstungen, oben ein zurückgesetztes Geschoss
    const round = (q: number, n = 3): [number, number][] => rounded(hx * q, hz * q, Math.min(hx, hz) * 0.62 * q, n);
    const st: Style = { ...main, layer: L.Office, body: DARK.concrete, a: r() < 0.75 ? N.office : N.ice, ai: 0.85 + 0.35 * r(), b: N.cyan, bi: 0.9 };
    const y1 = Math.min(top - 4, Math.max(site.road + 12, top - 16 - 20 * r()));
    b.style(st).prism(round(1), rows(GROUND, y1), { u0, capStyle: ROOF, tile: 40 });
    b.style(facade(d, r, L.Ribbon, 1.2)).prism(round(0.72), [y1, top], { capStyle: ROOF });
    bodies.push({ poly: round(1), y0: GROUND, y1 }, { poly: round(0.72), y0: y1, y1: top }); roof = { y: top, cx: 0, cz: 0, hx: hx * 0.55, hz: hz * 0.55 };
    const f = city.fineAt(x, z, d); const step = 10;
    for (let y = Math.ceil((site.road - 22) / step) * step; y < Math.min(y1 - 3, site.road + 62); y += step) {
      f.stand(x, 0, z, rx, rz);
      city.put(f, () => f.style({ layer: L.Girder, body: DARK.concrete }).prism(round(1.06, 2), [y - 0.6, y + 1.7], { floor: y > site.road - 6, cap: y < site.road + 14, stretch: true, capStyle: { layer: L.Tech, body: DARK.concrete } }));
    }
    at(b);
  } else if (kind < 0.30 || !tall) {
    // Gestufter Block: jede Stufe springt zurück, Kanten leuchten
    const steps = tall ? 2 + Math.floor(r() * 2) : 1 + Math.floor(r() * 2);
    let y = GROUND; let ax = hx; let az = hz;
    for (let i = 0; i < steps; i++) {
      let y1 = i === steps - 1 ? top : y + (top - y) * (0.55 + 0.2 * r());
      // Die unterste Stufe nimmt die Hochstraße auf und muss über sie hinausreichen
      if (o.plain && i === 0 && y1 < top) y1 = Math.max(y1, Math.min(top - 8, site.road + 14));
      const cut = i === 0 && !o.plain && r() < 0.4; const poly = cut ? chamfer(ax, az, Math.min(ax, az) * 0.28) : rect(ax, az);
      const st = i === 0 ? main : facade(d, r); b.style(st).prism(poly, rows(y, y1), { u0, capStyle: ROOF, tile: tileOf(st) });
      if (i === steps - 1 && r() < 0.10) rim(b, poly, y1, key, 1.6);
      bodies.push({ poly, y0: y, y1 }); const q = cut ? 0.84 : 0.96; roof = { y: y1, cx: 0, cz: 0, hx: ax * q, hz: az * q };
      y = y1; ax *= 0.62 + 0.2 * r(); az *= 0.62 + 0.2 * r();
    }
  } else if (kind < 0.50) {
    // Salzkristall: verwachsene Quader verschiedener Höhe
    const n = 3 + Math.floor(r() * 2);
    for (let i = 0; i < n; i++) {
      const sx = i & 1 ? 1 : -1; const sz = i & 2 ? 1 : -1; const k = i === 0 ? 1 : 0.42 + 0.48 * r();
      const ax = hx * (i === 0 ? 0.62 : 0.5); const az = hz * (i === 0 ? 0.62 : 0.5); const cx = sx * (hx - ax); const cz = sz * (hz - az);
      const poly = rect(ax, az, cx, cz);
      const y1 = GROUND + (h - 22) * k;
      const st = i === 0 ? main : facade(d, r); b.style(st).prism(poly, rows(GROUND, y1), { u0: u0 + i * 0.25, capStyle: ROOF, tile: tileOf(st) });
      if (i === 1 && r() < 0.18) b.style(solid(d.second, 1.6)).prism(rect(ax + 0.5, az + 0.5, cx, cz), [y1 - 1.1, y1], { cap: false, stretch: true });
      const q = 0.62; const y2 = y1 + 7 + 14 * r();
      b.style(facade(d, r, L.Ribbon, 1.3)).prism(rect(ax * q, az * q, cx, cz), [y1, y2], { capStyle: ROOF });
      bodies.push({ poly, y0: GROUND, y1 }, { poly: rect(ax * q, az * q, cx, cz), y0: y1, y1: y2 });
      if (i === 0) roof = { y: y2, cx, cz, hx: ax * q * 0.96, hz: az * q * 0.96 };
    }
  } else if (kind < 0.64) {
    // Rumpf: elliptischer Grundriss, oben und unten schlanker, mit Kielflosse
    const poly = polygon(12, hx, hz); const ys = [GROUND, GROUND + h * 0.25, GROUND + h * 0.5, GROUND + h * 0.76, top];
    const w = (y: number): number => 0.62 + 0.38 * Math.sin(Math.PI * Math.min(1, ((y - GROUND) / h) * 0.86 + 0.14));
    b.style({ ...main, layer: pick(r, [L.Fins, L.Ribbon, L.Glass]) }).prism(poly, ys, { shape: (y) => [w(y), w(y), 0, 0], u0, capStyle: ROOF });
    if (r() < 0.4) for (const q of [0.76]) { const y = GROUND + h * q; const k = w(y); b.style(solid(key, 2)).prism(poly.map(([a, c]) => [a * k * 1.03, c * k * 1.03] as const), [y, y + 2], { cap: false, stretch: true }); }
    // Zwischen den Reihen ist die Wand gerade, deshalb hier dieselbe Unterteilung
    const line = (y: number): number => { let i = 0; while (i < ys.length - 2 && y > ys[i + 1]!) i++; const q = (y - ys[i]!) / (ys[i + 1]! - ys[i]!); return w(ys[i]!) * (1 - q) + w(ys[i + 1]!) * q; };
    bodies.push({ poly, y0: GROUND, y1: top, scale: line }); roof = { y: top, cx: 0, cz: 0, hx: hx * w(top) * 0.66, hz: hz * w(top) * 0.66 };
  } else if (kind < 0.80) {
    // Überhang: schmaler Schaft, breiter Kopf mit erleuchteter Unterseite
    const neck = Math.max(site.road + 34, GROUND + h * 0.6); const q = 0.68;
    const y1 = Math.min(neck, top - 30);
    b.style(main).prism(rect(hx * q, hz * q), rows(GROUND, y1), { u0, cap: false, tile: tileOf(main) });
    b.style({ layer: L.Under, body: DARK.steel, a: N.office, ai: 0.5 }).prism(rect(hx, hz), [y1, y1 + 2], { floor: true, cap: false });
    b.style(facade(d, r)).prism(rect(hx, hz), rows(y1 + 2, top), { u0, capStyle: ROOF });
    if (r() < 0.25) rim(b, rect(hx, hz), y1 + 2.4, key, 1.7, 1.2);
    bodies.push({ poly: rect(hx * q, hz * q), y0: GROUND, y1 }, { poly: rect(hx, hz), y0: y1, y1: top }); roof = { y: top, cx: 0, cz: 0, hx: hx * 0.96, hz: hz * 0.96 };
  } else {
    // Zwillinge mit Verbindungsstegen
    const poly = (s: number): [number, number][] => rect(hx * 0.4, hz, s * hx * 0.6, 0);
    const y1 = top - 20 - 50 * r();
    b.style(main).prism(poly(-1), rows(GROUND, top), { u0, capStyle: ROOF, tile: tileOf(main) });
    b.style(main).prism(poly(1), rows(GROUND, y1), { u0: u0 + 0.5, capStyle: ROOF, tile: tileOf(main) });
    for (let y = site.road + 20 + 20 * r(); y < y1 - 10; y += 44) b.style(facade(d, r, L.Ribbon, 1.5)).box(0, y, 0, hx * 0.25, 3, hz * 0.4, {});
    bodies.push({ poly: poly(-1), y0: GROUND, y1: top }, { poly: poly(1), y0: GROUND, y1 }); roof = { y: top, cx: -hx * 0.6, cz: 0, hx: hx * 0.38, hz: hz * 0.95 };
  }
  b.at(null);
  for (const q of bodies) {
    // Eingetragen wird der volle Umriss, als Wand für Stege zählt bei runden Grundrissen nur der Kern
    const xs = q.poly.map((p) => p[0]); const zs = q.poly.map((p) => p[1]); const k = q.scale ? Math.max(q.scale(q.y0), q.scale(site.road), q.scale(q.y1)) : 1;
    const x0 = Math.min(...xs); const x1 = Math.max(...xs); const z0 = Math.min(...zs); const z1 = Math.max(...zs); const cx = (x0 + x1) / 2; const cz = (z0 + z1) / 2; const wx = x + rx * cx - rz * cz; const wz = z + rz * cx + rx * cz;
    city.solids.add({ kind: 'turm', owner, x: wx, z: wz, rx, rz, hx: ((x1 - x0) / 2) * k, hz: ((z1 - z0) / 2) * k, y0: q.y0, y1: q.y1 });
    const core = q.scale ? 0.42 : q.poly.length > 4 ? 0.8 : 1; city.wall({ x: wx, z: wz, rx, rz, hx: ((x1 - x0) / 2) * core, hz: ((z1 - z0) / 2) * core, y0: q.y0, y1: q.y1 });
  }
  if (h > 150 && top > site.road + 30) crown(city, site, roof, r);
  // Schilder und Vorbauten kommen erst, wenn alle Stege an ihren Wänden sitzen
  if (street) { const own = makeRandom(Math.floor(r() * 1e9)); city.later.push(() => dress(city, site, bodies, owner, own)); }
}

/** Schilder, Leuchtbänder, Rohre und nasser Glanz an der Straßenseite. Schilder hängen nur, wo hinter ihnen Wand steht. */
function dress(city: City, site: Site, bodies: readonly Body[], owner: number, r: Rng): void {
  const { x, z, rx, rz, hx, d, road } = site; const top = Math.max(...bodies.map((q) => q.y1));
  const m = city.massAt(x, z, d); const f = city.fineAt(x, z, d);
  const put = (b: Batch, kind: 'schild' | 'anbau', build: () => void): boolean => { b.stand(x, 0, z, rx, rz); return city.claim(b, kind, owner, rx, rz, build); };
  const neon = (i: number): RGB => d.neon[i % d.neon.length]!;
  /** Merkt sich für die Prüfung, dass bei (px, y) zwischen den Tiefen z0 und z1 eine Wand stehen muss. */
  const hold = (px: number, y: number, z0: number, z1: number): void => { const p = (q: number): Vector3 => v3(x + rx * px - rz * q, y, z + rz * px + rx * q); city.anchors.push({ what: 'Schild', a: p(z0), b: p(z1) }); };
  const seed = Math.floor(r() * 97);
  // Senkrechte Schildsäulen, mehrere je Turm, in der Tiefe gestaffelt
  const quiet = city.scaffolds.some((q) => Math.hypot(q.x - x, q.z - z) < 62);
  const n = quiet ? 0 : 2 + Math.floor(r() * 2);
  let shown = 0;
  for (let i = 0; i < n; i++) {
    const col = Math.floor(r() * 8); const c = neon(seed + i); const c2 = neon(seed + i + 2); const v0 = Math.floor(r() * 4) / 4; const roll = r() < 0.2 ? 0.06 : 0;
    // Schmal und hoch: breite Schilder zeigen aus der Nähe die Bildpunkte der Zeichen
    const w = 3.0 + 2.2 * r(); let done = false;
    for (let k = 0; k < 6 && !done; k++) {
      const px = -hx * 0.92 + ((i + 0.3 * r()) / Math.max(1, n - 1)) * hx * 1.8 * (1 - 0.14 * k) + 0.13 * k * hx; const len = w * (k > 3 ? 3.4 : 4.4 + 3.6 * r());
      const y = road + (i % 2 ? 18 + 34 * r() : 2 + 12 * r()); const q = backing(bodies, px - 0.7, px + 0.7, y, y + len, 1.6); if (!q) continue;
      done = put(m, 'schild', () => blade(m, px, y, q.far, w + q.far - q.near, len, c, c2, col, v0, roll));
      if (done) { hold(px, y + len / 2, q.near - 0.4, q.far + 0.4); if (shown++ < 3) city.passers.push(city.track.wrap(site.s + px)); }
    }
    // Ein zweites, tieferes Schild unter Fahrbahnhöhe füllt den Blick nach unten
    if (i % 3 === 0 && r() < 0.5) {
      const px = -hx * 0.6 + r() * hx * 1.2; const y = road - 60 - 30 * r(); const q = backing(bodies, px - 0.7, px + 0.7, y, y + 40, 1.6);
      if (q) put(m, 'schild', () => blade(m, px, y, q.far, 5 + 1.5 * r(), 40, neon(seed + i + 1), c, (col + 3) % 8, 0));
    }
  }
  // Hohe Bildtafel in Cyan oder Magenta, dann Schildwand oder Laufschrift. Sie hängen vor den Gesimsen
  const HANG = 2.2;
  const flat = (w: number, h: number, y0: number, y1: number, build: (px: number, y: number, z: number, k: number) => void): boolean => {
    for (let i = 0; i < 6; i++) {
      const k = i < 3 ? 1 : 0.75; const px = (r() - 0.5) * Math.max(0, hx * 2 - w * k); const y = y0 + (y1 - y0) * r();
      const q = backing(bodies, px - (w * k) / 2, px + (w * k) / 2, y, y + h * k, 1.2); if (!q) continue; const front = q.near - HANG;
      if (put(m, 'schild', () => {
        build(px, y, front, k);
        // Kasten bis in die Wand, damit die Tafel Dicke hat und befestigt ist
        m.style({ layer: L.Tech, body: DARK.steel }).box(px, y + (h * k) / 2, (front + 0.1 + q.far + 0.3) / 2, (w * k) / 2 + 0.3, (h * k) / 2 + 0.3, (q.far + 0.3 - front - 0.1) / 2, {});
      })) { for (const s of [-1, 1]) hold(px + s * ((w * k) / 2 - 0.2), y + h * k * 0.5, q.near - 0.4, q.far + 0.2); return true; }
    }
    return false;
  };
  if (quiet) { /* dunkle Fassade hinter der Schilderwand */ } else if (r() < 0.52) {
    const w = 11 + 8 * r(); const i = Math.floor(r() * 4); const cool = seed % 3 === 0;
    flat(w, w * 2, road + 22, road + 48, (px, y, z, k) => banner(m, px, y, z, w * k, i, cool ? N.cyan : N.magenta, cool ? N.pink : N.ice));
  } else if (r() < 0.34 && hx > 14) {
    const w = Math.min(hx * 1.5, 16 + 14 * r()); const kind = Math.floor(r() * 7); const phase = r();
    flat(w, w, road + 26, road + 66, (px, y, z, k) => board(m, px, y, z, w * k, w * k, neon(seed + 3), neon(seed + 5), kind, phase));
  } else if (r() < 0.4) {
    // Laufschrift über die ganze Front
    const row = Math.floor(r() * 4) / 4; const w = hx * 1.7; const rate = 0.05 + 0.05 * r();
    flat(w, 5.5, road + 14, road + 44, (px, y, z, k) => { const q = (w * k) / 2; m.style({ layer: L.Ticker, body: DARK.steel, a: neon(seed + 1), ai: 2.4, b: neon(seed + 2), bi: 2.4, mode: Mode.ScrollU, rate }); m.quad(v3(px + q, y, z), v3(px - q, y, z), v3(px - q, y + 5.5 * k, z), v3(px + q, y + 5.5 * k, z), 0, row, (w * k) / 22, row + 0.25); });
  }
  // Nasser Glanz am Turmfuß und auf Fahrbahnhöhe
  const foot = backing(bodies, -hx * 0.9, hx * 0.9, road - 90, road - 30, 0.8);
  if (foot) { m.stand(x, 0, z, rx, rz); city.put(m, () => { m.style({ layer: L.Wet, body: DARK.soot, a: neon(seed), ai: 0.4, b: neon(seed + 1), bi: 0.4 }); const y = road - 30; const q = foot.near - 0.4; m.quad(v3(hx * 0.9, y - 60, q), v3(-hx * 0.9, y - 60, q), v3(-hx * 0.9, y, q), v3(hx * 0.9, y, q), r(), 0.02, r() + hx / 26, 0.98); }); }
  // Einzelheiten nur für die Nähe: Vorbauten, Rohrbündel, Betongesimse. Erst was sperrig ist
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) {
    const w = 3 + 3 * r(); const px = (r() * 2 - 1) * (hx * 0.92 - w); const y = road + 5 + 70 * r(); const q = y < top - 8 ? backing(bodies, px - w, px + w, y - 2.6, y + 2.6, 0.9) : null;
    if (q && put(f, 'anbau', () => f.style(facade(d, r, L.Office, 1.2)).box(px, y, q.far - 1.8, w, 2.6, 1.8, { floor: true }))) { hold(px + w - 0.3, y, q.near - 0.3, q.far + 0.3); break; }
  }
  for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) {
    const w = 1.2 + 2.0 * r(); const px = (r() * 1.7 - 0.85) * hx; const h = 40 + 70 * r(); const y0 = road - 40 + 30 * r(); const q = backing(bodies, px - w, px + w, y0, y0 + h, 1.2);
    if (q && put(f, 'anbau', () => f.style({ layer: L.Tech, body: DARK.steel, a: N.amber, ai: 1 }).box(px, y0 + h / 2, (q.near - w + q.far + 0.2) / 2, w, h / 2, (q.far + 0.2 - q.near + w) / 2, {}))) break;
  }
  for (let y = road + 8 + 12 * r(); y < Math.min(top - 6, road + 95); y += 17 + 16 * r()) {
    const q = backing(bodies, -hx * 0.95, hx * 0.95, y - 0.9, y + 0.9, 0.5) ?? null; if (!q) continue;
    f.stand(x, 0, z, rx, rz); city.put(f, () => { f.style({ layer: L.Tech, body: DARK.concrete, a: N.amber, ai: 1.4 }).box(0, y, q.near - 0.9, hx * 0.96, 0.9, 0.9); });
  }
}

/** Platz für einen Turm, in dem eine Straße endet. */
export interface Seat { x: number; z: number; t: Vector3; size: number }
/** Sucht Platz am Ende `p` einer Straße, die in Richtung `t` weiterliefe. */
export function seat(city: City, p: Vector3, t: Vector3, owner: number, sizes: readonly number[] = [24, 17], rise = 60): Seat | null {
  if (city.roofLimit(p.x, p.z) < p.y + 20) return null;
  for (const size of sizes) {
    const x = p.x + t.x * (size - 5); const z = p.z + t.z * (size - 5);
    if (city.roofLimit(x, z) > p.y + 20 && city.corridor.lowest(x, z, -t.z, t.x, size, size, GROUND, 5) === Infinity && !city.solids.hit({ ...plot(x, z, -t.z, t.x, size, size, p.y + rise), owner })) return { x, z, t, size };
  }
  return null;
}
/** Baut den Endturm. Die Straße steckt 5 m tief in seiner untersten Stufe. */
export function endTower(city: City, { x, z, t, size }: Seat, p: Vector3, owner: number, d: District, r: Rng, rise: readonly [number, number] = [24, 60]): void {
  tower(city, { x, z, rx: -t.z, rz: t.x, hx: size, hz: size, top: p.y + rise[0] + (rise[1] - rise[0]) * r(), road: p.y, s: city.nearest(x, z).s, d }, r, false, { plain: true, owner }); city.plan.take(x, z, -t.z, t.x, size, size);
  city.anchors.push({ what: 'Bahn', a: p.clone().addScaledVector(t, -14).setY(p.y - 1.4), b: p.clone().addScaledVector(t, 4).setY(p.y - 1.4) });
}

/** Bauplatz als Kasten vom Grund bis zum Dach. */
const plot = (x: number, z: number, rx: number, rz: number, hx: number, hz: number, top: number): Solid => ({ kind: 'turm', owner: 0, x, z, rx, rz, hx, hz, y0: GROUND, y1: top });

/** Seitliche Abstände für besondere Abschnitte, null = keine Türme an dieser Seite. */
type Setback = (s: number, side: number) => { back: number; tall?: number } | null;

/** Straßenschlucht: Türme dicht an dicht zu beiden Seiten der Strecke. */
export function buildCanyon(city: City, setback: Setback): void {
  const r = makeRandom(4711);
  for (const side of [-1, 1]) {
    let s = 0;
    while (s < city.track.length - 20) {
      const len = 34 + 34 * r(); const mid = s + len / 2; s += len + (r() < 0.25 ? 12 + 16 * r() : 2 + 5 * r());
      const rule = setback(mid, side);
      if (!rule) continue;
      const f = city.frame(mid); const d = city.district(mid);
      const out = flatSide(f).multiplyScalar(side);
      let hx = len / 2; let hz = 15 + 14 * r();
      const rise = d.rise[0] + (d.rise[1] - d.rise[0]) * r() ** 1.4 * (rule.tall ?? 1);
      let off = f.width / 2 * Math.abs(f.right.x * out.x + f.right.z * out.z) + rule.back + hz;
      // Dicht an die Straße: passt der Turm nicht, erst schmaler, dann unter eine Hochstraße geduckt, dann weiter weg
      place: for (let i = 0; i < 22; i++, off += 4) for (const [kx, kz] of [[1, 1], [0.72, 0.8], [0.5, 0.62]] as const) {
        const wx = hx * kx; const wz = hz * kz; const c = off - hz + wz; const x = f.pos.x + out.x * c; const z = f.pos.z + out.z * c;
        if (city.corridor.lowest(x, z, out.z, -out.x, wx, wz, GROUND, 5) < Infinity) continue;
        let top = f.pos.y + rise; let hit: Solid | null = null;
        for (let k = 0; k < 4 && (hit = city.solids.hit(plot(x, z, out.z, -out.x, wx, wz, top))); k++) { if (hit.y0 < f.pos.y + 24) break; top = hit.y0 - (hit.kind === 'bahn' ? 9 : 3); }
        if (hit) continue;
        city.plan.take(x, z, out.z, -out.x, wx, wz); hx = wx; hz = wz;
        tower(city, { x, z, rx: out.z, rz: -out.x, hx, hz, top, road: f.pos.y, s: mid, d }, r, true);
        break place;
      }
    }
  }
}

/** Setzt schmale Türme in Lücken der Schlucht: [s von, s bis, Seite]. */
export function buildFill(city: City, gaps: readonly (readonly [number, number, number, number?])[]): void {
  const r = makeRandom(6120);
  for (const [s0, s1, side, from = 0] of gaps) for (let s = s0, n = 0; s < s1; s += 16) {
    const f = city.frame(s); const out = flatSide(f).multiplyScalar(side); const d = city.district(s); const rise = 70 + 60 * r();
    place: for (let off = from || f.width / 2 + 14; off < Math.max(96, from + 20); off += 6) for (const [hx, hz] of [[19, 17], [14, 13], [10, 10]] as const) {
      const c = off + hz; const x = f.pos.x + out.x * c; const z = f.pos.z + out.z * c; const top = Math.min(f.pos.y + rise + off * 0.7, city.roofLimit(x, z));
      if (top < f.pos.y + 40 || city.corridor.lowest(x, z, out.z, -out.x, hx, hz, GROUND, 5) < Infinity || city.solids.hit(plot(x, z, out.z, -out.x, hx, hz, top))) continue;
      city.plan.take(x, z, out.z, -out.x, hx, hz); tower(city, { x, z, rx: out.z, rz: -out.x, hx, hz, top, road: f.pos.y, s, d }, r, !from); n++; s += hx * 2; break place;
    }
  }
}

/** Füllt die Blöcke des Straßenrasters bis zum Dunst. Unter der Strecke bleiben niedrige Dächer. */
export function buildBlocks(city: City, block: number, reach: number): void {
  const r = makeRandom(815);
  const sites: { d: number; x: number; z: number; s: number; y: number }[] = [];
  /** Steht der Punkt nahe an der Strecke in einer Lücke der ersten Reihe? */
  const open = (x: number, z: number): number => { const n = city.nearest(x, z); if (n.d > 190) return Infinity; const f = city.frame(n.s); const o = flatSide(f); return city.window(n.s, (x - f.pos.x) * o.x + (z - f.pos.z) * o.z < 0 ? -1 : 1) ? (n.d < 90 ? -Infinity : n.y - 12) : Infinity; };
  for (let i = -14; i < 34; i++) for (let k = -30; k < 22; k++) {
    const x = (i + 0.5) * block; const z = (k + 0.5) * block; const n = city.nearest(x, z);
    if (n.d < reach) sites.push({ d: n.d, x, z, s: n.s, y: n.y });
  }
  // Nahe Häuser zuerst: sie verdecken die ferneren, das spart Füllrate
  sites.sort((a, b) => a.d - b.d);
  for (const q of sites) {
    const far = q.d > 420; const d = city.district(q.s);
    const cells = far ? 1 : 2; const size = (block - 26) / cells;
    for (let a = 0; a < cells; a++) for (let c = 0; c < cells; c++) {
      if (!far && r() < 0.12) continue;
      const x = q.x + (a - (cells - 1) / 2) * size; const z = q.z + (c - (cells - 1) / 2) * size;
      const hx = size * (0.36 + 0.12 * r()); const hz = size * (0.36 + 0.12 * r());
      if (city.plan.taken(x, z, 1, 0, hx, hz)) continue;
      const base = far ? 150 + 230 * r() ** 1.5 + (r() < 0.12 ? 190 : 0) : 130 + 270 * r() ** 1.6;
      const low = city.corridor.lowest(x, z, 1, 0, hx, hz, GROUND, 6);
      const top = Math.min(GROUND + base, low - 10, far ? Infinity : open(x, z));
      if (top < GROUND + 25) continue;
      if (city.solids.hit(plot(x, z, 1, 0, hx, hz, top))) continue;
      city.plan.take(x, z, 1, 0, hx, hz);
      tower(city, { x, z, rx: 1, rz: 0, hx, hz, top, road: q.y, s: q.s, d }, r, false);
    }
  }
}
