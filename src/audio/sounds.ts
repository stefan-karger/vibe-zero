/**
 * Die kurzen Klänge des Spiels. Es gibt keine Aufnahmen: Jeder Klang ist ein kleines Rezept aus Tönen und Rauschen, das der
 * Browser gleich nach dem Laden einmal ausrechnet, solange der Gleiter noch steht. Danach kostet das Abspielen fast nichts.
 *
 * Tonhöhen gibt es nur drei: E, H und Fis. Sie passen an jeder Stelle zur Musik.
 */
const E = 164.81;
const H = 246.94;
const FIS = 185;

interface Tone {
  /** Beginn in Sekunden. */
  at?: number;
  type?: OscillatorType;
  /** Tonhöhe am Anfang und am Ende, dazwischen gleitet sie `glide` Sekunden lang. */
  from: number;
  to?: number;
  glide?: number;
  peak: number;
  attack?: number;
  /** Nach so vielen Sekunden ist er verklungen. */
  decay: number;
}

interface Hiss extends Tone {
  type?: never;
  /** Was vom Rauschen übrig bleibt, `from` und `to` sind dann Grenzfrequenzen. */
  filter: BiquadFilterType;
  q?: number;
}

/** Zwei Sekunden Rauschen, immer dasselbe. */
export function noise(context: BaseAudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 91;
  for (let i = 0; i < data.length; i++) data[i] = (seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1;
  return buffer;
}

/** Baut einen Klang aus Einzelteilen zusammen. */
class Kit {
  private readonly context: BaseAudioContext;
  private readonly out: AudioNode;
  private readonly noise: AudioBuffer;

  constructor(context: BaseAudioContext, out: AudioNode, hiss: AudioBuffer) {
    this.context = context;
    this.out = out;
    this.noise = hiss;
  }

  tone({ type = 'sine', ...t }: Tone): void {
    const source = this.context.createOscillator();
    source.type = type;
    this.sweep(source.frequency, t);
    this.shape(source, source, t);
  }

  hiss({ filter: type, q = 0.7, ...t }: Hiss): void {
    const source = this.context.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = this.context.createBiquadFilter();
    filter.type = type;
    filter.Q.value = q;
    this.sweep(filter.frequency, t);
    this.shape(source, source.connect(filter), t);
  }

  /** Metall: Teiltöne, die nicht zueinander passen und verschieden schnell verklingen. */
  metal(parts: readonly number[], peak: number, decay: number): void {
    parts.forEach((from, i) => this.tone({ type: 'triangle', from, to: from * 0.985, peak: peak / (1 + 0.45 * i), attack: 0.001, decay: decay / (1 + 0.3 * i) }));
  }

  private sweep(pitch: AudioParam, { at = 0, from, to = from, attack = 0.003, decay, glide = attack + decay }: Tone): void {
    pitch.setValueAtTime(from, at);
    pitch.exponentialRampToValueAtTime(to, at + glide);
  }

  private shape(source: AudioScheduledSourceNode, end: AudioNode, { at = 0, peak, attack = 0.003, decay }: Tone): void {
    const volume = this.context.createGain();
    volume.gain.setValueAtTime(0, at);
    volume.gain.linearRampToValueAtTime(peak, at + attack);
    volume.gain.setTargetAtTime(0, at + attack, decay / 5);
    end.connect(volume).connect(this.out);
    source.start(at);
    source.stop(at + attack + decay * 1.3);
  }
}

/** Länge in Sekunden und Bauanleitung. Ausgerechnet wird in dieser Reihenfolge, also vorn, was als Erstes zu hören ist. */
type Recipe = readonly [seconds: number, build: (k: Kit) => void];

const RECIPES = {
  /** Auswahl in der Aufstellung. */
  pick: [0.12, (k) => { k.tone({ type: 'triangle', from: E * 8, peak: 0.4, decay: 0.07 }); }],
  /** Eine Startlampe geht an. */
  lamp: [0.4, (k) => {
    k.tone({ type: 'triangle', from: E * 4, peak: 0.6, decay: 0.26 });
    k.tone({ from: E * 8, peak: 0.16, decay: 0.12 });
  }],
  go: [1.1, (k) => {
    k.tone({ type: 'triangle', from: E * 8, peak: 0.5, decay: 0.8 });
    k.tone({ type: 'triangle', from: H * 4, peak: 0.35, decay: 0.8 });
    k.tone({ from: E * 16, peak: 0.08, decay: 0.3 });
    k.hiss({ filter: 'highpass', from: 5000, peak: 0.10, decay: 0.25 });
  }],
  /** Zündung: ein Schlag, dann reißt die Flamme auf und zieht nach oben weg. */
  boost: [1.4, (k) => {
    k.tone({ from: 130, to: 41, glide: 0.22, peak: 0.95, attack: 0.002, decay: 0.42 });
    k.hiss({ filter: 'bandpass', from: 260, to: 2600, glide: 0.30, q: 0.9, peak: 1.5, attack: 0.05, decay: 1.1 });
    k.hiss({ filter: 'highpass', from: 3800, peak: 0.16, attack: 0.12, decay: 0.8 });
    k.tone({ type: 'sawtooth', from: E / 2, to: E * 2, glide: 0.4, peak: 0.16, attack: 0.03, decay: 0.7 });
    k.tone({ from: E * 4, to: E * 8, glide: 0.35, peak: 0.07, attack: 0.05, decay: 0.6 });
  }],
  /** Boost-Platte auf der Strecke: drei schnelle Töne nach oben. */
  dash: [0.8, (k) => {
    [E * 4, H * 4, E * 8].forEach((from, i) => k.tone({ at: i * 0.045, type: 'triangle', from, peak: 0.36, decay: 0.34 }));
    k.hiss({ filter: 'bandpass', from: 900, to: 5200, glide: 0.25, q: 1.2, peak: 0.6, attack: 0.02, decay: 0.45 });
    k.tone({ from: 110, to: 55, glide: 0.12, peak: 0.45, decay: 0.2 });
  }],
  /** Gegen die Bande. */
  wall: [0.6, (k) => {
    k.hiss({ filter: 'bandpass', from: 2400, to: 500, glide: 0.16, q: 0.6, peak: 1.5, attack: 0.001, decay: 0.3 });
    k.metal([417, 689, 1123, 1741, 2593], 0.30, 0.42);
    k.tone({ from: 170, to: 52, glide: 0.1, peak: 0.8, attack: 0.001, decay: 0.22 });
  }],
  /** Gegen einen anderen Gleiter: tiefer und kürzer, Blech statt Beton. */
  hit: [0.5, (k) => {
    k.hiss({ filter: 'bandpass', from: 3200, to: 900, glide: 0.1, q: 0.7, peak: 1.6, attack: 0.001, decay: 0.2 });
    k.metal([367, 911, 1487, 2239, 3301], 0.42, 0.36);
    k.tone({ from: 140, to: 60, glide: 0.08, peak: 0.7, attack: 0.001, decay: 0.18 });
  }],
  /** Aufsetzen nach dem Sprung: Das Magnetfeld fängt ihn ab. */
  land: [0.8, (k) => {
    k.tone({ from: 112, to: 34, glide: 0.24, peak: 1, attack: 0.004, decay: 0.5 });
    k.hiss({ filter: 'lowpass', from: 1500, to: 160, glide: 0.25, peak: 0.7, attack: 0.004, decay: 0.4 });
    k.tone({ type: 'sawtooth', from: FIS / 2, to: E / 2, glide: 0.3, peak: 0.12, attack: 0.03, decay: 0.45 });
  }],
  /** Der Gleiter platzt: Riss, Druckwelle, langes Grollen, Splitter. */
  blast: [2.8, (k) => {
    k.hiss({ filter: 'highpass', from: 1800, peak: 0.9, attack: 0.001, decay: 0.12 });
    k.tone({ from: 120, to: 26, glide: 0.7, peak: 1.3, attack: 0.002, decay: 1.5 });
    k.hiss({ filter: 'lowpass', from: 5200, to: 90, glide: 1.5, q: 0.4, peak: 1.5, attack: 0.004, decay: 2.2 });
    k.hiss({ filter: 'bandpass', from: 700, to: 180, glide: 1.0, q: 1.4, peak: 0.9, attack: 0.09, decay: 1.6 });
    let seed = 17;
    for (let i = 0; i < 16; i++) {
      seed = (seed * 16807) % 2147483647; const r = seed / 2147483647;
      k.tone({ at: 0.18 + 1.4 * (i / 16) + 0.08 * r, type: 'triangle', from: 1500 + 3400 * r, peak: 0.12 * (1 - i / 18), attack: 0.001, decay: 0.09 + 0.1 * r });
    }
  }],
  /** Runde vorbei. */
  lap: [0.9, (k) => {
    k.tone({ type: 'triangle', from: H * 4, peak: 0.42, decay: 0.3 });
    k.tone({ at: 0.11, type: 'triangle', from: E * 8, peak: 0.5, decay: 0.6 });
  }],
  /** Bestzeit oder letzte Runde: einer mehr. */
  best: [1.2, (k) => {
    [E * 4, H * 4, E * 8, FIS * 8].forEach((from, i) => k.tone({ at: i * 0.09, type: 'triangle', from, peak: 0.44, decay: i === 3 ? 0.8 : 0.35 }));
  }],
  finish: [2.4, (k) => {
    [E * 2, H * 2, E * 4, FIS * 4, H * 4, E * 8].forEach((from, i) => { k.tone({ at: i * 0.07, type: 'triangle', from, peak: 0.34, decay: 1.9 }); k.tone({ at: i * 0.07, type: 'sawtooth', from: from / 2, peak: 0.05, decay: 1.2 }); });
    k.tone({ from: E / 2, peak: 0.5, attack: 0.01, decay: 1.4 });
  }],
  /** Energie wird knapp. */
  warn: [0.5, (k) => {
    for (const at of [0, 0.14]) k.tone({ at, type: 'square', from: FIS * 8, peak: 0.36, attack: 0.004, decay: 0.15 });
  }],
  /** Energie ist fast weg. */
  danger: [0.7, (k) => {
    for (const at of [0, 0.11, 0.22]) k.tone({ at, type: 'square', from: H * 8, peak: 0.4, attack: 0.004, decay: 0.13 });
  }],
} satisfies Record<string, Recipe>;

export type SoundName = keyof typeof RECIPES;
export const SOUNDS = Object.keys(RECIPES) as SoundName[];

/** Rechnet einen Klang aus. `hiss` kommt aus noise(). */
export async function cook(name: SoundName, hiss: AudioBuffer): Promise<AudioBuffer> {
  const { sampleRate } = hiss;
  const [seconds, build] = RECIPES[name] as Recipe;
  const context = new OfflineAudioContext(1, Math.ceil(seconds * sampleRate), sampleRate);
  // Weich begrenzen, damit laute Stellen drücken statt zu knacken
  const soft = context.createWaveShaper();
  soft.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 2) / Math.tanh(2));
  const half = context.createGain();
  half.gain.value = 0.5;
  half.connect(soft).connect(context.destination);
  build(new Kit(context, half, hiss));
  const buffer = await context.startRendering();
  // Der letzte Rest blendet aus, sonst knackt es am Ende
  const data = buffer.getChannelData(0);
  const fade = Math.min(data.length, Math.round(sampleRate * 0.02));
  for (let i = 0; i < fade; i++) data[data.length - 1 - i]! *= i / fade;
  return buffer;
}

/** Der Vorrat an fertigen Klängen. Er füllt sich ohne Tonausgabe, darum schon vor der ersten Eingabe. Was der Browser nicht kann, bleibt still. */
export class Stock {
  readonly hiss: AudioBuffer | null = null;
  readonly ready = new Map<SoundName, AudioBuffer>();
  private filling = false;

  constructor(sampleRate: number) {
    try { this.hiss = noise(new OfflineAudioContext(1, 1, sampleRate)); } catch { /* ohne Web Audio fährt es sich auch */ }
  }

  /** Einen nach dem anderen mit kurzen Pausen, damit kein Bild darauf wartet. */
  async fill(): Promise<void> {
    if (this.filling || !this.hiss) return;
    this.filling = true;
    for (const name of SOUNDS) {
      try { this.ready.set(name, await cook(name, this.hiss)); } catch { /* dieser eine fehlt dann */ }
      await new Promise((done) => setTimeout(done, 25));
    }
  }
}
