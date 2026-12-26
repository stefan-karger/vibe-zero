import { Matrix4, Vector3, type PerspectiveCamera } from 'three';
import type { ShipFleet } from '../render/contracts';
import type { Sparks } from '../render/effects';
import type { Ribbons } from '../render/ribbons';
import { Footing } from '../render/shadows';
import { courseOf, Driver, HEAT_COST, HEAT_NEED, type DriverOptions } from '../sim/driver';
import { CRUISE, LAPS, type Race } from '../sim/race';
import { Nerves } from '../sim/nerves';
import { FIXED_DT, NEUTRAL_INPUT, ShipSim, type ShipInput } from '../sim/ship-sim';
import { Lookout } from '../sim/traffic';
import { createFrame, type Track } from '../track/track';
import { LIMELIGHT } from '../vehicles/limelight';
import type { Vehicle } from '../vehicles/types';
import { CRITICAL } from './alarm';
import { DRIVERS, LEVELS, STYLES, type LevelName } from './drivers';
import { Wreck } from './wreck';

/** Fahren in den nächsten `reach` Metern schon so viele auf einem Weg, ist er voll. */
const QUEUE = { reach: 130, full: 2 };

/** Funken stieben nur so nah an der Kamera, in Metern, und so oft je Sekunde und Gleiter. */
const SHOWER = { near: 140, rate: 16 } as const;

/** So weit hinter der Mitte beginnt das Lichtband, in Metern. */
const TAIL = 3.4;

/** So schnell beginnen sie beim Blick von außen, in m/s. */
const PARADE_SPEED = 250;

interface Rival {
  sim: ShipSim;
  pilot: Driver;
  options: DriverOptions;
  eyes: Lookout | null;
  nerves: Nerves;
  /** Tagesform: So viel schneller oder langsamer als sonst ist er in diesem Rennen, und so weit vorn steht er in der Aufstellung. */
  form: number;
  input: ShipInput;
  prev: Vector3;
  /** Wo er im letzten Bild zu sehen war. */
  seen: Vector3;
  roll: number;
  gone: boolean;
  power: number;
  /** Ihm bleibt kaum noch Energie: Sekunden, seit man es ihm ansieht, sonst negativ. */
  dying: number;
  spark: number;
}

/** Die Gegner: volle Fahrphysik, eigene Steuerung, dieselben Regeln wie für den Spieler. */
export class Field {
  readonly ships: readonly ShipSim[];
  /** Kurzname des Gleiters, den jeder fährt. */
  readonly kinds: readonly string[];
  /** Explosionen der letzten beiden Gegner, denen die Energie ausging oder die abgestürzt sind. Im Pulk verfehlen gern zwei zugleich den Sprung. */
  readonly wrecks: readonly [Wreck, Wreck];
  /** Startaufstellung nach Können und Tagesform, der Spieler steht dahinter. */
  readonly grid: number[] = [];
  /** Meldet jede Explosion eines Gegners. */
  onBang: (sim: ShipSim) => void = () => {};
  /** Wo die Schatten liegen. */
  readonly footing: Footing;
  private latest = 0;
  private race: Race | null = null;
  private readonly all: Rival[] = [];
  private readonly dice: () => number;
  private readonly track: Track;
  private readonly fleet: ShipFleet;
  private readonly matrix = new Matrix4();
  private readonly right = new Vector3();
  private readonly up = new Vector3();
  private readonly back = new Vector3();

  /** `garage` nennt je Gegner seinen Gleiter, in derselben Reihenfolge wie die Flotte. */
  constructor(track: Track, garage: readonly Pick<Vehicle, 'id' | 'handling'>[], fleet: ShipFleet, dice: () => number = Math.random) {
    this.dice = dice;
    this.track = track;
    this.fleet = fleet;
    this.footing = new Footing(track);
    this.wrecks = [new Wreck(track, LIMELIGHT), new Wreck(track, LIMELIGHT)];
    for (const { handling } of garage) {
      const sim = new ShipSim(track, handling);
      const course = courseOf(track, handling);
      const options: DriverOptions = {};
      this.all.push({ sim, options, eyes: null, nerves: new Nerves(sim, course, dice), form: 0, pilot: new Driver(sim, course, options), input: { ...NEUTRAL_INPUT }, prev: new Vector3(), seen: new Vector3(), roll: 0, gone: false, power: 0, dying: -1, spark: 0 });
    }
    this.ships = this.all.map((r) => r.sim);
    this.kinds = garage.map(({ id }) => id);
    this.draw();
  }

  /** Ab jetzt achten die Gegner auf alle anderen im Rennen. */
  join(race: Race): void {
    this.race = race;
    this.all.forEach((r, i) => { r.eyes = new Lookout(this.track, race, race.racers[i]!, r.pilot); });
  }

  /** Lost Tagesform und Startplätze für das nächste Rennen aus. */
  draw(): void {
    const dice = (): number => this.dice() + this.dice() - 1;
    for (const r of this.all) r.form = 0.14 * dice();
    const rank = this.all.map((r, i) => DRIVERS[i % DRIVERS.length]!.pace + r.form + 0.12 * dice());
    this.grid.length = 0;
    this.grid.push(...rank.map((_, i) => i).sort((a, b) => rank[b]! - rank[a]!), this.all.length);
  }

