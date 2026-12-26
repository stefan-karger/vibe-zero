/** 0 = genug Energie, 1 = niedrig, 2 = kritisch. */
export type AlarmLevel = 0 | 1 | 2;

/** Ab welchem Anteil der Energie eine Stufe beginnt und ab welchem sie endet. Der Abstand verhindert Flackern an der Schwelle. `rate` = Pulse je Sekunde, weich und unter drei, damit niemand davon Beschwerden bekommt. */
const LOW = { on: 0.25, off: 0.28, rate: 1.1 } as const;
/** Gleich ist es vorbei. Das gilt auch für die Gegner: Ihnen sieht man nur diese Stufe an. */
export const CRITICAL = { on: 0.1, off: 0.13, rate: 2.1 } as const;
const STAGES = [LOW, CRITICAL] as const;

/** Warnung bei wenig Energie. Anzeige und Gleiter pulsieren im selben Takt. */
export class EnergyAlarm {
  level: AlarmLevel = 0;
  /** 0 im Tal, 1 auf dem Gipfel, dazwischen ein Sinus. */
  pulse = 0;
  /** Die Stufe ist in diesem Schritt gestiegen. */
  raised = false;
  private phase = 0;

  /** `share` = Anteil der Energie. Beim Laden schweigt die Warnung, dann zeigt Grün, dass Hilfe da ist. */
  update(share: number, recharging: boolean, dt: number): void {
    const before = this.level;
    const holds = (stage: 0 | 1): boolean => share <= (before > stage ? STAGES[stage].off : STAGES[stage].on);
    this.level = recharging || share <= 0 ? 0 : holds(1) ? 2 : holds(0) ? 1 : 0;
    this.raised = this.level > before;
    // Jede neue Stufe beginnt auf dem Gipfel, damit sie sofort auffällt
    this.phase = this.raised ? 0.5 : (this.phase + (this.level ? STAGES[this.level - 1]!.rate : 0) * dt) % 1;
    this.pulse = this.level ? 0.5 - 0.5 * Math.cos(this.phase * 2 * Math.PI) : 0;
  }

  reset(): void {
    this.level = 0;
    this.pulse = 0;
    this.raised = false;
  }
}
