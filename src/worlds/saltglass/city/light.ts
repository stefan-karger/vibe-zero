import { Matrix3, Vector3 } from 'three';
import { createFrame, createSurfacePoint, type Track, type TrackLocal } from '../../../track/track';
import { shared } from '../../../render/shading';
import { GLOW, glowPart } from './glow';
import type { Holograms } from './kit';
import type { Solid } from './solids';

/**
 * Licht auf dem Gleiter: ein Profil über die Runde. Je Stelle die Farbe des Neons links, rechts und oben und wie viel
 * Himmel über der Fahrbahn frei ist. Alles im Bezugssystem der Strecke, denn sie rollt sich, und oben ist dort, wo kein Asphalt liegt.
 */
export const LIGHT = {
  /** Stützstellen je Runde und Werte je Stelle: links rgb, rechts rgb, oben rgb, Offenheit. */
  count: 256, size: 10,
  /** Standardabweichung der Glättung in Metern: Schilder ziehen als Schimmer vorbei, nicht als Blitz. */
  smooth: 40,
  /** Himmel: Lücken bis zum Doppelten von `gap` zählen nicht, sonst blinkt der Gleiter zwischen zwei Häusern auf. Danach geglättet. */
  gap: 70, calm: 95,
  /** Zeit in Sekunden, in der das Licht am Gleiter zu zwei Dritteln nachzieht. */
  lag: 0.32,
} as const;

/** Was Himmel verdeckt. Bögen, Masten und Schilder sind dafür zu schmal, ihre Kästen aber groß. */
const COVER: ReadonlySet<Solid['kind']> = new Set(['turm', 'bahn', 'steg', 'anbau', 'pfeiler']);
const RAYS = 28;
/** Bis `near` Meter verdeckt ein Haus den Himmel ganz, ab `far` ist es Skyline. */
const REACH = { near: 45, far: 190 } as const;
const CELL = 96;

/** Anteil des freien Himmels über jeder Stützstelle, nach Einfallswinkel gewichtet. 1 = nichts im Weg. */
export function openSky(track: Track, solids: readonly Solid[], count: number = LIGHT.count): Float32Array {
  const cells = new Map<number, number[]>(); const key = (i: number, k: number): number => (i + 512) * 1024 + k + 512; const id: number[] = []; // je Bauteil acht Zahlen
  for (const q of solids) {
    if (!COVER.has(q.kind)) continue; const r = Math.hypot(q.hx, q.hz); const to = id.push(q.x, q.z, q.rx, q.rz, q.hx, q.hz, q.y0, q.y1) - 8;
    for (let i = Math.floor((q.x - r) / CELL); i <= Math.floor((q.x + r) / CELL); i++) for (let k = Math.floor((q.z - r) / CELL); k <= Math.floor((q.z + r) / CELL); k++) { const c = cells.get(key(i, k)); if (c) c.push(to); else cells.set(key(i, k), [to]); }
  }
  // Gleichmäßig verteilte Richtungen, dichter um die Senkrechte: jede zählt gleich viel
  const rays = Array.from({ length: RAYS }, (_, i) => { const up = Math.sqrt(1 - (i + 0.5) / RAYS); const flat = Math.sqrt(1 - up * up); const a = i * 2.39996; return [Math.cos(a) * flat, up, Math.sin(a) * flat] as const; });
  const out = new Float32Array(count); const f = createFrame(); const d = new Vector3(); const box = Float64Array.from(id); const seen = new Int32Array(id.length / 8); const reach = Math.ceil(REACH.far / CELL);
  for (let n = 0; n < count; n++) {
    track.frameAt((n / count) * track.length, f); const { pos: p, up: u } = f; const near: number[] = []; const ci = Math.floor(p.x / CELL); const ck = Math.floor(p.z / CELL);
    for (let i = ci - reach; i <= ci + reach; i++) for (let k = ck - reach; k <= ck + reach; k++) for (const q of cells.get(key(i, k)) ?? []) {
      if (seen[q / 8] === n + 1) continue; seen[q / 8] = n + 1;
      // Nur was näher als REACH.far ist und über die Ebene der Fahrbahn ragt
      const x = box[q]! - p.x; const z = box[q + 1]! - p.z; const y0 = box[q + 6]! - p.y; const y1 = box[q + 7]! - p.y; const r = Math.hypot(box[q + 4]!, box[q + 5]!);
      if (Math.hypot(x, z) < REACH.far + r && x * u.x + z * u.z + Math.max(y0 * u.y, y1 * u.y) + r * Math.hypot(u.x, u.z) > 0) near.push(q);
    }
    let free = 0;
    for (const [a, up, b] of rays) {
      // Die Halbröhre verdeckt den Himmel selbst: vom tiefsten Punkt gesehen steht ihr Rand um ein Viertel der Wölbung hoch
      if (f.curl > 0.05 && Math.atan2(up, Math.abs(a)) < f.curl / 4) continue;
      d.set(0, 0, 0).addScaledVector(f.right, a).addScaledVector(u, up).addScaledVector(f.tangent, b); let hit: number = REACH.far;
      for (const q of near) { hit = Math.min(hit, enter(box, q, p, d)); if (hit < REACH.near) break; }
      free += Math.max(0, Math.min(1, (hit - REACH.near) / (REACH.far - REACH.near)));
    }
    // In der Halbröhre liegt auch die tief stehende Glut hinter der Wand
    out[n] = (free / RAYS) * (1 - 0.3 * Math.min(1, Math.abs(f.curl) / Math.PI));
  }
  return out;
}

