import type { LayerId } from './atlas';
import { GROUND, makeRandom } from './batch';
import { City, flatSide } from './kit';
import { N, type District, type RGB } from './palette';
import { ALLEY } from './roads';
import { Solids, type Solid } from './solids';
import { gateLegs, gateSpan, TYPES, TYPE_NAMES, type TypeName } from './types';

/** Ein Haus im Bebauungsplan: erst der Platz, dann Höhe, Bautyp und Fassade mit Blick auf die Nachbarn. */
export interface House {
  x: number; z: number;
  /** Richtung der Fassade. Lokales -z zeigt zur Straße. */
  rx: number; rz: number;
  hx: number; hz: number;
  /** Höchste erlaubte und gebaute Dachhöhe. */
  limit: number; top: number;
  /** Höhe der nächsten Fahrbahn. */
  road: number;
  s: number; side: number; dist: number; d: District;
  /** 1 = vorderstes Haus an der Strecke und höher als die Fahrbahn, 2 = dahinter, 3 = Skyline. */
  row: 1 | 2 | 3;
  /** Hängen Schilder an der Fassade? */
  street: boolean;
  /** Startwert aus dem Platz: so ändert ein Umbau keinen anderen Turm. */
  seed: number;
  /** 0 = niedrig, 1 = mittel, 2 = Hochpunkt. */
  level: 0 | 1 | 2;
  type: TypeName; variant: number; layer: LayerId; body: RGB;
  /** Farbe des Lichtschachts, sonst zieht das Haus sie selbst. */
  glow?: RGB;
  /** Verdeckt eine Straße und bleibt deshalb hoch, auch hinter einem Tor. */
  screen?: boolean;
  /** Schon gebaut, zählt nur noch als Nachbar. */
  fixed?: boolean;
  /** Höhe, aus der sich die Form ergibt, wenn sie nicht die Fahrbahn ist. */
  base?: number;
  /** Gestufter Block: Anteil einer Fuge an der Länge, siehe Draft. */
  slot?: number;
  /** Nie unbeleuchtet: das Haus steht direkt über dem Fahrer. */
  lit?: boolean;
}

/** Zufallsfolge aus einem Platz in der Ebene. */
export const seedOf = (x: number, z: number, salt = 0): number => (Math.imul(Math.round(x), 73856093) ^ Math.imul(Math.round(z), 19349663) ^ Math.imul(salt + 1, 83492791)) >>> 0;
/** Bauplatz als Kasten vom Grund bis zum Dach. */
export const plot = (x: number, z: number, rx: number, rz: number, hx: number, hz: number, top: number): Solid => ({ kind: 'turm', owner: 0, x, z, rx, rz, hx, hz, y0: GROUND, y1: top });

/** Höhe, ab der ein Haus seine Form zeigt: in der ersten Reihe die Fahrbahn, dahinter knapp die halbe Höhe, damit auch tiefe Dächer und die Skyline Gestalt haben. */
export const waist = (h: House): number => h.base ?? (h.row === 1 || h.fixed ? h.road : Math.min(h.road, GROUND + (h.top - GROUND) * 0.45));

/** Aus diesen Abständen sieht der Fahrer durch ein Torhaus, und so weit dahinter muss es frei sein. */
export const GATE = { from: [60, 90, 130, 180], beyond: 260, back: 0.12, clear: 0.45 } as const;

