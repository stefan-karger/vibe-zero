import { Matrix4, Vector3, type PerspectiveCamera } from 'three';
import type { ShipFleet } from '../render/contracts';
import { Driver, type Course, type DriverOptions } from '../sim/driver';
import { CRUISE, type Race } from '../sim/race';
import { FIXED_DT, NEUTRAL_INPUT, ShipSim, type ShipInput } from '../sim/ship-sim';
import { Lookout } from '../sim/traffic';
import type { Track } from '../track/track';
import { DRIVERS } from './drivers';
import { Wreck } from './wreck';

interface Rival {
  sim: ShipSim;
  pilot: Driver;
  options: DriverOptions;
  eyes: Lookout | null;
  input: ShipInput;
  prev: Vector3;
  roll: number;
  gone: boolean;
  power: number;
}

/** Die Gegner: volle Fahrphysik, eigene Steuerung, dieselben Regeln wie für den Spieler. */
export class Field {
  readonly ships: readonly ShipSim[];
  /** Explosion des letzten Gegners, dem die Energie ausging. */
  readonly wreck: Wreck;
  private readonly all: Rival[] = [];
  private readonly track: Track;
  private readonly fleet: ShipFleet;
  private readonly matrix = new Matrix4();
  private readonly right = new Vector3();
  private readonly up = new Vector3();
  private readonly back = new Vector3();

  constructor(track: Track, course: Course, fleet: ShipFleet, count: number) {
    this.track = track;
    this.fleet = fleet;
    this.wreck = new Wreck(track);
    for (let i = 0; i < count; i++) {
      const sim = new ShipSim(track);
      const options: DriverOptions = {};
      this.all.push({ sim, options, eyes: null, pilot: new Driver(sim, course, options), input: { ...NEUTRAL_INPUT }, prev: new Vector3(), roll: 0, gone: false, power: 0 });
    }
    this.ships = this.all.map((r) => r.sim);
    this.reset();
  }

  /** Ab jetzt achten die Gegner auf alle anderen im Rennen. */
  join(race: Race): void {
    this.all.forEach((r, i) => { r.eyes = new Lookout(this.track, race, race.racers[i]!, r.pilot); });
  }

  /** Nach dem Aufstellen des Rennens aufrufen. */
  reset(): void {
    this.all.forEach((r, i) => {
      const { pace } = DRIVERS[i % DRIVERS.length]!;
      r.options.offset = (((i * 5) % 7) / 6) * 5 - 2;
      r.options.speedLimit = r.sim.params.maxSpeed * (0.88 + 0.12 * pace);
      r.options.boost = pace > 0.4;
      r.options.reserve = 12 + (1 - pace) * 60;
      r.pilot.reset();
      Object.assign(r.input, NEUTRAL_INPUT);
      r.prev.copy(r.sim.pos);
      r.power = r.roll = 0;
      r.gone = false;
    });
    this.wreck.blast.stop();
  }

  /** Ein Physik-Tick, wenn die Ampel grün ist. */
  step(race: Race): void {
    for (let i = 0; i < this.all.length; i++) {
      const r = this.all[i]!;
      r.prev.copy(r.sim.pos);
      if (race.racers[i]!.finish) {
        r.options.speedLimit = CRUISE;
        r.options.boost = false;
      }
      r.sim.events.length = 0;
      r.eyes?.step(FIXED_DT);
      r.sim.step(r.pilot.read(r.input));
    }
  }

  /** Ein Rempler lässt den Gegner sichtbar wanken. `side` = Seite des Stoßes. Der Spieler hat keine Nummer im Feld. */
  jolt(id: number, side: number, impact: number): void {
    const r = this.all[id];
    if (r) r.roll += side * Math.min(0.35, impact / 90);
  }

  /** Rechnet die Lage zwischen zwei Physik-Ticks aus. `revs` = Gas im Stand, solange die Ampel läuft. Danach je Kamera einmal show(). */
  place(race: Race, alpha: number, dt: number, revs: number): void {
    this.wreck.update(dt);
    for (let i = 0; i < this.all.length; i++) {
      const r = this.all[i]!;
      const { sim, prev } = r;
      if (race.racers[i]!.out && !r.gone) {
        r.gone = true;
        this.wreck.start(sim);
      }
      const want = sim.boosting ? 2 : race.phase === 'green' ? r.input.throttle : revs;
      r.power += (want - r.power) * Math.min(1, dt * 8);
      // Dieselbe weiche Schräglage wie beim Spieler
      const bank = -(sim.steer * 0.3 * Math.min(1, (sim.speed / sim.params.maxSpeed) * 1.4) + sim.lean * 0.34);
      r.roll += (bank - r.roll) * (1 - Math.exp(-9 * dt));
      const c = Math.cos(r.roll);
      const s = Math.sin(r.roll);
      this.right.crossVectors(sim.forward, sim.normal);
      this.up.copy(sim.normal).multiplyScalar(c).addScaledVector(this.right, -s);
      this.right.multiplyScalar(c).addScaledVector(sim.normal, s);
      this.back.copy(sim.forward).negate();
      const m = this.matrix.makeBasis(this.right, this.up, this.back).elements;
      // Nach einem Sturz springt der Gleiter an seinen neuen Platz, er gleitet nicht dorthin
      const t = prev.distanceToSquared(sim.pos) > 100 ? 1 : alpha;
      m[12] = prev.x + (sim.pos.x - prev.x) * t;
      m[13] = prev.y + (sim.pos.y - prev.y) * t - (race.racers[i]!.out ? 1e5 : 0);
      m[14] = prev.z + (sim.pos.z - prev.z) * t;
      this.fleet.set(i, this.matrix, r.power);
    }
  }

  /** Wählt aus, was diese Kamera sieht. */
  show(camera: PerspectiveCamera, time: number): void {
    this.fleet.commit(this.all.length, camera, time);
  }

  hide(): void {
    this.fleet.object.visible = false;
  }

  unhide(): void {
    this.fleet.object.visible = true;
  }
}
