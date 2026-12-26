import type { Track } from '../../../track/track';
import { arch } from '../../shared/arch';
import { blade, chevrons, pole, type Blade } from '../../shared/boards';
import type { Body } from '../../shared/body';
import type { Ground } from '../../shared/sunmap';
import { MARKS } from '../layout';
import { AMBER, CYAN, DARK, ICY, STEEL } from './structures';

/** Leuchtfarben der Zeichentafeln. */
export const INK = { magenta: [1.9, 0.10, 0.92], ice: [0.30, 1.75, 1.95] } as const;
/** Die drei Kehren: Abschnitt, Meter bis zu den Pfeilen, Seite außen (-1 = links) und wie weit die Stangen reichen. */
const BENDS = [{ mark: 'first', at: 545, out: 1, end: 1250 }, { mark: 'bend', at: -10, out: -1, end: 760 }, { mark: 'third', at: 1210, out: 1, end: 1980 }] as const;

/** Alles, was an der Strecke den Weg weist: ein Bogen am Grat, Tafeln, Pfeile und Stangen an den Kehren, Stangen am Eis. */
export function signals(b: Body, track: Track, land: Ground): Blade[] {
  const past = (mark: keyof typeof MARKS, m: number): number => track.sAtT(MARKS[mark]) + m; const at = (s: number): ReturnType<Track['frameAt']> => track.frameAt(track.wrap(s));
  arch(b, at(past('ridge', 60)), land, { steel: STEEL, tube: CYAN, tick: AMBER });
  // Die Tafel kündigt jede Kehre an, eine, zwei oder drei Rauten sagen, welche es ist
  const blades = BENDS.map(({ mark, at: m, out }, k) => blade(b, at(past(mark, m - 300)), land, out, k, INK.magenta, DARK));
  for (const { mark, at: m, out, end } of BENDS) { for (let i = 0; i < 4; i++) chevrons(b, at(past(mark, m + i * 62)), land, out, -out, DARK, AMBER); for (let q = m + 4 * 62 + 20; q < end; q += 64) pole(b, at(past(mark, q)), land, out, STEEL, AMBER); }
  // Wo das Eis beginnt, steht auf jeder Seite eine Stange mit kaltem Licht
  for (const z of track.zones) if (z.kind === 'ice') for (const side of [-1, 1]) pole(b, at(z.s0), land, side, STEEL, ICY, 6, 9);
  return blades;
}
