import { afterEach, describe, expect, it, vi } from 'vitest';
import { Session } from '../src/app/session';
import { CUP, YOU } from '../src/game/cup';
import type { Presses } from '../src/game/input';
import type { Option } from '../src/game/panel';
import { gapLine } from '../src/game/table';
import { Pause } from '../src/screens/race/pause';

const plain = { choice: undefined, rivals: 19, auto: 'none', direct: false } as const;
/** Alle zwanzig, der Spieler auf diesem Platz. */
const race = (mine: number): number[] => {
  const field = Array.from({ length: 19 }, (_, i) => i);
  return [...field.slice(0, mine - 1), YOU, ...field.slice(mine - 1)];
};
const store = (kept: Record<string, string> = {}): Record<string, string> => {
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => { kept[k] = v; } });
  return kept;
};
afterEach(() => vi.unstubAllGlobals());

describe('Spielart', () => {
  it('beim ersten Besuch der Cup, danach die letzte Wahl', () => {
    const kept = store();
    const first = new Session(plain);
    expect([first.mode, first.level]).toEqual(['cup', 'medium']);
    first.choose('race', 'hard');
    expect(new Session(plain)).toMatchObject({ mode: 'race', level: 'hard', choice: 'hard' });
    expect(kept['vibe-zero.choice.v1']).toBe('hard');
  });

  it('versteht, was bis 0.21.1 gespeichert wurde: Zeitfahren war eine Klasse', () => {
    store({ 'vibe-zero.choice.v1': 'solo' });
    expect(new Session(plain)).toMatchObject({ mode: 'time', level: 'medium', choice: 'solo' });
  });

  it('die Adresse geht vor, und wer gleich am Start steht, fährt keinen Cup', () => {
    store();
    expect(new Session({ ...plain, choice: 'easy' })).toMatchObject({ mode: 'race', choice: 'easy' });
    expect(new Session({ ...plain, choice: 'solo' }).choice).toBe('solo');
    expect(new Session({ ...plain, rivals: 0 }).choice).toBe('solo');
    expect(new Session({ ...plain, direct: true }).mode).toBe('race');
  });
});

describe('Cup', () => {
  it('zählt vier Rennen, übersteht das Neuladen dazwischen und merkt sich am Ende den Platz', () => {
    const kept = store();
    let session = new Session(plain);
    session.choose('cup', 'hard');
    session.open('undertow');
    for (const [i, place] of [3, 1, 2, 1].entries()) {
      expect([session.raced, session.next, session.complete]).toEqual([i, CUP.tracks[i], false]);
      session.count(race(place));
      if (i < 3) session = new Session(plain);
      expect([session.choice, session.cup?.glider]).toEqual(['hard', 'undertow']);
    }
    expect(session.complete).toBe(true);
    expect(session.mine.points).toBe(22 + 30 + 26 + 30);
    expect(session.trophies).toEqual({ hard: 2 }); // der Erste hat 112
    expect(new Session(plain).cup).toBeNull(); // nach dem Neuladen steht kein fertiger Cup mehr zur Fortsetzung
    session.count(race(1));
    expect(session.raced).toBe(4); // ein fünftes gibt es nicht
    session.close();
    expect([session.cup, kept['vibe-zero.cup.v1']]).toEqual([null, '']);
  });

  it.each(['offenem', 'gesperrtem'])('der alte ist erst weg, wenn im neuen ein Rennen gefahren ist, auch bei %s Speicher', (kind) => {
    if (kind === 'offenem') store();
    else vi.stubGlobal('localStorage', { getItem() { throw new Error('gesperrt'); }, setItem() { throw new Error('gesperrt'); } });
    const session = new Session(plain);
    session.open('limelight');
    session.count(race(5));
    session.open('longshot');
    session.drop();
    expect([session.raced, session.cup?.glider]).toEqual([1, 'limelight']);
    session.open('longshot');
    session.count(race(2));
    session.drop();
    expect([session.raced, session.cup?.glider]).toEqual([1, 'longshot']);
    for (const p of [1, 1, 1]) session.count(race(p));
    expect(session.trophies).toEqual({ medium: 1 });
  });

  it('die Klasse eines angefangenen Cups ändert sich nicht mit der Auswahl', () => {
    store();
    const session = new Session(plain);
    session.choose('cup', 'easy');
    session.open('limelight');
    session.count(race(5));
    session.choose('race', 'hard');
    expect(session.choice).toBe('hard');
    session.choose('cup', 'hard');
    expect(session.choice).toBe('easy');
  });
});

