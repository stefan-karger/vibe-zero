import { Quaternion, Vector3 } from 'three';
import { createFrame, createSurfacePoint, isTube, type Track, type TrackLocal } from '../track/track';
import type { ShipParams } from './params';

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
  | { type: 'hit'; impact: number; side: number }
  | { type: 'wave'; near: number; side: number }
  | { type: 'takeoff' }
  | { type: 'land'; impact: number; airTime: number }
  | { type: 'boost' }
  | { type: 'dash' }
  | { type: 'lap'; time: number }
  | { type: 'lost'; reason: 'fall' | 'energy' };

/** So dick ist die Fahrbahn samt Gleiter davor. */
const DECK = 3.4;
/** Wer neben oder unter der Strecke so lange gleitet, kommt nicht mehr zurück. In Sekunden. */
const LONGEST_FALL = 2.4;
/** Ab dieser Wölbung nach außen rollt sich die Fahrbahn zur Röhre, und ihr Rand leitet um, statt anzuhalten. */
const ROLLING = -0.6;
/** So schnell dreht dieser Rand Tempo und Nase nach vorn, in 1/s. */
const LIP_TURN = 10;
/** Auf der Röhre: Sinus des größten Winkels zwischen Nase und Achse, und wie schnell zurückdreht, wer steiler hineinkommt. */
const MAX_WIND = 0.9;
const UNWIND = 5;

