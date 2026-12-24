import { Texture } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { baked, reloadTextures, texturesReady } from '../src/vehicles/shared/hull';

/** Ein ausgepacktes Bild, das mitzählt, ob es wieder geschlossen wurde. */
class Bitmap { closed = false; close(): void { this.closed = true; } }

/** Stellt Leitung und Auspacken nach. `arrive` lässt alle ausstehenden Bilder ankommen. */
function network(): { made: Bitmap[]; arrive: () => Promise<unknown> } {
  const made: Bitmap[] = []; let waiting: (() => void)[] = [];
  vi.stubGlobal('ImageBitmap', Bitmap);
  vi.stubGlobal('fetch', () => new Promise((done) => { waiting.push(() => done({ ok: true, blob: () => Promise.resolve({}) })); }));
  vi.stubGlobal('createImageBitmap', () => { const b = new Bitmap(); made.push(b); return Promise.resolve(b); });
  return { made, arrive: () => { const all = waiting; waiting = []; const done = texturesReady(); for (const go of all) go(); return done; } };
}

describe('Bilder der Gleiter', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('tauscht das fertige Bild ins Uniform', async () => {
    const { made, arrive } = network(); const rest = new Texture(); const slot = baked('a.webp', rest);
    expect(slot.value).toBe(rest);
    await arrive();
    expect(slot.value.image).toBe(made[0]); expect(made[0]!.closed).toBe(false);
    slot.dispose();
    expect(made[0]!.closed).toBe(true);
  });

  it('wirft weg, was erst nach dem Freigeben ankommt, und lädt es nie wieder', async () => {
    const { made, arrive } = network(); const rest = new Texture(); const slot = baked('a.webp', rest);
    slot.dispose();
    await arrive();
    expect(slot.value).toBe(rest); expect(made.map((b) => b.closed)).toEqual([true]);
    reloadTextures(); await arrive();
    expect(made).toHaveLength(1);
  });

  it('holt nach einem Verlust der Grafikkarte alles neu, auch wenn das erste Bild noch unterwegs war', async () => {
    const { made, arrive } = network(); const slot = baked('a.webp', new Texture());
    reloadTextures(); await arrive();
    expect(made).toHaveLength(2); expect(made.filter((b) => !b.closed)).toEqual([slot.value.image]);
    slot.dispose();
  });
});
