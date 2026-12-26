import { describe, expect, it } from 'vitest';
import { Contacts } from '../src/sim/contact';
import { createCourse, Driver } from '../src/sim/driver';
import { Race } from '../src/sim/race';
import { FIXED_DT, NEUTRAL_INPUT, ShipSim, type ShipInput } from '../src/sim/ship-sim';
import { LOOP, MARKS, mirageMeridian } from '../src/worlds/mirage/layout';
import { ChaseCamera, type CameraTarget } from '../src/render/chase-camera';
import { VEHICLES } from '../src/vehicles';
import { aside, createFrame, isTube, Track } from '../src/track/track';
import { HANDLING } from '../src/vehicles/limelight/handling';

const track = new Track(mirageMeridian);
const at = (name: keyof typeof MARKS): number => track.sAtT(MARKS[name]);
const FULL: ShipInput = { ...NEUTRAL_INPUT, throttle: 1 };

/** Setzt einen Gleiter an eine Stelle und fährt bis zur nächsten. Liefert, was unterwegs geschah. */
function drive(from: number, to: number, lane: number, read: (sim: ShipSim) => ShipInput, each: (sim: ShipSim) => void = () => {}) {
  const sim = new ShipSim(track, HANDLING);
  sim.placeAt(from, lane, 270);
  const seen: string[] = [];
  let hardest = 0;
  for (let t = 0; t < 12 && !sim.lost && track.delta(sim.local.s, to) > 0; t += FIXED_DT) {
    sim.step(read(sim));
    each(sim);
    for (const e of sim.events) { seen.push(e.type); if (e.type === 'wall') hardest = Math.max(hardest, e.impact); }
    sim.events.length = 0;
  }
  return { sim, seen, hardest };
}

describe('Looping', () => {
  it('führt einmal ganz über Kopf und legt die Ausfahrt frei neben die Einfahrt', () => {
    let top = 0; let turned = 1;
    for (let s = at('loopIn'); s < at('loopOut'); s += 5) { const f = track.frameAt(s); top = Math.max(top, f.pos.y); turned = Math.min(turned, f.up.y); }
    expect(turned).toBeLessThan(-0.99);
    const [a, b] = [track.frameAt(at('loopIn')), track.frameAt(at('loopOut'))];
    expect(top - a.pos.y).toBeGreaterThan(LOOP.radius * 1.9);
    expect(Math.abs(b.pos.clone().sub(a.pos).dot(a.right))).toBeGreaterThan(a.width + 8);
  });

  it('hält jeden auf der Fahrbahn, auch langsam', () => {
    for (const speed of [60, 150, 270, 390]) {
      const sim = new ShipSim(track, HANDLING);
      const driver = new Driver(sim, createCourse(track, HANDLING), { speedLimit: speed });
      sim.placeAt(at('loopIn') - 60, 0, speed);
      driver.reset();
      driver.goal = 0;
      const input = { ...NEUTRAL_INPUT };
      for (let t = 0; t < 40 && track.delta(sim.local.s, at('loopOut') + 40) > 0; t += FIXED_DT) sim.step(driver.read(input));
      expect(sim.grounded && !sim.lost).toBe(true);
      expect(track.delta(sim.local.s, at('loopOut'))).toBeLessThan(0);
    }
  });
});

