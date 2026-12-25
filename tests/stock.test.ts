import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Stock, type Pack } from '../src/audio/stock';

vi.mock('../src/audio/sounds', () => ({ SOUNDS: [], cook: async () => null, noise: () => ({ sampleRate: 100 }) }));

const pack = (name: string): Pack => ({ url: `${name}.mp3`, shots: { [name]: [[0, 1]] }, loops: { [`${name}-loop`]: [1, 2] } });
const CITY = pack('stadt');
const DESERT = pack('wueste');

describe('Vorrat', () => {
  let fetches: string[];
  let gone: Set<string>;
  /** Läuft bei jedem Abruf, bevor die Antwort kommt. */
  let during: (url: string) => void;
  let stock: Stock;

  beforeEach(() => {
    vi.useFakeTimers();
    fetches = []; gone = new Set(); during = () => {};
    vi.stubGlobal('fetch', async (url: string) => {
      fetches.push(url);
      during(url);
      if (gone.has(url)) throw new TypeError('offline');
      return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) };
    });
    class Sound {
      readonly length: number; readonly numberOfChannels: number; readonly data: Float32Array;
      constructor({ length, numberOfChannels }: { length: number; numberOfChannels: number }) { this.length = length; this.numberOfChannels = numberOfChannels; this.data = new Float32Array(length).fill(0.5); }
      getChannelData(): Float32Array { return this.data; }
      copyToChannel(from: Float32Array): void { this.data.set(from); }
    }
    vi.stubGlobal('AudioBuffer', Sound);
    vi.stubGlobal('OfflineAudioContext', class { async decodeAudioData(): Promise<Sound> { return new Sound({ length: 300, numberOfChannels: 2 }); } });
    stock = new Stock(100);
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  /** Füllt auf und wartet, bis es fertig ist. */
  async function fill(): Promise<void> {
    const done = stock.fill();
    await vi.advanceTimersByTimeAsync(1000);
    await done;
  }

  it('holt jedes Paket einmal und schneidet es auf', async () => {
    stock.want(CITY); stock.want(DESERT);
    await fill(); await fill();
    expect(fetches).toEqual(['stadt.mp3', 'wueste.mp3']);
    expect([...stock.ready.keys(), ...stock.loops.keys()]).toEqual(['stadt', 'wueste', 'stadt-loop', 'wueste-loop']);
    expect(stock.loops.get('stadt-loop')).toMatchObject({ length: 100, numberOfChannels: 2 });
  });

  it('versucht es nach einem Fehler erst nach einer Pause wieder, ein anderes Paket wartet nicht mit', async () => {
    gone.add(CITY.url); stock.want(CITY);
    await fill(); await fill();
    expect(fetches).toEqual(['stadt.mp3']);
    stock.want(DESERT);
    await fill();
    expect(fetches).toEqual(['stadt.mp3', 'wueste.mp3']);
    gone.clear();
    await vi.advanceTimersByTimeAsync(5000);
    await fill();
    expect(stock.ready.has('stadt')).toBe(true);
  });

  it('hin und zurück, noch während es lädt: Am Ende ist die richtige Umgebung da', async () => {
    stock.want(CITY);
    during = (url) => {
      if (url === CITY.url && fetches.length === 1) { stock.drop(CITY); stock.want(DESERT); }
      if (url === DESERT.url) { stock.drop(DESERT); stock.want(CITY); }
    };
    await fill();
    expect([...stock.loops.keys()]).toEqual(['stadt-loop']);
  });

  it('fällt es im letzten Augenblick weg, wird es später noch einmal geholt', async () => {
    stock.want(CITY);
    const done = stock.fill();
    while (!stock.loops.has('stadt-loop')) await vi.advanceTimersByTimeAsync(1);
    stock.drop(CITY);
    await vi.advanceTimersByTimeAsync(100);
    await done;
    stock.want(CITY);
    await fill();
    expect(fetches).toHaveLength(2);
    expect(stock.loops.has('stadt-loop')).toBe(true);
  });

  it('am Handy ist alles einkanalig und übersteuert nicht', async () => {
    stock = new Stock(100, true);
    stock.want(CITY);
    await fill();
    const [take] = stock.ready.get('stadt')!;
    expect(take!.numberOfChannels).toBe(1);
    expect(take!.getChannelData(0)[0]).toBeCloseTo(0.6);
  });
});
