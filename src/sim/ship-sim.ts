import { Quaternion, Vector3 } from 'three';
import { createFrame, createSurfacePoint, type Track, type TrackLocal } from '../track/track';
import { DIAPASON, type ShipParams } from './params';

export const FIXED_DT = 1 / 120;

export interface ShipInput {
  throttle: number;
  brake: number;
  /** -1 links .. 1 rechts */
  steer: number;
  leanLeft: boolean;
  leanRight: boolean;
  /** Eigene Taste; beide Seitenschübe zugleich lösen ebenfalls den Drift aus. */
  drift: boolean;
  /** Flanke: nur im Tick des Drückens true. */
  boost: boolean;
}

export const NEUTRAL_INPUT: Readonly<ShipInput> = {
  throttle: 0, brake: 0, steer: 0, leanLeft: false, leanRight: false, drift: false, boost: false,
};

export type SimEvent =
  | { type: 'wall'; impact: number; side: number }
  | { type: 'takeoff' }
  | { type: 'land'; impact: number; airTime: number }
  | { type: 'boost' }
  | { type: 'dash' }
  | { type: 'lap'; time: number }
  | { type: 'lost'; reason: 'fall' | 'energy' };

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const approach = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/**
 * Fahrphysik des Gleiters.
 *
 * Am Boden haftet er per Magnetfeld an der Fahrbahn: Position und Tempo leben in der
 * Tangentialebene, die Flächennormale wird Tick für Tick paralleltransportiert. So bleiben
 * Wandfahrt und Rolle verlustfrei. In der Luft ist er ein normaler Wurfkörper mit etwas
 * Lenkung und einstellbarem Sinken.
 */
export class ShipSim {
  readonly track: Track;
  readonly params: ShipParams;
  readonly pos = new Vector3();
  readonly vel = new Vector3();
  readonly forward = new Vector3();
  readonly normal = new Vector3();
  readonly local: TrackLocal = { s: 0, u: 0, h: 0, frame: createFrame() };

  energy = 0;
  grounded = true;
  /** Geglätteter Lenkeinschlag und Seitenschub, auch für die Darstellung. */
  steer = 0;
  lean = 0;
  /** 0..1, wie weit die Haftung gerade gelöst ist. */
  drift = 0;
  yawRate = 0;
  /** Gefederter Abstand zur Fahrbahn und seine Änderungsrate. */
  hover = 0;
  hoverVel = 0;
  boostLeft = 0;
  dashLeft = 0;
  airTime = 0;
  /** Sekunden seit der letzten Bandenberührung. */
  sinceWall = 99;
  recharging = false;
  lost = false;

  lap = 1;
  lapTime = 0;
  lastLap = 0;
  bestLap = 0;
  readonly events: SimEvent[] = [];

  private halfway = false;
  private dashZone: object | null = null;
  private readonly right = new Vector3();
  private readonly tmp = new Vector3();
  private readonly prevNormal = new Vector3();
  private readonly q = new Quaternion();
  private readonly surf = createSurfacePoint();

  constructor(track: Track, params: ShipParams = DIAPASON) {
    this.track = track;
    this.params = params;
    this.reset();
  }

  /** Setzt den Gleiter an den festen Startpunkt. Bestzeit bleibt erhalten. */
  reset(): void {
    const { track, params } = this;
    const f = track.frameAt(track.startS, this.local.frame);
    track.surface(f, 0, params.hoverHeight, this.surf);
    this.pos.copy(this.surf.pos);
    this.normal.copy(this.surf.normal);
    this.forward.copy(f.tangent);
    this.vel.set(0, 0, 0);
    this.local.s = f.s;
    this.local.u = 0;
    this.local.h = params.hoverHeight;
    this.energy = params.maxEnergy;
    this.grounded = true;
    this.hover = params.hoverHeight;
    this.steer = this.lean = this.drift = this.yawRate = this.hoverVel = 0;
    this.boostLeft = this.dashLeft = this.airTime = 0;
    this.sinceWall = 99;
    this.recharging = false;
    this.lost = false;
    this.lap = 1;
    this.lapTime = 0;
    this.lastLap = 0;
    this.halfway = false;
    this.dashZone = null;
    this.events.length = 0;
  }

  get speed(): number {
    return this.vel.length();
  }

  get boosting(): boolean {
    return this.boostLeft > 0 || this.dashLeft > 0;
  }

  /** Anteil quer zur Nase, positiv = rutscht nach rechts. */
  get slip(): number {
    this.right.crossVectors(this.forward, this.normal);
    return this.vel.dot(this.right);
  }

