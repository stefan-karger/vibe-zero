import { Vector3 } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadRun, saveRun } from '../src/app/storage';
import { Field } from '../src/game/field';
import { garage } from '../src/game/drivers';
import type { ShipFleet } from '../src/render/contracts';
import { Ghost } from '../src/screens/race/ghost';
import { courseOf, Driver } from '../src/sim/driver';
import { Playback, Recorder, type GhostPose, type Run } from '../src/sim/ghost';
import { LAPS, Race } from '../src/sim/race';
import { FIXED_DT, NEUTRAL_INPUT, ShipSim } from '../src/sim/ship-sim';
import { HANDLING } from '../src/vehicles/limelight/handling';
import { VEHICLES } from '../src/vehicles';
import { ALL_WORLDS, trackOf, WORLDS } from '../src/worlds';

const blank = (): GhostPose => ({ pos: new Vector3(), forward: new Vector3(), normal: new Vector3(), roll: 0, power: 0, gone: true });

/** Fährt eine Runde aus dem Stand und merkt sich zum Vergleich jeden Tick. `spoil` greift nach jedem Tick ein. */
function lap(world = WORLDS[0]!, share = 1, spoil: (sim: ShipSim, clock: number) => void = () => {}) {
  const track = trackOf(world);
  const sim = new ShipSim(track, HANDLING);
  const race = new Race(track, [sim]);
  race.lineUp([0], 1);
  const driver = new Driver(sim, courseOf(track, HANDLING), { boost: true, speedLimit: HANDLING.maxSpeed * share });
  const input = { ...NEUTRAL_INPUT };
  const recorder = new Recorder();
  recorder.start(sim);
  const ticks: { clock: number; pos: Vector3; way: number; lost: boolean }[] = [];
  race.start();
  while (race.phase !== 'green') race.step(FIXED_DT);
  while (!race.racers[0]!.finish && race.clock < 120) {
    driver.read(input);
    sim.step(input);
    race.step(FIXED_DT);
    recorder.step(sim, input.throttle);
    ticks.push({ clock: race.clock, pos: sim.pos.clone(), way: sim.distance, lost: sim.lost });
    sim.events.length = 0;
    spoil(sim, race.clock);
  }
  return { sim, track, ticks, run: recorder.finish(sim, race.racers[0]!.finish, 'limelight') };
}

describe('Aufzeichnung', () => {
  it.each(ALL_WORLDS.map((w) => [w.id, w] as const))('fährt auf %s dieselbe Runde noch einmal', (_, world) => {
    const { run, ticks } = lap(world);
    const playback = new Playback(run);
    const pose = blank();
    let off = 0;
    let late = 0;
    let bent = 0;
    for (const { clock, pos, way } of ticks) {
      playback.at(clock, pose);
      off = Math.max(off, pose.pos.distanceTo(pos));
      bent = Math.max(bent, Math.abs(pose.forward.dot(pose.normal)), Math.abs(pose.forward.length() - 1));
      if (clock > 0.5) late = Math.max(late, Math.abs(playback.timeAt(way) - Math.min(clock, run.time))); // der letzte Tick liegt schon hinter der Linie
      expect(pose.gone).toBe(false);
    }
    expect(run.time).toBeGreaterThan(30);
    expect(off).toBeLessThan(0.35);
    expect(late).toBeLessThan(0.005); // die Anzeige zeigt Hundertstel
    expect(bent).toBeLessThan(1e-6);
  });

  it('gleitet hinter dem Ziel weiter, statt stehen zu bleiben', () => {
    const { run } = lap();
    const playback = new Playback(run);
    const [a, b, c] = [blank(), blank(), blank()];
    playback.at(run.time - 0.1, a);
    playback.at(run.time, b);
    playback.at(run.time + 0.1, c);
    expect(c.pos.distanceTo(b.pos)).toBeGreaterThan(0.8 * b.pos.distanceTo(a.pos));
    expect(playback.timeAt(1e6)).toBeCloseTo(run.time, 6);
    expect(playback.timeAt(-1e6)).toBe(0);
  });

  it('ist nach einem Sturz weg, bis es weitergeht', () => {
    const { run, ticks } = lap(WORLDS[0]!, 1, (sim, clock) => { if (Math.abs(clock - 10) < FIXED_DT / 2) sim['lose']('fall'); });
    const away = ticks.filter((t) => t.lost);
    expect(away.length).toBeGreaterThan(100);
    const playback = new Playback(run);
    const pose = blank();
    for (const { clock, pos, lost } of ticks) {
      playback.at(clock, pose);
      if (lost && clock > away[0]!.clock + 0.06 && clock < away.at(-1)!.clock - 0.06) expect(pose.gone).toBe(true);
      if (!pose.gone) expect(pose.pos.distanceTo(pos)).toBeLessThan(0.6);
    }
  });
});

describe('Allein auf der Strecke', () => {
  const world = WORLDS[0]!;
  const track = trackOf(world);
  const fleet = { object: { visible: true }, set() {}, commit() {}, adopt: () => false } as unknown as ShipFleet;

  it('fährt nur, wer in der Aufstellung steht, und steht dort in der Mitte', () => {
    const ships = [0, 1, 2].map(() => new ShipSim(track, HANDLING));
    const race = new Race(track, ships);
    race.lineUp([2], 1);
    expect(race.laps).toBe(1);
    expect(race.order).toEqual([race.racers[2]]);
    expect(race.racers.map((r) => r.out)).toEqual([true, true, false]);
    expect(race.racers[2]!.place).toBe(1);
    expect(ships[2]!.local.u).toBe(0);
    race.lineUp([0, 1, 2], LAPS);
    expect(race.order).toHaveLength(3);
    expect(race.racers.some((r) => r.out)).toBe(false);
  });

  it('in der Auswahl der Strecke sind danach wieder alle unterwegs', () => {
    const field = new Field(track, garage(4), fleet, () => 0.5);
    const race = new Race(track, [...field.ships, new ShipSim(track, HANDLING)]);
    field.join(race);
    race.lineUp([4], 1);
    field.parade(race, world.view.at);
    expect(race.laps).toBe(LAPS);
    expect(race.racers.map((r) => r.out)).toEqual([false, false, false, false, true]);
  });
});

