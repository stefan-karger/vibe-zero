import { beforeAll, describe, expect, it } from 'vitest';
import { buildBodies } from '../src/worlds/nightpour/environment';
import { nightpourFoundry } from '../src/worlds/nightpour/layout';
import { AWAKE, cold, kindle } from '../src/worlds/nightpour/works/heat';
import { Yard } from '../src/worlds/nightpour/works/yard';
import { WAKE } from '../src/sim/race';
import { nearby } from '../src/worlds/nightpour/works/nearby';
import { FURNACE, gate, mains, works } from '../src/worlds/nightpour/works/structures';
import { Body } from '../src/worlds/shared/body';
import type { Post } from '../src/worlds/shared/pillars';
import { Track, type TrackFrame } from '../src/track/track';
import { blocked, nearRoad, Parts, Triangles } from './geometry';

const track = new Track(nightpourFoundry); const yard = new Yard(); const STEP = 5;
let frames: TrackFrame[]; let built: Triangles; let posts: Post[];
beforeAll(() => {
  const n = Math.floor(track.length / STEP); frames = Array.from({ length: n }, (_, i) => track.frameAt((i / n) * track.length));
  const b = buildBodies(track, yard); posts = b.posts; built = new Triangles([b.arch, b.under, b.plant].map((q) => q.geometry()), nearRoad(frames));
}, 30000);

describe('Stahlwerk', () => {
  it('hält Türme, Leitung, Tore und Stützen von Gleitern und Kamera fern', () => {
    expect(built.count).toBeGreaterThan(20000);
    expect(blocked(track, frames, built, [0.3, 2, 4, 6], 2.5)).toEqual([]);
  });

  it('führt die Fahrbahn überall frei über die Schlacke, auch am Innenrand schräger Kurven', () => {
    const low = frames.flatMap((f, i) => [-1, 0, 1].map((k) => { const p = track.surface(f, (k * f.width) / 2, 0).pos; return [p.y - yard.height(p.x, p.z), i * STEP] as const; })).sort((a, b) => a[0] - b[0])[0]!;
    expect(low[0], `bei ${low[1]} m`).toBeGreaterThan(4);
  });

  it('stellt jeden Bau in den Boden, auch am Hang', () => {
    const open: string[] = []; let parts = 0;
    class Probe extends Body {
      override skin(...args: Parameters<Body['skin']>): this {
        const all = args[0].flat(); const low = Math.min(...all.map((p) => p.y)); const foot = all.filter((p) => p.y < low + 1.5).map((p) => p.y - yard.height(p.x, p.z)); parts++;
        if (Math.min(...foot) < 3 && Math.max(...foot) > 0) open.push(`${all[0]!.x.toFixed(0)},${all[0]!.z.toFixed(0)}: ${Math.max(...foot).toFixed(2)} m`);
        return super.skin(...args);
      }
    }
    const probe = new Probe(); works(probe, yard); nearby(probe, track, yard); expect(parts).toBeGreaterThan(300); expect(open).toEqual([]);
  });

  it('lässt nichts schweben und kein Rohr weit frei hängen', () => {
    const near = new Parts(yard); nearby(near, track, yard); expect(near.span()).toBeLessThan(80);
    const all = new Parts(yard); gate(all, track, yard); works(all, yard); mains(all, track, yard); nearby(all, track, yard); expect(all.floating()).toEqual([]);
  });

  it('stützt sie überall, und jede Stütze steht in der Schlacke', () => {
    for (const [x, z, , top] of posts) expect(top).toBeGreaterThan(yard.height(x, z));
    let gap = 0; let worst = 0; for (const f of frames) { gap = posts.some(([x, z]) => Math.hypot(f.pos.x - x, f.pos.z - z) < 14) ? 0 : gap + STEP; worst = Math.max(worst, gap); } expect(worst).toBeLessThan(260);
  });
});

describe('Aufglühen', () => {
  const at = (stage: number, since: number) => { const heat = cold(); kindle(heat, { stage, since }); return heat; };
  const heats = track.zones.filter((z) => z.kind === 'heat');

  it('ist fertig, wenn die Fahrbahn zu brennen beginnt, und zeigt genau, wo sie brennt', () => {
    expect(at(0, Infinity)).toEqual(cold());
    for (const stage of [1, 2]) for (const since of [WAKE, 30, Infinity]) {
      const { edge, sign, power } = at(stage, since); const burns = heats.find((z) => z.stage === stage)!;
      for (const x of [edge, sign]) expect(x).toBeCloseTo(burns.u0, 6);
      expect(power).toBe(1);
    }
  });

  it('kühlt weich ab, wenn man in der Aufstellung vom Zeitfahren zum Rennen wechselt', () => {
    const heat = at(2, Infinity); let edge = heat.edge; let most = 0;
    for (let i = 0; i < 60; i++) { kindle(heat, { stage: 0, since: Infinity }, 1 / 60); most = Math.max(most, heat.edge - edge); edge = heat.edge; }
    expect(most).toBeLessThan(0.12); expect(heat.edge).toBeGreaterThan(1.05); expect(heat.to).toBeLessThan(0.01);
    // Auch mitten im Aufglühen läuft die Welle dabei nicht noch einmal durchs Werk
    const lit = at(1, 1); kindle(lit, { stage: 0, since: Infinity }, 1 / 60); expect(lit.front).toBe(cold().front);
  });

  it('kommt der Reihe nach an: Schacht, Leitung, Tafel, Fahrbahn', () => {
    const { s0, s1 } = heats[0]!; const far = Math.max(...frames.filter((_, i) => i * STEP > s0 - 110 && i * STEP < s1).map((f) => Math.hypot(f.pos.x - FURNACE.x, f.pos.z - FURNACE.z)));
    for (const stage of [1, 2]) {
      const before = at(stage - 1, Infinity); const first = (of: (h: ReturnType<typeof cold>) => boolean): number => { let t = 0; while (!of(at(stage, t))) t += 0.01; return t; };
      const sign = first((h) => h.sign < before.sign - 1e-3); const road = first((h) => h.edge < before.edge - 1e-3);
      expect(sign).toBeGreaterThan(AWAKE.shaft); expect(road).toBeGreaterThan(sign);
      // Bis die Fahrbahn fertig ist, glüht auch das ferne Ende der Leitung
      expect(AWAKE.shaft + far / AWAKE.pipe + 0.45).toBeLessThan(first((h) => h.edge < heats.find((z) => z.stage === stage)!.u0 + 1e-3));
    }
  });
});
