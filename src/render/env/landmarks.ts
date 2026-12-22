import { Vector3 } from 'three';
import { L, type LayerId } from './atlas';
import { FOCAL, GROUND, HORIZON, Mode, makeRandom, polygon, rect } from './batch';
import { City, flatSide, local, solid, v3 } from './kit';
import { DARK, N, type RGB } from './palette';
import { deck } from './roadside';
import { boxOf, boxSince, type Solid } from './solids';
import { facade, panel, rows } from './towers';

const CREST = 215;

/** Der Damm: 1300 m Mauer, die Strecke hängt an ihrer Innenseite. Leuchtende Überläufe stürzen in die Tiefe. */
export function buildDam(city: City): void {
  const s0 = city.S(11.7); const s1 = city.S(18.9); const n = Math.round((s1 - s0) / 13); const d = city.district(city.S(14));
  const raw = Array.from({ length: n + 1 }, (_, i) => {
    const f = city.frame(s0 + ((s1 - s0) * i) / n); const out = flatSide(f); let off = 0; let low = Infinity; let high = -Infinity;
    for (const u of [-1, 1]) for (const h of [-4, 16]) { const p = local(f, u * (f.width / 2 + 4), h); low = Math.min(low, p.y); high = Math.max(high, p.y); off = Math.max(off, p.sub(f.pos).dot(out)); }
    return { p: f.pos.clone(), out, off: off + 1.6, low, high };
  });
  // Erst das Maximum im Fenster, dann glätten: die Mauer bleibt ruhig und nie zu nah
  const wide = raw.map((_, i) => Math.max(...raw.slice(Math.max(0, i - 3), i + 4).map((q) => q.off)));
  const st = raw.map((q, i) => { const w = wide.slice(Math.max(0, i - 3), i + 4); return { ...q, off: w.reduce((a, b) => a + b, 0) / w.length }; });
  /** o = Meter von der Wandfläche nach innen, zur Stadt hin. */
  const at = (i: number, o: number, y: number): Vector3 => { const k = st[i]!; return v3(k.p.x + k.out.x * (k.off - o), y, k.p.z + k.out.z * (k.off - o)); };

  // Felder verschiedener Länge: glatte Mauer, Lamellen, Mauerwerk mit Fenstern. So wiederholt sich nichts im Takt
  const parts = [13, 9, 17, 11, 15, 8, 14, 10]; const cuts = [0]; while (cuts[cuts.length - 1]! < n) cuts.push(Math.min(n, cuts[cuts.length - 1]! + parts[(cuts.length - 1) % parts.length]!));
  for (let q = 0; q + 1 < cuts.length; q++) {
    const i0 = cuts[q]!; const i1 = cuts[q + 1]!; const look = q % 4; const mid = at((i0 + i1) >> 1, 0, 0); const b = city.massAt(mid.x, mid.z, d);
    const span = Array.from({ length: i1 - i0 + 1 }, (_, k) => i0 + k);
    const sheet = (ys: readonly (readonly [number, number])[], v0: number): void => b.sheet(span.map((i) => ys.map(([y, o]) => at(i, o, y))), { flip: true, uPer, vPer: uPer, v0 }); const uPer = [84, 64, 110, 72][look]!;
    city.put(b, () => {
      b.style({ layer: L.Wall, body: [0.27, 0.25, 0.25], a: N.amber, ai: [1.3, 0.5, 1.0, 0][look]! });
      sheet([[GROUND, 34], [-90, 20], [-10, 3], [26, 0]], q * 0.37);
      b.style({ layer: [L.Wall, L.Slit, L.Wall, L.Tech][look]!, body: [[0.27, 0.25, 0.25], [0.24, 0.23, 0.24], [0.23, 0.23, 0.25], [0.29, 0.27, 0.26]][look] as unknown as RGB, a: N.amber, ai: [0.9, 1.2, 0, 0.8][look]!, b: N.orange, bi: look === 1 ? 0.9 : 0 }); sheet([[26, 0], [76, 0], [130, 0]], q * 0.61);
      b.style({ layer: [L.Module, L.Ribbon, L.Slit, L.Office][look]!, body: [0.22, 0.21, 0.22], a: look === 1 ? N.office : N.warm, ai: [1.0, 1.2, 0.8, 0.9][look]! });
      sheet([[130, 0], [130.1, 7], [174, 7], [CREST, 7]], q * 0.29);
      // Durchgehendes Lichtband unter dem Absatz, nur an jedem zweiten Feld
      if (look % 2 === 0) { b.style(solid(N.warm, 1.6)); sheet([[127.6, 0.4], [129, 0.4]], 0.3); }
      b.style({ layer: L.Tech, body: DARK.concrete, a: N.amber, ai: 1 });
      sheet([[CREST, 7], [CREST, -40]], 0);
      // Auskragende Krone: Galerie hoch über der Strecke, von unten beleuchtet
      b.style({ layer: [L.Under, L.Slit, L.Tech, L.Module][look]!, body: look === 2 ? [0.17, 0.17, 0.18] : DARK.concrete, a: look === 3 ? N.office : N.warm, ai: [0.8, 1.0, 1.1, 0.8][look]!, b: N.orange, bi: look === 1 ? 0.8 : 0 }); sheet([[CREST - 6, 7], [CREST + 2, 46], [CREST + 14, 72]], q * 0.23);
      b.style({ layer: L.Ribbon, body: DARK.concrete, a: N.office, ai: 1.2 }); sheet([[CREST + 14, 72], [CREST + 32, 72]], 0.1);
      // Kragträger an jeder Feldgrenze gliedern die Unterseite
      b.style({ layer: L.Wall, body: DARK.concrete }); for (const i of [i0, (i0 + i1) >> 1]) { b.beam(at(i, 5, CREST - 12), at(i, 46, CREST - 1), 4.5, 7, 60); b.beam(at(i, 46, CREST - 1), at(i, 71, CREST + 12), 3.5, 5, 60); }
      b.style({ layer: L.Tech, body: DARK.concrete }).sheet(span.map((i) => [at(i, 72, CREST + 32), at(i, 7, CREST + 32)]), { flip: true });
      b.style(solid(N.orange, 1.8)); sheet([[CREST + 13, 72.3], [CREST + 15.4, 72.3]], 0.3);
      // Außenseite, nur als Umriss von fern
      b.style({ layer: L.Slit, body: DARK.concrete, a: N.amber, ai: 1 }).sheet(span.map((i) => [at(i, -40, CREST), at(i, -70, GROUND)]), { flip: true });
    });
  }
  const gaps = [5, 7, 4, 6, 5, 8]; const spots: [number, number][] = []; for (let i = 2, q = 0; i < n - 4; i += gaps[q % gaps.length]!, q++) spots.push([i, q]);
  for (const [i, turn] of spots) {
    const k = st[i]!; const mid = at(i, 0, 0); const b = city.massAt(mid.x, mid.z, d);
    const top = Math.min(24, k.low - 8);
    // Überlauf: glühender Vorhang vom Schlitz bis zum Grund, davor eine Auffangkante
    b.style({ layer: L.Spill, body: [0.05, 0.12, 0.16], a: N.cyan, ai: 2.5, mode: Mode.ScrollV, rate: 0.55, phase: i * 0.13 });
    const wall = (y: number): number => (y > 26 ? 0 : y > -10 ? (26 - y) / 12 : y > -90 ? 3 + (-10 - y) * 0.2125 : 19 + (-90 - y) * 0.156);
    const ys = [GROUND, -110, -40, top];
    for (let q = 0; q < 3; q++) city.put(b, () => b.quad(at(i + 2, wall(ys[q]!) + 1.4, ys[q]!), at(i, wall(ys[q]!) + 1.4, ys[q]!), at(i, wall(ys[q + 1]!) + 1.4, ys[q + 1]!), at(i + 2, wall(ys[q + 1]!) + 1.4, ys[q + 1]!), 0, ys[q]! / 70, 0.5, ys[q + 1]! / 70));
    city.put(b, () => b.style(solid(N.ice, 2.8)).beam(at(i, wall(top) + 1.8, top + 0.6), at(i + 2, wall(top) + 1.8, top + 0.6), 1, 1, 1e6));
    // Strebepfeiler mit Leuchtrohr über der Strecke
    const y0 = k.high + 5; const a = at(i + 3, 1, y0); const e = at(i + 3, 1, CREST - 4);
    if (y0 < CREST - 40) {
      city.put(b, () => b.style({ layer: L.Tech, body: DARK.concrete, a: N.amber, ai: 1 }).beam(a, e, 9, 13, 40));
      city.put(b, () => b.style(solid(N.amber, 1.7)).beam(at(i + 3, 7.9, y0 + 4), at(i + 3, 7.9, y0 + 26), 0.7, 0.7, 1e6));
      city.passers.push(city.track.wrap(s0 + ((s1 - s0) * (i + 3)) / n));
      // Obere Überläufe zwischen den Pfeilern
      const lo = y0 + 4; const hi = 124;
      if (turn % 3 === 1 && hi - lo > 24) {
        // Schleusentor: Rahmen aus zwei Wangen und Sturz, darin das Torblatt mit Querriegeln
        const j = i; const e = i + 2; const top = Math.min(hi, lo + 46);
        const ok = city.put(b, () => {
          b.style({ layer: L.Girder, body: [0.20, 0.20, 0.22], b: N.amber, bi: 0.8 }).quad(at(e, 1, lo), at(j, 1, lo), at(j, 1, top), at(e, 1, top), 0, 0.508, 0.8, 0.992);
          b.style({ layer: L.Tech, body: DARK.concrete, a: N.amber, ai: 1 }); for (const k of [j, e]) b.beam(at(k, 1.4, lo), at(k, 1.4, top + 4), 4, 5, 24); b.beam(at(j, 1.6, top + 2), at(e, 1.6, top + 2), 5, 5, 24);
          b.style(solid(N.office, 2.0)).beam(at(j, 4.4, top - 0.8), at(e, 4.4, top - 0.8), 0.6, 0.6, 1e6);
        });
        if (ok) city.passers.push(city.track.wrap(s0 + ((s1 - s0) * (i + 1)) / n));
      } else if (turn % 3 === 2 && hi - lo > 24) {
        // Nischen: drei tiefe Öffnungen übereinander mit warmem Licht dahinter
        for (let c = 0; c < 3; c++) { const y = lo + 4 + c * 14; if (y + 9 > hi) break; city.put(b, () => { b.style({ layer: L.Module, body: DARK.soot, a: N.office, ai: 1.5 }).quad(at(i + 2, 0.6, y), at(i, 0.6, y), at(i, 0.6, y + 9), at(i + 2, 0.6, y + 9), 0.02, 0.02, 0.48, 0.24); b.style({ layer: L.Tech, body: DARK.concrete }); b.beam(at(i, 1.3, y - 0.6), at(i + 2, 1.3, y - 0.6), 2.4, 1.2, 24); }); }
      }
      if (turn % 3 === 0) { b.style({ layer: L.Spill, body: [0.05, 0.12, 0.16], a: N.cyan, ai: 1.9, mode: Mode.ScrollV, rate: 0.5, phase: 0.4 }); city.put(b, () => b.quad(at(i + 1, 0.9, y0 + 3), at(i, 0.9, y0 + 3), at(i, 0.9, 127), at(i + 1, 0.9, 127), 0, 0, 0.25, 0.6)); }
    }
  }
  const mid = at(n >> 1, 9, 0); const b = city.massAt(mid.x, mid.z, d);
  for (const [i0, id] of [[Math.round(n * 0.3), 0], [Math.round(n * 0.62), 1]] as const) {
    const y = 150; const v = 0.75 - id * 0.25;
    for (let q = 0; q < 9; q++) { b.style({ layer: L.Words, body: DARK.soot, a: N.amber, ai: 3, b: N.red, bi: 2.4 }); b.quad(at(i0 + q + 1, 8.4, y), at(i0 + q, 8.4, y), at(i0 + q, 8.4, y + 26), at(i0 + q + 1, 8.4, y + 26), 1 - (q + 1) / 9, v + 0.004, 1 - q / 9, v + 0.246); }
  }
  // Mauer und Galerie als Kästen, damit Spanten, Masten und Straßen davor enden
  const owner = city.solids.owner();
  for (let i = 0; i < n; i += 2) {
    const e = Math.min(n, i + 2); const t = at(e, 0, 0).sub(at(i, 0, 0)).normalize();
    for (const [o, y0, y1] of [[34, GROUND, -90], [20, -90, -10], [3, -10, 26], [0, 26, 130], [7, 130, CREST - 6], [72, CREST - 6, CREST + 32]] as const) city.solids.add(boxOf('turm', owner, t.x, t.z, [at(i, o - 0.3, y0), at(e, o - 0.3, y0), at(i, -40, y1), at(e, -40, y1)].flatMap((p) => [p.x, p.y, p.z])));
  }
  // Der Damm samt Hinterland bleibt frei von Häusern
  for (let i = 0; i <= n; i += 2) { const p = at(i, -34, 0); city.plan.take(p.x, p.z, st[i]!.out.x, st[i]!.out.z, 72, 16); }
}

