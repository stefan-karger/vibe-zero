/** So lange blendet sie ab, bis dahinter etwas geschieht, in Sekunden. Wie weich das aussieht, steht bei .curtain in style.css. */
const CLOSING = 0.28;

/** Blendet ab, tut im Dunkeln etwas und blendet wieder auf. */
export class Curtain {
  private work: (() => void) | null = null;
  private left = 0;
  private readonly fade: (on: boolean) => void;

  constructor(fade: (on: boolean) => void) {
    this.fade = fade;
  }

  /** Sie geht gerade zu, was dahinter geschehen soll, steht noch aus. */
  get closing(): boolean {
    return this.work !== null;
  }

  /** Beginnt von vorn, auch wenn sie schon zugeht. Was vorher geschehen sollte, entfällt. */
  close(work: () => void): void {
    this.work = work;
    this.left = CLOSING;
    this.fade(true);
  }

  /** Tut im Dunkeln noch mehr. Ist sie offen, geht sie dafür zu. */
  add(more: () => void): void {
    const { work } = this;
    if (work) this.work = () => { work(); more(); };
    else this.close(more);
  }

  /** Doch nicht: Geht wieder auf, ohne dass etwas geschieht. */
  cancel(): void {
    this.work = null;
    this.fade(false);
  }

  /** Einmal je Bild. True, wenn sie gerade zu war und dahinter etwas geschehen ist. */
  update(dt: number): boolean {
    const { work } = this;
    if (!work || (this.left -= dt) > 0) return false;
    this.work = null;
    work();
    this.fade(false);
    return true;
  }
}
