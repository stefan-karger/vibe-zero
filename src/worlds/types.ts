import type { Object3D } from 'three';
import type { Song } from '../audio/songs';
import type { Environment } from '../render/contracts';
import type { TrackLayout } from '../track/layout';
import type { Track } from '../track/track';

type Spot = readonly [number, number, number];

/** Eine Strecke mit allem, was zu ihr gehört. Jede hat ihren eigenen Ordner, die Liste steht in index.ts. */
export interface World {
  /** Kurzname für Adresse und Speicher. */
  id: string;
  layout: TrackLayout;
  /** Ort, wie er unter dem Namen der Strecke steht. */
  place: string;
  /** Hier liegt die Bestzeit. */
  bestKey: string;
  /** Blick für die Auswahl: von einer Stelle neben der Strecke auf eine auf ihr, dazu der Öffnungswinkel in Grad. */
  view: { from: Spot; at: Spot; fov: number };
  /** Bei jedem Besuch ist das nächste an der Reihe. */
  songs: readonly [Song, ...Song[]];
  build(scene: Object3D, track: Track): Environment;
}
