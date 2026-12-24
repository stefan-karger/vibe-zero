import { Group, Matrix4, Quaternion, Vector3 } from 'three';
import type { EnergyAlarm } from '../../game/alarm';
import type { Venue } from '../../game/venue';
import type { Wreck } from '../../game/wreck';
import type { CameraTarget } from '../../render/chase-camera';
import type { ShipModel, ShipVisualState } from '../../render/contracts';
import type { Sparks } from '../../render/effects';
import { BLAST } from '../../render/explosion';
import type { ShipInput, ShipSim } from '../../sim/ship-sim';
import { isTube } from '../../track/track';
import { createPlayer } from '../../vehicles/shared/player';
import type { Vehicle } from '../../vehicles/types';

/** Stöße Funken je Sekunde, gleich viele bei jeder Bildrate. */
const SPARKS = 90;

/** Der eigene Gleiter im Bild: gleitet zwischen zwei Physik-Ticks, neigt sich in Kurven, glüht nach dem Boost und sprüht Funken. */
export class Craft {
  /** Trägt das Modell, geneigt und an seinem Platz. */
  readonly object = new Group();
  /** Worauf die Kamera schaut. Nach einem Unglück ist das die Explosion. */
  readonly target: CameraTarget = { pos: new Vector3(), forward: new Vector3(), normal: new Vector3(), vel: new Vector3(), speed: 0, boost: 0, airborne: false };
  /** Rollwinkel. Ein Stoß von der Seite schlägt ihn aus, danach findet er in die Lage zurück, die zur Kurve passt. */
  roll = 0;
  /** Glüht beim Boost auf und klingt danach weich aus, 0 bis 1. */
  glow = 0;
  boosting = false;
  /** Schrammt gerade an der Bande. */
  scraping = false;
  private readonly model: ShipModel;
  private readonly visual: ShipVisualState = { throttle: 0, boost: 0, brake: 0, steer: 0, lean: 0, speed: 0, airborne: false };
  /** Die großen Düsen, aus ihnen sprüht es abwechselnd. */
  private readonly jets: readonly Vector3[];
  private jet = 0;
  private sparkIn = 0;
  private pitch = 0;
  private readonly prevPos = new Vector3();
  private readonly prevQuat = new Quaternion();
  private readonly currQuat = new Quaternion();
  private readonly drawQuat = new Quaternion();
  private readonly basis = new Matrix4();
  private readonly right = new Vector3();
  private readonly back = new Vector3();
  private readonly spot = new Vector3();

  constructor(vehicle: Vehicle) {
    this.model = createPlayer(vehicle.form);
    this.jets = this.model.nozzles.slice(0, 2);
    this.object.add(this.model.object);
  }

  /** Wieder ganz und ohne Übergang dort, wo die Simulation ihn hat. */
  snap(sim: ShipSim): void {
    const { target } = this;
    target.vel = sim.vel;
    this.object.visible = true;
    this.prevPos.copy(sim.pos);
    this.turn(this.prevQuat, sim);
    this.currQuat.copy(this.prevQuat);
    target.pos.copy(sim.pos);
    target.forward.copy(sim.forward);
    target.normal.copy(sim.normal);
  }

  /** Liegt wieder gerade, nichts glüht nach. */
  settle(): void {
    this.glow = this.roll = this.pitch = 0;
  }

  /** Vor jedem Physik-Tick. */
  before(sim: ShipSim): void {
    this.prevPos.copy(sim.pos);
    this.prevQuat.copy(this.currQuat);
  }

  /** Nach jedem Physik-Tick. */
  after(sim: ShipSim): void {
    this.turn(this.currQuat, sim);
  }

  /** Ab jetzt folgt die Kamera der Explosion. */
  crash(wreck: Wreck): void {
    this.target.vel = wreck.vel;
  }

