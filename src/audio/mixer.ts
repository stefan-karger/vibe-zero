import { Music } from './music';
import type { Song } from './songs';
import { Stock, type SoundName } from './sounds';
import { Soundscape, type Drive } from './soundscape';
import { Speaker } from './speaker';

const PARKED: Drive = { alive: false, speed: 0, throttle: 0, boost: 0, airborne: false, draft: 0, scraping: false, recharging: false, rival: 0, side: 0, doppler: 1 };

/** Alles, was zu hören ist: Musik und Geräusche mit einem gemeinsamen Schalter. Bis der Browser Ton erlaubt, bleibt jeder Aufruf still. */
export class Mixer {
  /** Läuft einmal, wenn die Geräusche zum ersten Mal zu hören sind. */
  opened: () => void = () => {};
  private readonly speaker: Speaker;
  private readonly stock: Stock;
  private readonly music: Music;
  private sounds: Soundscape | null = null;

  /** Mit `small`, wo Speicher knapp ist, fehlen die höchsten Höhen, dafür belegt Musik ein Drittel weniger. */
  constructor(small: boolean) {
    this.speaker = new Speaker(small ? 32_000 : undefined);
    this.stock = new Stock(small ? 32_000 : 48_000);
    this.music = new Music(this.speaker, small);
    this.speaker.listen((context) => {
      if (!this.sounds) {
        this.sounds = new Soundscape(context, context.destination, this.stock, () => this.speaker.live);
        this.opened();
      }
      void this.stock.fill();
    });
  }

  get muted(): boolean {
    return this.speaker.muted;
  }

  /** Geräusche können zu hören sein. Vorher lohnt es nicht, sie auszurechnen. */
  get ready(): boolean {
    return this.sounds !== null;
  }

  toggle(): void {
    this.speaker.toggle();
  }

  /** Öffnet die Tonausgabe. Geht nur, solange der Browser eine Eingabe gelten lässt. */
  open(): void {
    this.speaker.free();
  }

  /** Rechnet die Klänge schon aus, bevor jemand etwas drückt. */
  prepare(): void {
    if (!this.muted) void this.stock.fill();
  }

  /** Zu dieser Strecke gehören diese Stücke. Läuft schon Musik, blendet sie über. */
  tune(songs: readonly Song[]): void {
    this.music.choose(songs);
  }

  /** Ab jetzt läuft die Musik. */
  startMusic(): void {
    this.music.start();
  }

  /** Ein kurzer Klang, siehe Soundscape.play(). */
  play(name: SoundName, volume?: number, pan?: number, rate?: number): void {
    this.sounds?.play(name, volume, pan, rate);
  }

  /** Triebwerk, Fahrtwind und alles, was dauernd klingt. */
  drive(state: Drive): void {
    this.sounds?.drive(state);
  }

  /** Niemand fährt: Davon ist nichts zu hören. */
  idle(): void {
    this.drive(PARKED);
  }

  /** Lässt verklingen, was noch nachhallt. */
  hush(): void {
    this.sounds?.hush();
  }
}
