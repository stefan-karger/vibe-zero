import type { Plan } from './plan.ts';
import { relief } from './relief.ts';
import '../ts-resolve.mjs';
const { Track } = await import('../../src/track/track.ts');
const { MARKS, mirageMeridian } = await import('../../src/worlds/mirage/layout.ts');
const { Dunes } = await import('../../src/worlds/mirage/desert/dunes.ts');
const { BOUNCE, DAY, SKYLIGHT, SUNLIGHT } = await import('../../src/worlds/mirage/desert/air.ts');
const { Skin } = await import('../../src/worlds/shared/body.ts');
const { hoopSpots } = await import('../../src/worlds/mirage/desert/structures.ts');
const { buildBodies } = await import('../../src/worlds/mirage/environment.ts');

const track = new Track(mirageMeridian);
/** Sand im Schatten und in voller Sonne. Abend statt Nachmittag, sonst leuchtete die Strecke nicht. */
const COOL = [44, 44, 70] as const;
const GOLD = [186, 134, 84] as const;

/** Wüstenplan: Relief der Dünen mit Sonne und Schatten, darin Türme, Ringe und Stützen aus ihren echten Netzen. */
export const mirage: Plan = {
  track,
  file: 'docs/desert-map.webp',
  about: 'circuit through the desert of Neo Dubai',
  span: 5350,
  at: [-60, 1225],
  lean: 0.26,
  sections: [
    [3.2, -1, 'Skydeck', 'Recharge strip below the spectator towers'],
    [MARKS.dunes + 2, -1, 'Dune sea', 'Fast bends between slopes of sand'],
    [MARKS.tubeMid + 1, -1, 'Pipe', 'Drive on the outside, all the way around'],
    [MARKS.return - 2.5, -1, 'Far bend', 'The towers appear on the horizon'],
    [MARKS.bridge - 5, 1, 'Climb', 'Wide sweeps back to the towers'],
    [MARKS.bridge + 4, 1, 'Bridge', 'No walls, high above the sand'],
    [MARKS.loopIn + 9, 1, 'Loop', 'Off the bridge and once upside down'],
    [MARKS.canyon + 1.6, 1, 'Canyon', 'Last recharge between the highest dunes'],
  ],
  key: [['#7fefff', 'Track'], ['#a4f04a', 'Recharge strip'], ['#ffd866', 'Boost pad'], ['#ff4fc3', 'No walls', 'edges'], ['#7fefff', 'Pipe', 'pipe']],
  open: [[track.sAtT(MARKS.bridge + 1.5), track.sAtT(MARKS.dive - 2.6)]],
  over: [[track.sAtT(MARKS.dive + 0.7), track.sAtT(MARKS.dive + 1.9)]],
  plain: [[track.sAtT(MARKS.loopIn + 2), track.sAtT(MARKS.loopOut + 2)]],
  rings: hoopSpots(track),

  backdrop(sheet) {
    const dunes = new Dunes(track); const { city, rings, under } = buildBodies(track, dunes);
    return relief(sheet, mirage, {
      land: dunes, lamp: DAY, reach: mirage.span, soft: 6, bodies: [city, rings, under],
      ground(lit, [, up]) { const t = Math.min(1, lit / 0.6) ** 0.8; return COOL.map((cool, i) => cool * (0.75 + 0.25 * up) + (GOLD[i]! - cool) * t); },
      wall(color, skin, lit, [, y]) { const up = 0.55 + 0.45 * y; return color.map((c, i) => 235 * (1 - Math.exp(-1.7 * c * (skin === Skin.Light ? 1.4 : SUNLIGHT[i]! * lit + SKYLIGHT[i]! * up * 1.4 + BOUNCE[i]! * (1 - up)))) ** (1 / 2.2)); },
    });
  },
};
