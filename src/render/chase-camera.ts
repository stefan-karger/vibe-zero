import { MathUtils, PerspectiveCamera, Vector3 } from 'three';

export interface CameraTarget {
  pos: Vector3;
  forward: Vector3;
  normal: Vector3;
  vel: Vector3;
  /** Relativ zur Höchstgeschwindigkeit. */
  speed: number;
  boost: number;
  airborne: boolean;
}

const approach = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** Verfolgerkamera: folgt starr der Position, aber träge der Richtung. Das macht Kurven spürbar. */
export class ChaseCamera {
  readonly camera = new PerspectiveCamera(68, 1, 0.3, 9000);
  /** Geglättete Blickrichtung und Hochachse, auch für den Rückspiegel. */
  readonly fwd = new Vector3(0, 0, 1);
  readonly up = new Vector3(0, 1, 0);
  private readonly want = new Vector3();
  private readonly look = new Vector3();
  private stretch = 0;
  private shake = 0;

  snap(t: CameraTarget): void {
    this.fwd.copy(t.forward);
    this.up.copy(t.normal);
    this.stretch = 0;
    this.shake = 0;
    this.update(t, 0, 0);
  }

  bump(strength: number): void {
    this.shake = Math.min(1, this.shake + strength);
  }

  update(t: CameraTarget, dt: number, time: number): void {
    // Zwischen Nase und tatsächlicher Bewegungsrichtung: im Drift sieht man das Heck kommen.
    this.want.copy(t.forward);
    const v = t.vel.length();
    if (v > 15) this.want.multiplyScalar(0.62).addScaledVector(t.vel, 0.38 / v).normalize();
    this.fwd.lerp(this.want, approach(t.airborne ? 6 : 11, dt)).normalize();
    this.up.lerp(t.normal, approach(t.airborne ? 5 : 10, dt)).normalize();
    this.stretch += (t.boost - this.stretch) * approach(t.boost > this.stretch ? 6 : 2.2, dt);
    this.shake *= Math.exp(-6 * dt);

    const k = Math.min(1.45, t.speed);
    const dist = 9.4 - 0.9 * k + 0.9 * this.stretch;
    const height = 3.5 - 0.3 * k;
    const cam = this.camera;
    cam.position.copy(t.pos).addScaledVector(this.fwd, -dist).addScaledVector(this.up, height);
    const rumble = this.shake * 0.5 + this.stretch * 0.05;
    cam.position.addScaledVector(this.up, Math.sin(time * 71) * rumble);
    this.want.crossVectors(this.fwd, this.up);
    cam.position.addScaledVector(this.want, Math.sin(time * 53 + 1) * rumble);
    this.look.copy(t.pos).addScaledVector(this.fwd, 26).addScaledVector(this.up, 1.7);
    cam.up.copy(this.up);
    cam.lookAt(this.look);
    const fov = MathUtils.clamp(62 + 20 * Math.min(1, k) * Math.min(1, k) + 11 * this.stretch, 60, 96);
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }
}
