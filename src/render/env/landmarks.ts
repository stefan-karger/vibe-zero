import { Vector3 } from 'three';
import { L } from './atlas';
import { FOCAL, GROUND, HORIZON, Mode, makeRandom, polygon, rect } from './batch';
import { City, flatSide, local, solid, v3 } from './kit';
import { DARK, N, type RGB } from './palette';
import { deck } from './roadside';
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

  for (let i0 = 0; i0 < n; i0 += 16) {
    const i1 = Math.min(n, i0 + 16); const mid = at((i0 + i1) >> 1, 0, 0); const b = city.massAt(mid.x, mid.z, d);
    const span = Array.from({ length: i1 - i0 + 1 }, (_, k) => i0 + k);
    const sheet = (ys: readonly (readonly [number, number])[], v0: number): void => b.sheet(span.map((i) => ys.map(([y, o]) => at(i, o, y))), { flip: true, uPer: 64, vPer: 64, v0 });
    city.put(b, () => {
      b.style({ layer: L.Wall, body: [0.20, 0.15, 0.13], a: N.amber, ai: 1.5, b: N.orange, bi: 2.0 });
      sheet([[GROUND, 34], [-90, 20], [-10, 3], [26, 0], [76, 0], [130, 0]], 0);
      b.style({ layer: L.Module, body: [0.15, 0.11, 0.10], a: N.amber, ai: 1.2, b: N.red, bi: 2.2 });
      sheet([[130, 0], [130.1, 7], [174, 7], [CREST, 7]], 0);
      b.style({ layer: L.Tech, body: DARK.concrete, a: N.amber, ai: 1, b: N.cyan, bi: 1 });
      sheet([[CREST, 7], [CREST, -40]], 0);
      // Auskragende Krone: Galerie hoch über der Strecke, von unten beleuchtet
      b.style({ layer: L.Under, body: DARK.concrete, a: N.amber, ai: 1.3, b: N.orange, bi: 2.2 }); sheet([[CREST - 6, 7], [CREST + 2, 46], [CREST + 14, 72]], 0);
      b.style({ layer: L.Ribbon, body: DARK.rust, a: N.warm, ai: 1.1, b: N.red, bi: 2 }); sheet([[CREST + 14, 72], [CREST + 32, 72]], 0.1);
      b.style({ layer: L.Tech, body: DARK.concrete }).sheet(span.map((i) => [at(i, 72, CREST + 32), at(i, 7, CREST + 32)]), { flip: true });
      b.style(solid(N.orange, 2.8)); sheet([[CREST + 13, 72.3], [CREST + 15.4, 72.3]], 0.3);
      b.style(solid(N.amber, 2.2)); sheet([[129, 7.2], [130.4, 7.4]], 0.3);
      // Außenseite, nur als Umriss von fern
      b.style({ layer: L.Slit, body: DARK.concrete, a: N.amber, ai: 1, b: N.orange, bi: 1.6 }).sheet(span.map((i) => [at(i, -40, CREST), at(i, -70, GROUND)]), { flip: true });
    });
  }
  for (let i = 2; i < n - 3; i += 5) {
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
      city.put(b, () => b.style({ layer: L.Tech, body: DARK.concrete, a: N.amber, ai: 1, b: N.red, bi: 1 }).beam(a, e, 9, 13, 40));
      city.put(b, () => b.style(solid(i % 10 === 2 ? N.red : N.amber, 2.4)).beam(at(i + 3, 7.9, y0 + 4), at(i + 3, 7.9, CREST - 12), 0.8, 0.8, 1e6));
      // Obere Überläufe zwischen den Pfeilern
      if (i % 10 === 2) { b.style({ layer: L.Spill, body: [0.05, 0.12, 0.16], a: N.cyan, ai: 1.9, mode: Mode.ScrollV, rate: 0.5, phase: 0.4 }); city.put(b, () => b.quad(at(i + 1, 0.9, y0 + 3), at(i, 0.9, y0 + 3), at(i, 0.9, 127), at(i + 1, 0.9, 127), 0, 0, 0.25, 0.6)); }
    }
  }
  const mid = at(n >> 1, 9, 0); const b = city.massAt(mid.x, mid.z, d);
  for (const [i0, id] of [[Math.round(n * 0.3), 0], [Math.round(n * 0.62), 1]] as const) {
    const y = 150; const v = 0.75 - id * 0.25;
    for (let q = 0; q < 9; q++) { b.style({ layer: L.Words, body: DARK.soot, a: N.amber, ai: 3, b: N.red, bi: 2.4 }); b.quad(at(i0 + q + 1, 8.4, y), at(i0 + q, 8.4, y), at(i0 + q, 8.4, y + 26), at(i0 + q + 1, 8.4, y + 26), 1 - (q + 1) / 9, v + 0.004, 1 - q / 9, v + 0.246); }
  }
  // Der Damm samt Hinterland bleibt frei von Häusern
  for (let i = 0; i <= n; i += 2) { const p = at(i, -34, 0); city.plan.take(p.x, p.z, st[i]!.out.x, st[i]!.out.z, 72, 16); }
  for (let i = 6; i < n; i += 18) { const p = at(i, 60, CREST + 34); city.streaks.beam(p, st[i]!.out.clone().multiplyScalar(-140).setY(420), N.warm, 0.22, 26, 150, 0.35, i * 0.3); }
}

