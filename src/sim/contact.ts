import { aside, type Track } from '../track/track';
import type { Racer } from './race';
import type { ShipParams } from './params';

/**
 * Ein Gleiter ist eine Kapsel in Streckenkoordinaten, siehe `bodyRadius` und `bodyLength`. Zwei berühren sich, sobald ihre Mitten
 * quer näher sind als `wide`. Längs kommt das gerade Stück beider dazu, je zur Hälfte.
 */
const long = (a: ShipParams, b: ShipParams): number => (a.bodyLength + b.bodyLength) / 2;
/** Berührung nebeneinander und hintereinander, von Mitte zu Mitte. `room` = Luft dazu, für alle, die vorher ausweichen wollen. */
export const wide = (a: ShipParams, b: ShipParams, room = 0): number => a.bodyRadius + (b.bodyRadius + room);
export const reach = (a: ShipParams, b: ShipParams, room = 0): number => long(a, b) + (wide(a, b) + room);

/** Rückprall seitlich und längs, dazu ein Mindeststoß, damit niemand aneinander klebt. */
const BOUNCE = { side: 0.35, long: 0.1, least: 5 } as const;
/** So viel dreht ein seitlicher Stoß die Nase vom anderen weg. Sonst drücken beide weiter und kleben zusammen. */
const TURN = 0.5;
/**
 * Auffahrer: So viel Tempo verliert der Hintere höchstens, als Anteil, und so viel gewinnt der Vordere höchstens, in m/s.
 * Beides gilt für alle Stöße zusammen, bis `calm` Sekunden Ruhe ist. Was danach an Tempounterschied bleibt, gleitet
 * seitlich ab, statt den Vorderen nach vorn zu schießen: `slide` je m/s Unterschied, höchstens `most` m/s quer.
 */
const SHUNT = { loss: 0.07, gain: 40, calm: 0.5, slide: 0.4, most: 45 } as const;
/** Rempler: Wer mit Seitenschub in den Nachbarn fährt, stößt stärker und zahlt selbst weniger. */
const RAM = { push: 1.35, hurt: 1.6, own: 0.4 } as const;
/** Ab diesem Tempo sieht man eine Berührung, ab `DAMAGE.from` kostet sie Energie. */
const SEEN = 4;
const DAMAGE = { from: 9, base: 0.5, per: 0.08, most: 6, pause: 0.4, light: 0.12 } as const;

/**
 * Druckwelle, wenn jemandem die Energie ausgeht. `reach` in Metern von Mitte zu Mitte, nach außen nimmt sie gleichmäßig ab. Mittendrin
 * schiebt sie so viele m/s zur Seite und in Fahrtrichtung vom Ort des Knalls weg und kostet `most` Energie, `least` bleibt jedem.
 */
export const WAVE = { reach: 38, high: 8, aside: 32, along: 8, turn: 0.15, most: 18, least: 5 } as const;

/** Windschatten: von so dicht bis so weit hinter dem Vordermann, seitlich fast in seiner Spur. */
const DRAFT = { near: 9, far: 55, aside: 3.4, speed: 120, rise: 2.5, fall: 3 } as const;

/** Berührung für die Darstellung: zwischen wem und wie heftig. */
export interface Touch {
  a: Racer;
  b: Racer;
  impact: number;
}

interface Body {
  racer: Racer;
  /** Tempo entlang der Strecke und quer dazu. */
  vs: number;
  vu: number;
  fresh: boolean;
  /** Pause, bis die nächste Berührung wieder Energie kostet. */
  pause: number;
  /** Tempo, das er kürzlich durch Auffahren verloren und durch Anschieben gewonnen hat. */
  lost: number;
  gained: number;
  /** Zeit, bis das wieder von vorn zählt. */
  calm: number;
  draft: number;
}

