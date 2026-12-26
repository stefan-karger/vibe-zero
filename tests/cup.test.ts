import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadCup, loadTrophies, saveCup, saveTrophy } from '../src/app/storage';
import { CUP, POINTS, readCup, standings, YOU, type CupRun } from '../src/game/cup';
import { DRIVERS } from '../src/game/drivers';

/** Ein Rennen, in dem die Genannten auf diesen Plätzen landen, alle anderen füllen die Lücken. */
const race = (at: Record<number, number>): number[] => {
  const order: number[] = [];
  for (const [who, place] of Object.entries(at)) order[place - 1] = Number(who);
  const rest = [...DRIVERS.keys(), YOU].filter((who) => !(who in at));
  return Array.from({ length: DRIVERS.length + 1 }, (_, i) => order[i] ?? rest.shift()!);
};

describe('Punkte im Cup', () => {
  it('jeder Platz zählt weniger als der davor, auch der letzte noch etwas', () => {
    expect(POINTS).toHaveLength(DRIVERS.length + 1);
    for (let i = 1; i < POINTS.length; i++) expect(POINTS[i]).toBeLessThan(POINTS[i - 1]!);
    expect(POINTS.at(-1)).toBe(1);
  });

  it('zwei zweite Plätze sind so viel wert wie ein erster und ein dritter', () => {
    expect(2 * POINTS[1]!).toBe(POINTS[0]! + POINTS[2]!);
    expect(2 * POINTS[2]!).toBe(POINTS[1]! + POINTS[3]!);
  });

  it('der Cup besteht aus vier verschiedenen Strecken', () => {
    expect(new Set(CUP.tracks.map((w) => w.id)).size).toBe(4);
  });
});

describe('Zwischenstand', () => {
  it('nach dem ersten Rennen gilt dessen Reihenfolge, niemand ist auf- oder abgestiegen', () => {
    const table = standings([race({ [YOU]: 5, 0: 1 })]);
    expect(table).toHaveLength(20);
    expect(table[0]).toEqual({ who: 0, place: 1, points: 30, best: 1, gained: 30, climbed: 0 });
    expect(table[4]).toEqual({ who: YOU, place: 5, points: 16, best: 5, gained: 16, climbed: 0 });
  });

  it('zählt zusammen und nennt, was das letzte Rennen brachte und wie weit es nach vorn ging', () => {
    const table = standings([race({ 0: 1, 3: 2, 2: 3, 10: 4, [YOU]: 5 }), race({ [YOU]: 1, 0: 2, 3: 4 })]);
    expect(table[0]).toMatchObject({ who: 0, points: 56, gained: 26, climbed: 0 });
    expect(table[1]).toMatchObject({ who: YOU, points: 46, gained: 30, climbed: 3 });
    expect(table[2]).toMatchObject({ who: 3, points: 44, climbed: -1 });
  });

  it('bei gleichen Punkten entscheidet das bessere einzelne Rennen, dann das letzte', () => {
    // 52 Punkte: zweimal Zweiter gegen Erster und Dritter
    const table = standings([race({ [YOU]: 2, 4: 1, 9: 20 }), race({ [YOU]: 2, 4: 3, 9: 1 })]);
    expect(table.slice(0, 2).map((s) => [s.who, s.points])).toEqual([[4, 52], [YOU, 52]]);
    const swapped = standings([race({ [YOU]: 1, 4: 3 }), race({ [YOU]: 3, 4: 1 })]);
    expect(swapped.slice(0, 2).map((s) => s.who)).toEqual([4, YOU]);
  });
});

describe('Angefangener Cup', () => {
  const run: CupRun = { level: 'hard', glider: 'longshot', races: [race({ [YOU]: 3 }), race({ [YOU]: 1 })] };
  const kept = new Map<string, string>();
  const memory = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
  afterEach(() => { vi.unstubAllGlobals(); kept.clear(); });

  it('übersteht das Neuladen und ist nach dem Löschen weg', () => {
    vi.stubGlobal('localStorage', memory);
    expect(readCup(loadCup())).toBeNull();
    saveCup(run);
    expect(readCup(loadCup())).toEqual(run);
    saveCup(null);
    expect(readCup(loadCup())).toBeNull();
  });

  it('nimmt nichts Kaputtes an', () => {
    const broken: unknown[] = [
      { ...run, level: 'insane' }, { ...run, races: [] }, { ...run, glider: 7 }, { ...run, races: [run.races[0], [YOU, 1]] },
      { ...run, races: [race({}).filter((who) => who !== YOU)] }, { ...run, races: Array(4).fill(run.races[0]) }, 'x', null,
    ];
    for (const b of broken) expect(readCup(JSON.stringify(b))).toBeNull();
    expect(readCup('{')).toBeNull();
  });

  it('merkt sich je Klasse nur den besten Platz', () => {
    vi.stubGlobal('localStorage', memory);
    saveTrophy('easy', 3); saveTrophy('easy', 1); saveTrophy('easy', 2); saveTrophy('hard', 7);
    expect(loadTrophies()).toEqual({ easy: 1, hard: 7 });
    kept.set('vibe-zero.trophies.v1', '{"easy":"gold","hard":0,"medium":2}');
    expect(loadTrophies()).toEqual({ medium: 2 });
  });
});