describe('Außenröhre', () => {
  it('ist zwischen Ein- und Ausgang rundherum geschlossen', () => {
    for (const z of track.zones.filter((o) => o.kind === 'open' && o.s1 < at('bridge'))) for (let s = z.s0; s < z.s1; s += 10) expect(isTube(track.frameAt(s))).toBe(true);
  });

  it('lässt sich ganz umrunden, ohne Rand und ohne Sturz', () => {
    const sides = new Set<number>(); let before = 0; let round = 0;
    // Schräg zur Fahrtrichtung um die Röhre herum
    const across = (sim: ShipSim): ShipInput => ({ ...FULL, steer: Math.max(-1, Math.min(1, (0.45 - sim.sideSpeed() / Math.max(50, sim.speed)) * 4)) });
    const r = drive(track.zones.find((z) => z.kind === 'open')!.s0 + 5, at('tubeOut') - 80, 0, across, (sim) => {
      sides.add(Math.floor((sim.local.u / sim.local.frame.width + 0.5) * 8));
      if (Math.abs(sim.local.u - before) > sim.local.frame.width / 2) round++;
      before = sim.local.u;
    });
    expect(r.seen).not.toContain('wall');
    expect(r.seen).not.toContain('takeoff');
    expect(sides.size).toBeGreaterThanOrEqual(8);
    expect(round).toBeGreaterThan(0);
  });

  it('lässt überall kreiseln, rechts herum und links wieder hoch: kein Anschlag, kein Sturz, kein Ruck', () => {
    const pipe = track.zones.find((z) => z.kind === 'open' && isTube(track.frameAt(z.s0)))!; const rolling = (f: { curl: number }): boolean => f.curl < -0.6;
    const ways: Partial<ShipInput>[] = [{ throttle: 1, steer: 1 }, { throttle: 0.4, steer: 1 }, { throttle: 0.12, steer: 1 }, { throttle: 1, leanRight: true }, { throttle: 1, steer: 1, drift: true }];
    for (const way of ways) for (const dir of [1, -1]) {
      let round = 0;
      // Auch von Stellen aus, an denen sich die Röhre erst schließt oder schon wieder öffnet
      for (let s = pipe.s0 - 200; s < pipe.s1 + 250; s += 75) {
        const sim = new ShipSim(track, HANDLING); sim.placeAt(s, 0, 270 * Math.max(0.2, way.throttle!));
        const input: ShipInput = { ...NEUTRAL_INPUT, ...way, steer: (way.steer ?? 0) * dir, leanRight: Boolean(way.leanRight) && dir > 0, leanLeft: Boolean(way.leanRight) && dir < 0 };
        let turned = 0; const was = sim.pos.clone(); let u = 0;
        // Erst sammeln, dann prüfen: Eine Prüfung je Tick kostet mehr als die Fahrt selbst
        const seen: string[] = []; let slower = 0; let jump = 0;
        for (let t = 0; t < 5 && rolling(sim.local.frame); t += FIXED_DT) {
          const v = sim.speed; was.copy(sim.pos); sim.step(input);
          if (!rolling(sim.local.frame)) break;
          for (const e of sim.events) if (e.type !== 'dash') seen.push(`${e.type} bei s=${sim.local.s.toFixed(0)}`);
          sim.events.length = 0;
          slower = Math.max(slower, v * 0.98 - 0.1 - sim.speed);
          if (isTube(sim.local.frame)) { jump = Math.max(jump, sim.pos.distanceTo(was) - v * FIXED_DT); turned += aside(sim.local.frame, u, sim.local.u); }
          u = sim.local.u;
        }
        expect(seen).toEqual([]);
        expect(slower, `Tempoverlust von s=${s.toFixed(0)} aus`).toBe(0);
        expect(jump, `Sprung von s=${s.toFixed(0)} aus`).toBeLessThan(0.1);
        round = Math.max(round, (turned * dir) / sim.local.frame.width);
      }
      expect(round, JSON.stringify(way)).toBeGreaterThan(1);
    }
  });

  it('bringt jeden, der lenkt, aus jeder Lage in höchstens zwei Sekunden einmal ganz herum', () => {
    const pipe = track.zones.find((z) => z.kind === 'open' && isTube(track.frameAt(z.s0)))!;
    for (const dir of [1, -1]) for (const lane of [0, 0.4, -0.4, 0.9]) for (let s = pipe.s0 + 5; s < pipe.s1 - 620; s += 60) {
      const sim = new ShipSim(track, HANDLING); sim.placeAt(s, lane, 270); let u = sim.local.u; let turned = 0; let t = 0;
      for (; t < 2 && turned < sim.local.frame.width; t += FIXED_DT) { sim.step({ ...FULL, steer: dir }); turned += aside(sim.local.frame, u, sim.local.u) * dir; u = sim.local.u; }
      expect(turned, `s=${s.toFixed(0)} Spur ${lane} Richtung ${dir}`).toBeGreaterThanOrEqual(sim.local.frame.width);
    }
  });

  it('macht aus gehaltenem Lenken eine Schraube nach vorn, und die Kamera bleibt draußen über dem Gleiter', () => {
    const pipe = track.zones.find((z) => z.kind === 'open' && isTube(track.frameAt(z.s0)))!;
    for (const { handling, room, name } of VEHICLES) for (const speed of [80, 270, 380]) for (const steer of [1, -1]) for (const lean of [false, true]) for (let s = pipe.s0 - (speed < 100 ? 0 : 60); s < pipe.s1 - 800; s += 260) {
      const sim = new ShipSim(track, handling); sim.placeAt(s, 0, speed);
      const target: CameraTarget = { pos: sim.pos, forward: sim.forward, normal: sim.normal, vel: sim.vel, speed: 1, boost: 0, airborne: false, room, round: false };
      const chase = new ChaseCamera(); chase.snap(target);
      const eye = { s, u: 0, h: 0, frame: createFrame() };
      const input = { ...FULL, throttle: speed < 100 ? 0.3 : 1, steer, leanLeft: lean && steer < 0, leanRight: lean && steer > 0 };
      const from = sim.local.s; let way = 0; let low = Infinity; let tilt = 0;
      for (let k = 0; k < 240; k++) {
        sim.step(input); way += sim.speed * FIXED_DT;
        if (k % 2) continue;
        target.round = isTube(sim.local.frame);
        chase.update(target, FIXED_DT * 2, 0);
        if (!target.round) continue;
        track.locate(chase.camera.position, sim.local.s, eye);
        low = Math.min(low, eye.h); tilt = Math.max(tilt, chase.up.angleTo(sim.normal));
      }
      expect(low, name).toBeGreaterThan(2.5);
      expect(tilt, name).toBeLessThan(0.75);
      expect((sim.local.s - from) / way, name).toBeGreaterThan(speed < 100 ? 0.4 : 0.8);
    }
  });

  it('hat ihre Schubplatten unten, wo nur hinkommt, wer sich traut', () => {
    const plates = track.zones.filter((z) => z.kind === 'dash' && z.s0 > at('tubeIn') && z.s1 < at('tubeOut'));
    expect(plates).toHaveLength(4);
    for (const z of plates) {
      const f = track.frameAt((z.s0 + z.s1) / 2);
      expect(track.surface(f, ((z.u0 + z.u1) / 4) * f.width).normal.y).toBeLessThan(-0.8);
      expect(drive(z.s0 - 20, z.s1 + 20, (z.u0 + z.u1) / 2, () => FULL).seen).toContain('dash');
    }
  });

  it('entlässt auch den, der unten fährt, ohne harten Schlag auf die flache Fahrbahn', () => {
    for (const lane of [-0.99, -0.8, 0.8, 0.99]) {
      const r = drive(at('tubeOut') - 100, at('tubeOut') + 470, lane, () => FULL);
      expect(r.sim.lost).toBe(false);
      expect(r.hardest).toBeLessThan(25);
    }
  });

  it('kennt an der Naht keinen Abstand: Links und rechts davon stößt man aneinander', () => {
    const ships = [new ShipSim(track, HANDLING), new ShipSim(track, HANDLING)];
    const race = new Race(track, ships);
    const s = at('tubeMid'); const half = track.frameAt(s).width / 2;
    ships[0]!.placeAt(s, 1 - 1 / half, 200);
    ships[1]!.placeAt(s, -1 + 1 / half, 200);
    new Contacts(track, race.racers).step(FIXED_DT);
    expect(ships.some((o) => o.events.some((e) => e.type === 'hit')) || ships[0]!.local.u !== half - 1).toBe(true);
  });

  it('drückt über die Naht hinweg vom Knall weg, nicht außen herum auf ihn zu', () => {
    const pipe = track.zones.find((z) => z.kind === 'open' && isTube(track.frameAt(z.s0)))!; const s = (pipe.s0 + pipe.s1) / 2; const half = track.frameAt(s).width / 2;
    for (const side of [-1, 1]) {
      const ships = [0, 1].map(() => new ShipSim(track, HANDLING)); const race = new Race(track, ships);
      ships[0]!.placeAt(s, side * (1 - 2 / half), 200);
      ships[1]!.placeAt(s, side * (-1 + 3 / half), 200); // 5 m weiter, jenseits der Naht
      const before = ships[1]!.sideSpeed(); race.contacts.burst(race.racers[0]!);
      expect((ships[1]!.sideSpeed() - before) * side).toBeGreaterThan(15);
      expect(ships[1]!.events.some((e) => e.type === 'wave' && e.side === -side)).toBe(true);
    }
  });
});

