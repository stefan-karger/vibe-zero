import { beforeAll, describe, expect, it } from 'vitest';
import { buildBodies } from '../src/worlds/nightpour/environment';
import { nightpourFoundry } from '../src/worlds/nightpour/layout';
import { Yard } from '../src/worlds/nightpour/works/yard';
import { works } from '../src/worlds/nightpour/works/structures';
import { Body } from '../src/worlds/shared/body';
import type { Post } from '../src/worlds/shared/pillars';
import { Track, type TrackFrame } from '../src/track/track';
import { blocked, nearRoad, Triangles } from './geometry';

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
    works(new Probe(), yard); expect(parts).toBeGreaterThan(300); expect(open).toEqual([]);
  });

  it('stützt sie überall, und jede Stütze steht in der Schlacke', () => {
    for (const [x, z, , top] of posts) expect(top).toBeGreaterThan(yard.height(x, z));
    let gap = 0; let worst = 0; for (const f of frames) { gap = posts.some(([x, z]) => Math.hypot(f.pos.x - x, f.pos.z - z) < 14) ? 0 : gap + STEP; worst = Math.max(worst, gap); } expect(worst).toBeLessThan(260);
  });
});
