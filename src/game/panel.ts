import type { Presses } from './input';
import type { Device } from './stage';
import type { TouchPads } from './touch';

/** Was zur Wahl steht. Am Touchscreen liegt das erste auf der großen Taste, dort steht dann `short`. */
export interface Option { id: string; text: string; short?: string }

/** Was gerade über dem Bild liegt. Danach richtet style.css, was von der Anzeige bleibt und ob das Bild dahinter unscharf ist. */
export type PanelKind = 'none' | 'pause' | 'count' | 'result' | 'table' | 'honor';

/** Fläche für alles, was nicht zur Fahrt gehört: Pause, Ergebnis, Zwischenstand und Siegerehrung. Dazu gehört höchstens eine Reihe Worte, von denen eines gewählt wird. */
export class Panel {
  private readonly root: HTMLElement;
  private readonly box: HTMLElement;
  private readonly body: HTMLElement;
  private readonly row: HTMLElement;
  private readonly pads: TouchPads;
  private readonly onMove: () => void;
  private options: readonly Option[] = [];
  private at = 0;
  /** Angetippt oder angeklickt seit dem letzten Bild. */
  private tapped = -1;
  /** So lange zählt noch kein Druck, in Sekunden. */
  private lock = 0;

  /** `onMove` läuft, wenn ein anderes Wort an der Reihe ist. */
  constructor(root: HTMLElement, pads: TouchPads, onMove: () => void) {
    this.root = root;
    this.pads = pads;
    this.onMove = onMove;
    this.box = root.querySelector<HTMLElement>('#panel')!;
    this.body = document.createElement('div');
    this.row = document.createElement('div');
    this.body.className = 'body';
    this.row.className = 'choices';
    this.box.append(this.body, this.row);
    this.row.addEventListener('pointerup', (e) => { if (e.button === 0) this.tapped = [...this.row.children].indexOf((e.target as Element).closest('button')!); });
    this.hide();
  }

  /** `lock`: So viele Sekunden lang zählt noch nichts. Wer eben noch gefahren ist, hat die Finger auf den Tasten. */
  show(kind: PanelKind, html = '', options: readonly Option[] = [], lock = 0): void {
    this.root.dataset.panel = kind;
    this.body.innerHTML = html;
    this.options = options;
    this.at = 0;
    this.tapped = -1;
    this.lock = lock;
    this.row.innerHTML = options.map(({ text }) => `<button tabindex="-1"><span>${text}</span></button>`).join('');
    if (options[0]) this.pads.menu(options[0].short ?? options[0].text);
    this.mark();
  }

  hide(): void {
    this.show('none');
  }

  /** Zählt ein Druck schon? Gilt auch für Esc, das hier niemand auswertet. */
  get ready(): boolean {
    return this.lock <= 0;
  }

  /** Einmal je Bild. Kurzname von dem, was gewählt wurde, sonst null. */
  update(dt: number, { step, rise, sure }: Presses): string | null {
    const { tapped, options } = this;
    this.tapped = -1;
    if ((this.lock -= dt) > 0) return null;
    if (tapped >= 0) return options[tapped]?.id ?? null;
    if (sure) return options[this.at]?.id ?? null;
    const to = Math.max(0, Math.min(options.length - 1, this.at + (step || rise)));
    if (to === this.at) return null;
    this.at = to;
    this.mark();
    this.onMove();
    return null;
  }

  /** Am Touchscreen liegen die übrigen Worte bei den Tasten für die Daumen. */
  layout(device: Device): void {
    const touch = device === 'touch';
    const home = touch ? this.root.querySelector('#pads')! : this.box;
    if (this.row.parentElement !== home) home.append(this.row);
    if (!touch) return;
    this.at = 0; // die große Taste nimmt immer das erste
    this.mark();
  }

  private mark(): void {
    [...this.row.children].forEach((b, i) => b.classList.toggle('on', i === this.at));
  }
}
