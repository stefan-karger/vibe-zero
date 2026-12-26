import type { Track } from '../../../track/track';
import { blade, chevrons, type Blade } from '../../shared/boards';
import type { Body } from '../../shared/body';
import type { Ground } from '../../shared/sunmap';
import { MARKS } from '../layout';
import { AMBER, DARK } from './looks';

const MAGENTA = [1.9, 0.10, 0.92] as const;
/** Was als Nächstes kommt: eine Raute vor der Röhre, zwei vor der Brücke ohne Banden, drei vor dem Looping. Meter bis dorthin. */
const AHEAD = [{ mark: 'tubeIn', m: 560, side: -1 }, { mark: 'bridge', m: 180, side: -1 }, { mark: 'loopIn', m: 265, side: -1 }] as const;
/** Die zwei engsten Kurven ohne Bau daneben. `mark` liegt am Ausgang, die Tafeln stehen so viele Meter davor, außen. */
const BENDS = [{ mark: 'return', boards: [560, 500, 440, 380], out: -1 }, { mark: 'canyon', boards: [640, 580, 520, 460], out: 1 }] as const;

/** Was an der Strecke den Weg weist: drei Zeichentafeln und zweimal Pfeile. Sonst bleibt die Wüste leer. */
export function signals(b: Body, track: Track, land: Ground): Blade[] {
  const before = (mark: keyof typeof MARKS, m: number): ReturnType<Track['frameAt']> => track.frameAt(track.wrap(track.sAtT(MARKS[mark]) - m));
  for (const { mark, boards, out } of BENDS) for (const m of boards) chevrons(b, before(mark, m), land, out, -out, DARK, AMBER);
  return AHEAD.map(({ mark, m, side }, k) => blade(b, before(mark, m), land, side, k, MAGENTA, DARK));
}
