import type { Track } from '../../track/track';
import { Corridor } from './clearance';
import { makeRandom } from './batch';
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
  // Erst alle Straßen, dann ihre Pfeiler, dann die Stadt: Türme weichen den Straßen aus, nicht umgekehrt
  buildHighways(city);
  buildAvenues(city);
  buildBasin(city);
  for (const build of city.piers) build();
  buildRoadside(city);
  buildLeaning(city);
  buildMegas(city);
  buildSignWall(city);
  buildRibs(city);
  // Häusergruppen und Ausblicke wechseln sich ab, links und rechts versetzt. Feste Lücken liegen dort, wo früher eine Straße den Blick frei hielt.
  // Links am Damm steht ohnehin nur eine Seite, hinter dem Sprung und vor dem Ziel liefe durch eine Lücke der Ring im Bild mit: dort bleibt die Reihe zu
  city.windows.push([S(39.6), S(40.9), -1], [S(54.6), S(56.1), -1], [S(56.3), S(57.3), 1]);
  const r = makeRandom(377);
  const shut = (s: number, side: number, len: number): boolean => side < 0 && [[13, 18], [27.4, 31], [68, 72.1]].some(([a, b]) => s + len > S(a!) && s < S(b!));
  for (const side of [-1, 1]) for (let s = side < 0 ? 330 : 180; s < track.length - 200; ) { const len = 105 + 50 * r(); if (!city.window(s, side) && !city.window(s + len, side) && !shut(s, side, len)) city.windows.push([s, s + len, side]); s += len + 115 + 65 * r(); }
  buildCanyon(city, (s, side) => {
    if (city.window(s, side)) return null;
    if (s > S(11.2) && s < S(19.6) && side > 0) return null;
    if (s > S(25.9) && s < S(29.3)) return null;
    const d = city.district(s);
    return { back: d.back[0] + (d.back[1] - d.back[0]) * (0.5 + 0.5 * Math.sin(s * 0.021 + side)), tall: 1 };
  });
  // Rechts an der Mole, links am Sprung, vor der Kuppe und hinter der Schilderwand stand zu wenig neben der Fahrbahn. Die letzten beiden Häuser stehen in zweiter Reihe und verdecken Ring und Anschluss, die sonst links neben der Strecke herliefen
  buildFill(city, [[1500, 1900, 1], [4530, 4780, -1], [4560, 4760, 1], [8060, 8260, -1], [11500, 11740, -1], [5240, 5250, -1, 105], [11800, 11810, -1, 73]]);
  buildBlocks(city, BLOCK, 1060);
  buildBridges(city);
  for (const build of city.later) build();
  buildHolograms(city);
  buildBeams(city);
  buildHorizon(city);
  return city;
}
