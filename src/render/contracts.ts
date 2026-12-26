import type { Matrix4, Object3D, PerspectiveCamera, Vector3, WebGLRenderer } from 'three';
import type { TrackLocal } from '../track/track';
import type { Sun } from './shadows';
import type { RoadLook } from './track-mesh';
import type { RacePhase } from '../sim/race';

/** Alles, was das Gleitermodell pro Bild über den Zustand der Simulation wissen muss. */
export interface ShipVisualState {
  /** 0..1 */
  throttle: number;
  /** 0..1, klingt nach dem Boost weich aus. */
  boost: number;
  /** 0..1 */
  brake: number;
  /** -1 links .. 1 rechts */
  steer: number;
  /** -1 links .. 1 rechts, Seitenschub */
  lean: number;
  /** Tempo relativ zur Höchstgeschwindigkeit ohne Boost, im Boost bis etwa 1.45. */
  speed: number;
  airborne: boolean;
  /** Warnung bei wenig Energie: 0 keine, 1 niedrig, 2 kritisch. */
  alarm?: number;
  /** Takt der Warnung, 0 im Tal bis 1 auf dem Gipfel. */
  pulse?: number;
}

/**
 * Lokale Achsen: vorne = -Z, oben = +Y, rechts = +X. Ursprung im Schwerpunkt.
 * Rollen, Nicken und Schweben macht der Aufrufer über das Elternobjekt.
 */
export interface ShipModel {
  object: Object3D;
  /** Austrittspunkte der Triebwerke in lokalen Koordinaten, für Partikel. */
  nozzles: readonly Vector3[];
  update(state: ShipVisualState, dt: number, time: number): void;
  /** Fertig, wenn alle Bilder da sind oder endgültig fehlen. */
  readonly ready: Promise<unknown>;
  /** Gibt den Speicher auf der Grafikkarte frei. Danach ist er nicht mehr zu gebrauchen. */
  dispose(): void;
}

/** Viele Gleiter auf einmal, als Instanzen mit Detailstufen: die Gegner. */
export interface ShipFleet {
  object: Object3D;
  /** Nimmt Bauarten auf, die inzwischen geladen sind. True, wenn eine dazukam: Das kostet beim ersten Bild danach Zeit, also nur hinter der Blende. */
  adopt(): boolean;
  /** Weltlage und Triebwerksleistung (0..1, im Boost bis 2) eines Gleiters. `harm` = Helligkeit seiner roten Warnung, 0 = er hat noch genug Energie. `spot` = wo sein Schatten liegt, null ohne. */
  set(index: number, matrix: Matrix4, power: number, harm: number, spot: Float32Array | null, sun: Sun | null): void;
  /** Einmal pro Bild nach allen set()-Aufrufen: sortiert in Detailstufen und lädt die Puffer hoch. */
  commit(count: number, camera: PerspectiveCamera, time: number): void;
}

/** Wie weit das Rennen ist, siehe `Race`: seine Stufe und seit wie vielen Sekunden sie gilt. */
export interface Progress { readonly stage: number; readonly since: number; readonly phase: RacePhase }

export interface Finale {
  readonly at: number;
  /** Seine Röhren leuchten in dieser Farbe (#rrggbb), erst `share` 0 dunkel, dann von den Füßen bis zum Scheitel. Null: wieder wie im Rennen. */
  light(color: string | null, share?: number): void;
}

export interface Environment {
  /** Setzt, was sich alle Materialien teilen: Luft und Schein. Nach dem Bau und nach jedem Wechsel der Strecke oder des Bildschirms: Danach steht alles sofort so, wie es soll. */
  enter(): void;
  /** Aussehen der Fahrbahn. */
  road: RoadLook;
  /** Nimmt einmal auf, was sich nie ändert, sobald alles steht: vor dem ersten Bild und wenn die Grafikkarte alles vergessen hat. */
  bake?(renderer: WebGLRenderer, road: Object3D): void;
  /** Was am Himmel steht und Schatten wirft. */
  readonly sun?: Sun;
  /** Führt das Licht am Gleiter nach. `at` = seine Lage auf der Strecke. */
  light(at: TrackLocal, dt: number): void;
  update(camera: PerspectiveCamera, dt: number, time: number, race: Progress): void;
  /** Steckt dieser Punkt in einem Haus, einem Pfeiler oder einer Hochstraße? */
  solid(at: Vector3): boolean;
  /** So viele Meter weit sieht der Rückspiegel hier, wenn das Übliche nicht reicht. */
  readonly rear?: number;
  /** Bögen und Ringe dicht um die Fahrbahn, als Bogenlängen. Wer hindurchfliegt, hört sie vorbeizischen. */
  readonly arches: readonly number[];
  /** Hier stehen Zuschauer. */
  readonly stands: readonly Vector3[];
  /** Bogen für die Siegerehrung: wo er steht, als Bogenlänge. Nur auf der letzten Strecke des Cups. */
  readonly finale?: Finale;
  /** Gibt frei, was an keinem Netz hängt. Um Netze, Materialien und ihre Bilder kümmert sich der Aufrufer. */
  dispose(): void;
}
