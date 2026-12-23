import { Matrix4, Vector3 } from 'three';
import { Explosion } from '../render/explosion';
import { LIMELIGHT } from '../sim/params';
import type { ShipSim } from '../sim/ship-sim';
import { createFrame, createSurfacePoint, type Track } from '../track/track';

/** Unglücksstelle: Die Explosion rollt mit dem letzten Schwung auf der Strecke aus, statt bei 1000 km/h stehen zu bleiben. */
export class Wreck {
  readonly blast = new Explosion(LIMELIGHT.hoverHeight);
  readonly frame = createFrame();
  readonly at = createSurfacePoint();
  readonly vel = new Vector3();
  private readonly track: Track;
  private readonly basis = new Matrix4();
  private readonly right = new Vector3();
  private readonly back = new Vector3();
  private s = 0;
  private u = 0;
  private speed = 0;

  constructor(track: Track) {
    this.track = track;
  }

  start(sim: ShipSim): void {
    this.s = sim.local.s;
    this.u = sim.local.u;
    this.speed = sim.vel.dot(sim.local.frame.tangent);
    this.blast.fire();
  }

  update(dt: number): void {
    const { blast, frame, at } = this;
    if (!blast.active) return;
    this.speed *= Math.exp(-4.5 * dt);
    this.s += this.speed * dt;
    this.track.surface(this.track.frameAt(this.s, frame), this.u, LIMELIGHT.hoverHeight, at);
    this.vel.copy(frame.tangent).multiplyScalar(this.speed);
    this.right.crossVectors(frame.tangent, at.normal);
    blast.object.position.copy(at.pos);
    blast.object.setRotationFromMatrix(this.basis.makeBasis(this.right, at.normal, this.back.copy(frame.tangent).negate()));
    blast.update(dt);
  }
}
