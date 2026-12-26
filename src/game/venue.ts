import { Group, type IUniform, type Mesh, type Object3D, type PerspectiveCamera, type ShaderMaterial, type WebGLRenderer } from 'three';
import type { Environment, ShipFleet } from '../render/contracts';
import { shared } from '../render/shading';
import { StartLights } from '../render/start-lights';
import { createTrackVisual } from '../render/track-mesh';
import { Autopilot } from '../sim/autopilot';
import { courseOf, Driver } from '../sim/driver';
import { CRUISE, Race, type Racer } from '../sim/race';
import { ShipSim } from '../sim/ship-sim';
import { Lookout } from '../sim/traffic';
import type { Track } from '../track/track';
import type { Vehicle } from '../vehicles/types';
import { trackOf, type World } from '../worlds';
import { Field } from './field';
import { Wreck } from './wreck';

export interface Guests {
  renderer: WebGLRenderer;
  /** Der Gleiter des Spielers. */
  vehicle: Vehicle;
  /** Die der Gegner, und die Flotte, die sie zeichnet. Sie fahren auf jeder Strecke dieselben. */
  garage: readonly Vehicle[];
  fleet: ShipFleet;
  dice: () => number;
  /** Wer statt des Spielers fährt: niemand, der geübte Fahrer oder die ruhige Messfahrt. */
  auto: 'none' | 'race' | 'calm';
}

/** Eine aufgebaute Strecke mit allem, was nur zu ihr gehört: Welt, Fahrbahn, Ampel, Gegner, Rennen und der Gleiter des Spielers. */
export class Venue {
  readonly world: World;
  readonly track: Track;
  /** Alles Sichtbare. Kommt zum Betreten in die Szene. */
  readonly object = new Group();
  readonly environment: Environment;
  readonly trackVisual: ReturnType<typeof createTrackVisual>;
  readonly lights: StartLights;
  wreck: Wreck;
  readonly sim: ShipSim;
  pilot!: Autopilot | Driver | null;
  readonly field: Field;
  readonly race: Race;
  /** Der Spieler startet als Letzter: Überholen macht mehr Spaß als überholt zu werden, und in Kurve 1 fährt ihm niemand hinein. */
  readonly me: Racer;
  /** Im Ziel übernimmt der Autopilot das Steuer. */
  cruise!: Driver;
  cruiseEyes!: Lookout;
  private readonly renderer: WebGLRenderer;
  private readonly auto: Guests['auto'];
  private vehicle: Vehicle;

  constructor(world: World, { renderer, vehicle, garage, fleet, dice, auto }: Guests) {
    this.world = world;
    this.renderer = renderer;
    this.auto = auto;
    this.vehicle = vehicle;
    const track = this.track = trackOf(world);
    this.object.name = world.id;
    this.object.matrixAutoUpdate = false;
    this.environment = world.build(this.object, track);
    track.solid = this.environment.solid;
    this.trackVisual = createTrackVisual(track, this.environment.road);
    this.lights = new StartLights(track);
    this.wreck = new Wreck(track, vehicle);
    this.sim = new ShipSim(track, vehicle.handling);
    this.field = new Field(track, garage, fleet, dice);
    this.field.footing.sun = this.environment.sun ?? null;
    this.race = new Race(track, [...this.field.ships, this.sim]);
    this.me = this.race.racers.at(-1)!;
    this.field.join(this.race);
    this.crew();
    this.object.add(this.trackVisual.object, this.wreck.blast.object, ...this.field.wrecks.map((w) => w.blast.object), this.lights.object);
    this.bake();
  }

  /** Der Spieler steigt in einen anderen Gleiter. Danach muss das Rennen neu aufgestellt werden. */
  board(vehicle: Vehicle): void {
    if (vehicle === this.vehicle) return;
    this.vehicle = vehicle;
    this.sim.params = vehicle.handling;
    this.sim.reset();
    const old = this.wreck.blast.object;
    this.wreck = new Wreck(this.track, vehicle);
    old.removeFromParent();
    release(old);
    this.object.add(this.wreck.blast.object);
    this.crew();
  }

  /** Wer für den Spieler lenkt, kennt die Linie für dessen Fahrwerte. */
  private crew(): void {
    const { auto, track, sim, race, me } = this;
    const course = courseOf(track, sim.params);
    this.pilot = auto === 'none' ? null : auto === 'calm' ? new Autopilot(sim) : new Driver(sim, course, { boost: true });
    this.cruise = new Driver(sim, course, { speedLimit: CRUISE });
    this.cruiseEyes = new Lookout(track, race, me, this.cruise);
  }

  /** Welt, Fahrbahn und Tor für ein Bild aus dieser Kamera. `lamps` und `clock` wie bei StartLights. */
  draw(camera: PerspectiveCamera, dt: number, time: number, lamps: number, clock: number): void {
    this.environment.update(camera, dt, time, this.race);
    this.environment.light(this.sim.local, dt);
    this.trackVisual.update(camera);
    this.lights.update(lamps, clock);
    shared.uTime.value = time;
  }

  /** Aufnahmen, die nur auf der Grafikkarte liegen. Auch nötig, wenn sie alles vergessen hat. */
  bake(): void {
    this.environment.bake?.(this.renderer, this.trackVisual.object);
  }

  /** Gibt den Speicher auf der Grafikkarte frei. Danach ist die Strecke nicht mehr zu gebrauchen. */
  dispose(): void {
    this.object.removeFromParent();
    release(this.object);
    this.environment.dispose();
  }
}

/** Gibt alle Netze, Materialien und Bilder unter `root` frei. Was sich alle Strecken teilen, bleibt. */
function release(root: Object3D): void {
  const common = new Set<IUniform>(Object.values(shared));
  root.traverse((o) => {
    const { geometry, material } = o as Partial<Mesh>;
    geometry?.dispose();
    for (const m of [material ?? []].flat()) {
      for (const u of Object.values((m as Partial<ShaderMaterial>).uniforms ?? {})) if (!common.has(u) && u.value?.isTexture) u.value.dispose();
      m.dispose();
    }
    (o as Partial<{ dispose(): void }>).dispose?.();
  });
}
