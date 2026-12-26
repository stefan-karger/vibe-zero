import { Vector3 } from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Mixer } from '../src/audio/mixer';
import type { Drive } from '../src/audio/soundscape';
import type { Venue } from '../src/game/venue';
import type { ChaseCamera } from '../src/render/chase-camera';
import type { Craft } from '../src/screens/race/craft';
import { Ears } from '../src/screens/race/ears';
import { FIXED_DT, NEUTRAL_INPUT, ShipSim } from '../src/sim/ship-sim';
import { Track } from '../src/track/track';
import { HANDLING } from '../src/vehicles/limelight/handling';
import { nightpourFoundry } from '../src/worlds/nightpour/layout';
import { moondogRidge } from '../src/worlds/moondog/layout';
import { saltglassBarrage } from '../src/worlds/saltglass/layout';

const city = new Track(saltglassBarrage);
/** So oft führt das Spiel den Ton nach. */
const STEP = 1 / 30;

/** Der Spieler und zwei Gegner auf der ersten Geraden. Jeder fährt gleichmäßig in der Spur `u`, gerechnet wird keine Physik. */
function scene(track = city) {
  const sim = new ShipSim(track, HANDLING);
  const ships = [new ShipSim(track, HANDLING), new ShipSim(track, HANDLING)];
  const played: string[] = [];
  const drives: Drive[] = [];
  const audio = { play: (name: string) => played.push(name), drive: (d: Drive) => drives.push({ ...d }) } as unknown as Mixer;
  const craft = { target: { pos: new Vector3(), vel: new Vector3(), speed: 1 }, glow: 0, scraping: false };
  const chase = { fwd: new Vector3(), up: new Vector3() };
  const venue = {
    sim, track, field: { ships, kinds: ['undertow', 'longshot'] }, race: { phase: 'green', clock: 20 }, me: { place: 3, finish: 0 },
    wreck: { blast: { active: false } }, environment: { arches: [] as number[], stands: [] as Vector3[] },
  };
  const ears = new Ears(audio, craft as unknown as Craft, chase as unknown as ChaseCamera);
  let time = 100;
  /** Eine Stelle vor `s` aus und dann `seconds` lang geradeaus. */
  const go = (seconds: number, way: { ship: ShipSim; s: number; u?: number; speed: number }[]): void => {
    for (let t = 0; t < seconds; t += STEP) {
      time += STEP;
      for (const { ship, s, u = 0, speed } of way) ship.placeAt(track.wrap(s + speed * t), u, speed);
      craft.target.pos.copy(sim.pos);
      craft.target.vel.copy(sim.vel);
      chase.fwd.copy(sim.local.frame.tangent);
      chase.up.copy(sim.local.frame.up);
      ears.update(venue as unknown as Venue, 1, true, time);
    }
  };
  return { sim, ships, venue, played, drives, go };
}

