import { describe, expect, it } from 'vitest';
import { Autopilot } from '../src/sim/autopilot';
import { CRUISE, LAUNCH, Race } from '../src/sim/race';
import { FIXED_DT, NEUTRAL_INPUT, ShipSim } from '../src/sim/ship-sim';
import { saltglassBarrage } from '../src/worlds/saltglass/layout';
import { Track } from '../src/track/track';
import { HANDLING } from '../src/vehicles/limelight/handling';

const track = new Track(saltglassBarrage);

function field(count: number, limits: (i: number) => number, laps = 3) {
  const cars = Array.from({ length: count }, (_, i) => {
    const sim = new ShipSim(track, HANDLING);
    return { sim, pilot: new Autopilot(sim, { speedLimit: limits(i), lane: ((i % 5) - 2) * 0.2 }), input: { ...NEUTRAL_INPUT } };
  });
  const race = new Race(track, cars.map((c) => c.sim), laps);
  const tick = () => {
    if (race.phase === 'green') for (const c of cars) { c.sim.step(c.pilot.read(c.input)); c.sim.events.length = 0; }
    race.step(FIXED_DT);
  };
  const run = (seconds: number) => { for (let i = 0; i < Math.round(seconds / FIXED_DT); i++) tick(); };
  return { cars, race, tick, run };
}

