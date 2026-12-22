import type { Vector3 } from 'three';
import { L, TILE, type LayerId } from './atlas';
import { GROUND, Mode, chamfer, makeRandom, polygon, rect, rounded, type Batch, type Style } from './batch';
import { City, flatSide, solid, v3 } from './kit';
import { DARK, N, type District, type RGB } from './palette';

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
  const z0 = z - w; const y1 = y + h; const u0 = (col % 4) / 4 + 0.004; const u1 = u0 + 0.242; const v1 = v0 + h / (4 * w);
  const lit = col % 4 === 0;
  b.style({ layer: col < 4 ? L.ColumnA : L.ColumnB, body: DARK.steel, a: c, ai: lit ? 1.25 : 2.6, b: c2, bi: 2.2, mode: scroll ? Mode.ScrollV : Mode.None, rate: scroll });
  b.quad(v3(x + 0.6, y, z), v3(x + 0.6, y, z0), v3(x + 0.6, y1, z0), v3(x + 0.6, y1, z), u0, v0, u1, v1);
  b.quad(v3(x - 0.6, y, z0), v3(x - 0.6, y, z), v3(x - 0.6, y1, z), v3(x - 0.6, y1, z0), u0, v0, u1, v1);
  b.style(solid(c, 1.6));
  b.quad(v3(x + 0.6, y, z0), v3(x - 0.6, y, z0), v3(x - 0.6, y1, z0), v3(x + 0.6, y1, z0), 0, 0, 1, 1);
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
  // Kasten dahinter, damit die Tafel Dicke hat
  b.style({ layer: L.Tech, body: DARK.steel }).box(x, y + h / 2, z + 0.7, w / 2 + 0.3, h / 2 + 0.3, 0.6, {});
}

/** Antennengruppe und Aufbauten auf einem Dach. */
function crown(city: City, site: Site, y: number, hx: number, hz: number, r: Rng): void {
  const { d } = site; const f = city.fineAt(site.x, site.z, d);
  const n = 2 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const x = (r() - 0.5) * hx * 1.3; const z = (r() - 0.5) * hz * 1.3; const h = 5 + r() * 9;
    f.stand(site.x, 0, site.z, site.rx, site.rz);
    city.put(f, () => f.style({ ...ROOF, ai: 0.9 }).box(x, y + h / 2 - 1, z, 2 + r() * 5, h / 2, 2 + r() * 5, { floor: false }));
  }
  const m = city.massAt(site.x, site.z, d);
  const k = 1 + Math.floor(r() * 3);
  for (let i = 0; i < k; i++) {
    const x = (r() - 0.5) * hx; const z = (r() - 0.5) * hz; const h = 18 + r() * 44;
    m.stand(site.x, 0, site.z, site.rx, site.rz);
    if (!city.put(m, () => m.style({ layer: L.Tech, body: DARK.steel }).prism(polygon(3, 0.9), [y - 1, y + h], { shape: (q) => (q > y ? [0.25, 0.25, x, z] : [1, 1, x, z]), cap: false }))) continue;
    const p = v3(site.x + site.rx * x - site.rz * z, y + h, site.z + site.rz * x + site.rx * z);
    if (city.corridor.hit(p.x, p.y, p.z, false, 3) < 0) city.streaks.lamp(p, N.red, 3.2, 1.7, 0.42, r());
  }
}

