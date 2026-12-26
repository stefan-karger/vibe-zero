import { CatmullRomCurve3, Vector3 } from 'three';
import type { Track } from '../../../track/track';
import { outline, Skin, type Body, type Look } from '../../shared/body';
import { seeded } from '../../shared/noise';
import type { Ground } from '../../shared/sunmap';
import { box, HOLDER, place, PLATE, STEEL, STONE, TAP, UP } from './structures';

/** Durchgewärmtes Blech, gerade so rot, dass man den Zug vor dem dunklen Himmel erkennt. */
const WARM: Look = { skin: Skin.Cast, color: [0.050, 0.0052, 0.0027], floor: 0 };
/** Die Nasen der Pfannen, etwas heller als das Blech der Bauten, damit der Zug auch vor schwarzem Himmel ganz bleibt. */
const SHELL: Look = { ...PLATE, color: [0.26, 0.215, 0.215] };
const LAMP: Look = { skin: Skin.Light, color: [0.13, 0.148, 0.166] };
const ORE: Look = { skin: Skin.Glass, color: [0.125, 0.074, 0.062], pane: 0, floor: 0 };

/** Wo die Rohrbrücke und das Erzband die Fahrbahn queren, als Bogenlänge. */
export const RACK = 5560;
export const STACKER = 11930;

/** Punkte neben der Fahrbahn bei `s`: Meter nach rechts, über der Fahrbahn und voraus, alles waagerecht gemessen. */
function beside(track: Track, s: number): { at: (x: number, y: number, z?: number) => Vector3; half: number; ahead: Vector3; right: Vector3 } {
  const f = track.frameAt(s); const ahead = f.tangent.clone().setY(0).normalize(); const right = new Vector3().crossVectors(ahead, UP); const pos = f.pos.clone();
  return { at: (x, y, z = 0) => pos.clone().addScaledVector(right, x).addScaledVector(ahead, z).setY(pos.y + y), half: f.width / 2, ahead, right };
}

/** Zwei gespreizte Beine mit Querbalken unter einer Stelle eines langen Baus, quer zu `way`. */
function legs(b: Body, land: Ground, top: Vector3, way: Vector3, wide: number, thick = 2.4): void {
  const across = new Vector3().crossVectors(way, UP).normalize(); const high = top.y - land.height(top.x, top.z);
  for (const k of [-1, 1]) { const head = top.clone().addScaledVector(across, (k * wide) / 2); const foot = head.clone().addScaledVector(across, k * 0.09 * high); foot.y = land.height(foot.x, foot.z) - 3; b.beam(foot, head, way, thick, thick, STEEL); }
  const low = top.clone().setY(top.y - 0.45 * high); const w = wide + 0.09 * high * 0.9; b.beam(low.clone().addScaledVector(across, -w / 2), low.clone().addScaledVector(across, w / 2), UP, thick * 0.7, thick * 0.6, STEEL);
  b.beam(top.clone().addScaledVector(across, -wide / 2 - 1.6), top.clone().addScaledVector(across, wide / 2 + 1.6), UP, 1.4, thick, STEEL);
}