  /** Nach dem Aufstellen des Rennens aufrufen. */
  reset(level: LevelName = 'medium'): void {
    const l = LEVELS[level];
    this.all.forEach((r, i) => {
      const { pace, style } = DRIVERS[i % DRIVERS.length]!;
      const { berth, follow, tow, ram, slips, reserve, thrift, early } = STYLES[style];
      const slack = 1 - Math.max(0, Math.min(1.1, pace + r.form));
      r.options.takes = () => this.detour(r, thrift);
      r.options.offset = (((i * 5) % 7) / 6) * 5 - 2;
      r.options.speedLimit = r.sim.params.maxSpeed * (l.top - l.spread * slack);
      r.options.boost = true;
      r.options.rest = l.rest + l.restSpread * slack;
      r.options.reserve = reserve;
      r.nerves.rate = (slips * l.slips) / 40;
      r.nerves.reset();
      if (r.eyes) {
        Object.assign(r.eyes.manners, { berth, follow, tow, ram: ram * l.ram });
        r.eyes.reset();
      }
      r.pilot.reset();
      Object.assign(r.input, NEUTRAL_INPUT);
      r.prev.copy(r.sim.pos);
      r.power = r.roll = r.spark = 0;
      r.dying = -1;
      r.gone = false;
      const luck = this.dice();
      if (this.race) this.race.racers[i]!.launch = luck < early * l.slips ? 'early' : luck > 1 - l.rocket * pace ? 'rocket' : '';
    });
    for (const w of this.wrecks) w.blast.stop();
  }

  /** Fährt er außen um die Hitze herum? Ja, wenn ihm danach zu wenig Energie bliebe. Ist der Weg dicht voraus voll und der andere freier, nimmt er den, solange er innen nicht leer wird. */
  private detour(me: Rival, thrift: number): boolean {
    let inside = 0;
    let outside = 0;
    for (const o of this.all) {
      const gap = this.track.delta(me.sim.local.s, o.sim.local.s);
      if (o === me || o.sim.lost || gap <= 0 || gap > QUEUE.reach) continue;
      if (o.pilot.aside) outside++;
      else inside++;
    }
    const { energy } = me.sim;
    if (energy >= Math.max(HEAT_NEED, (thrift + HEAT_COST) * (0.85 + 0.3 * this.dice()))) return inside >= QUEUE.full && outside < inside;
    return outside < QUEUE.full || inside >= outside || energy < HEAT_NEED;
  }

  /** Für den Blick von außen: Alle sind schon unterwegs und über die ganze Strecke verteilt, einer fährt gerade bei `seen` vorbei. Der Spieler fehlt. */
  parade(race: Race, seen: readonly [number, number, number]): void {
    const { track, ships } = this;
    race.lineUp(this.grid, LAPS);
    race.phase = 'green';
    race.stage = LAPS - 1; // von Anfang an wie in der letzten Runde, sonst änderte sich die Strecke beim Zusehen
    for (const { sim } of race.racers) sim.stage = race.stage;
    for (const r of race.racers.slice(ships.length)) r.out = true;
    const frame = createFrame();
    const spot = new Vector3(...seen);
    let from = 0;
    let best = Infinity;
    for (let s = 0; s < track.length; s += 20) {
      const d = track.frameAt(s, frame).pos.distanceTo(spot);
      if (d < best) [best, from] = [d, s];
    }
    ships.forEach((sim, i) => {
      let s = (from + (i / ships.length) * track.length) % track.length;
      while (track.zoneAt('gap', s)) s += 20;
      sim.placeAt(s, i % 2 ? 0.3 : -0.3, PARADE_SPEED);
    });
    this.reset('easy');
  }

  /** Ein Physik-Tick, wenn die Ampel grün ist. */
  step(race: Race): void {
    for (let i = 0; i < this.all.length; i++) {
      const r = this.all[i]!;
      r.prev.copy(r.sim.pos);
      if (race.racers[i]!.finish) {
        r.options.speedLimit = CRUISE;
        r.options.boost = false;
        r.nerves.rate = 0;
        if (r.eyes) r.eyes.manners.ram = 0;
      }
      for (const e of r.sim.events) {
        if (e.type === 'hit') r.roll += e.side * Math.min(0.35, e.impact / 90);
        if (e.type === 'wave') r.roll += e.side * 0.5 * e.near;
      }
      r.sim.events.length = 0;
      r.eyes?.step(FIXED_DT);
      r.pilot.read(r.input);
      r.nerves.apply(r.input, FIXED_DT);
      r.sim.step(r.input);
    }
  }