/** Das Schleusenbecken: ein offener Platz tief unter dem Sprung, darüber Verkehr und ein Drachen aus Licht. */
export function buildBasin(city: City): void {
  const f = city.frame(city.S(27.4)); const x = f.pos.x; const z = f.pos.z - 40; const d = city.district(city.S(27));
  const b = city.massAt(x, z, d); const disc = polygon(36, 1);
  // Ringterrassen am Grund
  for (const [r0, y, c] of [[250, GROUND + 3, N.blue], [190, GROUND + 9, N.amber], [128, GROUND + 15, N.blue], [66, GROUND + 21, N.magenta]] as const) {
    b.stand(x, 0, z).style({ layer: L.Under, body: DARK.steel, a: c, ai: 0.8 }).prism(disc.map(([a, e]) => [a * r0, e * r0] as const), [y - 6, y], { capStyle: { layer: L.Under, body: DARK.steel, a: c, ai: 0.7 }, tile: 60 });
    b.style(solid(c, 1.8)).prism(disc.map(([a, e]) => [a * r0 * 1.005, e * r0 * 1.005] as const), [y - 2.6, y + 0.4], { cap: false, stretch: true });
    b.at(null);
  }
  for (let k = -8; k <= 8; k++) city.plan.take(x, z + k * 18, 1, 0, Math.sqrt(Math.max(1, 1 - (k / 8.4) ** 2)) * 150, 10);
  // Verkehr in mehreren Etagen quer durch die Schlucht
  for (const [i, dz, y, a] of [[0, -190, -22, 0.10], [1, -90, -78, -0.14], [2, 20, -40, 0.05], [3, 120, -108, 0.2], [4, 210, -14, -0.08]] as const) {
    const path = Array.from({ length: 13 }, (_, k) => v3(x - 720 + k * 120, y, z + dz + (k - 6) * 120 * a));
    deck(city, path, 24, d, { seed: 40 + i, gap: 24, speed: 74, straight: true });
  }
  for (let i = 0; i < 9; i++) {
    const a = v3(x - 900, -130 + i * 26, z - 230 + i * 58); const e = v3(x + 700, -110 + i * 24, z + 190 - i * 46);
    let free = true; for (let k = 0; k <= 400 && free; k++) { const q = a.clone().lerp(e, k / 400); free = city.corridor.hit(q.x, q.y, q.z, false, 4) < 0; }
    if (free) city.streaks.flow(i & 1 ? [a, e] : [e, a], { gap: 60, speed: 80, color: i % 3 ? N.ice : N.amber, power: 3.4, width: 1.2, len: 14, seed: 60 + i, skip: 0.3 });
  }
  // Papierdrachen: vier Flächen, die sich um den Mittelgrat falten. Steht hinter der Landung genau auf der Fahrlinie
  const c = v3(x, 262, z - 620); const w = 96; const h = 122;
  const top = c.clone().add(v3(0, h, 0)); const low = c.clone().add(v3(0, -h, 0)); const mid = c.clone().add(v3(0, 16, 0));
  const fold = v3(0, 0, 44);
  for (const s of [-1, 1]) {
    const tip = c.clone().add(v3(s * w, 16, 0)); const move = fold.clone().add(v3(-s * w * 0.55, 0, 0));
    city.holo.quad([mid, tip, tip, top], L.Lattice, N.cyan, 1.7, { uv: [0, 0.5, 0.5, 1], move: [null, move, move, null], rate: 0.16 });
    city.holo.quad([low, tip, tip, mid], L.Lattice, N.magenta, 1.7, { uv: [0, 0.5, 0.5, 1], move: [null, move, move, null], rate: 0.16 });
  }
  for (const s of [-1, 1]) {
    const tip = c.clone().add(v3(s * w, 16, 0)); const move = fold.clone().add(v3(-s * w * 0.55, 0, 0));
    city.holo.quad([low, tip, tip, top], L.Solid, s < 0 ? N.violet : N.magenta, 0.16, { uv: [0.75, 0.25, 0.76, 0.26], move: [null, move, move, null], rate: 0.16 });
  }
  // Leuchtstreifen an den Kanten des Drachens
  for (const s of [-1, 1]) for (const p of [top, low]) {
    const tip = c.clone().add(v3(s * w, 16, 0)); const move = fold.clone().add(v3(-s * w * 0.55, 0, 0)); const o = v3(0, 2.2, 0);
    city.holo.quad([p.clone().sub(o), tip.clone().sub(o), tip.clone().add(o), p.clone().add(o)], L.Solid, N.ice, 2.4, { uv: [0.75, 0.25, 0.76, 0.26], move: [null, move, move, null], rate: 0.16 });
  }
}

