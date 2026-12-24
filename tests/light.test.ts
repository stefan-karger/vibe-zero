import { describe, expect, it } from 'vitest';
import { GLOW, glowPart } from '../src/worlds/saltglass/city/glow';
import { addHolograms, LIGHT, lowest, openSky, round, sideGlow } from '../src/worlds/saltglass/city/light';
import type { Solid } from '../src/worlds/saltglass/city/solids';
import { saltglassBarrage } from '../src/worlds/saltglass/layout';
import { createSurfacePoint, Track } from '../src/track/track';

const track = new Track(saltglassBarrage); const L = track.length; const count = LIGHT.count;
const index = (s: number): number => Math.round((s / L) * count) % count;

describe('Licht am Gleiter', () => {
  it('kennt freien Himmel, Halbröhre und Überbauung', () => {
    const free = openSky(track, []); const jump = track.sAtT(27); const pipe = track.sAtT(60);
    expect(free[index(jump)]).toBe(1); expect(free[index(pipe)]).toBeLessThan(0.7);
    const f = track.frameAt((index(jump) / count) * L);
    const roof: Solid = { kind: 'bahn', owner: 1, x: f.pos.x, z: f.pos.z, rx: 1, rz: 0, hx: 60, hz: 60, y0: f.pos.y + 18, y1: f.pos.y + 22 };
    expect(openSky(track, [roof])[index(jump)]).toBeLessThan(0.2);
    // Ein Bogen lässt den Himmel frei, ein Bauwerk unter der Fahrbahn auch
    expect(openSky(track, [{ ...roof, kind: 'bogen' }])[index(jump)]).toBe(1);
    expect(openSky(track, [{ ...roof, y0: f.pos.y - 60, y1: f.pos.y - 20 }])[index(jump)]).toBe(1);
  });

  it('legt das Licht der linken Wand auf die linke Flanke', () => {
    const { columns, rows } = GLOW; const light = new Float32Array(columns * GLOW.boxes.length * 2 * rows * 3); const x = Math.floor(columns * 0.4); const part = glowPart(0, 0);
    light[((part.y + 3) * columns + x) * 3] = 5; const out = sideGlow(track, light); const n = Math.round(((x + 0.5) / part.width) * count);
    expect(out[n * 9]).toBeGreaterThan(0); expect(out[n * 9 + 3]).toBe(0); expect(out[n * 9 + 1]).toBe(0); expect(out.filter((v) => v > 0).length).toBe(2);
  });

  it('nimmt ein Hologramm rechts nur rechts und oben auf', () => {
    const n = 40; const f = track.frameAt((n / count) * L); const p = (h: number, a: number): number[] => track.surface(f, 50, h, createSurfacePoint()).pos.addScaledVector(f.tangent, a).toArray();
    const holo = { pos: [...p(10, -8), ...p(10, 8), ...p(26, 8)], index: [0, 1, 2], tint: Array.from({ length: 3 }, () => [0, 1, 1, 2]).flat() };
    const out = new Float32Array(count * 9); addHolograms(track, holo, out);
    expect(out[n * 9 + 4]).toBeGreaterThan(0.01); expect(out[n * 9 + 1]).toBe(0); expect(out[n * 9 + 7]).toBeGreaterThan(0); expect(out[n * 9 + 3]).toBe(0);
  });

  it('glättet über die Startlinie hinweg und lässt kurze Lücken weg', () => {
    const v = new Float32Array(count); v[0] = 1; const r = round(v, 1, 2);
    expect(r[1]).toBeCloseTo(r[count - 1]!, 6); expect(r.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 4);
    expect(Math.max(...lowest(v, 1))).toBe(0);
  });
});
