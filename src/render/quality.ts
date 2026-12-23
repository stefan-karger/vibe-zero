export interface QualityLevel {
  /** Anteil der echten Bildpunkte je Richtung, 1 = so fein wie der Bildschirm. */
  scale: number;
}

export const LEVELS: readonly QualityLevel[] = [1, 0.92, 0.85, 0.77, 0.7, 0.63, 0.56, 0.5, 0.45, 0.4, 0.35].map((scale) => ({ scale }));

/** Feiner als 4K wird nie gerechnet, gröber als diese Höhe auch nicht. */
const MOST_PIXELS = 3840 * 2160;
const LEAST_HEIGHT = 540;

/** Am Handy sieht man mehr als zwei Bildpunkte je CSS-Pixel nicht, sie kosten nur Strom und Wärme. */
const PHONE_RATIO = 2;

/** Echte Bildpunkte je CSS-Pixel bei voller Auflösung. */
export function fullRatio(width: number, height: number, devicePixelRatio: number, phone = false): number {
  return Math.min(phone ? Math.min(PHONE_RATIO, devicePixelRatio) : devicePixelRatio, Math.sqrt(MOST_PIXELS / Math.max(1, width * height)));
}

/** Gröbste Stufe, die auf diesem Bildschirm noch ansehnlich ist. `height` in echten Bildpunkten, `least` die kleinste davon. */
export function lastLevel(height: number, least = LEAST_HEIGHT): number {
  let i = LEVELS.length - 1;
  while (i > 0 && height * LEVELS[i]!.scale < Math.min(LEAST_HEIGHT, least) - 1) i--;
  return i;
}

/** Passt eine Stufe mit so vielen ms je Bild ins Budget? */
export function fits(ms: number, level: number, period: number): boolean {
  const coarse = Math.min(1, Math.max(0, (0.85 - LEVELS[level]!.scale) / 0.35));
  return ms <= Math.min(START_BUDGET + (START_BUDGET_COARSE - START_BUDGET) * coarse, period * 0.9);
}

/**
 * Feinste Stufe, die ins Budget passt. Die Kosten wachsen fast genau mit der Zahl der Bildpunkte: Zwei Messungen auf groben
 * Stufen sagen die übrigen voraus, das erspart einer schwachen Grafikkarte die Messung in voller Auflösung. Die Vorhersage
 * wird nachgemessen. `measure` liefert ms je Bild einer Stufe.
 */
export function pickLevel(measure: (level: number) => number, period: number, last: number): number {
  const area = (i: number): number => LEVELS[i]!.scale ** 2;
  if (last === 0) return 0;
  const second = Math.max(0, last - 3);
  const low = measure(last);
  if (!fits(low, last, period)) return last;
  const perArea = Math.max(1e-6, (measure(second) - low) / (area(second) - area(last)));
  let level = 0;
  while (level < last && !fits(low + perArea * (area(level) - area(last)), level, period)) level++;
  while (level < last && level !== second && !fits(measure(level) / 1.04, level, period)) level++;
  return level;
}

/**
 * Renderzeit in ms, die beim Start höchstens anfallen darf. Lässt Luft für Ton und Spitzen. Auf feinen Bildschirmen mit
 * schwacher Grafik etwas mehr: Unter der halben Auflösung fällt jeder fehlende Bildpunkt auf.
 */
const START_BUDGET = 8;
const START_BUDGET_COARSE = 10;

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
  private readonly tooSlow: number;
  private readonly smooth: number;
  /** Gröbste erlaubte Stufe, hängt vom Bildschirm ab. */
  last = LEVELS.length - 1;
  /** Während der Fahrt musste schon einmal eine Stufe herunter. */
  lowered = false;

  /** `period` ist der Bildtakt des Bildschirms in ms. Schneller als 60 Hz ist kein Ziel. */
  constructor(start = 1, period = 1000 / 60) {
    this.level = start;
    this.goal = Math.max(1000 / 60, period);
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
    if (median > this.tooSlow && this.level >= this.last && this.baseline && median > this.baseline.ms * 0.9) {
      this.level = this.baseline.level;
      this.locked = true;
      return true;
    }
    if (median > this.tooSlow && this.level < this.last) {
      this.lowered = true;
      this.baseline ??= { level: this.level, ms: median };
      if (this.raisedTo === this.level) this.ceiling = this.level + 1;
      // Je weiter daneben, desto größer der Schritt. Etwas zaghaft, denn der Bildtakt rundet die Zeiten auf.
      const aim = LEVELS[this.level]!.scale * Math.sqrt(this.goal / median) * 1.15;
      do this.level++; while (this.level < this.last && LEVELS[this.level]!.scale > aim);
      this.smoothFrames = 0;
      return true;
    }
    this.smoothFrames = median < this.smooth ? this.smoothFrames + WINDOW : 0;
    if (this.smoothFrames >= RETRY_AFTER && this.level > this.ceiling) {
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