/** Die Arkologie: 1000 m Turm, um den die Strecke sich hochschraubt. Rumpfsegmente mit Lichtbändern. */
export function buildArcology(city: City): void {
  const cx = 1540; const cz = -2030; const d = city.district(city.S(42)); const b = city.massAt(cx, cz, d); const r = makeRandom(77);
  const base = polygon(20, 1); const top = 860;
  const radius = (y: number): number => { const k = (y - GROUND) / (top - GROUND); return 226 - 128 * k ** 0.8 + 14 * Math.sin(k * 21); };
  const band = 52; let k = 0;
  b.stand(cx, 0, cz);
  for (let y = GROUND; y < top - 1; y += band, k++) {
    // Jedes Segment ist oben weiter als unten, die Unterseite des nächsten trägt ein Lichtband
    const r0 = radius(y) * 0.94; const r1 = radius(y + band) + 5; const y1 = Math.min(top, y + band - 5);
    const at = (q: number): [number, number][] => base.map(([a, e]) => [a * q, e * q]);
    const layer = [L.Module, L.Ribbon, L.Hab, L.Fins, L.Ribbon][k % 5]!;
    b.style({ ...facade(d, r, layer, 1.2), body: DARK.rust, a: k % 4 === 2 ? N.warm : N.amber, bi: 0 }).prism(at(r1), [y, y1], { shape: (q) => (q === y ? [r0 / r1, r0 / r1, 0, 0] : [1, 1, 0, 0]), u0: k * 0.31, cap: false });
    if (k % 4 === 1) b.style(solid(k % 8 === 1 ? N.cyan : N.orange, 1.8)).prism(at(r1 + 0.6), [y1 - 2.2, y1], { cap: false, stretch: true });
    b.style({ layer: L.Under, body: DARK.steel, a: N.warm, ai: 1.2 }).prism(at(r1), [y1, y + band], { shape: (q) => (q === y1 ? [1, 1, 0, 0] : [radius(y + band) * 0.94 / r1, radius(y + band) * 0.94 / r1, 0, 0]), cap: false });
  }
  const owner = city.solids.owner();
  for (let y = GROUND; y < top; y += band * 2) for (const w of [1, 0.6]) city.solids.add({ kind: 'turm', owner, x: cx, z: cz, rx: 1, rz: 0, hx: radius(y + band) * (w === 1 ? 0.78 : 0.97), hz: radius(y + band) * (w === 1 ? 0.62 : 0.24), y0: y, y1: Math.min(top, y + band * 2) });
  // Finnen wie Kielplanken, laufen über die ganze Höhe
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3; const c = Math.cos(a); const s = Math.sin(a);
    b.stand(cx, 0, cz, c, s);
    for (let y = GROUND; y < 640; y += 164) {
      b.style({ layer: L.Slit, body: DARK.concrete, a: N.amber, ai: 1, b: N.orange, bi: 1.4 }).prism(rect(9, 7, radius(y + 82) + 4, 0), [y, y + 164], { cap: false });
    }
  }
  b.stand(cx, 0, cz);
  b.style({ layer: L.Module, body: DARK.rust, a: N.warm, ai: 1.6, b: N.red, bi: 2.4 }).prism(polygon(12, 82), [top, top + 40], { shape: (y) => (y > top ? [0.4, 0.4, 0, 0] : [1, 1, 0, 0]) });
  b.style({ layer: L.Tech, body: DARK.steel }).prism(polygon(5, 9), [top + 40, top + 210], { shape: (y) => (y > top + 50 ? [0.15, 0.15, 0, 0] : [1, 1, 0, 0]) });
  b.at(null);
  city.streaks.lamp(v3(cx, top + 212, cz), N.red, 5, 6, 0.42, 0);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; city.streaks.lamp(v3(cx + Math.cos(a) * 84, top, cz + Math.sin(a) * 84), N.red, 4, 3.4, 0.42, i / 8); }
  for (let q = -14; q <= 14; q++) { const h = Math.sqrt(1 - (q / 15) ** 2) * 228; city.plan.take(cx, cz + q * 16, 1, 0, h, 9); }
}

