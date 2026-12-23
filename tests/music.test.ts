import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Music } from '../src/game/music';

const SONG = { url: 'stueck.mp3', from: 10, to: 30 };
const settled = (): Promise<void> => new Promise((done) => setTimeout(done));

/** Gerade so viel Browser, wie die Musik anfasst. */
function browser(): { fetches: string[]; contexts: FakeContext[]; doc: EventTarget & { hidden: boolean }; store: Map<string, string>; online: { value: boolean } } {
  const fetches: string[] = [];
  const contexts: FakeContext[] = [];
  const store = new Map<string, string>();
  const online = { value: true };
  const doc = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', doc);
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  vi.stubGlobal('fetch', async (url: string) => {
    fetches.push(url);
    if (!online.value) throw new TypeError('offline');
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) };
  });
  vi.stubGlobal('AudioContext', class extends FakeContext { constructor() { super(); contexts.push(this); } });
  return { fetches, contexts, doc, store, online };
}

class FakeContext {
  state = 'running';
  destination = {};
  source = { buffer: null as unknown, loop: false, loopStart: 0, loopEnd: 0, started: 0, connect: (node: unknown) => node, start() { this.started++; } };
  createBufferSource(): unknown { return this.source; }
  createGain(): unknown { return { gain: { value: 1 }, connect: () => {} }; }
  async decodeAudioData(): Promise<unknown> { return {}; }
  async resume(): Promise<void> { this.state = 'running'; }
  async suspend(): Promise<void> { this.state = 'suspended'; }
}

describe('Musik', () => {
  let b: ReturnType<typeof browser>;
  beforeEach(() => { b = browser(); });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('öffnet den Ton schon bei der ersten Eingabe, aber nicht, solange sie aus ist', async () => {
    const music = new Music(SONG);
    music.toggle();
    window.dispatchEvent(new Event('pointerup'));
    expect(b.contexts).toHaveLength(0);
    music.toggle();
    expect(b.contexts).toHaveLength(1);
  });

  it('achtet nicht auf die Tastenwiederholung', async () => {
    new Music(SONG).start();
    await settled();
    const resume = vi.spyOn(b.contexts[0]!, 'resume');
    window.dispatchEvent(Object.assign(new Event('keydown'), { repeat: true }));
    expect(resume).not.toHaveBeenCalled();
  });

  it('lädt erst mit dem Start und nur einmal, dann läuft sie in der Schleife', async () => {
    const music = new Music(SONG);
    window.dispatchEvent(new Event('keydown'));
    await settled();
    expect(b.fetches).toEqual([]);
    music.start();
    music.start();
    await settled();
    expect(b.fetches).toEqual(['stueck.mp3']);
    expect(b.contexts).toHaveLength(1);
    expect(b.contexts[0]!.source).toMatchObject({ loop: true, loopStart: 10, loopEnd: 30, started: 1 });
    expect(b.contexts[0]!.state).toBe('running');
  });

  it('merkt sich „aus“ und lädt dann gar nicht erst', async () => {
    const music = new Music(SONG);
    music.start();
    await settled();
    music.toggle();
    expect(b.contexts[0]!.state).toBe('suspended');
    const later = new Music(SONG);
    expect(later.muted).toBe(true);
    later.start();
    await settled();
    expect(b.fetches).toHaveLength(1);
    later.toggle();
    await settled();
    expect(b.contexts[1]!.state).toBe('running');
  });

  it('bleibt still, wenn sie beim Laden ausgeschaltet wird', async () => {
    const music = new Music(SONG);
    music.start();
    music.toggle();
    await settled();
    expect(b.contexts[0]!.state).toBe('suspended');
  });

  it('schweigt, solange der Tab verdeckt ist', async () => {
    new Music(SONG).start();
    await settled();
    b.doc.hidden = true;
    b.doc.dispatchEvent(new Event('visibilitychange'));
    expect(b.contexts[0]!.state).toBe('suspended');
    b.doc.hidden = false;
    b.doc.dispatchEvent(new Event('visibilitychange'));
    expect(b.contexts[0]!.state).toBe('running');
  });

  it('versucht es nach einem Netzfehler wieder, aber nicht pausenlos', async () => {
    b.online.value = false;
    new Music(SONG).start();
    await settled();
    expect(b.contexts[0]!.source.started).toBe(0);
    b.online.value = true;
    // Nicht bei jedem Tastendruck, erst nach einer Pause
    window.dispatchEvent(new Event('keydown'));
    await settled();
    expect(b.fetches).toHaveLength(1);
    vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 6000);
    window.dispatchEvent(new Event('keydown'));
    await settled();
    expect(b.contexts).toHaveLength(1);
    expect(b.contexts[0]!.source.started).toBe(1);
  });
});
