import { cook, noise, SOUNDS } from './sounds';

/** Klappt das Laden eines Pakets nicht, ist es so lange nicht mehr dran. Danach versucht es die nächste Eingabe wieder. In Millisekunden. */
const PAUSE = 5000;

/** Von wann bis wann ein Klang in seinem Paket liegt, in Sekunden. */
export type Cut = readonly [from: number, to: number];

/**
 * Ein Paket Klänge: hintereinander in einer Datei, damit nicht jeder einzeln geladen wird. Das Inhaltsverzeichnis daneben schreibt
 * `tools/audio/pack.py`. Die Namen sind über alle Pakete hinweg eindeutig.
 */
export interface Pack {
  url: string;
  /** Kurze Klänge. Mehrere Fassungen wechseln sich ab, sonst klingt der dritte Rempler nach Tonband. */
  shots: Readonly<Record<string, readonly Cut[]>>;
  /** Dauergeräusche. Bei `to` springen sie zurück auf `from`, danach steht in der Datei noch ein Stück vom Anfang. */
  loops?: Readonly<Record<string, Cut>>;
}

/**
 * Der Vorrat an fertigen Klängen. Er füllt sich ohne Tonausgabe, darum schon vor der ersten Eingabe: zuerst mit den Rezepten aus
 * `sounds.ts`, die brauchen kein Netz, dann mit den Paketen. Steht ein Klang in beiden, gilt das Rezept nur, bis das Paket da ist.
 */
export class Stock {
  readonly hiss: AudioBuffer | null = null;
  readonly ready = new Map<string, readonly AudioBuffer[]>();
  readonly loops = new Map<string, AudioBuffer>();
  /** Zählt mit, wenn neue Schleifen da sind. */
  version = 0;
  private readonly sampleRate: number;
  private readonly lean: boolean;
  private readonly wanted = new Set<Pack>();
  private readonly loaded = new Set<Pack>();
  private cooked = false;
  private busy = false;
  /** Was nicht zu laden war, und ab wann es wieder dran ist. */
  private readonly retryAt = new Map<Pack, number>();

  /** Mit `lean` ist alles einkanalig, das belegt entpackt nur halb so viel Speicher. */
  constructor(sampleRate: number, lean = false) {
    this.sampleRate = sampleRate;
    this.lean = lean;
    try { this.hiss = noise(new OfflineAudioContext(1, 1, sampleRate)); } catch { /* ohne Web Audio fährt es sich auch */ }
  }

  /** Das soll beim nächsten fill() dabei sein. */
  want(pack: Pack): void {
    this.wanted.add(pack);
  }

  /** Dieses Paket braucht vorerst niemand, sein Speicher wird frei. Was gerade daraus klingt, klingt zu Ende. */
  drop(pack: Pack): void {
    this.wanted.delete(pack);
    this.loaded.delete(pack);
    for (const name of Object.keys(pack.shots)) this.ready.delete(name);
    for (const name of Object.keys(pack.loops ?? {})) this.loops.delete(name);
  }

  /** Holt nach, was fehlt, eins nach dem anderen und mit kurzen Pausen, damit kein Bild darauf wartet. Was nicht klappt, kommt beim nächsten Mal dran. */
  async fill(): Promise<void> {
    if (this.busy || !this.hiss) return;
    this.busy = true;
    if (!this.cooked) {
      for (const name of SOUNDS) {
        try { this.ready.set(name, [await cook(name, this.hiss)]); } catch { /* dieser eine fehlt dann */ }
        await breath();
      }
      this.cooked = true;
    }
    // Während des Ladens kann etwas dazukommen oder wegfallen, darum sieht es jedes Mal neu nach. Was dabei scheitert, ist erst beim nächsten fill() wieder dran
    const now = performance.now();
    const due = (pack: Pack): boolean => !this.loaded.has(pack) && now >= (this.retryAt.get(pack) ?? 0);
    for (let next; (next = [...this.wanted].find(due));) {
      try { await this.load(next); } catch { this.retryAt.set(next, performance.now() + PAUSE); /* bis dahin bleibt es beim Rezept oder still */ }
      await breath();
    }
    this.busy = false;
  }

  private async load(pack: Pack): Promise<void> {
    const reply = await fetch(pack.url);
    if (!reply.ok) throw new Error(`Klänge: ${reply.status}`);
    const all = await new OfflineAudioContext(1, 1, this.sampleRate).decodeAudioData(await reply.arrayBuffer());
    // Jeder für sich, damit das große Stück gleich wieder aus dem Speicher ist. Zwischendurch kommt das Bild an die Reihe
    for (const [name, cuts] of Object.entries(pack.shots)) {
      if (!this.wanted.has(pack)) return;
      this.ready.set(name, cuts.map(([from, to]) => this.cut(all, from, to)));
      await breath();
    }
    for (const [name, [from, to]] of Object.entries(pack.loops ?? {})) {
      if (!this.wanted.has(pack)) return;
      this.loops.set(name, this.cut(all, from, to));
      this.version++;
      await breath();
    }
    if (this.wanted.has(pack)) this.loaded.add(pack);
  }

  private cut(all: AudioBuffer, from: number, to: number): AudioBuffer {
    const { sampleRate } = this;
    const start = Math.round(from * sampleRate);
    const length = Math.max(1, Math.min(all.length, Math.round(to * sampleRate)) - start);
    const mixed = this.lean && all.numberOfChannels > 1;
    const out = new AudioBuffer({ length, numberOfChannels: mixed ? 1 : all.numberOfChannels, sampleRate });
    for (let c = 0; c < out.numberOfChannels; c++) out.copyToChannel(all.getChannelData(c).subarray(start, start + length), c);
    if (mixed) {
      const data = out.getChannelData(0);
      const right = all.getChannelData(1);
      for (let i = 0; i < length; i++) data[i] = 0.6 * (data[i]! + right[start + i]!);
    }
    return out;
  }
}

/** Dazwischen kommt das Bild an die Reihe. */
const breath = (): Promise<void> => new Promise((done) => setTimeout(done, 20));