/** Schiefe Türme: lehnen sich über die Abfahrt. */
export function buildLeaning(city: City): void {
  const r = makeRandom(31);
  let k = 0;
  for (let s = city.S(51.1); s < city.S(57.2); s += 104, k++) {
    const owner = city.solids.owner();
    const side = k & 1 ? 1 : -1; const f = city.frame(s); const d = city.district(s); const out = flatSide(f).multiplyScalar(side);
    const b = city.massAt(f.pos.x, f.pos.z, d); const road = f.pos.y; const top = road + 190 + 60 * r();
    place: for (const tilt of [1, 0.7, 0.45]) for (let off = f.width / 2 + 50; off < 130; off += 8) {
      const x = f.pos.x + out.x * off; const z = f.pos.z + out.z * off; const lean = off * (0.95 + 0.3 * r()) * tilt;
      const shape = (y: number): readonly [number, number, number, number] => { const q = Math.max(0, (y - road + 60) / (top - road + 60)); return [1 - 0.25 * q, 1 - 0.3 * q, 0, -lean * q ** 1.15]; };
      const poly = rect(19, 17); const ys = [GROUND, road - 60, road, road + 50, road + 110, top]; const main = facade(d, r, [L.Fins, L.Office, L.Ribbon][k % 3]!, 1.1);
      // Schräger Baukörper: sechs Scheiben, jede mit eigenem Versatz. Zwischen den Reihen verläuft die Wand gerade
      const slices = Array.from({ length: 12 }, (_, i): Solid => {
        const pts: number[] = []; const at = (y: number): void => { let j = 0; while (j < ys.length - 2 && y > ys[j + 1]!) j++; const q = (y - ys[j]!) / (ys[j + 1]! - ys[j]!); const g = shape(ys[j]!); const e = shape(ys[j + 1]!); const w = g.map((v, c) => v * (1 - q) + e[c]! * q); for (const [px, pz] of poly) { const lx = px * w[0]!; const lz = pz * w[1]! + w[3]!; pts.push(x + out.z * lx + out.x * lz, y, z - out.x * lx + out.z * lz); } };
        at(GROUND + ((top - GROUND) * i) / 12); at(GROUND + ((top - GROUND) * (i + 1)) / 12); return boxOf('turm', owner, out.z, -out.x, pts);
      });
      const ok = city.count(city.fit(b, slices, () => {
        b.stand(x, 0, z, out.z, -out.x).style(main).prism(poly, ys, { shape, capStyle: { layer: L.Tech, body: DARK.slate } });
        for (const e of k % 2 ? [-1] : [1]) b.style(solid(k % 3 ? d.key : N.cyan, 2.0)).prism(rect(0.6, 0.6, e * 19.2, -17.3), ys.slice(1), { shape: (y) => { const q = shape(y); return [q[0], q[1], q[2], q[3]]; }, cap: false, stretch: true });
      }), s);
      if (ok) { city.plan.take(x, z, out.z, -out.x, 19, 17); break place; }
    }
  }
}

