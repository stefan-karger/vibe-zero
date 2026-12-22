import type { Vector3 } from 'three';
import { L } from './atlas';
import { Batch, GROUND, HIGHWAY, makeRandom, polygon, rect } from './batch';
import { City, flatSide, v3 } from './kit';
import { DARK, N, type District } from './palette';
import { boxAlong, type Solid } from './solids';
import { endTower, seat, type Seat } from './towers';

/** Höhe des Trägers unter der Fahrbahn der Hochstraße. */
const DEPTH = 5.4;
/** Länge eines Abschnitts, begleitende Trassen feiner als Querungen. */
const SEGMENT = 24;
const LONG = 32;

/** `hub` = Achse einer Wendel: sie trägt die Fahrbahn über eine Mittelsäule statt über Pfeiler. */
interface Line { path: Vector3[]; hw: number; hub?: Vector3 }

/** Ein Abschnitt Hochstraße: Fahrdeck, Bordwand mit Leuchten, Glasbrüstung, gevouteter Kastenträger. */
function segment(b: Batch, a: Vector3, e: Vector3, sa: Vector3, se: Vector3, hw: number, u0: number, u1: number, d: District): void {
  const p = (q: Vector3, s: Vector3, o: number, y: number): Vector3 => v3(q.x + s.x * o, q.y + y, q.z + s.z * o);
  b.style({ layer: L.Deck, body: DARK.slate, a: N.amber, ai: 0.5, b: d.second, bi: 0.5 });
  const k = b.vertex(...xyz(p(a, sa, hw, 0)), 0, 1, 0, u0 * 0.5, 0); b.vertex(...xyz(p(e, se, hw, 0)), 0, 1, 0, u1 * 0.5, 0);
  b.vertex(...xyz(p(e, se, -hw, 0)), 0, 1, 0, u1 * 0.5, 1); b.vertex(...xyz(p(a, sa, -hw, 0)), 0, 1, 0, u0 * 0.5, 1);
  b.tri(k, k + 1, k + 2); b.tri(k, k + 2, k + 3);
  b.style({ layer: L.Girder, body: DARK.concrete, a: N.glass, ai: 1.75, b: N.amber, bi: 2.6 });
  /** Längsstreifen, von außen gesehen. o = Abstand zur Mitte, y = Höhe, jeweils unten und oben. */
  const strip = (s: number, o0: number, y0: number, o1: number, y1: number, v0: number, v1: number): void => {
    if (s > 0) b.quad(p(a, sa, o0, y0), p(e, se, o0, y0), p(e, se, o1, y1), p(a, sa, o1, y1), u0, v0, u1, v1);
    else b.quad(p(e, se, -o0, y0), p(a, sa, -o0, y0), p(a, sa, -o1, y1), p(e, se, -o1, y1), u1, v0, u0, v1);
  };
  for (const s of [-1, 1]) {
    strip(s, hw + 0.7, -1.5, hw + 0.2, 1.1, 0.008, 0.117);
    strip(s, hw + 0.1, 1.1, hw + 0.4, 3.9, 0.133, 0.242);
    strip(-s, -hw + 0.2, 0, -hw - 0.3, 3.9, 0.133, 0.242);
    strip(s, hw * 0.42, -DEPTH, hw + 0.7, -1.5, 0.258, 0.492);
  }
  b.quad(p(a, sa, -hw * 0.42, -DEPTH), p(e, se, -hw * 0.42, -DEPTH), p(e, se, hw * 0.42, -DEPTH), p(a, sa, hw * 0.42, -DEPTH), u0, 0.508, u1, 0.992);
}
const xyz = (v: Vector3): [number, number, number] => [v.x, v.y, v.z];

function sides(path: readonly Vector3[]): Vector3[] {
  return path.map((_, i) => { const t = path[Math.min(path.length - 1, i + 1)]!.clone().sub(path[Math.max(0, i - 1)]!); return v3(-t.z, 0, t.x).normalize(); });
}

/** Kasten eines Abschnitts samt Träger und Glasbrüstung. */
const slab = (owner: number, a: Vector3, e: Vector3, hw: number): Solid => boxAlong('bahn', owner, a, e, hw + 0.7, DEPTH, 3.9);