/**
 * Berührungen und Windschatten zwischen allen Gleitern. Gerechnet wird in der Ebene aus Weg und Querlage, darum gelten
 * auf der Hauswand, in der Röhre und kopfüber dieselben Regeln. Für alle dieselben, der Spieler ist nur einer davon.
 */
export class Contacts {
  /** Berührungen seit dem letzten Leeren, für Funken und Kamera. */
  readonly touches: Touch[] = [];
  touched = 0;
  /** Paare, die in diesem Tick aneinander stoßen. */
  private met = 0;
  private readonly track: Track;
  /** Nach Bogenlänge sortiert. */
  private readonly ring: Body[];

  constructor(track: Track, racers: readonly Racer[]) {
    this.track = track;
    this.ring = racers.map((racer) => ({ racer, vs: 0, vu: 0, fresh: false, pause: 0, lost: 0, gained: 0, calm: 0, draft: 0 }));
    for (let i = 0; i < 12; i++) this.touches.push({ a: racers[0]!, b: racers[0]!, impact: 0 });
  }

  reset(): void {
    this.touched = 0;
    for (const b of this.ring) {
      b.pause = b.draft = b.lost = b.gained = 0;
      b.racer.sim.draft = 0;
    }
  }

  private static solid(r: Racer): boolean {
    return !r.out && !r.sim.lost && r.safe <= 0;
  }

  step(dt: number): void {
    const { ring, track } = this;
    const n = ring.length;
    this.met = 0;
    for (let i = 0; i < n; i++) {
      const b = ring[i]!;
      b.fresh = false;
      b.pause = Math.max(0, b.pause - dt);
      b.calm -= dt;
      if (b.calm <= 0) b.lost = b.gained = 0;
      b.draft = 0;
      let k = i;
      while (k > 0 && ring[k - 1]!.racer.sim.local.s > b.racer.sim.local.s) {
        ring[k] = ring[k - 1]!;
        k--;
      }
      ring[k] = b;
    }
    for (let i = 0; i < n; i++) {
      const back = ring[i]!;
      if (back.racer.out || back.racer.sim.lost) continue;
      for (let j = 1; j < n; j++) {
        const front = ring[(i + j) % n]!;
        const gap = track.wrap(front.racer.sim.local.s - back.racer.sim.local.s);
        if (gap > DRAFT.far) break;
        if (front.racer.out || front.racer.sim.lost) continue;
        if (gap < reach(back.racer.sim.params, front.racer.sim.params) && Contacts.solid(back.racer) && Contacts.solid(front.racer)) this.meet(back, front, gap);
        this.suck(back, front, gap);
      }
    }
    // Im Pulk schiebt die eine Trennung manchmal in den Nächsten hinein. Darum noch zweimal nachrücken
    for (let again = 0; again < 2 && this.met; again++) {
      for (let i = 0; i < n; i++) {
        const a = ring[i]!.racer;
        if (!Contacts.solid(a)) continue;
        for (let j = 1; j < 4; j++) {
          const b = ring[(i + j) % n]!.racer;
          if (b === a || !Contacts.solid(b)) continue;
          const gap = track.delta(a.sim.local.s, b.sim.local.s);
          if (Math.abs(gap) < reach(a.sim.params, b.sim.params)) Contacts.part(gap < 0 ? b : a, gap < 0 ? a : b, Math.abs(gap));
        }
      }
    }
    for (const b of ring) {
      const { sim } = b.racer;
      if (b.draft || sim.draft) {
        const d = b.draft - sim.draft;
        sim.draft = Math.abs(d) < 1e-3 ? b.draft : sim.draft + d * Math.min(1, dt * (d > 0 ? DRAFT.rise : DRAFT.fall));
      }
    }
  }

