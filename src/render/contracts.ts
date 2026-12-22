import type { Object3D, PerspectiveCamera, Vector3 } from 'three';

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
}

export interface Environment {
  /** Zeigt von der Szene zur Sonne. */
  sunDirection: Vector3;
  update(camera: PerspectiveCamera, dt: number, time: number): void;
}
