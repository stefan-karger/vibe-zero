import { Matrix4, Vector3 } from 'three';
import { Explosion } from '../render/explosion';
import type { ShipSim } from '../sim/ship-sim';
import { createFrame, createSurfacePoint, type Track } from '../track/track';
import type { Vehicle } from '../vehicles/types';

/** Unter einem Sturz liegt kein Boden, von dem etwas abspringt. */
const NO_FLOOR = -1000;
/** So weit weicht die Kamera vor einem Aufprall zurück und steigt dabei, in Metern. */
const RETREAT = { back: 13, up: 2.5, rate: 2.6 } as const;

/**
 * Unglücksstelle. Auf der Fahrbahn rollt die Explosion mit dem letzten Schwung aus, statt bei 1000 km/h stehen zu bleiben.
 * In der Luft fällt sie weiter, und wo der Gleiter gegen etwas geprallt ist, bleibt sie dort.
 */
export class Wreck {
  readonly blast: Explosion;
  /** Worauf die Kamera schaut: Ort, Richtung, Hochachse und Bewegung. */
  readonly pos = new Vector3();
  readonly ahead = new Vector3();
  readonly up = new Vector3();
  readonly vel = new Vector3();
  private readonly track: Track;
  private readonly hover: number;
  private readonly frame = createFrame();
  private readonly at = createSurfacePoint();
  private readonly basis = new Matrix4();
  private readonly right = new Vector3();
  private readonly back = new Vector3();
  private s = 0;
  private u = 0;
  private speed = 0;
  private free = false;
  private stuck = false;

  constructor(track: Track, { handling, debris }: Pick<Vehicle, 'handling' | 'debris'>) {
    this.track = track;
    this.hover = handling.hoverHeight;
    this.blast = new Explosion(this.hover, debris);
  }

  start(sim: ShipSim): void {
    this.free = !sim.grounded;
    this.stuck = this.free && sim.vel.lengthSq() === 0;
    this.s = sim.local.s;
    this.u = sim.local.u;
    this.speed = sim.vel.dot(sim.local.frame.tangent);
    this.vel.copy(sim.vel);
    if (this.free) {
      this.blast.object.position.copy(sim.pos);
      this.up.set(0, 1, 0);
      this.ahead.copy(sim.forward).setY(0).normalize();
    }
    this.blast.fire(this.free ? NO_FLOOR : undefined);
  }

  update(dt: number): void {
    const { blast, frame, at } = this;
    if (!blast.active) return;
    if (this.free) {
      this.vel.multiplyScalar(Math.exp(-2.4 * dt));
      blast.object.position.addScaledVector(this.vel, dt);
      this.pos.copy(blast.object.position);
      if (this.track.solid?.(this.pos)) this.vel.set(0, 0, 0);
      if (this.stuck) {
        const away = 1 - Math.exp(-RETREAT.rate * blast.age);
        this.pos.addScaledVector(this.ahead, -RETREAT.back * away).addScaledVector(this.up, RETREAT.up * away);
      }
    } else {
      this.speed *= Math.exp(-4.5 * dt);
      this.s += this.speed * dt;
      this.track.surface(this.track.frameAt(this.s, frame), this.u, this.hover, at);
      this.vel.copy(frame.tangent).multiplyScalar(this.speed);
      this.up.copy(at.normal);
      this.ahead.copy(frame.tangent);
      this.pos.copy(at.pos);
      blast.object.position.copy(at.pos);
    }
    this.right.crossVectors(this.ahead, this.up);
    blast.object.setRotationFromMatrix(this.basis.makeBasis(this.right, this.up, this.back.copy(this.ahead).negate()));
    blast.update(dt);
  }
}
