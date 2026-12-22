export interface QualityLevel {
  /** Renderauflösung relativ zu CSS-Pixeln, zusätzlich durch devicePixelRatio begrenzt. */
  scale: number;
}

export const LEVELS: readonly QualityLevel[] = [
  { scale: 1.5 }, { scale: 1.25 }, { scale: 1 }, { scale: 0.85 }, { scale: 0.7 }, { scale: 0.6 }, { scale: 0.5 },
];

/** Renderzeit in ms, die beim Start höchstens anfallen darf. Lässt Luft für Gegner, Ton und Spitzen. */
const START_BUDGET = 8;

const WINDOW = 45;
const RETRY_AFTER = 1200;

/**
 * Passt die Auflösung an die gemessene Bildzeit an. Geht schnell runter, versucht nach
 * längerer Ruhe einmal hochzugehen und bleibt unten, wenn das wieder ruckelt.
 *
 * Bringt selbst die unterste Stufe nichts, liegt es nicht an der Auflösung, sondern etwa an
 * einem 30-Hz-Bildschirm oder einer Fernsitzung. Dann gilt wieder die Ausgangsstufe.
 */
export class QualityGovernor {
  level: number;
  private readonly times: number[] = [];
  private smoothFrames = 0;
  private ceiling = 0;
  private raisedTo = -1;
  private baseline: { level: number; ms: number } | null = null;
  private locked = false;

  /** Angestrebte Bildzeit in ms. */
  readonly goal: number;
  readonly budget: number;
  private readonly tooSlow: number;
  private readonly smooth: number;

  /** `period` ist der Bildtakt des Bildschirms in ms. Schneller als 60 Hz ist kein Ziel. */
  constructor(start = 1, period = 1000 / 60) {
    this.level = start;
    this.goal = Math.max(1000 / 60, period);
    this.budget = Math.min(START_BUDGET, this.goal * 0.9);
    this.tooSlow = this.goal * 1.17;
    this.smooth = this.goal * 1.06;
  }

  /** Macht die aktuelle Stufe zur besten, die später erlaubt ist. So bleibt die Reserve vom Start erhalten. */
  settle(): void {
    this.ceiling = this.level;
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
    if (this.locked) {
      if (median < this.baseline!.ms * 1.4) return false;
      this.locked = false;
      this.baseline = null;
    }
    if (median > this.tooSlow && this.level === LEVELS.length - 1 && this.baseline && median > this.baseline.ms * 0.9) {
      this.level = this.baseline.level;
      this.locked = true;
      return true;
    }
    if (median > this.tooSlow && this.level < LEVELS.length - 1) {
      this.baseline ??= { level: this.level, ms: median };
      if (this.raisedTo === this.level) this.ceiling = this.level + 1;
      this.level += median > 34 && this.level < LEVELS.length - 2 ? 2 : 1;
      this.smoothFrames = 0;
      return true;
    }
    this.smoothFrames = median < this.smooth ? this.smoothFrames + WINDOW : 0;
    if (this.smoothFrames >= RETRY_AFTER && this.level > Math.max(1, this.ceiling)) {
      this.level--;
      this.raisedTo = this.level;
      this.smoothFrames = 0;
      return true;
    }
    return false;
  }
}

/** Misst den Bildtakt, solange noch nichts gezeichnet wird. */
export function measureRefresh(frames = 14): Promise<number> {
  return new Promise((resolve) => {
    const stamps: number[] = [];
    const done = () => {
      const gaps = stamps.slice(3).map((t, i) => t - stamps[i + 2]!).sort((a, b) => a - b);
      resolve(gaps[gaps.length >> 1] ?? 1000 / 60);
    };
    // Im Hintergrund-Tab kommt kein Bild. Dann nach kurzer Zeit mit 60 Hz weitermachen.
    const timer = setTimeout(done, 1200);
    const tick = (now: number) => {
      stamps.push(now);
      if (stamps.length < frames) requestAnimationFrame(tick);
      else {
        clearTimeout(timer);
        done();
      }
    };
    requestAnimationFrame(tick);
  });
}