/** Farbpaare der Schilderwand: je Gerüst eines, Nachbarn unterscheiden sich in beiden Farben. */
const WALL_COLORS: readonly (readonly [RGB, RGB])[] = [[N.magenta, N.cyan], [N.amber, N.red], [N.cyan, N.violet], [N.red, N.amber], [N.violet, N.pink]];

/**
 * Die Schilderwand an der Schikane: offene Traggerüste in weitem Takt, schräg zur Fahrt.
 * Jedes trägt eine große Tafel, die man im Vorbeiflug erfasst, und ein bis zwei kleine, ruhigere.
 * Höchstens die Hälfte der Höhe leuchtet, unter der Fahrbahn nichts. Dazwischen sieht man Himmel, Fassaden und Tiefe.
 */
export function buildSignWall(city: City): void {
  for (const [t0, t1, side] of [[66.6, 69.2, -1], [68.95, 71.1, 1]] as const) {
    let k = side < 0 ? 0 : 2; const owner = city.solids.owner();
    for (let s = city.S(t0); s < city.S(t1); s += 52, k++) {
      const f = city.frame(s); const out = flatSide(f).multiplyScalar(side); const t = f.tangent.clone().setY(0).normalize(); const b = city.massAt(f.pos.x, f.pos.z, city.district(s));
      const [c, c2] = WALL_COLORS[k % WALL_COLORS.length]!; const kind = k % 4; const high = [60, 52, 56, 58][kind]!;
      for (let off = f.width / 2 + 9; off < 60; off += 5) {
        // Von der Straße gesehen läuft das Gerüst von p (nah) nach q (fern), die Vorderseite zeigt dem Fahrer entgegen
        const p = f.pos.clone().addScaledVector(out, off); const q = p.clone().addScaledVector(t, 9).addScaledVector(out, 13); const dir = p.clone().sub(q).setY(0).normalize().multiplyScalar(side); const mid = p.clone().add(q).multiplyScalar(0.5);
        const mark = b.mark(); const ok = city.put(b, () => {
          b.stand(mid.x, f.pos.y, mid.z, dir.x, dir.z); const steel = { layer: L.Tech, body: DARK.steel } as const; const foot = GROUND - f.pos.y;
          const board = (x: number, y: number, w: number, h: number): Parameters<typeof panel>[1] => {
            b.style(steel).box(x, y + h / 2, 0, w / 2 + 0.35, h / 2 + 0.35, 0.45, { floor: true });
            return [v3(x + w / 2, y, -0.5), v3(x - w / 2, y, -0.5), v3(x - w / 2, y + h, -0.5), v3(x + w / 2, y + h, -0.5)];
          };
          const sign = (layer: LayerId, x: number, y: number, w: number, h: number, u: number, v: number, du: number, dv: number, ai: number): void => { const P = board(x, y, w, h); b.style({ layer, body: DARK.steel, a: c, ai, b: c2, bi: Math.min(2, ai) }).quad(...P, u + 0.004, v + 0.004, u + du - 0.004, v + dv - 0.004); };
          const calm = 1.5; const left = ((k >> 2) & 1) / 2;
          for (const x of [-7.2, 7.2]) b.style(steel).box(x, (foot + high) / 2, 1.3, 0.55, (high - foot) / 2, 0.55, { floor: false });
          for (const y of [-14, 6, high - 1]) b.style(steel).box(0, y, 1.3, 7.2, 0.45, 0.4, {});
          for (const [y0, y1] of [[-14, 6], [-34, -14]] as const) b.style(steel).beam(v3(-7.2, y0, 1.3), v3(7.2, y1, 1.3), 0.6, 0.6, 24);
          if (kind === 0) { sign(L.WallA, 0, 12, 14.4, 21.6, 0, 0.25, 0.5, 0.75, 2.4); sign(L.Words, 0, 41, 14.4, 3.6, 0, 0.75 - (k % 3) * 0.25, 1, 0.25, calm); }
          if (kind === 1) { sign(L.WallB, 0, 21, 15, 15, 0.5 - left, 0.5, 0.5, 0.5, 2.4); sign(L.WallA, 2.2, 10.5, 10, 5, left, 0, 0.5, 0.25, calm); }
          if (kind === 2) { panel(b, board(0, 13, 15, 17), c, c2, [2, 5, 1][(k >> 2) % 3]!, 0.2); sign(L.Ticker, -2.2, 38, 10, 5, left, 0.75, 0.5, 0.25, calm); }
          if (kind === 3) { sign(L.WallA, 0, 22, 14, 21, 0.5, 0.25, 0.5, 0.75, 2.4); sign(L.WallB, 4, 11, 6, 6, left, 0, 0.5, 0.5, left ? calm : 0.9); }
        });
        if (!ok) continue; const box = boxSince('schild', owner, dir.x, dir.z, b, mark.v); if (city.solids.tight(box)) { b.rollback(mark); continue; }
        city.solids.add(box); city.count(true, s); city.scaffolds.push({ x: mid.x, z: mid.z }); city.plan.take(p.x, p.z, t.x, t.z, 11, 14); break;
      }
    }
  }
}