  /** Ein Bild. `alpha` = Anteil des Wegs zwischen den letzten beiden Ticks, `brake` hebt die Bremsklappen auch ohne zu bremsen. */
  update({ sim, wreck }: Venue, input: ShipInput, alarm: EnergyAlarm, brake: number, alpha: number, dt: number, time: number): void {
    const { target, object, drawQuat } = this;
    const { blast } = wreck;
    target.pos.lerpVectors(this.prevPos, sim.pos, alpha);
    drawQuat.slerpQuaternions(this.prevQuat, this.currQuat, alpha);
    target.forward.set(0, 0, -1).applyQuaternion(drawQuat);
    target.normal.set(0, 1, 0).applyQuaternion(drawQuat);
    if (blast.active) {
      wreck.update(dt);
      target.pos.copy(wreck.pos);
      target.normal.copy(wreck.up);
      target.forward.copy(wreck.ahead);
      object.visible = blast.age < BLAST.gone;
    }
    const speed = target.speed = target.vel.length() / sim.params.maxSpeed;
    this.boosting = sim.boosting && !blast.active;
    this.glow += ((this.boosting ? 1 : 0) - this.glow) * (1 - Math.exp(-(this.boosting ? 14 : 3) * dt));
    target.boost = this.glow;
    target.airborne = !sim.grounded;
    target.round = sim.grounded && isTube(sim.local.frame);

    const ease = 1 - Math.exp(-9 * dt);
    const bank = -(sim.steer * 0.3 * Math.min(1, speed * 1.4) + sim.lean * 0.34);
    this.roll += (bank - this.roll) * ease;
    const nose = !sim.grounded ? Math.atan2(sim.vel.dot(sim.normal), sim.speed + 20) * 0.8 + input.brake * 0.12 : input.brake * -0.05 + this.glow * 0.03;
    this.pitch += (nose - this.pitch) * ease;
    // Beim Rollen anheben, damit die Außenkante nicht in die Fahrbahn taucht
    // Bis der Blitz ihn überdeckt, bleibt er am Unfallort, auch wenn die Kamera schon zurückweicht
    object.position.copy(blast.active ? blast.object.position : target.pos).addScaledVector(target.normal, Math.abs(Math.sin(this.roll)) * 1.5);
    object.quaternion.copy(drawQuat);
    object.rotateY(-sim.steer * sim.drift * 0.22);
    object.rotateX(this.pitch);
    object.rotateZ(this.roll);

    const { visual } = this;
    visual.throttle = input.throttle;
    visual.brake = Math.max(input.brake, brake);
    visual.boost = this.glow;
    visual.steer = sim.steer;
    visual.lean = sim.lean;
    visual.speed = speed;
    visual.airborne = !sim.grounded;
    visual.alarm = alarm.level;
    visual.pulse = alarm.pulse;
    this.model.update(visual, dt, time);
  }

  /** Funken an der Bande und beim Boost aus den großen Düsen. Nach update() aufrufen. */
  spray(sparks: Sparks, { sim, wreck }: Venue, dt: number): void {
    const { object, spot, target, right, jets, boosting } = this;
    const scraping = this.scraping = !wreck.blast.active && sim.grounded && sim.sinceWall < 0.05 && sim.speed > 40;
    this.sparkIn = scraping || boosting ? this.sparkIn - dt : 0;
    if (this.sparkIn >= 0) return;
    this.sparkIn = Math.max(0, this.sparkIn + 1 / SPARKS);
    if (scraping) {
      right.crossVectors(sim.forward, sim.normal);
      spot.copy(target.pos).addScaledVector(right, Math.sign(sim.local.u) * (sim.params.halfWidth + 0.1)).addScaledVector(sim.normal, -0.6);
      sparks.emit(spot, sim.vel, sim.normal, 0.74, 38);
    }
    if (!boosting) return;
    this.jet = (this.jet + 1) % jets.length;
    sparks.emit(spot.copy(jets[this.jet]!).applyQuaternion(object.quaternion).add(object.position), sim.vel, sim.normal, 0.92, 26);
  }

  private turn(out: Quaternion, sim: ShipSim): void {
    this.right.crossVectors(sim.forward, sim.normal);
    this.back.copy(sim.forward).negate();
    out.setFromRotationMatrix(this.basis.makeBasis(this.right, sim.normal, this.back));
  }
}
