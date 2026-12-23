import { describe, expect, it } from 'vitest';
import { EnergyAlarm } from '../src/game/alarm';

const DT = 1 / 120;

describe('Energie-Warnung', () => {
  it('steigt bei 25 und 10 Prozent und meldet jede Stufe einmal', () => {
    const a = new EnergyAlarm();
    const raised: number[] = [];
    for (let share = 1; share > 0; share -= 0.001) {
      a.update(share, false, DT);
      if (a.raised) raised.push(a.level, Math.round(share * 100));
    }
    expect(raised).toEqual([1, 25, 2, 10]);
  });

  it('flackert nicht an der Schwelle', () => {
    const a = new EnergyAlarm();
    let changes = 0;
    let last = 0;
    for (let i = 0; i < 400; i++) {
      a.update(0.25 + 0.02 * Math.sin(i), false, DT);
      if (a.level !== last) changes++;
      last = a.level;
    }
    expect(changes).toBe(1);
  });

  it('schweigt beim Laden sofort und ist bei leerer Energie aus', () => {
    const a = new EnergyAlarm();
    a.update(0.05, false, DT);
    expect(a.level).toBe(2);
    a.update(0.06, true, DT);
    expect([a.level, a.pulse]).toEqual([0, 0]);
    a.update(0.05, false, DT);
    a.update(0, false, DT);
    expect(a.level).toBe(0);
  });

  it('pulsiert weich und höchstens 2,2-mal je Sekunde', () => {
    const a = new EnergyAlarm();
    let peaks = 0;
    let steepest = 0;
    let [x, y] = [0, 0];
    a.update(0.05, false, DT);
    for (let i = 0; i < 1200; i++) {
      a.update(0.05, false, DT);
      if (y > x && y > a.pulse) peaks++;
      if (i > 1) steepest = Math.max(steepest, Math.abs(a.pulse - y));
      [x, y] = [y, a.pulse];
    }
    expect(peaks / 10).toBeGreaterThan(1.9);
    expect(peaks / 10).toBeLessThanOrEqual(2.2);
    expect(steepest).toBeLessThan(0.06);
  });
});