/** Hologramme zwischen den Türmen: hohe Tafeln in Magenta und Cyan. */
export function buildHolograms(city: City): void {
  for (const [i, [t, a, h, size]] of ([[2.6, 52, 62, 26], [5.8, -56, 66, 28], [10, 56, 58, 28], [22.8, -60, 56, 28], [25.6, 56, 60, 28], [30, -58, 60, 28], [34.4, -58, 60, 26], [42.3, -56, 58, 28], [46, -66, 66, 30], [53.6, 58, 60, 26], [58.6, 60, 60, 26], [63.6, -60, 62, 28], [70.2, -56, 62, 26]] as const).entries()) {
    const s = city.S(t); const f = city.frame(s); const side = flatSide(f); const u = (i & 1) / 2; const owner = city.solids.owner();
    // Leicht zur Fahrbahn gedreht, damit das Bild früh lesbar ist. Platz ist dort, wo nichts hindurchragt
    const x = side.clone().multiplyScalar(size / 2).addScaledVector(f.tangent.clone().setY(0), (-Math.sign(a) * size) / 6); const y = v3(0, size, 0); const m = v3(0, 4, 0); const w = x.clone().normalize();
    for (const [da, dh, ds] of [[0, 0, 0], [0, 14, 0], [0, 0, 24], [0, 14, 24], [0, 28, 0], [8, 28, 0], [-8, 28, 0], [0, 44, 0], [0, 28, 40], [0, 28, -40], [0, 44, 40], [0, 60, 0], [0, 60, 40]] as const) {
      const c = f.pos.clone().addScaledVector(side, a + Math.sign(a) * da).addScaledVector(f.tangent, ds).add(v3(0, h + dh, 0)); const p = [c.clone().sub(x).sub(y), c.clone().add(x).sub(y), c.clone().add(x).add(y), c.clone().sub(x).add(y)] as const;
      const box: Solid = { kind: 'schild', owner, x: c.x, z: c.z, rx: w.x, rz: w.z, hx: x.length(), hz: 0.6, y0: c.y - size - 4, y1: c.y + size + 4 }; if (city.solids.tight(box)) continue;
      city.solids.add(box); city.holo.quad(p, i & 2 ? L.BannerB : L.BannerA, i % 4 === 3 ? N.cyan : N.magenta, 1.9, { uv: [u + 0.004, 0.002, u + 0.496, 0.998], phase: (i * 0.37) % 1, move: [m, m, m, m], rate: 0.12 });
      break;
    }
  }
}

/** Wenige riesige Umrisse hinter der Stadt. Sie verschwinden nur halb im Dunst. */
export function buildHorizon(city: City): void {
  const b = city.horizon; b.flags = HORIZON; b.street = [0.2, 0.12, 0.2];
  const line = (a: Vector3, e: Vector3, c: RGB, w: number, p = 1.6): void => { b.style(solid(c, p)).beam(a, e, w, w, 1e6); };
  // Das Kielgerippe: Spanten eines umgedrehten Schiffs, 900 m hoch, im Norden
  for (let i = 0; i < 9; i++) {
    const x = -300 + i * 240; const H = 940 * Math.sin(((i + 1.4) / 11) * Math.PI); const z = 4300;
    for (const s of [-1, 1]) {
      const P = Array.from({ length: 7 }, (_, k) => { const q = k / 6; return v3(x, GROUND + H * Math.sin(q * 1.5), z + s * 430 * Math.cos(q * 1.5)); });
      for (let k = 0; k < 6; k++) { b.style({ layer: L.Fins, body: DARK.wall, a: N.office, ai: 1 }).beam(P[k]!, P[k + 1]!, 58 - k * 4, 66 - k * 5, 90); }
      if (s < 0 && i % 2) for (let k = 1; k < 6; k++) line(P[k]!.clone().add(v3(0, 0, -36)), P[k + 1]!.clone().add(v3(0, 0, -36)), i % 3 ? N.magenta : N.cyan, 7);
    }
    city.streaks.lamp(v3(x, GROUND + H + 40, z), N.red, 4, 14, 0.3, i / 9);
  }
  // Die Tidenuhr: stehender Ring über einem Sockel, im Osten
  const R = 520; const o = v3(5600, 430, -500);
  for (let i = 0; i < 36; i++) {
    const p = (k: number, r: number): Vector3 => v3(o.x, o.y + Math.sin((k / 36) * 6.2832) * r, o.z + Math.cos((k / 36) * 6.2832) * r);
    b.style({ layer: L.Module, body: DARK.slate, a: N.blue, ai: 1.8, b: N.ice, bi: 2 }).beam(p(i, R), p(i + 1, R), 90, 90, 130);
    if (i % 9 !== 4) line(p(i, R - 50).add(v3(-50, 0, 0)), p(i + 1, R - 50).add(v3(-50, 0, 0)), i % 9 < 4 ? N.cyan : N.amber, 9);
  }
  b.stand(o.x, 0, o.z).style({ layer: L.Slit, body: DARK.slate, a: N.blue, ai: 1.6, b: N.cyan, bi: 2.2 }).prism(rect(120, 260), [GROUND, 0], { shape: (y) => (y > GROUND ? [0.5, 0.4, 0, 0] : [1, 1, 0, 0]), tile: 110 });
  // Salzkristalle: gestufte Würfeltürme im Süden und Westen
  for (const [x, z, h, w, c] of [[300, -5100, 900, 200, N.amber], [760, -5300, 620, 170, N.red], [-140, -5000, 540, 150, N.orange], [-3700, -700, 980, 210, N.cyan], [-3600, -260, 640, 180, N.blue], [-3800, -1200, 520, 160, N.teal], [-3300, 1500, 760, 170, N.violet], [3600, 2900, 820, 190, N.orange], [3950, 2500, 560, 160, N.amber]] as const) {
    let y = GROUND; let q = w;
    for (let k = 0; k < 4; k++) {
      const y1 = y + h * [0.44, 0.28, 0.18, 0.1][k]!;
      b.stand(x + (k % 2 ? 0.16 : -0.1) * w, 0, z + (k % 2 ? -0.12 : 0.14) * w).style({ layer: [L.Ribbon, L.Fins, L.Hab, L.Module][(k + (w % 4)) % 4]!, body: DARK.wall, a: k % 2 ? c : N.office, ai: 1.2 }).prism(rect(q, q), rows(y, y1), { tile: 120 });
      if (k === 0) b.style(solid(c, 1.6)).prism(rect(q + 3, q + 3), [y1 - 9, y1], { cap: false, stretch: true });
      y = y1; q *= 0.7;
    }
    b.at(null); city.streaks.lamp(v3(x, y + 12, z), N.red, 4, 12, 0.3, (x + 5000) % 1);
  }
  b.at(null);
}

