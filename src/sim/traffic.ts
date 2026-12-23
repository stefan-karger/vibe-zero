import { createFrame, type Track } from '../track/track';
import type { Driver } from './driver';
import type { Race, Racer } from './race';
import { LINE_ROOM } from './racing-line';

/** So oft je Sekunde schaut ein Fahrer sich um. */
const RATE = 20;
/** Spuren zur Auswahl, in Metern neben der Ideallinie. */
const LANES = 8;
const LANE = 2.2;
/** Vorausschau in Sekunden bis zur Begegnung. */
const HORIZON = 2;
/** Länge eines Gleiters mit etwas Luft. */
const NOSE_TO_TAIL = 9;

/** So dicht voraus stört ihn auch jemand, zu dem der Abstand gleich bleibt. */
const CLOSE = 40;

/** Ab diesem Seitenabstand fährt er vorbei, sonst folgt er in diesem Abstand. */
const CLEAR = 4.6;
const FOLLOW = 13;
/** Übliches Tempo quer beim Spurwechsel in m/s. */
const SIDEWAYS = 11;

export const TRAFFIC = {
  /** Zug zur Ideallinie, und wie sehr er nachlässt, wenn viele um ihn herum sind. */
  pull: 0.012, crowd: 0.5,
  /** Scheu vor einer Spur, in der gleich oder schon jemand ist, und vor echter Berührung. */
  shy: 4, urgent: 12, touch: 6,
  /** Drang, an dem vorbeizukommen, der ihn aufhält. */
  tail: 0.45,
};

/** Eigenheiten im Verkehr. */
export interface Manners {
  /** Seitlicher Abstand von Mitte zu Mitte, den er beim Vorbeifahren sucht, in Metern. Berührung bei 4,2. */
  berth: number;
}

interface Other {
  racer: Racer;
  gap: number;
  /** Sekunden bis zur Begegnung, 0 = schon nebeneinander. */
  soon: number;
  /** Wo er dann ungefähr ist: Er behält seinen Abstand zur Ideallinie. */
  s: number;
  u: number;
  limit: number;
}

/** Augen eines Fahrers: sucht eine freie Spur, überholt, weicht aus und hält Abstand, wenn nichts frei ist. */
export class Lookout {
  readonly manners: Manners = { berth: 5.6 };
  private readonly race: Race;
  private readonly me: Racer;
  private readonly driver: Driver;
  private readonly track: Track;
  private readonly frame = createFrame();
  private readonly others: Other[] = [];
  private count = 0;
  private wait: number;

  constructor(track: Track, race: Race, me: Racer, driver: Driver) {
    this.track = track;
    this.race = race;
    this.me = me;
    this.driver = driver;
    this.wait = (me.id % 6) / 120;
    for (let i = 1; i < race.racers.length; i++) this.others.push({ racer: me, gap: 0, soon: 0, s: 0, u: 0, limit: 0 });
  }

  step(dt: number): void {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait += 1 / RATE;
    const { sim } = this.me;
    if (sim.lost) return;
    // Weggestoßen oder zurückgesetzt: von dort weiterfahren
    if (Math.abs(this.driver.off) > 4) this.driver.settle();
    this.look();
    this.choose();
  }

  private look(): void {
    const { track, driver, race, me } = this;
    const { sim } = me;
    this.count = 0;
    for (const o of race.racers) {
      if (o === me || o.out || o.sim.lost) continue;
      const gap = track.delta(sim.local.s, o.sim.local.s);
      if (gap < -NOSE_TO_TAIL - 5 || gap > 320) continue;
      const closing = sim.speed - o.sim.speed;
      const beside = Math.abs(gap) < NOSE_TO_TAIL;
      const soon = beside ? 0 : gap < 0 ? (closing < -2 ? (-gap - NOSE_TO_TAIL) / -closing : HORIZON) : closing > 1 ? (gap - NOSE_TO_TAIL) / closing : HORIZON;
      if (soon >= HORIZON && (gap < 0 || gap > CLOSE)) continue;
      const slot = this.others[this.count++]!;
      slot.racer = o;
      slot.gap = gap;
      slot.soon = soon;
      slot.s = o.sim.local.s + o.sim.speed * Math.min(soon, HORIZON);
      track.frameAt(slot.s, this.frame);
      slot.limit = this.frame.width / 2 - LINE_ROOM;
      const reach = slot.limit + 3;
      slot.u = Math.max(-reach, Math.min(reach, driver.path(slot.s) + o.sim.local.u - driver.path(o.sim.local.s)));
    }
  }

  private choose(): void {
    const { driver, me, manners } = this;
    const here = me.sim.local.u;
    let best = driver.goal;
    let least = Infinity;
    const from = driver.goal;
    const held = driver.hold !== Infinity;
    let near = 0;
    for (let i = 0; i < this.count; i++) if (Math.abs(this.others[i]!.gap) < 25) near++;
    const pull = TRAFFIC.pull / (1 + TRAFFIC.crowd * near);
    for (let k = -LANES; k <= LANES; k++) {
      const x = k * LANE;
      let cost = pull * x * x + 0.03 * Math.abs(x - driver.goal);
      for (let i = 0; i < this.count; i++) {
        const o = this.others[i]!;
        const u = driver.laneAt(o.s, x, o.limit);
        const apart = Math.abs(u - o.u);
        if (apart < manners.berth) {
          // Wer wegen eines Vordermanns vom Gas musste, holt ihn nicht mehr ein, will aber trotzdem vorbei
          const urgent = Math.max(1 - o.soon / HORIZON, held && o.gap > 0 ? (1 - o.gap / CLOSE) * TRAFFIC.tail : 0);
          if (urgent > 0) cost += (1 - apart / manners.berth) * (TRAFFIC.shy + TRAFFIC.urgent * urgent) + (apart < CLEAR ? TRAFFIC.touch * urgent : 0);
        }
        // Wer neben mir fährt, lässt mich nicht auf die andere Seite
        if (o.soon < 0.15 && (o.racer.sim.local.u - here) * (o.racer.sim.local.u - u) < 0) cost += 25;
      }
      if (cost < least) {
        least = cost;
        best = x;
      }
    }
    driver.goal = best;
    this.keepOff(best - from);
  }

  /** Abstand nach vorn: vom Gas, solange der Vordermann im Weg ist und der Spurwechsel nicht mehr rechtzeitig fertig wird. */
  private keepOff(change: number): void {
    const { driver, me } = this;
    const here = me.sim.local.u;
    driver.hold = Infinity;
    driver.calm = false;
    for (let i = 0; i < this.count; i++) {
      const o = this.others[i]!;
      if (o.gap <= 0) continue;
      const theirs = o.racer.sim;
      const aside = Math.abs(theirs.local.u - here);
      if (aside > CLEAR) continue;
      driver.calm = true;
      // So lange dauert es, bis er seitlich vorbei ist
      const need = 0.15 + (CLEAR - aside) / SIDEWAYS + (Math.abs(change) < 1 ? 0.3 : 0);
      if (o.soon < need) driver.hold = Math.min(driver.hold, theirs.speed - Math.max(0, FOLLOW - o.gap) * 1.5);
    }
  }
}