describe('Was der Spieler hört', () => {
  let s: ReturnType<typeof scene>;
  beforeEach(() => { s = scene(); });

  it('der nächste Gegner klingt nach seinem Gleiter und kommt von seiner Seite', () => {
    s.go(0.5, [{ ship: s.sim, s: 100, speed: 200 }, { ship: s.ships[0]!, s: 160, u: -0.5, speed: 200 }, { ship: s.ships[1]!, s: 110, u: 0.5, speed: 200 }]);
    expect(s.drives.at(-1)).toMatchObject({ kind: 'longshot' });
    expect(s.drives.at(-1)!.side).toBeGreaterThan(0.2);
    expect(s.drives.at(-1)!.rival).toBeGreaterThan(0.3);
  });

  it('wer vorbeizieht, zischt einmal, wer daneben bleibt, gar nicht', () => {
    s.go(1, [{ ship: s.sim, s: 100, speed: 250 }, { ship: s.ships[0]!, s: 120, u: 0.4, speed: 200 }, { ship: s.ships[1]!, s: 104, u: -0.4, speed: 250 }]);
    expect(s.played).toEqual(['pass']);
  });

  it('ein Vorbeiflug lässt die Tonhöhe des nächsten Gegners in Ruhe', () => {
    s.go(1, [{ ship: s.sim, s: 100, speed: 250 }, { ship: s.ships[0]!, s: 125, u: 0.5, speed: 200 }, { ship: s.ships[1]!, s: 102, u: -0.1, speed: 250 }]);
    const pitch = s.drives.filter(({ kind }) => kind === 'longshot').map(({ doppler }) => doppler);
    expect(s.played).toEqual(['pass']);
    expect(Math.max(...pitch) - Math.min(...pitch)).toBeLessThan(0.05);
  });

  it('von dichten Bögen zischt nur der erste, rückwärts und nach einem Neustart keiner', () => {
    s.venue.environment.arches = [200, 250, 300, 350, 400, 1200];
    s.go(5, [{ ship: s.sim, s: 50, speed: 250 }]);
    expect(s.played).toEqual(['ring', 'ring']);
    s.played.length = 0;
    s.go(0.1, [{ ship: s.sim, s: 190, speed: 0 }]);
    s.go(2, [{ ship: s.sim, s: 500, speed: -200 }]);
    expect(s.played).toEqual([]);
  });

  it('ein Platz zählt erst, wenn er hält, und nicht kurz nach dem Start, nach dem Ziel oder solange er kaputt ist', () => {
    const still = [{ ship: s.sim, s: 100, speed: 0 }];
    const change = (place: number, seconds: number) => { s.venue.me.place = place; s.go(seconds, still); };
    change(3, 0.2); change(2, 0.3); change(3, 1);
    expect(s.played).toEqual([]);
    change(2, 1); change(4, 3);
    expect(s.played).toEqual(['up', 'down']);
    s.venue.wreck.blast.active = true; change(20, 2);
    s.venue.wreck.blast.active = false; s.venue.race.clock = 2; change(19, 2);
    s.venue.race.clock = 20; s.venue.me.finish = 90; change(18, 2);
    expect(s.played).toEqual(['up', 'down']);
    expect(s.drives.at(-1)!.done).toBe(true);
  });

  it('Eis ist nur zu hören, solange er darauf fährt', () => {
    const track = new Track(moondogRidge);
    const { sim, drives, go } = scene(track);
    const { s0 } = track.zones.find(({ kind }) => kind === 'ice')!;
    const heard = [-0.5, 0.5].map((u) => {
      sim.placeAt(s0 + 100, u, 200);
      sim.step(NEUTRAL_INPUT, FIXED_DT); // erst die Physik stellt fest, worauf er fährt
      go(STEP / 2, []);
      return drives.at(-1)!.hazard;
    });
    expect(heard).toEqual([true, false]);
  });

  it('Glut ist auch im Stand zu hören, aber erst, wenn die Kurve heiß ist', () => {
    const track = new Track(nightpourFoundry);
    const { sim, drives, go } = scene(track);
    const { s0 } = track.zones.find(({ kind }) => kind === 'heat')!;
    const heard = [0, 1, 2].map((stage) => {
      sim.placeAt(s0 + 100, 0.15, 0);
      sim.stage = stage;
      sim.step(NEUTRAL_INPUT, FIXED_DT);
      go(STEP / 2, []);
      return [drives.at(-1)!.hazard, drives.at(-1)!.hot];
    });
    expect(heard).toEqual([[false, false], [false, false], [true, true]]);
  });

  it('Zuschauer sind nur in der Nähe zu hören', () => {
    s.sim.placeAt(100, 0, 0);
    s.venue.environment.stands = [s.sim.pos.clone().add(new Vector3(40, -200, 0))];
    s.go(0.1, [{ ship: s.sim, s: 100, speed: 0 }]);
    expect(s.drives.at(-1)!.stands).toBeGreaterThan(0.7);
    s.go(0.1, [{ ship: s.sim, s: 2500, speed: 0 }]);
    expect(s.drives.at(-1)!.stands).toBe(0);
  });
});