describe('Bestzeit im Zeitfahren', () => {
  const store = new Map<string, string>();
  const open = (): void => { vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) }); };
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); store.clear(); });
  const world = WORLDS[0]!;
  const fly = (ghost: Ghost, time: number): boolean => {
    const sim = new ShipSim(trackOf(world), HANDLING);
    ghost.lineUp(sim, true);
    for (let i = 0; i < 30; i++) ghost.step(sim, 1);
    return ghost.finish(sim, time, 'undertow');
  };

  it('kommt unverändert aus dem Speicher zurück und bleibt klein', () => {
    open();
    const { run } = lap();
    saveRun('probe', run);
    const back = loadRun('probe')!;
    expect({ ...back, data: null }).toEqual({ ...run, data: null });
    expect([...back.data]).toEqual([...run.data]);
    expect([...store.values()][0]!.length).toBeLessThan(100_000);
  });

  it('nimmt nichts Kaputtes an', () => {
    open();
    expect(loadRun('probe')).toBeNull();
    for (const text of ['', '{', '{}', '{"time":1}', '{"time":40,"glider":"x","length":9,"data":"***"}', '{"time":40,"glider":"x","length":9,"data":"AAA="}', 'null']) {
      store.set('vibe-zero.trial.probe.v1', text);
      expect(loadRun('probe')).toBeNull();
    }
  });

  it('gilt nur, wenn sie schneller ist, und der neue Geist fährt erst beim nächsten Start', () => {
    open();
    const ghost = new Ghost();
    ghost.visit(world.id, trackOf(world));
    expect(ghost.best).toBeNull();
    expect(fly(ghost, 50)).toBe(true);
    expect(ghost.target).toBe(0);
    expect(fly(ghost, 51)).toBe(false);
    expect(ghost.target).toBe(50);
    expect(fly(ghost, 49)).toBe(true);
    expect(ghost.target).toBe(50);
    ghost.lineUp(new ShipSim(trackOf(world), HANDLING), true);
    expect(ghost.target).toBe(49);
    expect(new Ghost().best).toBeNull();
    const later = new Ghost();
    later.visit(world.id, trackOf(world));
    expect(later.best).toMatchObject({ time: 49, glider: 'undertow' });
    later.visit(WORLDS[1]!.id, trackOf(WORLDS[1]!));
    expect(later.best).toBeNull();
  });

  it('eine schnellere Fahrt aus einem zweiten Tab bleibt', () => {
    open();
    const [a, b] = [new Ghost(), new Ghost()];
    for (const g of [a, b]) g.visit(world.id, trackOf(world));
    fly(a, 50);
    fly(b, 45);
    expect(fly(a, 48)).toBe(true); // hier war 50 zu schlagen
    expect(loadRun(world.id)!.time).toBe(45);
    a.visit(world.id, trackOf(world));
    expect(a.best!.time).toBe(45);
  });

  it('trägt nie die Form eines Geists, der nicht mehr fährt', async () => {
    open();
    const { form } = VEHICLES.find((v) => v.id === 'undertow')!;
    let arrive = (): void => {};
    const late = new Promise<void>((done) => { arrive = done; });
    vi.spyOn(form, 'loaded', 'get').mockReturnValue(false);
    vi.spyOn(form, 'load').mockReturnValue(late);
    const ghost = new Ghost();
    const wear = vi.spyOn(ghost['hologram'], 'wear').mockImplementation(() => {});
    const sim = new ShipSim(trackOf(world), HANDLING);
    ghost.visit(world.id, trackOf(world));
    fly(ghost, 50);
    ghost.lineUp(sim, true);
    ghost.lineUp(sim, false);
    arrive();
    await late;
    expect(wear).not.toHaveBeenCalled();
    ghost.lineUp(sim, true);
    await late;
    expect(wear).toHaveBeenCalledWith(form);
  });

  it('gilt auf einer umgebauten Strecke nicht mehr', () => {
    open();
    const { run } = lap();
    saveRun(world.id, { ...run, length: run.length + 3 } satisfies Run);
    const ghost = new Ghost();
    ghost.visit(world.id, trackOf(world));
    expect(ghost.best).toBeNull();
  });

  it('gilt ohne Speicher wenigstens für diesen Besuch', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('gesperrt'); }, setItem: () => { throw new Error('gesperrt'); } });
    const ghost = new Ghost();
    ghost.visit(world.id, trackOf(world));
    expect(fly(ghost, 50)).toBe(true);
    ghost.visit(WORLDS[1]!.id, trackOf(WORLDS[1]!));
    ghost.visit(world.id, trackOf(world));
    expect(ghost.best?.time).toBe(50);
  });

  it('im Rennen ist kein Geist unterwegs', () => {
    open();
    const ghost = new Ghost();
    ghost.visit(world.id, trackOf(world));
    fly(ghost, 50);
    const sim = new ShipSim(trackOf(world), HANDLING);
    ghost.lineUp(sim, false);
    ghost.draw(5, new Vector3(), 0);
    expect(ghost.target).toBe(0);
    expect(ghost.gap(sim, 5)).toBe(0);
    expect(ghost.at).toBeNull();
    expect(ghost.objects.some((o) => o.visible)).toBe(false);
  });
});
