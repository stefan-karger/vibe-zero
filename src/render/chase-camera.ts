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
  /** Zusätzlicher Abstand für diesen Gleiter, in Metern. */
  room: number;
  /** Fährt auf der Röhre: Wer dort kreiselt, dreht sich so schnell, dass die Kamera sonst schräg hinterherhinge. */
  round?: boolean;
}

const approach = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** Verfolgerkamera: folgt starr der Position, aber träge der Richtung. Das macht Kurven spürbar. */
export class ChaseCamera {
  /** Was näher als 0,8 m ist, gibt es im Bild nicht. Je näher die Grenze, desto gröber wird die Tiefe in der Ferne: Bei 0,3 m verschwanden Lichter aus 1400 m in ihrer Wand. */
  readonly camera = new PerspectiveCamera(68, 1, 0.8, 9000);
  /** Geglättete Blickrichtung und Hochachse, auch für den Rückspiegel. */
  readonly fwd = new Vector3(0, 0, 1);
  readonly up = new Vector3(0, 1, 0);
  private readonly want = new Vector3();
  private readonly look = new Vector3();
  /** Weitet das Bild, wenn es schmaler ist als am Rechner, sonst sähe man hochkant nur einen Schlitz der Strecke. */
  private widen = 1;
  private stretch = 0;
  private shake = 0;
  /** Zündstoß des Boosts: `push` klingt ab, `recoil` läuft ihm weich hinterher. */
  private push = 0;
  private recoil = 0;
  /** 0 … 1: wie eng sie dem Gleiter um die Röhre folgt. */
  private cling = 0;

  snap(t: CameraTarget): void {
    this.fwd.copy(t.forward);
    this.up.copy(t.normal);
    this.stretch = 0;
    this.cling = t.round ? 1 : 0;
    this.shake = this.push = this.recoil = 0;
    this.update(t, 0, 0);
  }

  /** Neues Seitenverhältnis. Ab 1,6 zu 1 bleibt alles, wie es ist. */
  frame(aspect: number): void {
    this.camera.aspect = aspect;
    this.widen = Math.max(1, 1.6 / aspect) ** 0.55;
    this.camera.updateProjectionMatrix();
  }

  bump(strength: number): void {
    this.shake = Math.min(1, this.shake + strength);
  }

  /** Zündung: Der Gleiter reißt der Kamera kurz davon, das Bild weitet sich. */
  kick(strength: number): void {
    this.push = Math.max(this.push, strength);
  }

  /** Fester Blick von einer Stelle auf eine andere, ohne Gleiter. Danach mit `snap` zurück. */
  watch(from: Vector3, at: Vector3, fov: number): void {
    const cam = this.camera;
    cam.position.copy(from);
    cam.up.set(0, 1, 0);
    cam.lookAt(at);
    cam.fov = MathUtils.RAD2DEG * 2 * Math.atan(Math.tan((fov * MathUtils.DEG2RAD) / 2) * this.widen);
    cam.updateProjectionMatrix();
  }

  update(t: CameraTarget, dt: number, time: number): void {
    // Zwischen Nase und tatsächlicher Bewegungsrichtung: im Drift sieht man das Heck kommen.
    this.want.copy(t.forward);
    const v = t.vel.length();
    if (v > 15) this.want.multiplyScalar(0.62).addScaledVector(t.vel, 0.38 / v).normalize();
    this.cling += ((t.round ? 1 : 0) - this.cling) * approach(5, dt);
    this.fwd.lerp(this.want, approach((t.airborne ? 6 : 11) + 10 * this.cling, dt)).normalize();
    this.up.lerp(t.normal, approach((t.airborne ? 5 : 10) + 12 * this.cling, dt)).normalize();
    this.stretch += (t.boost - this.stretch) * approach(t.boost > this.stretch ? 6 : 2.2, dt);
    this.shake *= Math.exp(-6 * dt);
    this.recoil += (this.push - this.recoil) * approach(11, dt);
    this.push *= Math.exp(-3.6 * dt);

    const k = Math.min(1.45, t.speed);
    const dist = 9.4 + t.room - 0.9 * k + 0.9 * this.stretch + 2.2 * this.recoil;
    const height = 3.5 - 0.3 * k - 0.35 * this.stretch;
    const cam = this.camera;
    cam.position.copy(t.pos).addScaledVector(this.fwd, -dist).addScaledVector(this.up, height);
    const rumble = this.shake * 0.5 + this.stretch * 0.05 + this.recoil * 0.12;
    cam.position.addScaledVector(this.up, Math.sin(time * 71) * rumble);
    this.want.crossVectors(this.fwd, this.up);
    cam.position.addScaledVector(this.want, Math.sin(time * 53 + 1) * rumble);
    this.look.copy(t.pos).addScaledVector(this.fwd, 26).addScaledVector(this.up, 1.7);
    cam.up.copy(this.up);
    cam.lookAt(this.look);
    const plain = MathUtils.clamp(62 + 20 * Math.min(1, k) * Math.min(1, k) + 13 * this.stretch + 9 * this.recoil, 60, 102);
    const fov = this.widen === 1 ? plain : MathUtils.RAD2DEG * 2 * Math.atan(Math.tan((plain * MathUtils.DEG2RAD) / 2) * this.widen);
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }
}
