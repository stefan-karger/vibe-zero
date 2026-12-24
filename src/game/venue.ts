import { Group, type IUniform, type Mesh, type Object3D, type ShaderMaterial, type WebGLRenderer } from 'three';
import type { Environment, ShipFleet } from '../render/contracts';
import { shared } from '../render/shading';
import { StartLights } from '../render/start-lights';
import { createTrackVisual } from '../render/track-mesh';
import { Autopilot } from '../sim/autopilot';
import { createCourse, Driver } from '../sim/driver';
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
  vehicle: Vehicle;
  /** Die Gleiter der Gegner fahren auf jeder Strecke dieselben. */
  fleet: ShipFleet;
  rivals: number;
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
  readonly wreck: Wreck;
  readonly sim: ShipSim;
  readonly pilot: Autopilot | Driver | null;
  readonly field: Field;
  readonly race: Race;
  /** Der Spieler startet als Letzter: Überholen macht mehr Spaß als überholt zu werden, und in Kurve 1 fährt ihm niemand hinein. */
  readonly me: Racer;
  /** Im Ziel übernimmt der Autopilot das Steuer. */
  readonly cruise: Driver;
  readonly cruiseEyes: Lookout;
  private readonly renderer: WebGLRenderer;

  constructor(world: World, { renderer, vehicle, fleet, rivals, dice, auto }: Guests) {
    this.world = world;
    this.renderer = renderer;
    const track = this.track = trackOf(world);
    this.object.name = world.id;
    this.object.matrixAutoUpdate = false;
    this.environment = world.build(this.object, track);
    track.solid = this.environment.solid;
    this.trackVisual = createTrackVisual(track, this.environment.road);
    this.lights = new StartLights(track);
    this.wreck = new Wreck(track, vehicle);
    this.sim = new ShipSim(track, vehicle.handling);
    const course = createCourse(track, vehicle.handling);
    this.pilot = auto === 'none' ? null : auto === 'calm' ? new Autopilot(this.sim) : new Driver(this.sim, course, { boost: true });
    this.field = new Field(track, course, fleet, vehicle, rivals, dice);
    this.race = new Race(track, [...this.field.ships, this.sim]);
    this.me = this.race.racers.at(-1)!;
    this.field.join(this.race);
    this.cruise = new Driver(this.sim, course, { speedLimit: CRUISE });
    this.cruiseEyes = new Lookout(track, this.race, this.me, this.cruise);
    this.object.add(this.trackVisual.object, this.wreck.blast.object, ...this.field.wrecks.map((w) => w.blast.object), this.lights.object);
    this.bake();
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
