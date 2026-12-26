import { Vector3 } from 'three';
import type { Mixer } from '../../audio/mixer';
import { PARKED, type Drive } from '../../audio/soundscape';
import type { Venue } from '../../game/venue';
import type { ChaseCamera } from '../../render/chase-camera';
import type { ShipSim } from '../../sim/ship-sim';
import type { Craft } from './craft';

/** Weiter weg ist kein Gegner mehr zu hören, in Metern. */
const EARSHOT = 120;
/** Er zischt vorbei, wenn er so dicht und mindestens so viel schneller oder langsamer ist, in Metern und m/s. */
const PASS = { near: 16, speed: 9, every: 0.3 } as const;
/** Ein Bogen ist am lautesten, wenn man darunter ist, darum beginnt sein Klang vorher. Folgt einer so dicht auf den anderen, zischt nur der erste. In Sekunden. */
const ARCH = { lead: 0.28, apart: 1.2, slow: 0.35 } as const;
/** So weit weg sind Zuschauer noch halb so laut wie direkt daneben, in Metern. */
const CHEER = 85;
/** Ab dieser Krümmung wirft die Fahrbahn den Schall voll zurück, im Bogenmaß. */
const GUTTER = 2.6;
/** Ein Platz zählt erst, wenn er so lange hält. In den ersten Sekunden wechselt er dauernd, da bleibt es still. */
const RANK = { holds: 0.6, every: 1.6, quiet: 5 } as const;

/** Was der Spieler hört, während er fährt: den eigenen Gleiter, die Gegner und was am Rand der Strecke steht. */
export class Ears {
  private readonly audio: Mixer;
  private readonly craft: Craft;
  private readonly chase: ChaseCamera;
  private readonly drive: Drive = { ...PARKED, alive: true };
  private readonly toward = new Vector3();
  private readonly right = new Vector3();
  private readonly closing = new Vector3();
  private readonly by = new Vector3();
  /** Bis wann kein weiterer Bogen, Vorbeiflug oder Platzwechsel zu hören ist. */
  private archAt = 0;
  private passAt = 0;
  private rankAt = 0;
  /** Wo der Spieler eben war. */
  private s = 0;
  /** Wer eben noch vorn lag: 1, hinten: -1, zu weit weg: 0. */
  private sides: Int8Array = new Int8Array(0);
  /** Der Platz, der zuletzt galt, der neue und seit wann. */
  private place = 0;
  private next = 0;
  private since = 0;

  constructor(audio: Mixer, craft: Craft, chase: ChaseCamera) {
    this.audio = audio;
    this.craft = craft;
    this.chase = chase;
  }

  /** Führt die Dauergeräusche nach und meldet, was vorbeikommt. `throttle` = Gas, `rivals` = die Gegner sind mit auf der Strecke. */
  update(venue: Venue, throttle: number, rivals: boolean, time: number): void {
    const { drive, craft } = this;
    const { sim, wreck, me } = venue;
    this.right.crossVectors(this.chase.fwd, this.chase.up);
    this.rival(venue, rivals, time);
    this.crowd(venue);
    drive.alive = !wreck.blast.active;
    drive.done = me.finish > 0;
    drive.speed = craft.target.speed;
    drive.throttle = throttle;
    drive.boost = craft.glow;
    drive.airborne = !sim.grounded;
    drive.draft = drive.alive ? sim.draft : 0;
    drive.scraping = craft.scraping;
    drive.recharging = sim.recharging && drive.alive;
    drive.hazard = sim.icy || sim.hot;
    drive.hot = sim.hot;
    drive.hall = sim.grounded ? Math.max(0, Math.min(1, sim.local.frame.curl / GUTTER)) : 0;
    if (drive.alive) this.arches(venue, time);
    if (rivals && drive.alive) this.rank(venue, time);
    this.audio.drive(drive);
  }