/** Freies Stück um die Mitte des Zugs, als Bereich von Abschnitten: der Fahrkorridor und alles Gebaute bleiben unberührt. */
function freeRun(city: City, { path, hw }: Line, lift: number, d: District, owner: number): [number, number] {
  const s = sides(path); const probe = new Batch(); const q = path.map((p) => p.clone().setY(p.y + lift));
  const ok = (i: number): boolean => { if (city.solids.tight(slab(owner, q[i]!, q[i + 1]!, hw))) return false; const m = probe.mark(); segment(probe, q[i]!, q[i + 1]!, s[i]!, s[i + 1]!, hw, 0, 1, d); const hit = city.corridor.batchHit(probe, m); probe.rollback(m); return hit < 0; };
  const mid = path.length >> 1; let a = mid; let e = mid;
  while (a > 0 && ok(a - 1)) a--;
  while (e < path.length - 1 && ok(e)) e++;
  return [a, e];
}

/**
 * Baut eine Hochstraße. Sie wird angehoben, bis der Fahrkorridor frei ist, und endet, wo sie ihn doch berührt.
 * `piers` = Abstand der Pfeiler in Abschnitten.
 */
export function highway(city: City, lines: readonly (() => Line)[], d: District, o: { seed?: number; piers?: number; lamps?: boolean; need?: number; lift?: number } = {}): boolean {
  const need = o.need ?? 10; const owner = city.solids.owner(); let run: [number, number] = [0, 0]; let lift = 0; let best = -Infinity; let line = lines[0]!();
  // Die Lage mit dem längsten freien Stück gewinnt, jeder Meter mehr Höhe kostet etwas. Ausweichlagen nur, wenn die erste stark gekürzt würde
  for (const [i, make] of lines.entries()) {
    const l = i ? make() : line; const all = l.path.length - 1;
    for (let y = 0; y <= (o.lift ?? 24); y += 3) { const q = freeRun(city, l, y, d, owner); const len = q[1] - q[0]; const score = len - y * 0.3 - i * 0.3; if (len >= need && score > best) { best = score; run = q; lift = y; line = l; } if (len === all) break; }
    if (best > all * 0.75) break;
  }
  if (best === -Infinity) return false;
  // Enden so weit kürzen, bis dort ein Turm Platz hat, in dem die Fahrbahn verschwindet
  const end = (i: number, k: number): Seat | null => { const p = line.path[i]!; return seat(city, p.clone().setY(p.y + lift), p.clone().sub(line.path[k]!).setY(0).normalize(), owner); };
  let first = end(run[0], run[0] + 1); let last = end(run[1], run[1] - 1);
  while (!first && run[1] - run[0] > need) { run[0]++; first = end(run[0], run[0] + 1); }
  while (!last && run[1] - run[0] > need) { run[1]--; last = end(run[1], run[1] - 1); }
  if (!first || !last) return false;
  const path = line.path.slice(run[0], run[1] + 1).map((p) => p.clone().setY(p.y + lift)); const { hw } = line; const s = sides(path); let u = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i]!; const e = path[i + 1]!; const len = a.distanceTo(e); const u1 = u + len / 32; const mx = (a.x + e.x) / 2; const mz = (a.z + e.z) / 2;
    const b = city.massAt(mx, mz, d); b.flags = HIGHWAY; segment(b, a, e, s[i]!, s[i + 1]!, hw, u, u1, d); u = u1;
    city.solids.add(slab(owner, a, e, hw)); const t = e.clone().sub(a).normalize(); city.plan.take(mx, mz, t.x, t.z, len / 2, hw + 3);
    const n = city.nearest(mx, mz); if (n.d < hw + 34 && a.y > n.y && i % 2 === 0) city.passers.push(city.track.wrap(n.s));
  }
  // Jedes Ende verschwindet in einem Turm
  const r = makeRandom(700 + (o.seed ?? 1));
  endTower(city, first, path[0]!, owner, d, r); endTower(city, last, path[path.length - 1]!, owner, d, r);
  // Wuchtige Pfeiler mit breitem Kopf, versetzt, bis einer neben der Strecke Platz findet
  const every = o.piers ?? 3; let since = every;
  if (line.hub) column(city, line.hub, path, hw, owner, d);
  else for (let i = 0; i < path.length; i++) {
    if (since++ < every) continue;
    const p = path[i]!; const b = city.massAt(p.x, p.z, d); b.flags = HIGHWAY; const y = p.y - DEPTH + 0.3; const side = s[i]!;
    // Der Kopf ist so breit wie die Unterseite des Trägers, sonst ragt er in der Schräglage über die Kante hinaus
    const head = hw * 0.42 / 3.1; const shape = (h: number): readonly [number, number, number, number] => (h > y - 4 ? [head, 1.1, 0, 0] : [1, 1, 0, 0]);
    const box = (hx: number, hz: number, y0: number, y1: number): Solid => ({ kind: 'pfeiler', owner, x: p.x, z: p.z, rx: side.x, rz: side.z, hx, hz, y0, y1 });
    if (city.solids.near(box(3.1, 2.7, GROUND, y), 14, ['schiene', 'mast', 'bogen'])) continue;
    if (city.fit(b, [box(3.1, 2.7, GROUND, y - 9), box(hw * 0.42, 3, y - 9, y)], () => { b.stand(p.x, 0, p.z, side.x, side.z).style({ layer: L.Wall, body: DARK.concrete }).prism(rect(3.1, 2.7), [GROUND, y - 70, y - 9, y - 3.6, y], { shape, cap: false }); })) since = 1;
  }
  // Verkehr hinter der Brüstung, auf gleichmäßigem Takt, damit er in Kurven nicht springt
  const lane = (q: number): Vector3[] => path.map((p, i) => v3(p.x + s[i]!.x * hw * q, p.y + 3.4, p.z + s[i]!.z * hw * q));
  const seed = o.seed ?? 1; const gap = 40 + (seed % 5) * 9;
  city.streaks.flow(lane(0.45), { gap, speed: 58 + (seed % 3) * 6, color: N.orange, power: 3.2, width: 0.7, len: 10, seed });
  city.streaks.flow(lane(-0.45).reverse(), { gap: gap * 1.2, speed: 64, color: [1, 0.88, 0.70], power: 3.4, width: 0.7, len: 8, seed: seed + 3 });
  if (o.lamps !== false) for (let i = 1; i < path.length; i += 2) for (const q of i % 4 === 1 ? [-1] : [1]) {
    const p = path[i]!.clone().addScaledVector(s[i]!, q * hw * 0.92); p.y += 11; const b = city.fineAt(p.x, p.z, d);
    if (!city.solids.hit({ kind: 'mast', owner, x: p.x, z: p.z, rx: 1, rz: 0, hx: 0.2, hz: 0.2, y0: p.y - 11, y1: p.y + 0.5 }) && city.put(b, () => { b.stand(p.x, p.y - 5.5, p.z).style({ layer: L.Tech, body: DARK.steel }).box(0, 0, 0, 0.18, 5.6, 0.18, { cap: false, floor: false }); })) city.streaks.lamp(p, N.amber, 3, 0.75);
  }
  return true;
}