/** Weg von `p` in Richtung `d` bis in den Kasten an Stelle `q`, unendlich wenn er vorbeigeht. */
function enter(box: Float64Array, q: number, p: Vector3, d: Vector3): number {
  const x = p.x - box[q]!; const z = p.z - box[q + 1]!; const rx = box[q + 2]!; const rz = box[q + 3]!; let t0 = 0; let t1 = Infinity;
  for (let k = 0; k < 3; k++) {
    const o = k === 0 ? p.y : k === 1 ? x * rx + z * rz : z * rx - x * rz; let v = k === 0 ? d.y : k === 1 ? d.x * rx + d.z * rz : d.z * rx - d.x * rz; if (Math.abs(v) < 1e-9) v = 1e-9;
    const a = ((k ? -box[q + 3 + k]! : box[q + 6]!) - o) / v; const b = ((k ? box[q + 3 + k]! : box[q + 7]!) - o) / v;
    t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); if (t1 < t0) return Infinity;
  }
  return t0;
}

/** Licht der Stadt an den drei Seiten des Gleiters, aus der feinsten Stufe der Lichttafel (siehe glow.ts). */
export function sideGlow(track: Track, light: Float32Array, count: number = LIGHT.count): Float32Array {
  const { columns, rows, boxes } = GLOW; const out = new Float32Array(count * 9); const quarter = rows / 4;
  const width = new Float32Array(count); const f = createFrame(); for (let n = 0; n < count; n++) width[n] = track.frameAt((n / count) * track.length, f).width;
  boxes.forEach(({ side, top }, box) => {
    const part = glowPart(box, 0);
    for (let row = 0; row < rows; row++) for (let x = 0; x < part.width; x++) {
      const o = ((part.y + row) * columns + part.x + x) * 3; const r = light[o]!; const g = light[o + 1]!; const b = light[o + 2]!; if (r + g + b === 0) continue;
      const n = Math.round(((x + 0.5) / part.width) * count) % count; const U = width[n]! / 2 + side; const q = ((row + 0.5) / rows) * 4 - 2; const roof = Math.abs(q) < 1;
      // Ein Streifen der Wand längs der Strecke, gesehen vom Gleiter: Fläche mal beide Neigungen durch Abstand im Quadrat
      const across = roof ? q * U : U; const up = roof ? top : (2 - Math.abs(q)) * top; const face = roof ? top : U; const tall = roof ? U / quarter : top / quarter;
      const w = (tall * face * Math.PI) / (2 * (across * across + up * up) ** 1.5) / (part.width / count);
      const to = n * 9; const add = (k: number, a: number): void => { out[to + k] = out[to + k]! + r * a; out[to + k + 1] = out[to + k + 1]! + g * a; out[to + k + 2] = out[to + k + 2]! + b * a; };
      if (Math.abs(across) > 1) add(q < 0 ? 0 : 3, w * Math.abs(across)); add(6, w * up);
    }
  });
  return out;
}

/** Hologramme stehen nicht in der Lichttafel: Sie leuchten frei im Raum und werden einzeln dazugezählt. */
export function addHolograms(track: Track, holo: Pick<Holograms, 'pos' | 'index' | 'tint'>, out: Float32Array): void {
  const count = out.length / 9; const frames = Array.from({ length: count }, (_, n) => track.frameAt((n / count) * track.length)); const p = [new Vector3(), new Vector3(), new Vector3()] as const; const c = new Vector3(); const e = new Vector3(); const n = new Vector3();
  for (let i = 0; i < holo.index.length; i += 3) {
    const v = holo.index[i]!; p.forEach((q, k) => q.fromArray(holo.pos, holo.index[i + k]! * 3)); n.crossVectors(e.subVectors(p[1], p[0]), c.subVectors(p[2], p[0])); const area = n.length() / 2; if (area < 1) continue; n.divideScalar(area * 2);
    c.copy(p[0]).add(p[1]).add(p[2]).divideScalar(3); const power = holo.tint[v * 4 + 3]! * HOLO * area;
    frames.forEach((f, k) => {
      const d2 = c.distanceToSquared(f.pos); if (d2 > 160 * 160) return; const d = Math.sqrt(d2); e.subVectors(c, f.pos).divideScalar(d); const x = e.dot(f.right); const y = e.dot(f.up); if (y < 0) return;
      const w = (power * Math.abs(e.dot(n))) / (d2 + area); // nah vor einer großen Tafel wächst es nicht mehr
      for (let j = 0; j < 3; j++) { const a = holo.tint[v * 4 + j]! * w; const side = (x < 0 ? 0 : 3) + j; out[k * 9 + side] = out[k * 9 + side]! + a * Math.abs(x); out[k * 9 + 6 + j] = out[k * 9 + 6 + j]! + a * y; }
    });
  }
}
/** Anteil einer Hologrammfläche, der im Mittel leuchtet. */
const HOLO = 0.35;

