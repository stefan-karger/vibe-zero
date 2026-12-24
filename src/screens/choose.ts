import { Vector3 } from 'three';
import type { Game } from '../app/game';
import type { Screen } from '../app/screen';
import { saveTrack } from '../app/storage';
import type { Presses } from '../game/input';
import type { Drive } from '../game/soundscape';
import { PLAIN } from '../render/pipeline';
import { shared } from '../render/shading';
import { FIXED_DT } from '../sim/ship-sim';
import { WORLDS, type World } from '../worlds';

const QUIET: Drive = { alive: false, speed: 0, throttle: 0, boost: 0, airborne: false, draft: 0, scraping: false, recharging: false, rival: 0, side: 0, doppler: 1 };
const STILL = new Vector3();

/** Auswahl der Strecke: Blick von außen, die Gegner fahren über die ganze Strecke verteilt. */
export class ChooseScreen implements Screen {
  readonly driving = false;
  /** Der Blick von außen kostet anders viel als die Fahrt, nach ihm richtet sich die Qualität nicht. */
  readonly pace = 'off';
  private readonly game: Game;
  /** Strecke, die gerade genannt wird. Bis die Blende zu ist, steht dahinter noch die alte. */
  private named: World;
  /** Noch nicht gerechnete Zeit, weniger als ein Physik-Tick. */
  private rest = 0;
  private readonly eye = new Vector3();
  private readonly spot = new Vector3();

  constructor(game: Game) {
    this.game = game;
    this.named = game.venue.world;
  }

  /** Name und Karte stehen schon da, während beim ersten Laden der Rest noch auf die Grafikkarte wandert. */
  announce(): void {
    const { hud, pads, venue } = this.game;
    this.named = venue.world;
    hud.choose(this.named);
    pads.stand = 'pick';
    pads.update();
  }

  enter(): void {
    this.announce();
    this.parade();
  }

  leave(): void {
    this.game.hud.choose(null);
  }

  /** Hier ist kein Platz dafür. */
  notice(): void {}

  update(dt: number, { step, tap, enter }: Presses): void {
    const { audio, config, curtain, venue: { field, race } } = this.game;
    const turn = step || (tap ?? 0);
    const go = enter || tap === 0;
    if (turn) this.turn(turn);
    else if (go) curtain.add(() => this.confirm());
    if (turn || go) {
      this.game.openSound();
      audio.play('pick');
    }
    if (config.rivals === 0) return;
    this.rest += dt;
    while (this.rest >= FIXED_DT) {
      this.rest -= FIXED_DT;
      field.step(race);
      race.step(FIXED_DT);
      race.contacts.touched = 0;
    }
  }

  /** Zurück an den Start der gewählten Strecke. */
  private confirm(): void {
    const { game } = this;
    game.show(game.race);
    game.race.begin();
  }

  /** Blättert zur nächsten oder vorigen Strecke. */
  private turn(by: number): void {
    const { curtain, hud, stage, tuning, venues } = this.game;
    const to = this.named = WORLDS[(WORLDS.indexOf(this.named) + by + WORLDS.length) % WORLDS.length]!;
    saveTrack(to.id);
    hud.choose(to);
    if (to === venues.current.world) {
      curtain.cancel();
      return;
    }
    curtain.close(() => {
      // Zwei Welten zugleich sind für den Speicher eines Handys zu viel
      venues.enter(to, stage.phone);
      hud.chart(venues.current.track);
      this.parade();
      tuning.compile();
    });
  }

  private parade(): void {
    const { config, venue: { field, race, world } } = this.game;
    this.rest = 0;
    field.unhide();
    if (config.rivals > 0) field.parade(race, world.view.at);
  }

  /** Die Kamera schwebt fast auf der Stelle, das hält das Bild lebendig. */
  draw(dt: number): void {
    const { audio, display: { chase, fx, sparks, streaks }, pads, time, venue } = this.game;
    const { environment, field, lights, race, sim, trackVisual, world: { view: { from, at, fov } } } = venue;
    this.eye.set(from[0] + 14 * Math.sin(time * 0.21), from[1] + 4 * Math.sin(time * 0.17), from[2] + 14 * Math.cos(time * 0.13));
    chase.watch(this.eye, this.spot.set(...at), fov);
    streaks.update(chase.camera.position, STILL, 0, 0);
    sparks.update(time);
    environment.light(sim.local, dt);
    environment.update(chase.camera, dt, time);
    trackVisual.update(chase.camera);
    lights.update(0, 99);
    shared.uTime.value = time;
    field.place(race, this.rest / FIXED_DT, dt, 1);
    field.show(chase.camera, time);
    if (this.game.hudDue(dt)) {
      audio.drive(QUIET);
      pads.update();
    }
    fx.render(PLAIN);
  }
}
