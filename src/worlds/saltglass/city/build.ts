import type { Track } from '../../../track/track';
import { buildAlley } from './alley';
import { Corridor } from './clearance';
import { makeRandom } from './batch';
import { buildHighways } from './highways';
import { City } from './kit';
import { buildArcology, buildBasin, buildBeams, buildFocals, buildHolograms, buildHorizon, buildSignWall } from './landmarks';
import { buildAvenues, buildMegas, buildRibs, buildRoadside } from './roadside';
import { Plan } from './plan';
import { ALLEY } from './roads';
import { buildHouses } from './towers';

/** Kantenlänge eines Häuserblocks im Straßenraster. */
export const BLOCK = 120;

/** Stellt die Stadt um die Strecke auf, nur Geometrie: läuft auch ohne Browser und wird so geprüft. */
export function buildCity(track: Track): City {
  const city = new City(track, new Corridor(track)); const { S } = city;
  // Reihenfolge = Vorrang: was später kommt, weicht aus. Innerhalb eines Stadtstücks ist es auch die Zeichenreihenfolge
  buildAlley(city);
  buildArcology(city);
  buildFocals(city);
  // Erst alle Straßen, dann ihre Pfeiler, dann die Stadt: Türme weichen den Straßen aus, nicht umgekehrt
  buildHighways(city);
  buildAvenues(city);
  buildBasin(city);
  for (const build of city.piers) build();
  buildRoadside(city);
  buildMegas(city);
  buildSignWall(city);
  buildRibs(city);
  // Häusergruppen und Ausblicke wechseln sich ab, links und rechts versetzt. Feste Lücken liegen dort, wo früher eine Straße den Blick frei hielt.
  // Die Gasse hat eigene Lücken, hinter dem Sprung und vor dem Ziel liefe durch eine Lücke der Ring im Bild mit: dort bleibt die Reihe zu
  city.windows.push([S(39.6), S(40.9), -1], [S(54.6), S(56.1), -1], [S(56.3), S(57.3), 1]);
  const r = makeRandom(377);
  const shut = (s: number, side: number, len: number): boolean => side < 0 && [[13, 18], [27.4, 31], [68, 72.1]].some(([a, b]) => s + len > S(a!) && s < S(b!));
  for (const side of [-1, 1]) for (let s = side < 0 ? 330 : 180; s < track.length - 200; ) { const len = 105 + 50 * r(); if (!city.window(s, side) && !city.window(s + len, side) && !shut(s, side, len)) city.windows.push([s, s + len, side]); s += len + 115 + 65 * r(); }
  // Bebauungsplan: erst alle Plätze, dann Höhen, Bautypen und Fassaden mit Blick auf die Nachbarn, dann bauen
  const plan = new Plan(city);
  plan.canyon((s, side) => {
    if (city.window(s, side)) return null;
    // Die Gasse steht schon. Rechts hinter ihr bleibt es frei, damit der erste Ring für sich steht
    if (s > ALLEY.from - 110 && s < (side > 0 ? S(19.6) : S(18.4))) return null;
    // Häuser auf diesen Plätzen stünden vom Ausgang der Gasse gesehen quer vor dem ersten Ring
    if (side < 0 && s > ALLEY.ring[0] && s < ALLEY.ring[1]) return null;
    if (s > S(25.9) && s < S(29.3)) return null;
    const d = city.district(s);
    return { back: d.back[0] + (d.back[1] - d.back[0]) * (0.5 + 0.5 * Math.sin(s * 0.021 + side)) };
  });
  // Rechts an der Mole, links am Sprung, vor der Kuppe und hinter der Schilderwand stand zu wenig neben der Fahrbahn. Die letzten vier Häuser verdecken Ring und Anschluss, die sonst links neben der Strecke herliefen
  plan.fill([[1500, 1900, 1], [4530, 4780, -1], [4560, 4760, 1], [8060, 8260, -1], [8880, 8896, 1], [3920, 3936, -1], [11500, 11740, -1], [5140, 5150, -1, 89], [5168, 5178, -1, 33], [5240, 5250, -1, 105], [11800, 11810, -1, 73]]);
  plan.blocks(BLOCK, 1060);
  buildHouses(city, plan);
  for (const build of city.later) build();
  buildHolograms(city);
  buildBeams(city);
  buildHorizon(city);
  return city;
}
