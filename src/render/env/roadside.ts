import { Vector3 } from 'three';
import type { TrackFrame } from '../../track/track';
import { L } from './atlas';
import { Batch, FOCAL, GROUND, makeRandom, polygon, SUPPORT } from './batch';
import { City, flatSide, frameMatrix, local, solid, v3 } from './kit';
import { DARK, N, type District, type RGB } from './palette';
import { boxAlong, boxOf, type Solid } from './solids';
import { blade, endTower, facade, seat, type Seat } from './towers';

const frameStyle = (d: District, power = 1): Parameters<Batch['style']>[0] => ({ layer: L.Tech, body: DARK.steel, a: d.key, ai: 0.5 * power });

/** Punkt in der Fläche der Fahrbahn, folgt auch der Wölbung der Halbröhre. */
function skin(city: City, f: TrackFrame, u: number, h: number): Vector3 { return city.track.surface(f, u, h).pos; }

/** Kielspant: fasst die Fahrbahn wie eine Schiffsrippe von unten. Beton und Stahl, nur die Spitze leuchtet. */
function rib(city: City, s: number, side: number, d: District, tall: number, off = 0): boolean {
  const f = city.frame(s); const w = f.width / 2; const b = city.fineAt(f.pos.x, f.pos.z, d);
  const p = [[w * 0.55, -7.2], [w + 5.0, -6.6], [w + 7.4, 1.0], [w + 7.2, 9], [w + 5.6 + tall * 0.1, tall]].map(([u, h]) => skin(city, f, side * (u! + off), h!));
  // Hohe Spitzen nicht vor eine Hochstraße stellen: im Bild stießen sie an die Fahrbahn
  if (tall > 12 && city.solids.near({ kind: 'spant', owner: 0, x: p[4]!.x, z: p[4]!.z, rx: 1, rz: 0, hx: 1, hz: 1, y0: p[3]!.y, y1: p[4]!.y }, 24, ['bahn'])) return false;
  const owner = city.solids.owner(); const boxes = [0, 1, 2, 3].map((i) => boxAlong('spant', owner, p[i]!, p[i + 1]!, 1, 1, 1));
  return city.count(city.fit(b, boxes, () => {
    for (let i = 0; i < 4; i++) { const k = [1.9, 1.7, 1.4, 1.0][i]!; b.style({ layer: L.Tech, body: i < 2 ? DARK.concrete : DARK.steel }).beam(p[i]!, p[i + 1]!, k, k * 1.5, 14); }
    const q = [p[4]!.clone().lerp(p[3]!, 0.36), p[4]!].map((v) => v.lerp(skin(city, f, 0, 16), 0.03).addScaledVector(f.tangent, -0.8));
    b.style(solid(tall > 18 ? N.amber : N.glass, 2.2)).beam(q[0]!, q[1]!, 0.42, 0.42, 1e6);
  }), s);
}

/** Peilmast am Sprung: dunkler Schaft, darauf ein geschlossener Stahlkern mit vier schmalen Leuchtfeldern je Seite, durch Ringe getrennt, oben ein Kopf mit Lichtkrone. */
function beacon(b: Batch, p: Vector3, y: number, c: RGB, top: RGB): void {
  const steel = { layer: L.Tech, body: DARK.steel, a: N.amber, ai: 0.8 } as const; const high = 3.3; const gap = 0.7; const foot = y - 4 * (high + gap);
  b.stand(p.x, 0, p.z).style(steel).prism(polygon(4, 2.6), [GROUND, -20, foot], { shape: (h) => (h > -20 ? [0.36, 0.36, 0, 0] : [1, 1, 0, 0]), cap: false });
  b.style({ layer: L.Tech, body: DARK.soot }).box(0, (foot + y) / 2, 0, 0.62, (y - foot) / 2, 0.62, { cap: false, floor: false });
  for (let i = 0; i < 4; i++) {
    const y0 = foot + i * (high + gap) + gap; const y1 = y0 + high;
    b.style(steel).box(0, y0 - gap / 2, 0, 0.84, gap / 2, 0.84);
    // Die Felder lassen an den Kanten einen dunklen Rahmen stehen
    b.style(solid(i === 3 ? top : c, 2.6));
    for (const [n, m] of [[0, 1], [1, 0], [0, -1], [-1, 0]] as const) { const q = (w: number, h: number): Vector3 => v3(n * 0.66 + m * w, h, m * 0.66 - n * w); b.quad(q(-0.36, y0 + 0.15), q(0.36, y0 + 0.15), q(0.36, y1 - 0.15), q(-0.36, y1 - 0.15), 0, 0, 1, 1); }
  }
  b.style(steel).prism(polygon(6, 0.95), [y, y + 0.5, y + 2.2], { shape: (h) => (h > y + 1 ? [0.25, 0.25, 0, 0] : [1, 1, 0, 0]), floor: true });
  b.style(solid(top, 2.4)).prism(polygon(8, 1.3), [y + 0.55, y + 0.8], { stretch: true, floor: true, capStyle: { layer: L.Tech, body: DARK.steel } });
}

/** Schildmast neben der Fahrbahn. */
function signMast(city: City, s: number, side: number, d: District, i: number): boolean {
  const f = city.frame(s); if (f.up.y < 0.8) return rib(city, s, side, d, 20);
  const w = f.width / 2; const b = city.fineAt(f.pos.x, f.pos.z, d);
  const out = flatSide(f).multiplyScalar(side); const o = skin(city, f, side * (w + 11), 0);
  const foot = GROUND - o.y;
  // Vor und unter einer Hochstraße sähe das Schild aus, als schnitte es durch die Fahrbahn
  if (city.solids.near({ kind: 'mast', owner: 0, x: o.x, z: o.z, rx: out.z, rz: -out.x, hx: 1, hz: 5, y0: o.y - 4, y1: o.y + 34 }, 30, ['bahn'])
    || city.solids.near({ kind: 'mast', owner: 0, x: o.x, z: o.z, rx: 1, rz: 0, hx: 0.8, hz: 0.8, y0: GROUND, y1: o.y }, 3, ['bahn'])) return false;
  return city.count(city.claim(b, 'mast', city.solids.owner(), out.z, -out.x, () => {
    b.stand(o.x, o.y, o.z, out.z, -out.x);
    b.style(frameStyle(d)).box(0, (26 + foot) / 2, 0, 0.8, (26 - foot) / 2, 0.8, { tile: 14, floor: false });
    blade(b, 0, 4 + (i % 3) * 3, -0.8, 4.2, 19, d.neon[i % d.neon.length]!, d.neon[(i + 1) % d.neon.length]!, i % 8, (i % 4) / 4);
  }), s);
}