/** Ein Turm. `street` = steht direkt an der Strecke und bekommt Schilder und Einzelheiten. */
export function tower(city: City, site: Site, r: Rng, street: boolean): void {
  site.top = Math.min(site.top, city.roofLimit(site.x, site.z));
  const { x, z, rx, rz, hx, hz, d } = site;
  if (street) city.wall({ x, z, rx, rz, hx, hz, top: site.top });
  const b = city.massAt(x, z, d); const at = (q: Batch): Batch => q.stand(x, 0, z, rx, rz);
  const top = site.top; const h = top - GROUND;
  const key = r() < 0.6 ? d.key : d.second; const main = facade(d, r, pick(r, street ? STREET : FACADES), street ? 0.8 : 1); const u0 = Math.floor(r() * 16) / 16;
  const kind = r(); const tall = h > 210;
  at(b);
  let faceZ = hz; let roofX = hx; let roofZ = hz; let roof = top;

  if (street && r() < 0.42) {
    // Rundbau: runde Ecken, umlaufende Betonbrüstungen, oben ein zurückgesetztes Geschoss
    const round = (q: number): [number, number][] => rounded(hx * q, hz * q, Math.min(hx, hz) * 0.62 * q, 3);
    const st: Style = { ...main, layer: L.Office, body: DARK.concrete, a: r() < 0.75 ? N.office : N.ice, ai: 0.85 + 0.35 * r(), b: N.cyan, bi: 0.9 };
    const y1 = Math.max(site.road + 12, top - 16 - 20 * r());
    b.style(st).prism(round(1), rows(GROUND, Math.min(y1, top - 4)), { u0, capStyle: ROOF, tile: 40 });
    b.style(facade(d, r, L.Ribbon, 1.2)).prism(round(0.72), [Math.min(y1, top - 4), top], { capStyle: ROOF });
    roofX = hx * 0.5; roofZ = hz * 0.5;
    const f = city.fineAt(x, z, d); const step = 10;
    for (let y = Math.ceil((site.road - 22) / step) * step; y < Math.min(y1 - 3, site.road + 62); y += step) {
      f.stand(x, 0, z, rx, rz);
      city.put(f, () => f.style({ layer: L.Girder, body: DARK.concrete }).prism(round(1.055), [y - 0.6, y + 1.7], { floor: true, stretch: true, capStyle: { layer: L.Tech, body: DARK.concrete } }));
    }
    at(b);
  } else if (kind < 0.30 || !tall) {
    // Gestufter Block: jede Stufe springt zurück, Kanten leuchten
    const steps = tall ? 2 + Math.floor(r() * 2) : 1 + Math.floor(r() * 2);
    let y = GROUND; let ax = hx; let az = hz;
    for (let i = 0; i < steps; i++) {
      const y1 = i === steps - 1 ? top : y + (top - y) * (0.55 + 0.2 * r());
      const poly = i === 0 && r() < 0.4 ? chamfer(ax, az, Math.min(ax, az) * 0.28) : rect(ax, az);
      const st = i === 0 ? main : facade(d, r); b.style(st).prism(poly, rows(y, y1), { u0, capStyle: ROOF, tile: tileOf(st) });
      if (i === steps - 1 && r() < 0.10) rim(b, poly, y1, key, 1.6);
      y = y1; roofX = ax; roofZ = az; ax *= 0.62 + 0.2 * r(); az *= 0.62 + 0.2 * r();
    }
  } else if (kind < 0.50) {
    // Salzkristall: verwachsene Quader verschiedener Höhe
    const n = 3 + Math.floor(r() * 2);
    for (let i = 0; i < n; i++) {
      const sx = i & 1 ? 1 : -1; const sz = i & 2 ? 1 : -1; const k = i === 0 ? 1 : 0.42 + 0.48 * r();
      const ax = hx * (i === 0 ? 0.62 : 0.5); const az = hz * (i === 0 ? 0.62 : 0.5);
      const poly = rect(ax, az, sx * (hx - ax), sz * (hz - az));
      const y1 = GROUND + (h - 22) * k;
      const st = i === 0 ? main : facade(d, r); b.style(st).prism(poly, rows(GROUND, y1), { u0: u0 + i * 0.25, capStyle: ROOF, tile: tileOf(st) });
      if (i === 1 && r() < 0.18) b.style(solid(d.second, 1.6)).prism(rect(ax + 0.5, az + 0.5, sx * (hx - ax), sz * (hz - az)), [y1 - 1.1, y1], { cap: false, stretch: true });
      const q = 0.62; const y2 = y1 + 7 + 14 * r();
      b.style(facade(d, r, L.Ribbon, 1.3)).prism(rect(ax * q, az * q, sx * (hx - ax), sz * (hz - az)), [y1, y2], { capStyle: ROOF });
      if (i === 0) { roof = y2; roofX = ax * q; roofZ = az * q; }
    }
  } else if (kind < 0.64) {
    // Rumpf: elliptischer Grundriss, oben und unten schlanker, mit Kielflosse
    const poly = polygon(12, hx, hz); const ys = [GROUND, GROUND + h * 0.25, GROUND + h * 0.5, GROUND + h * 0.76, top];
    const w = (y: number): number => 0.62 + 0.38 * Math.sin(Math.PI * Math.min(1, ((y - GROUND) / h) * 0.86 + 0.14));
    b.style({ ...main, layer: pick(r, [L.Fins, L.Ribbon, L.Glass]) }).prism(poly, ys, { shape: (y) => [w(y), w(y), 0, 0], u0, capStyle: ROOF });
    if (r() < 0.4) for (const q of [0.76]) { const y = GROUND + h * q; const k = w(y); b.style(solid(key, 2)).prism(poly.map(([a, c]) => [a * k * 1.03, c * k * 1.03] as const), [y, y + 2], { cap: false, stretch: true }); }
    roofX = hx * 0.5; roofZ = hz * 0.5; faceZ = hz * 0.98;
  } else if (kind < 0.80) {
    // Überhang: schmaler Schaft, breiter Kopf mit erleuchteter Unterseite
    const neck = Math.max(site.road + 34, GROUND + h * 0.6); const q = 0.68;
    const y1 = Math.min(neck, top - 30);
    b.style(main).prism(rect(hx * q, hz * q), rows(GROUND, y1), { u0, cap: false, tile: tileOf(main) });
    b.style({ layer: L.Under, body: DARK.steel, a: N.office, ai: 0.5 }).prism(rect(hx, hz), [y1, y1 + 2], { floor: true, cap: false });
    b.style(facade(d, r)).prism(rect(hx, hz), rows(y1 + 2, top), { u0, capStyle: ROOF });
    if (r() < 0.25) rim(b, rect(hx, hz), y1 + 2.4, key, 1.7, 1.2);
    faceZ = hz * q;
  } else {
    // Zwillinge mit Verbindungsstegen
    const poly = (s: number): [number, number][] => rect(hx * 0.4, hz, s * hx * 0.6, 0);
    const y1 = top - 20 - 50 * r();
    b.style(main).prism(poly(-1), rows(GROUND, top), { u0, capStyle: ROOF, tile: tileOf(main) });
    b.style(main).prism(poly(1), rows(GROUND, y1), { u0: u0 + 0.5, capStyle: ROOF, tile: tileOf(main) });
    for (let y = site.road + 20 + 20 * r(); y < y1 - 10; y += 44) b.style(facade(d, r, L.Ribbon, 1.5)).box(0, y, 0, hx * 0.25, 3, hz * 0.4, {});
    roofX = hx * 0.38; roofZ = hz * 0.8;
  }
  b.at(null);
  if (h > 150 && top > site.road + 30) crown(city, { ...site, x: x, z: z }, roof, roofX, roofZ, r);
  if (street) dress(city, site, faceZ, r);
}

