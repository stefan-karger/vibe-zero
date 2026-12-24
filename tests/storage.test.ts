import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadBest, loadChoice, loadMuted, loadTrack, markReload, saveBest, saveChoice, saveMuted, saveTrack } from '../src/app/storage';

const KEY = 'vibe-zero.best.saltglass-barrage.v1';
const memory = (start: Record<string, string> = {}): Pick<Storage, 'getItem' | 'setItem'> => {
  const kept = new Map(Object.entries(start));
  return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) };
};

describe('Gemerktes', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('kennt am Anfang nichts und merkt sich dann alles', () => {
    vi.stubGlobal('localStorage', memory());
    expect([loadTrack(), loadBest(KEY), loadChoice(), loadMuted()]).toEqual([null, 0, null, false]);
    saveTrack('mirage'); saveBest(KEY, 41.5); saveChoice('hard'); saveMuted(true);
    expect([loadTrack(), loadBest(KEY), loadChoice(), loadMuted()]).toEqual(['mirage', 41.5, 'hard', true]);
    saveMuted(false);
    expect(loadMuted()).toBe(false);
  });

  it('findet eine Bestzeit unter dem alten Namen des Spiels, bis eine neue da ist', () => {
    vi.stubGlobal('localStorage', memory({ 'keelburn.best.saltglass-barrage.v1': '43.2' }));
    expect(loadBest(KEY)).toBe(43.2);
    expect(loadBest('vibe-zero.best.mirage-meridian.v1')).toBe(0);
    saveBest(KEY, 42);
    expect(loadBest(KEY)).toBe(42);
  });

  it('kommt ohne Speicher aus und lädt die Seite dann nicht im Kreis neu', () => {
    const closed = { getItem() { throw new Error('gesperrt'); }, setItem() { throw new Error('gesperrt'); } };
    vi.stubGlobal('localStorage', closed); vi.stubGlobal('sessionStorage', closed);
    saveBest(KEY, 40); saveTrack('mirage');
    expect([loadTrack(), loadBest(KEY), loadChoice(), loadMuted()]).toEqual([null, 0, null, false]);
    expect(Date.now() - markReload()).toBeLessThan(1000);
  });

  it('weiß, wann die Seite zuletzt von selbst neu geladen hat', () => {
    vi.stubGlobal('sessionStorage', memory());
    expect(markReload()).toBe(0);
    expect(Date.now() - markReload()).toBeLessThan(1000);
  });
});
