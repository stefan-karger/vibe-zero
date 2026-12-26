import { describe, expect, it } from 'vitest';
import { DRIVERS, garage } from '../src/game/drivers';
import { Field } from '../src/game/field';
import type { ShipFleet } from '../src/render/contracts';
import { courseOf, Driver } from '../src/sim/driver';
import { LAPS, Race, WAKE } from '../src/sim/race';
import { FIXED_DT, HEAT, ICE, NEUTRAL_INPUT, ShipSim } from '../src/sim/ship-sim';
import { Track } from '../src/track/track';
import { HANDLING } from '../src/vehicles/limelight/handling';
import { VEHICLES } from '../src/vehicles';
import { moondogRidge } from '../src/worlds/moondog/layout';
import { nightpourFoundry } from '../src/worlds/nightpour/layout';

const ridge = new Track(moondogRidge);
const foundry = new Track(nightpourFoundry);
const ice = ridge.zones.find((z) => z.kind === 'ice')!;
const fleet = { object: { visible: true }, set() {}, commit() {} } as unknown as ShipFleet;
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const heats = foundry.zones.filter((z) => z.kind === 'heat');
const { s0, s1 } = heats[0]!;

/** Fährt allein von `from` bis hinter das Feld, auf dem einen oder dem anderen Weg. */
function pass(track: Track, handling: typeof HANDLING, from: number, to: number, other: boolean, { stage = 0, energy = 100, lean = true, limit = Infinity, boostAt = Infinity } = {}) {
  const course = courseOf(track, handling);
  const sim = new ShipSim(track, handling);
  sim.stage = stage;
  sim.placeAt(from, course.line.at(from) / (track.frameAt(from).width / 2), handling.maxSpeed);
  sim.energy = energy;
  const driver = new Driver(sim, course, { takes: () => other });
  driver.reset();
  driver.goal = driver.shift = 0;
  const input = { ...NEUTRAL_INPUT };
  const start = sim.distance;
  let walls = 0; let time = 0; let onIce = 0; let inHeat = 0; let top = 0;
  let boosted = false;
  for (; time < 60 && !sim.lost && sim.distance - start < to - from; time += FIXED_DT) {
    const { s } = sim.local;
    driver.options.speedLimit = s > ice.s0 && s < ice.s1 - 120 ? limit : Infinity;
    driver.read(input);
    input.boost = !boosted && s > boostAt;
    boosted ||= input.boost;
    if (!lean) input.leanLeft = input.leanRight = false;
    sim.step(input);
    walls += sim.events.filter((e) => e.type === 'wall').length;
    sim.events.length = 0;
    if (sim.icy) onIce += FIXED_DT;
    if (sim.hot) inHeat += FIXED_DT;
    top = Math.max(top, sim.speed);
  }
  return { time: time - (sim.distance - start - to + from) / sim.speed, walls, onIce, inHeat, top, spent: energy - sim.energy, lost: sim.lost };
}

