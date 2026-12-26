import type { Game } from './game';

/** Legt das Spiel als window.vibeZero offen, für die Prüfungen in scripts/ und zum Nachsehen in der Konsole. Nur in der Entwicklung. */
export function expose(game: Game): void {
  const { display: { renderer, chase, fx, scene, rear }, tuning, race, stage, venues, curtain, audio: { stock } } = game;
  Object.assign(window, { vibeZero: {
    game, renderer, chase, fx, scene, rear, stage, stock,
    quality: tuning.quality, levels: tuning.quality.last + 1, bench: (level: number, rounds?: number) => tuning.bench(level, rounds),
    alarm: race.alarm, ship: race.craft.object, ghost: race.ghost, restart: (fresh?: boolean) => race.restart(fresh),
    /** Spielt bei &freeze eine feste Zeit weiter. */
    step(seconds: number) { for (let t = 0; t < seconds - 1e-6; t += 1 / 120) { game.advance(1 / 120); game.draw(1 / 120); } },
    /** Wie step, aber ohne zu zeichnen: ein ganzes Rennen in Sekundenbruchteilen. */
    run(seconds: number) { for (let t = 0; t < seconds - 1e-6; t += 1 / 120) game.advance(1 / 120); },
    get sim() { return venues.current.sim; }, get race() { return venues.current.race; }, get field() { return venues.current.field; }, get me() { return venues.current.me; },
    get blast() { return venues.current.wreck.blast; }, get world() { return venues.current.world.id; }, get arches() { return venues.current.environment.arches; },
    get titled() { return game.screen === game.title; }, press() { game.title.press(); },
    get racing() { return game.screen === game.race; },
    get choosing() { return game.screen === game.choose; }, get hangar() { return game.screen === game.hangar; }, get glider() { return game.vehicle.id; }, get dark() { return curtain.closing; },
  } });
}
