import { beforeAll, describe, expect, it } from 'vitest';
import { Vector3, type BufferGeometry } from 'three';
import { buildBodies, solidAt } from '../src/worlds/moondog/environment';
import { MOON, NIGHT } from '../src/worlds/moondog/polar/air';
import { groundTiles } from '../src/worlds/moondog/polar/ground';
import { Mountain, SEA } from '../src/worlds/moondog/polar/mountain';
import { swell } from '../src/worlds/moondog/polar/sky';
import { archAt, signals } from '../src/worlds/moondog/polar/signals';
import { AMBER, banks } from '../src/worlds/moondog/polar/structures';
import { MARKS, moondogRidge } from '../src/worlds/moondog/layout';
import { Body } from '../src/worlds/shared/body';
import type { Post } from '../src/worlds/shared/pillars';
import { groundShade, onShade, shadeAt } from '../src/worlds/shared/sunmap';
import { Track, type TrackFrame } from '../src/track/track';
import { blocked, nearRoad, Triangles } from './geometry';

const track = new Track(moondogRidge); const STEP = 5;
let frames: TrackFrame[]; let mountain: Mountain; let posts: Post[]; let built: Triangles; let snow: Triangles; let tiles: BufferGeometry[]; let points = 0;
beforeAll(() => {
  mountain = new Mountain(track); const n = Math.floor(track.length / STEP); frames = Array.from({ length: n }, (_, i) => track.frameAt((i / n) * track.length)); const near = nearRoad(frames);
  const b = buildBodies(track, mountain); posts = b.posts; built = new Triangles([b.arch, b.base, b.under, b.drifts].map((q) => q.geometry()), near);
  tiles = groundTiles(track, mountain); points = tiles.reduce((sum, g) => sum + g.attributes.position!.count, 0); snow = new Triangles(tiles, near);
}, 30000);

