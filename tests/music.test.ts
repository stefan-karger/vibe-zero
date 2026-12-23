import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Music } from '../src/game/music';
import { Speaker } from '../src/game/speaker';

const SONG = { url: 'stueck.mp3', from: 10, to: 30 };
const settled = (): Promise<void> => new Promise((done) => setTimeout(done));
/** Eine Eingabe öffnet den Ton, dann geht es los. */
function begin(speaker = new Speaker()): Speaker {
  const music = new Music(SONG, speaker);
  speaker.free();
  music.start();
  return speaker;
}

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

describe('Musik und Lautsprecher', () => {
  let b: ReturnType<typeof browser>;
  beforeEach(() => { b = browser(); });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('öffnet den Ton schon bei der ersten Eingabe, aber nicht, solange sie aus ist', async () => {
    const speaker = new Speaker();
    speaker.toggle();
    window.dispatchEvent(new Event('pointerup'));
    expect(b.contexts).toHaveLength(0);
    speaker.toggle();
    expect(b.contexts).toHaveLength(1);
  });

  it('achtet nicht auf die Tastenwiederholung', async () => {
    begin();
    await settled();
    const resume = vi.spyOn(b.contexts[0]!, 'resume');
    b.contexts[0]!.state = 'suspended'; // wie nach einem Anruf
    window.dispatchEvent(Object.assign(new Event('keydown'), { repeat: true }));
    expect(resume).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('keydown'));
    window.dispatchEvent(new Event('keydown')); // läuft schon wieder
    expect(resume).toHaveBeenCalledTimes(1);
  });

  it('öffnet den Ton nicht, wenn die erste Taste M ist', () => {
    const speaker = new Speaker();
    window.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyM' }));
    speaker.toggle();
    window.dispatchEvent(new Event('keydown'));
    expect(b.contexts).toHaveLength(0);
    expect(speaker.live).toBe(false);
  });

  it('sagt, ob etwas herauskommt: gleich nach dem Öffnen ja, ausgeschaltet nie, ohne Freigabe nur kurz', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
    const speaker = new Speaker();
    expect(speaker.live).toBe(false);
    speaker.free();
    b.contexts[0]!.state = 'suspended'; // der Browser lässt sich Zeit
    expect(speaker.live).toBe(true);
    speaker.toggle();
    expect(speaker.live).toBe(false);
    speaker.toggle();
    b.contexts[0]!.state = 'suspended';
    expect(speaker.live).toBe(true);
    now.mockReturnValue(1600);
    expect(speaker.live).toBe(false);
    b.contexts[0]!.state = 'running';
    expect(speaker.live).toBe(true);
    b.doc.hidden = true;
    expect(speaker.live).toBe(false);
  });

  it('holt die Musik nach, wenn der Ton erst nach dem Start aufgeht, und auch, wenn er schon offen war', async () => {
    const first = new Speaker();
    new Music(SONG, first).start();
    await settled();
    expect(b.fetches).toHaveLength(0);
    window.dispatchEvent(new Event('pointerup'));
    await settled();
    expect(b.fetches).toHaveLength(1);
    const second = new Speaker();
    const music = new Music(SONG, second);
    second.free();
    music.start();
    await settled();
    expect(b.fetches).toHaveLength(2);
  });

  it('lädt erst mit dem Start und nur einmal, dann läuft sie in der Schleife', async () => {
    const music = new Music(SONG, new Speaker());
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
    const speaker = begin();
    await settled();
    speaker.toggle();
    expect(b.contexts[0]!.state).toBe('suspended');
    const later = new Speaker();
    expect(later.muted).toBe(true);
    begin(later);
    await settled();
    expect(b.fetches).toHaveLength(1);
    later.toggle();
    await settled();
    expect(b.contexts[1]!.state).toBe('running');
  });

  it('bleibt still, wenn sie beim Laden ausgeschaltet wird', async () => {
    const speaker = begin();
    speaker.toggle();
    await settled();
    expect(b.contexts[0]!.state).toBe('suspended');
  });

  it('meldet sich nur, solange er an ist, und immer mit derselben Ausgabe', () => {
    const speaker = new Speaker(); const seen: unknown[] = [];
    speaker.listen((context) => seen.push(context));
    window.dispatchEvent(new Event('keydown'));
    window.dispatchEvent(new Event('keydown'));
    expect(seen).toEqual([b.contexts[0], b.contexts[0]]);
    speaker.toggle();
    window.dispatchEvent(new Event('keydown'));
    expect(seen).toHaveLength(2);
  });

  it('schweigt, solange der Tab verdeckt ist', async () => {
    begin();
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
    begin();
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
