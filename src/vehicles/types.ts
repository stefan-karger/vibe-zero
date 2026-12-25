import type { Pack } from '../audio/stock';
import type { ShipParams } from '../sim/params';
import type { Form } from './shared/form';

/** Ein Gleiter mit allem, was zu ihm gehört. Jeder hat seinen eigenen Ordner. */
export interface Vehicle {
  /** Kurzname für Adresse und Speicher. */
  id: string;
  name: string;
  /** Ein Satzfetzen für die Auswahl. */
  trait: string;
  /** Startnummer des Spielers, auch in der Ergebnisliste. */
  number: string;
  /** Farbe des Spielers auf der Karte und in der Ergebnisliste. */
  color: string;
  /** Um so viele Meter hält die Kamera mehr Abstand, damit ein langes Heck ganz im Bild ist. */
  room: number;
  /** Lack und Carbon seiner Trümmer, linear. Was öfter vorkommt, steht öfter in der Liste. */
  debris: readonly (readonly [number, number, number])[];
  handling: ShipParams;
  form: Form;
  /** Sein Triebwerk `engine-<id>` und wie er in der Auswahl hereinrollt, `roll-<id>`. */
  sound: Pack;
}
