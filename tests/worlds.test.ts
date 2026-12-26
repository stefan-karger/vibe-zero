import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { Field } from '../src/game/field';
import type { ShipFleet } from '../src/render/contracts';
import { buildBodies, solidAt } from '../src/worlds/mirage/environment';
import { Dunes } from '../src/worlds/mirage/desert/dunes';
import { buildBodies as buildStation, solidAt as solidAtStation } from '../src/worlds/moondog/environment';
import { Mountain } from '../src/worlds/moondog/polar/mountain';
import { STATION } from '../src/worlds/moondog/polar/station';
import { buildBodies as buildWorks, solidAt as solidAtWorks } from '../src/worlds/nightpour/environment';
import { Yard } from '../src/worlds/nightpour/works/yard';
import { buildCity } from '../src/worlds/saltglass/city/build';
import { canWrite } from '../src/worlds/shared/lettering';
import { createCourse, Driver } from '../src/sim/driver';
import { CRUISE, LAPS, Race } from '../src/sim/race';
import { FIXED_DT, NEUTRAL_INPUT, ShipSim } from '../src/sim/ship-sim';
import type { Track } from '../src/track/track';
import { trackOf, WORLDS, type World } from '../src/worlds';
import { garage } from '../src/game/drivers';
import { HANDLING } from '../src/vehicles/limelight/handling';

const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Je Strecke: Steckt ein Punkt in einem Bauwerk oder im Boden? Eine neue Strecke braucht hier einen Eintrag. */
const SOLID: Record<string, (track: Track) => (at: Vector3) => boolean> = {
  saltglass: (track) => { const { solids } = buildCity(track); return (at) => solids.inside(at.x, at.y, at.z); },
  mirage: (track) => { const dunes = new Dunes(track); const { posts } = buildBodies(track, dunes); return (at) => solidAt(at, dunes, posts); },
  moondog: (track) => { const mountain = new Mountain(track); const { posts } = buildStation(track, mountain); return (at) => solidAtStation(at, mountain, posts); },
  nightpour: (track) => { const yard = new Yard(); const { posts } = buildWorks(track, yard); return (at) => solidAtWorks(at, yard, posts); },
};
it('jeder Streckenname lässt sich mit den eigenen Blockbuchstaben schreiben', () => {
  for (const world of WORLDS) expect(canWrite(trackOf(world).name.toUpperCase()), trackOf(world).name).toBe(true);
  expect(canWrite(STATION.toUpperCase())).toBe(true);
});

function openAir(world: World): (at: Vector3) => boolean {
  const make = SOLID[world.id]; if (!make) throw new Error(`In SOLID fehlt ein Eintrag für ${world.id}`);
  const solid = make(trackOf(world));
  return (at) => !solid(at);
}