/** Lichttor: geschlossenes Vieleck um die Fahrbahn, Front leuchtet. */
export function portal(city: City, s: number, d: District, c: RGB, o: { sign?: number; grow?: number; owner?: number } = {}): boolean {
  const f = city.frame(s); const w = f.width / 2; const g = o.grow ?? 0; const b = city.massAt(f.pos.x, f.pos.z, d);
  const pts = [[-w - 9, -8.5], [-w - 13 - g, 9], [-w + 1, 29 + g], [w - 1, 29 + g], [w + 13 + g, 9], [w + 9, -8.5]];
  const P = pts.map(([a, h]) => local(f, a!, h!)); const owner = o.owner ?? city.solids.owner();
  const ok = city.count(city.fit(b, P.map((a, i) => boxAlong('bogen', owner, a, P[(i + 1) % P.length]!, 1.5, 1.5, 1.5)), () => {
    for (let i = 0; i < P.length; i++) {
      const a = P[i]!; const e = P[(i + 1) % P.length]!;
      b.style(frameStyle(d, 1.4)).beam(a, e, 2.6, 4.2, 14);
      if (i === P.length - 1) continue;
      b.style(solid(c, 2.0)).beam(a.clone().addScaledVector(f.tangent, -1.9), e.clone().addScaledVector(f.tangent, -1.9), 0.7, 0.7, 1e6);
    }
    if (o.sign !== undefined) {
      const y = 24 + g; const hw = w * 0.86; const v = 0.75 - o.sign * 0.25;
      for (const dir of [-1, 1]) {
        const q = (a: number, h: number): Vector3 => local(f, a * -dir, h, dir * 2.6);
        b.style({ layer: L.Words, body: DARK.steel, a: c, ai: 3.2, b: d.second, bi: 2.2 });
        b.quad(q(-hw, y), q(hw, y), q(hw, y + 9), q(-hw, y + 9), 0, v + 0.004, 1, v + 0.246);
      }
    }
  }), s);
  if (!ok) console.warn(`Tor bei s=${s.toFixed(0)} passt nicht`);
  return ok;
}

/** Ring aus Kastensegmenten um einen Punkt der Strecke. Der Radius wächst, bis der Korridor frei ist. */
export function ring(city: City, s: number, d: District, c: RGB, o: { r: number; h: number; wide: number; thick: number; segs?: number; from?: number; to?: number; near?: boolean; lit?: number; focal?: boolean; owner?: number }): boolean {
  const f = city.frame(s); const owner = o.owner ?? city.solids.owner(); const flat = flatSide(f); const m = frameMatrix(f); const segs = o.segs ?? 24; const a0 = o.from ?? 0; const a1 = o.to ?? Math.PI * 2;
  for (let grow = 0; grow < 40; grow += 3) {
    const b = o.focal ? city.horizon : city.massAt(f.pos.x, f.pos.z, d); const R = o.r + grow; if (o.focal) b.flags = FOCAL; const T = o.thick; const W = o.wide / 2;
    const build = (): void => {
      b.at(frameMatrix(f));
      const row = (r: number, z: number): Vector3[] => Array.from({ length: segs + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / segs; return v3(Math.cos(a) * r, o.h + Math.sin(a) * r, z); });
      const I0 = row(R, W); const I1 = row(R, -W); const O0 = row(R + T, W); const O1 = row(R + T, -W);
      const strip = (p: Vector3[], q: Vector3[], flip: boolean): Vector3[][] => p.map((v, i) => (flip ? [q[i]!, v] : [v, q[i]!]));
      // Lichtbogen: dunkler Metallkörper, vorn und innen ein Leuchtband aus Segmenten
      const uPer = Math.max(16, R * 0.62); const eps = 0.004;
      b.style({ layer: L.Arch, body: DARK.steel, a: c, ai: o.lit ?? 2.0, b: N.amber, bi: 2 });
      b.sheet(strip(I0, O0, false), { flip: true, uPer, vPer: T / (0.5 - 2 * eps), v0: eps });
      b.sheet(strip(I1, O1, true), { flip: true, uPer, vPer: T / (0.5 - 2 * eps), v0: eps });
      b.sheet(strip(I0, I1, true), { flip: true, uPer, vPer: o.wide / (0.25 - 2 * eps), v0: 0.5 + eps });
      b.style({ layer: L.Arch, body: DARK.steel }).sheet(strip(O0, O1, false), { flip: true, uPer, vPer: o.wide / (0.25 - 2 * eps), v0: 0.75 + eps });
      if (o.focal) { const E0 = row(R - 0.2, W + 0.3); const E1 = row(R + 2.2, W + 0.3); b.style(solid(c, 3)).sheet(strip(E0, E1, false), { flip: true, uPer: 1e6, vPer: 1e6, v0: 0.25 }); }
    };
    const boxes = Array.from({ length: segs }, (_, i): Solid => {
      const p: number[] = []; for (const q of [i, i + 1]) for (const e of [R, R + T]) for (const z of [-W, W]) { const a = a0 + ((a1 - a0) * q) / segs; const v = v3(Math.cos(a) * e, o.h + Math.sin(a) * e, z).applyMatrix4(m); p.push(v.x, v.y, v.z); }
      return boxOf('bogen', owner, flat.x, flat.z, p);
    });
    if (city.fit(b, boxes, build)) { if (o.near) city.count(true, s); return true; }
  }
  return false;
}