describe('Blankeis', () => {
  it('liegt außen in der mittleren Kehre und beginnt schon auf der Geraden davor', () => {
    expect(ridge.curvatureAt(ice.s0).lateral).toBeCloseTo(0, 3);
    expect(ridge.curvatureAt((ice.s0 + ice.s1) / 2).lateral).toBeGreaterThan(1 / 400);
    expect([ice.u0, ice.u1]).toEqual([-1, 0]);
  });

  it('macht mit jedem Gleiter schneller, wer den Seitenschub nutzt, ohne Bandenberührung', () => {
    for (const { handling, name } of VEHICLES) {
      const [inside, outside] = [false, true].map((other) => pass(ridge, handling, 7700, 11300, other));
      expect(inside!.onIce, name).toBeLessThan(1); // auf der Geraden davor liegt auch die Ideallinie kurz auf dem Eis
      expect(outside!.onIce, name).toBeGreaterThan(2.5);
      expect(inside!.time - outside!.time, name).toBeGreaterThan(0.2);
      expect(inside!.time - outside!.time, name).toBeLessThan(0.32);
      expect(outside!.walls, name).toBe(0);
    }
  });

  it('trägt jeden hinaus, der ohne Seitenschub mit vollem Tempo kommt', () => {
    for (const { handling, name } of VEHICLES) expect(pass(ridge, handling, 7700, 11300, true, { lean: false }).walls, name).toBeGreaterThan(0);
  });

  it('lohnt sich ohne Seitenschub mit keinem Gleiter, auch wenn man rechtzeitig vom Gas geht', () => {
    for (const { handling, name } of VEHICLES) {
      // Beste Fahrt ohne Bandenberührung, mit welchem Tempo auch immer
      const [inside, outside] = [false, true].map((other) => Math.min(...[0.72, 0.76, 0.8, 0.84, 0.88, 0.92, 0.96, 1, 2].map((v) => {
        const p = pass(ridge, handling, 7700, 11300, other, { lean: false, limit: handling.maxSpeed * v });
        return p.walls ? Infinity : p.time;
      })));
      expect(inside, name).toBeLessThan(20);
      expect(outside! - inside!, name).toBeGreaterThan(0.3);
    }
  });

  it('bestraft nicht, wer kurz davor zündet', () => {
    for (const { handling, name } of VEHICLES) for (const before of [600, 200]) {
      const [inside, outside] = [false, true].map((other) => pass(ridge, handling, 7700, 11300, other, { boostAt: ice.s0 - before }));
      expect(outside!.walls, name).toBe(0);
      expect(inside!.time - outside!.time, name).toBeGreaterThan(0.05);
    }
  });

  it('hebt die Spitze, vervielfacht sich aber nicht mit Boost und Schubplatte', () => {
    const fastest = (setup: (sim: ShipSim) => void): number => {
      const sim = new ShipSim(ridge, HANDLING);
      sim.placeAt(ice.s0 + 5, -0.6, HANDLING.maxSpeed);
      let top = 0;
      for (let i = 0; i < 60; i++) { setup(sim); sim.step({ ...NEUTRAL_INPUT, throttle: 1 }); top = Math.max(top, sim.speed); }
      expect(sim.icy).toBe(true);
      return top / HANDLING.maxSpeed;
    };
    const [slide, boost] = [fastest(() => {}), fastest((sim) => { sim.boostLeft = 1; })];
    expect(slide).toBeGreaterThan(1.02);
    expect(slide).toBeLessThanOrEqual(ICE.top + 1e-6);
    expect(boost).toBeLessThanOrEqual(HANDLING.boostTopFactor + 1e-6);
  });
});

describe('Hitze', () => {
  it('reicht je Stufe weiter auf die Bahn: kalt, inneres Drittel, innere Hälfte', () => {
    const hot = (u: number): boolean[] => [0, 1, 2].map((stage) => foundry.zoneAt('heat', (s0 + s1) / 2, u, stage) !== undefined);
    expect(hot(0.9)).toEqual([false, true, true]);
    expect(hot(0.2)).toEqual([false, false, true]);
    expect(hot(-0.2)).toEqual([false, false, false]);
  });

  it('kostet innen Energie und außen Zeit, bei leerem Speicher innen mehr als außen', () => {
    for (const { handling, name } of VEHICLES) for (const stage of [1, 2]) {
      const drive = (other: boolean, energy = 100): ReturnType<typeof pass> => pass(foundry, handling, 2000, 5800, other, { stage, energy });
      const [inside, outside, empty] = [drive(false), drive(true), drive(false, 12)];
      expect(inside.spent, name).toBeGreaterThan(6.5);
      expect(inside.spent, name).toBeLessThan(8.5);
      expect(outside.inHeat, name).toBe(0);
      expect(outside.walls, name).toBe(0);
      const detour = outside.time - inside.time;
      expect(detour, name).toBeGreaterThan(stage === 1 ? 0.15 : 0.28);
      expect(detour, name).toBeLessThan(stage === 1 ? 0.28 : 0.42);
      expect(empty.time - inside.time, name).toBeGreaterThan(detour);
      expect(empty.lost, name).toBe(false);
    }
  });

  it('wirft allein niemanden aus dem Rennen', () => {
    const sim = new ShipSim(foundry, HANDLING);
    sim.stage = 2;
    sim.placeAt(s0 + 20, 0.5, 0);
    sim.energy = 5;
    for (let i = 0; i < 120 * 6; i++) sim.step(NEUTRAL_INPUT);
    expect(sim.hot).toBe(true);
    expect(sim.energy).toBe(HEAT.least);
    sim.energy = 0.4; // schon darunter: bleibt, wie es ist
    sim.step(NEUTRAL_INPUT);
    expect(sim.energy).toBeCloseTo(0.4, 9);
  });
});

