import { Group, Matrix4, Quaternion, Vector3 } from 'three';
import type { EnergyAlarm } from '../../game/alarm';
import type { Venue } from '../../game/venue';
import type { Wreck } from '../../game/wreck';
import type { CameraTarget } from '../../render/chase-camera';
import type { ShipModel, ShipVisualState } from '../../render/contracts';
import type { Sparks } from '../../render/effects';
import { BLAST } from '../../render/explosion';
import { outline, Shadows } from '../../render/shadows';
import type { ShipInput, ShipSim } from '../../sim/ship-sim';
import { isTube } from '../../track/track';
import { clearance, type Form } from '../../vehicles/shared/form';
import { createPlayer } from '../../vehicles/shared/player';
import type { Vehicle } from '../../vehicles/types';

/** Stöße Funken je Sekunde, gleich viele bei jeder Bildrate. */
const SPARKS = 90;

/** Der eigene Gleiter im Bild: gleitet zwischen zwei Physik-Ticks, neigt sich in Kurven, glüht nach dem Boost und sprüht Funken. */
export class Craft {
  /** Trägt das Modell, geneigt und an seinem Platz. */
  readonly object = new Group();
  /** Worauf die Kamera schaut. Nach einem Unglück ist das die Explosion. */
  readonly target: CameraTarget = { pos: new Vector3(), forward: new Vector3(), normal: new Vector3(), vel: new Vector3(), speed: 0, boost: 0, airborne: false, room: 0 };
  /** Rollwinkel. Ein Stoß von der Seite schlägt ihn aus, danach findet er in die Lage zurück, die zur Kurve passt. */
  roll = 0;
  /** Glüht beim Boost auf und klingt danach weich aus, 0 bis 1. */
  glow = 0;
  boosting = false;
  /** Was die Triebwerke gerade leisten, 0 bis 1. Meist das Gas, ein abgesoffener Motor stottert. */
  throttle = 0;
  /** Schrammt gerade an der Bande. */
  scraping = false;
  private model!: ShipModel;
  private readonly shadow = new Shadows(1);
  private form!: Form;
  private readonly models = new Map<Vehicle, ShipModel>();
  private readonly visual: ShipVisualState = { throttle: 0, boost: 0, brake: 0, steer: 0, lean: 0, speed: 0, airborne: false };
  /** Die großen Düsen, aus ihnen sprüht es abwechselnd. */
  private jets: readonly Vector3[] = [];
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
    this.wear(vehicle, false);
  }

  /**
   * Baut diesen Gleiter, ohne ihn schon zu zeigen. Fertig, wenn auch seine Bilder da sind. True, wenn er dann wirklich bereitsteht:
   * `still` fragt nach dem Laden, ob ihn überhaupt noch jemand will, und solange die Bilder kommen, kann ihn keep() freigeben.
   */
  async prepare(vehicle: Vehicle, still: () => boolean): Promise<boolean> {
    await vehicle.form.load?.();
    if (!still()) return false;
    const model = this.build(vehicle);
    await model.ready;
    return this.models.get(vehicle) === model;
  }

  /** Gibt alle frei außer dem, der zu sehen ist, und diesem. */
  keep(vehicle: Vehicle): void {
    for (const [other, model] of this.models) {
      if (other === vehicle || model === this.model) continue;
      model.dispose();
      this.models.delete(other);
    }
  }

  /** Zeigt ab jetzt diesen Gleiter. `alone`: Mehr als einer zugleich ist hier zu viel für den Speicher. */
  wear(vehicle: Vehicle, alone: boolean): void {
    this.model = this.build(vehicle);
    this.jets = this.model.nozzles.slice(0, 2);
    this.target.room = vehicle.room;
    this.form = vehicle.form;
    this.object.clear().add(this.model.object, this.shadow.object);
    if (alone) this.keep(vehicle);
  }

  private build(vehicle: Vehicle): ShipModel {
    const model = this.models.get(vehicle) ?? createPlayer(vehicle.form);
    this.models.set(vehicle, model);
    return model;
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
  update(venue: Venue, input: ShipInput, alarm: EnergyAlarm, brake: number, alpha: number, dt: number, time: number): void {
    const { target, object, drawQuat } = this;
    const { sim, wreck } = venue;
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
    this.roll += (sim.bank - this.roll) * ease;
    const nose = !sim.grounded ? Math.atan2(sim.vel.dot(sim.normal), sim.speed + 20) * 0.8 + input.brake * 0.12 : input.brake * -0.05 + this.glow * 0.03;
    this.pitch += (nose - this.pitch) * ease;
    // Bis der Blitz ihn überdeckt, bleibt er am Unfallort, auch wenn die Kamera schon zurückweicht
    object.position.copy(blast.active ? blast.object.position : target.pos).addScaledVector(target.normal, clearance(this.roll));
    object.quaternion.copy(drawQuat);
    object.rotateY(-sim.steer * sim.drift * 0.22);
    object.rotateX(this.pitch);
    object.rotateZ(this.roll);

    const { visual } = this;
    this.throttle = sim.choked > 0 ? Math.max(0, Math.sin(time * 34) * Math.sin(time * 13)) * 0.8 : input.throttle;
    visual.throttle = this.throttle;
    visual.brake = Math.max(input.brake, brake);
    visual.boost = this.glow;
    visual.steer = sim.steer;
    visual.lean = sim.lean;
    visual.speed = speed;
    visual.airborne = !sim.grounded;
    visual.alarm = alarm.level;
    visual.pulse = alarm.pulse;
    this.model.update(visual, dt, time);
    this.ground(venue);
  }

  /** Legt seinen Schatten auf die Fahrbahn. Wer ihn nach update() noch weit verschiebt, ruft das danach noch einmal. */
  ground({ field: { footing }, sim }: Pick<Venue, 'field' | 'sim'>): void {
    const { object, form, shadow } = this;
    object.updateMatrix();
    shadow.set(0, footing.under(object.matrix, sim.local.s), outline(form, form.mesh(3)), footing.sun);
  }

  /** Er schwebt auf der Stelle. `amount` 0 bis 1, nach update() aufrufen. */
  hover(amount: number, time: number): void {
    const { object } = this;
    object.position.y += amount * 0.055 * Math.sin(time * 1.35);
    object.rotateZ(amount * 0.01 * Math.sin(time * 0.8));
    object.rotateX(amount * 0.006 * Math.sin(time * 1.1 + 1));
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
