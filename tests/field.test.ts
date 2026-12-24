import { describe, expect, it } from 'vitest';
import { DRIVERS, LEVELS, STYLES, type LevelName } from '../src/game/drivers';
import { Field } from '../src/game/field';
import type { ShipFleet } from '../src/render/contracts';
import { createCourse } from '../src/sim/driver';
import { Nerves } from '../src/sim/nerves';
import { Race } from '../src/sim/race';
import { FIXED_DT, NEUTRAL_INPUT, ShipSim } from '../src/sim/ship-sim';
import { saltglassBarrage } from '../src/worlds/saltglass/layout';
import { Track } from '../src/track/track';
import { LIMELIGHT } from '../src/vehicles/limelight';
import { HANDLING } from '../src/vehicles/limelight/handling';

const track = new Track(saltglassBarrage);
const course = createCourse(track, HANDLING);
const fleet = { object: { visible: true }, set() {}, commit() {} } as unknown as ShipFleet;
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Ein ganzes Rennen der 19 Gegner unter sich. */
function run(level: LevelName, seed: number) {
  const field = new Field(track, course, fleet, LIMELIGHT, 19, seeded(seed));
  const race = new Race(track, [...field.ships, new ShipSim(track, HANDLING)]);
  field.join(race);
  race.lineUp(field.grid);
  field.reset(level);
  race.racers[19]!.out = true; // der Spieler fährt nicht mit
  race.start();
  const boosts = field.ships.map(() => 0);
  for (let t = 0; t < 200 && !race.racers.every((r) => r.finish || r.out); t += FIXED_DT) {
    if (race.phase === 'green') field.step(race);
    race.step(FIXED_DT);
    field.ships.forEach((s, i) => { if (!race.racers[i]!.finish) boosts[i]! += s.events.filter((e) => e.type === 'boost').length; });
  }
  return { race, boosts, times: race.order.filter((r) => r.finish).map((r) => r.finish) };
}

describe('Fahrer und Klassen', () => {
  it('kennt 19 verschiedene Fahrer und jeden Fahrstil mehrfach', () => {
    expect(new Set(DRIVERS.map((d) => d.name)).size).toBe(19);
    expect(new Set(DRIVERS.map((d) => d.number)).size).toBe(19);
    expect(DRIVERS.some((d) => d.number === 25)).toBe(false); // die fährt der Spieler
    for (const style of Object.keys(STYLES)) expect(DRIVERS.filter((d) => d.style === style).length).toBeGreaterThan(1);
  });

  it('lost jedes Mal eine andere Aufstellung aus, der Spieler steht immer hinten', () => {
    const field = new Field(track, course, fleet, LIMELIGHT, 19, seeded(3));
    const race = new Race(track, [...field.ships, new ShipSim(track, HANDLING)]);
    const grids = [1, 2, 3].map(() => { field.draw(); return [...field.grid]; });
    for (const grid of grids) {
      expect([...grid].sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i));
      expect(grid[19]).toBe(19);
    }
    expect(new Set(grids.map(String)).size).toBe(3);
    race.lineUp(field.grid);
    expect(race.order.map((r) => r.id)).toEqual(field.grid);
    const way = race.order.map((r) => r.sim.distance);
    expect(way).toEqual([...way].sort((a, b) => b - a));
  });

  it('trennt die drei Klassen deutlich, ohne das Feld zu zerreißen', { timeout: 60000 }, () => {
    const [easy, medium, hard] = (['easy', 'medium', 'hard'] as const).map((level) => run(level, 5));
    expect(easy!.times[0]! - medium!.times[0]!).toBeGreaterThan(5);
    expect(medium!.times[0]! - hard!.times[0]!).toBeGreaterThan(5);
    for (const r of [easy!, medium!, hard!]) {
      expect(r.times.length).toBeGreaterThanOrEqual(17);
      expect(r.times[9]! - r.times[0]!).toBeLessThan(12);
    }
    const sum = (r: { boosts: number[] }): number => r.boosts.reduce((a, b) => a + b, 0);
    expect(sum(hard!)).toBeGreaterThan(sum(medium!) * 1.3);
    expect(sum(medium!)).toBeGreaterThan(sum(easy!) * 1.3);
    expect(LEVELS.easy.top).toBeLessThan(LEVELS.hard.top);
  });
});

describe('Fehler', () => {
  it('kommen im Mittel so oft wie eingestellt, verändern nur die Eingaben und bleiben vor der Lücke aus', () => {
    const sim = new ShipSim(track, HANDLING);
    const nerves = new Nerves(sim, course, seeded(9));
    nerves.rate = 0.2;
    nerves.reset();
    sim.placeAt(2500, 0, 250);
    let odd = 0;
    for (let t = 0; t < 600; t += FIXED_DT) {
      const out = { ...NEUTRAL_INPUT, throttle: 1 };
      nerves.apply(out, FIXED_DT);
      if (out.steer || out.brake || out.boost) odd++;
    }
    expect(nerves.made).toBeGreaterThan(70);
    expect(nerves.made).toBeLessThan(140);
    expect(odd * FIXED_DT).toBeLessThan(120);

    const gap = track.zones.find((z) => z.kind === 'gap')!;
    sim.placeAt(gap.s0 - 200, 0, 250);
    nerves.reset();
    const out = { ...NEUTRAL_INPUT, throttle: 1 };
    for (let t = 0; t < 60; t += FIXED_DT) nerves.apply(out, FIXED_DT);
    expect(nerves.made).toBe(0);
  });
});
