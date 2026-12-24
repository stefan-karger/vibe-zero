import { Vector3 } from 'three';
import type { Mixer } from '../../audio/mixer';
import type { Drive } from '../../audio/soundscape';
import type { Venue } from '../../game/venue';
import type { ChaseCamera } from '../../render/chase-camera';
import type { ShipSim } from '../../sim/ship-sim';
import type { Craft } from './craft';

/** Weiter weg ist kein Gegner mehr zu hören, in Metern. */
const EARSHOT = 120;

/** Was der Spieler hört, während er fährt: den eigenen Gleiter, den nächsten Gegner und Explosionen ringsum. */
export class Ears {
  private readonly audio: Mixer;
  private readonly craft: Craft;
  private readonly chase: ChaseCamera;
  private readonly drive: Drive = { alive: true, speed: 0, throttle: 0, boost: 0, airborne: false, draft: 0, scraping: false, recharging: false, rival: 0, side: 0, doppler: 1 };
  private readonly toward = new Vector3();
  private readonly right = new Vector3();

  constructor(audio: Mixer, craft: Craft, chase: ChaseCamera) {
    this.audio = audio;
    this.craft = craft;
    this.chase = chase;
  }

  /** Führt die Dauergeräusche nach. `throttle` = Gas, `racing` = die Gegner sind mit auf der Strecke. */
  update(venue: Venue, throttle: number, racing: boolean): void {
    const { drive, craft } = this;
    const { sim, wreck } = venue;
    this.rival(venue, racing);
    drive.alive = !wreck.blast.active;
    drive.speed = craft.target.speed;
    drive.throttle = throttle;
    drive.boost = craft.glow;
    drive.airborne = !sim.grounded;
    drive.draft = drive.alive ? sim.draft : 0;
    drive.scraping = craft.scraping;
    drive.recharging = sim.recharging && drive.alive;
    this.audio.drive(drive);
  }

  /** Sucht den Gegner, der am lautesten zu hören ist: den nächsten. Beim Vorbeiziehen fällt seine Tonhöhe. */
  private rival({ field, race }: Venue, racing: boolean): void {
    const { drive, toward, right, chase, craft: { target } } = this;
    let near = Infinity;
    drive.rival = 0;
    if (!racing) return;
    for (const other of field.ships) {
      const d = other.pos.distanceToSquared(target.pos);
      if (other.lost || d >= near) continue;
      near = d;
      toward.copy(other.pos);
      drive.doppler = other.vel.length();
      right.copy(other.vel);
    }
    if (near > EARSHOT ** 2) return;
    toward.sub(target.pos).normalize();
    const closing = -toward.dot(right.sub(target.vel));
    drive.doppler = Math.max(0.6, Math.min(1.5, (0.75 + drive.doppler / 900) * (1 + closing / 260)));
    drive.side = Math.max(-0.8, Math.min(0.8, toward.dot(right.crossVectors(chase.fwd, chase.up))));
    drive.rival = (race.phase === 'green' ? 1 : 0.4) / (1 + near / 14 ** 2);
  }

  /** Ein Gegner ist explodiert. */
  bang(other: ShipSim): void {
    const { toward, right, chase } = this;
    toward.subVectors(other.pos, this.craft.target.pos);
    const far = toward.length();
    this.audio.play('blast', 0.9 / (1 + (far / 55) ** 2), toward.dot(right.crossVectors(chase.fwd, chase.up)) / Math.max(far, 12), 1.15);
  }
}