describe('Polarnacht', () => {
  it('hält Tor und Stützen von Gleitern und Kamera fern', () => {
    expect(built.count).toBeGreaterThan(5000);
    expect(blocked(track, frames, built, [0.3, 2, 4, 6], 2.5)).toEqual([]);
  });

  it('hält den Schnee von der Fahrbahn fern, auch darunter', () => {
    expect(blocked(track, frames, snow, [0.3, 3, 6], 2.5)).toEqual([]);
    const buried = frames.filter((f) => [-1, 0, 1].some((k) => { const p = f.pos.clone().addScaledVector(f.right, k * (f.width / 2)).addScaledVector(f.up, -2.5); return p.y < mountain.height(p.x, p.z); }));
    expect(buried.map((f) => f.pos.toArray().map(Math.round).join(','))).toEqual([]);
  });

  it('führt die Fahrbahn dicht über den Hang, nicht auf Stelzen durch die Luft', () => {
    const high = frames.map((f) => f.pos.y - mountain.height(f.pos.x, f.pos.z));
    expect(Math.min(...high)).toBeGreaterThan(5); expect(Math.max(...high)).toBeLessThan(30);
  });

  it('stützt sie überall, und jede Stütze steht im Schnee', () => {
    expect(posts.length).toBeGreaterThan(60); for (const [x, z, , top] of posts) expect(top).toBeGreaterThan(mountain.height(x, z));
    let gap = 0; let worst = 0; frames.forEach((f) => { gap = posts.some(([x, z]) => Math.hypot(f.pos.x - x, f.pos.z - z) < 14) ? 0 : gap + STEP; worst = Math.max(worst, gap); }); expect(worst).toBeLessThan(260);
  });

  it('häuft den Schnee an jeder Stütze dicht an, ohne Loch in der Mitte', () => {
    const drift = new Body(); banks(drift, posts, mountain); const snowy = new Triangles([drift.geometry()], () => true); const holes: string[] = []; const a = new Vector3(); const b = new Vector3();
    for (const [x, z, r] of posts) for (let i = 0; i < 24; i++) for (const k of [0.35, 0.5, 0.7, 0.9, 1.5]) {
      const at = (i / 24) * Math.PI * 2; const y = mountain.height(x, z); a.set(x + Math.cos(at) * r * k, y + 40, z + Math.sin(at) * r * k); b.copy(a).setY(y - 12);
      if (!snowy.hits(a, b)) holes.push(`${x.toFixed(0)},${z.toFixed(0)} k=${k}`);
    }
    expect(holes).toEqual([]);
  });

  it('zeigt jeden Wegweiser frei über der äußeren Kante der Kurve', () => {
    const b = new Body(); signals(b, track, mountain); const g = b.geometry(); const pos = g.getAttribute('position'); const col = g.getAttribute('aCol'); const [cr, cg] = AMBER.color.map((x) => Math.round(Math.sqrt(x) * 255)); const arch = track.frameAt(archAt(track)).pos; const hidden: string[] = []; let seen = 0;
    const amber = (i: number): boolean => i < pos.count && col.getW(i) === AMBER.skin && col.getX(i) === cr && col.getY(i) === cg; const p = new Vector3();
    for (let i = 0; i < pos.count; i++) {
      if (!amber(i) || arch.distanceTo(p.fromBufferAttribute(pos, i)) < 90) continue; seen++;
      const f = frames.reduce((a, q) => (q.pos.distanceToSquared(p) < a.pos.distanceToSquared(p) ? q : a)); const side = Math.sign(p.clone().sub(f.pos).dot(f.right)); const edge = f.pos.y + (side * f.right.y * f.width) / 2;
      if (p.y < edge + 4) hidden.push(`${p.toArray().map(Math.round).join(',')}: ${(p.y - edge).toFixed(1)} m`);
    }
    expect(seen).toBeGreaterThan(1000); expect(hidden).toEqual([]);
  });

  it('steigt aus dem Tal am Meer bis auf den Grat, mit Bergen dahinter', () => {
    const [valley, ridge] = [track.frameAt(0), track.frameAt(track.sAtT(MARKS.ridge))].map((f) => mountain.height(f.pos.x, f.pos.z)) as [number, number];
    expect(ridge - valley).toBeGreaterThan(300); expect(mountain.height(800, 2600)).toBe(SEA);
    let peak = 0; for (let x = -4500; x < 5500; x += 60) for (let z = -6500; z < -3500; z += 60) peak = Math.max(peak, mountain.height(x, z)); expect(peak).toBeGreaterThan(900);
  });

  it('hat nirgends einen Absatz im Schnee', () => {
    let worst = 0; let where = '';
    for (let i = 0; i < 40000; i++) { const x = -2500 + ((i * 0.618034) % 1) * 6500; const z = -5500 + ((i * 0.754878) % 1) * 7500; const a = (i * 2.4) % 6.283; const s = Math.abs(mountain.height(x + Math.cos(a) * 0.5, z + Math.sin(a) * 0.5) - mountain.height(x, z)) / 0.5; if (s > worst) { worst = s; where = `${x.toFixed(0)},${z.toFixed(0)}`; } }
    expect(worst, where).toBeLessThan(8);
  });

  it('wirft Bergschatten dorthin, wo ein Strahl zum Mond auf Schnee trifft', () => {
    const top = groundShade(mountain, NIGHT); const flat = Math.hypot(MOON.x, MOON.z); let same = 0; let count = 0; let dark = 0; let near = 0; let good = 0;
    for (let i = 0; i < 4200; i++) {
      const x = -1700 + ((i * 0.618034) % 1) * 4500; const z = -3700 + ((i * 0.754878) % 1) * 4300; const y = mountain.height(x, z); const over = y - shadeAt(NIGHT, top, x, z); if (Math.abs(over) < 4) continue;
      let free = true; for (let t = 8; t < 3000 && free; t += 8) free = y + (MOON.y / flat) * t > mountain.height(x + (MOON.x / flat) * t, z + (MOON.z / flat) * t); count++; if (free === over > 0) same++; if (!free) dark++;
      if (mountain.away(x, z) < 300) { near++; if (free === over > 0) good++; }
    }
    expect(count).toBeGreaterThan(2000); expect(dark / count).toBeGreaterThan(0.03); expect(dark / count).toBeLessThan(0.5); // In den Zacken der Berge ist das Raster gröber als die Formen, an der Strecke nicht
    expect(same / count).toBeGreaterThan(0.96); expect(near).toBeGreaterThan(700); expect(good / near).toBeGreaterThan(0.975);
    for (const f of frames) expect(onShade(NIGHT, f.pos.x, f.pos.z)).toBe(true);
  });

  it('meldet Schnee und Stützen als fest, die Fahrbahn nicht', () => {
    for (const f of frames) for (const h of [0.5, 4]) expect(solidAt(track.surface(f, 0, h).pos, mountain, posts)).toBe(false);
    const [x, z, , top] = posts[10]!; expect(solidAt({ x, y: top - 4, z }, mountain, posts)).toBe(true); expect(solidAt({ x, y: mountain.height(x, z) - 1, z }, mountain, [])).toBe(true);
  });

  it('entfaltet das Polarlicht erst in der letzten Runde, weich und ohne Sprung', () => {
    const at = (stage: number, since: number): number => swell({ stage, since });
    expect([at(0, Infinity), at(1, 0), at(1, 60), at(2, 0)]).toEqual([0, 0, 0, 0]);
    const rise = Array.from({ length: 200 }, (_, i) => at(2, i / 10)); const steps = rise.slice(1).map((v, i) => v - rise[i]!);
    expect(Math.min(...steps)).toBeGreaterThanOrEqual(0); expect(Math.max(...steps)).toBeLessThan(0.03); expect(at(2, 4)).toBeCloseTo(0.5, 6); expect(at(2, 12)).toBe(1);
    expect(at(2, Infinity)).toBe(1); // Zeitfahren und Streckenauswahl zeigen es von Anfang an, siehe `since` dort
  });

  it('bleibt auch für Smartphones klein genug', () => {
    expect(points).toBeLessThan(360000); expect(tiles.length).toBeLessThan(300); expect(built.count).toBeLessThan(60000);
  });
});