describe('Rennen', () => {
  it('stellt alle ohne Überschneidung hinter der Linie auf', () => {
    const { race } = field(20, () => 278);
    for (const a of race.racers) {
      expect(a.sim.distance).toBeLessThan(-10);
      expect(track.zoneAt('gap', a.sim.local.s)).toBeUndefined();
      for (const b of race.racers) if (a !== b) expect(a.sim.pos.distanceTo(b.sim.pos)).toBeGreaterThan(9);
    }
  });

  it('gibt erst nach drei Lampen frei, vorher bewegt sich niemand', () => {
    const { race, tick, run } = field(4, () => 278);
    run(1);
    expect(race.phase).toBe('grid');
    race.start();
    const seen: number[] = [];
    let ticks = 0;
    while (race.phase !== 'green') {
      if (seen.at(-1) !== race.lamps) seen.push(race.lamps);
      expect(race.racers.every((r) => r.sim.speed === 0)).toBe(true);
      tick();
      ticks++;
    }
    expect(seen).toEqual([1, 2, 3]);
    expect(ticks * FIXED_DT).toBeGreaterThan(2.5);
    expect(ticks * FIXED_DT).toBeLessThan(4);
    expect(race.clock).toBe(0);
    run(1);
    expect(race.racers.every((r) => r.sim.speed > 50)).toBe(true);
  });

  it('platziert nach Weg, im Ziel nach Zeit, und misst genauer als ein Tick', () => {
    const { race, cars, run } = field(6, (i) => 200 + i * 12, 1);
    race.start();
    run(20);
    const way = race.order.map((r) => r.sim.distance);
    expect(way).toEqual([...way].sort((a, b) => b - a));
    run(50);
    expect(race.racers.every((r) => r.finish > 0)).toBe(true);
    expect(race.order.map((r) => r.id)).toEqual([5, 4, 3, 2, 1, 0]);
    const times = race.order.map((r) => r.finish);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(race.order.map((r) => r.place)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(times.some((t) => Math.abs(t / FIXED_DT - Math.round(t / FIXED_DT)) > 0.01)).toBe(true);
    // Der Zieleinlauf bleibt, auch wenn jemand danach stehen bleibt
    cars[5]!.pilot.options.speedLimit = 0;
    run(10);
    expect(race.order[0]!.id).toBe(5);
  });

  it('setzt Gestürzte hinter der Lücke zurück, mit Zeitverlust, Energieabzug und Schonzeit', () => {
    const { race, tick } = field(3, (i) => (i === 2 ? 150 : 278)); // die Mitte trifft keine Schubplatte
    race.start();
    const gap = track.zones.find((z) => z.kind === 'gap')!;
    const slow = race.racers[2]!;
    let left = 60 / FIXED_DT;
    while (!slow.sim.lost && left-- > 0) tick();
    const lostAt = race.clock;
    const lapAt = slow.sim.lapTime;
    while (slow.sim.lost && left-- > 0) tick();
    expect(left).toBeGreaterThan(0);
    expect(race.clock - lostAt).toBeGreaterThan(1);
    expect(slow.sim.lapTime - lapAt).toBeCloseTo(race.clock - lostAt, 1); // die Pause zählt zur Rundenzeit
    expect(slow.safe).toBeGreaterThan(1);
    expect(slow.sim.distance).toBeGreaterThan(gap.s1);
    expect(slow.sim.distance).toBeLessThan(gap.s1 + 500);
    // 20 Punkte Abzug, dazu höchstens ein paar für Berührungen im Pulk
    expect(slow.sim.energy).toBeLessThanOrEqual(80);
    expect(slow.sim.energy).toBeGreaterThan(70);
    expect(slow.out).toBe(false);
    expect(slow.sim.lap).toBe(1);
    expect(slow.place).toBe(3);
  });

  it('wer ohne Energie ist, scheidet aus und liegt hinten', () => {
    const { race, run } = field(3, () => 278);
    race.start();
    run(8);
    race.order[0]!.sim['damage'](1000);
    const gone = race.order[0]!;
    run(4);
    expect(gone.out).toBe(true);
    expect(gone.place).toBe(3);
    expect(gone.sim.lost).toBe(true);
  });

  it('setzt nach einem Sturz nur beim Sprung dahinter wieder ein, sonst an Ort und Stelle', () => {
    const gap = track.zones.find((z) => z.kind === 'gap')!;
    const back = (s: number): number => {
      const sim = new ShipSim(track, HANDLING); const race = new Race(track, [sim]);
      race.start(); while (race.phase !== 'green') race.step(FIXED_DT);
      sim.placeAt(s, 0, 200); sim['lose']('fall');
      for (let t = 0; t < 2 && sim.lost; t += FIXED_DT) race.step(FIXED_DT);
      expect(sim.lost).toBe(false);
      return track.delta(gap.s1, sim.local.s);
    };
    expect(back(gap.s0 + 10)).toBeCloseTo(40, 0);
    expect(back(gap.s0 - 60)).toBeCloseTo(40, 0);
    expect(back(gap.s1 + 20)).toBeCloseTo(40, 0);
    expect(back(gap.s1 + 200)).toBeCloseTo(200, 0);
    expect(back(gap.s1 - 600)).toBeCloseTo(-600, 0);
    expect(back(gap.s1 + 3000)).toBeCloseTo(3000, 0);
    expect(back(gap.s1 - 3000)).toBeCloseTo(-3000, 0);
  });

  it('nimmt bei zwei Sprüngen kurz hintereinander den, der verfehlt wurde', () => {
    const gaps = [[1000, 1100], [1300, 1400]].map(([s0, s1]) => ({ kind: 'gap', s0, s1, u0: -1, u1: 1 }));
    const twice = new Proxy(track, { get: (t, k) => (k === 'zones' ? gaps : typeof t[k as keyof Track] === 'function' ? (t[k as keyof Track] as Function).bind(t) : t[k as keyof Track]) });
    for (const [lost, back] of [[1050, 1140], [1120, 1140], [1155, 1440], [1350, 1440]] as const) {
      const sim = new ShipSim(track, HANDLING); const race = new Race(twice, [sim]);
      race.start(); while (race.phase !== 'green') race.step(FIXED_DT);
      sim.placeAt(lost, 0, 200); sim['lose']('fall');
      for (let t = 0; t < 2 && sim.lost; t += FIXED_DT) race.step(FIXED_DT);
      expect(sim.local.s).toBeCloseTo(back, 0);
    }
  });

  it('nach dem Ziel fahren alle weiter, ohne in die Lücke zu fallen', () => {
    for (const lane of [-0.3, 0, 0.3]) {
      const sim = new ShipSim(track, HANDLING);
      sim.placeAt(track.length - 20, lane, sim.params.maxSpeed);
      const pilot = new Autopilot(sim, { speedLimit: CRUISE, lane });
      const input = { ...NEUTRAL_INPUT };
      for (let i = 0; i < 60 / FIXED_DT; i++) sim.step(pilot.read(input));
      expect(sim.lost).toBe(false);
      expect(sim.distance).toBeGreaterThan(track.length);
    }
  });

  describe('Raketenstart', () => {
    /** Einer drückt `at` Sekunden vor oder nach Grün auf den Boost, der andere nicht. */
    const start = (at: number, seconds = 2, count = 2) => {
      const { race, cars, tick } = field(count, () => 278);
      const [me, other] = race.racers as [typeof race.racers[0], typeof race.racers[0]];
      race.start();
      let said: string | null = null;
      while (race.clock < seconds) {
        if (said === null && race.clock >= at - 1e-9) said = race.ignite(me);
        tick();
      }
      expect(cars.length).toBe(count);
      return { said, me, other };
    };

    it('dicht an Grün ist der Boost geschenkt', () => {
      for (const at of [-LAUNCH.before + 0.02, 0, LAUNCH.after - 0.02]) {
        const { said, me, other } = start(at);
        expect([said, me.launch]).toEqual(['rocket', 'rocket']);
        expect(me.sim.distance).toBeGreaterThan(other.sim.distance + 60);
        expect(me.sim.energy).toBeGreaterThan(95);
      }
    });

    it('zu früh säuft der Motor ab: erst kein Schub und kein Boost, dann fährt er wie alle', () => {
      const { said, me, other } = start(-0.7, 3);
      expect(said).toBe('early');
      expect(other.sim.speed - me.sim.speed).toBeGreaterThan(10);
      expect(me.sim.speed).toBeGreaterThan(80);
      const still = start(-0.7, LAUNCH.choke - 0.1).me.sim;
      expect(still.speed).toBeLessThan(0.1);
      still.step({ ...NEUTRAL_INPUT, throttle: 1, boost: true });
      expect([still.boosting, still.energy]).toEqual([false, 100]);
    });

    it('nur der erste Druck zählt, zu spät ist es ein gewöhnlicher Boost, und im Zeitfahren gibt es das nicht', () => {
      const { race, tick } = field(2, () => 278);
      expect(race.ignite(race.racers[0]!)).toBe(''); // noch läuft die Ampel nicht
      race.start(); tick();
      expect(race.ignite(race.racers[0]!)).toBe(''); // zweimal auf „Start“ getippt
      while (race.lamps < 3) tick();
      expect([race.ignite(race.racers[0]!), race.ignite(race.racers[0]!)]).toEqual(['early', '']);
      expect(start(LAUNCH.after + 0.05).said).toBe('');
      const alone = field(1, () => 278).race;
      alone.start(); alone.clock = 0;
      expect(alone.ignite(alone.racers[0]!)).toBe('');
      race.lineUp();
      expect(race.racers[0]!.launch).toBe('');
    });
  });

  it('beginnt nach dem Aufstellen wieder von vorn', () => {
    const { race, run } = field(3, () => 278, 1);
    race.start();
    run(60);
    race.lineUp();
    expect(race.phase).toBe('grid');
    expect(race.lamps).toBe(0);
    for (const r of race.racers) expect([r.finish, r.place, r.sim.speed, r.sim.energy, r.out]).toEqual([0, r.id + 1, 0, 100, false]);
  });
});
