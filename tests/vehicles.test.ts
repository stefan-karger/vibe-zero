import { describe, expect, it } from 'vitest';
import { DRIVERS, garage } from '../src/game/drivers';
import { ratings, VEHICLES } from '../src/vehicles';
import { ALL_WORLDS } from '../src/worlds';

const LIMIT = 15; // Grad, Farbton

describe('Gleiter', () => {
  it('sind eindeutig benannt, nummeriert und gefärbt', () => {
    for (const key of ['id', 'name', 'trait', 'number', 'color'] as const) expect(new Set(VEHICLES.map((v) => v[key])).size, key).toBe(VEHICLES.length);
  });

  it('heißen nicht wie ein Fahrer oder eine Strecke', () => {
    const taken = [...DRIVERS.map((d) => d.name), ...ALL_WORLDS.map((w) => w.layout.name)];
    for (const { name } of VEHICLES) expect(taken).not.toContain(name);
  });

  it('haben jeder eine eigene Stärke, keiner ist überall der beste oder schlechteste', () => {
    const all = VEHICLES.map((v) => ratings(v.handling).map(([, share]) => share));
    for (const rates of all) {
      for (const share of rates) { expect(share).toBeGreaterThan(0.05); expect(share).toBeLessThan(1); }
      const places = rates.map((share, k) => all.filter((other) => other[k]! > share).length);
      expect(Math.min(...places)).toBeLessThan(VEHICLES.length - 1);
      expect(Math.max(...places)).toBeGreaterThan(0);
    }
    const best = ratings(VEHICLES[0].handling).map((_, k) => all.findIndex((rates) => rates[k] === Math.max(...all.map((r) => r[k]!))));
    expect(new Set(best).size).toBeGreaterThanOrEqual(3);
  });

  it('liegen in der Summe der Balken nah beieinander', () => {
    const sums = VEHICLES.map((v) => ratings(v.handling).reduce((sum, [, share]) => sum + share, 0));
    expect(Math.max(...sums) - Math.min(...sums)).toBeLessThan(0.9);
  });

  it('sind auf der Karte am Farbton zu unterscheiden', () => {
    const hue = (hex: string): number => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
      const max = Math.max(r, g, b); const d = max - Math.min(r, g, b);
      return 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
    };
    const hues = VEHICLES.map((v) => hue(v.color));
    hues.forEach((a, i) => hues.slice(i + 1).forEach((b) => { const d = Math.abs(a - b); expect(Math.min(d, 360 - d)).toBeGreaterThan(LIMIT); }));
  });
});

describe('Garage der Gegner', () => {
  it('mischt alle Gleiter, keiner überwiegt', () => {
    const field = garage(19);
    for (const v of VEHICLES) { const n = field.filter((g) => g === v).length; expect(n).toBeGreaterThanOrEqual(4); expect(n).toBeLessThanOrEqual(6); }
  });

  it('gibt dem Fahrstil den passenden Gleiter', () => {
    // Drängler brauchen den dicken Schild, Wilde fangen ihre Fehler nur im wendigen ab, im Windschatten zählt das Tempo
    for (const [style, glider] of [['push', 'parallax'], ['wild', 'undertow'], ['tow', 'longshot']] as const) {
      const own = DRIVERS.filter((d) => d.style === style);
      expect(own.filter((d) => d.glider === glider).length / own.length, style).toBeGreaterThan(0.7);
    }
    const best = (k: number): string => VEHICLES.reduce((a, b) => (ratings(b.handling)[k]![1] > ratings(a.handling)[k]![1] ? b : a)).id;
    expect([0, 2, 3].map(best)).toEqual(['longshot', 'undertow', 'parallax']);
  });

  it('kennt jeden Gleiter, den ein Fahrer nennt', () => {
    for (const d of DRIVERS) expect(VEHICLES.map((v) => v.id), d.name).toContain(d.glider);
  });
});
