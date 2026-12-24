import { createFrame, type Track } from '../track/track';
import type { Driver } from './driver';
import type { Race, Racer } from './race';
import { reach, wide } from './contact';
import { lineRoom } from './racing-line';

/** So oft je Sekunde schaut ein Fahrer sich um. */
const RATE = 20;
/** Spuren zur Auswahl, in Metern neben der Ideallinie. */
const LANES = 8;
const LANE = 2.2;
/** Vorausschau in Sekunden bis zur Begegnung. */
const HORIZON = 2;
/** So viel Luft in Metern rechnet er vorn und hinten zu einem Gleiter dazu, bevor er ihn neben sich sieht. */
const ALONG = 1.7;

/** So dicht voraus stört ihn auch jemand, zu dem der Abstand gleich bleibt. */
const CLOSE = 40;

/** Mit so viel Luft zur Seite fährt er vorbei, sonst folgt er. */
const ASIDE = 0.4;
/** Übliches Tempo quer beim Spurwechsel in m/s. */
const SIDEWAYS = 11;

export const TRAFFIC = {
  /** Zug zur Ideallinie, und wie sehr er nachlässt, wenn viele um ihn herum sind. */
  pull: 0.012, crowd: 0.5,
  /** Scheu vor einer Spur, in der gleich oder schon jemand ist, und vor echter Berührung. */
  shy: 4, urgent: 12, touch: 6,
  /** Drang, an dem vorbeizukommen, der ihn aufhält. */
  tail: 0.45,
  /** Verlockung des Windschattens. */
  lure: 6,
};

/** Eigenheiten im Verkehr. */
export interface Manners {
  /** So viel Luft sucht er beim Vorbeifahren zur Seite, in Metern. */
  berth: number;
  /** Abstand nach vorn in Metern, wenn kein Platz zum Vorbeifahren ist. */
  follow: number;
  /** Zug in den Windschatten des Vordermanns, 0 bis 1, negativ = meidet die Spur direkt dahinter. */
  tow: number;
  /** Angriffslust, 0 bis 1. Er rempelt, wer immer gerade neben ihm fährt. */
  ram: number;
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
  /** Seitenabstand von Mitte zu Mitte: ab `clear` kommt man an ihm vorbei, `berth` hätte er gern. */
  clear: number;
  berth: number;
}

/** Augen eines Fahrers: sucht eine freie Spur, überholt, weicht aus und hält Abstand, wenn nichts frei ist. */
export class Lookout {
  readonly manners: Manners = { berth: 1.4, follow: 13, tow: 0, ram: 0 };
  /** Sekunden, bis er wieder rempelt. */
  private truce = 0;
  private readonly race: Race;
  private readonly me: Racer;
  private readonly driver: Driver;
  private readonly track: Track;
  private readonly frame = createFrame();
  private readonly others: Other[] = [];
  private count = 0;
  private wait = 0;

  constructor(track: Track, race: Race, me: Racer, driver: Driver) {
    this.track = track;
    this.race = race;
    this.me = me;
    this.driver = driver;
    this.reset();
    for (let i = 1; i < race.racers.length; i++) this.others.push({ racer: me, gap: 0, soon: 0, s: 0, u: 0, limit: 0, clear: 0, berth: 0 });
  }

  /** Vor jedem Rennen aufrufen. */
  reset(): void {
    this.truce = 0;
    // Nicht alle im selben Tick
    this.wait = (this.me.id % 6) / 120;
  }

  step(dt: number): void {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait += 1 / RATE;
    const { sim } = this.me;
    if (sim.lost) return;
    this.truce -= 1 / RATE;
    if (this.driver.busy) return;
    // Weggestoßen oder zurückgesetzt: von dort weiterfahren
    if (Math.abs(this.driver.off) > 4) this.driver.settle();
    this.look();
    this.choose();
    if (this.manners.ram > 0 && this.truce <= 0) this.attack();
  }

