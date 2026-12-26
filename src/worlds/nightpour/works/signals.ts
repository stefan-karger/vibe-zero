import type { Track } from '../../../track/track';
import { blade, chevrons, type Blade } from '../../shared/boards';
import type { Body } from '../../shared/body';
import type { Ground } from '../../shared/sunmap';
import { MARKS } from '../layout';
import { AMBER, DARK } from './structures';

const MAGENTA = [1.9, 0.10, 0.92] as const;
/** Die drei weiten Kurven, alle nach rechts: Abschnitt und Pfeiltafeln in Metern dahinter. Vor der ersten steht schon die Hitzetafel, darum trägt sie keine Pfeile. */
const BENDS = [{ mark: 'tower', boards: [], ahead: 420 }, { mark: 'hall', boards: [560, 622, 684, 746], ahead: -260 }, { mark: 'home', boards: [60, 122, 184, 246], ahead: 240 }] as const;

/** Was an der Strecke den Weg weist: vor jeder weiten Kurve eine Zeichentafel mit einer, zwei oder drei Rauten, außen in den beiden kalten Kurven Pfeile. */
export function signals(b: Body, track: Track, land: Ground): Blade[] {
  const at = (mark: keyof typeof MARKS, m: number): ReturnType<Track['frameAt']> => track.frameAt(track.wrap(track.sAtT(MARKS[mark]) + m));
  for (const { mark, boards } of BENDS) for (const m of boards) chevrons(b, at(mark, m), land, -1, 1, DARK, AMBER);
  return BENDS.map(({ mark, ahead }, k) => blade(b, at(mark, -ahead), land, -1, k, MAGENTA, DARK));
}
