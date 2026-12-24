import { Music, NEON_VELOCITY } from './music';
import { Stock, type SoundName } from './sounds';
import { Soundscape, type Drive } from './soundscape';
import { Speaker } from './speaker';

/** Alles, was zu hören ist: Musik und Geräusche mit einem gemeinsamen Schalter. Bis der Browser Ton erlaubt, bleibt jeder Aufruf still. */
export class Mixer {
  /** Läuft einmal, wenn die Geräusche zum ersten Mal zu hören sind. */
  opened: () => void = () => {};
  private readonly speaker: Speaker;
  private readonly stock: Stock;
  private readonly music: Music;
  private sounds: Soundscape | null = null;

  /** Entpackt belegt die Musik 55 MB, mit weniger Höhen 37. Das gilt mit `small`, wo Speicher knapp ist. */
  constructor(small: boolean) {
    this.speaker = new Speaker(small ? 32_000 : undefined);
    this.stock = new Stock(small ? 32_000 : 48_000);
    this.music = new Music(NEON_VELOCITY, this.speaker);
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

  /** Lässt verklingen, was noch nachhallt. */
  hush(): void {
    this.sounds?.hush();
  }
}
