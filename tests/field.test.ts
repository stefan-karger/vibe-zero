import { describe, expect, it } from 'vitest';
import { DRIVERS, garage, LEVELS, STYLES, type LevelName } from '../src/game/drivers';
import { Field } from '../src/game/field';
import type { ShipFleet } from '../src/render/contracts';
import type { Sparks } from '../src/render/effects';
import { createCourse } from '../src/sim/driver';
import { Nerves } from '../src/sim/nerves';
import { Race } from '../src/sim/race';
import { FIXED_DT, NEUTRAL_INPUT, ShipSim } from '../src/sim/ship-sim';
import { saltglassBarrage } from '../src/worlds/saltglass/layout';
import { Track } from '../src/track/track';
import { HANDLING } from '../src/vehicles/limelight/handling';

const track = new Track(saltglassBarrage);
const course = createCourse(track, HANDLING);
const fleet = { object: { visible: true }, set() {}, commit() {} } as unknown as ShipFleet;
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Ein ganzes Rennen der 19 Gegner unter sich. */
function run(level: LevelName, seed: number) {
  const field = new Field(track, garage(19), fleet, seeded(seed));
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
    const field = new Field(track, garage(19), fleet, seeded(3));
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

describe('Start der Gegner', () => {
  /** Wie oft in vielen Rennen wer den Raketenstart schafft und wer zu früh drückt. */
  const starts = (level: LevelName) => {
    const field = new Field(track, garage(19), fleet, seeded(21));
    const race = new Race(track, [...field.ships, new ShipSim(track, HANDLING)]);
    field.join(race);
    const count = { rocket: DRIVERS.map(() => 0), early: DRIVERS.map(() => 0) };
    for (let i = 0; i < 200; i++) {
      race.lineUp(field.grid);
      field.reset(level);
      DRIVERS.forEach((_, d) => { const { launch } = race.racers[d]!; if (launch) count[launch][d]!++; });
      expect(race.racers[19]!.launch).toBe('');
    }
    return count;
  };
  const sum = (list: number[]): number => list.reduce((a, b) => a + b, 0) / 200;

  it('je schwerer die Klasse und je schneller der Fahrer, desto öfter gelingt der Raketenstart', () => {
    const [easy, medium, hard] = (['easy', 'medium', 'hard'] as const).map(starts);
    expect(sum(easy!.rocket)).toBeLessThan(2.5);
    expect(sum(medium!.rocket)).toBeGreaterThan(sum(easy!.rocket) * 2);
    expect(sum(hard!.rocket)).toBeGreaterThan(sum(medium!.rocket) * 1.6);
    const by = (name: string): number => hard!.rocket[DRIVERS.findIndex((d) => d.name === name)]!;
    expect(by('Vesper')).toBeGreaterThan(by('Wren'));
    expect(by('Wren')).toBeGreaterThan(by('Bodo'));
  });

  it('nur wer wild fährt oder drängelt, drückt manchmal zu früh', () => {
    const { early } = starts('medium');
    DRIVERS.forEach(({ style }, i) => { if (STYLES[style].early) expect(early[i]).toBeGreaterThan(2); else expect(early[i]).toBe(0); });
  });
});

describe('Warnung am Gegner', () => {
  /** Ein Feld, das mitschreibt, wie hell die Warnung von Nummer 0 leuchtet. */
  const watch = () => {
    let glow = 0; let sparks = 0;
    const seen = { object: { visible: true }, set: (i: number, _m: unknown, _p: number, harm: number) => { if (!i) glow = harm; }, commit() {} } as unknown as ShipFleet;
    const field = new Field(track, garage(19), seen, seeded(7));
    const race = new Race(track, [...field.ships, new ShipSim(track, HANDLING)]);
    field.join(race); race.lineUp(field.grid); field.reset('medium'); race.start();
    const shower = { emit: () => { sparks++; } } as unknown as Sparks;
    const at = (energy: number, frames = 1, from = field.ships[0]!.pos) => {
      field.ships[0]!.energy = energy; sparks = 0; const glows: number[] = [];
      for (let i = 0; i < frames; i++) { field.place(race, 1, 1 / 60, 0); field.spray(shower, from, 1 / 60); glows.push(glow); }
      return { glows, sparks };
    };
    return { field, at };
  };

  it('beginnt unter 10 Prozent, endet erst über 13 und flackert dazwischen nicht', () => {
    const { at } = watch();
    expect(at(100).glows).toEqual([0]);
    expect(at(11).glows).toEqual([0]);
    expect(at(9).glows).toEqual([1]); // sofort in voller Helligkeit
    expect(at(11).glows[0]).toBeGreaterThan(0);
    expect(at(14).glows).toEqual([0]);
    expect(at(11).glows).toEqual([0]);
  });

  it('pulst, ohne ganz auszugehen, und sprüht dabei Funken', () => {
    const { field, at } = watch();
    const { glows, sparks } = at(9, 60);
    expect(Math.min(...glows)).toBeGreaterThan(0.3);
    expect(Math.max(...glows)).toBeGreaterThan(0.95);
    expect(sparks).toBeGreaterThan(10);
    expect(sparks).toBeLessThan(25);
    expect(at(9, 60, field.ships[0]!.pos.clone().addScalar(200)).sparks).toBe(0);
    expect(at(60, 60).sparks).toBe(0);
  });

  it('ist nach einem Neustart mitten in der Warnung wieder aus', () => {
    const { field, at } = watch();
    expect(at(9).glows).toEqual([1]);
    field.reset('medium');
    expect(at(11).glows).toEqual([0]); // unter der Schwelle fürs Ausgehen, aber er hat nie angefangen
  });

  it('erlischt, wenn er platzt oder gerade lädt', () => {
    const { field, at } = watch();
    field.ships[0]!.recharging = true;
    expect(at(9).glows).toEqual([0]);
    field.ships[0]!.recharging = false;
    expect(at(9).glows[0]).toBeGreaterThan(0);
    field.ships[0]!.lost = true;
    expect(at(0).glows).toEqual([0]);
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