describe('Auswahl der Strecke', () => {
  it('behält Kurznamen und Schlüssel der Bestzeiten, sonst verlieren alle ihre Zeiten', () => {
    expect(Object.fromEntries(WORLDS.map((w) => [w.id, w.bestKey]))).toEqual({ saltglass: 'vibe-zero.best.saltglass-barrage.v1', moondog: 'vibe-zero.best.moondog-ridge.v2', mirage: 'vibe-zero.best.mirage-meridian.v1', nightpour: 'vibe-zero.best.nightpour-foundry.v1' });
  });

  it('kennt jede Welt mit eigenem Namen, Ort und eigener Bestzeit', () => {
    for (const pick of [(w: World) => w.id, (w: World) => w.layout.name, (w: World) => w.place, (w: World) => w.bestKey]) expect(new Set(WORLDS.map(pick)).size).toBe(WORLDS.length);
  });

  it('jede Strecke hat Musik, deren Schleife nach vorn läuft', () => {
    for (const { songs } of WORLDS) for (const { title, from, to, volume } of songs) expect(title !== '' && from > 0 && to > from && volume > 0 && volume <= 1, title).toBe(true);
  });

  it.each(WORLDS.map((w) => [w.layout.name, w] as const))('%s: Die Kamera steht frei, neben der Strecke, und sieht sie', { timeout: 30000 }, (_, world) => {
    const free = openAir(world); const track = trackOf(world);
    const from = new Vector3(...world.view.from); const at = new Vector3(...world.view.at);
    // Sie schwebt bis zu 14 Meter hin und her
    for (let a = 0; a < 6.28; a += 0.4) for (const r of [0, 8, 20]) for (const y of [-6, 0, 6]) expect(free(from.clone().add(new Vector3(Math.cos(a) * r, y, Math.sin(a) * r))), `${a.toFixed(1)} ${r} ${y}`).toBe(true);
    const ahead = at.clone().sub(from).normalize(); const to = new Vector3();
    let near = Infinity; let seen = 0;
    for (let s = 0; s < track.length; s += 10) {
      to.copy(track.frameAt(s).pos).sub(from); const far = to.length(); near = Math.min(near, far);
      if (far > 1500 || to.normalize().dot(ahead) < Math.cos(0.6)) continue;
      let clear = true; const step = to.multiplyScalar(12); const walk = from.clone();
      for (let d = 12; d < far - 30 && clear; d += 12) clear = free(walk.add(step));
      if (clear) seen += 10;
    }
    expect(near).toBeGreaterThan(40);
    expect(seen).toBeGreaterThan(300);
  });

  it.each(WORLDS.map((w) => [w.layout.name, w] as const))('%s: Dahinter fahren die Gegner verteilt über die ganze Strecke', { timeout: 30000 }, (_, world) => {
    const track = trackOf(world); const fleet = { object: { visible: true }, set() {}, commit() {} } as unknown as ShipFleet;
    const field = new Field(track, garage(19), fleet, seeded(4)); const race = new Race(track, [...field.ships, new ShipSim(track, HANDLING)]);
    field.join(race); field.parade(race, world.view.at);
    expect([race.stage, race.since]).toEqual([LAPS - 1, Infinity]); // die Strecke zeigt sich ohne Übergang wie in der letzten Runde
    // Schon beim Öffnen fährt jemand durchs Bild
    const seen = new Vector3(...world.view.at); expect(Math.min(...field.ships.map((s) => s.pos.distanceTo(seen)))).toBeLessThan(200);
    for (let t = 0; t < 90; t += FIXED_DT) { field.step(race); race.step(FIXED_DT); race.contacts.touched = 0; }
    expect(field.ships.filter((s) => !s.lost && s.speed > 100).length).toBeGreaterThanOrEqual(17);
    // Nirgends klafft eine Lücke von mehr als einem Viertel der Strecke
    const at = field.ships.filter((s) => !s.lost).map((s) => s.local.s).sort((a, b) => a - b);
    expect(Math.max(...at.map((s, i) => (i ? s - at[i - 1]! : s + track.length - at.at(-1)!)))).toBeLessThan(track.length / 4);
    // Danach steht wieder ein ganz normales Rennen bereit
    race.lineUp(field.grid);
    expect(race.phase).toBe('grid');
    expect(race.racers.some((r) => r.out || r.finish || r.sim.speed > 0)).toBe(false);
  });
});

describe.each(WORLDS.map((w) => [w.layout.name, w] as const))('%s lässt sich fahren', (_, world) => {
  const track = trackOf(world); const course = createCourse(track, HANDLING);
  it.each([['mit vollem Einsatz', { boost: true }], ['im Ausrolltempo nach dem Ziel', { speedLimit: CRUISE }]] as const)('%s: zwei Runden ohne Sturz und ohne Berührung', (_, options) => {
    const sim = new ShipSim(track, HANDLING); const driver = new Driver(sim, course, { ...options }); const input = { ...NEUTRAL_INPUT };
    let t = 0;
    for (; sim.lap < 3 && t < 200; t += FIXED_DT) {
      sim.step(driver.read(input));
      for (const e of sim.events) expect(['wall', 'lost']).not.toContain(e.type);
      sim.events.length = 0;
    }
    expect(sim.lap).toBe(3);
  });
});