/** Pfeiltafel quer zur Fahrt: weist die Richtung der nächsten Kurve. `side` 0 = hängt über der Fahrbahn, sonst steht sie daneben auf einem Mast. `dir` -1 = links. */
function chevrons(city: City, s: number, side: number, h: number, dir: number, size: number, hang = 9, owner = city.solids.owner()): boolean {
  const f = city.frame(s); const d = city.district(s); const b = city.massAt(f.pos.x, f.pos.z, d); const out = flatSide(f); const back = f.tangent.clone().setY(0).normalize(); const o = f.pos.clone().addScaledVector(out, side * (f.width / 2 + 14)); const hw = 8.5 * size; const hh = 3.6 * size;
  return city.count(city.claim(b, side ? 'mast' : 'bogen', owner, out.x, out.z, () => {
    // Lokales +z zeigt dem Fahrer entgegen. Über der Fahrbahn neigt sich die Tafel mit ihr in die Kurve
    let z = 1; if (side) { b.stand(o.x, o.y + h, o.z, out.x, out.z); z = back.x * -out.z + back.z * out.x > 0 ? -1 : 1; } else b.at(frameMatrix(f).setPosition(local(f, 0, h)));
    b.style({ layer: L.Tech, body: DARK.soot }).box(0, 0, 0, hw, hh, 0.5, {});
    for (let i = -1; i <= 1; i++) for (const q of [-1, 1]) {
      const c = i * 5.2 * size; const tip = v3(c + dir * 1.9 * size, 0, z * 0.9); const end = v3(c - dir * 1.5 * size, q * 2.7 * size, z * 0.9);
      b.style(solid(N.amber, 3.0)).beam(tip, end, 1.1 * size, 0.5, 1e6);
    }
    if (side) b.style({ layer: L.Tech, body: DARK.steel }).box(0, (GROUND - o.y - h - hh) / 2, 0, 0.9, (o.y + h - hh - GROUND) / 2, 0.7, { cap: false, floor: false });
    else for (const x of [-hw + 1, hw - 1]) b.style({ layer: L.Tech, body: DARK.steel }).box(x, hh + hang / 2 - 0.1, 0, 0.35, hang / 2, 0.35, { cap: false, floor: false });
  }), s);
}

/** Rundes Lichttor: ein Bogen aus dunklem Metall, der die Fahrbahn von unten fasst. */
export function arch(city: City, s: number, d: District, c: RGB, sign = -1): boolean {
  const f = city.frame(s); const w = f.width / 2; const r = w + 13;
  if (!ring(city, s, d, c, { r, h: 1, wide: 4.6, thick: 3.8, segs: 26, from: -0.34, to: Math.PI + 0.34, near: true, lit: 2.3 })) { console.warn(`Bogen bei s=${s.toFixed(0)} passt nicht`); return false; }
  if (sign >= 0) {
    const b = city.massAt(f.pos.x, f.pos.z, d); const hw = 17; const y = r - 8.5; const v = 0.75 - sign * 0.25;
    city.put(b, () => { for (const dir of [-1, 1]) {
      const q = (a: number, h: number): Vector3 => local(f, a * -dir, h, dir * 1.2);
      b.style({ layer: L.Words, body: DARK.steel, a: c, ai: 2.8, b: N.amber, bi: 1.2 }).quad(q(-hw, y), q(hw, y), q(hw, y + 7), q(-hw, y + 7), 0, v + 0.004, 1, v + 0.246);
    } });
  }
  return true;
}