/** Mittelsäule einer Wendel mit Kragarmen, die jede Windung von innen tragen. */
function column(city: City, hub: Vector3, path: readonly Vector3[], hw: number, owner: number, d: District): void {
  const b = city.massAt(hub.x, hub.z, d); const top = path[path.length - 1]!.y + 9; const shaft: Solid = { kind: 'pfeiler', owner, x: hub.x, z: hub.z, rx: 1, rz: 0, hx: 5.4, hz: 5.4, y0: GROUND, y1: top };
  if (!city.fit(b, [shaft], () => { b.stand(hub.x, 0, hub.z).style({ layer: L.Wall, body: DARK.concrete }).prism(polygon(8, 5.6), [GROUND, top - 70, top], { capStyle: { layer: L.Tech, body: DARK.slate } }); })) return;
  city.plan.take(hub.x, hub.z, 1, 0, 40, 40);
  city.streaks.lamp(v3(hub.x, top + 1, hub.z), N.amber, 3, 1.6);
  for (let i = 1; i < path.length; i += 4) {
    const p = path[i]!; const y = p.y - DEPTH + 0.8; const out = p.clone().sub(hub).setY(0); const r = out.length(); out.divideScalar(r); const at = (q: number, h: number): Vector3 => v3(hub.x + out.x * q, h, hub.z + out.z * q);
    const from = at(4, y - 4.5); const to = at(r + hw * 0.4, y - 0.9);
    city.fit(b, [boxAlong('pfeiler', owner, from, to, 1.3, 1.2, 1.2)], () => b.style({ layer: L.Wall, body: DARK.concrete }).beam(from, to, 2.6, 2.4, 60));
  }
}

