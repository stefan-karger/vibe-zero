import type { Track, Zone } from '../track/track';
import { Contacts } from './contact';
import { PART } from './racing-line';
import type { ShipSim } from './ship-sim';

export const LAPS = 3;
/** Energie, die beim Ausrollen immer bleibt. Mehr nimmt auch die Bande auf einmal nicht. */
const COOL_DOWN = 30;
/** Drei Lampenpaare und Grün, alles im selben Takt: So lässt sich der Raketenstart hören. In Sekunden. */
const LAMP_EVERY = 0.85;
const LIGHTS_TIME = LAMP_EVERY * 3;

/** Raketenstart: So nah an Grün muss der Boost gedrückt sein, vorher und nachher. Wer früher drückt, dem säuft der Motor ab, für `choke` Sekunden nach Grün. */
export const LAUNCH = { before: 0.2, after: 0.3, choke: 0.75 } as const;

/** Aufstellung: versetzte Zweierreihen, Platz 1 steht so weit vor der Linie. */
const POLE = 20;
const ROW = 11;
const LANE = 0.3;

/** Sturz im Rennen: so lange weg, dann mit gebremstem Tempo hinter der Lücke zurück und kurz unberührbar. Wer frühestens `before` Meter vor ihr abstürzt, hat den Sprung verfehlt. */
const FALL = { away: 1.5, behindGap: 40, before: 150, speed: 0.65, cost: 20, least: 10, safe: 1.5 } as const;

/** Wer so nah vor einer Hitze ist, in Metern, für den ändert sich erst in der nächsten Runde etwas: Niemand wird überrascht, und vorher entscheidet sich auch kein Gegner für einen Weg. */
const NOTICE = PART + 300;

/** So viele Sekunden braucht die Strecke, um sich zu ändern. Erst danach gilt es für die Gleiter: Nichts brennt, bevor es zu sehen ist. Der Führende ist dann noch weit vor jeder Hitze. */
export const WAKE = 5;

/** Nach dem Ziel fahren alle gemütlich weiter, in m/s. Muss für jeden Sprung reichen: Auf Saltglass Barrage braucht der Limelight 205. */
export const CRUISE = 225;

/** grid = Aufstellung, lights = Ampel läuft, green = Rennen. */
export type RacePhase = 'grid' | 'lights' | 'green';

export interface Racer {
  readonly id: number;
  readonly sim: ShipSim;
  /** Ab 1. */
  place: number;
  /** Rennzeit im Ziel in Sekunden, 0 = noch unterwegs. */
  finish: number;
  /** Ausgeschieden, weil die Energie alle ist. */
  out: boolean;
  /** Sekunden seit dem Sturz, 0 = auf der Strecke. */
  away: number;
  /** Restzeit nach dem Zurücksetzen, in der niemand ihn berührt. */
  safe: number;
  /** Wie er vom Start wegkommt, siehe LAUNCH. Leer: wie immer. */
  launch: '' | 'early' | 'rocket';
}

/**
 * Ein Rennen: Aufstellung, Ampel, Platzierung, Ziel. Für alle gelten dieselben Regeln, der Spieler ist nur einer der Teilnehmer.
 * Läuft im Takt der Physik und weiß nichts von Darstellung oder Eingabe.
 */
export class Race {
  phase: RacePhase = 'grid';
  /** Sekunden seit Grün, während der Ampel negativ. */
  clock = 0;
  readonly racers: readonly Racer[];
  /** Nach Platz sortiert, nur wer mitfährt. */
  readonly order: Racer[];
  laps: number;
  /** Wie weit das Rennen ist: 0 in der ersten Runde des Führenden, LAPS - 1 in der letzten. Das Zeitfahren besteht nur aus der letzten. */
  stage = 0;
  /** Seit so vielen Sekunden gilt `stage`. Unendlich, wenn das Rennen schon so begonnen hat. */
  since = Infinity;
  readonly contacts: Contacts;
  private readonly track: Track;
  private readonly gaps: readonly Zone[];
  private readonly heats: readonly Zone[];
  /** Startaufstellung: wer auf welchem Platz steht. */
  private grid: readonly number[];

  constructor(track: Track, ships: readonly ShipSim[], laps = LAPS) {
    this.track = track;
    this.laps = laps;
    this.racers = ships.map((sim, id) => ({ id, sim, place: id + 1, finish: 0, out: false, away: 0, safe: 0, launch: '' }));
    this.order = [...this.racers];
    this.grid = this.racers.map((r) => r.id);
    this.contacts = new Contacts(track, this.racers);
    this.gaps = track.zones.filter((z) => z.kind === 'gap');
    this.heats = track.zones.filter((z) => z.kind === 'heat');
    this.lineUp();
  }

  /** Zurück in die Aufstellung. `grid` nennt die Nummern der Teilnehmer vom ersten Startplatz an, sonst bleibt die letzte. Wer fehlt, fährt nicht mit. */
  lineUp(grid: readonly number[] = this.grid, laps = this.laps): void {
    this.grid = grid;
    this.laps = laps;
    this.phase = 'grid';
    this.clock = 0;
    this.stage = Math.max(0, LAPS - laps);
    this.since = Infinity;
    this.contacts.reset();
    this.order.length = grid.length;
    for (const r of this.racers) r.out = true;
    grid.forEach((id, i) => {
      const r = this.racers[id]!;
      r.sim.reset();
      r.sim.stage = this.stage;
      r.sim.placeAt(this.track.wrap(-POLE - i * (ROW / 2)), grid.length === 1 ? 0 : i % 2 ? LANE : -LANE, 0);
      r.place = i + 1;
      r.finish = r.away = r.safe = 0;
      r.out = false;
      r.launch = '';
      this.order[i] = r;
    });
  }