/** Bodenplatte einer Hochstraße mit Verkehr in beide Richtungen. Gebaut wird das längste freie Stück, beide Enden verschwinden in einem Turm. */
export function deck(city: City, line: readonly Vector3[], width: number, d: District, o: { gap?: number; speed?: number; seed?: number; straight?: boolean } = {}): void {
  const hw = width / 2; const owner = city.solids.owner(); const slab = (a: Vector3, e: Vector3): Solid => boxAlong('bahn', owner, a, e, hw, 2.4, 1.6);
  const seed = o.seed ?? 1; const r = makeRandom(3000 + seed); const probe = new Batch();
  const free = line.slice(1).map((e, i) => { const a = line[i]!; if (city.solids.tight(slab(a, e))) return false; probe.rollback({ v: 0, i: 0 }); probe.beam(a, e, width, 5); return city.corridor.batchHit(probe, { v: 0, i: 0 }) < 0; });
  let from = 0; let to = 0; for (let i = 0; i < free.length; i++) { if (!free[i]) continue; let k = i; while (k < free.length && free[k]) k++; if (k - i > to - from) { from = i; to = k; } i = k; }
  const end = (i: number, k: number): Seat | null => seat(city, line[i]!, line[i]!.clone().sub(line[k]!).setY(0).normalize(), owner, [22, 16, 12.5], 24);
  let first: Seat | null = null; let last: Seat | null = null;
  while (to - from > 2 && !(first = end(from, from + 1))) from++;
  while (to - from > 2 && !(last = end(to, to - 1))) to--;
  if (!first || !last) return;
  const path = line.slice(from, to + 1); endTower(city, first, path[0]!, owner, d, r, [16, 24]); endTower(city, last, path[path.length - 1]!, owner, d, r, [16, 24]);
  const L0: Vector3[] = []; const R0: Vector3[] = [];
  path.forEach((p, i) => {
    const t = path[Math.min(path.length - 1, i + 1)]!.clone().sub(path[Math.max(0, i - 1)]!); const side = v3(-t.z, 0, t.x).normalize();
    L0.push(p.clone().addScaledVector(side, -hw)); R0.push(p.clone().addScaledVector(side, hw));
  });
  const down = v3(0, -2.4, 0); let run = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = L0[i]!; const b0 = R0[i]!; const c = R0[i + 1]!; const e = L0[i + 1]!; const m = path[i]!; const len = m.distanceTo(path[i + 1]!);
    const b = city.massAt((m.x + path[i + 1]!.x) / 2, (m.z + path[i + 1]!.z) / 2, d);
    const A = a.clone().add(down); const B = b0.clone().add(down); const C = c.clone().add(down); const E = e.clone().add(down);
    const u1 = run + len / 60;
    b.style({ layer: L.Deck, body: DARK.slate, a: N.amber, ai: 0.8, b: N.office, bi: 0.4 });
    // u läuft längs: Ecken so gedreht, dass v quer liegt
    const k = b.vertex(b0.x, b0.y, b0.z, 0, 1, 0, run, 0); b.vertex(c.x, c.y, c.z, 0, 1, 0, u1, 0); b.vertex(e.x, e.y, e.z, 0, 1, 0, u1, 1); b.vertex(a.x, a.y, a.z, 0, 1, 0, run, 1);
    b.tri(k, k + 1, k + 2); b.tri(k, k + 2, k + 3);
    b.style({ layer: L.Girder, body: DARK.concrete, b: N.amber, bi: 2.2 });
    b.quad(B, C, c, b0, run * 2, 0.008, u1 * 2, 0.117); b.quad(E, A, a, e, run * 2, 0.008, u1 * 2, 0.117);
    b.quad(A, E, C, B, run * 2, 0.508, u1 * 2, 0.992);
    city.solids.add(slab(m, path[i + 1]!));
    const t = path[i + 1]!.clone().sub(m).normalize(); city.plan.take((m.x + path[i + 1]!.x) / 2, (m.z + path[i + 1]!.z) / 2, t.x, t.z, len / 2, hw + 6);
    run = u1;
  }
  for (let i = 1; i < path.length - 1; i += 2) for (const k of [i, i + 1]) {
    if (k >= path.length - 1) break; const m = path[k]!; const h = m.y - 2.4 - GROUND; const b = city.massAt(m.x, m.z, d);
    if (city.fit(b, [{ kind: 'pfeiler', owner, x: m.x, z: m.z, rx: 1, rz: 0, hx: 3.2, hz: 3.2, y0: GROUND, y1: m.y - 2.4 }], () => { b.stand(m.x, GROUND, m.z).style({ layer: L.Wall, body: DARK.concrete }).prism(polygon(6, 3.4), [0, h * 0.4, h], { cap: false }); })) break;
  }
  const ends = o.straight ? [0, path.length - 1] : path.map((_, i) => i);
  const lane = (q: number, y = 1.1): Vector3[] => ends.map((i) => [path[i]!, i] as const).map(([p, i]) => v3(p.x + (R0[i]!.x - L0[i]!.x) * q, p.y + y, p.z + (R0[i]!.z - L0[i]!.z) * q));
  const gap = (o.gap ?? 34) * 1.5; const speed = o.speed ?? 62;
  for (const q of [0.24]) {
    city.streaks.flow(lane(q), { gap: gap * (1 + q), speed: speed * (1.1 - q), color: N.orange, power: 3.2, width: 0.75, len: 11, seed, skip: 0.25 });
    city.streaks.flow(lane(-q).reverse(), { gap: gap * (1 + q), speed: speed * (1.05 - q), color: [1, 0.86, 0.66], power: 2.6, width: 0.8, len: 10, seed: seed + 9, skip: 0.25 });
  }
}

/** Durchhängendes Kabelbündel, dunkel und dünn. Beide Enden stecken in einer Wand. */
function cable(city: City, a: Vector3, e: Vector3, sag: number, w: number, d: District, s: number): boolean {
  const b = city.fineAt((a.x + e.x) / 2, (a.z + e.z) / 2, d); const n = 7; const owner = city.solids.owner();
  const P = Array.from({ length: n + 1 }, (_, i) => { const k = i / n; const p = a.clone().lerp(e, k); p.y -= sag * 4 * k * (1 - k); return p; });
  const ok = city.count(city.fit(b, P.slice(1).map((q, i) => boxAlong('steg', owner, P[i]!, q, 0.2, 0, w)), () => {
    b.style({ layer: L.Solid, body: DARK.soot });
    for (let i = 0; i < n; i++) {
      const p = P[i]!; const q = P[i + 1]!; const p1 = p.clone(); const q1 = q.clone(); p1.y += w; q1.y += w;
      b.quad(p, q, q1, p1, 0.25, 0.25, 0.25, 0.25); b.quad(q, p, p1, q1, 0.25, 0.25, 0.25, 0.25);
    }
  }), s);
  if (ok) moor(city, 'Kabel', a, e, 1.5);
  return ok;
}
/** Trägt beide Enden für die Prüfung ein: auf den letzten Metern muss eine Wand kommen. */
function moor(city: City, what: string, a: Vector3, e: Vector3, up: number): void {
  const t = e.clone().sub(a).setY(0).normalize(); for (const [p, q] of [[a, 1], [e, -1]] as const) city.anchors.push({ what, a: p.clone().addScaledVector(t, q * 30).setY(p.y + up), b: p.clone().setY(p.y + up) });
}

