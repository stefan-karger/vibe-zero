export interface QualityLevel {
  /** Renderauflösung relativ zu CSS-Pixeln, zusätzlich durch devicePixelRatio begrenzt. */
  scale: number;
  msaa: number;
}

export const LEVELS: readonly QualityLevel[] = [
  { scale: 1.5, msaa: 4 },
  { scale: 1, msaa: 4 },
  { scale: 0.85, msaa: 2 },
  { scale: 0.7, msaa: 0 },
  { scale: 0.55, msaa: 0 },
];

const WINDOW = 45;
const TOO_SLOW_MS = 19.5;
const SMOOTH_MS = 17.6;
const RETRY_AFTER = 1200;

/**
 * Passt die Auflösung an die gemessene Bildzeit an. Geht schnell runter, versucht nach
 * längerer Ruhe einmal hochzugehen und bleibt unten, wenn das wieder ruckelt.
 */
export class QualityGovernor {
  level: number;
  private readonly times: number[] = [];
  private smoothFrames = 0;
  private ceiling = 0;
  private raisedTo = -1;

  constructor(start = 1) {
    this.level = start;
  }

  get current(): QualityLevel {
    return LEVELS[this.level]!;
  }

  /** Nimmt eine Bildzeit in ms entgegen, true = Stufe hat gewechselt. */
  push(ms: number): boolean {
    if (ms > 250) return false; // Tabwechsel, Ladepause
    this.times.push(ms);
    if (this.times.length < WINDOW) return false;
    const median = this.times.sort((a, b) => a - b)[WINDOW >> 1]!;
    this.times.length = 0;
    if (median > TOO_SLOW_MS && this.level < LEVELS.length - 1) {
      if (this.raisedTo === this.level) this.ceiling = this.level + 1;
      this.level += median > 34 && this.level < LEVELS.length - 2 ? 2 : 1;
      this.smoothFrames = 0;
      return true;
    }
    this.smoothFrames = median < SMOOTH_MS ? this.smoothFrames + WINDOW : 0;
    if (this.smoothFrames >= RETRY_AFTER && this.level > Math.max(1, this.ceiling)) {
      this.level--;
      this.raisedTo = this.level;
      this.smoothFrames = 0;
      return true;
    }
    return false;
  }
}
