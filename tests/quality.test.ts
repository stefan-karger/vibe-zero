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

  it('geht bei Ruckeln bis zur untersten Stufe und nicht weiter', () => {
    const q = new QualityGovernor(1);
    feed(q, 60, 2000);
    expect(q.level).toBe(LEVELS.length - 1);
  });

  it('pendelt nicht: ein gescheiterter Versuch nach oben wird nicht wiederholt', () => {
    const q = new QualityGovernor(1);
    let changes = 0;
    for (let i = 0; i < 20000; i++) if (q.push(q.level <= 2 ? 25 : 16.7)) changes++;
    expect(q.level).toBe(3);
    expect(changes).toBeLessThanOrEqual(5);
  });

  it('ignoriert Tabwechsel', () => {
    const q = new QualityGovernor(1);
    expect(feed(q, 900, 500)).toBe(0);
  });
});
