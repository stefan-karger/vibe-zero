import { Vector3 } from 'three';
import type { Game } from '../app/game';
import type { Screen } from '../app/screen';
import { saveTrack } from '../app/storage';
import type { Presses } from '../game/input';
import { PLAIN } from '../render/pipeline';
import { FIXED_DT } from '../sim/ship-sim';
import { WORLDS, type World } from '../worlds';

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

  enter(): void {
    const { hud, pads, venue } = this.game;
    this.named = venue.world;
    hud.choose(this.named);
    pads.stand = 'pick';
    pads.update();
    this.parade();
    void this.game.title.ready(); // Esc führt dorthin
  }

  leave(): void {
    this.game.hud.choose(null);
    this.game.race.lineUp(); // die Vorbeifahrt ist vorbei, die Strecke sieht wieder aus wie am Start
  }

  /** Hier ist kein Platz dafür. */
  notice(): void {}

  update(dt: number, { step, tap, enter, leave, back }: Presses): void {
    const { audio, config, curtain, title, venue: { field, race } } = this.game;
    const turn = step || (tap ?? 0);
    const go = enter || tap === 0;
    if ((leave || back) && !curtain.closing) curtain.close(() => this.game.show(title));
    else if (turn) this.turn(turn);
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

  /** Weiter zum Gleiter, er steht am Start der gewählten Strecke. */
  private confirm(): void {
    const { game } = this;
    game.show(game.hangar);
  }

  /** Blättert zur nächsten oder vorigen Strecke. */
  private turn(by: number): void {
    const { audio, curtain, hud, stage, tuning, venues } = this.game;
    // Eine Strecke im Bau steht nicht in der Liste. Von ihr geht es rechts zur ersten, links zur letzten
    const from = Math.max(WORLDS.indexOf(this.named), by > 0 ? -1 : 0);
    const to = this.named = WORLDS[(from + by + WORLDS.length) % WORLDS.length]!;
    saveTrack(to.id);
    hud.choose(to);
    if (to === venues.current.world) {
      curtain.cancel();
      return;
    }
    curtain.close(() => {
      // Zwei Welten zugleich sind für den Speicher eines Handys zu viel
      venues.enter(to, stage.phone);
      audio.visit(to);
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
    const { field, race, world: { view: { from, at, fov } } } = venue;
    this.eye.set(from[0] + 14 * Math.sin(time * 0.21), from[1] + 4 * Math.sin(time * 0.17), from[2] + 14 * Math.cos(time * 0.13));
    chase.watch(this.eye, this.spot.set(...at), fov);
    streaks.update(chase.camera.position, STILL, 0, 0);
    sparks.update(time);
    venue.draw(chase.camera, dt, time, 0, 99);
    field.place(race, this.rest / FIXED_DT, dt, 1);
    field.show(chase.camera, time);
    if (this.game.hudDue(dt)) {
      audio.idle();
      pads.update();
    }
    fx.render(PLAIN);
  }
}
