import { describe, expect, it } from 'vitest';
import { Field } from '../src/game/field';
import type { ShipFleet } from '../src/render/contracts';
import { createCourse, Driver } from '../src/sim/driver';
import { Race } from '../src/sim/race';
import { FIXED_DT, NEUTRAL_INPUT, ShipSim, type ShipInput } from '../src/sim/ship-sim';
import { Lookout } from '../src/sim/traffic';
import { saltglassBarrage } from '../src/worlds/saltglass/layout';
import { Track } from '../src/track/track';
import { LIMELIGHT } from '../src/vehicles/limelight';
import { HANDLING } from '../src/vehicles/limelight/handling';

const track = new Track(saltglassBarrage);
const course = createCourse(track, HANDLING);
/** Hier beginnen 480 m Gerade ohne Zonen. */
const STRAIGHT = 3150;

/** Zwei Gleiter auf freier Strecke, außerhalb des Startfelds. */
function pair(a: { s: number; u: number; v: number }, b: { s: number; u: number; v: number }) {
  const ships = [a, b].map(() => new ShipSim(track, HANDLING));
  const race = new Race(track, ships);
  race.phase = 'green';
  [a, b].forEach((p, i) => ships[i]!.placeAt(p.s, p.u / (ships[i]!.local.frame.width / 2), p.v));
  const step = (seconds: number, inputs: ShipInput[], each: () => void = () => {}) => {
    for (let t = 0; t < seconds; t += FIXED_DT) {
      ships.forEach((s, i) => { s.events.length = 0; s.step(inputs[i]!); });
      race.step(FIXED_DT);
      each();
    }
  };
  return { race, ships: ships as [ShipSim, ShipSim], step };
}

/** Wie tief zwei Kapseln ineinander stecken. */
function deep(a: ShipSim, b: ShipSim): number {
  if (Math.abs(a.local.h - b.local.h) > 2) return 0;
  return 4.2 - Math.hypot(Math.max(0, Math.abs(track.delta(a.local.s, b.local.s)) - 3.1), a.local.u - b.local.u);
}

const gas = { ...NEUTRAL_INPUT, throttle: 1 };

describe('Berührungen', () => {
  it('lässt den Schnelleren auffahren, aber nicht hindurch, und bremst ihn nur wenig', () => {
    const { ships: [a, b], step } = pair({ s: STRAIGHT, u: 0.3, v: 270 }, { s: STRAIGHT + 40, u: 0, v: 190 });
    let worst = 0; let least = Infinity; let hits = 0;
    step(1.2, [gas, gas], () => {
      worst = Math.max(worst, deep(a, b));
      least = Math.min(least, a.speed);
      hits += a.events.filter((e) => e.type === 'hit').length;
    });
    expect(hits).toBeGreaterThan(0);
    expect(worst).toBeLessThan(0.3);
    expect(least).toBeGreaterThan(270 * 0.92);
    expect(b.speed).toBeGreaterThan(195);
  });

  it('schießt den Vorderen nicht nach vorn, auch nicht im Boost und nicht aus dem Stand', () => {
    for (const [fast, slow] of [[380, 270], [270, 0]] as const) {
      const { ships: [a, b], step } = pair({ s: STRAIGHT, u: 0.2, v: fast }, { s: STRAIGHT + 30, u: 0, v: slow });
      let most = 0; let worst = 0; let least = Infinity;
      step(0.6, [gas, NEUTRAL_INPUT], () => { most = Math.max(most, b.vel.dot(b.local.frame.tangent) - slow); worst = Math.max(worst, deep(a, b)); least = Math.min(least, a.speed); });
      expect(a.local.s).toBeGreaterThan(b.local.s);
      expect(most).toBeLessThan(60); // 200 km/h, früher waren es bis zu 1100
      expect(worst).toBeLessThan(0.3);
      expect(least).toBeGreaterThan(fast * 0.85);
    }
  });

  it('gibt bei gleich starkem Seitenschub gegeneinander keinem den Vorteil', () => {
    const { ships: [a, b], step } = pair({ s: STRAIGHT, u: -3.5, v: 240 }, { s: STRAIGHT, u: 3.5, v: 240 });
    step(0.6, [{ ...gas, leanRight: true }, { ...gas, leanLeft: true }]);
    expect(a.energy).toBeLessThan(100);
    expect(a.energy).toBeCloseTo(b.energy, 5);
  });

  it('nimmt nach dem Ziel keine Energie mehr und lässt niemanden ausscheiden', () => {
    const { race, ships: [a, b], step } = pair({ s: STRAIGHT, u: 0, v: 270 }, { s: STRAIGHT + 30, u: 0, v: 180 });
    race.racers[0]!.finish = race.racers[1]!.finish = 100;
    a.energy = b.energy = 3;
    step(0.6, [gas, gas]);
    expect(a.energy).toBeGreaterThanOrEqual(30);
    expect(race.racers.some((r) => r.out)).toBe(false);
  });

  it('behandelt links und rechts gleich und lässt niemanden kleben', () => {
    const run = (mirror: 1 | -1) => {
      const { ships: [a, b], step } = pair({ s: STRAIGHT, u: -4 * mirror, v: 240 }, { s: STRAIGHT, u: 4 * mirror, v: 240 });
      const into = (side: number): ShipInput => ({ ...gas, steer: side * mirror * 0.7 });
      let hits = 0;
      step(0.5, [into(1), into(-1)], () => { hits += a.events.filter((e) => e.type === 'hit').length; });
      step(0.6, [gas, gas]);
      return { hits, a: a.energy, b: b.energy, apart: Math.abs(a.local.u - b.local.u), va: a.speed, vb: b.speed };
    };
    const [left, right] = [run(1), run(-1)];
    expect(left.hits).toBeGreaterThan(0);
    expect(left.a).toBeCloseTo(left.b, 1);
    expect(left.a).toBeCloseTo(right.a, 0);
    expect(Math.abs(left.va - left.vb)).toBeLessThan(1.5);
    expect(left.apart).toBeGreaterThan(4.4);
    expect(left.a).toBeGreaterThan(85);
  });

  it('zieht im Windschatten mit, allein bleibt alles beim Alten', () => {
    const { ships: [a, b], step } = pair({ s: STRAIGHT, u: 0, v: 270 }, { s: STRAIGHT + 24, u: 0, v: 270 });
    const alone = new ShipSim(track, HANDLING);
    alone.placeAt(STRAIGHT + 24, 0, 270);
    for (let t = 0; t < 1.2; t += FIXED_DT) alone.step(gas);
    step(1.2, [gas, gas]);
    expect(a.draft).toBeGreaterThan(0.5);
    expect(b.draft).toBe(0);
    expect(a.speed - b.speed).toBeGreaterThan(4);
    expect(a.speed - b.speed).toBeLessThan(25);
    expect(b.speed).toBeCloseTo(alone.speed, 6);
  });
});

