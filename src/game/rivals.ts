import { Matrix4, Vector3, type PerspectiveCamera } from 'three';
import type { ShipFleet } from '../render/contracts';
import { Autopilot, type AutopilotOptions } from '../sim/autopilot';
import { NEUTRAL_INPUT, ShipSim, type ShipInput } from '../sim/ship-sim';
import type { Track } from '../track/track';

interface Rival {
  sim: ShipSim;
  pilot: Autopilot;
  options: AutopilotOptions;
  input: ShipInput;
  prev: Vector3;
  /** Gewünschter Abstand zum Spieler in Metern entlang der Strecke. */
  offset: number;
  power: number;
}

/**
 * Lasttest mit vielen Gleitern (?rivals=19): volle Fahrphysik und eigene Steuerung, aber noch
 * ohne Berührungen untereinander. Sie halten sich um den Spieler herum, damit immer möglichst
 * viele gleichzeitig im Bild sind.
 */
export class Rivals {
  private readonly all: Rival[] = [];
  private readonly track: Track;
  private readonly fleet: ShipFleet;
  private readonly matrix = new Matrix4();
  private readonly right = new Vector3();
  private readonly up = new Vector3();
  private readonly back = new Vector3();

  constructor(track: Track, fleet: ShipFleet, count: number) {
    this.track = track;
    this.fleet = fleet;
    for (let i = 0; i < count; i++) {
      const sim = new ShipSim(track);
      const options: AutopilotOptions = { lane: (((i * 5) % 7) / 6) * 1.2 - 0.6 };
      this.all.push({
        sim, options, pilot: new Autopilot(sim, options), input: { ...NEUTRAL_INPUT }, prev: new Vector3(),
        offset: 14 + i * 11 - (i % 4 === 3 ? i * 14 : 0), power: 0,
      });
    }
    this.reset();
  }

  reset(): void {
    for (const r of this.all) {
      r.sim.reset();
      r.sim.placeAt(this.track.wrap(this.track.startS + r.offset), r.options.lane!, 0);
      r.prev.copy(r.sim.pos);
      r.power = 0;
    }
  }

  step(player: ShipSim): void {
    const max = player.params.maxSpeed;
    for (let i = 0; i < this.all.length; i++) {
      const r = this.all[i]!;
      const gap = this.track.delta(player.local.s, r.sim.local.s) - r.offset;
      if (r.sim.lost || Math.abs(gap) > 500) {
        r.sim.reset();
        r.sim.placeAt(this.track.wrap(player.local.s + r.offset), r.options.lane!, player.speed);
      }
      r.prev.copy(r.sim.pos);
      r.options.speedLimit = Math.min(max * 1.05, Math.max(30, player.speed - gap * 0.9));
      r.pilot.read(r.input);
      r.input.boost = gap < -60 && r.sim.grounded && !r.sim.boosting;
      r.sim.step(r.input);
      r.sim.events.length = 0;
    }
  }

  /** Rechnet die Lage zwischen zwei Physik-Ticks aus. Danach je Kamera einmal show(). */
  place(alpha: number, dt: number): void {
    for (let i = 0; i < this.all.length; i++) {
      const { sim, prev } = this.all[i]!;
      const r = this.all[i]!;
      r.power += ((sim.boosting ? 2 : r.input.throttle) - r.power) * Math.min(1, dt * 8);
      const roll = -(sim.steer * 0.3 + sim.lean * 0.34);
      const c = Math.cos(roll);
      const s = Math.sin(roll);
      this.right.crossVectors(sim.forward, sim.normal);
      this.up.copy(sim.normal).multiplyScalar(c).addScaledVector(this.right, -s);
      this.right.multiplyScalar(c).addScaledVector(sim.normal, s);
      this.back.copy(sim.forward).negate();
      const m = this.matrix.makeBasis(this.right, this.up, this.back).elements;
      m[12] = prev.x + (sim.pos.x - prev.x) * alpha;
      m[13] = prev.y + (sim.pos.y - prev.y) * alpha;
      m[14] = prev.z + (sim.pos.z - prev.z) * alpha;
      this.fleet.set(i, this.matrix, r.power);
    }
  }

  /** Wählt aus, was diese Kamera sieht. */
  show(camera: PerspectiveCamera, time: number): void {
    this.fleet.commit(this.all.length, camera, time);
  }
}