/** Blick des Fahrers durch die Öffnung eines Torhauses, aus `d` Metern Anfahrt: Anteil der Öffnung, den Häuser davor verdecken (`front`), den die eigenen Füße verdecken (`own`), und Häuser, die dahinter im Weg stehen, mit der tiefsten Sichtlinie an ihrem Platz. */
export function through(city: City, h: House, d: number, houses: readonly House[], variant = h.variant): { front: number; own: number; back: number; clear: number; behind: Map<House, number> } {
  const f = city.frame(city.track.wrap(h.s - d)); const ex = f.pos.x + f.up.x * 6; const ey = f.pos.y + f.up.y * 6; const ez = f.pos.z + f.up.z * 6; const base = waist(h); const { y1, half } = gateSpan(base, h.top, h.hz);
  let front = 0; let own = 0; let back = 0; const behind = new Map<House, number>(); const nu = 6; const nv = 5;
  // Schräg gesehen schließt eine lange Scheibe die eigene Öffnung
  const legs = gateLegs(h.hx, h.hz, variant).map(([lx, lz, hx, hz]) => ({ x: h.x + h.rx * lx - h.rz * lz, z: h.z + h.rz * lx + h.rx * lz, hx, hz }));
  for (let i = 0; i < nu; i++) for (let k = 0; k < nv; k++) {
    const q = half * (-0.9 + (1.8 * i) / (nu - 1)); const px = h.x - h.rz * q; const py = base + 3 + ((y1 - base - 7) * k) / (nv - 1); const pz = h.z + h.rx * q; const vx = px - ex; const vy = py - ey; const vz = pz - ez; const far = 1 + GATE.beyond / Math.hypot(vx, vz);
    let ahead = false; const after: [House, number][] = []; let a = 0; let b = 0;
    const clip = (m: number, v: number, w: number): void => { if (Math.abs(v) < 1e-9) { if (Math.abs(m) > w) a = Infinity; return; } const t0 = (-w - m) / v; const t1 = (w - m) / v; a = Math.max(a, Math.min(t0, t1)); b = Math.min(b, Math.max(t0, t1)); };
    const flat = (o: { x: number; z: number; hx: number; hz: number }, rx: number, rz: number): boolean => { const mx = ex - o.x; const mz = ez - o.z; a = 0; b = far; clip(mx * rx + mz * rz, vx * rx + vz * rz, o.hx); if (a < b) clip(mz * rx - mx * rz, vz * rx - vx * rz, o.hz); return a < b; };
    const shut = legs.some((o) => flat(o, h.rx, h.rz));
    for (const o of houses) {
      const mx = ex - o.x; const mz = ez - o.z; const w = o.hx + o.hz; if (o === h || (mx * vz - mz * vx) ** 2 > w * w * (vx * vx + vz * vz)) continue;
      const low = flat(o, o.rx, o.rz) ? ey + Math.min(vy * a, vy * b) : 0; if (a < b) clip(ey - (o.top + GROUND) / 2, vy, (o.top - GROUND) / 2);
      if (a < b) { if (a < 1) { ahead = true; break; } after.push([o, low]); }
    }
    if (ahead) front++; else if (shut) own++; else if (after.length) { back++; for (const [o, y] of after) behind.set(o, Math.min(y, behind.get(o) ?? Infinity)); }
  }
  const n = nu * nv; return { front: front / n, own: own / n, back: back / n, clear: 1 - (front + own + back) / n, behind };
}

/** Ein Lichtschlitz fällt auf: näher als `sight` steht nie ein zweiter im Bild. Ein Skelett braucht `apart` Meter von der Bande bis zur Wand, sonst sieht man nur Streben statt eines Hauses. */
export const SOLO = { sight: 250, step: 20 } as const;
export const SKELETON = { apart: 45 } as const;
/** Abstand der nächsten Hauswand zur Bande. */
export const clearance = (city: City, h: House): number => h.dist - city.frame(h.s).width / 2 - Math.max(h.hx, h.hz);
/** Stellen der Strecke, alle 20 m, von denen aus das Haus im Bild und näher als `SOLO.sight` steht. */
export function seenFrom(city: City, h: House): number[] {
  const out: number[] = []; if (h.top < h.road + 12) return out;
  for (let i = 0; i * SOLO.step < city.track.length; i++) { const f = city.view(i * SOLO.step); const dx = h.x - f.pos.x; const dz = h.z - f.pos.z; if (dx * dx + dz * dz > SOLO.sight ** 2 || h.top < f.pos.y + 5) continue; const ahead = dx * f.tangent.x + dz * f.tangent.z; if (ahead > 0 && Math.abs(dz * f.tangent.x - dx * f.tangent.z) < ahead * 1.6 + h.hx) out.push(i); }
  return out;
}
/** Sind zwei Farben im Vorbeiflug deutlich verschieden? */
export const unlike = (a: RGB, b: RGB): boolean => (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b)) < 0.82;

