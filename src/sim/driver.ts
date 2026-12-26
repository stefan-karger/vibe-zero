import { Vector3 } from 'three';
import { createSurfacePoint, type Track, type Zone } from '../track/track';
import type { ShipParams } from './params';
import { lineRoom, PART, racingLines, type RacingLine, type Way } from './racing-line';
import { HEAT, ICE, type ShipInput, type ShipSim } from './ship-sim';

/** Was die Hitze innen ungefähr kostet, und wie viel er davor mindestens braucht, um darin nicht an Tempo zu verlieren. */
export const HEAT_COST = 8;
export const HEAT_NEED = HEAT.low + HEAT_COST;

/** Was alle Fahrer über die Strecke wissen. Einmal beim Laden berechnet, die Linien für einen Gleiter mit diesen Fahrwerten. */
export interface Course {
  track: Track;
  line: RacingLine;
  /** Dieselbe Linie, aber über die Ladestreifen. */
  charge: RacingLine;
  /** Wo es zwei Wege gibt, der andere: über das Eis, oder außen an der Hitze vorbei. */
  ways: readonly Way[];
  /** Freie Fahrt in Metern ab s, bis die nächste Kurve für vollen Boost zu eng ist oder eine Schubplatte kommt. */
  clear: (s: number) => number;
  recharges: readonly Zone[];
}

export const TUNE = {
  /** So weit im Voraus gelenkt, weil Lenkung und Haftung nachgeben, in Sekunden. */
  lead: 0.17,
  /** Zurück auf die Linie: Tempo der Annäherung in 1/s, größter Winkel, Kraft dorthin in 1/s. */
  pull: 2.2, angle: 0.14, turn: 6, foresee: 0.2,
  /** Ladestreifen anfahren, wenn mindestens dieser Anteil davon in den Speicher passt. */
  worth: 0.4,
  leanOn: 0.45, leanOff: 0.3, leanMust: 1.1, leanHold: 0.35,
  /** Auf dem Eis schiebt er schon bei diesem Anteil davon: Wer erst mitten in der Kurve nachgreift, schießt nach innen. */
  leanIce: 0.5,
  /** Zünden, sobald das Tempo unter diesen Anteil der Spitze fällt und so viele Meter frei sind. */
  boostBelow: 1.16, boostClear: 300,
  /** Krümmung, die im vollen Boost noch sicher geht, in 1/m. */
  boostBend: 1 / 450,
  /** Spurwechsel: Tempo quer in m/s, wie rasch er es aufbaut in m/s². */
  dodge: 15, dodgeRise: 55,
};

export function createCourse(track: Track, params: ShipParams): Course {
  const { line, charge, ways } = racingLines(track, params);
  // Von hinten nach vorn, zwei Runden lang, dann stimmt auch der Übergang am Ziel
  const n = Math.round(track.length / 10);
  const h = track.length / n;
  const free = new Float32Array(n);
  let left = 0;
  for (let q = 2 * n - 1; q >= 0; q--) {
    const i = q % n;
    const s = i * h;
    const stop = Math.abs(line.bend(s)) > TUNE.boostBend || track.zones.some((z) => (z.kind === 'dash' || z.kind === 'gap') && s >= z.s0 - h && s < z.s1);
    left = stop ? 0 : left + h;
    free[i] = left;
  }
  return { track, line, charge, ways, clear: (s) => free[Math.floor(track.wrap(s) / h) % n]!, recharges: track.zones.filter((z) => z.kind === 'recharge') };
}

const courses = new WeakMap<Track, Map<ShipParams, Course>>();
/** Dasselbe, aber je Strecke und Fahrwerte nur einmal gerechnet. */
export function courseOf(track: Track, params: ShipParams): Course {
  let known = courses.get(track);
  if (!known) courses.set(track, known = new Map());
  let course = known.get(params);
  if (!course) known.set(params, course = createCourse(track, params));
  return course;
}

export interface DriverOptions {
  boost?: boolean;
  /** Obergrenze für das Tempo in m/s. */
  speedLimit?: number;
  /** Eigene Spur neben der Ideallinie, in Metern. */
  offset?: number;
  /** So viel Energie behält er mindestens. */
  reserve?: number;
  /** Mindestens so viele Sekunden zwischen zwei Boosts. */
  rest?: number;
  /** Nimmt er den anderen Weg? Wird einmal je Durchfahrt gefragt. Ohne Antwort bleibt er auf der Ideallinie. */
  takes?: (way: Way) => boolean;
}

