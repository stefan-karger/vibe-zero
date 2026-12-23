import type { Object3D } from 'three';
import type { Environment } from './render/contracts';
import { createDesert } from './render/desert/desert';
import { createEnvironment } from './render/environment';
import { saltglassBarrage, type TrackLayout } from './track/layout';
import { mirageMeridian } from './track/mirage';
import { Track } from './track/track';

/** Eine Strecke mit allem, was zu ihr gehört. */
export interface World {
  id: 'saltglass' | 'mirage';
  layout: TrackLayout;
  /** Ort, wie er unter dem Namen der Strecke steht. */
  place: string;
  /** Hier liegt die Bestzeit. */
  bestKey: string;
  /** Blick für die Auswahl: von einer Stelle neben der Strecke auf eine auf ihr, dazu der Öffnungswinkel in Grad. */
  view: { from: Spot; at: Spot; fov: number };
  build(scene: Object3D, track: Track): Environment;
}
type Spot = readonly [number, number, number];

export const WORLDS: readonly World[] = [
  { id: 'saltglass', layout: saltglassBarrage, place: 'Saltglass City', bestKey: 'vibe-zero.best.saltglass-barrage.v1', view: { from: [2150, 120, 240], at: [2236, 85, -300], fov: 60 }, build: createEnvironment },
  { id: 'mirage', layout: mirageMeridian, place: 'Neo Dubai', bestKey: 'vibe-zero.best.mirage-meridian.v1', view: { from: [-985, 80, -815], at: [-410, 255, -440], fov: 60 }, build: createDesert },
];

const tracks = new Map<World, Track>();
/** Die Strecke einer Welt, nur einmal gerechnet: Karte, Rennen und Umgebung teilen sie sich. */
export function trackOf(world: World): Track {
  const track = tracks.get(world) ?? new Track(world.layout);
  tracks.set(world, track);
  return track;
}