/** Schilder, Leuchtbänder, Rohre und nasser Glanz an der Straßenseite. */
function dress(city: City, site: Site, faceZ: number, r: Rng): void {
  const { x, z, rx, rz, hx, d, road } = site;
  const m = city.massAt(x, z, d); const f = city.fineAt(x, z, d);
  const put = (b: Batch, build: () => void): boolean => { b.stand(x, 0, z, rx, rz); return city.put(b, build); };
  const neon = (i: number): RGB => d.neon[i % d.neon.length]!;
  const seed = Math.floor(r() * 97); const wall = -faceZ;
  // Senkrechte Schildsäulen, mehrere je Turm, in der Tiefe gestaffelt
  const n = 2 + Math.floor(r() * 2);
  let shown = 0;
  for (let i = 0; i < n; i++) {
    const px = -hx * 0.92 + ((i + 0.3 * r()) / Math.max(1, n - 1)) * hx * 1.8;
    const w = 3.2 + 4.8 * r() * r(); const h = Math.min(site.top - road - 8, w * (3.4 + 4 * r()));
    if (h < 10) continue;
    const y = road + (i % 2 ? 18 + 34 * r() : 2 + 12 * r());
    const col = Math.floor(r() * 8); const c = neon(seed + i); const c2 = neon(seed + i + 2); const v0 = Math.floor(r() * 4) / 4;
    const make = (k: number) => () => blade(m, px, y, wall, w * k, h, c, c2, col, v0, r() < 0.2 ? 0.06 : 0);
    if (put(m, make(1)) || put(m, make(0.6))) { if (shown++ < 3) city.passers.push(city.track.wrap(site.s + px)); }
    // Ein zweites, tieferes Schild unter Fahrbahnhöhe füllt den Blick nach unten
    if (i % 3 === 0) if (r() < 0.5) put(m, () => blade(m, px + 2, road - 60 - 30 * r(), wall, 6 + 3 * r(), 40, neon(seed + i + 1), c, (col + 3) % 8, 0));
  }
  // Hohe Bildtafel in Cyan oder Magenta, dann Schildwand oder Laufschrift
  if (r() < 0.52) {
    const w = 13 + 10 * r(); const i = Math.floor(r() * 4); const px = (r() - 0.5) * (hx * 2 - w);
    for (const k of [1, 0.75]) if (put(m, () => banner(m, px, road + 22 + 26 * r(), wall - 1.2, w * k, i, seed % 3 === 0 ? N.cyan : N.magenta, seed % 3 === 0 ? N.pink : N.ice))) break;
  } else if (r() < 0.34 && hx > 14) {
    const w = Math.min(hx * 1.5, 18 + 22 * r());
    put(m, () => board(m, (r() - 0.5) * (hx * 2 - w), road + 26 + 40 * r(), wall - 0.8, w, w, neon(seed + 3), neon(seed + 5), Math.floor(r() * 7), r()));
  } else if (r() < 0.3) {
    // Laufschrift über die ganze Front
    const y = road + 14 + 30 * r(); const row = Math.floor(r() * 4) / 4; const w = hx * 1.8;
    put(m, () => { m.style({ layer: L.Ticker, body: DARK.steel, a: neon(seed + 1), ai: 2.4, b: neon(seed + 2), bi: 2.4, mode: Mode.ScrollU, rate: 0.05 + 0.05 * r() }); m.quad(v3(w / 2, y, wall - 0.7), v3(-w / 2, y, wall - 0.7), v3(-w / 2, y + 5.5, wall - 0.7), v3(w / 2, y + 5.5, wall - 0.7), 0, row, w / 22, row + 0.25); });
  }
  // Nasser Glanz am Turmfuß und auf Fahrbahnhöhe
  m.stand(x, 0, z, rx, rz);
  put(m, () => { m.style({ layer: L.Wet, body: DARK.soot, a: neon(seed), ai: 0.4, b: neon(seed + 1), bi: 0.4 }); const y = road - 30; m.quad(v3(hx * 0.98, y - 60, wall - 0.4), v3(-hx * 0.98, y - 60, wall - 0.4), v3(-hx * 0.98, y, wall - 0.4), v3(hx * 0.98, y, wall - 0.4), r(), 0.02, r() + hx / 26, 0.98); });
  // Einzelheiten nur für die Nähe: Betongesimse, Rohrbündel, Vorbauten
  for (let y = road + 8 + 12 * r(); y < Math.min(site.top - 6, road + 95); y += 17 + 16 * r()) {
    put(f, () => { f.style({ layer: L.Tech, body: DARK.concrete, a: N.amber, ai: 1.4 }).box(0, y, wall - 0.9, hx * 0.96, 0.9, 0.9); });
  }
  for (let i = 0; i < 3; i++) {
    const px = (r() * 1.7 - 0.85) * hx; const w = 1.2 + 2.4 * r(); const y = road - 40 + 30 * r(); const h = 60 + 70 * r();
    put(f, () => f.style({ layer: L.Tech, body: DARK.steel, a: N.amber, ai: 1 }).box(px, Math.min(site.top, y + h) - h / 2, wall - w * 0.6, w, h / 2, w * 0.6, {}));
  }
  for (let i = 0; i < 4; i++) {
    const px = (r() * 1.6 - 0.8) * hx; const y = road + 5 + 70 * r(); const w = 3 + 3 * r();
    if (y < site.top - 8) put(f, () => f.style(facade(d, r, L.Office, 1.2)).box(px, y, wall - 1.8, w, 2.6, 1.8, { floor: true }));
  }
}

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
      const hx = len / 2; const hz = 15 + 14 * r();
      const rise = d.rise[0] + (d.rise[1] - d.rise[0]) * r() ** 1.4 * (rule.tall ?? 1);
      let off = f.width / 2 * Math.abs(f.right.x * out.x + f.right.z * out.z) + rule.back + hz;
      for (let i = 0; i < 15; i++, off += 6) {
        const x = f.pos.x + out.x * off; const z = f.pos.z + out.z * off;
        if (city.corridor.lowest(x, z, out.z, -out.x, hx, hz, GROUND, 5) < Infinity) continue;
        if (city.plan.taken(x, z, out.z, -out.x, hx * 0.8, hz * 0.8)) continue;
        city.plan.take(x, z, out.z, -out.x, hx, hz);
        tower(city, { x, z, rx: out.z, rz: -out.x, hx, hz, top: f.pos.y + rise, road: f.pos.y, s: mid, d }, r, true);
        break;
      }
    }
  }
}

/** Füllt die Blöcke des Straßenrasters bis zum Dunst. Unter der Strecke bleiben niedrige Dächer. */
export function buildBlocks(city: City, block: number, reach: number): void {
  const r = makeRandom(815);
  const sites: { d: number; x: number; z: number; s: number; y: number }[] = [];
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
      const top = Math.min(GROUND + base, low - 10);
      if (top < GROUND + 25) continue;
      city.plan.take(x, z, 1, 0, hx, hz);
      tower(city, { x, z, rx: 1, rz: 0, hx, hz, top, road: q.y, s: q.s, d }, r, false);
    }
  }
}