/** Fährt die Ideallinie mit denselben Eingaben wie ein Mensch: Lenkung, Seitenschub, Gas und Boost. */
export class Driver {
  readonly options: DriverOptions;
  private readonly sim: ShipSim;
  private readonly course: Course;
  private readonly surf = createSurfacePoint();
  private readonly way = new Vector3();
  /** Abstand zur gewünschten Spur in Metern. */
  off = 0;
  /** Ausweichen: Versatz neben der eigenen Spur, wohin er gleitet und wie schnell. */
  shift = 0;
  goal = 0;
  private shiftRate = 0;
  /** Vor ihm ist kein Platz: nicht schneller als das. */
  hold = Infinity;
  /** Jemand ist dicht voraus: jetzt nicht zünden. */
  calm = false;
  /** Rempler: so lange noch Seitenschub nach links (-1) oder rechts (1). */
  private shoving = 0;
  private shoveFor = 0;
  /** Sekunden seit dem letzten Boost. */
  private rested = 0;
  private leaning = 0;
  private leanFor = 0;
  /** 0 = Ideallinie, 1 = Linie über die Ladestreifen. */
  private charging = 0;
  private mix = 0;
  /** Hitze, auf die er gerade zufährt, und ob er dort den anderen Weg nimmt. */
  private fork: Way | null = null;
  private other: RacingLine | null = null;
  private limit = 0;
  private wish = 0;

  constructor(sim: ShipSim, course: Course, options: DriverOptions = {}) {
    this.sim = sim;
    this.course = course;
    this.options = options;
  }

  reset(): void {
    this.leaning = this.charging = this.wish = this.off = 0;
    this.other = this.fork = null;
    this.leanFor = 1;
    this.shoveFor = this.rested = 0;
    this.settle();
  }

  /** Schiebt kurz zur Seite, um den Nachbarn dort zu rempeln. */
  shove(side: number, seconds: number): void {
    this.shoving = side;
    this.shoveFor = seconds;
  }

  get busy(): boolean {
    return this.shoveFor > 0;
  }

  /** Nimmt die jetzige Querlage als Ausgangsspur, damit er nicht zur Linie reißt. */
  settle(): void {
    const { sim } = this;
    this.limit = sim.local.frame.width / 2 - lineRoom(sim.params);
    const d = sim.local.u - this.path(sim.local.s) - this.home();
    this.shift = this.goal = Math.max(-12, Math.min(12, d));
    this.shiftRate = 0;
    this.hold = Infinity;
    this.calm = false;
  }

