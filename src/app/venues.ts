import { Venue } from '../game/venue';
import type { ShipFleet } from '../render/contracts';
import { createFleet } from '../vehicles/shared/fleet';
import type { Vehicle } from '../vehicles/types';
import type { World } from '../worlds';
import type { Config } from './config';
import type { Display } from './display';
import { loadBest } from './storage';

/** Aufgebaute Strecken. Während der Auswahl bleiben am Rechner alle stehen, die schon zu sehen waren, dann wechseln sie ohne Wartezeit. */
export class Venues {
  /** Die Strecke, die gerade zu sehen ist. */
  current: Venue;
  readonly dice: Dice;
  private readonly built = new Map<World, Venue>();
  private readonly display: Display;
  private readonly vehicle: Vehicle;
  private readonly fleet: ShipFleet;
  private readonly config: Config;

  constructor(display: Display, vehicle: Vehicle, config: Config, first: World) {
    this.display = display;
    this.vehicle = vehicle;
    this.config = config;
    this.dice = new Dice(config.auto !== 'none');
    this.fleet = createFleet(Array.from({ length: Math.max(1, config.rivals) }, () => vehicle.form), vehicle.form);
    display.scene.add(this.fleet.object);
    this.current = this.open(first);
  }

  /** Wechselt die Strecke. Das dauert beim ersten Mal über eine Sekunde, darum nur hinter der Abblende. `alone`: Mehr als eine zugleich ist hier zu viel. */
  enter(to: World, alone: boolean): void {
    this.current.object.removeFromParent();
    if (alone) this.letGo();
    this.current = this.open(to);
  }

  /** Gibt alle Strecken frei, die gerade nicht zu sehen sind. */
  letGo(): void {
    for (const [world, venue] of this.built) {
      if (venue.object.parent) continue;
      venue.dispose();
      this.built.delete(world);
    }
  }

  /** Nimmt neu auf, was nur auf der Grafikkarte lag. Nötig, wenn sie alles vergessen hat. */
  bake(): void {
    for (const venue of this.built.values()) venue.bake();
  }

  /** Holt eine Strecke in die Szene, beim ersten Mal wird sie gebaut. */
  private open(world: World): Venue {
    const { display: { renderer, scene }, vehicle, fleet, config: { rivals, auto }, dice } = this;
    let venue = this.built.get(world);
    if (!venue) {
      venue = new Venue(world, { renderer, vehicle, fleet, rivals, dice: dice.roll, auto });
      venue.sim.bestLap = loadBest(world.bestKey);
      this.built.set(world, venue);
    }
    scene.add(venue.object);
    venue.environment.enter();
    return venue;
  }
}

const SEED = 7;

/** Tagesform und Fehler der Gegner sind Zufall. Mit `fixed` würfelt er immer dasselbe, sonst wäre keine Messung wiederholbar. */
class Dice {
  readonly roll: () => number;
  private seed = SEED;

  constructor(fixed: boolean) {
    this.roll = fixed ? () => (this.seed = (this.seed * 16807) % 2147483647) / 2147483647 : Math.random;
  }

  /** Vor jedem neuen Rennen. */
  rewind(): void {
    this.seed = SEED;
  }
}