/** Das Schleusenbecken: ein offener Platz tief unter dem Sprung, darüber Verkehr und ein Drachen aus Licht. */
export function buildBasin(city: City): void {
  const f = city.frame(city.S(27.4)); const x = f.pos.x; const z = f.pos.z - 40; const d = city.district(city.S(27));
  const b = city.massAt(x, z, d); const disc = polygon(36, 1);
  // Ringterrassen am Grund
  for (const [r0, y, c] of [[250, GROUND + 3, N.blue], [190, GROUND + 9, N.amber], [128, GROUND + 15, N.blue], [66, GROUND + 21, N.magenta]] as const) {
    b.stand(x, 0, z).style({ layer: L.Under, body: DARK.steel, a: c, ai: 1.1, b: N.cyan, bi: 2 }).prism(disc.map(([a, e]) => [a * r0, e * r0] as const), [y - 6, y], { capStyle: { layer: L.Under, body: DARK.steel, a: c, ai: 0.9, b: N.cyan, bi: 2 }, tile: 60 });
    b.style(solid(c, 3)).prism(disc.map(([a, e]) => [a * r0 * 1.005, e * r0 * 1.005] as const), [y - 2.6, y + 0.4], { cap: false, stretch: true });
    b.at(null);
  }
  for (let k = -8; k <= 8; k++) city.plan.take(x, z + k * 18, 1, 0, Math.sqrt(Math.max(1, 1 - (k / 8.4) ** 2)) * 150, 10);
  // Verkehr in mehreren Etagen quer durch die Schlucht
  for (const [i, dz, y, a] of [[0, -190, -22, 0.10], [1, -90, -78, -0.14], [2, 20, -40, 0.05], [3, 120, -108, 0.2], [4, 210, -14, -0.08]] as const) {
    const path = Array.from({ length: 13 }, (_, k) => v3(x - 720 + k * 120, y, z + dz + (k - 6) * 120 * a));
    deck(city, path, 24, d, { seed: 40 + i, gap: 24, speed: 74, piers: true, reserve: true, straight: true });
  }
  for (let i = 0; i < 9; i++) {
    const a = v3(x - 900, -130 + i * 26, z - 230 + i * 58); const e = v3(x + 700, -110 + i * 24, z + 190 - i * 46);
    let free = true; for (let k = 0; k <= 400 && free; k++) { const q = a.clone().lerp(e, k / 400); free = city.corridor.hit(q.x, q.y, q.z, false, 4) < 0; }
    if (free) city.streaks.flow(i & 1 ? [a, e] : [e, a], { gap: 30, speed: 80, color: i % 3 ? N.ice : N.amber, power: 3.4, width: 1.2, len: 14, seed: 60 + i, skip: 0.3 });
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
    b.style({ ...facade(d, r, layer, 1.2), body: DARK.rust, a: k % 4 === 2 ? N.warm : N.amber, b: k % 3 ? N.orange : N.cyan }).prism(at(r1), [y, y1], { shape: (q) => (q === y ? [r0 / r1, r0 / r1, 0, 0] : [1, 1, 0, 0]), u0: k * 0.31, cap: false });
    b.style(solid(k % 3 === 1 ? N.cyan : N.orange, 2.4)).prism(at(r1 + 0.6), [y1 - 2.2, y1], { cap: false, stretch: true });
    b.style({ layer: L.Under, body: DARK.steel, a: N.amber, ai: 1.4, b: N.red, bi: 2 }).prism(at(r1), [y1, y + band], { shape: (q) => (q === y1 ? [1, 1, 0, 0] : [radius(y + band) * 0.94 / r1, radius(y + band) * 0.94 / r1, 0, 0]), cap: false });
  }
  // Finnen wie Kielplanken, laufen über die ganze Höhe
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3; const c = Math.cos(a); const s = Math.sin(a);
    b.stand(cx, 0, cz, c, s);
    for (let y = GROUND; y < 640; y += 164) {
      b.style({ layer: L.Slit, body: DARK.soot, a: N.amber, ai: 1.4, b: N.red, bi: 2.8 }).prism(rect(9, 7, radius(y + 82) + 4, 0), [y, y + 164], { cap: false });
    }
  }
  b.stand(cx, 0, cz);
  b.style({ layer: L.Module, body: DARK.rust, a: N.warm, ai: 1.6, b: N.red, bi: 2.4 }).prism(polygon(12, 82), [top, top + 40], { shape: (y) => (y > top ? [0.4, 0.4, 0, 0] : [1, 1, 0, 0]) });
  b.style({ layer: L.Tech, body: DARK.steel }).prism(polygon(5, 9), [top + 40, top + 210], { shape: (y) => (y > top + 50 ? [0.15, 0.15, 0, 0] : [1, 1, 0, 0]) });
  b.at(null);
  city.streaks.lamp(v3(cx, top + 212, cz), N.red, 5, 6, 0.42, 0);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; city.streaks.lamp(v3(cx + Math.cos(a) * 84, top, cz + Math.sin(a) * 84), N.red, 4, 3.4, 0.42, i / 8); }
  for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.5; city.streaks.beam(v3(cx + Math.cos(a) * 100, 520, cz + Math.sin(a) * 100), v3(Math.cos(a) * 420, 190, Math.sin(a) * 420), N.warm, 0.2, 34, 160, 0.3, i / 4); }
  for (let q = -14; q <= 14; q++) { const h = Math.sqrt(1 - (q / 15) ** 2) * 228; city.plan.take(cx, cz + q * 16, 1, 0, h, 9); }
}

