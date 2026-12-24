/** Anordnung der Anzeigen: `wide` am Rechner, `flat` für flache Bildschirme und Handys quer, `tall` für hochkant. */
export type Layout = 'wide' | 'flat' | 'tall';

/** Womit gerade gesteuert wird. Danach richten sich Hinweise und Bedienfeld. */
export type Device = 'keys' | 'touch' | 'pad';

/** So viele rem muss die Bühne in der Breite und Höhe mindestens fassen. Darunter wird die Schrift nicht kleiner, siehe LEAST. */
const ROOM = { flat: [96, 44], tall: [52, 58] } as const;
/** Kleinstes rem in Pixeln. Die kleinste Schrift hat 1,5 rem. */
const LEAST = 6.7;

/**
 * Der Teil des Bildschirms, auf dem gespielt wird. Am Rechner ist das alles. Hochkant am Handy liegt darunter ein
 * Bedienfeld, damit die Daumen das Bild nicht verdecken. Größe, Anordnung und Schrift kommen von hier.
 */
export class Stage {
  width = 1;
  height = 1;
  /** Schriftgröße der Seite in Pixeln, wächst mit der Bühne. */
  rem = 10;
  layout: Layout = 'wide';
  device: Device;
  /** Hochkant ohne Bedienfeld: Der Startbildschirm füllt alles. */
  bare = false;
  /** Größe des Bildes im Rennen als Anteil der jetzigen. Unter 1 nur, solange `bare` das Bedienfeld weglässt. */
  share = 1;
  /** Ein Handy, kein Tablet und kein Rechner. */
  phone = false;
  /** Aussparungen des Geräts: Kamera, runde Ecken, Leiste zum Wischen. */
  readonly inset = { top: 0, right: 0, bottom: 0, left: 0 };
  private readonly root: HTMLElement;
  private readonly box: HTMLElement;

  constructor(root: HTMLElement, box: HTMLElement, device: Device) {
    this.root = root;
    this.box = box;
    this.device = device;
    this.measure();
  }

  /** Hat sich seit der letzten Messung etwas verschoben? */
  get stale(): boolean {
    return this.box.clientWidth !== this.width || this.box.clientHeight !== this.height;
  }

  measure(): void {
    const { root, box, inset, device } = this;
    // Mit Touch kommen Daumen ins Spiel: Bedienfeld hochkant, freie Ecken quer
    const touch = device === 'touch';
    root.dataset.device = device;
    const upright = root.clientWidth < root.clientHeight;
    this.phone = touch && Math.min(root.clientWidth, root.clientHeight) < 600;
    const deck = touch && upright;
    root.dataset.deck = String(deck);
    const played = box.clientHeight;
    if (deck && this.bare) root.dataset.deck = 'false';
    this.width = box.clientWidth;
    this.height = box.clientHeight;
    this.share = played / this.height || 1;
    this.layout = upright ? 'tall' : touch || this.height < 480 || this.width < 760 ? 'flat' : 'wide';
    root.dataset.layout = this.layout;
    const safe = getComputedStyle(box);
    inset.top = parseFloat(safe.paddingTop) || 0;
    inset.right = parseFloat(safe.paddingRight) || 0;
    inset.left = parseFloat(safe.paddingLeft) || 0;
    inset.bottom = ((!deck || this.bare) && parseFloat(safe.paddingBottom)) || 0;
    const page = document.documentElement;
    if (this.layout === 'wide') {
      page.style.fontSize = '';
      this.rem = parseFloat(getComputedStyle(page).fontSize);
    } else {
      const [across, down] = ROOM[this.layout];
      this.rem = Math.max(LEAST, Math.min((this.width - inset.left - inset.right) / across, (this.height - inset.top - inset.bottom) / down));
      page.style.fontSize = `${this.rem}px`;
    }
  }
}