  read(out: ShipInput, dt = 1 / 120): ShipInput {
    const { sim, course, options, surf } = this;
    const { track } = course;
    const p = sim.params;
    const v = Math.max(20, sim.speed);
    const s = sim.local.s;

    // Wer Energie braucht, nimmt den nächsten Ladestreifen mit. Gewechselt wird nur, wo beide Linien zusammenlaufen
    const { line, charge } = course;
    if (Math.abs(line.at(s) - charge.at(s)) < 1.5) {
      const strip = this.nextRecharge(s);
      this.wish = sim.energy + strip.gain * TUNE.worth < p.maxEnergy ? 1 : 0;
    }
    this.charging += Math.max(-dt * 2, Math.min(dt * 2, this.wish - this.charging));

    if (course.ways.length) this.choose(s);

    // Weich auf die gewählte Spur gleiten
    const rate = Math.max(-TUNE.dodge, Math.min(TUNE.dodge, (this.goal - this.shift) * 2.6));
    this.shiftRate += Math.max(-TUNE.dodgeRise * dt, Math.min(TUNE.dodgeRise * dt, rate - this.shiftRate));
    this.shift += this.shiftRate * dt;

    // Gewünschte Spur: die Linie, um den Versatz daneben
    this.mix = this.charging * this.charging * (3 - 2 * this.charging);
    this.limit = sim.local.frame.width / 2 - lineRoom(sim.params);
    const slope = (this.lane(s + 14) - this.lane(s - 14)) / 28 + this.shiftRate / v;
    const off = this.off = sim.local.u - this.lane(s);
    track.surface(sim.local.frame, sim.local.u, 0, surf);
    this.way.copy(sim.speed > 5 ? sim.vel : sim.forward).normalize();
    // So stark biegt die Bahn hier und dort, wo die Lenkung greift. Lenkung und Haftung brauchen einen Moment
    const aside = this.blend('ease', s) * (sim.local.u - this.blend('at', s));
    const ahead = s + v * TUNE.lead;
    const bendHere = this.blend('bend', s) + aside;
    const road = this.blend('bend', ahead) + aside;
    const bendSoon = road + this.detour(ahead);
    // Der Weg folgt der Nase mit Verzug. Gerechnet wird mit dem Winkel, der sich ohne neue Lenkung gleich einstellt
    const turning = sim.grounded ? (sim.lean * p.leanForce - sim.slip * p.grip * sim.hold) / v : 0;
    const angle = this.way.dot(surf.lateral) - slope + TUNE.foresee * (turning - v * bendHere);
    const back = Math.max(-TUNE.angle, Math.min(TUNE.angle, (-off * TUNE.pull) / v));
    const want = v * bendSoon + (back - angle) * TUNE.turn;

    const can = sim.turnRate(v);
    const need = want / can;
    // Seitenschub nur für die Kurve, nicht für kleine Korrekturen, und mit Abstand zwischen An und Aus. Sonst flattert er
    const curve = (v * road) / can;
    this.leanFor += dt;
    const early = sim.icy ? TUNE.leanIce : 1;
    const against = curve * this.leaning < 0;
    const lean = !sim.grounded ? 0
      : Math.abs(curve) > TUNE.leanOn * early ? Math.sign(curve)
        : Math.abs(need) > TUNE.leanMust && need * curve > 0 ? Math.sign(need)
          : Math.abs(curve) < TUNE.leanOff * early || against ? 0 : this.leaning;
    // Gegen die Kurve schiebt er keinen Augenblick länger, sonst mindestens eine kurze Weile
    if (lean !== this.leaning && (this.leanFor > TUNE.leanHold || against || !sim.grounded)) {
      this.leaning = lean;
      this.leanFor = 0;
    }
    this.shoveFor -= dt;
    const shove = this.shoveFor > 0 && Math.abs(curve) < 0.8 ? this.shoving : 0;
    out.leanRight = (shove || this.leaning) > 0;
    out.leanLeft = (shove || this.leaning) < 0;
    // Umkehrung der Lenkung in ShipSim: Seitenschub dreht mit, aber erst ab halbem Einschlag voll
    const helped = (want - sim.lean * p.leanYaw) / (can * (1 + p.leanTurn * sim.lean * Math.sign(want) * Math.min(1, Math.abs(sim.steer) * 2)));
    out.steer = Math.max(-1, Math.min(1, helped));
    out.drift = false;
    const top = Math.min((options.speedLimit ?? Infinity) * (sim.icy ? ICE.top : 1), this.hold);
    out.throttle = sim.speed > top ? 0 : 1;
    out.brake = sim.speed > this.hold + 5 ? Math.min(1, (sim.speed - this.hold - 5) / 30) : 0;

    // Boost, wenn die Bahn frei ist, der letzte Schub verbraucht und die Energie bis zum nächsten Streifen reicht
    this.rested += dt;
    const spare = sim.energy - p.boostCost - Math.max(options.reserve ?? 12, this.heatAhead(s) ? HEAT_NEED : 0);
    out.boost = Boolean(options.boost) && this.rested >= (options.rest ?? 0) && sim.grounded && !sim.boosting && spare > 0
      && sim.speed > p.maxSpeed * 0.55 && sim.speed < p.maxSpeed * TUNE.boostBelow
      && course.clear(s) > TUNE.boostClear && Math.abs(need) < 0.6 && !this.calm && this.hold === Infinity && Math.abs(this.goal - this.shift) < 3;
    if (out.boost) this.rested = 0;
    return out;
  }

  /** Ein Wert der Linie, auf der er gerade ist: zwischen Ideallinie, Ladestreifen und anderem Weg. */
  private blend(what: 'at' | 'bend' | 'ease', s: number): number {
    const { line, charge } = this.course;
    const onLine = line[what](s);
    const on = onLine + (charge[what](s) - onLine) * this.mix;
    return this.other ? on + this.other[what](s) - onLine : on;
  }