  step(input: ShipInput, dt = FIXED_DT): void {
    if (this.lost) return;
    const p = this.params;
    const sBefore = this.local.s;

    this.sinceWall += dt;
    this.boostLeft = Math.max(0, this.boostLeft - dt);
    this.dashLeft = Math.max(0, this.dashLeft - dt);

    const bothLean = input.leanLeft && input.leanRight;
    const leanTarget = bothLean ? 0 : (input.leanRight ? 1 : 0) - (input.leanLeft ? 1 : 0);
    const steerTarget = clamp(input.steer, -1, 1);
    const steerRate = Math.abs(steerTarget) > Math.abs(this.steer) && steerTarget * this.steer >= 0
      ? p.steerRise : p.steerFall;
    this.steer += (steerTarget - this.steer) * approach(steerRate, dt);
    this.lean += (leanTarget - this.lean) * approach(p.leanRise, dt);
    const driftTarget = (input.drift || bothLean) && this.grounded ? 1 : 0;
    this.drift += (driftTarget - this.drift) * approach(driftTarget ? p.driftBlendIn : p.driftBlendOut, dt);

    if (input.boost && this.boostLeft <= 0 && this.energy > p.boostCost * 0.5) {
      this.boostLeft = p.boostTime;
      this.energy = Math.max(1, this.energy - p.boostCost);
      this.events.push({ type: 'boost' });
    }

    if (this.grounded) this.stepGrounded(input, dt);
    else this.stepAir(input, dt);

    this.updateLap(sBefore, dt);
  }

  private turnRate(speed: number): number {
    const p = this.params;
    const k = clamp(speed / p.maxSpeed, 0, 1);
    let rate = p.turnLow + (p.turnHigh - p.turnLow) * k * (2 - k);
    const over = clamp(speed / p.maxSpeed - 1, 0, 0.42) / 0.42;
    rate += (p.turnBoost - p.turnHigh) * over;
    // Im Stand soll er sich drehen können, aber nicht kreiseln.
    return rate * clamp(0.35 + speed / 40, 0, 1);
  }

  private rotateHeading(input: ShipInput, speed: number, scale: number, dt: number): void {
    const p = this.params;
    let target = this.steer * this.turnRate(speed);
    target *= 1 + p.leanTurn * this.lean * Math.sign(this.steer) * Math.min(1, Math.abs(this.steer) * 2);
    target *= 1 + (p.driftTurn - 1) * this.drift;
    target += this.lean * p.leanYaw;
    target *= scale;
    if (input.brake > 0 && this.grounded) target *= 1 + 0.18 * input.brake;
    this.yawRate += (target - this.yawRate) * approach(p.yawResponse, dt);
    this.q.setFromAxisAngle(this.normal, -this.yawRate * dt);
    this.forward.applyQuaternion(this.q);
    this.forward.addScaledVector(this.normal, -this.forward.dot(this.normal)).normalize();
    this.right.crossVectors(this.forward, this.normal);
  }

  private engine(vf: number, input: ShipInput, dt: number): number {
    const p = this.params;
    let top: number = p.maxSpeed;
    let thrust = p.thrust * input.throttle;
    if (this.boostLeft > 0) {
      top *= p.boostTopFactor;
      thrust = p.boostThrust;
    } else if (this.dashLeft > 0) {
      top *= p.dashTopFactor;
      thrust = Math.max(thrust, p.dashThrust);
    }
    if (vf < top) {
      const room = 1 - Math.pow(Math.max(0, vf) / top, p.thrustCurve);
      vf = Math.min(top, vf + thrust * room * dt);
    } else {
      vf = Math.max(top, vf - ((vf - top) * p.overspeedDecay + 3) * dt);
    }
    if (input.throttle < 0.05 && !this.boosting) {
      vf -= Math.sign(vf) * Math.min(Math.abs(vf), (p.coastDrag + p.coastDragLinear * Math.abs(vf)) * dt);
    }
    if (input.brake > 0) {
      if (vf > 0) vf = Math.max(0, vf - p.brake * input.brake * dt);
      if (vf <= 0 && input.throttle < 0.05) vf = Math.max(-p.reverseSpeed, vf - 20 * input.brake * dt);
    }
    return vf;
  }

