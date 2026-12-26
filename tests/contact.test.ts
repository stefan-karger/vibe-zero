import { describe, expect, it } from 'vitest';
import { Field } from '../src/game/field';
import type { ShipFleet } from '../src/render/contracts';
import { createCourse, Driver } from '../src/sim/driver';
import { reach, wide } from '../src/sim/contact';
import { Race } from '../src/sim/race';
import { FIXED_DT, NEUTRAL_INPUT, ShipSim, type ShipInput } from '../src/sim/ship-sim';
import { Lookout } from '../src/sim/traffic';
import { saltglassBarrage } from '../src/worlds/saltglass/layout';
import { Track } from '../src/track/track';
import { garage } from '../src/game/drivers';
import { HANDLING } from '../src/vehicles/limelight/handling';
import { HANDLING as LONGSHOT } from '../src/vehicles/longshot/handling';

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
  const near = wide(a.params, b.params); const long = reach(a.params, b.params) - near;
  return near - Math.hypot(Math.max(0, Math.abs(track.delta(a.local.s, b.local.s)) - long), a.local.u - b.local.u);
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
    const field = new Field(track, garage(19), fleet, seeded(11));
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
      const on = run.racers.filter((r) => !r.out && !r.sim.lost && r.safe <= 0);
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

describe('Druckwelle', () => {
  /** Der Erste platzt, danach laufen noch `seconds`. Gibt den Zweiten zurück, seine Druckwellen und wie weit er dadurch nach rechts kam. */
  const blast = (ds: number, u: number, energy = 100, seconds = 0.5, prepare: (race: Race) => void = () => {}) => {
    const calm = pair({ s: STRAIGHT - 500, u: 0, v: 250 }, { s: STRAIGHT + ds, u, v: 250 });
    calm.step(seconds, [NEUTRAL_INPUT, NEUTRAL_INPUT]);
    const { race, ships: [a, b], step } = pair({ s: STRAIGHT, u: 0, v: 250 }, { s: STRAIGHT + ds, u, v: 250 });
    b.energy = energy; prepare(race);
    const waves: { near: number; side: number }[] = [];
    a.hit(200, 0, 1);
    step(seconds, [NEUTRAL_INPUT, NEUTRAL_INPUT], () => { for (const e of b.events) if (e.type === 'wave') waves.push(e); });
    return { race, b, waves, moved: b.local.u - calm.ships[1].local.u };
  };

  it('drückt jeden von der Explosion weg und kostet Energie, aber nur einmal', () => {
    const right = blast(4, 6); const left = blast(4, -6);
    expect(right.race.racers[0]!.out).toBe(true);
    expect(right.moved).toBeGreaterThan(1.5);
    expect(right.moved).toBeLessThan(4);
    expect(left.moved).toBeCloseTo(-right.moved, 0);
    expect(right.waves.length).toBe(1);
    expect(right.waves[0]!.side).toBe(-1); // der Stoß kam von links
    expect(right.b.energy).toBeGreaterThan(100 - 18);
    expect(right.b.energy).toBeLessThan(100 - 8);
    expect(left.b.energy).toBeCloseTo(right.b.energy, 1);
  });

  it('wird nach außen schwächer und hat dann ein Ende', () => {
    const cost = [8, 16, 24, 32].map((ds) => 100 - blast(ds, 4).b.energy);
    expect(cost).toEqual([...cost].sort((a, b) => b - a));
    expect(cost[3]!).toBeGreaterThan(0);
    for (const ds of [40, -40]) {
      const { b, waves, moved } = blast(ds, 4);
      expect(waves).toEqual([]);
      expect(b.energy).toBe(100);
      expect(moved).toBeCloseTo(0, 5);
    }
  });

  it('lässt auch dem Schwächsten etwas übrig, es gibt keine Kettenreaktion', () => {
    for (const energy of [30, 12, 5, 2]) {
      const { race, b } = blast(3, 5, energy);
      expect(race.racers[1]!.out).toBe(false);
      expect(b.energy).toBeGreaterThanOrEqual(Math.min(energy, 5));
      expect(b.energy).toBeLessThanOrEqual(energy);
    }
  });

  it('schickt auch an der Bande niemanden in den Tod', () => {
    for (const energy of [6, 9, 14]) for (const side of [-1, 1]) {
      const ships = [HANDLING, LONGSHOT].map((h) => new ShipSim(track, h)); const [a, b] = ships as [ShipSim, ShipSim];
      const race = new Race(track, ships); race.phase = 'green';
      const half = a.local.frame.width / 2; a.placeAt(STRAIGHT, (side * (half - 7.5)) / half, 280); b.placeAt(STRAIGHT + 1, (side * (half - 3)) / half, 280);
      b.push(0, side * 12); b.energy = energy; a.hit(200, 0, side);
      let walls = 0; let heard = 0;
      for (let t = 0; t < 0.35; t += FIXED_DT) { for (const s of ships) { s.events.length = 0; s.step(NEUTRAL_INPUT); } race.step(FIXED_DT); if (b.sideSpeed() * side < 0) walls++; if (b.events.some((e) => e.type === 'wall')) heard++; }
      expect(b.lost, `Energie ${energy}, Seite ${side}`).toBe(false);
      expect(b.energy).toBeGreaterThanOrEqual(5);
      expect(walls).toBeGreaterThan(0); // er ist wirklich an der Bande abgeprallt
      expect(heard).toBeGreaterThan(0); // und man hört es
    }
  });

  it('wirkt überall vom Knall weg, auch auf der Hauswand und kopfüber', () => {
    const ups: number[] = [];
    for (let s0 = 0; s0 < track.length; s0 += 60) for (const side of [-1, 1]) {
      ups.push(track.frameAt(s0).up.y);
      const ships = [0, 1].map(() => new ShipSim(track, HANDLING)); const [a, b] = ships as [ShipSim, ShipSim];
      const race = new Race(track, ships); a.placeAt(s0, 0, 250); b.placeAt(s0 + 3, side * 0.35, 250);
      const before = b.sideSpeed(); race.contacts.burst(race.racers[0]!);
      expect((b.sideSpeed() - before) * side, `s=${s0}`).toBeGreaterThan(5);
    }
    expect(Math.min(...ups)).toBeLessThan(-0.95); // die Probe steht wirklich kopf
    expect(ups.some((y) => Math.abs(y) < 0.1)).toBe(true); // und einmal auf der Wand
  });

  it('trifft niemanden, der weit darüber fliegt', () => {
    const ships = [0, 1].map(() => new ShipSim(track, HANDLING)); const [a, b] = ships as [ShipSim, ShipSim]; const race = new Race(track, ships);
    a.placeAt(STRAIGHT, 0, 250); b.placeAt(STRAIGHT + 3, 0.2, 250); b.local.h = a.local.h + 9;
    race.contacts.burst(race.racers[0]!);
    expect(b.events).toEqual([]);
    b.local.h = a.local.h + 4;
    race.contacts.burst(race.racers[0]!);
    expect(b.events.map((e) => e.type)).toEqual(['wave']);
  });

  it('kostet im Ziel nichts und verschont, wer gerade erst wieder eingesetzt ist', () => {
    const done = blast(4, 6, 100, 0.2, (race) => { race.racers[1]!.finish = 90; });
    expect(done.waves.length).toBe(1);
    expect(done.b.energy).toBe(100);
    expect(blast(4, 6, 100, 0.2, (race) => { race.racers[1]!.safe = 2; }).waves).toEqual([]);
  });

  it('entsteht nur, wenn die Energie ausgeht, nicht beim Sturz', () => {
    const { race, ships: [a, b], step } = pair({ s: STRAIGHT, u: 0, v: 250 }, { s: STRAIGHT + 4, u: 6, v: 250 });
    a.lost = true;
    let waves = 0;
    step(0.3, [NEUTRAL_INPUT, NEUTRAL_INPUT], () => { waves += b.events.filter((e) => e.type === 'wave').length; });
    expect(race.racers[0]!.out).toBe(false);
    expect(waves).toBe(0);
  });
});
