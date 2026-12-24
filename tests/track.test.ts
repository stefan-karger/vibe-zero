import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { saltglassBarrage } from '../src/worlds/saltglass/layout';
import { mirageMeridian } from '../src/worlds/mirage/layout';
import { createFrame, Track, type TrackLocal } from '../src/track/track';

const TRACKS = [
  { track: new Track(saltglassBarrage), apart: 60 },
  // Ein- und Ausfahrt des Loopings liegen nebeneinander
  { track: new Track(mirageMeridian), apart: 54 },
];

describe.each(TRACKS)('Strecke $track.name', ({ track, apart }) => {
  it('ist geschlossen, auch in Lage und Rollwinkel', () => {
    const a = track.frameAt(track.length - 0.01);
    const b = track.frameAt(0.01);
    expect(a.pos.distanceTo(b.pos)).toBeLessThan(0.05);
    expect(a.up.dot(b.up)).toBeGreaterThan(0.9999);
    expect(a.tangent.dot(b.tangent)).toBeGreaterThan(0.9999);
  });

  it('hat überall orthonormale Rahmen und fahrbare Radien', () => {
    for (let s = 0; s < track.length; s += 17) {
      const f = track.frameAt(s);
      expect(Math.abs(f.tangent.dot(f.up))).toBeLessThan(1e-9);
      expect(f.up.length()).toBeCloseTo(1, 9);
      expect(Math.abs(track.curvatureAt(s).lateral)).toBeLessThan(1 / 250);
      expect(f.pos.y).toBeGreaterThan(10);
    }
  });

  it('locate() ist die Umkehrung von surface(), auch in Halbröhre, Röhre und Looping', () => {
    const out: TrackLocal = { s: 0, u: 0, h: 0, frame: createFrame() };
    for (let s = 5; s < track.length; s += 97) {
      const f = track.frameAt(s);
      for (const k of [-0.9, -0.3, 0, 0.5, 0.95]) {
        const u = (k * f.width) / 2;
        const p = track.surface(f, u, 1.5).pos.clone();
        track.locate(p.add(new Vector3(0, 0, 0)), s - 4, out);
        expect(Math.abs(track.delta(out.s, s))).toBeLessThan(0.02);
        expect(out.u).toBeCloseTo(u, 1);
        expect(out.h).toBeCloseTo(1.5, 1);
      }
    }
  });

  it('kreuzt sich nur mit genug Abstand', () => {
    const pts: { s: number; p: Vector3 }[] = [];
    for (let s = 0; s < track.length; s += 25) pts.push({ s, p: track.frameAt(s).pos.clone() });
    let min = Infinity;
    for (const a of pts) for (const b of pts) {
      if (Math.abs(track.delta(a.s, b.s)) > 300) min = Math.min(min, a.p.distanceTo(b.p));
    }
    expect(min).toBeGreaterThan(apart);
  });
});

describe('Ladestreifen', () => {
  it('liegen auf jeder Strecke immer auf beiden Seiten, damit im Gedränge eine frei bleibt', () => {
    for (const layout of [saltglassBarrage, mirageMeridian]) {
      const strips = new Track(layout).zones.filter((z) => z.kind === 'recharge');
      expect(strips.length).toBeGreaterThanOrEqual(4);
      for (const z of strips) expect(strips.some((o) => o.s0 === z.s0 && o.s1 === z.s1 && o.u0 === -z.u1 && o.u1 === -z.u0), `${layout.name} s=${z.s0.toFixed(0)}`).toBe(true);
    }
  });
});
