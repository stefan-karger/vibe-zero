import { describe, expect, it } from 'vitest';
import { fullRatio, lastLevel, LEVELS, pickLevel, QualityGovernor } from '../src/render/quality';

const feed = (q: QualityGovernor, ms: number, frames: number) => {
  let changes = 0;
  for (let i = 0; i < frames; i++) if (q.push(ms)) changes++;
  return changes;
};

describe('Qualitätsregler', () => {
  it('bleibt bei 60 fps auf der Stufe', () => {
    const q = new QualityGovernor(1);
    q.settle();
    feed(q, 16.7, 5000);
    expect(q.level).toBe(1);
  });

  it('kommt nach einer Durststrecke wieder bis auf die Ausgangsstufe, auch auf die feinste', () => {
    const q = new QualityGovernor(0);
    q.settle();
    feed(q, 33, 45);
    expect(q.level).toBeGreaterThan(0);
    feed(q, 16.7, 20000);
    expect(q.level).toBe(0);
  });

  it('findet von ganz oben schnell nach unten', () => {
    const q = new QualityGovernor(0);
    let frames = 0;
    // 40 ms bei voller Auflösung, der Bildschirm rundet auf ganze Takte auf
    for (; frames < 2000; frames++) q.push(Math.ceil((40 * q.current.scale ** 2) / 16.7) * 16.7);
    expect(q.current.scale).toBeGreaterThan(0.44);
    expect(40 * q.current.scale ** 2).toBeLessThan(16.7);
  });

  it('geht nie unter die gröbste Stufe des Bildschirms', () => {
    const q = new QualityGovernor(1);
    q.last = lastLevel(1080);
    for (let i = 0; i < 4000; i++) q.push(20 + 40 * q.current.scale);
    expect(q.current.scale).toBe(0.5);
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
    q.settle();
    expect(feed(q, 31.2, 5000)).toBe(0);
    feed(q, 62.4, 90);
    expect(q.level).toBeGreaterThan(1);
  });

  it('ignoriert Tabwechsel', () => {
    const q = new QualityGovernor(1);
    expect(feed(q, 900, 500)).toBe(0);
  });
});

describe('Auflösung', () => {
  it('nutzt 4K bei jeder Skalierung ganz aus, mehr aber nicht', () => {
    for (const d of [1, 1.5, 2, 2.5]) expect((3840 / d) * fullRatio(3840 / d, 2160 / d, d)).toBeCloseTo(3840, 3);
    expect(1920 * fullRatio(1920, 1080, 1)).toBe(1920);
    expect(5120 * fullRatio(5120, 2880, 1)).toBeCloseTo(3840, 0);
  });

  const last = lastLevel(2160);
  const cost = (fixed: number, full: number) => (i: number) => fixed + full * LEVELS[i]!.scale ** 2;

  it('starke Grafik rechnet in voller Auflösung', () => {
    expect(pickLevel(cost(0.5, 4), 16.7, last)).toBe(0);
  });

  it('schwache Grafik füllt das Budget, ohne es zu sprengen, und misst nie in voller Auflösung', () => {
    const seen: number[] = [];
    const of = cost(1.5, 26);
    const level = pickLevel((i) => { seen.push(i); return of(i); }, 16.7, last);
    expect(of(level)).toBeLessThan(10.4);
    expect(of(level - 1)).toBeGreaterThan(9.5);
    expect(Math.min(...seen)).toBeGreaterThan(3);
    expect(seen.length).toBeLessThanOrEqual(5);
  });

  it('reicht selbst die gröbste Stufe nicht, bleibt es bei ihr', () => {
    expect(pickLevel(cost(12, 40), 16.7, last)).toBe(last);
  });
});
