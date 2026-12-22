import { describe, expect, it } from 'vitest';
import { LEVELS, QualityGovernor } from '../src/render/quality';

const feed = (q: QualityGovernor, ms: number, frames: number) => {
  let changes = 0;
  for (let i = 0; i < frames; i++) if (q.push(ms)) changes++;
  return changes;
};

describe('Qualitätsregler', () => {
  it('bleibt bei 60 fps auf der Stufe', () => {
    const q = new QualityGovernor(1);
    feed(q, 16.7, 5000);
    expect(q.level).toBe(1);
  });

  it('geht bis zur untersten Stufe, solange das hilft', () => {
    const q = new QualityGovernor(1);
    for (let i = 0; i < 2000; i++) q.push(20 + 40 * q.current.scale);
    expect(q.level).toBe(LEVELS.length - 1);
  });

  it('kehrt zur Ausgangsstufe zurück, wenn der Bildschirm das Limit ist', () => {
    const q = new QualityGovernor(1);
    expect(feed(q, 31.2, 5000)).toBeLessThanOrEqual(LEVELS.length);
    expect(q.level).toBe(1);
  });

  it('pendelt nicht: ein gescheiterter Versuch nach oben wird nicht wiederholt', () => {
    const q = new QualityGovernor(1);
    let changes = 0;
    for (let i = 0; i < 20000; i++) if (q.push(q.level <= 2 ? 25 : 16.7)) changes++;
    expect(q.level).toBe(3);
    expect(changes).toBeLessThanOrEqual(5);
  });

  it('richtet sich nach dem Bildtakt: 31 ms sind auf einem 32-Hz-Bildschirm in Ordnung', () => {
    const q = new QualityGovernor(1, 31.2);
    expect(feed(q, 31.2, 5000)).toBe(0);
    feed(q, 62.4, 90);
    expect(q.level).toBeGreaterThan(1);
  });

  it('ignoriert Tabwechsel', () => {
    const q = new QualityGovernor(1);
    expect(feed(q, 900, 500)).toBe(0);
  });
});