  private stepGrounded(input: ShipInput, dt: number): void {
    const p = this.params;
    const { track, local, surf } = this;

    this.rotateHeading(input, this.vel.length(), 1, dt);

    let vf = this.vel.dot(this.forward);
    let vl = this.vel.dot(this.right);

    // Haftung dreht das Tempo in Richtung Nase. Ein Teil geht dabei als Reibung verloren.
    const speedBefore = Math.hypot(vf, vl);
    const grip = p.grip + (p.driftGrip - p.grip) * this.drift;
    const cap = p.maxLateral + (p.driftMaxLateral - p.maxLateral) * this.drift;
    const keep = p.gripKeep + (p.driftKeep - p.gripKeep) * this.drift;
    vl += clamp(-vl * approach(grip, dt), -cap * dt, cap * dt);
    const kept = Math.sqrt(Math.max(0, speedBefore * speedBefore - vl * vl)) * (vf < 0 ? -1 : 1);
    vf += (kept - vf) * keep;

    vl += this.lean * p.leanForce * clamp(Math.abs(vf) / 60, 0, 1) * (1 - this.drift) * dt;
    vf = this.engine(vf, input, dt);
    vf -= p.slopeGravity * this.forward.y * dt * clamp(Math.abs(vf) / 40, 0, 1);

    this.vel.copy(this.forward).multiplyScalar(vf).addScaledVector(this.right, vl);

    // Bewegen, neu projizieren, Tempo und Nase auf die neue Flächennormale mitnehmen
    this.prevNormal.copy(this.normal);
    this.pos.addScaledVector(this.vel, dt);
    track.locate(this.pos, local.s, local);
    const half = local.frame.width / 2;
    const uFrac = local.u / half;

    if (track.zoneAt('gap', local.s) || (Math.abs(uFrac) > 1 && track.zoneAt('open', local.s))) {
      this.takeOff();
      return;
    }

    if (!track.zoneAt('open', local.s)) this.collideWalls(half - p.halfWidth, dt);

    track.surface(local.frame, local.u, 0, surf);
    const load = this.normalLoad(surf.normal, dt);
    const lift = (p.hoverHeight - local.h) * p.hoverSpring - this.hoverVel * p.hoverDamping - load * p.hoverLoad;
    this.hoverVel += lift * dt;
    local.h = clamp(this.hover + this.hoverVel * dt, p.hoverMin, p.hoverMax);
    this.hover = local.h;
    track.surface(local.frame, local.u, local.h, surf);
    this.pos.copy(surf.pos);
    this.align(surf.normal);

    this.applyZones(uFrac, dt);
  }

  /** Anpressung durch Krümmung in Fahrtrichtung: positiv in Senken, negativ auf Kuppen. */
  private normalLoad(newNormal: Vector3, dt: number): number {
    this.tmp.subVectors(newNormal, this.prevNormal).divideScalar(dt);
    return clamp(-this.tmp.dot(this.vel), -260, 260);
  }

  /** Dreht Tempo und Nase verlustfrei von der alten auf die neue Normale. */
  private align(newNormal: Vector3): void {
    this.q.setFromUnitVectors(this.normal, newNormal);
    this.vel.applyQuaternion(this.q);
    this.forward.applyQuaternion(this.q);
    this.normal.copy(newNormal);
    this.vel.addScaledVector(this.normal, -this.vel.dot(this.normal));
    this.forward.addScaledVector(this.normal, -this.forward.dot(this.normal)).normalize();
    this.right.crossVectors(this.forward, this.normal);
  }

  private collideWalls(limit: number, dt: number): void {
    const p = this.params;
    const { local, surf } = this;
    if (Math.abs(local.u) <= limit) return;
    const side = Math.sign(local.u);
    local.u = side * limit;
    this.track.surface(local.frame, local.u, 0, surf);
    const out = this.vel.dot(surf.lateral) * side;
    if (out > 0) {
      const fresh = this.sinceWall > 0.12;
      const bounce = Math.max(p.wallMinBounce, out * p.wallRestitution);
      this.vel.addScaledVector(surf.lateral, -side * (out + bounce));
      this.vel.multiplyScalar(1 - Math.min(0.4, out * p.wallSpeedLoss));
      if (fresh && out > p.wallDamageMin) {
        this.damage(Math.min(p.wallDamageMax, out * p.wallDamage));
        this.events.push({ type: 'wall', impact: out, side });
      }
      // Nase von der Wand wegdrehen, sonst bohrt man sich bei Vollgas fest.
      const into = this.forward.dot(surf.lateral) * side;
      if (into > 0) {
        this.forward.addScaledVector(surf.lateral, -side * into * 0.55);
        this.forward.addScaledVector(this.normal, -this.forward.dot(this.normal)).normalize();
      }
      this.yawRate *= 0.4;
    }
    const v = this.vel.length();
    if (v > 1) this.vel.multiplyScalar(Math.max(0, v - p.wallScrape * dt) / v);
    this.sinceWall = 0;
  }

  private damage(amount: number): void {
    this.energy -= amount;
    if (this.energy <= 0) {
      this.energy = 0;
      this.lose('energy');
    }
  }

  private lose(reason: 'fall' | 'energy'): void {
    if (this.lost) return;
    this.lost = true;
    this.events.push({ type: 'lost', reason });
  }