/** Alles, was im Takt von 30 bis 120 m neben und über der Fahrbahn steht. */
export function buildRoadside(city: City): void {
  const { track } = city; const S = city.S;

  // Peilmasten zu beiden Seiten des Sprungs: Takt über dem Abgrund und Richtung für die Landung
  for (let s = S(25.9), k = 0; s < S(29.4); s += 27, k++) {
    const side = k & 1 ? 1 : -1; const f = city.frame(s); const d = city.district(s);
    const p = f.pos.clone().addScaledVector(flatSide(f), side * (f.width / 2 + 10)); const b = city.massAt(p.x, p.z, d); const y = f.pos.y + 16 + 6 * (k % 3); const cold = k % 4 < 2;
    city.count(city.claim(b, 'mast', city.solids.owner(), 1, 0, () => beacon(b, p, y, cold ? N.blue : N.amber, cold ? N.amber : N.blue)), s);
  }

  // Pfeiler unter der Strecke
  for (let s0 = 70; s0 < track.length; s0 += 96) for (const ds of [0, 14, -14, 28, -28, 42]) {
    const s = s0 + ds; const f = city.frame(s); if (f.up.y < 0.8 || city.corridor.inGap(s, 14)) continue;
    const d = city.district(s); const b = city.massAt(f.pos.x, f.pos.z, d); b.flags = SUPPORT;
    const h = f.pos.y - 5 - GROUND;
    const ok = city.claim(b, 'pfeiler', city.solids.owner(), f.right.x, f.right.z, () => { b.stand(f.pos.x, GROUND, f.pos.z, f.right.x, f.right.z).style({ layer: L.Wall, body: DARK.concrete, a: N.amber, ai: 1 }).prism(polygon(6, 6.5, 4), [0, h * 0.35, h], { cap: false }); });
    b.flags = 0; if (ok) break;
  }

  // Runde Lichtbögen: auf dem Startboulevard alle 200 m, danach vor und in jeder Kurve
  for (let k = 0; k <= 5; k++) arch(city, k * 200, city.district(0), N.glass, k === 0 ? 2 : k === 2 ? 0 : -1);
  for (const [t, sign] of [[6.9, -1], [8.1, -1], [9.3, -1], [11.1, 1], [28.9, -1], [30.2, -1], [32.9, -1], [34.3, -1], [35.9, -1], [37.3, 0], [39.2, -1], [41.6, -1], [44.0, -1], [46.6, -1], [48.1, -1], [51.9, -1], [54.3, -1], [56.9, -1]] as const) arch(city, S(t), city.district(S(t)), N.glass, sign);
  // Sechseckige Rahmen nur am Schleusenbecken und an der Schilderwand
  for (const t of [24.4, 25.6]) portal(city, S(t), city.district(S(t)), N.ice);
  portal(city, S(66.2), city.district(S(67)), N.red, { sign: 2, grow: 3 });
  // Frei hinter der Schilderwand: davor und dahinter steckte ein Schenkel im Bild in einer Schildsäule
  for (const t of [71.8, 72.2, 71.6, 72.4, 72.6]) if (portal(city, S(t), city.district(S(t)), N.amber)) break;

  // Vor der Kuppe: ein hohes Tor mit großer Pfeiltafel, schon aus der Auffahrt zu sehen
  for (const t of [49.3, 49.2, 49.4, 49.1, 49.5, 49.7]) { const s = S(t); const owner = city.solids.owner(); if (!portal(city, s, city.district(s), N.amber, { grow: 13, owner })) continue; if (!chevrons(city, s, 0, 31, -1, 2.1, 2.5, owner)) console.warn('Große Pfeiltafel passt nicht'); break; }

  // Kuppe an der Arkologie: ein Tor, das über den Scheitel ragt, dahinter Pfeile an der Außenseite der Linkskurve
  for (const t of [50.8, 50.9, 50.7, 51.0, 50.6]) { const s = S(t); const w = city.frame(s).width / 2; const owner = city.solids.owner(); if (!ring(city, s, city.district(s), N.amber, { owner, r: w + 24, h: 0, wide: 5, thick: 5, segs: 28, from: -0.1, to: Math.PI + 0.1, near: true, lit: 2.4 })) continue; if (!chevrons(city, s, 0, w + 8, -1, 1.5, 9, owner)) console.warn('Pfeiltafel am Kuppentor passt nicht'); break; }
  for (const t of [51.25, 51.6, 51.95, 52.3]) chevrons(city, S(t), 1, 13, -1, 1);

  // Schleusenrad: Blickfang am Ende des Damms, die Strecke fährt mitten hindurch
  ring(city, S(20.4), city.district(S(20.4)), N.violet, { r: 128, h: 0, wide: 22, thick: 20, segs: 40, near: true, lit: 1.8, focal: true });
  ring(city, S(20.6), city.district(S(20.4)), N.cyan, { r: 100, h: 0, wide: 5, thick: 4, segs: 36, near: true, lit: 2, focal: true });
  // Rolle über der Schleuse: Ringe wie Spanten eines Rumpfs
  for (let s = S(19.2), k = 0; s < S(23.6); s += 52, k++) ring(city, s, city.district(s), k % 2 ? N.magenta : N.glass, { r: 27, h: 4, wide: 4, thick: 3.6, segs: 20, near: true, lit: 2 });
  // Überlaufrinne: Leuchtbögen von Lippe zu Lippe
  for (let s = S(57.9), k = 0; s < S(65.6); s += 43, k++) {
    const f = city.frame(s); const q = Math.min(1, f.curl / 2.6);
    ring(city, s, city.district(s), k % 2 ? N.magenta : N.glass, { r: 27, h: 14 * q, wide: 4.5, thick: 3.6, segs: 20, from: -0.25, to: Math.PI + 0.25, near: true, lit: 1.7 });
  }

  // Schlanke Leuchtstäbe außen an der Rinne, auf halbem Weg zwischen den Bögen
  for (let s = S(57.9) + 21.5, k = 0; s < S(65.6); s += 43, k++) for (const side of [-1, 1]) {
    const f = city.frame(s); const d = city.district(s); const p = f.pos.clone().addScaledVector(flatSide(f), side * (f.width / 2 + 13.5)); const b = city.fineAt(p.x, p.z, d); const y = f.pos.y + 24;
    city.count(city.claim(b, 'mast', city.solids.owner(), 1, 0, () => { b.stand(p.x, 0, p.z).style({ layer: L.Tech, body: DARK.steel }).prism(polygon(4, 0.9), [GROUND, y], { cap: false }); b.style(solid(k & 1 ? N.pink : N.cyan, 2.4)).prism(polygon(4, 1.1), [y - 9, y], { stretch: true, cap: false }); }), s);
  }

  // Einschienenbahn neben der Strecke, mit Zügen
  for (const [t0, t1, a] of [[1, 6.4, 1], [28.8, 36.4, -1]] as const) {
    const n = Math.round((S(t1) - S(t0)) / 48); const path: Vector3[] = []; let last: Vector3 | null = null; const owner = city.solids.owner();
    // Beide Enden schwenken von der Strecke weg und verschwinden in einem Turm
    const all = Array.from({ length: n + 1 }, (_, k) => { const s = S(t0) + ((S(t1) - S(t0)) * k) / n; const f = city.frame(s); const e = Math.max(0, 4 - Math.min(k, n - k)); const p = f.pos.clone().addScaledVector(flatSide(f), a * (f.width / 2 + 14.6 + 3.2 * e * e)); p.y += 15; return p; });
    const end = (i: number, k: number): Seat | null => seat(city, all[i]!, all[i]!.clone().sub(all[k]!).setY(0).normalize(), owner, [18, 14, 11], 34);
    let from = 0; let to = n; let first: Seat | null = null; let final: Seat | null = null;
    while (to - from > 6 && !(first = end(from, from + 1))) from++;
    while (to - from > 6 && !(final = end(to, to - 1))) to--;
    if (!first || !final) { console.warn(`Bahn bei t ${t0} findet keine Station`); continue; }
    const r = makeRandom(5100 + n); endTower(city, first, all[from]!, owner, city.district(S(t0)), r, [22, 34]); endTower(city, final, all[to]!, owner, city.district(S(t1)), r, [22, 34]);
    for (let k = from; k <= to; k++) {
      const s = S(t0) + ((S(t1) - S(t0)) * k) / n; const d = city.district(s); const p = all[k]!; path.push(p.clone().setY(p.y + 2.6));
      const b = city.fineAt(p.x, p.z, d);
      if (last) { const q = last; city.fit(b, [boxAlong('schiene', owner, q, p, 1, 1, 3.6)], () => { b.style(frameStyle(d, 1.5)).beam(q, p, 1.8, 1.6, 20); }); }
      if (k > from && k < to) city.count(city.claim(b, 'schiene', owner, 1, 0, () => { b.stand(p.x, 0, p.z).style(frameStyle(d)).prism(polygon(4, 1.1), [GROUND, p.y - 0.8], { cap: false }); }), s);
      last = p;
    }
    city.streaks.train(path, N.warm, { speed: 92, every: 420, width: 0.75, power: 2.4 });
  }

  // Tiefer gelegte Hochstraßen neben der Strecke
  for (const [t0, t1, a, drop] of [[0.2, 6.2, -1, 24], [24.2, 25.8, -1, 26], [29.4, 36, 1, 22], [38.5, 49.5, -1, 34], [51.4, 57, -1, 28], [58, 65, 1, 30], [66.4, 71.2, 1, 24]] as const) {
    const n = Math.round((S(t1) - S(t0)) / 60); const path: Vector3[] = [];
    for (let k = 0; k <= n; k++) { const f = city.frame(S(t0) + ((S(t1) - S(t0)) * k) / n); const p = f.pos.clone().addScaledVector(flatSide(f), a * (f.width / 2 + 30)); p.y -= drop; path.push(p); }
    deck(city, path, 20, city.district(S((t0 + t1) / 2)), { seed: Math.round(t0 * 10), gap: 40 });
  }

}