describe('Abstand im Zwischenstand', () => {
  const said = (...places: number[]): string => {
    store();
    const session = new Session(plain);
    session.open('limelight');
    for (const p of places) session.count(race(p));
    return gapLine(session.table);
  };

  it('vorn nach hinten, auf dem Treppchen zum Ersten, dahinter zum dritten Platz', () => {
    expect(said(1)).toBe('4 points ahead of Vesper');
    expect(said(2)).toBe('4 points behind Vesper');
    expect(said(3)).toBe('8 points behind Vesper');
    expect(said(6)).toBe('7 points behind third place');
    expect(said(4)).toBe('4 points behind third place');
  });

  it('bei gleichen Punkten steht dabei, was entscheidet', () => {
    expect(said(1, 2)).toBe('Level with Vesper, the last race counts'); // beide haben einen Sieg
    expect(said(1, 1)).toBe('8 points ahead of Vesper');
    expect(gapLine([{ who: 4, place: 1, points: 52, best: 1, gained: 0, climbed: 0 }, { who: YOU, place: 2, points: 52, best: 2, gained: 0, climbed: 0 }])).toBe('Level with Marlow, the better single race counts');
  });
});

describe('Pause', () => {
  const none: Presses = { any: false, step: 0, rise: 0, tap: null, enter: false, sure: false, leave: false, back: false, pause: false, reset: false };
  /** Wählt immer, was `pick` nennt. */
  const make = () => {
    const seen: string[] = [];
    const game = {
      pick: null as string | null,
      audio: { held: false, hold(on: boolean) { game.audio.held = on; }, play() {} },
      pads: { stand: 'menu', update() {} },
      panel: { show: (kind: string, html = '', options: readonly Option[] = []) => { seen.push(kind === 'count' ? html : [kind, ...options.map((o) => o.id)].join(' ')); }, hide: () => { seen.push('zu'); }, update: () => game.pick },
    };
    return { seen, game, pause: new Pause(game as never) };
  };

  it('zählt herunter, bevor es weitergeht, und Esc hält dabei wieder an', () => {
    const { seen, game, pause } = make();
    pause.open('Race, Medium', 'Leave race', true);
    expect([pause.on, game.audio.held, seen]).toEqual([true, true, ['pause resume restart leave']]);
    game.pick = 'resume';
    expect(pause.update(0.1, none)).toBeNull();
    expect([game.audio.held, game.pads.stand]).toEqual([false, 'run']);
    pause.update(0.5, none);
    expect(seen.slice(1)).toEqual(['<b>3</b>', '<b>2</b>']);
    pause.update(0.1, { ...none, leave: true });
    expect([seen.at(-1), game.audio.held]).toEqual(['pause resume restart leave', true]);
    pause.update(0.1, none);
    for (let i = 0; i < 4; i++) pause.update(0.4, none);
    expect([pause.on, seen.at(-1)]).toEqual([false, 'zu']);
  });

  it('vor Grün geht es ohne Zählen weiter, Neustart sofort, beim Verlassen bleibt es still, bis die Blende zu ist', () => {
    for (const [pick, rolling, answer] of [['resume', false, null], ['restart', true, 'restart'], ['leave', true, 'leave']] as const) {
      const { game, pause } = make();
      pause.open('', '', rolling);
      game.pick = pick;
      expect(pause.update(0.1, none)).toBe(answer);
      const stays = answer === 'leave';
      expect([pause.on, game.audio.held]).toEqual([stays, stays]);
      pause.close();
      expect([pause.on, game.audio.held]).toEqual([false, false]);
    }
    const { pause } = make();
    pause.open('', '', true);
    expect(pause.update(0.1, { ...none, reset: true })).toBe('restart');
  });
});