  /** Schaltet die Ampel ein. */
  start(): void {
    if (this.phase !== 'grid') return;
    this.phase = 'lights';
    this.clock = -LIGHTS_TIME;
  }

  /**
   * Boost an der Ampel oder gleich nach Grün. Nur der erste Druck zählt: Dicht an Grün ist dieser Boost geschenkt, davor war es zu früh.
   * Vor der dritten Lampe zählt noch nichts: Am Handy liegen „Start“ und „Boost“ auf derselben Taste.
   * Leer, wenn es einfach ein Boost ist. Im Zeitfahren immer, dort zählt jede Runde gleich.
   */
  ignite(r: Racer): Racer['launch'] {
    if (this.lamps < 3 || r.launch || this.clock > LAUNCH.after || this.order.length < 2) return '';
    r.launch = this.clock < -LAUNCH.before ? 'early' : 'rocket';
    if (this.phase === 'green') r.sim.rocket();
    return r.launch;
  }

  /** Brennende Lampenpaare, 0 bis 3. Bei Grün sind es 4. */
  get lamps(): number {
    if (this.phase === 'grid') return 0;
    return this.phase === 'green' ? 4 : Math.min(3, 1 + Math.floor((this.clock + LIGHTS_TIME) / LAMP_EVERY));
  }

  /** Nach jedem Tick der Gleiter aufrufen. Gefahren werden darf nur bei `green`. */
  step(dt: number): void {
    if (this.phase === 'grid') return;
    this.clock += dt;
    if (this.phase === 'lights') {
      if (this.clock < 0) return;
      this.phase = 'green';
      this.clock = 0;
      for (const { sim, launch } of this.order) {
        if (launch === 'rocket') sim.rocket();
        if (launch === 'early') sim.choked = LAUNCH.choke;
      }
      return;
    }
    const goal = this.laps * this.track.length;
    for (const r of this.racers) {
      const { sim } = r;
      // Die Schonzeit endet erst, wenn er in niemandem mehr steckt
      if (r.safe > 0 && (r.safe > dt || !this.contacts.inside(r))) r.safe = Math.max(0, r.safe - dt);
      // Nach dem Ziel scheidet niemand mehr aus
      if (r.finish && !sim.lost) sim.energy = Math.max(sim.energy, COOL_DOWN);
      if (sim.lost && !r.out) this.fallen(r, dt);
      // Auf die Tausendstel genau: der Weg hinter der Linie zählt als Zeit zurück
      if (!r.finish && !r.out && sim.distance >= goal) r.finish = this.clock - Math.min(dt, (sim.distance - goal) / Math.max(1, sim.speed));
    }
    this.since += dt;
    this.contacts.step(dt);
    this.rank();
    this.advance();
  }

  /** Beginnt der Führende eine neue Runde, ändert sich die Strecke für alle, `WAKE` Sekunden später auch für die Gleiter. */
  private advance(): void {
    const lap = Math.min(this.laps, this.order[0]!.sim.lap);
    const stage = LAPS - 1 - this.laps + lap;
    if (stage > this.stage) [this.stage, this.since] = [stage, 0];
    if (this.since < WAKE) return;
    for (const { sim } of this.racers) if (sim.stage !== this.stage && !this.heats.some((z) => this.track.wrap(sim.local.s - z.s0 + NOTICE) < z.s1 - z.s0 + NOTICE)) sim.stage = this.stage;
  }

  private fallen(r: Racer, dt: number): void {
    if (r.sim.energy <= 0) {
      r.out = true;
      this.contacts.burst(r);
      return;
    }
    r.away += dt;
    if (r.away < FALL.away) return;
    const { sim } = r;
    // Wer einen Sprung verfehlt hat, kommt dahinter wieder auf die Fahrbahn, sonst dort, wo der Sturz endete
    let s = sim.local.s;
    let near = Infinity;
    for (const z of this.gaps) {
      const ahead = this.track.delta(sim.local.s, z.s1);
      if (ahead < -FALL.behindGap || ahead > this.track.wrap(z.s1 - z.s0) + FALL.before || ahead > near) continue;
      near = ahead;
      s = this.track.wrap(z.s1 + FALL.behindGap);
    }
    sim.recover(s, 0, sim.params.maxSpeed * FALL.speed, FALL.cost, FALL.least, r.away);
    r.away = 0;
    r.safe = FALL.safe;
  }

  /** Wer im Ziel ist, liegt nach Zeit vorn, dann zählt der Weg, Ausgeschiedene kommen zuletzt. */
  private static ahead(a: Racer, b: Racer): boolean {
    if (a.finish || b.finish) return a.finish > 0 && (b.finish === 0 || a.finish < b.finish);
    if (a.out !== b.out) return b.out;
    return a.sim.distance > b.sim.distance;
  }

  /** Einsortieren statt sort(): Die Liste ist fast immer schon richtig, und es entsteht kein Müll. */
  private rank(): void {
    const { order } = this;
    for (let i = 1; i < order.length; i++) {
      const r = order[i]!;
      let k = i;
      while (k > 0 && Race.ahead(r, order[k - 1]!)) {
        order[k] = order[k - 1]!;
        k--;
      }
      order[k] = r;
    }
    for (let i = 0; i < order.length; i++) order[i]!.place = i + 1;
  }
}