describe('Brücke ohne Banden', () => {
  it('lässt fallen, wer über den Rand fährt, und setzt ihn dort wieder ein, wo er war', () => {
    const z = track.zones.filter((o) => o.kind === 'open').at(-1)!;
    const sim = new ShipSim(track, HANDLING);
    const race = new Race(track, [sim]);
    race.start();
    for (let t = 0; t < 4; t += FIXED_DT) race.step(FIXED_DT);
    sim.placeAt(z.s0 + 100, 0.7, 250);
    let fell = 0;
    for (let t = 0; t < 9 && !(fell && !sim.lost); t += FIXED_DT) {
      sim.step({ ...FULL, steer: sim.lost ? 0 : 0.6 });
      race.step(FIXED_DT);
      if (sim.lost && !fell) fell = sim.local.s;
    }
    expect(fell).toBeGreaterThan(z.s0);
    expect(sim.lost).toBe(false);
    expect(Math.abs(track.delta(sim.local.s, fell))).toBeLessThan(20);
    expect(sim.grounded).toBe(true);
  });
});

describe('Fahrer auf Mirage Meridian', () => {
  it('fährt drei Runden schnell, ohne Berührung und mit Energiereserve', () => {
    const sim = new ShipSim(track, HANDLING);
    const driver = new Driver(sim, createCourse(track, HANDLING), { boost: true });
    driver.reset();
    driver.goal = 0;
    const input = { ...NEUTRAL_INPUT }; const times: number[] = []; let walls = 0; let least = 100;
    for (let t = 0; t < 180 && times.length < 3 && !sim.lost; t += FIXED_DT) {
      sim.step(driver.read(input));
      least = Math.min(least, sim.energy);
      for (const e of sim.events) { if (e.type === 'lap') times.push(e.time); if (e.type === 'wall') walls++; }
      sim.events.length = 0;
    }
    expect(times).toHaveLength(3);
    expect(Math.max(...times.slice(1))).toBeLessThan(47);
    expect(walls).toBe(0);
    expect(least).toBeGreaterThan(8);
  });
});