describe('Wahl des Wegs', () => {
  /** Setzt einen Fahrer, der immer den anderen Weg will, bei `at` ab und liest, wohin er zielt. */
  const placed = (at: number, stage: number) => {
    const sim = new ShipSim(foundry, HANDLING);
    sim.stage = stage;
    sim.placeAt(at, 0, HANDLING.maxSpeed);
    let asked = 0;
    const driver = new Driver(sim, courseOf(foundry, HANDLING), { takes: () => { asked++; return true; } });
    driver.reset();
    return { sim, driver, read: () => { driver.read({ ...NEUTRAL_INPUT }); return driver.path(sim.local.s); }, asked: () => asked };
  };

  it('fällt einmal, solange beide Wege noch dieselbe Linie sind', () => {
    const { read, driver, asked } = placed(s0 - 890, 1);
    for (let i = 0; i < 10; i++) read();
    expect(driver.aside).toBe(true);
    expect(asked()).toBe(1);
  });

  it('kommt nicht mittendrin, sonst spränge die Spur', () => {
    for (const at of [s0 - 150, s0 + 300, s1 - 50, s1 + 300]) {
      const { sim, driver, read, asked } = placed(at, 0);
      const before = read();
      sim.stage = 1; // wer hinterherfährt, bekommt den Wechsel auch mal am Ende des Felds
      expect(read()).toBeCloseTo(before, 6);
      expect([driver.aside, asked()]).toEqual([false, 0]);
    }
  });
});

describe('Die Gegner vor der Hitze', () => {
  /** Einer nach dem anderen kommt mit derselben Energie vor der Hitze an, dicht hinter den anderen oder allein. Fahrstile derer, die außen herum wollen. */
  const outside = (energy: number, alone: boolean): string[] => {
    const field = new Field(foundry, garage(19), fleet, seeded(5));
    field.reset('hard');
    const all = (field as unknown as { all: { pilot: Driver; sim: ShipSim }[] }).all;
    const away = (sim: ShipSim): void => sim.placeAt(s0 - 3000, 0, 260);
    for (const { sim } of all) away(sim);
    return DRIVERS.filter((_, i) => {
      const { sim, pilot } = all[i]!;
      sim.stage = 1;
      sim.energy = energy;
      sim.placeAt(s0 - 890 - i * 0.5, 0, 260);
      pilot.read({ ...NEUTRAL_INPUT });
      if (alone) away(sim);
      return pilot.aside;
    }).map((d) => d.style);
  };

  it('zählt die Energie: voll fährt allein keiner außen, fast leer jeder, dazwischen sparen nur die Vorsichtigen', () => {
    expect(outside(100, true)).toEqual([]);
    expect(outside(18, true)).toHaveLength(19);
    const some = new Set(outside(45, true));
    expect(some.has('calm')).toBe(true);
    expect(some.has('push') || some.has('wild')).toBe(false);
  });

  it('lässt innen niemanden leer laufen, auch keinen, der ohne Pause zündet', () => {
    for (const energy of [25, 33, 45]) {
      const sim = new ShipSim(foundry, HANDLING);
      sim.stage = 1;
      sim.placeAt(s0 - 890, 0, HANDLING.maxSpeed);
      sim.energy = energy;
      const driver = new Driver(sim, courseOf(foundry, HANDLING), { boost: true, takes: () => false });
      driver.reset();
      const input = { ...NEUTRAL_INPUT };
      for (let i = 0; i < 120 * 20 && sim.local.s < s1; i++) {
        sim.step(driver.read(input));
        if (sim.hot) expect(sim.energy, `${energy}`).toBeGreaterThan(HEAT.low);
      }
      expect(sim.local.s).toBeGreaterThan(s1);
    }
  });

  it('teilt sich ein dichtes Feld auf beide Wege auf', () => {
    for (const energy of [100, 35]) {
      const n = outside(energy, false).length;
      expect(n).toBeGreaterThan(5);
      expect(n).toBeLessThan(14);
    }
  });
});