/** Überbauungen, große Ringe und Aussichtsscheiben. Kommen nach den Hochstraßen und suchen sich freie Stellen. */
export function buildMegas(city: City): void {
  const S = city.S; const r = makeRandom(2026);
  // Überbauungen: breite Decks über der Strecke, von unten hell
  for (const [t, len] of [[23.9, 60], [47.2, 60], [68.4, 70]] as const) {
    place: for (const dt of [0, 0.3, -0.3, 0.6, -0.6, 1, -1, 1.4, -1.4]) {
    const s = S(t + dt); const f = city.frame(s); const d = city.district(s); const side = flatSide(f); if (f.up.y < 0.9) continue; const b = city.massAt(f.pos.x, f.pos.z, d); const owner = city.solids.owner();
    for (let h = 31; h < 60; h += 5) {
      const box = (hx: number, y0: number, y1: number, hz: number): Solid => ({ kind: 'turm', owner, x: f.pos.x, z: f.pos.z, rx: side.x, rz: side.z, hx, hz, y0: f.pos.y + h + y0, y1: f.pos.y + h + y1 });
      // Vier Pfeiler neben der Fahrbahn tragen das Deck
      const legs = [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([q, e]): Solid => { const a = q! * 50; const c = e! * (len / 2 - 8); return { kind: 'pfeiler', owner, x: f.pos.x + side.x * a - side.z * c, z: f.pos.z + side.z * a + side.x * c, rx: side.x, rz: side.z, hx: 3.6, hz: 3.6, y0: GROUND, y1: f.pos.y + h }; });
      const ok = city.count(city.fit(b, [box(62, 0, 2, len / 2), box(60, 2, 22, len / 2 - 3), box(44, 22, 46, len / 3), ...legs], () => {
        for (const q of legs) { b.stand(q.x, 0, q.z, q.rx, q.rz).style({ layer: L.Wall, body: DARK.concrete }).box(0, (q.y0 + q.y1) / 2, 0, q.hx, (q.y1 - q.y0) / 2, q.hz, { cap: false, floor: false }); }
        b.stand(f.pos.x, f.pos.y + h, f.pos.z, side.x, side.z);
        b.style({ layer: L.Under, body: DARK.concrete, a: N.office, ai: 0.6 }).box(0, 1, 0, 62, 1, len / 2, { capStyle: { layer: L.Tech, body: DARK.slate } });
        b.style(facade(d, r, L.Module, 1.3)).box(0, 12, 0, 60, 10, len / 2 - 3, { floor: false, capStyle: { layer: L.Tech, body: DARK.slate } });
        b.style(facade(d, r, L.Hab, 1.2)).box(-14, 34, 0, 30, 12, len / 3, { floor: false });
      }), s);
      if (ok) { for (const q of legs) city.plan.take(q.x, q.z, q.rx, q.rz, q.hx, q.hz); break place; }
    }
    }
  }

  // Große Ringe, durch die die Strecke läuft
  for (const [t, R, c] of [[10.4, 74, N.glass], [36.8, 74, N.amber], [50.4, 70, N.magenta]] as const)
    for (const dt of [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8]) if (ring(city, S(t + dt), city.district(S(t)), c, { r: R, h: 6, wide: 13, thick: 9, segs: 28, near: true })) break;
  // Aussichtsscheiben auf schlankem Schaft zwischen den Türmen, von unten warm beleuchtet
  for (const [t, a, h, R] of [[5.6, 82, 120, 42], [9.6, -90, 100, 40], [24.8, 84, 110, 38], [33.8, 84, 108, 36], [46, -100, 104, 44], [59.8, -84, 104, 40]] as const) {
    const s = S(t); const f = city.frame(s); const d = city.district(s); const p = f.pos.clone().addScaledVector(flatSide(f), a); const b = city.massAt(p.x, p.z, d);
    const poly = polygon(18, R); const foot = GROUND - f.pos.y - h; const owner = city.solids.owner(); const box = (kind: 'turm' | 'pfeiler', q: number, y0: number, y1: number): Solid => ({ kind, owner, x: p.x, z: p.z, rx: 1, rz: 0, hx: q, hz: q, y0: f.pos.y + h + y0, y1: f.pos.y + h + y1 });
    city.fit(b, [box('turm', R * 0.9, -5, 6), box('turm', R * 0.4, 6, 24), box('pfeiler', 4.6, foot, -5)], () => {
      b.stand(p.x, f.pos.y + h, p.z); city.plan.take(p.x, p.z, 1, 0, 6, 6);
      b.style({ layer: L.Under, body: DARK.steel, a: N.warm, ai: 1.1 }).prism(poly, [-5, 0], { shape: (y) => (y < 0 ? [0.72, 0.72, 0, 0] : [1, 1, 0, 0]), floor: true, cap: false });
      b.style(facade(d, r, L.Ribbon, 1.6)).prism(poly, [0, 6], { capStyle: { layer: L.Tech, body: DARK.slate } });
      b.style(facade(d, r, L.Glass, 1.2)).prism(polygon(10, R * 0.4), [6, 24], {});
      b.style({ layer: L.Tech, body: DARK.steel, a: N.amber, ai: 1 }).prism(polygon(6, 4.6), [foot, foot * 0.4, -5], { shape: (y) => (y > foot ? [0.7, 0.7, 0, 0] : [1, 1, 0, 0]), cap: false });
    });
  }
}