  /** Sucht den Gegner, der am lautesten zu hören ist: den nächsten. Beim Vorbeiziehen fällt seine Tonhöhe. */
  private rival({ field, race, sim, track }: Venue, rivals: boolean, time: number): void {
    const { drive, toward, right, closing, craft: { target } } = this;
    let near = Infinity;
    drive.rival = 0;
    if (!rivals) return;
    if (this.sides.length !== field.ships.length) this.sides = new Int8Array(field.ships.length);
    for (let i = 0; i < field.ships.length; i++) {
      const other = field.ships[i]!;
      const d = other.pos.distanceToSquared(target.pos);
      const side = other.lost || d > EARSHOT ** 2 ? 0 : track.delta(sim.local.s, other.local.s) < 0 ? -1 : 1;
      if (side * this.sides[i]! < 0 && d < PASS.near ** 2) this.pass(other, race.phase === 'green', time);
      this.sides[i] = side;
      if (!side || d >= near) continue;
      near = d;
      toward.copy(other.pos);
      closing.copy(other.vel);
      drive.kind = field.kinds[i]!;
    }
    if (near > EARSHOT ** 2) return;
    toward.sub(target.pos).normalize();
    const revs = 0.75 + closing.length() / 900;
    const speed = -toward.dot(closing.sub(target.vel));
    drive.doppler = Math.max(0.6, Math.min(1.5, revs * (1 + speed / 260)));
    drive.side = Math.max(-0.8, Math.min(0.8, toward.dot(right)));
    drive.rival = (race.phase === 'green' ? 1 : 0.4) / (1 + near / 14 ** 2);
  }

  /** Eben war er noch vorn, jetzt ist er hinten, oder umgekehrt. */
  private pass(other: ShipSim, green: boolean, time: number): void {
    const { by, right, craft: { target } } = this;
    const speed = by.subVectors(other.vel, target.vel).length();
    if (!green || speed < PASS.speed || time < this.passAt) return;
    this.passAt = time + PASS.every;
    const side = by.subVectors(other.pos, target.pos).dot(right) / PASS.near;
    this.audio.play('pass', 0.3 + speed / 70, Math.max(-0.8, Math.min(0.8, 1.5 * side)));
  }

  /** Bögen und Ringe zischen vorbei, je schneller, desto lauter. */
  private arches({ track, environment, sim }: Venue, time: number): void {
    const speed = sim.vel.dot(sim.local.frame.tangent);
    const s = track.wrap(sim.local.s + speed * ARCH.lead);
    const way = track.delta(this.s, s);
    this.s = s;
    const share = speed / sim.params.maxSpeed;
    // Ein größerer Sprung war keine Fahrt, sondern ein Neustart
    if (share < ARCH.slow || way <= 0 || way > 80) return;
    for (const arch of environment.arches) {
      const ahead = track.delta(arch, s);
      if (ahead < 0 || ahead >= way) continue;
      if (time >= this.archAt) this.audio.play('ring', 0.2 + 0.6 * (share - ARCH.slow), 0, 0.85 + 0.2 * share);
      this.archAt = time + ARCH.apart;
      return;
    }
  }

  /** Der nächste Turm voller Zuschauer. */
  private crowd({ environment }: Venue): void {
    const { drive, toward, right, craft: { target } } = this;
    let near = Infinity;
    for (const stand of environment.stands) {
      // Sie stehen auf allen Stockwerken, die Höhe zählt nicht
      const d = Math.hypot(stand.x - target.pos.x, stand.z - target.pos.z);
      if (d >= near) continue;
      near = d;
      toward.subVectors(stand, target.pos).setY(0);
    }
    drive.stands = near > 6 * CHEER ? 0 : 1 / (1 + (near / CHEER) ** 2);
    drive.standSide = near > 6 * CHEER ? 0 : Math.max(-0.7, Math.min(0.7, toward.normalize().dot(right)));
  }

  /** Ein Ton, wenn ein Platz gewonnen oder verloren ist. */
  private rank({ me, race }: Venue, time: number): void {
    const { place } = me;
    if (race.phase !== 'green' || race.clock < RANK.quiet || me.finish || !this.place) {
      this.place = this.next = place;
      return;
    }
    if (place !== this.next) {
      this.next = place;
      this.since = time;
    }
    if (place === this.place || time - this.since < RANK.holds || time < this.rankAt) return;
    this.audio.play(place < this.place ? 'up' : 'down');
    this.place = place;
    this.rankAt = time + RANK.every;
  }

  /** Ein Gegner ist explodiert. */
  bang(other: ShipSim): void {
    const { toward, right, chase } = this;
    toward.subVectors(other.pos, this.craft.target.pos);
    const far = toward.length();
    this.audio.play('bang', 1 / (1 + (far / 55) ** 2), toward.dot(right.crossVectors(chase.fwd, chase.up)) / Math.max(far, 12));
  }
}
