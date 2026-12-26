import { Vector3, type Object3D } from 'three';
import type { Game } from '../../app/game';
import type { Screen } from '../../app/screen';
import { loadChoice, saveBest, saveChoice } from '../../app/storage';
import { EnergyAlarm } from '../../game/alarm';
import { CHOICES, type Choice } from '../../game/drivers';
import { formatTime, type HudState } from '../../game/hud';
import type { Presses } from '../../game/input';
import type { FrameLook } from '../../render/pipeline';
import { Driver } from '../../sim/driver';
import { LAPS, type Race } from '../../sim/race';
import { FIXED_DT, NEUTRAL_INPUT, type ShipInput } from '../../sim/ship-sim';
import type { Craft } from './craft';
import { Ears } from './ears';
import { feel } from './feel';
import { Ghost } from './ghost';

/** Vom Unglück bis zur Abblende und zum Neustart, in Sekunden. Nach einem Sturz geht es schneller weiter als nach dem Aus. */
const AFTER = { fall: { fade: 1.05, restart: 1.5 }, energy: { fade: 1.35, restart: 1.85 } } as const;
/** So spät darf die erste Lampe noch zu hören sein, wenn der Ton erst nach ihr aufgeht, in Sekunden. */
const LATE = 0.4;
/** Der Ansager zählt mit den Lampen mit. */
const COUNT = ['three', 'two', 'one'] as const;
/** So viele Plätze sagt er im Ziel an. */
const CALLED = 8;
/** Warnt er vor wenig Energie, sagt er es in den nächsten Sekunden nicht noch einmal. */
const NAGGING = 20;
/** Und nach einem Unglück erst einmal gar nichts. */
const SHOCK = 8;
/** Ändert sich die Strecke, meldet es das Display frühestens und spätestens so lange danach und lässt es so lange stehen, in Sekunden. */
const NEWS = { after: 2.2, until: 10, stays: 2.4 } as const;
/** Funken zwischen zwei Gegnern sieht man nur bis hier, in Metern. */
const SIGHT = 400;

/** Aufstellung, Rennen oder Zeitfahren und Ziel. */
export class RaceScreen implements Screen {
  readonly alarm = new EnergyAlarm();
  readonly craft: Craft;
  readonly ghost = new Ghost();
  private readonly game: Game;
  private readonly ears: Ears;
  private readonly input: ShipInput = { ...NEUTRAL_INPUT };
  private readonly look: FrameLook = { blur: 0, flash: 0, rush: 0 };
  /** Was die Anzeige zeigt. */
  private readonly panel: HudState;
  /** Was gerade läuft: das Zeitfahren oder eine der drei Klassen. */
  private choice: Choice;
  /** Gewählt mit links und rechts in der Aufstellung und im Ziel, gilt ab dem nächsten Start. */
  private nextChoice: Choice;
  /** Steht noch in der Aufstellung und wartet auf Gas. */
  private waiting = true;
  /** Seit dem letzten Bildschirm war das Gas schon einmal los. Sonst begänne das Rennen mit demselben Tastendruck. */
  private released = true;
  /** Schon einmal losgefahren, die Tasten sind bekannt. */
  private driven = false;
  /** So lange steht der Gleiter schon, nach ein paar Sekunden erscheint die Tastenhilfe wieder. */
  private idleFor = 0;
  private wrongWayFor = 0;
  /** So viele Startlampen brennen schon, und seit wann die letzte. */
  private lamps = 0;
  private litAt = -1;
  /** Ab dann darf der Ansager wieder vor wenig Energie warnen. */
  private warnAt = 0;
  /** Seit dem Unglück, 0 = keines, und was es war. */
  private lostFor = 0;
  private doom: keyof typeof AFTER = 'fall';
  /** Schnellste Runde seit dem letzten Start. */
  private fastest = 0;
  /** Bestzeit vor der letzten Zieldurchfahrt, für den Abstand in der Meldung. */
  private bestBefore = 0;
  private messageLeft = 0;
  /** Bis zu diesem Stand der Strecke ist alles gemeldet. */
  private told = 0;
  /** Noch nicht gerechnete Zeit, weniger als ein Physik-Tick. */
  private rest = 0;
  /** Im Spiegel nicht zu sehen: der eigene Gleiter und was nur um die Kamera herum schwebt. */
  private notInMirror: readonly Object3D[] = [];
  private readonly spot = new Vector3();