/** Spanten und Schildmasten, links und rechts versetzt. Kommen nach den Hochstraßen und weichen ihnen aus. */
export function buildRibs(city: City): void {
  const { track } = city; const S = city.S; const inside = (s: number, a: number, b: number): boolean => s > S(a) && s < S(b);
  let i = 0;
  for (let s = 18; s < track.length - 20; s += 36, i++) {
    // Im Sprung gibt es keine Fahrbahn, an der ein Spant hängen könnte
    if (city.corridor.inGap(s, 10)) continue;
    const side = i & 1 ? 1 : -1; const d = city.district(s);
    if (i % 5 === 3 && !inside(s, 57, 66) && !inside(s, 66.4, 71.3) && !inside(s, 25.4, 29.4) && (signMast(city, s, side, d, i) || signMast(city, s, -side, d, i))) continue;
    for (const [k, tall, off] of [[side, 13 + (i % 3) * 4, 0], [-side, 13, 0], [side, 9, 2], [-side, 9, 2], [-side, 9, 5]] as const) if (rib(city, s, k, d, tall, off)) break;
  }
}

/** Stege, Rohrbündel und Kabel quer über der Schlucht. Kommt nach den Türmen: jeder Steg endet in einer Wand. */
export function buildBridges(city: City): void {
  const { track } = city; const S = city.S; const r = makeRandom(2025);
  const inside = (s: number, a: number, b: number): boolean => s > S(a) && s < S(b);
  /** Erste Wand quer zur Strecke, als Abstand zur Mitte, oder 0. */
  const wallAt = (p: Vector3, side: Vector3, from: number, y: number, t: Vector3, u0: number, u1: number): number => { for (let o = from; o < from + 120; o += 2.5) if ([u0, (u0 + u1) / 2, u1].every((u) => city.walled(p.x + side.x * o + t.x * u, p.z + side.z * o + t.z * u, y))) return o; return 0; };
  /** Beide Wandpunkte für einen Steg in Höhe ya und yb, längs um la und lb versetzt, oder null. Er reicht längs von u0 bis u1 und muss auf ganzer Breite in der Wand sitzen. */
  const span = (f: TrackFrame, ya: number, yb: number, la = 0, lb = 0, u0 = 0, u1 = 0): [Vector3, Vector3] | null => {
    const side = flatSide(f); const t = f.tangent.clone().setY(0).normalize(); const p = f.pos.clone().addScaledVector(t, la); const q = f.pos.clone().addScaledVector(t, lb);
    const l = wallAt(p, side.clone().negate(), f.width / 2 + 8, ya, t, u0, u1); const e = l && wallAt(q, side, f.width / 2 + 8, yb, t, u0, u1); if (!l || !e) return null;
    const A = p.addScaledVector(side, -l).setY(ya); const B = q.addScaledVector(side, e).setY(yb);
    // Lange Stege laufen flach in eine Turmecke und wirken dort abgerissen
    return A.distanceTo(B) < 150 ? [A, B] : null;
  };
  let next = 60;
  for (let k = 0; next < track.length - 40; k++) {
    const s = next; next += 62 + 40 * r();
    // Nicht am Sprung, am Damm und an der Kuppe. Zwischen den Bögen der Halbröhre und den Schildsäulen sähe ein Steg aus, als steckte er darin
    if (inside(s, 25.6, 30) || inside(s, 11.2, 23.2) || inside(s, 48.7, 51.4) || inside(s, 57, 71.4)) continue;
    // Über dem Boulevard hängen die Stege hoch: der Blick auf die Zwillingskiele bleibt frei
    const lift = inside(s, 1.2, 6.8) ? 50 : 0; if (lift && k % 5 === 1) continue;
    const f = city.frame(s); if (f.up.y < 0.84) continue;
    const d = city.district(s); const y = f.pos.y; const kind = k % 5; if (kind === 3 && k % 2) continue;
    if (kind === 0 || kind === 3) for (let i = 0; i < 40; i++) {
      const h = 27 + lift + 30 * r(); const tilt = (r() - 0.5) * 14; const w = (i < 14 ? 6 : 5) + 4 * r(); const e = span(f, y + h - tilt, y + h + tilt, (r() - 0.5) * 7 * Math.min(i, 12), (r() - 0.5) * 7 * Math.min(i, 12), -w / 2, w / 2); if (!e) continue;
      const [A, B] = e; const b = city.massAt(f.pos.x, f.pos.z, d);
      if (!city.count(city.fit(b, [boxAlong('steg', city.solids.owner(), A, B, w / 2, 4.2, 3.4)], () => {
        b.style({ layer: L.Office, body: DARK.concrete, a: d.win[k % 3]!, ai: 1.1 }).beam(A, B, w, 6.5, 40);
        const o = v3(0, -3.6, 0);
        b.style({ layer: L.Tech, body: DARK.steel, a: N.amber, ai: 1.4 }).beam(A.clone().add(o), B.clone().add(o), w * 0.6, 0.8, 24);
      }), s)) continue;
      moor(city, 'Steg', A, B, 0); break;
    } else if (kind === 1) for (let i = 0; i < 24; i++) {
      const h = 24 + 26 * r(); const e = span(f, y + h, y + h, (r() - 0.5) * 7 * Math.min(i, 12), (r() - 0.5) * 7 * Math.min(i, 12), -1, 6.2); if (!e) continue; const [A, B] = e; const b = city.fineAt(f.pos.x, f.pos.z, d);
      if (!city.count(city.fit(b, [boxAlong('steg', city.solids.owner(), A.clone().addScaledVector(f.tangent, 2.6), B.clone().addScaledVector(f.tangent, 2.6), 3.6, 1, 2.6)], () => {
        for (let q = 0; q < 3; q++) { const o = f.tangent.clone().setY(0).multiplyScalar(q * 2.6).setY(q * 0.8); b.style({ layer: L.Tech, body: DARK.steel, a: N.amber, ai: 0.9 }).beam(A.clone().add(o), B.clone().add(o), 1.7, 1.7, 18); }
      }), s)) continue;
      for (const q of [0, 1, 2]) { const o = f.tangent.clone().setY(0).multiplyScalar(q * 2.6).setY(q * 0.8); moor(city, 'Rohr', A.clone().add(o), B.clone().add(o), 0); } break;
    } else for (let q = 0; q < 3; q++) for (let i = 0; i < 14; i++) {
      const e = span(f, y + 30 + 44 * r(), y + 30 + 44 * r(), (r() - 0.5) * 60, (r() - 0.5) * 60);
      if (e && cable(city, e[0], e[1], 5 + 6 * r(), 0.55, d, s + q * 12)) break;
    }
  }
}