/** Blankeis: etwas mehr Tempo, viel weniger Haftung. Mit Seitenschub greift die Kante, dann hält er wieder fast wie sonst (`edge`). Mit Boost und Schubplatte vervielfacht es sich nicht, die höhere Spitze zählt. */
export const ICE = { top: 1.07, hold: 0.45, edge: 0.8 } as const;
/** Hitze: Energie je Sekunde, ein Rest bleibt immer. Wer kaum noch welche hat, verliert dort Tempo, sonst wäre leer eine Freifahrt. */
export const HEAT = { drain: 1.6, least: 1, low: 15, top: 0.9 } as const;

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
  /** Fahrwerte. Wechseln nur, wenn der Spieler in einen anderen Gleiter steigt, danach reset(). */
  params: ShipParams;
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
  /** 0..1, wie tief er im Windschatten steckt. Setzt das Rennen, allein bleibt es 0. */
  draft = 0;
  /** 0..1, wie weit die Haftung gerade gelöst ist. */
  drift = 0;
  yawRate = 0;
  /** Gefederter Abstand zur Fahrbahn und seine Änderungsrate. */
  hover = 0;
  hoverVel = 0;
  boostLeft = 0;
  dashLeft = 0;
  /** So lange kommt kein Schub: Der Motor ist abgesoffen, siehe LAUNCH im Rennen. */
  choked = 0;
  airTime = 0;
  /** Sekunden seit der letzten Bandenberührung. */
  sinceWall = 99;
  recharging = false;
  /** Gleitet gerade auf Blankeis, fährt gerade durch Hitze. */
  icy = false;
  hot = false;
  /** Welche Hitzefelder für ihn gelten. Setzt das Rennen, siehe Race.stage. */
  stage = 0;
  lost = false;

  lap = 1;
  lapTime = 0;
  lastLap = 0;
  bestLap = 0;
  readonly events: SimEvent[] = [];

  /** Vorzeichenbehafteter Weg seit dem Start, 0 = erste Überfahrt der Ziellinie. */
  private odometer = 0;
  private nextLine = 0;
  private started = false;
  private dashCooldown = 0;
  private damageCooldown = 0;
  /** So lange kostet die Bande nach einer Druckwelle nichts. */
  private spared = 0;
  private overRoad = true;
  private readonly right = new Vector3();
  private readonly tmp = new Vector3();
  private readonly prevNormal = new Vector3();
  private readonly prevTangent = new Vector3();
  private readonly q = new Quaternion();
  private readonly surf = createSurfacePoint();

  constructor(track: Track, params: ShipParams) {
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
    this.boostLeft = this.dashLeft = this.choked = this.airTime = this.draft = 0;
    this.sinceWall = 99;
    this.recharging = this.icy = this.hot = false;
    this.lost = false;
    this.stage = 0;
    this.lap = 1;
    this.lapTime = 0;
    this.lastLap = 0;
    this.odometer = track.delta(0, f.s);
    this.nextLine = track.length;
    this.started = false;
    this.dashCooldown = this.damageCooldown = this.spared = 0;
    this.overRoad = true;
    this.events.length = 0;
  }

  /** Setzt den Gleiter mit Tempo an eine Stelle der Strecke. `lane` ist die Querlage -1..1. */
  placeAt(s: number, lane: number, speed: number): void {
    const f = this.track.frameAt(s, this.local.frame);
    const u = (lane * f.width) / 2;
    this.track.surface(f, u, this.params.hoverHeight, this.surf);
    this.pos.copy(this.surf.pos);
    this.normal.copy(this.surf.normal);
    this.forward.copy(f.tangent);
    this.vel.copy(f.tangent).multiplyScalar(speed);
    this.local.s = f.s;
    this.local.u = u;
    this.odometer = this.track.delta(0, f.s);
  }

  /** Setzt einen Gestürzten wieder auf die Strecke. Die Runde läuft weiter, `away` Sekunden Pause zählen mit. */
  recover(s: number, lane: number, speed: number, cost: number, least: number, away: number): void {
    const way = this.odometer + this.track.delta(this.local.s, s);
    this.placeAt(s, lane, speed);
    this.odometer = way;
    this.lapTime += away;
    this.energy = Math.max(Math.min(this.energy, least), this.energy - cost);
    this.grounded = this.overRoad = true;
    this.hover = this.local.h = this.params.hoverHeight;
    this.steer = this.lean = this.drift = this.yawRate = this.hoverVel = 0;
    this.boostLeft = this.dashLeft = this.airTime = 0;
    this.icy = this.hot = this.lost = false;
  }

  /** Ein geschenkter Boost. */
  rocket(): void {
    this.boostLeft = this.params.boostTime;
    this.events.push({ type: 'boost' });
  }

  /** Tempo quer zur Strecke, positiv nach rechts. */
  sideSpeed(): number {
    return this.vel.dot(this.track.surface(this.local.frame, this.local.u, 0, this.surf).lateral);
  }

  /** Stoß entlang der Strecke und quer dazu, in m/s. */
  push(along: number, aside: number): void {
    this.track.surface(this.local.frame, this.local.u, 0, this.surf);
    this.vel.addScaledVector(this.local.frame.tangent, along).addScaledVector(this.surf.lateral, aside);
  }

  /** Schiebt den Gleiter ein Stück beiseite, an der Bande ist Schluss. Ergebnis: wie weit er in die gewünschte Richtung kam. */
  nudge(along: number, aside: number): number {
    const want = Math.hypot(along, aside);
    if (want < 1e-6) return 0;
    const { track, local, surf } = this;
    this.odometer += along;
    if (!this.grounded) {
      track.surface(local.frame, local.u, 0, surf);
      this.pos.addScaledVector(local.frame.tangent, along).addScaledVector(surf.lateral, aside);
      track.locate(this.pos, local.s, local);
      return want;
    }
    track.frameAt(local.s + along, local.frame);
    local.s = local.frame.s;
    const from = local.u;
    const limit = track.zoneAt('open', local.s) ? Infinity : Math.max(Math.abs(from), local.frame.width / 2 - this.params.halfWidth);
    local.u = clamp(from + aside, -limit, limit);
    track.surface(local.frame, local.u, local.h, surf);
    this.pos.copy(surf.pos);
    this.align(surf.normal);
    return (along * along + (local.u - from) * aside) / want;
  }

  /** Dreht die Nase um den Anteil `part` von der Seite `side` weg, falls sie dorthin zeigt. */
  turnAway(side: number, part: number): void {
    const { lateral } = this.track.surface(this.local.frame, this.local.u, 0, this.surf);
    const into = this.forward.dot(lateral) * side;
    if (into <= 0) return;
    this.forward.addScaledVector(lateral, -side * into * part);
    this.forward.addScaledVector(this.normal, -this.forward.dot(this.normal)).normalize();
  }

  /** Berührung mit einem anderen Gleiter. `side`: wo er ist, -1 links, 1 rechts. */
  hit(amount: number, impact: number, side: number): void {
    this.events.push({ type: 'hit', impact, side });
    this.damage(amount);
  }

  /** Neben ihm ist jemand explodiert. `near`: 0 am Rand der Druckwelle bis 1 mittendrin. `least` Energie bleibt ihm immer. Auch die Bande, an die ihn der Stoß drückt, kostet kurz nichts: Daran scheidet niemand aus. */
  shock(amount: number, least: number, near: number, side: number): void {
    this.events.push({ type: 'wave', near, side });
    this.damage(Math.min(amount, Math.max(0, this.energy - least)));
    this.spared = 0.4;
  }

  /** Weg seit der Ziellinie in Metern, über alle Runden. In der Aufstellung davor negativ. */
  get distance(): number {
    return this.odometer;
  }

  get speed(): number {
    return this.vel.length();
  }

  get boosting(): boolean {
    return this.boostLeft > 0 || this.dashLeft > 0;
  }

  /** Schräglage, in die ihn Lenken und Seitenschub legen, im Bogenmaß. Nur für die Darstellung. */
  get bank(): number {
    return -(this.steer * 0.3 * Math.min(1, (this.speed / this.params.maxSpeed) * 1.4) + this.lean * 0.34);
  }

  /** So gut hält die Fahrbahn hier, 1 = wie immer. */
  get hold(): number {
    return this.icy ? ICE.hold + (ICE.edge - ICE.hold) * Math.abs(this.lean) : 1;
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
    this.choked = Math.max(0, this.choked - dt);
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.damageCooldown = Math.max(0, this.damageCooldown - dt);
    this.spared = Math.max(0, this.spared - dt);

    const bothLean = input.leanLeft && input.leanRight;
    const leanTarget = bothLean ? 0 : (input.leanRight ? 1 : 0) - (input.leanLeft ? 1 : 0);
    const steerTarget = clamp(input.steer, -1, 1);
    const steerRate = Math.abs(steerTarget) > Math.abs(this.steer) && steerTarget * this.steer >= 0
      ? p.steerRise : p.steerFall;
    this.steer += (steerTarget - this.steer) * approach(steerRate, dt);
    this.lean += (leanTarget - this.lean) * approach(p.leanRise, dt);
    const driftTarget = (input.drift || bothLean) && this.grounded ? 1 : 0;
    this.drift += (driftTarget - this.drift) * approach(driftTarget ? p.driftBlendIn : p.driftBlendOut, dt);

    if (input.boost && this.boostLeft <= 0 && this.choked <= 0 && this.energy > p.boostCost) {
      this.boostLeft = p.boostTime;
      this.energy -= p.boostCost;
      this.events.push({ type: 'boost' });
    }

    if (this.grounded) this.stepGrounded(input, dt);
    else this.stepAir(input, dt);

    this.updateLap(sBefore, dt);
  }

  /** Größte Drehrate in rad/s bei diesem Tempo, ohne Seitenschub. */
  turnRate(speed: number): number {
    const p = this.params;
    const k = clamp(speed / p.maxSpeed, 0, 1);
    let rate = p.turnLow + (p.turnHigh - p.turnLow) * k * (2 - k);
    const over = clamp((speed / p.maxSpeed - 1) / (p.boostTopFactor - 1), 0, 1);
    rate += (p.turnBoost - p.turnHigh) * over;
    // Im Stand soll er sich drehen können, aber nicht kreiseln.
    return rate * clamp(0.35 + speed / 40, 0, 1);
  }

  private rotateHeading(input: ShipInput, speed: number, scale: number, dt: number): void {
    const p = this.params;
    let target = this.steer * this.turnRate(speed);
    target *= 1 + p.leanTurn * (1 - this.drift) * this.lean * Math.sign(this.steer) * Math.min(1, Math.abs(this.steer) * 2);
    target *= 1 + (p.driftTurn - 1) * this.drift;
    target += this.lean * p.leanYaw;
    target *= scale;
    if (input.brake > 0 && this.grounded) target *= 1 + 0.18 * input.brake;
    if (this.grounded && isTube(this.local.frame)) target = this.windRound(target, speed);
    this.yawRate += (target - this.yawRate) * approach(p.yawResponse, dt);
    this.q.setFromAxisAngle(this.normal, -this.yawRate * dt);
    this.forward.applyQuaternion(this.q);
    this.forward.addScaledVector(this.normal, -this.forward.dot(this.normal)).normalize();
    this.right.crossVectors(this.forward, this.normal);
  }

  /**
   * Auf der Röhre wird aus gehaltenem Lenken eine Schraube nach vorn, höchstens eine Umrundung je Sekunde. Ohne diese Grenze
   * stellte sich der Gleiter quer, liefe auf der Stelle im Kreis, und weder Auge noch Kamera kämen hinterher.
   */
  private windRound(rate: number, speed: number): number {
    const { frame } = this.local;
    const angle = Math.atan2(this.forward.dot(this.surf.lateral), this.forward.dot(frame.tangent));
    const limit = Math.asin(Math.min(MAX_WIND, frame.width / Math.max(speed, 1)));
    const share = Math.abs(angle) / limit;
    if (rate * angle > 0) rate *= clamp((1 - share) * 3, 0, 1);
    return rate - Math.sign(angle) * Math.max(0, Math.abs(angle) - limit) * UNWIND;
  }

  /** Aktuelles Tempolimit. Boost und Schubplatte heben es an, am Boden wie in der Luft. */
  private topSpeed(): number {
    const p = this.params;
    const top = p.maxSpeed * (1 + p.draftTop * this.draft) * (this.hot && this.energy <= HEAT.low ? HEAT.top : 1);
    const lift = this.boostLeft > 0 ? p.boostTopFactor : this.dashLeft > 0 ? p.dashTopFactor : 1;
    return top * (this.icy ? Math.max(lift, ICE.top) : lift);
  }

  private engine(vf: number, input: ShipInput, dt: number): number {
    const p = this.params;
    const top = this.topSpeed();
    let thrust = (p.thrust + p.draftThrust * this.draft) * (this.choked > 0 ? 0 : input.throttle);
    if (this.boostLeft > 0) thrust = p.boostThrust;
    else if (this.dashLeft > 0) thrust = Math.max(thrust, p.dashThrust);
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
    const grip = (p.grip + (p.driftGrip - p.grip) * this.drift) * this.hold;
    const cap = (p.maxLateral + (p.driftMaxLateral - p.maxLateral) * this.drift) * this.hold;
    const keep = p.gripKeep + (p.driftKeep - p.gripKeep) * this.drift;
    vl += clamp(-vl * approach(grip, dt), -cap * dt, cap * dt);
    const kept = Math.sqrt(Math.max(0, speedBefore * speedBefore - vl * vl)) * (vf < 0 ? -1 : 1);
    vf += (kept - vf) * keep;

    // Seitenschub lenkt das Tempo nur um. Würde er es erhöhen, machte die Haftung daraus
    // Vortrieb, und Schrägfahren mit Gegenlenken wäre schneller als Geradeausfahren.
    const speedNow = Math.hypot(vf, vl);
    vl += this.lean * p.leanForce * clamp(Math.abs(vf) / 60, 0, 1) * (1 - this.drift) * dt;
    vf = Math.sqrt(Math.max(0, speedNow * speedNow - vl * vl)) * (vf < 0 ? -1 : 1);
    vf = this.engine(vf, input, dt);
    vf -= p.slopeGravity * this.forward.y * dt * clamp(Math.abs(vf) / 40, 0, 1);

    this.vel.copy(this.forward).multiplyScalar(vf).addScaledVector(this.right, vl);

    // Bewegen, neu projizieren, Tempo und Nase auf die neue Flächennormale mitnehmen
    this.prevNormal.copy(this.normal);
    this.prevTangent.copy(local.frame.tangent);
    this.pos.addScaledVector(this.vel, dt);
    track.locate(this.pos, local.s, local);
    const half = local.frame.width / 2;

    if (track.zoneAt('gap', local.s) || (Math.abs(local.u) > half && !isTube(local.frame) && track.zoneAt('open', local.s))) {
      this.takeOff();
      return;
    }

    if (!track.zoneAt('open', local.s)) {
      if (local.frame.curl < ROLLING) this.followLip(half, dt);
      else this.collideWalls(half - p.halfWidth, dt);
    }

    track.surface(local.frame, local.u, 0, surf);
    if (isTube(local.frame)) this.carryRound();
    const load = this.normalLoad(surf.normal, dt);
    const lift = (p.hoverHeight - local.h) * p.hoverSpring - this.hoverVel * p.hoverDamping - load * p.hoverLoad;
    this.hoverVel += lift * dt;
    local.h = clamp(this.hover + this.hoverVel * dt, p.hoverMin, p.hoverMax);
    this.hover = local.h;
    track.surface(local.frame, local.u, local.h, surf);
    this.pos.copy(surf.pos);
    this.align(surf.normal);

    this.applyZones(local.u / half, dt);
  }

  /**
   * Seitlich und unten an der Röhre bremst ihre eigene Kurve niemanden aus, der gerade herumkreiselt: Drückt sie gegen seine
   * Richtung, führt sie ihn stattdessen mit. Sonst käme links nicht wieder hoch, wer rechts hinuntergeht. Oben lenkt man selbst.
   */
  private carryRound(): void {
    const { local, surf } = this;
    const share = Math.min(1, 1 - surf.normal.dot(local.frame.up));
    const bend = this.tmp.subVectors(local.frame.tangent, this.prevTangent).dot(surf.lateral);
    if (bend * this.vel.dot(surf.lateral) <= 0) return;
    this.q.setFromAxisAngle(surf.normal, -bend * share);
    this.vel.applyQuaternion(this.q);
    this.forward.applyQuaternion(this.q);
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

  /**
   * Rand der Fahrbahn, wo sie sich zur Röhre rollt oder wieder öffnet. Wer dort gerade herumkreiselt, stößt nicht an: Der Rand
   * lenkt Tempo und Nase weich nach vorn, bis die Röhre zu ist. Je schmaler der Spalt, desto näher lässt er heran.
   */
  private followLip(half: number, dt: number): void {
    const { local, surf, vel } = this;
    const slit = (half * 2 * (2 * Math.PI + local.frame.curl)) / -local.frame.curl;
    const limit = half - this.params.halfWidth * Math.min(1, slit / 8);
    if (Math.abs(local.u) <= limit) return;
    const side = Math.sign(local.u);
    local.u = side * limit;
    this.track.surface(local.frame, local.u, 0, surf);
    const out = vel.dot(surf.lateral) * side;
    if (out <= 0) return;
    const along = vel.dot(local.frame.tangent);
    const turn = Math.atan2(out, Math.abs(along)) * approach(LIP_TURN, dt);
    this.q.setFromAxisAngle(surf.normal, turn * side * (along < 0 ? -1 : 1));
    vel.applyQuaternion(this.q);
    this.forward.applyQuaternion(this.q);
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
      const bounce = Math.max(p.wallMinBounce, out * p.wallRestitution);
      this.vel.addScaledVector(surf.lateral, -side * (out + bounce));
      this.vel.multiplyScalar(1 - Math.min(0.4, out * p.wallSpeedLoss));
      if (this.damageCooldown <= 0 && out > p.wallDamageMin) {
        this.damageCooldown = p.wallDamageCooldown;
        if (!this.spared) this.damage(Math.min(p.wallDamageMax, out * p.wallDamage));
        this.events.push({ type: 'wall', impact: out, side });
      }
      // Nase von der Wand wegdrehen, sonst bohrt man sich bei Vollgas fest.
      this.turnAway(side, 0.55);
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
    this.icy = this.track.zoneAt('ice', this.local.s, uFrac) !== undefined;
    this.hot = this.track.zoneAt('heat', this.local.s, uFrac, this.stage) !== undefined;
    if (this.hot) this.energy = Math.max(Math.min(this.energy, HEAT.least), this.energy - HEAT.drain * dt);

    if (this.track.zoneAt('dash', this.local.s, uFrac)) {
      if (this.dashCooldown <= 0) {
        this.dashLeft = p.dashTime;
        const room = p.maxSpeed * p.dashTopFactor - this.vel.dot(this.forward);
        this.vel.addScaledVector(this.forward, clamp(room, 0, p.dashKick));
        this.events.push({ type: 'dash' });
      }
      // Solange man auf der Platte ist, bleibt sie gesperrt
      this.dashCooldown = p.dashCooldown;
    }
  }

  private takeOff(): void {
    this.grounded = false;
    this.airTime = 0;
    this.overRoad = false;
    this.recharging = this.icy = this.hot = false;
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
    const top = this.topSpeed();
    if (this.boosting && hNew < top) {
      const thrust = (this.boostLeft > 0 ? p.boostThrust : p.dashThrust) * p.airBoost;
      hNew = Math.min(top, hNew + thrust * (1 - Math.pow(hNew / top, p.thrustCurve)) * dt);
    }
    const hl = Math.hypot(hx, hz) || 1;
    const g = p.gravity + (p.gravityGlide - p.gravity) * glide * (1 - dive) + (p.gravityDive - p.gravity) * dive;
    this.vel.set((hx / hl) * hNew, vy - g * dt, (hz / hl) * hNew);

    this.pos.addScaledVector(this.vel, dt);
    track.locate(this.pos, local.s, local);

    // Lage sanft an die Fahrbahn darunter angleichen, damit man passend aufsetzt
    this.tmp.copy(this.normal).lerp(local.frame.up, approach(2.6, dt)).normalize();
    this.q.setFromUnitVectors(this.normal, this.tmp);
    this.forward.applyQuaternion(this.q);
    this.normal.copy(this.tmp);

    const half = local.frame.width / 2;
    const overRoad = !track.zoneAt('gap', local.s) && Math.abs(local.u) <= half;
    // Von oben kommend immer landen. Wer die Kante der Lücke zu tief erreicht, landet nicht mehr.
    if (overRoad && local.h <= p.hoverHeight && (this.overRoad || local.h > -0.4)) {
      this.land();
      return;
    }
    this.overRoad = overRoad && local.h > p.hoverHeight;
    // Zu tief für die Landekante: Er prallt gegen ihre Stirn, weiter unten gegen das, was dort steht
    const edge = overRoad && local.h <= -0.4 && local.h > -DECK;
    const low = local.h < -0.4 || Math.abs(local.u) > half + 6;
    if (edge || (low && track.solid?.(this.tmp.copy(this.pos).addScaledVector(this.forward, this.params.nose)))) {
      this.vel.set(0, 0, 0);
      this.lose('fall');
    } else if (this.pos.y < 0.5 || local.h < -70 || (low && this.airTime > LONGEST_FALL)) this.lose('fall');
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
    this.overRoad = true;
    this.hover = p.hoverHeight;
    this.hoverVel = -Math.min(14, impact * 0.3);
    this.events.push({ type: 'land', impact, airTime: this.airTime });
  }

  /**
   * Rundenzählung über den zurückgelegten Weg statt über Linienüberfahrten. Zurücksetzen und
   * noch einmal über die Linie zählt so nicht. Die Uhr läuft ab der ersten Bewegung.
   */
  private updateLap(sBefore: number, dt: number): void {
    this.odometer += this.track.delta(sBefore, this.local.s);
    if (!this.started) {
      if (this.vel.lengthSq() < 0.25) return;
      this.started = true;
    }
    this.lapTime += dt;
    if (this.odometer < this.nextLine) return;
    this.nextLine += this.track.length;
    this.lastLap = this.lapTime;
    if (this.bestLap === 0 || this.lapTime < this.bestLap) this.bestLap = this.lapTime;
    this.events.push({ type: 'lap', time: this.lapTime });
    this.lap++;
    this.lapTime = 0;
  }
}