/** Schiefe Türme: lehnen sich über die Abfahrt. */
export function buildLeaning(city: City): void {
  const r = makeRandom(31);
  let k = 0;
  for (let s = city.S(51.1); s < city.S(57.2); s += 104, k++) {
    const side = k & 1 ? 1 : -1; const f = city.frame(s); const d = city.district(s); const out = flatSide(f).multiplyScalar(side);
    const b = city.massAt(f.pos.x, f.pos.z, d); const road = f.pos.y; const top = road + 190 + 60 * r();
    for (let off = f.width / 2 + 62; off < 130; off += 8) {
      const x = f.pos.x + out.x * off; const z = f.pos.z + out.z * off; const lean = off * (0.95 + 0.3 * r());
      const shape = (y: number): readonly [number, number, number, number] => { const q = Math.max(0, (y - road + 60) / (top - road + 60)); return [1 - 0.25 * q, 1 - 0.3 * q, 0, -lean * q ** 1.15]; };
      if (city.plan.taken(x, z, out.z, -out.x, 16, 14)) continue;
      const poly = rect(19, 17); const ys = [GROUND, road - 60, road, road + 50, road + 110, top]; const main = facade(d, r, [L.Fins, L.Glass, L.Ribbon][k % 3]!, 1.2);
      const ok = city.pass(b, s, () => {
        b.stand(x, 0, z, out.z, -out.x).style(main).prism(poly, ys, { shape, capStyle: { layer: L.Tech, body: DARK.slate } });
        for (const e of [-1, 1]) b.style(solid(k % 3 ? d.key : N.cyan, 2.6)).prism(rect(0.6, 0.6, e * 19.2, -17.3), ys.slice(1), { shape: (y) => { const q = shape(y); return [q[0], q[1], q[2], q[3]]; }, cap: false, stretch: true });
      });
      if (ok) { city.plan.take(x, z, out.z, -out.x, 19, 17); break; }
    }
  }
}

