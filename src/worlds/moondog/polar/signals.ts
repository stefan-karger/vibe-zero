import type { Track } from '../../../track/track';
import { arch } from '../../shared/arch';
import { blade, chevrons, pole, type Blade } from '../../shared/boards';
import type { Body } from '../../shared/body';
import type { Ground } from '../../shared/sunmap';
import { MARKS } from '../layout';
import { AMBER, CYAN, DARK, ICY, STEEL } from './structures';

/** Leuchtfarben der Zeichentafeln. */
export const INK = { magenta: [1.9, 0.10, 0.92], ice: [0.30, 1.75, 1.95] } as const;
/** Bogenlänge des Lichtbogens am Grat. */
export const archAt = (track: Track): number => track.sAtT(MARKS.ridge) + 60;
/** Die drei Kehren: Abschnitt, Pfeiltafeln in Metern dahinter, Seite außen (-1 = links) und wie weit die Stangen reichen. Die letzte zieht sich hinter dem Eis noch einmal zu, dort stehen zwei der vier Tafeln. */
const BENDS = [{ mark: 'first', boards: [545, 607, 669, 731], out: 1, end: 1250 }, { mark: 'bend', boards: [-10, 52, 114, 176], out: -1, end: 760 }, { mark: 'third', boards: [1210, 1272, 1844, 1904], out: 1, end: 2200 }] as const;

/** Alles, was an der Strecke den Weg weist: ein Bogen am Grat, Tafeln, Pfeile und Stangen an den Kehren, Stangen am Eis. */
export function signals(b: Body, track: Track, land: Ground): Blade[] {
  const past = (mark: keyof typeof MARKS, m: number): number => track.sAtT(MARKS[mark]) + m; const at = (s: number): ReturnType<Track['frameAt']> => track.frameAt(track.wrap(s));
  arch(b, at(archAt(track)), land, { steel: STEEL, tube: CYAN, tick: AMBER });
  // Die Tafel kündigt jede Kehre an, eine, zwei oder drei Rauten sagen, welche es ist
  const blades = BENDS.map(({ mark, boards, out }, k) => blade(b, at(past(mark, boards[0] - 300)), land, out, k, INK.magenta, DARK));
  for (const { mark, boards, out, end } of BENDS) { for (const m of boards) chevrons(b, at(past(mark, m)), land, out, -out, DARK, AMBER); for (let q = boards[1] + 82; q < end; q += 64) if (boards.every((m) => Math.abs(m - q) > 40)) pole(b, at(past(mark, q)), land, out, STEEL, AMBER); }
  // Wo das Eis beginnt, steht auf jeder Seite eine Stange mit kaltem Licht
  for (const z of track.zones) if (z.kind === 'ice') for (const side of [-1, 1]) pole(b, at(z.s0), land, side, STEEL, ICY, 6, 9);
  return blades;
}