  /** Hitze voraus: Er entscheidet sich einmal, solange beide Wege noch dieselbe Linie sind, und bleibt dabei. */
  private choose(s: number): void {
    const { course: { track, line, ways }, sim, options } = this;
    if (this.fork) {
      const { s0, s1 } = this.fork.zone;
      if (track.wrap(s - s0 + PART) < s1 - s0 + 2 * PART) return;
    }
    this.fork = this.other = null;
    for (const w of ways) {
      if (w.zone.stage !== undefined && w.zone.stage !== sim.stage) continue;
      // Wer erst mittendrin dazukommt, etwa nach dem Zurücksetzen, bleibt auf der Ideallinie. Sonst spränge seine Spur
      if (track.wrap(s - w.zone.s0 + PART) >= PART || Math.abs(w.line.at(s) - line.at(s)) > 1.5) continue;
      this.fork = w;
      this.other = options.takes?.(w) ? w.line : null;
      return;
    }
  }

  /** Nimmt er gerade den anderen Weg? */
  get aside(): boolean {
    return this.other !== null;
  }

  /** Will er innen durch die Hitze, die vor ihm liegt oder in der er gerade ist? */
  private heatAhead(s: number): boolean {
    if (this.aside || this.fork?.zone.kind !== 'heat') return false;
    const { s0, s1 } = this.fork.zone;
    return this.course.track.wrap(s - s0 + PART) < s1 - s0 + PART;
  }

  /** Gewünschte Querlage bei s. */
  private lane(s: number): number {
    return this.laneAt(s, this.shift, this.limit);
  }

  /** Eigene Spur neben der Linie. Wer lädt, bleibt eher auf dem Streifen. */
  private home(): number {
    return (this.options.offset ?? 0) * (1 - 0.6 * this.mix);
  }

  /** Querlage bei s mit dem Versatz `shift`. Er läuft weich aus, je näher die Linie der Bande auf seiner Seite kommt. */
  laneAt(s: number, shift: number, limit: number): number {
    const u = this.path(s);
    const offset = this.home() + shift;
    if (!offset) return u;
    const room = Math.max(0.01, limit - u * Math.sign(offset));
    return u + offset / Math.hypot(1, offset / room);
  }

  /** Zusätzliche Krümmung der versetzten Spur gegenüber der Linie. */
  private detour(s: number): number {
    if (!this.options.offset && !this.shift) return 0;
    return (this.lane(s + 24) - 2 * this.lane(s) + this.lane(s - 24) - this.path(s + 24) + 2 * this.path(s) - this.path(s - 24)) / 576;
  }

  /** Linie ohne Versatz. */
  path(s: number): number {
    return this.blend('at', s);
  }

  /** Wo ein anderer bei `to` ungefähr ist, der jetzt bei `from` die Querlage `u` hat: Er behält seinen Abstand zur Linie. Gibt es zwei Wege, zu der näheren. */
  follow(from: number, u: number, to: number): number {
    const { ways, line } = this.course;
    let near = this.path(from);
    let then = this.path(to);
    if (!ways.length) return then + u - near;
    for (let i = -1; i < ways.length; i++) {
      const l = i < 0 ? line : ways[i]!.line;
      const stage = i < 0 ? undefined : ways[i]!.zone.stage;
      if (stage !== undefined && stage !== this.sim.stage) continue;
      const at = l.at(from);
      if (Math.abs(u - at) >= Math.abs(u - near) - 1) continue;
      near = at;
      then = l.at(to);
    }
    return then + u - near;
  }

  private readonly strip = { ahead: 0, gain: 0 };
  private nextRecharge(s: number): { ahead: number; gain: number } {
    const { track, recharges } = this.course;
    const { params } = this.sim;
    this.strip.ahead = Infinity;
    for (const z of recharges) {
      const ahead = s >= z.s0 && s < z.s1 ? 0 : track.wrap(z.s0 - s);
      if (ahead >= this.strip.ahead) continue;
      this.strip.ahead = ahead;
      this.strip.gain = ((z.s1 - z.s0) / params.maxSpeed) * params.rechargeRate;
    }
    return this.strip;
  }
}