  constructor(game: Game, craft: Craft) {
    this.game = game;
    this.craft = craft;
    const { config, audio, display } = game;
    display.scene.add(...this.ghost.objects);
    this.ears = new Ears(audio, craft, display.chase);
    this.choice = config.rivals === 0 ? 'solo' : config.choice ?? (config.auto === 'none' ? CHOICES.find((c) => c === loadChoice()) : undefined) ?? 'medium';
    this.nextChoice = this.choice;
    this.panel = {
      kmh: 0, energy: 0, maxEnergy: 100, boosting: false, draft: false, boostReady: true, recharging: false, lap: 1,
      lapTime: 0, lastLap: 0, bestLap: 0, wrongWay: false, message: '', detail: '', record: false, showHelp: false, x: 0, z: 0,
      alarm: 0, pulse: 0, race: null, trial: null, me: game.venue.me, fastest: 0, choice: null, level: this.choice,
    };
    // Am Touchscreen startet der Finger beim Aufsetzen, der Ton öffnet erst beim Loslassen. Die erste Lampe kommt dann nach
    audio.opened = () => { if (this.lamps === 1 && game.time - this.litAt < LATE) this.callLamp(); };
    this.settle();
  }

  /** Niemand sonst ist auf der Strecke. */
  private get alone(): boolean {
    return this.choice === 'solo';
  }

  /** Mit Ampel, Runden und Ziel. Nur der Autopilot fährt allein einfach immer weiter, das sind die Messfahrten. */
  private get racing(): boolean {
    return !this.alone || !this.game.venue.pilot;
  }

  /** Zeitfahren: eine Runde aus dem Stand gegen den Geist der eigenen Bestzeit. */
  private get trial(): boolean {
    return this.alone && this.racing;
  }

  private get finished(): boolean {
    return this.game.venue.me.finish > 0;
  }

  get driving(): boolean {
    return !this.waiting;
  }

  get pace(): 'run' | 'idle' {
    return this.idleFor > 0 ? 'idle' : 'run';
  }

  enter(): void {
    this.released = false;
  }

  /** Das Rennen steht still, solange ein anderer Bildschirm zu sehen ist. */
  leave(): void {}

  /** Von vorn auf der Strecke und im Gleiter, die gerade gelten. Alle anderen gibt es frei. */
  begin(): void {
    this.game.venues.letGo();
    this.craft.wear(this.game.vehicle, true);
    this.game.gather();
    this.settle();
    this.restart();
  }

  /** Bricht das Rennen ab und geht zur Auswahl der Strecke. */
  quit(to: Screen = this.game.choose): void {
    this.restart();
    this.game.refreshHud();
    this.draw(0); // räumt die Anzeigen auf, bevor sie verschwinden
    this.game.audio.hush();
    this.craft.object.visible = false;
    this.game.show(to);
  }

  /** Richtet sich auf der Strecke ein, die jetzt gilt. */
  private settle(): void {
    const { audio, venue, display } = this.game;
    audio.tune(venue.world.songs);
    this.panel.me = venue.me;
    this.panel.maxEnergy = venue.sim.params.maxEnergy;
    this.bestBefore = venue.sim.bestLap;
    this.ghost.visit(venue.world.id, venue.track);
    this.notInMirror = [this.craft.object, display.streaks.object, display.sparks.object, venue.wreck.blast.object];
    // Auch in der Auswahl fahren sie, dort ist davon nichts zu hören
    venue.field.onBang = (other) => { if (this.game.screen === this) this.ears.bang(other); };
  }