/** Glättet Werte mit `size` Kanälen rund um die Runde. */
export function round(values: Float32Array, size: number, sigma: number): Float32Array {
  const n = values.length / size; const out = new Float32Array(values.length); const reach = Math.min(n >> 1, Math.ceil(sigma * 3)); const w = Array.from({ length: reach * 2 + 1 }, (_, i) => Math.exp(-0.5 * ((i - reach) / sigma) ** 2)); const sum = w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < n; i++) for (let j = -reach; j <= reach; j++) { const from = ((i + j + n) % n) * size; const k = w[j + reach]! / sum; for (let c = 0; c < size; c++) out[i * size + c]! += values[from + c]! * k; }
  return out;
}

/** Kleinster Wert im Umkreis von `reach` Stellen. */
export function lowest(values: Float32Array, reach: number): Float32Array {
  const n = values.length; return values.map((_, i) => { let v = Infinity; for (let j = -reach; j <= reach; j++) v = Math.min(v, values[(i + j + n) % n]!); return v; });
}

const smoothstep = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Führt das Licht der Umgebung am Gleiter nach und legt es in die gemeinsamen Uniforms. */
export class CraftLight {
  /** Je Stelle `LIGHT.size` Werte, siehe dort. */
  readonly profile: Float32Array;
  private readonly now = new Float32Array(LIGHT.size);
  private readonly frame = createFrame();
  private readonly spot = createSurfacePoint();
  private last = NaN;
  private readonly track: Track;

  constructor(track: Track, solids: readonly Solid[], light: Float32Array, holo: Holograms) {
    this.track = track; const { count, size, smooth, gap, calm } = LIGHT; const step = track.length / count; const sky = round(lowest(openSky(track, solids), Math.round(gap / step)), 1, calm / step); const glow = sideGlow(track, light); addHolograms(track, holo, glow); const soft = round(glow, 9, smooth / step); this.profile = new Float32Array(count * size);
    for (let n = 0; n < count; n++) { this.profile.set(soft.subarray(n * 9, n * 9 + 9), n * size); this.profile[n * size + 9] = sky[n]!; }
  }

  /** `at` = Lage des Gleiters auf der Strecke. Nach einem Sprung, etwa beim Neustart, gilt das neue Licht sofort. */
  update(at: TrackLocal, dt: number): void {
    const { s } = at;
    const { count, size, lag } = LIGHT; const { now, profile, frame, spot, track } = this;
    const jump = !(Math.abs(track.delta(this.last, s)) < 120); this.last = s; const k = jump ? 1 : 1 - Math.exp(-dt / lag);
    const x = (track.wrap(s) / track.length) * count; const i = Math.floor(x) % count; const j = (i + 1) % count; const t = x - Math.floor(x);
    for (let c = 0; c < size; c++) { const a = profile[i * size + c]!; now[c]! += (a + (profile[j * size + c]! - a) * t - now[c]!) * k; }
    // In der Halbröhre fährt er oft an der Wand: Dort ist oben, wohin die Fahrbahn unter ihm zeigt
    track.surface(track.frameAt(s, frame), at.u, 0, spot); const { lateral: r, normal: u } = spot; const v = frame.tangent;
    (shared.uFrame.value as Matrix3).set(r.x, r.y, r.z, u.x, u.y, u.z, -v.x, -v.y, -v.z);
    const e = (shared.uShine.value as Matrix3).elements;
    for (let side = 0; side < 9; side += 3) {
      // Links und rechts zählt vor allem, was die andere Seite nicht hat, der Rest kommt ohnehin von oben. Dann kräftiger gefärbt und sanft begrenzt
      let lum = 0; for (let c = 0; c < 3; c++) { const a = now[side + c]!; const x = side < 6 ? Math.max(0, a - SHINE.common * now[3 - side + c]!) : a; e[side + c] = x; lum += x / 3; }
      let top = 0; for (let c = 0; c < 3; c++) { e[side + c] = SHINE.gain * (side < 6 ? 1 : SHINE.top) * Math.max(0, lum + (e[side + c]! - lum) * SHINE.chroma); top = Math.max(top, e[side + c]!); }
      for (let c = 0; c < 3; c++) e[side + c]! /= 1 + top / SHINE.peak;
    }
    shared.uVeil.value = 1;
    shared.uOpen.value = SHADE.floor + (1 - SHADE.floor) * smoothstep(SHADE.shut, SHADE.clear, now[9]!);
  }
}
/** Farbiger Schimmer: Anteil, der von der Gegenseite abgezogen wird, Verstärkung, davon oben, Sättigung und Obergrenze. */
const SHINE = { common: 0.8, gain: 5.5, top: 0.16, chroma: 1.8, peak: 0.24 } as const;
/** Helligkeit unter geschlossener Decke und die Offenheit, bei der es dunkel wird und wieder voll hell ist. */
const SHADE = { floor: 0.29, shut: 0.28, clear: 0.78 } as const;
