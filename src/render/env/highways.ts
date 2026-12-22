import type { Vector3 } from 'three';
import { L } from './atlas';
import { GROUND, HIGHWAY, rect, type Batch } from './batch';
import { v3, type City } from './kit';
import { DARK, N, type District } from './palette';
import { RAMP_HW, planRoads, sides, type Road, type Section } from './roads';
import { boxAlong, type Solid } from './solids';

/** Höhe des Trägers unter der Fahrbahn der Hochstraße. */
export const DEPTH = 5.4;

/** Querschnitt mit allem, was die Hülle braucht: Auswärtsrichtung links und Tiefe des Trägers. Schmale Spuren sind flacher. */
interface Rib { s: Section; out: Vector3; wide: number; depth: number }
const ribs = (secs: readonly Section[]): Rib[] => {
  const side = sides(secs.map((q) => q.p), false);
  return secs.map((s, i) => { const out = s.l.clone().sub(s.r).setY(0); const wide = out.length(); if (wide < 0.1) out.copy(side[i]!).negate(); return { s, out: out.normalize(), wide, depth: 1.5 + (DEPTH - 1.5) * Math.min(1, wide / 10) }; });
};

/** Ein Abschnitt Hochstraße: Fahrdeck, Bordwand mit Leuchten, Glasbrüstung, gevouteter Kastenträger. Offene Seiten schließen bündig an die Nachbarfahrbahn an. */
function segment(b: Batch, a: Rib, e: Rib, openL: boolean, openR: boolean, u0: number, u1: number, d: District, lanes: number): void {
  const p = (q: Rib, hand: number, o: number, y: number): Vector3 => { const c = hand < 0 ? q.s.l : q.s.r; return v3(c.x - q.out.x * hand * o, c.y + y, c.z - q.out.z * hand * o); };
  b.style({ layer: L.Deck, body: DARK.slate, a: N.amber, ai: 0.5, b: d.second, bi: 0.5 });
  // Die Spurlinien hängen an der freien Kante, damit sie in der wachsenden Spur gerade bleiben
  const v = (q: Rib, hand: number): number => { const w = Math.min(1, q.wide / lanes); return hand > 0 ? (openR ? 1 - w : 0) : openL ? w : 1; };
  const put = (q: Rib, hand: number, u: number): number => { const c = hand < 0 ? q.s.l : q.s.r; return b.vertex(c.x, c.y, c.z, 0, 1, 0, u * 0.5, v(q, hand)); };
  const k = put(a, 1, u0); put(e, 1, u1); put(e, -1, u1); put(a, -1, u0);
  if (e.wide > 0.05) b.tri(k, k + 1, k + 2); if (a.wide > 0.05) b.tri(k, k + 2, k + 3);
  b.style({ layer: L.Girder, body: DARK.concrete, a: N.glass, ai: 1.75, b: N.amber, bi: 2.6 });
  /** Längsstreifen, von der Seite `hand` gesehen. o = Meter über die Kante hinaus, y = Höhe, jeweils unten und oben. */
  const strip = (hand: number, from: number, o0: (q: Rib) => number, y0: (q: Rib) => number, o1: number, y1: number, v0: number, v1: number): void => {
    if (hand > 0) b.quad(p(a, from, o0(a), y0(a)), p(e, from, o0(e), y0(e)), p(e, from, o1, y1), p(a, from, o1, y1), u0, v0, u1, v1);
    else b.quad(p(e, from, o0(e), y0(e)), p(a, from, o0(a), y0(a)), p(a, from, o1, y1), p(e, from, o1, y1), u1, v0, u0, v1);
  };
  const is = (x: number) => (): number => x; const inset = (q: Rib): number => -0.29 * q.wide; const low = (q: Rib): number => -q.depth;
  for (const [hand, open] of [[-1, openL], [1, openR]] as const) {
    if (open) continue;
    strip(hand, hand, is(0.7), is(-1.5), 0.2, 1.1, 0.008, 0.117);
    strip(hand, hand, is(0.1), is(1.1), 0.4, 3.9, 0.133, 0.242);
    strip(-hand, hand, is(-0.2), is(0), 0.3, 3.9, 0.133, 0.242);
    strip(hand, hand, inset, low, 0.7, -1.5, 0.258, 0.492);
  }
  const foot = (q: Rib, hand: number, open: boolean): Vector3 => (open ? p(q, hand, 0, -1.5) : p(q, hand, inset(q), low(q)));
  b.quad(foot(a, -1, openL), foot(e, -1, openL), foot(e, 1, openR), foot(a, 1, openR), u0, 0.508, u1, 0.992);
}

