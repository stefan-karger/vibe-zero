import { WORLDS, type World } from '../worlds';
import { LEVELS, type LevelName } from './drivers';

/**
 * Punkte für Platz 1 bis 20. Zwei zweite Plätze zählen genau so viel wie ein erster und ein dritter, zwei dritte so viel wie
 * ein zweiter und ein vierter: Ein schwaches Rennen lässt sich aufholen, und ein Sieg bleibt das Beste.
 */
export const POINTS: readonly number[] = [30, 26, 22, 18, 16, ...Array.from({ length: 15 }, (_, i) => 15 - i)];

/** Vier Strecken in fester Folge. */
export const CUP: { readonly name: string; readonly tracks: readonly World[] } = { name: 'Arclight Cup', tracks: WORLDS };

/** Der Spieler in den Ergebnissen. Die anderen stehen dort mit ihrer Nummer aus DRIVERS. */
export const YOU = -1;

/** Ein angefangener Cup. Klasse und Gleiter gelten bis zum Schluss. */
export interface CupRun {
  readonly level: LevelName;
  readonly glider: string;
  /** Je gefahrenem Rennen alle Fahrer in der Reihenfolge ihrer Plätze. */
  readonly races: readonly (readonly number[])[];
}

export interface Standing {
  who: number;
  /** Ab 1. */
  place: number;
  points: number;
  /** Bester einzelner Platz, ab 1. Er entscheidet bei gleichen Punkten, danach das letzte Rennen. */
  best: number;
  /** Punkte aus dem letzten Rennen. */
  gained: number;
  /** So viele Plätze ging es durch das letzte Rennen nach vorn. Nach dem ersten Rennen gibt es noch nichts zu vergleichen. */
  climbed: number;
}

/** Plätze nach Punkten. Bei Gleichstand zählt das beste einzelne Rennen, dann das letzte. */
export function standings(races: CupRun['races']): Standing[] {
  const table = rank(races);
  const before = races.length > 1 ? rank(races.slice(0, -1)) : table;
  const gained = new Map(races.at(-1)?.map((who, i) => [who, POINTS[i] ?? 0]));
  return table.map(({ who, points, best }, i) => ({ who, points, best, place: i + 1, gained: gained.get(who) ?? 0, climbed: before.findIndex((b) => b.who === who) - i }));
}

function rank(races: CupRun['races']): { who: number; points: number; best: number }[] {
  const places = (who: number): number[] => races.map((r) => r.indexOf(who));
  return (races[0] ?? [])
    .map((who) => {
      const at = places(who);
      return { who, best: Math.min(...at) + 1, last: at.at(-1)!, points: at.reduce((sum, i) => sum + (POINTS[i] ?? 0), 0) };
    })
    .sort((a, b) => b.points - a.points || a.best - b.best || a.last - b.last);
}

/** Liest einen gespeicherten Cup. Null, wenn keiner angefangen ist oder er nicht mehr passt. */
export function readCup(text: string | null): CupRun | null {
  try {
    const { level, glider, races } = JSON.parse(text ?? '') as CupRun;
    if (!(level in LEVELS) || typeof glider !== 'string' || !Array.isArray(races) || !races.length || races.length >= CUP.tracks.length) return null;
    const field = [...races[0]!].sort().join();
    const whole = races.every((r) => Array.isArray(r) && r.includes(YOU) && new Set(r).size === r.length && [...r].sort().join() === field);
    return whole ? { level, glider, races } : null;
  } catch {
    return null;
  }
}