  private applyZones(uFrac: number, dt: number): void {
    const p = this.params;
    this.recharging = this.track.zoneAt('recharge', this.local.s, uFrac) !== undefined;
    if (this.recharging) this.energy = Math.min(p.maxEnergy, this.energy + p.rechargeRate * dt);

    const dash = this.track.zoneAt('dash', this.local.s, uFrac) ?? null;
    if (dash && dash !== this.dashZone) {
      this.dashLeft = p.dashTime;
      this.vel.addScaledVector(this.forward, p.dashKick);
      this.events.push({ type: 'dash' });
    }
    this.dashZone = dash;
  }

  private takeOff(): void {
    this.grounded = false;
    this.airTime = 0;
    this.recharging = false;
    this.events.push({ type: 'takeoff' });
  }

  private stepAir(input: ShipInput, dt: number): void {
    const p = this.params;
    const { track, local } = this;
    this.airTime += dt;

    this.rotateHeading(input, this.vel.length(), p.airTurn, dt);

    // Waagerechtes Tempo folgt träge der Nase, das senkrechte gehört der Schwerkraft.
    const vy = this.vel.y;
    const fx = this.forward.x;
    const fz = this.forward.z;
    const fl = Math.hypot(fx, fz) || 1;
    const hs = Math.hypot(this.vel.x, this.vel.z);
    const k = approach(p.airGrip, dt);
    let hx = this.vel.x + ((fx / fl) * hs - this.vel.x) * k;
    let hz = this.vel.z + ((fz / fl) * hs - this.vel.z) * k;
    const strafe = this.lean * p.leanForce * 0.3 * dt;
    hx += (-fz / fl) * strafe;
    hz += (fx / fl) * strafe;

    const glide = input.brake;
    const dive = input.drift || (input.leanLeft && input.leanRight) ? 1 : 0;
    const drag = p.airDrag + p.glideDrag * glide;
    let hNew = Math.max(0, hs - drag * dt);
    if (this.boosting) hNew += (this.boostLeft > 0 ? p.boostThrust : p.dashThrust) * 0.35 * dt;
    const hl = Math.hypot(hx, hz) || 1;
    const g = p.gravity + (p.gravityGlide - p.gravity) * glide * (1 - dive) + (p.gravityDive - p.gravity) * dive;
    this.vel.set((hx / hl) * hNew, vy - g * dt, (hz / hl) * hNew);

    const hBefore = local.h;
    this.pos.addScaledVector(this.vel, dt);
    track.locate(this.pos, local.s, local);

    // Lage sanft an die Fahrbahn darunter angleichen, damit man passend aufsetzt
    this.tmp.copy(this.normal).lerp(local.frame.up, approach(2.6, dt)).normalize();
    this.q.setFromUnitVectors(this.normal, this.tmp);
    this.forward.applyQuaternion(this.q);
    this.normal.copy(this.tmp);

    const half = local.frame.width / 2;
    const overRoad = !track.zoneAt('gap', local.s) && Math.abs(local.u) <= half;
    if (overRoad && local.h <= p.hoverHeight && hBefore > -2.5 && this.airTime > 0.05) {
      this.land();
      return;
    }
    if (this.pos.y < 0.5 || local.h < -70) this.lose('fall');
  }

  private land(): void {
    const p = this.params;
    const { track, local, surf } = this;
    track.surface(local.frame, local.u, p.hoverHeight, surf);
    const impact = Math.max(0, -this.vel.dot(surf.normal));
    this.pos.copy(surf.pos);
    const speed = this.vel.length();
    this.vel.addScaledVector(surf.normal, -this.vel.dot(surf.normal));
    // Sauberes Aufsetzen erhält das Tempo, hartes kostet.
    const flat = this.vel.length();
    const soft = clamp(1 - (impact - p.hardLanding * 0.4) / p.hardLanding, 0, 1);
    if (flat > 1) this.vel.multiplyScalar((flat + (speed - flat) * soft) / flat);
    if (impact > p.hardLanding) {
      this.vel.multiplyScalar(1 - Math.min(0.3, (impact - p.hardLanding) * 0.006));
      this.damage(Math.min(15, (impact - p.hardLanding) * 0.25));
    }
    this.align(surf.normal);
    this.grounded = true;
    this.hover = p.hoverHeight;
    this.hoverVel = -Math.min(14, impact * 0.3);
    this.events.push({ type: 'land', impact, airTime: this.airTime });
  }

  private updateLap(sBefore: number, dt: number): void {
    const L = this.track.length;
    const s = this.local.s;
    this.lapTime += dt;
    if (s > L * 0.45 && s < L * 0.55) this.halfway = true;
    const crossed = sBefore > L * 0.9 && s < L * 0.1;
    if (!crossed) return;
    if (this.halfway) {
      this.lastLap = this.lapTime;
      if (this.bestLap === 0 || this.lapTime < this.bestLap) this.bestLap = this.lapTime;
      this.events.push({ type: 'lap', time: this.lapTime });
      this.lap++;
    }
    this.halfway = false;
    this.lapTime = 0;
  }
}
