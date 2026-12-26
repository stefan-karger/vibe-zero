import type { Object3D } from 'three';
import type { Song } from '../audio/songs';
import type { Pack } from '../audio/stock';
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
  /** Farbe, die für diese Strecke steht: im Zeichen des Cups und im Zwischenstand. */
  tint: string;
  /** Hier liegt die Bestzeit. */
  bestKey: string;
  /** Blick für die Auswahl: von einer Stelle neben der Strecke auf eine auf ihr, dazu der Öffnungswinkel in Grad. */
  view: { from: Spot; at: Spot; fov: number };
  /** Wo am Starttor das Schild hängt: Höhe über der Fahrbahn, Abstand vor der Linie, Breite und Höhe, in Metern. Auf dem Startbildschirm steht dort der Name des Spiels. */
  gate: { high: number; out: number; wide: number; tall: number };
  /** Bei jedem Besuch ist das nächste an der Reihe. */
  songs: readonly [Song, ...Song[]];
  /** Wie es hier klingt: `air-<id>` immer, `stray-<id>` ab und zu, `crowd-<id>` im Ziel, `stands-<id>` bei den Zuschauern, `hazard-<id>` auf Eis und in der Hitze, `wake-<id>`, wenn sich die Strecke im Rennen ändert. */
  sound: Pack;
  /** Was im Display steht, wenn sich die Strecke in der zweiten und in der dritten Runde des Führenden ändert: Meldung und Zeile darunter. */
  news?: readonly (readonly [string, string])[];
  build(scene: Object3D, track: Track): Environment;
}
