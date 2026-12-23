import type { Scene } from 'three';
import type { Environment } from './render/contracts';
import { createDesert } from './render/desert/desert';
import { createEnvironment } from './render/environment';
import { saltglassBarrage, type TrackLayout } from './track/layout';
import { mirageMeridian } from './track/mirage';
import type { Track } from './track/track';

/** Eine Strecke mit allem, was zu ihr gehört. */
export interface World {
  id: 'saltglass' | 'mirage';
  layout: TrackLayout;
  /** Ort, wie er unter dem Namen der Strecke steht. */
  place: string;
  /** Hier liegt die Bestzeit. */
  bestKey: string;
  build(scene: Scene, track: Track): Environment;
}

export const WORLDS: readonly World[] = [
  { id: 'saltglass', layout: saltglassBarrage, place: 'Saltglass', bestKey: 'vibe-zero.best.saltglass-barrage.v1', build: createEnvironment },
  { id: 'mirage', layout: mirageMeridian, place: 'Neo Dubai', bestKey: 'vibe-zero.best.mirage-meridian.v1', build: createDesert },
];
