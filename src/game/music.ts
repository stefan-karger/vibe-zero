import neonVelocity from './music/neon-velocity.mp3';

/** Ein Stück mit einem Vorspiel, das einmal läuft, und einer Schleife dahinter. Zeiten in Sekunden. */
export interface Song {
  url: string;
  from: number;
  to: number;
}

/**
 * Die Naht ist in die Datei eingerechnet: Bei 143,34 s blendet sie in den Takt von 72,96 s über und läuft danach noch eine
 * Sekunde weiter wie dort. Gesprungen wird mitten in dieser Sekunde, wo beide Stellen gleich klingen. So stört es nicht, dass
 * manche Browser am Anfang einer MP3 ein paar Hundertstel Stille stehen lassen. Gerechnet in Abtastwerten, gerundete Sekunden
 * träfen daneben.
 */
export const NEON_VELOCITY: Song = { url: neonVelocity, from: 3_502_160 / 48_000 + 0.5, to: 6_880_292 / 48_000 + 0.5 };

const VOLUME = 0.7;
const MUTED_KEY = 'vibe-zero.muted';
/** Klappt das Laden nicht, ist so lange Ruhe, bevor eine Eingabe es wieder versucht. In Millisekunden. */
const PAUSE = 5000;

/** Musik zur Fahrt. Sie wird erst mit dem ersten Start geladen, bis dahin ist das Spiel so schnell da wie ohne sie. */
export class Music {
  muted = false;
  private readonly song: Song;
  private readonly sampleRate: number | undefined;
  private context: AudioContext | null = null;
  private wanted = false;
  private state: 'none' | 'loading' | 'ready' = 'none';
  private retryAt = 0;

  /** `sampleRate` hält das entpackte Stück klein, wo Speicher knapp ist. */
  constructor(song: Song, sampleRate?: number) {
    this.song = song;
    this.sampleRate = sampleRate;
    try { this.muted = localStorage.getItem(MUTED_KEY) === '1'; } catch { /* ohne Speicher spielt sie */ }
    // Ton gibt der Browser erst bei einer Eingabe frei, am Touchscreen beim Loslassen. iPhones wollen ihn genau in diesem
    // Augenblick geöffnet haben, darum wartet das nicht auf den Start. Auch nach einem Anruf geht es mit der nächsten Eingabe weiter
    const freed = (e: Event): void => { if (!(e as KeyboardEvent).repeat) this.free(); };
    for (const input of ['keydown', 'pointerup', 'touchend']) window.addEventListener(input, freed, { passive: true });
    document.addEventListener('visibilitychange', () => this.settle());
  }

  start(): void {
    this.wanted = true;
    this.free(); // ein Gamepad löst keine der Eingaben oben aus
  }

  /** Direkt aus der Eingabe aufrufen, nicht erst im nächsten Bild: siehe Konstruktor. */
  toggle(): void {
    this.muted = !this.muted;
    try { localStorage.setItem(MUTED_KEY, this.muted ? '1' : '0'); } catch { /* gilt dann bis zum Neuladen */ }
    this.free();
  }

  /** Öffnet die Tonausgabe. Ein Handy hält das kurz auf, bei der ersten Eingabe steht der Gleiter aber noch. */
  private free(): void {
    try {
      if (!this.muted) this.context ??= new AudioContext({ latencyHint: 'playback', sampleRate: this.sampleRate });
    } catch { /* ohne Tonausgabe fährt es sich auch still */ }
    this.settle();
  }

  /** Spielt oder hält an, je nachdem, was gerade gilt. Angehalten kostet sie nichts und geht an derselben Stelle weiter. */
  private settle(): void {
    const { context } = this;
    if (!context) return;
    const on = !this.muted && !document.hidden;
    if (on && this.wanted && this.state === 'none' && performance.now() >= this.retryAt) void this.load(context);
    (on ? context.resume() : context.suspend()).catch(() => { /* bei der nächsten Eingabe wieder */ });
  }

  private async load(context: AudioContext): Promise<void> {
    this.state = 'loading';
    try {
      const reply = await fetch(this.song.url);
      if (!reply.ok) throw new Error(`Musik: ${reply.status}`);
      const source = context.createBufferSource();
      source.buffer = await context.decodeAudioData(await reply.arrayBuffer());
      source.loop = true;
      source.loopStart = this.song.from;
      source.loopEnd = this.song.to;
      const volume = context.createGain();
      volume.gain.value = VOLUME;
      source.connect(volume).connect(context.destination);
      source.start();
      this.state = 'ready';
    } catch {
      this.state = 'none'; // ohne Netz bleibt es still
      this.retryAt = performance.now() + PAUSE;
    }
  }
}
