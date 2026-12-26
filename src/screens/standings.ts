import type { Game } from '../app/game';
import type { Screen } from '../app/screen';
import type { Presses } from '../game/input';
import { standingsPage } from '../game/table';

/** Hinter der Tabelle steht das Bild vom Ziel still. So oft wird es trotzdem erneuert, in Sekunden: Der Browser könnte es verloren haben. */
const REFRESH = 1;

/** Zwischenstand des Cups nach jedem Rennen, das letzte ausgenommen. Gespeichert ist er da schon. */
export class StandingsScreen implements Screen {
  readonly driving = false;
  readonly pace = 'off';
  readonly still = true;
  private readonly game: Game;
  private stillFor = 0;
  /** Hinter der Blende entsteht schon die nächste Strecke. */
  private going = false;

  constructor(game: Game) {
    this.game = game;
  }

  enter(): void {
    const { audio, panel, session, title } = this.game;
    this.stillFor = 0; // gleich einmal neu, ohne Spiegel
    this.going = false;
    audio.hush();
    audio.idle();
    panel.show('table', standingsPage(session), [{ id: 'next', text: 'Next race', short: 'Next' }, { id: 'leave', text: 'Save and leave' }], 0.4);
    void title.ready(); // Esc führt dorthin
  }

  leave(): void {
    this.game.panel.hide();
  }

  /** Hier ist kein Platz dafür. */
  notice(): void {}

  update(dt: number, pressed: Presses): void {
    const { audio, curtain, panel, race } = this.game;
    if (curtain.closing) return;
    const picked = panel.update(dt, pressed);
    const choice = (pressed.leave || pressed.back) && panel.ready ? 'leave' : picked;
    if (!choice) return;
    audio.play('pick');
    curtain.close(() => (choice === 'next' ? this.next() : race.quit()));
  }

  private next(): void {
    const { game } = this;
    this.going = true;
    game.race.tidy();
    game.travel(game.session.next);
    game.show(game.race);
    game.race.begin();
  }

  draw(dt: number): void {
    if (this.going || (dt > 0 && (this.stillFor -= dt) > 0)) return;
    this.stillFor = REFRESH;
    this.game.race.draw(0);
  }
}
