import type { ShipFleet, ShipModel } from '../render/contracts';
import type { ShipParams } from '../sim/params';

/** Ein Gleiter mit allem, was zu ihm gehört. Jeder hat seinen eigenen Ordner. */
export interface Vehicle {
  /** Startnummer des Spielers, auch in der Ergebnisliste. */
  number: string;
  /** Farbe des Spielers auf der Karte und in der Ergebnisliste. */
  color: string;
  /** Lack und Carbon seiner Trümmer, linear. Was öfter vorkommt, steht öfter in der Liste. */
  debris: readonly (readonly [number, number, number])[];
  handling: ShipParams;
  createModel(): ShipModel;
  /** Dieselbe Form viele Male, in den Farben der Gegner. */
  createFleet(capacity: number): ShipFleet;
  /** Wartet auf die Texturen. */
  ready(): Promise<unknown>;
}
