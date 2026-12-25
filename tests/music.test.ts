import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Music } from '../src/audio/music';
import type { Song } from '../src/audio/songs';
import { Speaker } from '../src/audio/speaker';

const song = (name: string, from: number): Song => ({ title: name, url: `${name}.mp3`, from, to: from + 20, volume: 0.6 });
const SONG = song('stueck', 10);
const OTHER = song('anderes', 50);
const settled = (): Promise<void> => new Promise((done) => setTimeout(done));
function make(speaker: Speaker, lean = false): Music {
  const music = new Music(speaker, lean);
  music.choose([SONG]);
  return music;
}
/** Eine Eingabe öffnet den Ton, dann geht es los. */
function begin(speaker = new Speaker()): Speaker {
  const music = make(speaker);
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

interface FakeGain {
  value: number; to: number | null;
  /** Wohin er wann gleiten soll. */
  readonly targets: { to: number; at: number }[];
  setValueAtTime(value: number): void; linearRampToValueAtTime(to: number): void; setTargetAtTime(to: number, at: number): void; cancelScheduledValues(at: number): void;
}
interface FakeNode { context: FakeContext; gain: FakeGain; next: FakeNode | null; connect(node: FakeNode): FakeNode; disconnect(): void }
interface FakeSource extends FakeNode { loop: boolean; loopStart: number; loopEnd: number; stopAt: number; readonly volume: FakeGain; readonly under: FakeGain; readonly exit: FakeGain; onended: (() => void) | null; start(): void; stop(at: number): void }
class FakeContext {
  state = 'running';
  destination = this.createGain();
  currentTime = 0;
  /** Alles, was je zu spielen begann, mit den drei Reglern dahinter. */
  readonly sources: FakeSource[] = [];
  createBufferSource(): unknown {
    const node = this.createGain();
    const source: FakeSource = Object.assign(node, {
      loop: false, loopStart: 0, loopEnd: 0, stopAt: Infinity, onended: null, volume: node.gain, under: node.gain, exit: node.gain,
      start: () => {
        const volume = source.next!; const under = volume.next!; const exit = under.next!;
        Object.assign(source, { volume: volume.gain, under: under.gain, exit: exit.gain });
        this.sources.push(source);
      },
      stop: (at: number) => { source.stopAt = at; },
    });
    return source;
  }
  createGain(): FakeNode {
    const gain: FakeGain = {
      value: 1, to: null, targets: [], setValueAtTime(value) { gain.value = value; }, linearRampToValueAtTime(to) { gain.to = to; },
      setTargetAtTime(to, at) { gain.targets.push({ to, at }); }, cancelScheduledValues() { gain.targets.length = 0; },
    };
    const node: FakeNode = { context: this, gain, next: null, connect: (to) => (node.next = to), disconnect: () => { node.next = null; } };
    return node;
  }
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
    make(first).start();
    await settled();
    expect(b.fetches).toHaveLength(0);
    window.dispatchEvent(new Event('pointerup'));
    await settled();
    expect(b.fetches).toHaveLength(1);
    const second = new Speaker();
    const music = make(second);
    second.free();
    music.start();
    await settled();
    expect(b.fetches).toHaveLength(2);
  });

  it('lädt erst mit dem Start und nur einmal, dann läuft sie in der Schleife', async () => {
    const music = make(new Speaker());
    window.dispatchEvent(new Event('keydown'));
    await settled();
    expect(b.fetches).toEqual([]);
    music.start();
    music.start();
    await settled();
    expect(b.fetches).toEqual(['stueck.mp3']);
    expect(b.contexts).toHaveLength(1);
    expect(b.contexts[0]!.sources).toHaveLength(1);
    expect(b.contexts[0]!.sources[0]).toMatchObject({ loop: true, loopStart: 10, loopEnd: 30, volume: { value: 0.6, to: null } });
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
    expect(b.contexts[0]!.sources).toHaveLength(0);
    b.online.value = true;
    // Nicht bei jedem Tastendruck, erst nach einer Pause
    window.dispatchEvent(new Event('keydown'));
    await settled();
    expect(b.fetches).toHaveLength(1);
    vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 6000);
    window.dispatchEvent(new Event('keydown'));
    await settled();
    expect(b.contexts).toHaveLength(1);
    expect(b.contexts[0]!.sources).toHaveLength(1);
  });

  /** Läuft schon mit SONG. */
  async function playing(lean = false): Promise<{ music: Music; sources: FakeSource[] }> {
    const speaker = new Speaker();
    const music = make(speaker, lean);
    speaker.free();
    music.start();
    await settled();
    return { music, sources: b.contexts[0]!.sources };
  }

  it('blendet auf einer anderen Strecke in deren Stück über', async () => {
    const { music, sources } = await playing();
    music.choose([OTHER]);
    expect(sources).toHaveLength(1); // bis das neue da ist, läuft das alte
    await settled();
    expect(b.fetches).toEqual(['stueck.mp3', 'anderes.mp3']);
    expect(sources[0]).toMatchObject({ stopAt: 2.5, volume: { value: 0.6, to: null }, exit: { value: 1, to: 0 } });
    expect(sources[1]).toMatchObject({ loopStart: 50, stopAt: Infinity, volume: { value: 0, to: 0.6 }, exit: { value: 1, to: null } });
    // Verklungen hängt es nicht mehr am Ausgang, sonst bliebe sein Speicher belegt
    expect(sources[0]!.next).not.toBeNull();
    sources[0]!.onended!();
    expect(sources[0]!.next).toBeNull();
  });

  it('geht mitten im Kommen wieder, ohne dass sich am Kommen etwas ändert', async () => {
    const { music, sources } = await playing();
    music.choose([OTHER]);
    await settled();
    music.choose([SONG]);
    await settled();
    expect(sources.map((s) => s.loopStart)).toEqual([10, 50, 10]);
    expect(sources[1]).toMatchObject({ stopAt: 2.5, volume: { value: 0, to: 0.6 }, exit: { value: 1, to: 0 } });
  });

  it('macht dem Ansager Platz, ohne dass sich an Kommen und Gehen etwas ändert', async () => {
    const quiet = make(new Speaker());
    expect(() => quiet.dip(0, 1)).not.toThrow(); // noch läuft nichts
    const { music, sources } = await playing();
    music.dip(1, 2);
    const { volume, under, exit } = sources[0]!;
    expect(under.targets).toEqual([{ to: 0.62, at: 1 }, { to: 1, at: 3 }]);
    music.dip(2, 0); // er bricht ab
    expect(under.targets).toEqual([{ to: 1, at: 2 }]);
    expect([volume, exit]).toMatchObject([{ value: 0.6, to: null, targets: [] }, { value: 1, to: null, targets: [] }]);
  });

  it('lässt dasselbe Stück einfach weiterlaufen und wechselt sich bei mehreren ab', async () => {
    const { music, sources } = await playing();
    music.choose([SONG]);
    await settled();
    expect(sources).toHaveLength(1);
    const here = [SONG, OTHER, song('drittes', 90)]; const there = [song('viertes', 130)];
    const heard: number[] = [];
    // Auch wenn dazwischen immer die andere Strecke dran ist
    for (const songs of [here, here, there, here, there, here, there, there]) {
      music.choose(songs);
      await settled();
      heard.push(sources.at(-1)!.loopStart);
    }
    expect(heard).toEqual([10, 50, 130, 90, 130, 10, 130, 130]);
  });

  it('vor dem Start wechselt nichts: Dann beginnt es mit dem ersten Stück der Strecke', async () => {
    const speaker = new Speaker();
    const music = make(speaker);
    speaker.free();
    music.choose([OTHER, SONG]);
    music.choose([OTHER, SONG]);
    music.start();
    await settled();
    expect(b.fetches).toEqual(['anderes.mp3']);
  });

  it('spielt am Ende das richtige, auch wenn schon beim Laden wieder gewechselt wird', async () => {
    const speaker = new Speaker();
    const music = make(speaker);
    speaker.free();
    music.start();
    music.choose([OTHER]);
    await settled();
    await settled();
    expect(b.contexts[0]!.sources.map((s) => s.loopStart)).toEqual([50]);
    expect(b.contexts[0]!.sources[0]).toMatchObject({ volume: { value: 0.6, to: null } });
  });

  it('entpackt bei knappem Speicher das neue erst, wenn das alte verklungen ist', async () => {
    const { music, sources } = await playing(true);
    const decode = vi.spyOn(b.contexts[0]!, 'decodeAudioData');
    music.choose([OTHER]);
    await settled();
    expect(sources[0]!.exit.to).toBe(0);
    expect(decode).not.toHaveBeenCalled();
    sources[0]!.onended!();
    await settled();
    expect(sources.map((s) => s.loopStart)).toEqual([10, 50]);
    expect(sources[1]).toMatchObject({ volume: { value: 0.6, to: null } });
  });

  it('entpackt auch dann nur das richtige, wenn beim Verklingen wieder gewechselt wird', async () => {
    const { music, sources } = await playing(true);
    const decode = vi.spyOn(b.contexts[0]!, 'decodeAudioData');
    music.choose([OTHER]);
    await settled();
    music.choose([SONG]);
    sources[0]!.onended!();
    await settled();
    await settled();
    expect(decode).toHaveBeenCalledTimes(1);
    expect(sources.map((s) => s.loopStart)).toEqual([10, 10]);
  });

  it('entpackt nichts, was schon nicht mehr an der Reihe ist', async () => {
    const { music, sources } = await playing(true);
    const decode = vi.spyOn(b.contexts[0]!, 'decodeAudioData');
    music.choose([OTHER]);
    music.choose([SONG]); // noch beim Laden zurück
    await settled();
    expect(b.fetches).toEqual(['stueck.mp3', 'anderes.mp3']);
    expect(decode).not.toHaveBeenCalled();
    expect(sources[0]).toMatchObject({ stopAt: Infinity, volume: { value: 0.6, to: null } });
  });

  it('lässt das alte Stück laufen, wenn das neue nicht zu laden ist', async () => {
    const { music, sources } = await playing();
    b.online.value = false;
    music.choose([OTHER]);
    await settled();
    expect(sources).toHaveLength(1);
    expect(sources[0]!.exit.to).toBeNull();
  });

  it.each(['beim Laden', 'danach'])('wartet nach einem Fehler nicht mit einem anderen Stück, gewechselt %s', async (when) => {
    const { music, sources } = await playing();
    b.online.value = false;
    music.choose([OTHER]);
    if (when === 'danach') await settled();
    b.online.value = true;
    music.choose([song('drittes', 90)]);
    await settled();
    await settled();
    expect(sources.at(-1)!.loopStart).toBe(90);
  });
});