/** Drei Gasleitungen vom Gasometer zur Gießrinne: erst neben der Abfahrt her, dann auf einem Fachwerk über die Fahrbahn und unter den Rand der Rinne. */
function pipeRack(b: Body, track: Track, land: Ground): void {
  const { at, half, ahead } = beside(track, RACK); const [side, back, over, high] = [118, -600, -682, 21]; const turn = at(side, high, back);
  // Sie verlassen den Gasometer mitten zwischen zwei seiner Säulen
  const a = Math.PI / HOLDER.posts; const start = new Vector3(HOLDER.x + Math.cos(a) * (HOLDER.r - 4), turn.y, HOLDER.z + Math.sin(a) * (HOLDER.r - 4));
  // Alle drei liegen nebeneinander auf denselben Querbalken, darum haben sie die Unterkante gemeinsam
  for (const [d, r] of [[-4.6, 2.7], [0.9, 2.0], [5, 1.3]] as const) { const y = high - 2.7 + r; b.pipe([start.clone().addScaledVector(ahead, d).setY(turn.y - 2.7 + r), at(side + d + 14, y, back + d), at(side + d, y, back + d + 14), at(side + d, y, d - 14), at(side + d - 14, y, d), at(over + 30, y, d), at(over, -2, d)], () => r, d < 0 ? PLATE : STEEL, 8); }
  const row = (p: Vector3, q: Vector3): void => { const n = Math.ceil(p.distanceTo(q) / 66); const way = q.clone().sub(p).normalize(); for (let i = 0; i <= n; i++) legs(b, land, p.clone().lerp(q, i / n).setY(turn.y - 3.4), way, 13); };
  const w = half + 12; row(turn.clone().lerp(start, 0.065), turn.clone().lerp(start, 0.94)); row(at(side, high, back + 20), at(side, high, -20)); row(at(side - 20, high), at(w, high)); row(at(-w, high), at(over + 38, high));
  // Das Fachwerk trägt sie über die Bahn
  const bays = 6;
  for (const z of [-8.2, 8.2]) {
    for (const y of [-3, 5]) b.beam(at(-w - 2, high + y, z), at(w + 2, high + y, z), UP, 1.6, 1.4, STEEL);
    for (let i = 0; i <= bays; i++) { const x = -w + (2 * w * i) / bays; b.beam(at(x, high - 3, z), at(x, high + 5, z), ahead, 1, 1, STEEL); if (i < bays) { const [p, q] = i % 2 ? [5, -3] : [-3, 5]; b.beam(at(x, high + p!, z), at(x + (2 * w) / bays, high + q!, z), ahead, 0.9, 0.9, STEEL); } }
  }
  for (let i = 1; i < bays; i++) { const x = -w + (2 * w * i) / bays; b.beam(at(x, high - 3.4, -8.2), at(x, high - 3.4, 8.2), UP, 1.4, 1.4, STEEL); }
}

/** Tor, wo `line` durch die Wand geht, die mit Blick nach `out` durch `wall` läuft. */
function door(b: Body, line: CatmullRomCurve3, wall: Vector3, out: Vector3): void {
  const off = (p: Vector3): number => (p.x - wall.x) * out.x + (p.z - wall.z) * out.z; const c = line.getPoints(600).reduce((p, q) => (Math.abs(off(q)) < Math.abs(off(p)) ? q : p)); c.addScaledVector(out, -off(c)); const side = new Vector3().crossVectors(UP, out); const at = (y: number, u: number): Vector3 => c.clone().addScaledVector(side, u).setY(c.y + y);
  b.beam(at(1, 0), at(18, 0), side, 13, 1.6, WARM); for (const k of [-1, 1]) b.beam(at(-2, k * 7.4), at(19.8, k * 7.4), side, 1.8, 3.6, STEEL); b.beam(at(18.9, -8.3), at(18.9, 8.3), UP, 1.8, 3.6, STEEL);
}

