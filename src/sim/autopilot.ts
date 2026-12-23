import { Vector3 } from 'three';
import { createFrame, createSurfacePoint } from '../track/track';
import type { ShipInput, ShipSim } from './ship-sim';

export interface AutopilotOptions {
  /** Boostet auf Geraden, solange Energie da ist. */
  boost?: boolean;
  /** So viel Energie behält er dabei mindestens, ohne Angabe 45. */
  reserve?: number;
  /** Obergrenze für das Tempo, undefined = Vollgas. */
  speedLimit?: number;
  /** Gewünschte Querlage als Anteil der halben Fahrbahnbreite, -1..1. */
  lane?: number;
}

/** Einfacher Fahrer für Tests, Abstimmung und die Demo (?auto). Kennt nur die Mittellinie. */
export class Autopilot {
  private readonly sim: ShipSim;
  readonly options: AutopilotOptions;
  private readonly frame = createFrame();
  private readonly surf = createSurfacePoint();
  private readonly d = new Vector3();
  private readonly right = new Vector3();

  constructor(sim: ShipSim, options: AutopilotOptions = {}) {
    this.sim = sim;
    this.options = options;
  }

  read(out: ShipInput): ShipInput {
    const { sim, options } = this;
    const v = sim.speed;
    const look = 35 + v * 0.32;
    sim.track.frameAt(sim.local.s + look, this.frame);
    sim.track.surface(this.frame, ((options.lane ?? 0) * this.frame.width) / 2, 1, this.surf);
    this.d.subVectors(this.surf.pos, sim.pos);
    this.d.addScaledVector(sim.normal, -this.d.dot(sim.normal)).normalize();
    this.right.crossVectors(sim.forward, sim.normal);
    const err = Math.atan2(this.d.dot(this.right), this.d.dot(sim.forward));
    // Pure Pursuit: Drehrate = 2 v sin(err) / look
    const want = (2 * Math.max(v, 20) * Math.sin(err)) / look;
    const steer = Math.max(-1, Math.min(1, want / 0.95));
    out.steer = steer;
    out.leanRight = want > 1.05;
    out.leanLeft = want < -1.05;
    out.drift = false;
    const limited = options.speedLimit !== undefined && v > options.speedLimit;
    out.throttle = limited ? 0 : 1;
    out.brake = 0;
    out.boost = Boolean(options.boost) && sim.grounded && !sim.boosting && sim.energy > (options.reserve ?? 45)
      && Math.abs(want) < 0.25 && v > sim.params.maxSpeed * 0.8;
    return out;
  }
}