/**
 * Ein Blickfang je Abschnitt, auf der Verlängerung der Fahrlinie. Sie tragen den Merker FOCAL:
 * der Dunst greift bei ihnen schwächer, deshalb stehen sie hell vor den blassen Reihen dahinter.
 */
export function buildFocals(city: City): void {
  const b = city.horizon; b.flags = FOCAL; const r = makeRandom(9);
  const free = (x: number, z: number, q: number): void => { city.solids.add({ kind: 'turm', owner: city.solids.owner(), x, z, rx: 1, rz: 0, hx: q * 0.7, hz: q * 0.7, y0: GROUND, y1: 420 }); for (let k = -q; k <= q; k += 14) city.plan.take(x, z + k, 1, 0, q, 7); };
  for (const [ax, az, bx, bz, half, y] of [[0, 950, -6, 1450, 72, 34], [330, 1330, 640, 1440, 46, 60], [2236, -1420, 2238, -1960, 95, 40], [-260, -1790, -790, -1800, 130, 24], [-545, -960, -560, -330, 95, 30]] as const) city.sights.push({ ax, az, bx, bz, half, y });
  const glow = (c: RGB, p: number): void => { b.style(solid(c, p)); };
  const dress = (c: RGB, c2: RGB, layer: number): void => { b.style({ layer: layer as 0, body: DARK.soot, a: c, ai: 0.7, b: c2, bi: 2.2 }); };

  // Zwillingskiele: Ende des Startboulevards. Zwei Rumpfklingen, dazwischen hängt ein heller Reif
  {
    const x = -6; const z = 1450; const h = 720; const road = GROUND + 215; free(x, z, 120); b.street = [0.5, 0.06, 0.42];
    const ys = [0, 0.16, 0.34, 0.52, 0.7, 0.86, 1].map((q) => GROUND + q * h);
    for (const s of [-1, 1]) {
      const shape = (y: number): readonly [number, number, number, number] => { const q = (y - GROUND) / h; const w = 0.55 + 0.5 * Math.sin(Math.PI * Math.min(1, q * 0.9 + 0.1)); return [w * (1.05 - 0.75 * q * q), w, s * (92 - 50 * q * q), 0]; };
      b.stand(x, 0, z); dress(N.violet, N.magenta, L.Slit); b.prism(polygon(10, 32, 46), ys, { shape });
      glow(N.magenta, 4.2); b.prism(rect(1.6, 1.6, 0, -47), ys.slice(1), { shape: (y) => { const q = shape(y); return [1, q[1], q[2] - s * 4, 0]; }, cap: false, stretch: true });
      glow(N.pink, 2.8); b.prism(rect(0.9, 0.9, -s * 32, -20), ys.slice(1), { shape: (y) => { const q = shape(y); return [q[0], q[1], q[2], 0]; }, cap: false, stretch: true });
    }
    const c = v3(x, road + 245, z - 40); b.at(null);
    for (let k = 0; k < 28; k++) { const p = (i: number, q: number): Vector3 => v3(c.x + Math.cos((i / 28) * 6.2832) * q, c.y + Math.sin((i / 28) * 6.2832) * q, c.z); glow([1, 0.62, 0.86], 4.5); b.beam(p(k, 40), p(k + 1, 40), 4, 5, 1e6); if (k % 4 !== 1) { glow(N.magenta, 2.8); b.beam(p(k, 52), p(k + 1, 52), 1.6, 1.6, 1e6); } }
  }
  // Dammkopf: Wachturm am Beginn der Mauer, Ziel der Molenkurve
  {
    const x = 640; const z = 1440; free(x, z, 60); b.stand(x, 0, z); b.street = [0.7, 0.18, 0.04]; const o = polygon(8, 1); const at = (q: number): [number, number][] => o.map(([a, e]) => [a * q, e * q]);
    dress(N.amber, N.orange, L.Fins); b.prism(at(38), [GROUND, 60, 290], { cap: false });
    b.style({ layer: L.Under, body: DARK.steel, a: N.amber, ai: 2.2, b: N.red, bi: 2.4 }).prism(at(84), [290, 326], { shape: (y) => (y < 300 ? [0.45, 0.45, 0, 0] : [1, 1, 0, 0]), cap: false });
    glow(N.orange, 4.2); b.prism(at(86), [326, 331], { cap: false, stretch: true });
    dress(N.amber, N.red, L.Ribbon); b.prism(at(84), [331, 356], {}); glow(N.amber, 3.6); b.prism(at(56), [356, 361], { cap: false, stretch: true });
    dress(N.amber, N.red, L.Slit); b.prism(at(54), [361, 420], { shape: (y) => (y > 380 ? [0.3, 0.3, 0, 0] : [1, 1, 0, 0]) });
    glow(N.red, 3.6); for (let k = 0; k < 4; k++) { const a = (k / 4) * 6.2832 + 0.4; b.prism(rect(1.2, 1.2, Math.cos(a) * 39, Math.sin(a) * 39), [-60, 286], { cap: false, stretch: true }); }
    b.at(null); city.streaks.lamp(v3(x, 424, z), N.red, 5, 5, 0.42, 0.2);
  }
  // Laterne: Linsen um einen hellen Kern, hinter dem Schleusenbecken
  {
    const x = 2238; const z = -1960; free(x, z, 90); b.stand(x, 0, z); b.street = [0.05, 0.2, 0.8]; const o = polygon(16, 1); const at = (q: number): [number, number][] => o.map(([a, e]) => [a * q, e * q]);
    dress(N.blue, N.cyan, L.Slit); b.prism(at(58), [GROUND, -20, 70], {});
    glow([0.55, 0.82, 1], 3.6); b.prism(at(17), [70, 430], { cap: false, stretch: true });
    for (let k = 0; k < 8; k++) { const y = 74 + k * 44; const q = 78 * Math.sin(((k + 1.6) / 10.4) * Math.PI); dress(N.blue, N.ice, L.Ribbon); b.prism(at(q), [y, y + 9, y + 20], { shape: (e) => (e === y + 9 ? [1, 1, 0, 0] : [0.55, 0.55, 0, 0]), floor: true, capStyle: { layer: L.Tech, body: DARK.soot } }); glow(k & 1 ? N.cyan : N.ice, 3.2); b.prism(at(q * 1.01), [y + 7.6, y + 10.4], { cap: false, stretch: true }); }
    dress(N.blue, N.cyan, L.Tech); b.prism(polygon(4, 5), [430, 560], { shape: (y) => (y > 450 ? [0.2, 0.2, 0, 0] : [1, 1, 0, 0]) });
    b.at(null); city.streaks.lamp(v3(x, 563, z), N.red, 5, 5, 0.42, 0.5);
  }
  // Gezeitensegel: Sichel aus zwei Bögen mit Rippen, Ziel der Abfahrt
  {
    const x = -790; const z = -1800; free(x, z, 60); b.at(null); const n = 16;
    const p = (k: number, q: number): Vector3 => { const a = (k / n) * 1.9 - 0.42; return v3(x + 20 * Math.sin(a), GROUND + 150 + Math.sin(a) * (430 - q * 40) + 60, z - 150 + Math.cos(a) * (330 - q * 190 * Math.sin((k / n) * Math.PI))); };
    for (let k = 0; k < n; k++) {
      b.style({ layer: L.Slit, body: DARK.soot, a: N.cyan, ai: 1, b: N.cyan, bi: 2 }).beam(p(k, 0), p(k + 1, 0), 15, 15, 60);
      glow(N.cyan, 4.2); b.beam(p(k, 0).add(v3(9, 0, 0)), p(k + 1, 0).add(v3(9, 0, 0)), 3.4, 3.4, 1e6);
      glow(N.violet, 3.4); b.beam(p(k, 1).add(v3(9, 0, 0)), p(k + 1, 1).add(v3(9, 0, 0)), 2.4, 2.4, 1e6);
      if (k > 0) { glow(k % 3 ? N.blue : N.ice, 2.4); b.beam(p(k, 0), p(k, 1), 1.5, 1.5, 1e6); }
    }
    dress(N.cyan, N.blue, L.Slit); b.stand(x, 0, z - 20).prism(rect(34, 60), [GROUND, -40, 40], { shape: (y) => (y > 0 ? [0.5, 0.4, 0, 0] : [1, 1, 0, 0]) }); b.at(null);
    city.streaks.lamp(p(n - 1, 0).add(v3(0, 14, 0)), N.red, 5, 5, 0.42, 0.7);
  }
  // Roter Salzkristall: über Eck gestellte Würfel, Ziel der Halbröhre
  {
    const x = -560; const z = -330; free(x, z, 85); b.street = [0.75, 0.1, 0.1]; let y = GROUND; let q = 78;
    for (let k = 0; k < 6; k++) {
      const h = [150, 120, 96, 78, 60, 44][k]!; const poly = polygon(4, q, q, k & 1 ? 0.5 : 0); b.stand(x + (r() - 0.5) * 16, 0, z + (r() - 0.5) * 16);
      dress(k & 1 ? N.amber : N.red, N.red, [L.Slit, L.Glass, L.Ribbon][k % 3]!); b.prism(poly, [y, y + h], { floor: k > 0, capStyle: { layer: L.Under, body: DARK.steel, a: N.red, ai: 1.4, b: N.amber, bi: 2 } });
      glow(k & 1 ? N.amber : N.red, 3.9); b.prism(poly.map(([a, e]) => [a * 1.02, e * 1.02] as const), [y + h - 4, y + h], { cap: false, stretch: true });
      for (const [a, e] of poly) { glow(N.red, 2.8); b.prism(rect(1.1, 1.1, a, e), [y + 3, y + h - 5], { cap: false, stretch: true }); }
      y += h; q *= k & 1 ? 0.8 : 0.9;
    }
    b.at(null); city.streaks.lamp(v3(x, y + 8, z), N.red, 5, 5, 0.42, 0.9);
  }
  b.flags = 0;
}

/** Suchscheinwerfer auf den Dächern abseits der Strecke. */
export function buildBeams(city: City): void {
  for (const [i, [x, z, y]] of ([[420, 520, 120], [2560, -900, 120], [-700, -900, 90]] as const).entries())
    city.streaks.beam(city.roofNear(x, z, 160) ?? v3(x, y, z), v3((i % 3 - 1) * 120, 520, (i % 2 ? 1 : -1) * 90), i % 3 === 0 ? N.ice : i % 3 === 1 ? N.pink : N.warm, 0.24, 30, 190, 0.32 + 0.05 * (i % 4), i * 0.17);
}

