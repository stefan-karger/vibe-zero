import { garage } from '../game/drivers';
import { Venue } from '../game/venue';
import type { ShipFleet } from '../render/contracts';
import { createFleet } from '../vehicles/shared/fleet';
import { VEHICLES, type Vehicle } from '../vehicles';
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
  private vehicle: Vehicle;
  private readonly garage: readonly Vehicle[];
  private readonly fleet: ShipFleet;
  private readonly config: Config;

  constructor(display: Display, vehicle: Vehicle, config: Config, first: World) {
    this.display = display;
    this.vehicle = vehicle;
    this.config = config;
    this.dice = new Dice(config.auto !== 'none');
    this.garage = garage(config.rivals);
    this.fleet = createFleet(this.garage.length ? this.garage.map((v) => v.form) : [VEHICLES[0].form], VEHICLES[0].form);
    display.scene.add(this.fleet.object);
    this.current = this.open(first);
  }

  /** Der Spieler fährt ab jetzt diesen Gleiter, auf jeder Strecke. */
  board(vehicle: Vehicle): void {
    this.vehicle = vehicle;
    for (const venue of this.built.values()) venue.board(vehicle);
  }

  /** Holt Gleiter der Gegner dazu, die inzwischen geladen sind. True, wenn es welche gab. */
  adopt(): boolean {
    return this.fleet.adopt();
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
    const { display: { renderer, scene }, vehicle, garage, fleet, config: { auto }, dice } = this;
    let venue = this.built.get(world);
    if (!venue) {
      venue = new Venue(world, { renderer, vehicle, garage, fleet, dice: dice.roll, auto });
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