  /** Zurück an den Start. `fresh` lost Tagesform und Startplätze neu aus. */
  restart(fresh = true): void {
    const { pads, venues, venue: { field, sim, pilot, cruise, cruiseEyes } } = this.game;
    pads.go = false; // am Touchscreen gibt es kein Gas zum Festhalten, dort wartet „Start“
    this.choice = this.nextChoice;
    this.waiting = true;
    if (fresh) {
      venues.dice.rewind();
      field.draw();
    }
    this.lineUp();
    field.reset(this.choice === 'solo' ? 'medium' : this.choice);
    cruise.reset();
    cruiseEyes.reset();
    if (pilot instanceof Driver) pilot.reset();
    if (this.alone) field.hide();
    else field.unhide();
    if (!this.racing) sim.reset(); // Messfahrten beginnen am festen Startpunkt
    this.ghost.lineUp(sim, this.trial);
    Object.assign(this.input, NEUTRAL_INPUT);
    this.rest = this.fastest = this.lamps = this.wrongWayFor = this.warnAt = this.told = this.look.flash = 0;
    this.craft.settle();
    this.say('', 0);
    this.alarm.reset();
    this.game.audio.quiet('wake');
    this.mend();
  }

  /** Stellt auf, wer in der gewählten Klasse fährt. */
  lineUp(): void {
    const { race, field, me } = this.game.venue;
    if (this.trial) race.lineUp([me.id], 1);
    else race.lineUp(field.grid, LAPS);
  }

  /** Nach einem Unglück oder am Start: Der Gleiter ist wieder ganz, die Kamera hängt ohne Übergang an ihm. */
  private mend(): void {
    const { display: { chase, rear }, venue: { wreck, sim }, hud } = this.game;
    this.lostFor = 0;
    wreck.blast.stop();
    this.craft.snap(sim);
    chase.snap(this.craft.target);
    rear.due = true;
    hud.fade(false);
  }

  private say(text: string, seconds: number, detail = '', record = false): void {
    Object.assign(this.panel, { message: text, detail, record });
    this.messageLeft = seconds;
  }

  /** Hat sich die Strecke geändert, steht es einmal im Display, sobald dort Platz ist. Wer gleich über die Linie fährt, bekommt erst seine Runde gemeldet. Wenn es längst zu sehen war, kommt nichts mehr. */
  private tell({ stage, since }: Race): void {
    const { world, track, sim } = this.game.venue;
    const news = world.news?.[stage - 1];
    if (!news || this.told >= stage || this.messageLeft > 0 || this.finished || this.lostFor > 0 || since < NEWS.after || since > NEWS.until) return;
    if (track.length - sim.local.s < 1.25 * sim.speed * NEWS.stays) return; // auch wenn er noch boostet
    this.say(news[0], NEWS.stays, news[1]);
    this.told = stage;
  }

  notice(text: string): void {
    // Im Stand steht es in der Tastenhilfe, am Touchscreen zeigt es das Symbol
    if (!this.panel.showHelp && this.game.stage.device !== 'touch') this.say(text, 1.2);
  }

  update(dt: number, pressed: Presses): void {
    const { config, reader, curtain, audio, pads, venue: { sim, race, pilot } } = this.game;
    const { input, alarm } = this;
    if (!pilot) {
      const held = input.boost; // bleibt, bis ein Tick ihn verbraucht
      reader.drive(input, sim.grounded);
      input.boost ||= held;
    }
    const over = this.racing && this.finished;
    if ((pressed.leave || (pressed.back && (this.waiting || over))) && !pilot && !curtain.closing) curtain.close(() => this.quit());
    if (pressed.reset) {
      audio.hush();
      this.restart();
    }
    this.pick(pressed);
    this.launch(pilot ? 1 : input.throttle);
    pads.stand = this.waiting ? 'wait' : this.racing && this.finished ? 'done' : 'run';
    this.rest += dt;
    while (this.rest >= FIXED_DT) {
      this.rest -= FIXED_DT;
      this.tick();
    }
    if (config.energy && this.lostFor === 0) sim.energy = (config.energy / 100) * sim.params.maxEnergy;
    alarm.update(sim.energy / sim.params.maxEnergy, sim.recharging, dt);
    if (alarm.raised) this.warn();
    if (config.pulse !== null && alarm.level) alarm.pulse = config.pulse;
    if (this.messageLeft > 0 && (this.messageLeft -= dt) <= 0) Object.assign(this.panel, { message: '', record: false });
    if (this.racing) this.tell(race);
    this.idleFor = sim.speed < 1 && this.lostFor === 0 && (!this.racing || this.waiting) ? this.idleFor + dt : 0;
    const against = sim.speed > 20 && sim.vel.dot(sim.local.frame.tangent) < 0;
    this.wrongWayFor = against ? this.wrongWayFor + dt : 0;
    if (this.lostFor > 0) this.mourn(dt);
  }