describe('Stufen des Rennens', () => {
  const field = (): { race: Race; ships: ShipSim[] } => {
    const ships = Array.from({ length: 4 }, () => new ShipSim(foundry, HANDLING));
    const race = new Race(foundry, ships);
    race.start();
    while (race.phase !== 'green') race.step(FIXED_DT);
    return { race, ships };
  };

  /** Lässt die Zeit laufen, bis die Änderung auch für die Gleiter gilt. */
  const wake = (race: InstanceType<typeof Race>): void => { while (race.since < WAKE + FIXED_DT) race.step(FIXED_DT); };

  it('steigen, wenn der Führende eine neue Runde beginnt, und fallen nie zurück', () => {
    const { race, ships } = field();
    expect(race.stage).toBe(0);
    ships[2]!.lap = 2;
    ships[2]!.nudge(700, 0);
    race.step(FIXED_DT);
    expect([race.stage, race.since]).toEqual([1, 0]);
    expect(ships.map((s) => s.stage)).toEqual([0, 0, 0, 0]);
    wake(race);
    expect(ships.map((s) => s.stage)).toEqual([1, 1, 1, 1]);
    const { since } = race;
    // Fällt der Führende aus, bleibt die Strecke, wie sie ist
    ships[2]!.lost = true;
    ships[2]!.energy = 0;
    race.step(FIXED_DT);
    race.step(FIXED_DT);
    expect(race.stage).toBe(1);
    expect(race.since).toBeCloseTo(since + 2 * FIXED_DT, 6);
  });

  it('ändern nichts für den, der gerade in der Kurve ist oder auf sie zufährt', () => {
    const { race, ships } = field();
    ships[0]!.placeAt(s0 + 300, 0.5, 270);
    ships[1]!.placeAt(s0 - 500, 0.5, 270);
    ships[2]!.lap = 2;
    ships[2]!.nudge(5000, 0);
    race.step(FIXED_DT);
    wake(race);
    expect(ships.map((s) => s.stage)).toEqual([0, 0, 1, 1]);
    ships[0]!.placeAt(s1 + 50, 0, 270);
    race.step(FIXED_DT);
    expect(ships[0]!.stage).toBe(1);
  });

  it.each(VEHICLES.map((v) => [v.name, v] as const))('erreichen den Führenden im %s rechtzeitig, auch wenn er mit Boost über die Linie kommt', (_, { handling }) => {
    const sim = new ShipSim(foundry, handling); const race = new Race(foundry, [sim]); const pilot = new Driver(sim, courseOf(foundry, handling)); const input = { ...NEUTRAL_INPUT };
    race.start();
    while (race.phase !== 'green') race.step(FIXED_DT);
    sim.placeAt(0, 0, handling.maxSpeed * 1.15);
    sim.lap = 2;
    while (sim.stage < 1 && race.since < 20 || race.stage < 1) { pilot.read(input); input.boost = true; sim.step(input); race.step(FIXED_DT); }
    expect(race.since).toBeLessThan(WAKE + 2 * FIXED_DT);
    expect(s0 - sim.local.s).toBeGreaterThan(1200);
  });

  it('gelten im Zeitfahren von Anfang an wie in der letzten Runde, damit jede Zeit unter gleichen Bedingungen entsteht', () => {
    const sim = new ShipSim(foundry, HANDLING);
    const race = new Race(foundry, [sim], 1);
    race.lineUp([0], 1);
    expect([race.stage, sim.stage, race.since]).toEqual([LAPS - 1, LAPS - 1, Infinity]);
    race.lineUp([0], LAPS);
    expect([race.stage, sim.stage]).toEqual([0, 0]);
  });
});
