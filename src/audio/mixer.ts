import { Music } from './music';
import type { Song } from './songs';
import { AIR } from './packs/air';
import { IMPACTS } from './packs/impacts';
import { VOICE } from './packs/voice';
import { PARKED, Soundscape, type Drive, type ShotName, type Solo } from './soundscape';
import { Speaker } from './speaker';
import { Stock, type Pack } from './stock';

/** Wer oder was klingt, unter dem Namen, den seine Klänge im Paket tragen. */
interface Sounding { id: string; sound: Pack }

/** Alles, was zu hören ist: Musik und Geräusche mit einem gemeinsamen Schalter. Bis der Browser Ton erlaubt, bleibt jeder Aufruf still. */
export class Mixer {
  /** Läuft einmal, wenn die Geräusche zum ersten Mal zu hören sind. */
  opened: () => void = () => {};
  private readonly speaker: Speaker;
  /** Was an Klängen schon da ist. */
  readonly stock: Stock;
  private readonly music: Music;
  private sounds: Soundscape | null = null;
  private readonly small: boolean;
  private place: Sounding | null = null;
  private craft: Sounding | null = null;

  /** Mit `small`, wo Speicher knapp ist, fehlen die höchsten Höhen, dafür belegt Musik ein Drittel weniger. */
  constructor(small: boolean) {
    this.small = small;
    this.speaker = new Speaker(small ? 32_000 : undefined);
    this.stock = new Stock(small ? 32_000 : 48_000, small);
    for (const pack of [IMPACTS, AIR]) this.stock.want(pack);
    this.music = new Music(this.speaker, small);
    this.speaker.listen((context) => {
      if (!this.sounds) {
        this.sounds = new Soundscape(context, context.destination, this.stock, () => this.speaker.live);
        if (this.place) this.sounds.visit(this.place.id);
        if (this.craft) this.sounds.board(this.craft.id);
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
    if (this.muted) this.quiet('wake'); // das Rennen läuft stumm weiter, später passte es nicht mehr zum Bild
  }

  /** Pause: Alles hält an und geht danach an derselben Stelle weiter. */
  hold(on: boolean): void {
    this.speaker.hold(on);
  }

  /** Öffnet die Tonausgabe. Geht nur, solange der Browser eine Eingabe gelten lässt. */
  open(): void {
    this.speaker.free();
  }

  /** Holt die Klänge schon, bevor jemand etwas drückt. Bei ausgeschaltetem Ton spart es sich den Abruf. */
  prepare(): void {
    if (!this.muted) void this.stock.fill();
  }

  /** Diese Strecke ist zu sehen, ab jetzt klingt es nach ihr. */
  visit(place: Sounding): void {
    if (place === this.place) return;
    // Am Handy ist mehr als eine Umgebung zu viel für den Speicher
    if (this.small && this.place) this.stock.drop(this.place.sound);
    this.place = place;
    this.fetch(place);
    this.sounds?.visit(place.id);
  }

  /** Der Spieler sitzt in diesem Gleiter. */
  board(craft: Sounding): void {
    if (craft === this.craft) return;
    this.craft = craft;
    this.fetch(craft);
    // Der Ansager spricht erst im Rennen, darum kommt der Gleiter vor ihm
    this.stock.want(VOICE);
    this.sounds?.board(craft.id);
  }

  /** Auch diese Gleiter sind bald zu hören. */
  expect(crafts: readonly Sounding[]): void {
    for (const craft of crafts) this.fetch(craft);
  }

  private fetch({ sound }: Sounding): void {
    this.stock.want(sound);
    if (this.sounds) this.prepare(); // vor der ersten Eingabe ruft das Spiel selbst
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
  play(name: ShotName, volume?: number, pan?: number, rate?: number): void {
    this.sounds?.play(name, volume, pan, rate);
  }

  /** Eine Ansage oder ein Auftritt, siehe Soundscape.perform(). Spricht jemand, wird auch die Musik leiser. */
  perform(solo: Solo, name: ShotName, after?: number): void {
    const shot = this.sounds?.perform(solo, name, after);
    if (shot && solo === 'voice') this.music.dip(shot.after, shot.seconds);
  }

  /** Bricht ab, was in diesem Kanal klingt oder noch kommt. */
  quiet(solo: Solo): void {
    this.sounds?.quiet(solo);
    if (solo === 'voice') this.music.dip(0, 0);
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
    this.music.dip(0, 0);
    this.sounds?.hush();
  }
}