/** Hochstraße quer über die Strecke. `angle` zur Fahrtrichtung in Grad, `bend` = Krümmung in 1/km. */
function crossing(city: City, t: number, angle: number, h: number, half: number, bend: number, climb = 0): Line {
  const f = city.frame(city.S(t)); const g = f.tangent.clone().setY(0).normalize(); const a = (angle * Math.PI) / 180;
  const dir = v3(g.x * Math.cos(a) - g.z * Math.sin(a), 0, g.z * Math.cos(a) + g.x * Math.sin(a)); const side = v3(-dir.z, 0, dir.x); const n = Math.round(half / LONG);
  return { hw: 10.5, path: Array.from({ length: 2 * n + 1 }, (_, i) => { const q = (i - n) * LONG; return f.pos.clone().addScaledVector(dir, q).addScaledVector(side, (bend * q * q) / 2000).add(v3(0, h + DEPTH + climb * q, 0)); }) };
}

/** Hochstraße im Lauf der Strecke. Stützpunkte: t, seitlicher Abstand, Höhe über der Fahrbahn. */
function along(city: City, pts: readonly (readonly [number, number, number])[], hw = 9.5): Line {
  const path: Vector3[] = []; const s0 = city.S(pts[0]![0]); const s1 = city.S(pts[pts.length - 1]![0]); const n = Math.round((s1 - s0) / SEGMENT);
  const at = pts.map((p) => city.S(p[0]));
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n; let k = 0; while (k < pts.length - 2 && s > at[k + 1]!) k++;
    let q = Math.max(0, Math.min(1, (s - at[k]!) / (at[k + 1]! - at[k]!))); q = q * q * (3 - 2 * q);
    const a = pts[k]!; const b = pts[k + 1]!; const f = city.frame(s); const p = f.pos.clone().addScaledVector(flatSide(f), a[1] + (b[1] - a[1]) * q); p.y += a[2] + (b[2] - a[2]) * q;
    if (!path.length || path[path.length - 1]!.distanceTo(p) > 8) path.push(p);
  }
  // Beide Enden laufen geradeaus weiter in die Stadt, sonst hören sie im Blickfeld auf
  const far = (a: Vector3, b: Vector3, side: number): Vector3[] => { const t = a.clone().sub(b).setY(0).normalize(); const o = v3(-t.z, 0, t.x).multiplyScalar(side); return Array.from({ length: 18 }, (_, i) => a.clone().addScaledVector(t, (i + 1) * SEGMENT).addScaledVector(o, ((i + 1) * SEGMENT) ** 2 / 1100)); };
  const n1 = path.length - 1; const p0 = pts[0]!; const p1 = pts[pts.length - 1]!;
  return { hw, path: [...far(path[0]!, path[1]!, -Math.sign(p0[1])).reverse(), ...path, ...far(path[n1]!, path[n1 - 1]!, Math.sign(p1[1]))] };
}

/** Wendel: Auffahrt in anderthalb Windungen neben der Strecke. */
function helix(city: City, t: number, a: number, h: number, r: number, turns: number, rise: number): Line {
  const f = city.frame(city.S(t)); const c = f.pos.clone().addScaledVector(flatSide(f), a); const n = Math.round((turns * 2 * Math.PI * r) / 15);
  return { hw: 6, hub: c, path: Array.from({ length: n + 1 }, (_, i) => { const q = (i / n) * turns * 6.2832; return v3(c.x + Math.cos(q) * r, c.y + h + (rise * i) / n, c.z + Math.sin(q) * r); }) };
}