/** Stirnplatte im Träger, von beiden Seiten zu sehen. Sie schließt den Querschnitt, wo er vom freien in den angeschlossenen übergeht. */
function bulkhead(b: Batch, q: Rib): void {
  const at = (hand: number, o: number, y: number): Vector3 => { const c = hand < 0 ? q.s.l : q.s.r; return v3(c.x - q.out.x * hand * o, c.y + y, c.z - q.out.z * hand * o); }; const o = -0.29 * q.wide;
  b.style({ layer: L.Wall, body: DARK.concrete });
  for (const [l, r] of [[-1, 1], [1, -1]] as const) { b.quad(at(l, 0.7, -1.5), at(r, 0.7, -1.5), at(r, 0, -0.05), at(l, 0, -0.05), 0, 0, q.wide / 60, 0.03); b.quad(at(l, o, -q.depth), at(r, o, -q.depth), at(r, 0.7, -1.5), at(l, 0.7, -1.5), 0, 0, q.wide / 60, 0.06); }
}

/** Kasten eines Abschnitts samt Träger und Glasbrüstung. */
const slab = (owner: number, a: Rib, e: Rib): Solid => boxAlong('bahn', owner, a.s.p, e.s.p, Math.max(a.wide, e.wide) / 2 + 0.7, DEPTH, 3.9);

/** Baut eine Straße des Netzes. Sie weicht nichts aus: ihre Lage steht fest, alles Spätere macht ihr Platz. */
function lay(city: City, road: Road, owner: number, seed: number): void {
  const { secs } = road; const R = ribs(secs); if (road.closed) R[R.length - 1] = R[0]!; const n = secs.length - 1; const { closed } = road;
  const lanes = road.kind === 'rampe' ? 2 * RAMP_HW : R[0]!.wide; let u = 0;
  // Auf der Rundstraße geht die Kachel genau auf, sonst springt das Muster am Schluss
  const length = secs.slice(1).reduce((q, s, i) => q + s.p.distanceTo(secs[i]!.p), 0); const per = closed ? length / (2 * Math.round(length / 64)) : 32;
  for (let i = 0; i < n; i++) {
    const a = R[i]!; const e = R[i + 1]!; const len = a.s.p.distanceTo(e.s.p); const u1 = u + len / per; const mx = (a.s.p.x + e.s.p.x) / 2; const mz = (a.s.p.z + e.s.p.z) / 2; const near = city.nearest(mx, mz); const d = city.district(near.s);
    const box = slab(owner, a, e); const hit = city.solids.hit(box); const b = city.massAt(mx, mz, d); b.flags = HIGHWAY;
    if (hit || !city.put(b, () => segment(b, a, e, road.openL[i]!, road.openR[i]!, u, u1, d, lanes))) city.missed.push(`${road.name} bei ${mx.toFixed(0)}, ${mz.toFixed(0)} trifft ${hit ? hit.kind : 'Korridor'}`);
    const k = (i + n - 1) % n; if ((i || closed) && (road.openL[i] !== road.openL[k] || road.openR[i] !== road.openR[k]) && a.wide > 2) bulkhead(b, a);
    u = u1; city.solids.add(box); const t = e.s.p.clone().sub(a.s.p).normalize(); city.plan.take(mx, mz, t.x, t.z, len / 2, box.hz + 2.3);
    if (near.d < a.wide / 2 + 34 && a.s.p.y > near.y && i % 2 === 0) city.passers.push(city.track.wrap(near.s));
  }
  // Nase zwischen Rampe und Straße: ein Prallkörper mit Warnlicht schließt den Spalt, in dem beide Brüstungen beginnen
  if (road.kind === 'rampe') for (const from of [0, n]) {
    const step = from ? -1 : 1; const open = (i: number): boolean => { const q = step > 0 ? i : i - 1; return road.openL[q]! || road.openR[q]!; }; let i = from; while (open(i)) i += step;
    const left = road.openL[step > 0 ? i - 1 : i]!; const c = left ? secs[i]!.l : secs[i]!.r; const c1 = left ? secs[i + step]!.l : secs[i + step]!.r; const t = c1.clone().sub(c).normalize(); const d = city.district(city.nearest(c.x, c.z).s); const b = city.massAt(c.x, c.z, d);
    const at = c.clone().addScaledVector(t, 2.4); b.stand(at.x, at.y, at.z, -t.z, t.x).style({ layer: L.Tech, body: DARK.steel }).box(0, 1.2, 0, 0.75, 2.7, 3, { floor: true }); b.style({ layer: L.Glow, a: N.amber, ai: 1.7 }).box(0, 4.05, 0, 0.5, 0.15, 2.7, {}); b.at(null);
    city.streaks.lamp(at.clone().setY(at.y + 5), N.amber, 3, 0.9);
  }
  // Verkehr hinter der Brüstung, auf gleichmäßigem Takt, damit er in Kurven nicht springt
  const lane = (q: number, from = 0, to = n): Vector3[] => R.slice(from, to + 1).map(({ s, out, wide }) => s.p.clone().addScaledVector(out, -wide * 0.5 * q).setY(s.p.y + 3.4)); const gap = 40 + (seed % 5) * 9;
  if (road.kind === 'rampe') city.streaks.flow(lane(0), { gap: 64, speed: 52, color: N.orange, power: 3.2, width: 0.7, len: 9, seed });
  else {
    city.streaks.flow(lane(0.45), { gap, speed: 58 + (seed % 3) * 6, color: N.orange, power: 3.2, width: 0.7, len: 10, seed });
    city.streaks.flow(lane(-0.45).reverse(), { gap: gap * 1.2, speed: 64, color: [1, 0.88, 0.70], power: 3.4, width: 0.7, len: 8, seed: seed + 3 });
  }
  // Leuchten nur im Blickfeld der Strecke
  let run = 0;
  for (let i = 1; i < n; i++) {
    run += secs[i]!.p.distanceTo(secs[i - 1]!.p); if (run < 46) continue; const right = i % 4 < 2; if (R[i]!.wide < 8 || (right ? road.openR[i]! || road.openR[i - 1]! : road.openL[i]! || road.openL[i - 1]!)) continue; run = 0;
    const p = (right ? secs[i]!.r : secs[i]!.l).clone().addScaledVector(R[i]!.out, right ? 0.8 : -0.8); if (city.nearest(p.x, p.z).d > 420) continue; p.y += 11; const b = city.fineAt(p.x, p.z, city.district(city.nearest(p.x, p.z).s));
    if (!city.solids.hit({ kind: 'mast', owner, x: p.x, z: p.z, rx: 1, rz: 0, hx: 0.2, hz: 0.2, y0: p.y - 11, y1: p.y + 0.5 }) && city.put(b, () => { b.stand(p.x, p.y - 5.5, p.z).style({ layer: L.Tech, body: DARK.steel }).box(0, 0, 0, 0.18, 5.6, 0.18, { cap: false, floor: false }); })) city.streaks.lamp(p, N.amber, 3, 0.75);
  }
}