/** Weg der Pfannen von der Gießrinne zur Halle, in der die Bögen gegossen werden, außen um die tiefste Kurve. So hoch, dass man sie über die überhöhte Außenbande sieht. */
const LADLES = [[3292, 74, 440], [3215, 78, 620], [3085, 83, 790], [2978, 86, 950], [2938, 86, 1110], [2866, 84, 1240], [2775, 80, 1365], [2690, 76, 1465], [2605, 73, 1520]] as const;
/** Eine Lok bringt fünf Torpedopfannen über die Hochbahn. Ihre Kessel glimmen zwischen den Reifen. */
function ladleLine(b: Body, land: Ground): void {
  const line = new CatmullRomCurve3(LADLES.map(([x, y, z]) => new Vector3(x, y, z))); const long = line.getLength(); const n = Math.round(long / 24); const deck = line.getSpacedPoints(n);
  // An beiden Enden trägt die Wand, darum steht dort keine Stütze
  for (let i = 0; i < n; i++) { const [p, q] = [deck[i]!, deck[i + 1]!]; const d = q.clone().sub(p).normalize(); b.beam(p.clone().addScaledVector(d, -0.6), q.clone().addScaledVector(d, 0.6), UP, 2.8, 8, STEEL); if (i % 2 && i > 1 && p.x > 2640) legs(b, land, p.clone().setY(p.y - 1.4), d, 7, 2.8); }
  // Ein glimmendes Tor, wo sie das Abstichhaus verlässt, und eines in der Stirnwand der Gießhalle
  const out = new Vector3(-Math.sin(TAP.spin), 0, Math.cos(TAP.spin)); door(b, line, new Vector3(TAP.x, 0, TAP.z).addScaledVector(out, TAP.deep), out); door(b, line, new Vector3(2630, 0, 1520), new Vector3(1, 0, 0));
  // Punkte um die Mitte eines Wagens: Meter voraus, über der Hochbahn und quer
  const car = (i: number): ((u: number, y: number, v?: number) => Vector3) => { const t = (610 + i * 37) / long; const c = line.getPointAt(t); const d = line.getTangentAt(t); const across = new Vector3().crossVectors(d, UP).normalize(); return (u, y, v = 0) => c.clone().addScaledVector(d, u).addScaledVector(across, v).addScaledVector(UP, 1.4 + y); };
  for (let i = 0; i < 5; i++) {
    const at = car(i); const way = at(1, 0).sub(at(0, 0)); const ring = (u: number, r: number): Vector3[] => Array.from({ length: 12 }, (_, k) => { const a = (k / 12) * Math.PI * 2; return at(u, 7 + Math.sin(a) * r, Math.cos(a) * r); });
    b.skin([ring(-6, 4.3), ring(-5, 4.5), ring(5, 4.5), ring(6, 4.3)], WARM, { caps: false }); b.skin([ring(-14.5, 1.5), ring(-10.5, 3), ring(-6, 4.3)], SHELL); b.skin([ring(6, 4.3), ring(10.5, 3), ring(14.5, 1.5)], SHELL);
    for (const u of [-6, -2.6, 2.6, 6]) b.skin([ring(u - 0.35, 4.75), ring(u + 0.35, 4.75)], PLATE);
    for (const k of [-1, 1]) { b.beam(at(k * 8.5, 1.1), at(k * 15.5, 1.1), UP, 2.7, 5.4, STEEL); b.beam(at(k * 13.5, 2.2), at(k * 13.5, 8.6), way, 1.6, 4.4, STEEL); }
    b.pipe([at(0, 10.8), at(0, 12.6)], () => 2.3, PLATE, 10); b.beam(at(15, 1.3), car(i + 1)(-15, 1.3), UP, 0.8, 0.8, STEEL);
  }
  const at = car(5); b.beam(at(-15.5, 1.3), at(15.5, 1.3), UP, 3.1, 5.6, STEEL); b.beam(at(-13, 4.6), at(5, 4.6), UP, 4, 4, PLATE); b.beam(at(5, 5.6), at(12, 5.6), UP, 6, 5.4, PLATE);
}

/** Erzband vor der Zielgeraden: Eine geschlossene Brücke bringt Erz aus einem Tunnel über die Bahn, ein Ausleger schüttet es zu einer Halde auf. */
function stacker(b: Body, track: Track, land: Ground): void {
  const { at, half, ahead, right } = beside(track, STACKER); const [from, mast, tip] = [-185, 92, 168]; const y = (x: number): number => 15 + ((x - from) * 16) / (tip - from); const turned = Math.atan2(ahead.z, ahead.x);
  const mid = (x: number): Vector3 => at(x, y(x)); const spot = (x: number): ReturnType<typeof place> => { const p = at(x, 0); return place(land, p.x, p.z, turned, 7); }; const house = spot(from);
  b.skin([box(house, 0, 17, 15), box(house, 49, 17, 15), box(house, 55, 11, 15)], PLATE, { smooth: false }); b.beam(mid(from), mid(mast), UP, 7, 8, PLATE); b.beam(mid(mast), mid(tip), UP, 3, 4.5, STEEL);
  const mouth = spot(from - 116); b.skin([box(mouth, 0, 8, 11), box(mouth, 17, 8, 11)], STONE, { smooth: false }); const dig = mouth(0, 8, 0); const drop = mid(from).setY(dig.y + 30); b.beam(dig, drop, UP, 6, 7, PLATE); legs(b, land, dig.clone().lerp(drop, 0.55).setY(dig.y + 30 * 0.55 - 3), right, 8);
  // Licht nur dort, wo man darunter durchfährt
  for (let x = -half - 8; x < half + 8; x += 15) for (const z of [-4.1, 4.1]) b.beam(at(x, y(x) + 1, z), at(x + 4.5, y(x + 4.5) + 1, z), UP, 0.9, 0.3, LAMP);
  for (const x of [-half - 74, -half - 14, half + 14]) legs(b, land, at(x, y(x) - 3.4), right, 9, 3);
  // Mast mit Abspannung: Er hält den Ausleger
  const head = at(mast, y(mast) + 23.2); for (const z of [-1, 1]) { const foot = at(mast, 0, z * 11.9); foot.y = land.height(foot.x, foot.z) - 3; b.beam(foot, at(mast, y(mast) + 24, z * 1.6), right, 3.2, 3.2, STEEL, 2, 2); }
  b.beam(at(mast, y(mast) + 23.2, -2.8), at(mast, y(mast) + 23.2, 2.8), UP, 2.6, 2.6, STEEL); b.beam(at(mast, y(mast) - 4, -6.6), at(mast, y(mast) - 4, 6.6), UP, 2.4, 2.4, STEEL);
  b.beam(head, mid(tip - 4), ahead, 1, 1, STEEL); b.beam(head, at(mast - 44, y(mast - 44) + 3), ahead, 1, 1, STEEL);
  // Die Halde: ein Schüttkegel unter der Spitze des Auslegers
  const c = at(tip, 0); const low = land.height(c.x, c.z) - 5; const high = at(0, y(tip) - 6).y - low;
  b.skin([0, 0.10, 0.28, 0.5, 0.72, 0.88, 0.96, 1].map((t, k) => outline(c.x, low + high * t, c.z, 28, 0, (a) => { const r = high * 1.42 * (1 - t + 0.015 * t) * (1 + (0.05 * Math.sin(3 * a + 0.8) + 0.035 * Math.sin(7 * a + k * 0.4) + 0.02 * Math.sin(13 * a + k)) * (1 - t)); return [Math.cos(a) * r, Math.sin(a) * r]; })), ORE);
}