  /** `r` platzt: Die Druckwelle trifft alle in seiner Nähe, auch die, die gerade in der Luft sind. */
  burst(r: Racer): void {
    const { local: { s, u, h, frame } } = r.sim;
    for (const { racer } of this.ring) {
      const { sim } = racer;
      const ds = this.track.delta(s, sim.local.s);
      if (racer === r || !Contacts.solid(racer) || Math.abs(ds) > WAVE.reach || Math.abs(sim.local.h - h) > WAVE.high) continue;
      const du = aside(frame, u, sim.local.u);
      const near = 1 - Math.hypot(ds, du) / WAVE.reach;
      if (near <= 0) continue;
      const side = Contacts.side(r, racer);
      // Wer genau dahinter fährt, wird halb so weit zur Seite gedrückt wie einer daneben
      const across = Math.max(0.5, Math.abs(du) / Math.hypot(ds, du, 1));
      sim.push((WAVE.along * near * ds) / Math.hypot(ds, du, 1), WAVE.aside * near * across * side);
      sim.turnAway(-side, WAVE.turn * near);
      sim.shock(racer.finish ? 0 : WAVE.most * near, WAVE.least, near, -side);
    }
  }

  /** Steht `r` gerade in einem anderen? Dann darf seine Schonzeit noch nicht enden. */
  inside(r: Racer): boolean {
    for (const o of this.ring) {
      const other = o.racer;
      if (other === r || other.out || other.sim.lost) continue;
      if (Math.abs(this.track.delta(r.sim.local.s, other.sim.local.s)) < reach(r.sim.params, other.sim.params) && Math.abs(aside(r.sim.local.frame, r.sim.local.u, other.sim.local.u)) < wide(r.sim.params, other.sim.params)) return true;
    }
    return false;
  }

  private suck(back: Body, front: Body, gap: number): void {
    const a = back.racer.sim;
    const b = front.racer.sim;
    if (gap < DRAFT.near - 3 || b.speed < DRAFT.speed || a.speed < DRAFT.speed) return;
    const apart = Math.abs(aside(a.local.frame, a.local.u, b.local.u));
    if (apart > DRAFT.aside || Math.abs(b.local.h - a.local.h) > 3) return;
    const near = 1 - Math.max(0, gap - DRAFT.near) / (DRAFT.far - DRAFT.near);
    back.draft = Math.max(back.draft, near * Math.min(1, (DRAFT.aside - apart) / 1.2));
  }

  private measure(b: Body): void {
    if (b.fresh) return;
    const { sim } = b.racer;
    b.vs = sim.vel.dot(sim.local.frame.tangent);
    b.vu = sim.sideSpeed();
    b.fresh = true;
  }

  /** Schiebt `a` hinten und `b` vorn auseinander, jeden zur Hälfte. Wer an der Bande steht, kann nicht weiter, dann weicht der andere ganz. */
  private static part(a: Racer, b: Racer, gap: number): boolean {
    const p = a.sim;
    const q = b.sim;
    if (Math.abs(p.local.h - q.local.h) > (p.params.bodyHeight + q.params.bodyHeight) / 2) return false;
    const du = aside(p.local.frame, p.local.u, q.local.u);
    const ds = Math.max(0, gap - long(p.params, q.params));
    const far = Math.hypot(ds, du); const touch = wide(p.params, q.params);
    if (far >= touch) return false;
    const ns = far > 1e-3 ? ds / far : 0;
    const nu = far > 1e-3 ? du / far : Contacts.side(a, b);
    const deep = touch - far;
    const left = deep - p.nudge((-ns * deep) / 2, (-nu * deep) / 2) - q.nudge((ns * deep) / 2, (nu * deep) / 2);
    if (left > 0.01) {
      const rest = left - p.nudge(-ns * left, -nu * left);
      if (rest > 0.01) q.nudge(ns * rest, nu * rest);
    }
    return true;
  }

  /** Wo `b` neben `a` ist: 1 = rechts. */
  private static side(a: Racer, b: Racer): number {
    return Math.sign(aside(a.sim.local.frame, a.sim.local.u, b.sim.local.u)) || (a.id < b.id ? 1 : -1);
  }