/** Wuchtige Pfeiler mit breitem Kopf. Sie stehen frei neben der Strecke und nie auf oder in einer tieferen Straße. */
function piers(city: City, road: Road, owner: number): void {
  const { secs } = road; const R = ribs(secs); let since = 1e9; const apart = road.kind === 'autobahn' ? 120 : 72;
  for (let i = 0; i < secs.length - (road.closed ? 1 : 0); i++) {
    if (i) since += secs[i]!.p.distanceTo(secs[i - 1]!.p); if (since < apart) continue; const q = R[i]!; const { p } = q.s; if (q.wide < 9 || road.openL[i] || road.openR[i] || (i && (road.openL[i - 1] || road.openR[i - 1]))) continue;
    const near = city.nearest(p.x, p.z); if (near.d < 34) continue; const d = city.district(near.s); const b = city.massAt(p.x, p.z, d); b.flags = HIGHWAY; const y = p.y - q.depth + 0.3; const half = q.wide * 0.21;
    // Der Kopf ist so breit wie die Unterseite des Trägers, sonst ragt er in der Schräglage über die Kante hinaus
    const w = Math.min(3.1, half); const head = half / w; const shape = (h: number): readonly [number, number, number, number] => (h > y - 4 ? [head, 1.1, 0, 0] : [1, 1, 0, 0]);
    const box = (hx: number, hz: number, y0: number, y1: number): Solid => ({ kind: 'pfeiler', owner, x: p.x, z: p.z, rx: q.out.x, rz: q.out.z, hx, hz, y0, y1 });
    if (city.solids.near(box(w, 2.7, GROUND, y), 14, ['schiene', 'mast', 'bogen'])) continue;
    if (city.fit(b, [box(w, 2.7, GROUND, y - 9), box(half, 3, y - 9, y)], () => { b.stand(p.x, 0, p.z, q.out.x, q.out.z).style({ layer: L.Wall, body: DARK.concrete }).prism(rect(w, 2.7), [GROUND, y - 70, y - 9, y - 3.6, y], { shape, cap: false }); })) since = 0;
  }
}

/** Das Straßennetz: erst alle Fahrbahnen, die Pfeiler folgen, wenn auch die tiefen Straßen liegen. */
export function buildHighways(city: City): void {
  const owner = city.solids.owner(); const net = planRoads(city); city.roads.push(...net);
  net.forEach((r, i) => lay(city, r, owner, 11 + i));
  city.piers.push(() => { for (const r of net) piers(city, r, owner); });
}
