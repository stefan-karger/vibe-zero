import { CUP, readCup, standings, YOU, type CupRun, type Standing } from '../game/cup';
import { LEVELS, MODES, type Choice, type LevelName, type Mode } from '../game/drivers';
import { VEHICLES } from '../vehicles';
import type { World } from '../worlds';
import type { Config } from './config';
import { loadChoice, loadCup, loadMode, loadTrophies, saveChoice, saveCup, saveMode, saveTrophy } from './storage';

/** Was gespielt wird: Spielart, Klasse und der angefangene Cup. Übersteht das Neuladen. */
export class Session {
  mode: Mode;
  level: LevelName;
  /** Der Cup, der gerade läuft oder auf seine Fortsetzung wartet. */
  cup: CupRun | null;
  /** Der Cup, der auf seine Fortsetzung wartet. Steht auch im Speicher des Browsers, falls der offen ist. */
  private kept: CupRun | null;
  /** Bester Platz im Cup je Klasse. */
  readonly trophies: Record<string, number> = loadTrophies();

  constructor({ choice, rivals, auto, direct }: Pick<Config, 'choice' | 'rivals' | 'auto' | 'direct'>) {
    // Messfahrten hängen nie davon ab, was jemand zuletzt gespielt hat
    const kept = auto === 'none' ? loadChoice() : null;
    const mode = auto === 'none' ? MODES.find((m) => m === loadMode()) : 'race';
    const level = choice ?? kept;
    this.level = level !== null && level in LEVELS ? level as LevelName : 'medium';
    this.mode = rivals === 0 || choice === 'solo' ? 'time' : choice ? 'race' : mode ?? (kept === 'solo' ? 'time' : 'cup');
    // Wer über die Adresse gleich an den Start geht, hat keinen Cup gewählt
    if (direct && this.mode === 'cup') this.mode = 'race';
    const cup = readCup(loadCup());
    this.cup = this.kept = cup && VEHICLES.some((v) => v.id === cup.glider) ? cup : null;
  }

  /** Wer auf der Strecke ist: niemand sonst oder die Gegner dieser Klasse. */
  get choice(): Choice {
    return this.mode === 'time' ? 'solo' : this.mode === 'cup' && this.cup ? this.cup.level : this.level;
  }

  choose(mode: Mode, level: LevelName): void {
    this.mode = mode;
    this.level = level;
    saveMode(mode);
    saveChoice(level);
  }

  /** Beginnt einen neuen Cup. Ein angefangener geht erst verloren, wenn im neuen das erste Rennen gefahren ist. */
  open(glider: string): void {
    this.cup = { level: this.level, glider, races: [] };
  }

  /** So viele Rennen des Cups sind gefahren. */
  get raced(): number {
    return this.cup?.races.length ?? 0;
  }

  /** Alle vier sind gefahren. */
  get complete(): boolean {
    return this.raced === CUP.tracks.length;
  }

  /** Auf dieser Strecke geht der Cup weiter. */
  get next(): World {
    return CUP.tracks[Math.min(this.raced, CUP.tracks.length - 1)]!;
  }

  /** Zählt ein Rennen: alle Fahrer in der Reihenfolge ihrer Plätze. */
  count(order: readonly number[]): void {
    if (!this.cup || this.complete) return;
    this.cup = { ...this.cup, races: [...this.cup.races, order] };
    this.kept = this.complete ? null : this.cup;
    saveCup(this.kept);
    if (!this.complete) return;
    const { level } = this.cup;
    this.trophies[level] = Math.min(this.trophies[level] ?? Infinity, this.mine.place);
    saveTrophy(level, this.mine.place);
  }

  get table(): Standing[] {
    return standings(this.cup?.races ?? []);
  }

  /** Der Spieler in der Tabelle. */
  get mine(): Standing {
    return this.table.find((s) => s.who === YOU)!;
  }

  /** Der Cup ist vorbei. */
  close(): void {
    this.cup = this.kept = null;
    saveCup(null);
  }

  /** Ohne ein einziges Ergebnis gibt es nichts fortzusetzen, dann gilt wieder der Cup von vorher. */
  drop(): void {
    if (this.raced === 0) this.cup = this.kept;
  }
}