  /** Rechnet die Lage zwischen zwei Physik-Ticks aus. `revs` = Gas im Stand, solange die Ampel läuft. Danach je Kamera einmal show(). */
  place(race: Race, alpha: number, dt: number, revs: number): void {
    for (let i = 0; i < this.all.length; i++) {
      const r = this.all[i]!;
      const { sim, prev } = r;
      if (sim.lost && !r.gone) {
        this.wrecks[(this.latest ^= 1) as 0 | 1].start(sim);
        this.onBang(sim);
      }
      r.gone = sim.lost;
      const want = sim.boosting ? 2 : sim.choked > 0 ? 0 : race.phase === 'green' ? r.input.throttle : revs;
      r.power += (want - r.power) * Math.min(1, dt * 8);
      // Dieselbe weiche Schräglage wie beim Spieler
      r.roll += (sim.bank - r.roll) * (1 - Math.exp(-9 * dt));
      const c = Math.cos(r.roll);
      const s = Math.sin(r.roll);
      this.right.crossVectors(sim.forward, sim.normal);
      this.up.copy(sim.normal).multiplyScalar(c).addScaledVector(this.right, -s);
      this.right.multiplyScalar(c).addScaledVector(sim.normal, s);
      this.back.copy(sim.forward).negate();
      const m = this.matrix.makeBasis(this.right, this.up, this.back).elements;
      // Nach einem Sturz springt der Gleiter an seinen neuen Platz, er gleitet nicht dorthin
      const t = prev.distanceToSquared(sim.pos) > 100 ? 1 : alpha;
      m[12] = prev.x + (sim.pos.x - prev.x) * t;
      m[13] = prev.y + (sim.pos.y - prev.y) * t - (r.gone ? 1e5 : 0);
      m[14] = prev.z + (sim.pos.z - prev.z) * t;
      r.seen.set(m[12]!, m[13]!, m[14]!);
      const share = sim.energy / sim.params.maxEnergy;
      // Dieselbe Schwelle wie die rote Warnung beim eigenen Gleiter, auch sie schweigt beim Laden
      r.dying = sim.lost || sim.recharging || share > (r.dying < 0 ? CRITICAL.on : CRITICAL.off) ? -1 : r.dying < 0 ? 0 : r.dying + dt;
      // Beginnt auf dem Gipfel, damit es sofort auffällt
      this.put(i, sim, r.power, r.dying < 0 ? 0 : 0.675 + 0.325 * Math.cos(r.dying * CRITICAL.rate * 2 * Math.PI));
    }
    // Danach, damit eine neue Explosion im selben Bild erscheint, in dem der Gleiter verschwindet
    for (const w of this.wrecks) w.update(dt);
  }

  /** Funken aus dem Heck derer, die gleich platzen. Nach place() aufrufen. */
  spray(sparks: Sparks, from: Vector3, dt: number): void {
    for (const r of this.all) {
      if (r.dying < 0 || (r.spark -= dt) > 0) continue;
      r.spark = (1 + 0.5 * Math.sin(r.dying * 47)) / SHOWER.rate;
      const { pos, vel, normal, forward } = r.sim;
      if (pos.distanceToSquared(from) < SHOWER.near ** 2) sparks.emit(this.up.copy(pos).addScaledVector(forward, -2), vel, normal, 0.9, -24);
    }
  }

  /** Lichtbänder hinter allen, die gerade boosten. Nach place() aufrufen. */
  trail(ribbons: Ribbons, from: Vector3, dt: number): void {
    this.all.forEach(({ sim, seen, gone }, i) => {
      const { x, y, z } = this.up.copy(seen).addScaledVector(sim.forward, -TAIL);
      ribbons.trace(i, x, y, z, sim.boosting && !gone, dt);
    });
    ribbons.show(from);
  }

  /** Alle weg, bis pose() einzelne hinstellt. */
  clear(): void {
    this.matrix.identity().elements[13] = -1e5;
    for (let i = 0; i < this.all.length; i++) this.fleet.set(i, this.matrix, 0, 0, null, null);
  }

  /** Stellt einen an diese Stelle, er schwebt dort. `power` = Leistung der Triebwerke. */
  pose(i: number, s: number, lane: number, power: number, time: number): void {
    const sim = this.all[i]?.sim;
    if (!sim) return;
    sim.placeAt(s, lane, 0);
    this.right.crossVectors(sim.forward, sim.normal);
    this.back.copy(sim.forward).negate();
    this.matrix.makeBasis(this.right, sim.normal, this.back).setPosition(sim.pos.x, sim.pos.y + 0.05 * Math.sin(time * 1.3 + i), sim.pos.z);
    this.put(i, sim, power, 0);
  }

  /** Gibt ihn mit seiner Lage aus `matrix` an die Flotte. */
  private put(i: number, sim: ShipSim, power: number, harm: number): void {
    const { footing, matrix } = this;
    this.fleet.set(i, matrix, power, harm, footing.under(matrix, sim.local.s), footing.sun);
  }

  /** Wählt aus, was diese Kamera sieht. */
  show(camera: PerspectiveCamera, time: number): void {
    this.fleet.commit(this.all.length, camera, time);
  }

  /** Niemand ist zu sehen, auch keine Explosion von eben. */
  hide(): void {
    this.fleet.object.visible = false;
    for (const w of this.wrecks) w.blast.stop();
  }

  unhide(): void {
    this.fleet.object.visible = true;
  }
}