  /** Klasse wählen, in der Aufstellung und am Rechner auch im Ziel. */
  private pick({ step, choice }: Presses): void {
    const { config, stage, audio } = this.game;
    if ((!step && !choice) || config.rivals === 0 || !(this.waiting || (this.finished && stage.layout === 'wide'))) return;
    const before = this.nextChoice;
    this.nextChoice = choice ?? CHOICES[Math.max(0, Math.min(CHOICES.length - 1, CHOICES.indexOf(before) + step))]!;
    if (this.nextChoice !== before) {
      this.game.openSound();
      audio.play('pick');
    }
    saveChoice(this.nextChoice);
    if (this.waiting && this.nextChoice !== this.choice) this.restart(false);
  }

  /** Kein Menü: Gas geben, und die Ampel beginnt. */
  private launch(throttle: number): void {
    const { config, curtain, audio, venue: { race, pilot } } = this.game;
    if (throttle < 0.1) this.released = true;
    if (!this.waiting || !this.released || curtain.closing || throttle <= 0.1) return;
    this.waiting = false;
    this.driven = true;
    if (!pilot || config.sound) {
      this.game.openSound();
      audio.startMusic();
    }
    if (this.racing) race.start();
  }

  private tick(): void {
    const { audio, display: { chase }, venue: { world, sim, race, field, pilot, cruise, cruiseEyes } } = this.game;
    const { input, craft, look, finished } = this;
    craft.before(sim);
    if (finished) {
      cruiseEyes.step(FIXED_DT);
      cruise.read(input);
    } else pilot?.read(input);
    if (this.racing) {
      // Bis Grün steht alles still, nur die Triebwerke laufen hoch
      const green = race.phase === 'green';
      if (green) {
        sim.step(input);
        if (!this.alone) field.step(race);
      }
      race.step(FIXED_DT);
      if (race.since === 0) audio.perform('wake', `wake-${world.id}`); // gerade ändert sich die Strecke
      if (green && this.trial && !finished) this.ghost.step(sim, input.throttle);
      if (race.lamps > this.lamps) this.lampLit();
    } else if (!this.waiting) sim.step(input);
    input.boost = false;
    craft.after(sim);
    for (const e of sim.events) {
      feel(e, { chase, audio, craft, look });
      if (e.type === 'lap') this.lapDone(e.time, finished);
      if (e.type === 'lost') this.lost(e.reason);
    }
    sim.events.length = 0;
  }

  private lampLit(): void {
    const { audio, time, venue: { race } } = this.game;
    this.lamps = race.lamps;
    this.litAt = time;
    if (race.phase !== 'green') {
      this.callLamp();
      return;
    }
    audio.play('go');
    audio.perform('voice', 'start');
    this.say('Go', 0.9);
  }

  private callLamp(): void {
    const { audio } = this.game;
    audio.play('lamp');
    audio.perform('voice', COUNT[this.lamps - 1]!);
  }

  private warn(): void {
    const { audio, time } = this.game;
    audio.play(this.alarm.level === 2 ? 'danger' : 'warn');
    if (time < this.warnAt || this.finished) return;
    this.warnAt = time + NAGGING;
    audio.perform('voice', 'low', 0.35);
  }

