import type { Speaker } from './speaker';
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

/** Darüber ist noch Platz für die Geräusche, ohne dass beides zusammen verzerrt. */
const VOLUME = 0.6;
/** Klappt das Laden nicht, ist so lange Ruhe, bevor eine Eingabe es wieder versucht. In Millisekunden. */
const PAUSE = 5000;

/** Musik zur Fahrt. Sie wird erst mit dem ersten Start geladen, bis dahin ist das Spiel so schnell da wie ohne sie. */
export class Music {
  private readonly song: Song;
  private readonly speaker: Speaker;
  private wanted = false;
  private state: 'none' | 'loading' | 'ready' = 'none';
  private retryAt = 0;

  constructor(song: Song, speaker: Speaker) {
    this.song = song;
    this.speaker = speaker;
    speaker.listen((context) => { if (this.wanted && this.state === 'none' && performance.now() >= this.retryAt) void this.load(context); });
  }

  /** Ab jetzt soll sie laufen. Ist der Ton noch nicht offen, beginnt sie, sobald er es ist. */
  start(): void {
    this.wanted = true;
    this.speaker.settle();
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