  /** `a` hinten, `b` vorn, `gap` Meter dazwischen. */
  private meet(a: Body, b: Body, gap: number): void {
    const p = a.racer.sim;
    const q = b.racer.sim;
    const du = aside(p.local.frame, p.local.u, q.local.u);
    const side = Contacts.side(a.racer, b.racer);
    if (!Contacts.part(a.racer, b.racer, gap)) return;
    this.met++;
    const ds = Math.max(0, gap - long(p.params, q.params));
    const far = Math.hypot(ds, du);
    const ns = far > 1e-3 ? ds / far : 0;
    const nu = far > 1e-3 ? du / far : side;

    this.measure(a);
    this.measure(b);
    const closing = (a.vs - b.vs) * ns + (a.vu - b.vu) * nu;
    if (closing <= 0) return;
    // Wer deutlich stärker schiebt, rempelt. Schieben beide gleich, hat keiner den Vorteil
    const mine = p.lean * side;
    const theirs = -q.lean * side;
    const ram = mine > 0.5 && mine > theirs + 0.1 ? 1 : theirs > 0.5 && theirs > mine + 0.1 ? -1 : 0;
    // Quer prallen beide gleich ab. Nur was sie quer aufeinander zu treibt, zählt, sonst schießt ein Auffahrer beide zur Seite
    const across = Math.max(0, (a.vu - b.vu) * side) * Math.abs(nu);
    let push = ((1 + BOUNCE.side) * across) / 2;
    if (Math.abs(nu) > 0.5) push = Math.max(push, BOUNCE.least);
    const toFront = ram > 0 ? RAM.push : 1;
    const toBack = ram < 0 ? RAM.push : 1;
    const along = (((1 + BOUNCE.long) * Math.max(0, a.vs - b.vs)) / 2) * ns;
    const loss = Math.min(along * toBack, Math.max(0, a.vs * SHUNT.loss - a.lost));
    const gain = Math.min(along * toFront, Math.max(0, SHUNT.gain - b.gained));
    a.lost += loss;
    b.gained += gain;
    if (ns > 0.1) a.calm = b.calm = SHUNT.calm;
    this.shove(a, -loss, -push * toBack * side);
    this.shove(b, gain, push * toFront * side);
    const rest = a.vs - b.vs;
    if (ns > 0.3 && rest > 5) {
      const apart = (Math.min(SHUNT.most, 6 + rest * SHUNT.slide) - (b.vu - a.vu) * side) / 2;
      if (apart > 0) {
        this.shove(a, 0, -apart * side);
        this.shove(b, 0, apart * side);
      }
    }

    if (Math.abs(nu) > 0.5) {
      p.turnAway(side, TURN);
      q.turnAway(-side, TURN);
    }

    if (closing < SEEN || (a.pause > 0 && b.pause > 0)) return;
    const hurt = closing < DAMAGE.from ? 0 : Math.min(DAMAGE.most, DAMAGE.base + closing * DAMAGE.per);
    this.hurt(a, hurt * (ram > 0 ? RAM.own : ram < 0 ? RAM.hurt : 1), closing, side);
    this.hurt(b, hurt * (ram < 0 ? RAM.own : ram > 0 ? RAM.hurt : 1), closing, -side);
    const t = this.touches[Math.min(this.touched, this.touches.length - 1)]!;
    t.a = a.racer;
    t.b = b.racer;
    t.impact = closing;
    this.touched = Math.min(this.touched + 1, this.touches.length);
  }

  private shove(b: Body, vs: number, vu: number): void {
    b.racer.sim.push(vs, vu);
    b.vs += vs;
    b.vu += vu;
  }

  private hurt(b: Body, amount: number, impact: number, side: number): void {
    if (b.pause > 0) return;
    b.pause = amount > 0 ? DAMAGE.pause : DAMAGE.light;
    // Nach dem Ziel kostet nichts mehr Energie
    b.racer.sim.hit(b.racer.finish ? 0 : amount, impact, side);
  }
}