  /** `cruising`: Er war schon im Ziel und rollt aus. */
  private lapDone(time: number, cruising: boolean): void {
    const { audio, venue: { sim, race, pilot, world } } = this.game;
    const { bestBefore } = this;
    const best = time <= sim.bestLap;
    if (!cruising) this.fastest = this.fastest ? Math.min(this.fastest, time) : time;
    const gap = bestBefore > 0 ? `\u2003${time < bestBefore ? '\u2212' : '+'}${Math.abs(time - bestBefore).toFixed(3)}` : '';
    const last = this.racing && sim.lap === race.laps;
    const over = this.racing && sim.lap > race.laps;
    if (!cruising) audio.play(over ? 'finish' : best || last ? 'best' : 'lap');
    if (last && !cruising) audio.perform('voice', 'final', 0.45);
    if (over && !cruising) this.cheer();
    if (over) this.say('', 0); // im Ziel spricht das Ergebnis
    else this.say(best ? 'Best lap' : last ? 'Final lap' : `Lap ${sim.lap - 1}`, 2.5, formatTime(time) + gap, best);
    this.bestBefore = sim.bestLap;
    if (!pilot && best) saveBest(world.bestKey, time);
  }

  /** Im Ziel: Die Menge jubelt oder das Horn der Station grüßt, je weiter vorn, desto lauter, und der Ansager nennt den Platz. Allein zählt nur die Zeit. */
  private cheer(): void {
    const { audio, vehicle, venue: { sim, world, me: { finish, place } } } = this.game;
    audio.quiet('voice'); // was er noch sagen wollte, zählt nicht mehr
    if (this.trial) {
      const record = this.ghost.finish(sim, finish, vehicle.id);
      if (record) audio.play('best');
      audio.play(`crowd-${world.id}`, record ? 1 : 0.4);
      return;
    }
    audio.play(`crowd-${world.id}`, place === 1 ? 1 : place <= 3 ? 0.8 : place <= CALLED ? 0.55 : 0.3);
    if (place <= CALLED) audio.perform('voice', `place-${place}`, 1.3);
  }

  private lost(reason: keyof typeof AFTER): void {
    const { audio, time, venue: { wreck, sim, world } } = this.game;
    audio.quiet('voice');
    this.warnAt = Math.max(this.warnAt, time + SHOCK);
    const fall = reason === 'fall';
    if (this.messageLeft > 0 && world.news?.some(([text]) => text === this.panel.message)) this.told--; // das hat er nicht zu Ende gelesen
    if (!this.finished) this.say(fall ? 'Off the track' : this.alone ? 'Out of energy' : 'Eliminated', fall ? 1.6 : 2, this.alone || fall ? '' : 'Out of energy');
    this.lostFor = 1e-6;
    this.doom = reason;
    this.craft.crash(wreck);
    wreck.start(sim);
  }

  /** Nach einem Unglück: abblenden und neu starten. Nach einem Sturz setzt Race den Gleiter wieder auf die Strecke. */
  private mourn(dt: number): void {
    const { hud, tuning, venue: { sim } } = this.game;
    if (!sim.lost) {
      if (!this.finished) this.say('', 0);
      this.mend();
      return;
    }
    this.lostFor += dt;
    const after = AFTER[this.doom];
    if (this.lostFor > after.fade && !this.finished) hud.fade(true); // im Ziel bliebe sonst das Ergebnis dunkel
    if (this.lostFor > after.restart && (!this.racing || this.doom === 'energy')) {
      tuning.climb(); // die Blende ist zu, niemand sieht es
      this.restart();
    }
  }

