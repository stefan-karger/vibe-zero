import type { Track } from '../../track/track';
import { Corridor } from './clearance';
import { buildHighways } from './highways';
import { City } from './kit';
import { buildArcology, buildBasin, buildBeams, buildDam, buildFocals, buildHolograms, buildHorizon, buildLeaning, buildSignWall } from './landmarks';
import { buildAvenues, buildBridges, buildMegas, buildRibs, buildRoadside } from './roadside';
import { buildBlocks, buildCanyon, buildFill } from './towers';

/** Kantenlänge eines Häuserblocks im Straßenraster. */
export const BLOCK = 120;

/** Stellt die Stadt um die Strecke auf, nur Geometrie: läuft auch ohne Browser und wird so geprüft. */
export function buildCity(track: Track): City {
  const city = new City(track, new Corridor(track)); const { S } = city;
  // Reihenfolge = Vorrang: was später kommt, weicht aus. Innerhalb eines Stadtstücks ist es auch die Zeichenreihenfolge
  buildDam(city);
  buildArcology(city);
  buildFocals(city);
  buildAvenues(city);
  buildBasin(city);
  buildRoadside(city);
  buildHighways(city);
  buildLeaning(city);
  buildMegas(city);
  buildSignWall(city);
  buildRibs(city);
  buildCanyon(city, (s, side) => {
    if (s > S(11.2) && s < S(19.6) && side > 0) return null;
    if (s > S(25.9) && s < S(29.3)) return null;
    const d = city.district(s);
    return { back: d.back[0] + (d.back[1] - d.back[0]) * (0.5 + 0.5 * Math.sin(s * 0.021 + side)), tall: 1 };
  });
  // Rechts an der Mole, links am Sprung, vor der Kuppe und hinter der Schilderwand stand zu wenig neben der Fahrbahn
  buildFill(city, [[1500, 1900, 1], [4530, 4780, -1], [4560, 4760, 1], [8060, 8260, -1], [11500, 11740, -1]]);
  buildBlocks(city, BLOCK, 1060);
  buildBridges(city);
  for (const build of city.later) build();
  buildHolograms(city);
  buildBeams(city);
  buildHorizon(city);
  return city;
}
