import { Track } from '../track/track';
import { MIRAGE } from './mirage';
import { MOONDOG } from './moondog';
import { NIGHTPOUR } from './nightpour';
import { SALTGLASS } from './saltglass';
import type { World } from './types';

export type { World } from './types';

/** Alle Strecken in der Reihenfolge der Auswahl. Die erste kommt, solange noch keine gewählt wurde. */
export const WORLDS: readonly World[] = [SALTGLASS, MIRAGE, NIGHTPOUR];
/** Dazu die Strecken im Bau. Nur `?track=` führt zu ihnen, geprüft werden sie wie alle anderen. */
export const ALL_WORLDS: readonly World[] = [...WORLDS, MOONDOG];

const tracks = new Map<World, Track>();
/** Die Strecke einer Welt, nur einmal gerechnet: Karte, Rennen und Umgebung teilen sie sich. */
export function trackOf(world: World): Track {
  const track = tracks.get(world) ?? new Track(world.layout);
  tracks.set(world, track);
  return track;
}