/** Alle Hochstraßen: Querungen in mehreren Höhen, begleitende Trassen, die über die Strecke wechseln, und Wendeln. */
export function buildHighways(city: City): void {
  let seed = 11; const miss = city.missed;
  const add = (name: string, l: Line, t: number, o: Parameters<typeof highway>[3] = {}, spare: readonly (() => Line)[] = []): void => { if (!highway(city, [() => l, ...spare], city.district(city.S(t)), { seed: seed++, ...o })) miss.push(name); };
  // Begleiter, die in flachem Winkel über die Strecke schwingen: im Bild die langen Bögen von oben nach vorn
  for (const [i, pts] of ([
    [[0.3, -46, 26], [2.6, -50, 30], [4.6, 54, 40], [6.6, 62, 34]],
    [[7.4, 56, 30], [8.6, 50, 32], [10.2, -54, 40], [11.0, -66, 34]],
    [[29.8, -62, 30], [31.4, -50, 34], [33.2, 52, 42], [35.6, 58, 36]],
    [[38.4, -64, 34], [41.4, -52, 38], [43.6, 60, 48], [45.6, 74, 40]],
    [[51.0, 58, 34], [52.6, 52, 38], [54.6, -54, 46], [57.0, -62, 40]],
    [[58.6, -64, 34], [60.6, -56, 40], [62.6, 58, 48], [65.0, 66, 40]],
    [[66.2, 58, 30], [67.6, 52, 34], [69.4, -52, 42], [71.4, -58, 34]],
  ] as const).entries()) add(`Begleiter ${i}`, along(city, pts), pts[1]![0], { lift: 36 }, [8, -8, 16, -12, 24].map((q) => () => along(city, pts.map(([t, a, h]) => [t, a + Math.sign(a) * q, h] as const))));
  // Querungen
  for (const [t, angle, h, half, bend, climb] of [
    [1.3, -52, 48, 460, 0.7, 0.015], [3.5, 62, 60, 460, -0.6, -0.01], [6.2, -44, 30, 420, 0.9, 0.01], [8.0, 70, 54, 400, 0.5, 0], [10.9, -60, 34, 380, 0.4, 0.01],
    [24.9, 58, 40, 420, -0.5, 0.01], [30.6, -48, 36, 420, 0.8, 0], [32.4, 66, 62, 400, 0, 0.012], [36.0, -56, 34, 420, 0.6, 0], [39.9, 60, 58, 380, 0.4, 0], [45.4, -62, 36, 380, 0.5, 0],
    [48.6, 54, 40, 400, -0.7, 0], [51.5, -58, 58, 420, 0.6, 0], [55.8, 50, 36, 420, -0.6, 0.01], [59.4, 64, 56, 420, 0, 0], [62.9, -52, 34, 420, 0.7, 0], [66.7, 58, 54, 400, -0.5, 0], [70.4, -56, 36, 420, 0.6, 0],
  ] as const) add(`Querung t ${t}`, crossing(city, t, angle, h, half, bend, climb), t, { need: 9, piers: 2, lift: 30 }, [[0.2, 0], [-0.2, 0], [0, 12], [0, -12], [0.4, 0], [-0.4, 0], [0.4, 12], [-0.4, -12], [0.7, 0], [-0.7, 0]].map(([dt, da]) => () => crossing(city, t + dt!, angle + da!, h, half, bend, climb)));
  // Wendeln in der Mitte des Bilds
  for (const [t, a, h, r, turns, rise] of [[4.0, 128, -34, 52, 1.6, 46], [9.4, 124, -30, 50, 1.5, 48], [26.2, -150, -46, 58, 1.7, 52], [34.0, -132, -30, 54, 1.6, 50], [43.2, -136, -36, 52, 1.6, 50], [56.0, 128, -30, 52, 1.6, 52], [61.4, -140, -36, 54, 1.6, 54], [68.2, 126, -28, 50, 1.5, 48]] as const)
    add(`Wendel t ${t}`, helix(city, t, a, h, r, turns, rise), t, { need: 12, piers: 4, lift: 0 }, [[0, 14], [0.4, 0], [-0.4, 0], [0.4, 14], [-0.4, 14], [0, 30], [0.8, 0], [-0.8, 0], [0.8, 20], [-0.8, 20], [-1.2, 10], [1.2, 10], [-1.6, 10]].map(([dt, da]) => () => helix(city, t + dt!, a + Math.sign(a) * da!, h, r, turns, rise)));
}
