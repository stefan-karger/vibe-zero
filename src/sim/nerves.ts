import type { Zone } from '../track/track';
import type { Course } from './driver';
import type { ShipInput, ShipSim } from './ship-sim';

/** So weit vor der Lücke reißt sich jeder zusammen, in Metern. */
const CAREFUL = 450;

/**
 * Fehler eines Fahrers, zufällig verteilt: Er verreißt das Lenkrad, bremst zu früh oder zündet vor einer Kurve.
 * Verändert nur seine Eingaben. Was daraus wird, entscheidet dieselbe Physik wie beim Spieler.
 */
export class Nerves {
  /** Fehler je Sekunde im Mittel. */
  rate = 0;
  /** Bisher gemachte Fehler. */
  made = 0;
  private readonly sim: ShipSim;
  private readonly course: Course;
  private readonly dice: () => number;
  private readonly gaps: readonly Zone[];
  private next = Infinity;
  private kind: 'steer' | 'lift' | 'boost' = 'steer';
  private left = 0;
  private side = 1;

  constructor(sim: ShipSim, course: Course, dice: () => number) {
    this.sim = sim;
    this.course = course;
    this.dice = dice;
    this.gaps = course.track.zones.filter((z) => z.kind === 'gap');
  }

  reset(): void {
    this.made = this.left = 0;
    this.draw();
  }

  private draw(): void {
    this.next = this.rate > 0 ? -Math.log(1 - this.dice()) / this.rate : Infinity;
  }

  apply(out: ShipInput, dt: number): void {
    if (this.left <= 0) {
      if (this.rate <= 0) return;
      this.next -= dt;
      if (this.next > 0) return;
      const { sim, course } = this;
      if (!sim.grounded || sim.lost || this.gaps.some((z) => course.track.wrap(z.s0 - sim.local.s) < CAREFUL)) return;
      const d = this.dice();
      this.kind = d < 0.5 ? 'steer' : d < 0.85 || sim.energy < 40 ? 'lift' : 'boost';
      this.side = this.dice() < 0.5 ? -1 : 1;
      this.left = this.kind === 'steer' ? 0.25 + 0.3 * this.dice() : 0.6 + 0.7 * this.dice();
      this.made++;
      this.draw();
    }
    this.left -= dt;
    if (this.kind === 'steer') out.steer = Math.max(-1, Math.min(1, out.steer + 0.6 * this.side));
    else if (this.kind === 'lift') {
      out.throttle = 0;
      out.brake = Math.max(out.brake, 0.45);
      out.boost = false;
    } else if (this.course.clear(this.sim.local.s) < 200) {
      out.boost = true;
      this.left = 0;
    }
  }
}