  draw(dt: number): void {
    const { game, craft, look, racing, alone } = this;
    const { venue, time, config, display: { renderer, scene, chase, fx, rear, streaks, sparks } } = game;
    const { sim, race, field, wreck } = venue;
    const { target } = craft;
    const alpha = this.rest / FIXED_DT;
    craft.update(venue, this.input, this.alarm, config.brake, alpha, dt, time);
    sparks.update(time);
    craft.spray(sparks, venue, dt);
    if (!alone) this.clashes();
    if (this.trial) this.ghost.draw(race.phase === 'green' ? race.clock - FIXED_DT + this.rest : 0, target.pos, time);

    chase.update(target, dt, time);
    // Im Windschatten zieht die Luft sichtbar dichter vorbei
    const draft = wreck.blast.active ? 0 : sim.draft;
    streaks.update(chase.camera.position, target.vel, target.speed + draft * 0.35, Math.max(craft.glow, draft * 0.7));
    venue.draw(chase.camera, dt, time, racing ? race.lamps : 0, !racing ? 99 : race.phase === 'green' ? race.clock : -1);
    if (!alone) field.place(race, alpha, dt, race.phase === 'lights' ? 0.55 + 0.45 * Math.sin(time * 9) ** 2 : 0.2);
    if (rear.tick(dt)) {
      rear.aim(target.pos, chase.fwd, chase.up, venue.environment.rear);
      if (!alone) field.show(rear.camera, time);
      rear.capture(renderer, scene, this.notInMirror);
    }
    if (!alone) field.show(chase.camera, time);
    if (game.hudDue(dt)) this.report();
    look.blur = Math.min(0.2, Math.max(0, target.speed - 0.55) * 0.07 + craft.glow * 0.14);
    look.rush = craft.glow;
    look.flash *= Math.exp(-5 * dt);
    fx.render(look);
    rear.draw(renderer);
  }

  /** Funken und ein Ruck, wo sich seit dem letzten Bild zwei Gleiter berührt haben. */
  private clashes(): void {
    const { display: { sparks }, venue: { race: { contacts }, field } } = this.game;
    for (let i = 0; i < contacts.touched; i++) {
      const { a, b, impact, side } = contacts.touches[i]!;
      field.jolt(a.id, side, impact);
      field.jolt(b.id, -side, impact);
      this.spot.addVectors(a.sim.pos, b.sim.pos).multiplyScalar(0.5);
      if (this.spot.distanceToSquared(this.craft.target.pos) > SIGHT ** 2) continue;
      sparks.clash(this.spot, a.sim.vel, a.sim.normal, impact);
    }
    contacts.touched = 0;
  }

  /** Gibt Anzeige und Ton den neuesten Stand. */
  private report(): void {
    const { config, audio, stage, pads, hud, venue } = this.game;
    const { panel, craft, alarm, waiting, racing, input, ghost } = this;
    const { sim, race, pilot, wreck } = venue;
    if (audio.ready) this.ears.update(venue, input.throttle, !this.alone, this.game.time);
    panel.kmh = craft.target.vel.length() * 3.6;
    panel.energy = sim.energy;
    panel.boosting = craft.boosting;
    panel.draft = !wreck.blast.active && sim.draft > 0.3;
    panel.boostReady = sim.energy > sim.params.boostCost;
    panel.x = craft.target.pos.x;
    panel.z = craft.target.pos.z;
    panel.recharging = sim.recharging;
    panel.alarm = alarm.level;
    panel.pulse = alarm.pulse;
    panel.lap = sim.lap;
    panel.lapTime = sim.lapTime;
    // Aus dem Stand zählt nur gegen aus dem Stand: Im Zeitfahren ist die Bestzeit die des Geists, nicht die schnellste Runde
    const { finish } = venue.me;
    panel.trial = this.trial ? { target: ghost.target, gap: finish ? finish - ghost.target : ghost.gap(sim, race.clock), at: ghost.at } : null;
    panel.lastLap = this.trial ? 0 : sim.lastLap;
    panel.bestLap = this.trial ? ghost.best?.time ?? 0 : sim.bestLap;
    panel.wrongWay = this.wrongWayFor > 0.8;
    panel.showHelp = !pilot && waiting && (!this.driven || this.idleFor > 4);
    panel.race = racing ? race : null;
    panel.fastest = this.fastest;
    panel.choice = !pilot && config.rivals > 0 && (waiting || (racing && this.finished && stage.layout === 'wide')) ? this.nextChoice : null;
    panel.level = this.choice;
    hud.update(panel);
    pads.update();
  }
}