/** Regeln der ersten Reihe, gelten auch im Test. */
export const RULES = { window: 8, kinds: 5, share: 0.22, round: 0.12, across: 42 } as const;
/** Abfolge der Höhen: niedrig, mittel, ein Hochpunkt, dann wieder herunter. Nie im selben Takt. */
const RHYTHM = [0, 1, 2, 1, 0, 1, 1, 2, 1, 0, 2, 1] as const;
/** Hinter der Gasse setzt der Takt neu ein, je Seite: so ändert ein Haus mehr oder weniger darin nicht die ganze Stadt. Die zwei freien Plätze vor dem Ring zählen links mit. */
const AFTER = [11, 3] as const;
/**
 * Bestand: die abgenommenen Häuser der ersten Reihe außerhalb der Gasse, links und rechts, je Haus Streckenmeter, Bautyp (a = erster in TYPE_NAMES), Variante, Fassadenlage und Körperfarbe.
 * Der Löser rührt sie nur an, wenn sie gegen eine Regel verstoßen. So ändert ein Umbau an einer Stelle nicht die ganze Stadt.
 */
const STOCK = [
  '4f000 56a002 121e010 152j101 250b110 263a103 470j100 561f111 655e010 795b101 821d020 1099f113 1110b100 1314h010 1408j021 1492d010 1645c122 1671h011 1705i120 1919e010 1923b011 3323i100 3638c100 3738e021 3756f120 3967j101 3994a210 4026c112 4236b011 4309f110 4507h020 4510a002 4616e010 4642d113 4668h010 4742e011 5152a200 5287b011 5380d010 5383a001 5463e100 5905b120 5992f001 6201h120 6221d013 6322e121 6352f010 6446b120 6489h021 6724g100 7003c111 7017b000 7136h022 7265a100 7368c101 7511e120 7604h022 7697a200 7895b021 8067e010 8367c011 8377g100 8454j120 8629b021 8736f120 8754h011 8901e120 8994b111 9091j120 9406f012 9498h111 9521j020 9723d120 9744a101 9944j100 10038h021 10277d120 10509c011 10710d023 10802h020 11054b020 11079f121 11364b110 11387j111 11457e000 11489d101 11506b000 11579a111 11603e120 11619f111 11647b020 11675e011 11677f010 11699d001 11709b100 11783a212 11886e011 11914j020',
  '32g120 169b012 329e110 350a201 438g120 650f001 670b010 883e122 907j121 1015b000 1222d100 1469c011 1525i020 1549h101 1659j120 1674d111 1685b000 1729h102 1774c000 1876b120 3631j120 3730a111 3744c020 3972f021 4049e120 4182b111 4333j110 4475d010 4564h111 4608b110 4652a111 4678e100 5407h111 5434d120 5979h000 6007b011 6144e002 6247f120 6673h120 6850c011 7079e010 7290b111 7318c000 7344h121 7590g020 7925c012 7946b110 8160e101 8186a000 8224h111 8282c100 8727j020 8750e002 8785f020 8880h121 9006e020 9036f101 9071b000 9279h021 9355g100 9812a210 9827c121 9939d000 10473h101 10674j120 10773c112 10969b100 11250f010 11271e101 11362a000 11566b111 11654j020 11795e121 11890a002 11903f110',
].map((q) => new Map(q.split(' ').map((e) => { const [, s, t, v, layer, body] = /^(\d+)([a-j])(\d)(\d)(\d)$/.exec(e)!; return [Number(s), { type: TYPE_NAMES[t!.charCodeAt(0) - 97]!, variant: Number(v), layer: Number(layer), body: Number(body) }] as const; })));
const stock = (h: House): { type: TypeName; variant: number; layer: number; body: number } | undefined => (h.fixed ? undefined : STOCK[h.side < 0 ? 0 : 1]!.get(Math.round(h.s)));
const levelOf = (rise: number): 0 | 1 | 2 => (rise < 80 ? 0 : rise < 165 ? 1 : 2);

/** Seitliche Abstände für besondere Abschnitte, null = keine Türme an dieser Seite. */
export type Setback = (s: number, side: number) => { back: number } | null;

/** Sammelt Bauplätze, die weder die Strecke noch andere Bauteile noch einander berühren. */
export class Plan {
  readonly houses: House[] = [];
  private readonly lots = new Solids();
  private readonly city: City;
  constructor(city: City) { this.city = city; }

  free(p: Solid): Solid | null { return this.city.solids.hit(p) ?? this.lots.hit(p); }

