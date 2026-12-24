import type { Vector3 } from 'three';
import { L, type LayerId } from './atlas';
import { GROUND, Mode, makeRandom, polygon, type Batch, type Style } from './batch';
import { City, solid, v3 } from './kit';
import { DARK, N, type District, type RGB } from './palette';
import { Plan, plot, seedOf, waist, type House } from './plan';
import { ROOF, TYPES, skinOf, type Body, type Roof } from './types';

type Rng = () => number;
const pick = <T,>(r: Rng, a: readonly T[]): T => a[Math.min(a.length - 1, Math.floor(r() * a.length))]!;
const BODIES = [DARK.wall, DARK.slate, DARK.soot, DARK.rust, DARK.steel] as const;
const FACADES: readonly LayerId[] = [L.Hab, L.Hab, L.Ribbon, L.Ribbon, L.Fins, L.Fins, L.Glass, L.Block, L.Module];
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

/** Antennengruppe und Aufbauten auf einem Dach. Alles bleibt innerhalb der Dachfläche. */
function crown(city: City, site: House, roof: Roof, r: Rng): void {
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

/** Straßenseite des Turms an der Stelle (px, y) als z-Wert, oder NaN, wenn dort keine Wand steht. */
export function front(bodies: readonly Body[], px: number, y: number): number {
  let best = Infinity;
  for (const { poly, y0, y1, scale, open } of bodies) {
    if (open || y < y0 || y > y1) continue; const k = scale?.(y) ?? 1; const x = px / k;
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

/** Baut ein Haus nach Plan. Alles Zufällige daran kommt aus seinem eigenen Platz. */
export function tower(city: City, h: House, owner = city.solids.owner()): readonly Body[] {
  const { x, z, rx, rz, hx, hz, d, top, road, body } = h; const r = makeRandom(h.seed); const b = city.massAt(x, z, d).stand(x, 0, z, rx, rz); const near = h.dist < 130 && top > road;
  // Einzelne Türme sind fast unbeleuchtet und stehen als reine Masse zwischen den hellen
  const power = (r() < 0.14 && !h.lit ? 0.18 : 0.72 + 0.4 * r()) * (h.street ? 0.9 : 1); const main = skinOf(d, r, h.layer, body, power); const others = TYPES[h.type].layers[h.variant]!; const second = skinOf(d, r, others[(others.indexOf(h.layer) + 1) % others.length]!, body, power * 1.05);
  // Helles Tragwerk vor dunklem Körper und umgekehrt
  const pale = body[0] + body[1] + body[2] > 0.55; const trim: RGB = pale ? [0.105, 0.112, 0.135] : [0.250, 0.258, 0.275];
  const { bodies, roof } = TYPES[h.type].build({ b, hx, hz, top, road: waist(h), r, variant: h.variant, slot: h.slot, near, main, second, trim, glow: h.glow ?? (r() < 0.65 ? d.key : d.second), u0: Math.floor(r() * 16) / 16, fine: (build) => { if (!near) return; const f = city.fineAt(x, z, d).stand(x, 0, z, rx, rz); city.put(f, () => build(f)); } });
  b.at(null);
  for (const q of bodies) {
    // Eingetragen wird der volle Umriss, als Wand für Stege zählt bei runden Grundrissen nur der Kern
    const xs = q.poly.map((p) => p[0]); const zs = q.poly.map((p) => p[1]); const k = q.scale ? Math.max(...[0, 0.25, 0.5, 0.75, 1].map((e) => q.scale!(q.y0 + (q.y1 - q.y0) * e))) : 1;
    const x0 = Math.min(...xs); const x1 = Math.max(...xs); const z0 = Math.min(...zs); const z1 = Math.max(...zs); const cx = (x0 + x1) / 2; const cz = (z0 + z1) / 2; const wx = x + rx * cx - rz * cz; const wz = z + rz * cx + rx * cz;
    city.solids.add({ kind: 'turm', owner, x: wx, z: wz, rx, rz, hx: ((x1 - x0) / 2) * k, hz: ((z1 - z0) / 2) * k, y0: q.y0, y1: q.y1 });
    const core = q.core ?? 1; if (!q.open) city.wall({ x: wx, z: wz, rx, rz, hx: ((x1 - x0) / 2) * core, hz: ((z1 - z0) / 2) * core, y0: q.y0, y1: q.y1 });
  }
  if (top - GROUND > 150 && top > road + 30) crown(city, h, roof, r);
  // Schilder und Vorbauten kommen erst, wenn alle Stege an ihren Wänden sitzen
  if (h.street) { const own = makeRandom(seedOf(x, z, 9)); city.later.push(() => dress(city, h, bodies, owner, own)); }
  return bodies;
}

/** Schilder, Leuchtbänder, Rohre und nasser Glanz an der Straßenseite. Schilder hängen nur, wo hinter ihnen Wand steht. */
function dress(city: City, site: House, bodies: readonly Body[], owner: number, r: Rng): void {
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
    if (q && put(f, 'anbau', () => f.style(skinOf(d, r, L.Office, site.body, 1.1)).box(px, y, q.far - 1.8, w, 2.6, 1.8, { floor: true }))) { hold(px + w - 0.3, y, q.near - 0.3, q.far + 0.3); break; }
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
  const top = p.y + rise[0] + (rise[1] - rise[0]) * r(); const n = city.nearest(x, z);
  const h: House = { x, z, rx: -t.z, rz: t.x, hx: size, hz: size, limit: top, top, road: p.y - 8, s: n.s, side: 1, dist: n.d, d, row: 2, street: false, seed: seedOf(x, z), level: 0, type: 'Stufenblock', variant: 1, layer: L.Module, body: d.bodies[1], fixed: true };
  tower(city, h, owner); city.plan.take(x, z, -t.z, t.x, size, size); city.fixed.push(h);
  city.anchors.push({ what: 'Bahn', a: p.clone().addScaledVector(t, -14).setY(p.y - 1.4), b: p.clone().addScaledVector(t, 4).setY(p.y - 1.4) });
}

/** Baut alle Häuser: erst Plätze sammeln, dann planen, dann bauen. */
export function buildHouses(city: City, plan: Plan): void {
  for (const h of city.fixed) plan.add({ ...h, limit: h.top });
  plan.assign(); for (const h of plan.houses) { if (!h.fixed) tower(city, h); city.houses.push(h); }
}
