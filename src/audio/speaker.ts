import { loadMuted, saveMuted } from '../app/storage';

/** So lange darf sich die Ausgabe beim Öffnen und Einschalten Zeit lassen. In Millisekunden. */
const WAKING = 500;

/** Die Tonausgabe für Musik und Geräusche, mit einem gemeinsamen Schalter. */
export class Speaker {
  muted = loadMuted();
  private context: AudioContext | null = null;
  /** Was zuletzt verlangt wurde, an oder aus, und seit wann sie an sein soll. */
  private asked: boolean | null = null;
  private wokenAt = 0;
  /** Das Spiel macht Pause. */
  private held = false;
  private readonly sampleRate: number | undefined;
  private readonly listeners: ((context: AudioContext) => void)[] = [];

  /** Eine kleine `sampleRate` hält entpackte Musik klein, wo Speicher knapp ist. */
  constructor(sampleRate?: number) {
    this.sampleRate = sampleRate;
    // Ton gibt der Browser erst bei einer Eingabe frei, am Touchscreen beim Loslassen. iPhones wollen ihn genau in diesem
    // Augenblick geöffnet haben, darum wartet das nicht auf den Start. Auch nach einem Anruf geht es mit der nächsten Eingabe weiter
    // M ruft toggle(). Öffnete es den Ton vorher, begänne ein Rennen ohne Ton damit, ihn aufzubauen
    const freed = (e: Event): void => { if (!(e as KeyboardEvent).repeat && (e as KeyboardEvent).code !== 'KeyM') this.free(); };
    for (const input of ['keydown', 'pointerup', 'touchend']) window.addEventListener(input, freed, { passive: true });
    document.addEventListener('visibilitychange', () => this.settle());
  }

  /** `ready` läuft nach jeder Eingabe, solange der Ton an ist: der Augenblick, um etwas zu laden oder zu bauen. */
  listen(ready: (context: AudioContext) => void): void {
    this.listeners.push(ready);
  }

  /**
   * Kommt gerade etwas heraus? Was sonst begänne, staute sich und bräche beim Einschalten auf einmal los. Beim Öffnen steht die
   * Ausgabe einen Augenblick still, das zählt nicht, sonst fehlte der erste Klang.
   */
  get live(): boolean {
    return this.on && this.context !== null && (this.context.state === 'running' || performance.now() - this.wokenAt < WAKING);
  }

  private get on(): boolean {
    return !this.muted && !this.held && !document.hidden;
  }

  /** Hält alles an, Musik und Klänge gehen danach an derselben Stelle weiter. */
  hold(on: boolean): void {
    if (this.held === on) return;
    this.held = on;
    this.settle();
  }

  /** Direkt aus der Eingabe aufrufen, nicht erst im nächsten Bild: siehe Konstruktor. */
  toggle(): void {
    this.muted = !this.muted;
    saveMuted(this.muted);
    this.free();
  }

  /** Öffnet die Tonausgabe. Ein Handy hält das kurz auf, bei der ersten Eingabe steht der Gleiter aber noch. */
  free(): void {
    try {
      if (!this.muted) this.context ??= new AudioContext({ latencyHint: 'interactive', sampleRate: this.sampleRate });
    } catch { /* ohne Tonausgabe fährt es sich auch still */ }
    this.settle();
  }

  /** Spielt oder hält an, je nachdem, was gerade gilt. Geöffnet wird hier nichts. Angehalten kostet der Ton nichts und geht an derselben Stelle weiter. */
  settle(): void {
    const { context, on } = this;
    if (!context) return;
    const turned = on !== this.asked;
    if (turned) this.wokenAt = performance.now();
    if (on) for (const ready of this.listeners) ready(context);
    // Nach einem Anruf steht sie still, obwohl sie an sein soll
    if (!turned && (!on || context.state === 'running')) return;
    this.asked = on;
    (on ? context.resume() : context.suspend()).catch(() => { /* bei der nächsten Eingabe wieder */ });
  }
}