  add(q: { x: number; z: number; rx: number; rz: number; hx: number; hz: number; limit: number; road: number; street: boolean } & Partial<House>): void {
    const { city } = this; const { x, z } = q; const n = city.nearest(x, z); const f = city.frame(n.s); const o = flatSide(f); const dx = x - f.pos.x; const dz = z - f.pos.z;
    // Die Rasterpunkte der Strecke liegen 40 m auseinander: genau genug ordnet erst der Versatz entlang der Fahrt
    const s = city.track.wrap(n.s + dx * -o.z + dz * o.x); const limit = Math.min(q.limit, city.roofLimit(x, z)); const front = limit > q.road + 12 && (n.d < 75 || q.street);
    if (!q.fixed) { this.lots.add({ ...plot(x, z, q.rx, q.rz, q.hx, q.hz, limit), owner: this.lots.owner() }); city.plan.take(x, z, q.rx, q.rz, q.hx, q.hz); }
    this.houses.push({ level: 1, type: 'Stufenblock', variant: 0, layer: TYPES.Stufenblock.layers[0]![0]!, body: city.district(s).bodies[0], ...q, limit, top: q.top ?? limit, s, side: dx * o.x + dz * o.z < 0 ? -1 : 1, dist: n.d, d: city.district(s), row: front ? 1 : n.d < 260 ? 2 : 3, seed: seedOf(x, z) });
  }

  /** Straßenschlucht: Plätze dicht zu beiden Seiten der Strecke. Jeder Platz zieht gleich viele Zahlen, damit die Reihe stabil bleibt. */
  canyon(setback: Setback): void {
    const { city } = this;
    for (const side of [-1, 1]) {
      const r = makeRandom(side < 0 ? 4711 : 1893); let s = side < 0 ? 0 : 22;
      while (s < city.track.length - 20) {
        const d = city.district(s); const len = 36 + 32 * r(); const mid = s + len / 2; const hz0 = 16 + 13 * r(); const loose = r() > d.dense; const gap = r(); s += len + (loose ? 14 + 18 * gap : 3 + 5 * gap);
        const rule = setback(mid, side); if (!rule) continue;
        const f = city.frame(mid); const out = flatSide(f).multiplyScalar(side); const hx = len / 2;
        let off = f.width / 2 * Math.abs(f.right.x * out.x + f.right.z * out.z) + rule.back + hz0; const rise = city.district(mid).rise[1] + 30;
        // Dicht an die Straße: passt der Turm nicht, erst schmaler, dann unter eine Hochstraße geduckt, dann weiter weg
        place: for (let i = 0; i < 22; i++, off += 4) for (const [kx, kz] of [[1, 1], [0.72, 0.8], [0.5, 0.62]] as const) {
          const wx = hx * kx; const wz = hz0 * kz; const c = off - hz0 + wz; const x = f.pos.x + out.x * c; const z = f.pos.z + out.z * c;
          if (city.corridor.lowest(x, z, out.z, -out.x, wx, wz, GROUND, 5) < Infinity) continue;
          let top = f.pos.y + rise; let hit: Solid | null = null;
          for (let k = 0; k < 4 && (hit = this.free(plot(x, z, out.z, -out.x, wx, wz, top))); k++) { if (hit.y0 < f.pos.y + 24) break; top = hit.y0 - (hit.kind === 'bahn' ? 9 : 3); }
          if (hit) continue;
          this.add({ x, z, rx: out.z, rz: -out.x, hx: wx, hz: wz, limit: top, road: f.pos.y, street: true }); break place;
        }
      }
    }
  }

  /** Schmale Türme in Lücken der Schlucht: [s von, s bis, Seite, Abstand]. */
  fill(gaps: readonly (readonly [number, number, number, number?])[]): void {
    const { city } = this;
    for (const [s0, s1, side, from = 0] of gaps) for (let s = s0; s < s1; s += 16) {
      const f = city.frame(s); const out = flatSide(f).multiplyScalar(side); const rise = 80 + 60 * makeRandom(Math.round(s) * 7 + side)();
      place: for (let off = from || f.width / 2 + 14; off < Math.max(96, from + 20); off += 6) for (const [hx, hz] of [[19, 17], [14, 13], [10, 10]] as const) {
        const c = off + hz; const x = f.pos.x + out.x * c; const z = f.pos.z + out.z * c; const top = Math.min(f.pos.y + rise + off * 0.7, city.roofLimit(x, z));
        if (top < f.pos.y + 40 || city.corridor.lowest(x, z, out.z, -out.x, hx, hz, GROUND, 5) < Infinity || this.free(plot(x, z, out.z, -out.x, hx, hz, top))) continue;
        this.add({ x, z, rx: out.z, rz: -out.x, hx, hz, limit: top, road: f.pos.y, street: !from, screen: from > 0 }); s += hx * 2; break place;
      }
    }
  }