/** Die Schilderwand an der Schikane: Sägezahn aus Schildern, Stockwerk über Stockwerk. */
export function buildSignWall(city: City): void {
  const r = makeRandom(66); const colors: readonly RGB[] = [N.red, N.magenta, N.amber, N.cyan, N.orange, N.red, N.pink, N.violet];
  for (const [t0, t1, side] of [[66.6, 69.2, -1], [68.9, 71.4, 1]] as const) {
    let k = 0;
    for (let s = city.S(t0); s < city.S(t1); s += 21, k++) {
      const f = city.frame(s); const d = city.district(s); const out = flatSide(f).multiplyScalar(side); const t = f.tangent.clone().setY(0).normalize();
      const b = city.massAt(f.pos.x, f.pos.z, d);
      for (let off = f.width / 2 + 9; off < 70; off += 5) {
        const p = f.pos.clone().addScaledVector(out, off); const q = p.clone().addScaledVector(t, 9).addScaledVector(out, 13);
        // Von der Straße gesehen läuft die Tafel von p (nah) nach q (fern), die Vorderseite zeigt dem Fahrer entgegen
        const [a, e] = side < 0 ? [q, p] : [p, q];
        const ok = city.pass(b, s, () => {
          for (let j = 0, y = -46; y < 84; j++) {
            const h = [13, 22, 9, 16, 26][(j + k) % 5]!; const c = colors[(k * 3 + j * 5) % colors.length]!; const c2 = colors[(k + j * 3 + 2) % colors.length]!; const y0 = f.pos.y + y; const y1 = y0 + h - 1.2;
            const P = [v3(a.x, y0, a.z), v3(e.x, y0, e.z), v3(e.x, y1, e.z), v3(a.x, y1, a.z)] as const;
            const kind = (k + j * 2) % 4;
            if (h < 12) { b.style({ layer: L.Ticker, body: DARK.steel, a: c, ai: 2.6, b: c2, bi: 2.6, mode: Mode.ScrollU, rate: 0.08 }).quad(...P, 0, 0.5, 0.45, 0.75); }
            else if (kind === 0 && h > 15) panel(b, P, c, c2, k + j, r());
            else if (kind === 3) { const v = 0.75 - ((k + j) % 3) * 0.25; b.style({ layer: L.Words, body: DARK.steel, a: c, ai: 2.8, b: c2, bi: 2.2 }).quad(...P, 0, v + 0.004, 1, v + 0.246); }
            else { const col = (k + j) % 4; b.style({ layer: kind === 1 ? L.ColumnA : L.ColumnB, body: DARK.steel, a: c, ai: col === 0 ? 1.2 : 2.5, b: c2, bi: 2.2 }).quad(...P, col / 4 + 0.004, 0, col / 4 + 0.246, h / 64); }
            y += h;
          }
          b.style({ layer: L.Tech, body: DARK.soot, a: d.key, ai: 0.8, b: d.second, bi: 1 });
          const lo = v3(0, GROUND - f.pos.y, 0); const hi = v3(0, 84, 0); const o = out.clone().multiplyScalar(4).addScaledVector(t, 2);
          b.quad(a.clone().add(lo), e.clone().add(lo), e.clone().setY(f.pos.y - 46), a.clone().setY(f.pos.y - 46), 0, 0, 0.3, 2.4);
          b.quad(e.clone().add(o).add(lo), a.clone().add(o).add(lo), a.clone().add(o).add(hi), e.clone().add(o).add(hi), 0, 0, 0.3, 4.6);
        });
        if (ok) { city.plan.take(p.x, p.z, t.x, t.z, 11, 14); break; }
      }
    }
  }
}

