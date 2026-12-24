import { describe, expect, it } from 'vitest';
import { createCourse, Driver, type DriverOptions } from '../src/sim/driver';
import { FIXED_DT, NEUTRAL_INPUT, ShipSim } from '../src/sim/ship-sim';
import { saltglassBarrage } from '../src/worlds/saltglass/layout';
import { Track } from '../src/track/track';
import { HANDLING } from '../src/vehicles/limelight/handling';

const track = new Track(saltglassBarrage);
const course = createCourse(track, HANDLING);

function drive(laps: number, options: DriverOptions) {
  const sim = new ShipSim(track, HANDLING);
  const driver = new Driver(sim, course, options);
  const input = { ...NEUTRAL_INPUT };
  const out = { times: [] as number[], walls: 0, boosts: 0, plates: 0, least: 100, lost: false, swings: 0 };
  let before = 0;
  for (let t = 0; t < laps * 60 && out.times.length < laps && !sim.lost; t += FIXED_DT) {
    sim.step(driver.read(input));
    out.least = Math.min(out.least, sim.energy);
    // Hin und her am Lenkrad: Vorzeichenwechsel bei deutlichem Einschlag
    if (Math.abs(sim.steer) > 0.15 && Math.sign(sim.steer) !== before) { before = Math.sign(sim.steer); out.swings++; }
    for (const e of sim.events) {
      if (e.type === 'lap') out.times.push(e.time);
      if (e.type === 'wall') out.walls++;
      if (e.type === 'boost') out.boosts++;
      if (e.type === 'dash') out.plates++;
    }
    sim.events.length = 0;
  }
  out.lost = sim.lost;
  return out;
}

describe('Ideallinie', () => {
  it('bleibt überall mit Abstand zwischen den Banden', () => {
    for (const line of [course.line, course.charge]) {
      for (let s = 0; s < track.length; s += 7) expect(Math.abs(line.at(s))).toBeLessThan(track.frameAt(s).width / 2 - HANDLING.halfWidth - 2);
    }
  });

  it('führt über jede Schubplatte und auf Wunsch über die Ladestreifen', () => {
    const over = (u: number, s: number, kind: 'dash' | 'recharge') => track.zoneAt(kind, s, u / (track.frameAt(s).width / 2)) !== undefined;
    for (const z of track.zones) {
      const s = (z.s0 + z.s1) / 2;
      if (z.kind === 'dash') expect(over(course.line.at(s), s, 'dash')).toBe(true);
      if (z.kind === 'recharge') expect(over(course.charge.at(s), s, 'recharge')).toBe(true);
    }
  });
});

describe('Fahrer', () => {
  it('fährt fünf Runden schnell, ohne Berührung und mit Energiereserve', () => {
    const r = drive(5, { boost: true });
    expect(r.times).toHaveLength(5);
    expect(Math.max(...r.times.slice(1))).toBeLessThan(37);
    expect(r.walls).toBe(0);
    expect(r.plates).toBe(35);
    expect(r.boosts).toBeGreaterThan(20);
    expect(r.least).toBeGreaterThan(8);
  });

  it('lenkt ruhig', () => {
    expect(drive(2, { boost: true }).swings / 2).toBeLessThan(40);
  });

  it('kommt mit jedem Tempolimit und versetzter Spur durch', () => {
    for (const part of [0.82, 0.9, 0.98]) {
      for (const offset of [-5, 0, 5]) {
        const r = drive(2, { speedLimit: HANDLING.maxSpeed * part, offset });
        expect(r.lost).toBe(false);
        expect(r.times).toHaveLength(2);
        expect(r.walls).toBeLessThanOrEqual(2);
      }
    }
  });

  it('behält die verlangte Reserve', () => {
    expect(drive(2, { boost: true, reserve: 50 }).least).toBeGreaterThan(48);
  });
});
