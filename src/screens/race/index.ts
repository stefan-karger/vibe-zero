import { Vector3, type Object3D } from 'three';
import type { Game } from '../../app/game';
import type { Screen } from '../../app/screen';
import { loadRocket, saveBest, saveRocket } from '../../app/storage';
import { EnergyAlarm } from '../../game/alarm';
import { CUP, YOU } from '../../game/cup';
import { LEVELS, type Choice } from '../../game/drivers';
import type { HudState } from '../../game/hud';
import type { Presses } from '../../game/input';
import type { Option } from '../../game/panel';
import { formatTime } from '../../game/words';
import type { FrameLook } from '../../render/pipeline';
import { Driver } from '../../sim/driver';
import { LAPS, type Race } from '../../sim/race';
import { FIXED_DT, NEUTRAL_INPUT, type ShipInput } from '../../sim/ship-sim';
import type { Craft } from './craft';
import { Ears } from './ears';
import { feel } from './feel';
import { Flight } from './flight';
import { Ghost } from './ghost';
import { Pause } from './pause';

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
/** Im Ziel hat man die Finger noch auf Gas und Boost, so lange zählt dort kein Druck. In Sekunden. */
const LOCK = 0.9;
/** Das angehaltene Bild wird so oft erneuert, in Sekunden: Der Browser könnte es verloren haben. */
const REFRESH = 1;
/** Steht an der Ampel, bis der Raketenstart einmal gelungen ist. */
const TIP = 'Boost right on green for a rocket start';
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
  /** Steht noch in der Aufstellung und wartet auf Gas. */
  private waiting = true;
  /** Seit dem letzten Bildschirm war das Gas schon einmal los. Sonst begänne das Rennen mit demselben Tastendruck. */
  private released = true;
  /** Schon einmal losgefahren, die Tasten sind bekannt. */
  private driven = false;
  /** Der Raketenstart ist ihm schon einmal gelungen. */
  private rocketeer = loadRocket();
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
  /** Er wollte währenddessen anhalten. */
  private halting = false;
  /** Schnellste Runde seit dem letzten Start. */
  private fastest = 0;
  /** Bestzeit vor der letzten Zieldurchfahrt, für den Abstand in der Meldung. */
  private bestBefore = 0;
  private messageLeft = 0;
  /** Bis zu diesem Stand der Strecke ist alles gemeldet. */
  private told = 0;
  /** Noch nicht gerechnete Zeit, weniger als ein Physik-Tick. */
  private rest = 0;
  private readonly pause: Pause;
  private readonly flight: Flight;
  /** Bis zur nächsten Erneuerung des angehaltenen Bildes. */
  private stillFor = 0;
  /** Im Spiegel nicht zu sehen: der eigene Gleiter und was nur um die Kamera herum schwebt. */
  private notInMirror: readonly Object3D[] = [];
  private readonly spot = new Vector3();

  constructor(game: Game, craft: Craft) {
    this.game = game;
    this.craft = craft;
    const { audio, display } = game;
    display.scene.add(...this.ghost.objects);
    this.ears = new Ears(audio, craft, display.chase);
    this.choice = game.session.choice;
    this.panel = {
      kmh: 0, energy: 0, maxEnergy: 100, boosting: false, draft: false, boostReady: true, recharging: false, lap: 1,
      lapTime: 0, lastLap: 0, bestLap: 0, wrongWay: false, message: '', detail: '', record: false, showHelp: false, x: 0, z: 0,
      alarm: 0, pulse: 0, race: null, trial: null, me: game.venue.me, fastest: 0, event: '', tip: '', level: this.choice, cup: false,
    };
    this.flight = new Flight(game.root);
    // Am Touchscreen startet der Finger beim Aufsetzen, der Ton öffnet erst beim Loslassen. Die erste Lampe kommt dann nach
    this.pause = new Pause(game);
    // Anruf, anderes Fenster, anderer Tab: Niemand soll zurückkommen und gestürzt sein
    const away = (): void => { if (game.screen === this && this.held) this.hold(); };
    window.addEventListener('blur', away);
    document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });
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

  /** Mitten im Rennen oder an der Ampel, hier lässt es sich anhalten. */
  private get held(): boolean {
    return !this.waiting && !this.finished && this.racing && !this.game.venue.pilot && !this.game.curtain.closing;
  }

  get driving(): boolean {
    return !this.waiting;
  }

  get still(): boolean {
    return this.pause.on;
  }

  get pace(): 'run' | 'idle' | 'off' {
    return this.still ? 'off' : this.idleFor > 0 ? 'idle' : 'run';
  }

  enter(): void {
    this.released = false;
  }

  /** Das Rennen steht still, solange ein anderer Bildschirm zu sehen ist. */
  leave(): void {
    this.game.panel.hide();
  }

  /** Von vorn auf der Strecke und im Gleiter, die gerade gelten. Alle anderen gibt es frei. */
  begin(): void {
    this.game.venues.letGo();
    this.craft.wear(this.game.vehicle, true);
    this.game.gather();
    this.settle();
    this.restart();
    if (!this.alone) this.flight.begin();
    this.game.refreshHud();
  }

  /** Bricht das Rennen ab und geht dorthin zurück, wo es gewählt wurde: im Cup zu den Karten, sonst zur Strecke. */
  quit(to?: Screen): void {
    const { game } = this;
    this.tidy();
    if (to) game.show(to);
    else if (game.session.mode === 'cup') {
      game.session.drop();
      game.title.back();
    } else game.show(game.choose);
  }

  /** Räumt Rennen und Anzeigen auf, bevor sie verschwinden. */
  tidy(): void {
    this.pause.close();
    this.restart();
    this.game.refreshHud();
    this.draw(0);
    this.game.audio.hush();
    this.craft.object.visible = false;
  }

  /** Richtet sich auf der Strecke ein, die jetzt gilt. */
  private settle(): void {
    const { audio, venue, display } = this.game;
    audio.tune(venue.world.songs);
    this.panel.me = venue.me;
    this.panel.maxEnergy = venue.sim.params.maxEnergy;
    this.bestBefore = venue.sim.bestLap;
    this.ghost.visit(venue.world.id, venue.track);
    this.notInMirror = [this.craft.object, display.streaks.object, display.sparks.object, display.ribbons.object, venue.wreck.blast.object];
    // Auch in der Auswahl fahren sie, dort ist davon nichts zu hören
    venue.field.onBang = (other) => { if (this.game.screen === this) this.ears.bang(other); };
  }

  /** Zurück an den Start. `fresh` lost Tagesform und Startplätze neu aus. */
  restart(fresh = true): void {
    const { pads, panel, venues, venue: { field, sim, pilot, cruise, cruiseEyes } } = this.game;
    panel.hide();
    this.flight.stop();
    pads.go = false; // am Touchscreen gibt es kein Gas zum Festhalten, dort wartet „Start“
    this.choice = this.game.session.choice;
    this.waiting = true;
    this.halting = false;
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
    this.game.display.ribbons.clear();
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
    if (this.pause.on) {
      this.halted(dt, pressed);
      return;
    }
    const { config, reader, curtain, audio, pads, venue: { sim, race, pilot } } = this.game;
    const { input, alarm } = this;
    if (!pilot) {
      const held = input.boost; // bleibt, bis ein Tick ihn verbraucht
      reader.drive(input, sim.grounded);
      input.boost ||= held;
    }
    if (this.flight.on) this.flight.update(dt, pressed);
    const over = this.racing && this.finished;
    if (over && !pilot) {
      this.after(dt, pressed);
      if (this.game.screen !== this) return;
    }
    if (this.held && (pressed.leave || pressed.pause || (this.halting && this.lostFor === 0))) this.hold();
    if (this.pause.on) return;
    if (this.waiting && (pressed.leave || pressed.back) && !pilot && !curtain.closing) curtain.close(() => this.quit());
    if (pressed.reset && !curtain.closing) {
      audio.hush();
      this.restart();
    }
    this.launch(pilot ? 1 : input.throttle);
    pads.stand = this.waiting ? 'wait' : over && this.finished ? 'menu' : 'run';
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

  /** Es ist Pause. */
  private halted(dt: number, pressed: Presses): void {
    const { curtain, pads } = this.game;
    if (curtain.closing) return;
    const { counting } = this.pause;
    const choice = this.pause.update(dt, pressed);
    if (this.pause.counting !== counting) this.stillFor = 0; // der Spiegel geht an oder aus
    if (!this.pause.on) pads.stand = 'run';
    if (choice === 'restart') this.again();
    else if (choice === 'leave') curtain.close(() => this.quit());
  }

  /** Noch einmal, aus einer Auswahl heraus. Am Gamepad gibt A auch Gas, darum muss die Taste erst los. */
  private again(): void {
    this.game.audio.hush();
    this.restart();
    this.released = false;
  }

  /**
   * Hält das Rennen an. Kurz vor Grün wird danach heruntergezählt wie in der Fahrt, sonst wäre sofort Grün.
   * Nach einem Unglück ist die Blende zu, dann erst, wenn er wieder fährt.
   */
  private hold(): void {
    const { race } = this.game.venue;
    this.halting = this.lostFor > 0;
    if (this.halting) return;
    this.stillFor = 0;
    this.pause.open(this.event, this.leaving, race.clock > -1);
  }

  /** Was im Ziel zur Wahl steht. Im Cup zählt das Ergebnis erst, wenn es weitergeht. */
  private get offers(): readonly Option[] {
    const { mode, raced } = this.game.session;
    if (mode === 'cup') return [{ id: 'on', text: raced === CUP.tracks.length - 1 ? 'Final result' : 'Standings', short: 'Next' }, { id: 'again', text: 'Race again' }];
    return [{ id: 'again', text: this.trial ? 'Try again' : 'Race again', short: 'Again' }, { id: 'glider', text: 'Change glider' }, { id: 'tracks', text: 'Tracks' }];
  }

  /** Im Ziel: Ergebnis ansehen und wählen, wie es weitergeht. */
  private after(dt: number, pressed: Presses): void {
    const { audio, curtain, panel, hangar } = this.game;
    if (curtain.closing) return;
    const { mode } = this.game.session;
    const picked = panel.update(dt, pressed);
    // B heißt hier nicht zurück: Damit wurde eben noch gebremst
    const choice = pressed.leave && panel.ready ? (mode === 'cup' ? 'on' : 'tracks') : picked;
    if (!choice) return;
    audio.play('pick');
    if (choice === 'on') this.count();
    else if (choice === 'again') this.again(); else curtain.close(() => this.quit(choice === 'glider' ? hangar : undefined));
  }

  /** Ab jetzt zählt das Rennen für den Cup. Wer noch unterwegs ist, wird gewertet, wo er gerade liegt. */
  private count(): void {
    const { game } = this;
    const { session, curtain, venue: { race, me } } = game;
    session.count(race.order.map((r) => (r === me ? YOU : r.id)));
    if (session.complete) curtain.close(() => { this.tidy(); game.show(game.ceremony); });
    else game.show(game.standings);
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
    this.flight.stop();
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
      if (input.boost && !finished) this.ignite();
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

  /** Boost an der Ampel oder gleich danach: Raketenstart oder zu früh. Sonst bleibt es ein gewöhnlicher Boost. */
  private ignite(): void {
    const { audio, venue: { race, me } } = this.game;
    const launch = race.ignite(me);
    if (!launch) return;
    this.input.boost = false;
    if (launch === 'early') {
      audio.play('hit', 0.5, 0, 0.6);
      this.say('Too early', 1.2);
    } else if (race.phase === 'green') this.soar();
  }

  private soar(): void {
    this.say('Rocket start', 1.4);
    if (!this.rocketeer && !this.game.venue.pilot) saveRocket();
    this.rocketeer = true;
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
    const { launch } = this.game.venue.me;
    if (launch === 'rocket') this.soar();
    else if (launch !== 'early') this.say('Go', 0.9);
    else if (this.messageLeft < 0.9) this.say('Too early', 0.9);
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
    const { audio, panel, vehicle, venue: { pilot, sim, world, me: { finish, place } } } = this.game;
    if (!pilot) panel.show('result', '', this.offers, LOCK);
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
    if (this.pause.on) {
      if (dt > 0 && (this.stillFor -= dt) > 0) return;
      this.stillFor = REFRESH;
      dt = 0;
    }
    const { game, craft, look, racing, alone } = this;
    const { venue, time, config, display: { renderer, scene, chase, fx, rear, streaks, sparks, ribbons } } = game;
    const { sim, race, field, wreck } = venue;
    const { target } = craft;
    const alpha = this.rest / FIXED_DT;
    craft.update(venue, this.input, this.alarm, config.brake, alpha, dt, time);
    sparks.update(time);
    craft.spray(sparks, venue, dt);
    if (!alone) this.clashes();
    if (this.trial) this.ghost.draw(race.phase === 'green' ? race.clock - FIXED_DT + this.rest : 0, target.pos, time);

    chase.update(target, dt, time);
    if (this.flight.on) this.flight.move(chase, target, venue.track, sim.local.s, race.order[0]!.sim.local.s);
    // Im Windschatten zieht die Luft sichtbar dichter vorbei
    const draft = wreck.blast.active ? 0 : sim.draft;
    streaks.update(chase.camera.position, target.vel, target.speed + draft * 0.35, Math.max(craft.glow, draft * 0.7));
    venue.draw(chase.camera, dt, time, racing ? race.lamps : 0, !racing ? 99 : race.phase === 'green' ? race.clock : -1);
    if (!alone) field.place(race, alpha, dt, race.phase === 'lights' ? 0.55 + 0.45 * Math.sin(time * 9) ** 2 : 0.2);
    if (!alone) {
      field.spray(sparks, chase.camera.position, dt);
      field.trail(ribbons, chase.camera.position, dt);
    }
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
    // Hinter Pause und Tabelle bliebe vom Spiegel nur ein heller Fleck
    if (!this.flight.on && (!this.still || this.pause.counting) && game.screen === this) rear.draw(renderer);
  }

  /** Funken, wo sich seit dem letzten Bild zwei Gleiter berührt haben. */
  private clashes(): void {
    const { display: { sparks }, venue: { race: { contacts } } } = this.game;
    for (let i = 0; i < contacts.touched; i++) {
      const { a, b, impact } = contacts.touches[i]!;
      this.spot.addVectors(a.sim.pos, b.sim.pos).multiplyScalar(0.5);
      if (this.spot.distanceToSquared(this.craft.target.pos) > SIGHT ** 2) continue;
      sparks.clash(this.spot, a.sim.vel, a.sim.normal, impact);
    }
    contacts.touched = 0;
  }

  /** Was hier gefahren wird, für die Aufstellung. */
  private get event(): string {
    const { session } = this.game;
    if (this.choice === 'solo') return 'Time trial';
    const { name } = LEVELS[this.choice];
    return session.mode === 'cup' ? `${CUP.name}, race ${session.raced + 1} of ${CUP.tracks.length}` : `Race, ${name}`;
  }

  /** Wie das Aufgeben in der Pause heißt. */
  private get leaving(): string {
    const { mode, raced } = this.game.session;
    return mode === 'cup' ? (raced ? 'Save and leave' : 'Leave cup') : 'Leave race';
  }

  /** Gibt Anzeige und Ton den neuesten Stand. */
  private report(): void {
    const { audio, pads, hud, venue } = this.game;
    const { panel, craft, alarm, waiting, racing, ghost } = this;
    const { sim, race, pilot, wreck, world } = venue;
    // Unter dem Zwischenstand liegt nur noch das Bild, dort schweigt das Triebwerk
    if (audio.ready && this.game.screen === this) this.ears.update(venue, craft.throttle, !this.alone, this.game.time);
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
    panel.event = !pilot && waiting ? this.event : '';
    panel.tip = this.flight.on ? world.layout.name : !pilot && !this.rocketeer && !this.alone && race.phase === 'lights' && this.messageLeft <= 0 ? TIP : '';
    panel.level = this.choice;
    panel.cup = this.game.session.mode === 'cup';
    hud.update(panel);
    pads.update();
  }
}