  private look(): void {
    const { track, driver, race, me } = this;
    const { sim } = me;
    this.count = 0;
    for (const o of race.racers) {
      if (o === me || o.out || o.sim.lost) continue;
      const gap = track.delta(sim.local.s, o.sim.local.s);
      const nose = reach(sim.params, o.sim.params, ALONG);
      if (gap < -nose - 5 || gap > 320) continue;
      const closing = sim.speed - o.sim.speed;
      const beside = Math.abs(gap) < nose;
      const soon = beside ? 0 : gap < 0 ? (closing < -2 ? (-gap - nose) / -closing : HORIZON) : closing > 1 ? (gap - nose) / closing : HORIZON;
      if (soon >= HORIZON && (gap < 0 || gap > CLOSE)) continue;
      const slot = this.others[this.count++]!;
      slot.racer = o;
      slot.gap = gap;
      slot.soon = soon;
      slot.clear = wide(sim.params, o.sim.params, ASIDE);
      slot.berth = wide(sim.params, o.sim.params, this.manners.berth);
      slot.s = o.sim.local.s + o.sim.speed * Math.min(soon, HORIZON);
      track.frameAt(slot.s, this.frame);
      const half = this.frame.width / 2;
      slot.limit = half - lineRoom(sim.params);
      const edge = half - o.sim.params.halfWidth;
      slot.u = Math.max(-edge, Math.min(edge, driver.path(slot.s) + o.sim.local.u - driver.path(o.sim.local.s)));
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
        if (apart < o.berth) {
          // Wer wegen eines Vordermanns vom Gas musste, holt ihn nicht mehr ein, will aber trotzdem vorbei
          const urgent = Math.max(1 - o.soon / HORIZON, held && o.gap > 0 ? (1 - o.gap / CLOSE) * TRAFFIC.tail : 0);
          if (urgent > 0) cost += (1 - apart / o.berth) * (TRAFFIC.shy + TRAFFIC.urgent * urgent) + (apart < o.clear ? TRAFFIC.touch * urgent : 0);
        }
        // Wer neben mir fährt, lässt mich nicht auf die andere Seite
        if (o.soon < 0.15 && (o.racer.sim.local.u - here) * (o.racer.sim.local.u - u) < 0) cost += 25;
      }
      if (manners.tow) cost -= this.towing(x);
      if (cost < least) {
        least = cost;
        best = x;
      }
    }
    driver.goal = best;
    this.keepOff(best - from);
  }

  /** Wie viel Windschatten die Spur `x` verspricht. Nur hinter jemandem, der nicht langsamer ist. */
  private towing(x: number): number {
    let best = 0;
    for (let i = 0; i < this.count; i++) {
      const o = this.others[i]!;
      if (o.gap < 10 || o.gap > 70 || this.me.sim.speed - o.racer.sim.speed > 12) continue;
      const apart = Math.abs(this.driver.laneAt(o.s, x, o.limit) - o.u);
      best = Math.max(best, (1 - o.gap / 90) * Math.max(0, 1 - apart / 3));
    }
    return best * TRAFFIC.lure * this.manners.tow;
  }

  /** Rempelt den, der gerade dicht neben ihm fährt, sofern er selbst genug Energie hat. */
  private attack(): void {
    const { me, driver, manners } = this;
    const { sim } = me;
    // An der offenen Kante stürzt sonst einer von beiden ab
    if (sim.energy < 40 || !sim.grounded || me.ghost > 0 || this.track.zoneAt('open', sim.local.s)) return;
    for (let i = 0; i < this.count; i++) {
      const o = this.others[i]!;
      const du = o.racer.sim.local.u - sim.local.u;
      if (Math.abs(o.gap) > 4 || Math.abs(du) > 8.5 || Math.abs(du) < 0.5 || o.racer.ghost > 0) continue;
      const side = Math.sign(du);
      if (sim.local.u * side > sim.local.frame.width / 2 - 7) continue; // sonst träfe er selbst die Bande
      driver.goal = Math.max(-17, Math.min(17, driver.shift + side * 5));
      driver.shove(side, 0.45);
      this.truce = 5 / manners.ram;
      return;
    }
  }

  /** Abstand nach vorn: vom Gas, solange der Vordermann im Weg ist und der Spurwechsel nicht mehr rechtzeitig fertig wird. */
  private keepOff(change: number): void {
    const { driver, me, manners } = this;
    const here = me.sim.local.u;
    driver.hold = Infinity;
    driver.calm = false;
    for (let i = 0; i < this.count; i++) {
      const o = this.others[i]!;
      if (o.gap <= 0) continue;
      const theirs = o.racer.sim;
      const aside = Math.abs(theirs.local.u - here);
      if (aside > o.clear) continue;
      driver.calm = true;
      // So lange dauert es, bis er seitlich vorbei ist
      const need = 0.15 + (o.clear - aside) / SIDEWAYS + (Math.abs(change) < 1 ? 0.3 : 0);
      if (o.soon < need) driver.hold = Math.min(driver.hold, theirs.speed - Math.max(0, manners.follow - o.gap) * 1.5);
    }
  }
}