  /** Füllt die Blöcke des Straßenrasters bis zum Dunst. Unter der Strecke bleiben niedrige Dächer. */
  blocks(block: number, reach: number): void {
    const { city } = this; const sites: { d: number; x: number; z: number; s: number; y: number }[] = [];
    /** Steht der Punkt nahe an der Strecke in einer Lücke der ersten Reihe? */
    const open = (x: number, z: number): number => { const n = city.nearest(x, z); if (n.d > 190) return Infinity; const f = city.frame(n.s); const o = flatSide(f); return city.window(n.s, (x - f.pos.x) * o.x + (z - f.pos.z) * o.z < 0 ? -1 : 1) ? (n.d < 90 ? -Infinity : n.y - 12) : Infinity; };
    for (let i = -14; i < 34; i++) for (let k = -30; k < 22; k++) {
      const x = (i + 0.5) * block; const z = (k + 0.5) * block; const n = city.nearest(x, z);
      if (n.d < reach) sites.push({ d: n.d, x, z, s: n.s, y: n.y });
    }
    // Nahe Häuser zuerst: sie verdecken die ferneren, das spart Füllrate
    sites.sort((a, b) => a.d - b.d);
    for (const q of sites) {
      const far = q.d > 420; const cells = far ? 1 : 2; const size = (block - 26) / cells;
      for (let a = 0; a < cells; a++) for (let c = 0; c < cells; c++) {
        const x = q.x + (a - (cells - 1) / 2) * size; const z = q.z + (c - (cells - 1) / 2) * size; const r = makeRandom(seedOf(x, z, 3));
        if (!far && r() < 0.12) continue;
        const hx = size * (0.36 + 0.12 * r()); const hz = size * (0.36 + 0.12 * r()); if (city.plan.taken(x, z, 1, 0, hx, hz)) continue;
        const base = far ? 150 + 230 * r() ** 1.5 + (r() < 0.12 ? 190 : 0) : 130 + 270 * r() ** 1.6;
        const top = Math.min(GROUND + base, city.corridor.lowest(x, z, 1, 0, hx, hz, GROUND, 6) - 10, far ? Infinity : open(x, z));
        if (top < GROUND + 25 || this.free(plot(x, z, 1, 0, hx, hz, top))) continue;
        this.add({ x, z, rx: 1, rz: 0, hx, hz, limit: top, road: q.y, street: false });
      }
    }
  }

  /** Erste Reihe einer Seite in Fahrtrichtung. */
  row(side: number): House[] { return this.houses.filter((h) => h.row === 1 && h.side === side).sort((a, b) => a.s - b.s); }