/** Hologramme zwischen den Türmen: Tidenkurven, Gitter, Drachen. */
export function buildHolograms(city: City): void {
  const kinds = [L.Tide, L.Lattice, L.Kite] as const;
  for (const [i, [t, a, h, size]] of ([[1.4, 58, 52, 34], [4.4, -64, 60, 40], [8.8, 60, 50, 38], [22.8, -60, 48, 40], [25.2, 62, 60, 44], [29.7, 66, 58, 46], [33, -62, 50, 36], [41, -72, 56, 44], [45, -74, 60, 44], [49.2, -70, 54, 40], [54.8, -62, 48, 36], [58.6, 60, 48, 36], [61.8, -62, 52, 40], [64.6, 60, 52, 38], [69.8, -60, 56, 38]] as const).entries()) {
    const s = city.S(t); const f = city.frame(s); const d = city.district(s); const side = flatSide(f); const c = f.pos.clone().addScaledVector(side, a).add(v3(0, h, 0));
    // Leicht zur Fahrbahn gedreht, damit das Bild früh lesbar ist
    const x = side.clone().multiplyScalar(size / 2).addScaledVector(f.tangent.clone().setY(0), (-Math.sign(a) * size) / 6); const y = v3(0, size / 2, 0);
    const p = [c.clone().sub(x).sub(y), c.clone().add(x).sub(y), c.clone().add(x).add(y), c.clone().sub(x).add(y)] as const;
    const m = v3(0, 4, 0);
    city.holo.quad(p, kinds[i % 3]!, i % 2 ? d.second : d.key, 1.5, { uv: [0.01, 0.51, 0.49, 0.99], frames: 0.4, phase: (i * 0.37) % 1, move: [m, m, m, m], rate: 0.12 });
  }
}

/** Wenige riesige Umrisse hinter der Stadt. Sie verschwinden nur halb im Dunst. */
export function buildHorizon(city: City): void {
  const b = city.horizon; b.flags = HORIZON; b.street = [0.3, 0.08, 0.3];
  const line = (a: Vector3, e: Vector3, c: RGB, w: number, p = 2.4): void => { b.style(solid(c, p)).beam(a, e, w, w, 1e6); };
  // Das Kielgerippe: Spanten eines umgedrehten Schiffs, 900 m hoch, im Norden
  for (let i = 0; i < 9; i++) {
    const x = -300 + i * 240; const H = 940 * Math.sin(((i + 1.4) / 11) * Math.PI); const z = 4300;
    for (const s of [-1, 1]) {
      const P = Array.from({ length: 7 }, (_, k) => { const q = k / 6; return v3(x, GROUND + H * Math.sin(q * 1.5), z + s * 430 * Math.cos(q * 1.5)); });
      for (let k = 0; k < 6; k++) { b.style({ layer: L.Fins, body: DARK.wall, a: N.violet, ai: 1.4, b: N.magenta, bi: 2.4 }).beam(P[k]!, P[k + 1]!, 58 - k * 4, 66 - k * 5, 90); }
      if (s < 0) for (let k = 1; k < 6; k++) line(P[k]!.clone().add(v3(0, 0, -36)), P[k + 1]!.clone().add(v3(0, 0, -36)), i % 3 ? N.magenta : N.cyan, 7);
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
      b.stand(x + (k % 2 ? 0.16 : -0.1) * w, 0, z + (k % 2 ? -0.12 : 0.14) * w).style({ layer: [L.Ribbon, L.Fins, L.Hab, L.Module][(k + (w % 4)) % 4]!, body: DARK.wall, a: c, ai: 1.5, b: c, bi: 2.2 }).prism(rect(q, q), rows(y, y1), { tile: 120 });
      b.style(solid(c, 2.4)).prism(rect(q + 3, q + 3), [y1 - 9, y1], { cap: false, stretch: true });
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
  const free = (x: number, z: number, q: number): void => { for (let k = -q; k <= q; k += 14) city.plan.take(x, z + k, 1, 0, q, 7); };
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
  for (const [i, [x, z, y]] of ([[-260, 300, 90], [420, 520, 120], [900, 160, 150], [1700, -300, 130], [2560, -900, 120], [2500, 260, 100], [620, -1150, 140], [-700, -900, 90], [180, -2150, 110], [1000, -2300, 140]] as const).entries())
    city.streaks.beam(v3(x, y, z), v3((i % 3 - 1) * 120, 520, (i % 2 ? 1 : -1) * 90), i % 3 === 0 ? N.ice : i % 3 === 1 ? N.pink : N.warm, 0.24, 30, 190, 0.32 + 0.05 * (i % 4), i * 0.17);
}

