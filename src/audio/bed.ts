/** So lange dauert der Übergang, wenn eine Aufnahme dazukommt oder wechselt, in Sekunden. */
const BLEND = 0.35;

/** Ein Dauergeräusch. Erst klingt ein Ersatz aus Tönen und Rauschen, sobald die Aufnahme da ist, blendet es über. */
export class Bed {
  /** Hier hinein kommt, was klingt, solange die Aufnahme fehlt. Danach ist es abgeklemmt und kostet nichts mehr. */
  readonly spare: GainNode;
  /** Die Aufnahme ist zu hören, nicht der Ersatz. */
  recorded = false;
  private readonly context: BaseAudioContext;
  private readonly volume: GainNode;
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private level: GainNode | null = null;
  private rate = 1;
  private loud = 0;

  constructor(context: BaseAudioContext, out: AudioNode) {
    this.context = context;
    this.volume = context.createGain();
    this.volume.gain.value = 0;
    this.volume.connect(out);
    this.spare = context.createGain();
    this.spare.connect(this.volume);
  }

  /** Wechselt zu dieser Aufnahme. `undefined`: Sie fehlt noch, es bleibt beim Alten. `null`: Hier gibt es keine, es wird still. */
  play(buffer: AudioBuffer | null | undefined): void {
    if (buffer === undefined || buffer === this.buffer) return;
    this.buffer = buffer;
    const { context } = this;
    const now = context.currentTime;
    this.end(now);
    if (!buffer) return;
    if (!this.recorded) {
      this.recorded = true;
      this.spare.gain.setTargetAtTime(0, now, BLEND / 4);
      setTimeout(() => this.spare.disconnect(), 2000 * BLEND);
    }
    const level = this.level = context.createGain();
    level.gain.value = 0;
    level.gain.setTargetAtTime(1, now, BLEND / 4);
    level.connect(this.volume);
    const source = this.source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = this.rate;
    source.connect(level);
    source.start(now, Math.random() * buffer.duration);
  }

  /** Stellt Lautstärke und Tonhöhe nach, `lag` Sekunden träge. */
  set(volume: number, lag: number, rate = 1): void {
    const now = this.context.currentTime;
    // Was still bleibt, braucht keinen neuen Auftrag
    if (volume !== this.loud) this.volume.gain.setTargetAtTime(volume, now, lag);
    this.loud = volume;
    if (rate === this.rate) return;
    this.rate = rate;
    this.source?.playbackRate.setTargetAtTime(rate, now, 0.09);
  }

  private end(now: number): void {
    const { source, level } = this;
    this.source = this.level = null;
    if (!source || !level) return;
    level.gain.setTargetAtTime(0, now, BLEND / 4);
    source.stop(now + 2 * BLEND);
    source.onended = () => level.disconnect();
  }
}