/** Magistralen über dem Straßenraster und Flugverkehr darüber. */
export function buildAvenues(city: City): void {
  let seed = 100;
  const line = (a: Vector3, b: Vector3): void => {
    const n = Math.ceil(a.distanceTo(b) / 120); const path = Array.from({ length: n + 1 }, (_, i) => a.clone().lerp(b, i / n));
    const m = a.clone().lerp(b, 0.5); const d = city.district(city.nearest(m.x, m.z).s);
    deck(city, path, 22, d, { seed: seed++, gap: 52, speed: 70, straight: true });
    // Flugspuren in mehreren Höhen, nur wo die Bahn den Korridor nicht berührt
    const across = b.clone().sub(a).normalize(); const side = v3(-across.z, 0, across.x);
    for (const [y, off, c] of [[96, -9, N.ice], [150, 8, N.amber], [205, -6, N.pink], [262, 7, N.ice], [330, 0, N.amber]] as const) {
      const p = path.map((q) => q.clone().setY(y).addScaledVector(side, off));
      let free = true;
      for (let i = 0; i + 1 < p.length && free; i++) for (let k = 0; k < 30 && free; k++) { const q = p[i]!.clone().lerp(p[i + 1]!, k / 30); free = city.corridor.hit(q.x, q.y, q.z, false, 6) < 0; }
      if (free) city.streaks.flow(off > 0 ? [p[p.length - 1]!, p[0]!] : [p[0]!, p[p.length - 1]!], { gap: 110, speed: 58 + y * 0.1, color: c, power: 2.6, width: 0.9, len: 14, seed: seed + y, skip: 0.3 });
    }
  };
  for (const [z, x0, x1, y] of [[720, -700, 2900, -72], [-240, -900, 2900, -96], [-960, -1000, 2900, -60], [-1440, -900, 1200, -110], [-1920, -900, 2700, -84]] as const) line(v3(x0, y, z), v3(x1, y, z));
  // Dünne Lichtspuren hoch am Himmel, lang und blass
  const r = makeRandom(505);
  for (let i = 0; i < 26; i++) {
    const a = r() * 6.2832; const x = 900 + (r() - 0.5) * 3200; const z = -450 + (r() - 0.5) * 4200; const y = 380 + 420 * r(); const len = 2600;
    const d = v3(Math.cos(a) * len / 2, (r() - 0.5) * 260, Math.sin(a) * len / 2); const m = v3(x, y, z);
    city.streaks.flow([m.clone().sub(d), m.clone().add(d)], { gap: 1300, speed: 150 + 120 * r(), color: i % 4 ? [0.72, 0.84, 1] : [1, 0.76, 0.6], power: 0.85, width: 0.8, len: 340, seed: 900 + i });
  }
  for (const [x, z0, z1, y] of [[480, -2500, 1500, -120], [960, -2500, 1100, -48], [1920, -2700, 620, -128]] as const) line(v3(x, y, z0), v3(x, y, z1));
}