/** Zufall, der jedes Mal gleich ausfällt. */
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

describe('Verkehr', () => {
  const fleet = { object: { visible: true }, set() {}, commit() {} } as unknown as ShipFleet;

  /** 19 Gegner und ein Spieler, der nach `park` Sekunden stehen bleibt. */
  function race(seconds: number, park = Infinity) {
    const field = new Field(track, course, fleet, LIMELIGHT, 19, seeded(11));
    const me = new ShipSim(track, HANDLING);
    const run = new Race(track, [...field.ships, me]);
    const mine = new Driver(me, course, { boost: true });
    const eyes = new Lookout(track, run, run.racers.at(-1)!, mine);
    const input = { ...NEUTRAL_INPUT };
    field.join(run);
    field.reset();
    run.start();
    let worst = 0; let parked = 0;
    for (let t = 0; run.clock < seconds && t < seconds + 10; t += FIXED_DT) {
      if (run.phase === 'green') {
        eyes.step(FIXED_DT);
        mine.read(input);
        if (run.clock > park) { input.throttle = 0; input.brake = me.vel.dot(me.forward) > 2 ? 1 : 0; input.boost = false; if (!parked) parked = me.distance; }
        me.events.length = 0;
        me.step(input);
        field.step(run);
      }
      run.step(FIXED_DT);
      const on = run.racers.filter((r) => !r.out && !r.sim.lost && r.ghost <= 0);
      for (const [i, a] of on.entries()) for (const b of on.slice(i + 1)) worst = Math.max(worst, deep(a.sim, b.sim));
    }
    return { run, me, worst };
  }

  it('bringt alle 20 ohne Ausfall und ohne Durchdringen durch Start und erste Kurven', () => {
    const { run, worst } = race(20);
    expect(worst).toBeLessThan(0.3);
    expect(run.racers.filter((r) => r.out)).toHaveLength(0);
    expect(Math.min(...run.racers.map((r) => r.sim.speed))).toBeGreaterThan(200);
  });

  it('fährt um einen herum, der auf der Strecke steht', () => {
    const { run, me, worst } = race(62, 12);
    expect(me.speed).toBeLessThan(5);
    expect(worst).toBeLessThan(0.3);
    const past = run.racers.filter((r) => r.sim !== me && r.sim.distance > me.distance + track.length);
    expect(past.length).toBeGreaterThanOrEqual(18);
  });
});