  /** Legt Höhen, Bautypen und Fassaden fest. */
  assign(): void {
    const len = this.city.track.length; const rows = [this.row(-1), this.row(1)]; const all = [...rows[0]!, ...rows[1]!];
    const apart = (a: House, b: House): number => { const q = Math.abs(a.s - b.s); return Math.min(q, len - q); };
    const across = new Map(all.map((h) => [h, all.filter((o) => o.side !== h.side && apart(h, o) < RULES.across)]));
    const ring = (row: House[], i: number): House => row[(i + row.length) % row.length]!;

    // Höhen im Rhythmus, die Seiten gegeneinander versetzt: gegenüber einem Hochpunkt steht selten ein zweiter
    rows.forEach((row, side) => row.forEach((h, i) => {
      if (h.fixed) { h.level = levelOf(h.top - h.road); return; }
      const [low, high] = h.d.rise; const q = makeRandom(h.seed)(); const want = RHYTHM[(i + side * 3 + (h.s > ALLEY.to ? AFTER[side]! : 0) + (side === 0 && h.s > ALLEY.ring[0] ? 2 : 0)) % RHYTHM.length]!;
      h.top = Math.min(h.limit, h.road + (want === 0 ? 46 + 26 * q : want === 1 ? 96 + 50 * q : Math.max(178, low + 80) + (high - Math.max(178, low + 80)) * q)); h.level = levelOf(h.top - h.road);
    }));
    // Durch ein Torhaus soll man Himmel sehen. Ein Platz taugt nur, wenn aus der Anfahrt kein Haus der ersten Reihe hinter der Öffnung steht und sie wenigstens einmal fast ganz frei ist. Niedrigere Häuser dahinter weichen später
    const firm = this.houses.filter((h) => h.row === 1 || h.screen); const about = (h: House, list: readonly House[]): House[] => list.filter((o) => Math.hypot(o.x - h.x, o.z - h.z) < GATE.beyond + 60);
    const screens = this.houses.filter((h) => h.screen);
    const fits = (h: House, list: readonly House[], variant: number): boolean => {
      // Neben einem Deckhaus gäbe das Tor den Blick auf die Straße wieder frei, die es verdeckt
      if (screens.some((o) => Math.hypot(o.x - h.x, o.z - h.z) < 170)) return false;
      if (h.fixed || h.screen || h.hx < TYPES.Torhaus.hx || h.hz < TYPES.Torhaus.hz || h.top - waist(h) < TYPES.Torhaus.rise) return false; const by = about(h, list); let best = 0;
      for (const d of GATE.from) { const q = through(this.city, h, d, by, variant); if (q.back > GATE.back) return false; if (d > GATE.from[0]) best = Math.max(best, q.clear); }
      return best >= GATE.clear + (variant ? 0 : 0.25);
    };
    const gates = new Set(all.filter((h) => fits(h, firm, 1)));
    // Ein Merkbau je Viertel: der größte Platz nahe der Mitte
    const marks = new Set<House>(); const names = [...new Set(all.map((h) => h.d))];
    for (const d of names) {
      if (all.some((h) => h.fixed && h.d === d && h.type === d.mark)) continue;
      const own = all.filter((h) => h.d === d && !h.fixed && h.hx >= TYPES[d.mark].hx && h.hz >= TYPES[d.mark].hz && h.limit - h.road > 150 && (d.mark !== 'Torhaus' || gates.has(h))); if (!own.length) continue;
      const mid = own.reduce((a, h) => a + h.s, 0) / own.length; const best = own.reduce((a, h) => (h.hx * h.hz - Math.abs(h.s - mid) * 1.2 > a.hx * a.hz - Math.abs(a.s - mid) * 1.2 ? h : a));
      best.top = Math.min(best.limit, best.road + d.rise[1]); best.level = 2; best.type = d.mark; marks.add(best);
    }
    // Die Merkbauten sind höher geworden: Tore, in deren Durchblick jetzt einer steht, scheiden aus
    for (const h of gates) if (!marks.has(h) && !fits(h, firm, 1)) gates.delete(h);

    // Bautypen: jeder Turm nimmt den Typ mit den wenigsten Verstößen, bis sich nichts mehr ändert
    const count = Object.fromEntries(TYPE_NAMES.map((n) => [n, 0])) as Record<TypeName, number>;
    for (const h of all) { if (!h.fixed && !marks.has(h)) h.type = stock(h)?.type ?? TYPE_NAMES[Math.floor(makeRandom(h.seed + 5)() * TYPE_NAMES.length)]!; count[h.type]++; }
    // Wo steht schon ein Lichtschlitz im Bild? Gezählt je Streckenstelle
    const seen = new Uint8Array(Math.ceil(len / SOLO.step) + 1); const views = new Map<House, number[]>(); const viewed = (h: House): number[] => { let l = views.get(h); if (!l) views.set(h, (l = seenFrom(this.city, h))); return l; };
    const alone = (h: House): boolean => { const own = h.type === 'Lichtschlitz' && h.row === 1 ? 1 : 0; return viewed(h).every((i) => seen[i]! <= own); };
    const lit = (h: House, by: 1 | -1): void => { if (h.type === 'Lichtschlitz') for (const i of viewed(h)) seen[i]! += by; };
    for (const h of all) lit(h, 1);
    /** Ein Skelett steht weit genug weg und nicht in der Sichtachse eines Wahrzeichens. */
    const whole = (h: House): boolean => clearance(this.city, h) >= SKELETON.apart && this.city.roofLimit(h.x, h.z) === Infinity;
    const wish = (h: House, t: TypeName): number => {
      const q = TYPES[t]; const w = h.d.mix[t];
      return (t === 'Lichtschlitz' && !alone(h) ? 2600 : 0) + (t === 'Skelett' && !whole(h) ? 5000 : 0) + (t === 'Torhaus' ? (gates.has(h) ? (w ? -60 : 60) : 5000) : 0) + (h.hx < q.hx || h.hz < q.hz || h.top - h.road < q.rise ? 900 : 0) + (w ? 24 / w : 70) + q.level[h.level];
    };
    const cost = (row: House[], i: number, t: TypeName): number => {
      const h = row[i]!; let c = wish(h, t) + 14 * makeRandom(h.seed + TYPE_NAMES.indexOf(t) * 31)();
      for (const k of [-1, 1]) { if (ring(row, i + k).type === t) c += 1500; if (ring(row, i + 2 * k).type === t) c += 45; if (ring(row, i + 3 * k).type === t) c += 12; }
      for (const o of across.get(h)!) if (o.type === t) c += 1100;
      for (let a = i - RULES.window + 1; a <= i; a++) { const set = new Set([t]); for (let k = a; k < a + RULES.window; k++) if (k !== i) set.add(ring(row, k).type); if (set.size < RULES.kinds) c += 400 * (RULES.kinds - set.size); }
      const n = (count[t] - (h.type === t ? 1 : 0) + 1) / all.length; if (n > (t === 'Rundbau' ? RULES.round : RULES.share) - 0.02) c += 800;
      return c + n * 160;
    };
    for (let turn = 0; turn < 40; turn++) {
      let moved = 0;
      for (const row of rows) row.forEach((h, i) => {
        if (h.fixed || marks.has(h)) return; let best = h.type; let low = cost(row, i, h.type) - 1; if (stock(h)?.type === h.type && low < 1000) return;
        for (const t of TYPE_NAMES) { const c = cost(row, i, t); if (c < low) { low = c; best = t; } }
        if (best !== h.type) { lit(h, -1); count[h.type]--; count[best]++; h.type = best; lit(h, 1); moved++; }
      });
      if (!moved) break;
    }

    // Was hinter einer Toröffnung steht, duckt sich unter die Sichtlinie oder entfällt
    for (const h of all) if (h.type === 'Torhaus') for (const d of GATE.from) for (const [o, y] of through(this.city, h, d, about(h, this.houses), 1).behind) if (o.row !== 1 && !o.screen) { o.top = Math.min(o.top, y - 2); if (o.top < GROUND + 25) this.houses.splice(this.houses.indexOf(o), 1); }

    // Dahinter lockerer: kein Typ, der in der Nachbarschaft schon steht
    const cells = new Map<number, House[]>(); const key = (x: number, z: number): number => (Math.floor(x / 200) + 512) * 1024 + Math.floor(z / 200) + 512;
    const put = (h: House): void => { const k = key(h.x, h.z); const l = cells.get(k); if (l) l.push(h); else cells.set(k, [h]); };
    const near = (h: House, reach: number): House[] => { const out: House[] = []; for (const i of [-200, 0, 200]) for (const k of [-200, 0, 200]) for (const o of cells.get(key(h.x + i, h.z + k)) ?? []) if (o !== h && Math.hypot(o.x - h.x, o.z - h.z) < reach) out.push(o); return out; };
    for (const h of this.houses) if (h.fixed || h.row === 1) put(h);
    // Varianten der ersten Reihe wechseln sich je Typ ab, dahinter entscheidet der Platz
    const turns = new Map<TypeName, number>(); for (const h of [...all].sort((a, b) => a.s - b.s)) { if (h.fixed) { turns.set(h.type, h.variant + 1); continue; } const old = stock(h); const n = old?.type === h.type ? old.variant : turns.get(h.type) ?? 0; turns.set(h.type, n + 1); h.variant = n % TYPES[h.type].layers.length; if (old?.type === h.type) { h.layer = TYPES[h.type].layers[h.variant]![old.layer]!; h.body = h.d.bodies[old.body]!; } if (h.type === 'Torhaus' && !fits(h, firm, h.variant)) h.variant = 1; }
    for (const row of rows) for (let turn = 0; turn < 4; turn++) row.forEach((h, i) => { const beside = [ring(row, i - 1), ring(row, i + 1)]; if (!h.fixed && !(stock(h)?.type === h.type && beside.every((o) => o.layer !== h.layer || o.body !== h.body))) this.skin(h, beside, across.get(h)!); });
    let rounds = count.Rundbau; let n = all.length;
    for (const h of this.houses) {
      if (h.fixed || h.row === 1) continue;
      const by = near(h, h.row === 2 ? 110 : 190); const rise = h.top - GROUND; h.level = rise < 200 ? 0 : rise < 320 ? 1 : 2; n++;
      // In der zweiten Reihe sieht man noch durch die Tore: ist die Öffnung zugestellt, kommt der nächstbeste Typ
      for (const shut of [false, true]) { let low = Infinity; if (shut && !(h.type === 'Torhaus' && h.row === 2 && !fits(h, this.houses, 1))) break; for (const t of TYPE_NAMES) {
        if (shut && t === 'Torhaus') continue;
        const q = TYPES[t]; const w = h.d.mix[t]; let c = (h.hx < q.hx || h.hz < q.hz || h.top - waist(h) < q.rise ? 900 : 0) + (w ? 24 / w : 44) + q.level[h.level] + 34 * makeRandom(h.seed + TYPE_NAMES.indexOf(t) * 31)();
        // Unter der Fahrbahn sieht man nur Dächer: dort genügen einfache Blöcke
        if (h.top < h.road && h.row === 2 && t !== 'Stufenblock' && t !== 'Kristall' && t !== 'Terrassen') c += 60;
        for (const o of by) if (o.type === t) c += 90; if (t === 'Rundbau' && rounds / n > 0.08) c += 300;
        // Fernes Tragwerk kostet viele Dreiecke und ist im Dunst kaum zu sehen
        if (t === 'Skelett' && h.row === 3) c += 25;
        if (t === 'Skelett' && h.row === 2 && !whole(h)) c += 900;
        if (t === 'Lichtschlitz' && c < low && !viewed(h).every((i) => !seen[i])) c += 900;
        if (c < low) { low = c; h.type = t; }
      } }
      if (h.type === 'Rundbau') rounds++; lit(h, 1);
      h.variant = h.type === 'Torhaus' && h.row === 2 ? 1 : Math.floor(makeRandom(h.seed + 77)() * TYPES[h.type].layers.length); this.skin(h, by, []); put(h);
    }
    // Aufeinanderfolgende Lichtschlitze wechseln Bauart und Farbe. Die Zählung beginnt hinter der größten Lücke, dort fällt eine Wiederholung nicht auf
    const slits = this.houses.filter((h) => h.type === 'Lichtschlitz' && h.row !== 3 && viewed(h).length).sort((a, b) => a.s - b.s); const m = slits.length; const gap = (i: number): number => (slits[i]!.s - slits[(i + m - 1) % m]!.s + len) % len;
    let first = 0; for (let i = 1; i < m; i++) if (gap(i) > gap(first)) first = i;
    // In der Gasse steht keiner: hinter ihr fängt der Wechsel mit der zweiten Bauart und Farbe neu an
    for (let i = 0, k = 0; i < m; i++, k++) { const h = slits[(first + i) % m]!; const before = slits[(first + i + m - 1) % m]!; const fresh = before.s < ALLEY.from && h.s > ALLEY.to; if (fresh) k = 1; const last = fresh ? h.d.key : i ? before.glow! : null; h.variant = k % 2; h.glow = [h.d.key, h.d.second, N.warm, N.ice].find((c) => !last || unlike(c, last))!; }
  }

  /** Fassadenlage und Körperfarbe: beide anders als bei den Nachbarn, sonst möglichst die Leitfarbe des Viertels. */
  private skin(h: House, beside: readonly House[], across: readonly House[]): void {
    const r = makeRandom(h.seed + 991); let low = Infinity; const layers = TYPES[h.type].layers[h.variant]!; const bodies = h.d.bodies; const old = { layer: h.layer, body: h.body };
    for (const layer of layers) bodies.forEach((body, i) => {
      let c = [0, 13, 17, 20][i]! + 12 * r();
      for (const o of beside) { if (o.layer === layer) c += 40; if (o.body === body) c += 40; if (o.layer === layer && o.body === body) c += 400; }
      for (const o of across) { if (o.layer === layer && o.body === body) c += 200; else if (o.layer === layer) c += 8; }
      if (c < low) { low = c; old.layer = layer; old.body = body; }
    });
    h.layer = old.layer; h.body = old.body;
  }
}