/** Alte Schlacke: x, z, Kammhöhe, Kammlänge, Drehung. Drei Gruppen: neben der Startgeraden, neben dem Slalom und in der letzten Kehre. */
const HEAPS = [[455, -262, 46, 150, 0.12], [640, -222, 34, 96, -0.22], [800, -284, 58, 170, 0.05], [205, 1168, 40, 110, 0.5], [330, 1232, 60, 180, 0.2], [488, 1190, 36, 90, -0.3], [-560, 402, 42, 120, 1.2], [-516, 520, 56, 160, 1.45], [-585, 640, 34, 90, 1.0]] as const;
const SLAG: Look = { skin: Skin.Glass, color: [0.094, 0.082, 0.096], pane: 0, floor: 0 }; const FOOT: Look = { ...SLAG, color: [0.056, 0.049, 0.060] };
/** Kantiger Rücken aus Schlacke, gekippt von Wagen, die oben entlangfuhren: gerade Flanken im Schüttwinkel, der Kamm steigt und fällt. */
function heaps(b: Body, land: Ground): void {
  for (const [x, z, high, long, spin] of HEAPS) {
    const rnd = seeded(Math.round(x + z * 7)); const n = 13; const wob = Array.from({ length: n }, (_, i) => (i % 2 ? 0.80 : 1.02) + 0.20 * rnd()); const rise = Array.from({ length: n }, () => rnd());
    const ring = (t: number): Vector3[] => { const c = Math.cos(spin); const s = Math.sin(spin); return Array.from({ length: n }, (_, j) => { const a = (j / n) * Math.PI * 2; const w = (high * 1.38 * (1 - t)) * (t < 1 ? wob[j]! : 1) + (t < 1 ? 1.5 : 0); const u = Math.cos(a) * w + Math.sign(Math.cos(a)) * Math.min(1, Math.abs(Math.cos(a)) * 1.3) * (long / 2); const v = Math.sin(a) * w; const [p, q] = [x + u * c - v * s, z + u * s + v * c]; return new Vector3(p, t ? land.height(x, z) - 3 + high * (t - 0.24 * t * rise[Math.min(j, n - j)]!) : land.height(p, q) - 3, q); }); };
    // Der Fuß ist dunkler, dort liegt die älteste Schlacke. Oben läuft sie ohne Deckel in einem Grat zusammen
    b.skin([ring(0), ring(0.25)], FOOT, { smooth: false, caps: false }); b.skin([ring(0.25), ring(0.52), ring(0.78), ring(1)], SLAG, { smooth: false, caps: false });
  }
}

/** Was dicht an der Bahn steht, wo sonst nur Bande und Nacht wären. Jeder Bau hat im Werk eine Aufgabe und kommt nur einmal vor. */
export function nearby(b: Body, track: Track, land: Ground): void { pipeRack(b, track, land); ladleLine(b, land); stacker(b, track, land); heaps(b, land); }
