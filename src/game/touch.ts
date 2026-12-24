import type { ShipInput } from '../sim/ship-sim';
import { CHOICES, type Choice } from './drivers';

/** So viele Pixel zieht der Daumen vom Aufsetzpunkt bis zum vollen Einschlag. */
const REACH = 48;
/** Ab hier kommt der Seitenschub dazu, darunter geht er wieder aus. In Anteilen des vollen Einschlags. */
const LEAN_ON = 1.3;
const LEAN_OFF = 1.15;
/** Weiter hinaus wandert der Aufsetzpunkt mit, damit der Weg zurück kurz bleibt. */
const FAR = 1.5;
/** Ab diesem Einschlag wird aus der Bremse der Drift. */
const DRIFT_FROM = 0.25;

/** Weg des Daumens -> Einschlag. Nahe der Mitte feiner. */
export function steerFrom(u: number): number {
  const m = Math.min(1, Math.max(0, (Math.abs(u) - 0.05) / 0.95));
  return Math.sign(u) * m ** 1.3;
}

/** Was gerade zu tun ist: Strecke wählen, Gleiter wählen, warten in der Aufstellung, fahren, im Ziel. Danach richtet sich die große Taste. */
export type Stand = 'title' | 'pick' | 'hangar' | 'wait' | 'run' | 'done';
const WORD: Record<Stand, string> = { title: 'Start', pick: 'Next', hangar: 'Race', wait: 'Start', run: 'Boost', done: 'Again' };

/** Was angetippt wurde. */
export interface Taps { boost: boolean; reset: boolean; enter: boolean; leave: boolean; choice: Choice | null }
const NOTHING: Taps = { boost: false, reset: false, enter: false, leave: false, choice: null };

/**
 * Steuerung mit den Daumen. Gas gibt der Gleiter selbst. Links lenkt ein Schieber, der dort entsteht, wo der Daumen aufsetzt.
 * Rechts liegen Boost und Bremse. Mehrere Finger zugleich, jeder gehört dem Feld, auf dem er aufgesetzt hat.
 */
export class TouchPads {
  stand: Stand = 'wait';
  /** Losgefahren, ab dann steht das Gas. */
  go = false;
  steer = 0;
  lean: -1 | 0 | 1 = 0;
  private readonly root: HTMLElement;
  private readonly zone: HTMLElement;
  private readonly grip: HTMLElement;
  private readonly knob: HTMLElement;
  private readonly word: HTMLElement;
  private readonly words: HTMLElement[];
  private readonly fingers = new Map<number, string>();
  /** Aufsetzpunkt, linker Rand des Lenkfelds und Höhe der Schiene darin. */
  private origin = 0;
  private left = 0;
  private line = 0;
  private held = false;
  /** Unterbrochen, etwa durch einen Anruf: Das Gas geht erst mit der nächsten Berührung wieder an. */
  private away = false;
  private place = '';
  private drifting = false;
  private readonly taps: Taps = { ...NOTHING };
  private shown: Stand | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    const find = (name: string): HTMLElement => root.querySelector<HTMLElement>(name)!;
    this.zone = find('.steer');
    this.grip = find('.grip');
    this.knob = find('.knob');
    this.word = find('.go b');
    this.words = CHOICES.map((c) => find(`[data-pad='${c}']`));
    root.addEventListener('pointerdown', (e) => this.down(e));
    root.addEventListener('pointermove', (e) => { if (this.fingers.get(e.pointerId) === 'steer') this.drag(e.clientX); });
    // Am Fenster, falls der Browser den Finger nicht festhält und er außerhalb loslässt
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) window.addEventListener(end, (e) => this.up(e.pointerId, end === 'pointerup'));
    // Vollbild gibt es erst beim Loslassen, vorher zählt es für den Browser nicht als Absicht
    find('.whole').addEventListener('pointerup', () => { document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {}); });
    const app = matchMedia('(display-mode: fullscreen), (display-mode: standalone)');
    const wide = (): void => { root.dataset.full = String(Boolean(document.fullscreenEnabled) && !document.fullscreenElement && !app.matches); };
    document.addEventListener('fullscreenchange', wide);
    wide();
    // Anruf, Wischgeste, anderer Tab: nichts bleibt hängen
    const leave = (): void => { this.release(); this.away = true; };
    window.addEventListener('blur', leave);
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', leave);
    // Kein Zoomen beim Doppeltippen, keine Lupe, kein Menü beim Halten, kein Zurückwischen
    const mine = (e: Event): void => { if (root.dataset.device === 'touch' && e.cancelable) e.preventDefault(); };
    for (const name of ['touchstart', 'touchmove', 'gesturestart', 'contextmenu']) root.addEventListener(name, mine, { passive: false });
  }

  private down(e: PointerEvent): void {
    if (e.pointerType === 'mouse') return;
    this.away = false;
    const target = (e.target as Element).closest<HTMLElement>('[data-pad]');
    if (!target) return;
    const pad = target.dataset.pad!;
    // Ein zweiter Finger auf demselben Feld zählt nicht
    if ([...this.fingers.values()].includes(pad)) return;
    this.fingers.set(e.pointerId, pad);
    // iPhones lehnen das bei Systemgesten ab. Dann geht es ohne, losgelassen wird am Fenster
    try { target.setPointerCapture(e.pointerId); } catch { /* siehe oben */ }
    target.classList.add('held');
    if (pad === 'steer') {
      this.origin = e.clientX;
      const box = this.zone.getBoundingClientRect();
      this.left = box.left;
      this.line = e.clientY - box.top;
      this.put();
      this.drag(e.clientX);
    } else if (pad === 'go') {
      if (this.stand === 'wait') this.go = true;
      else if (this.stand === 'pick' || this.stand === 'hangar') this.taps.enter = true;
      else if (this.stand === 'done') this.taps.reset = true;
      else this.taps.boost = true;
      navigator.vibrate?.(12);
    } else if (pad === 'brake') this.held = true;
    else if (pad === 'reset') this.taps.reset = true;
  }

  /** Legt die Schiene unter den Daumen. */
  private put(): void {
    this.grip.style.transform = `translate(${(this.origin - this.left).toFixed(0)}px, ${this.line.toFixed(0)}px)`;
  }

  private drag(x: number): void {
    let u = (x - this.origin) / REACH;
    if (Math.abs(u) > FAR) {
      this.origin = x - Math.sign(u) * FAR * REACH;
      u = Math.sign(u) * FAR;
      this.put();
    }
    this.steer = steerFrom(u);
    const side = Math.sign(u) as -1 | 0 | 1;
    const lean = Math.abs(u) > (this.lean === side ? LEAN_OFF : LEAN_ON) ? side : 0;
    if (lean !== this.lean) {
      this.lean = lean;
      this.zone.dataset.lean = String(lean);
      if (lean) navigator.vibrate?.(8);
    }
    this.knob.style.transform = `translateX(${(u * REACH).toFixed(1)}px)`;
  }

  /** `lifted`: der Finger ging weg, nichts hat ihn unterbrochen. */
  private up(id: number, lifted = false): void {
    const pad = this.fingers.get(id);
    if (!pad) return;
    this.fingers.delete(id);
    this.root.querySelector(`[data-pad='${pad}']`)!.classList.remove('held');
    if (pad === 'brake') this.held = this.drifting = false;
    // Gewählt wird beim Loslassen, erst dann gibt der Browser den Ton dazu frei
    if (lifted && pad === 'tracks') this.taps.leave = true;
    if (lifted && CHOICES.includes(pad as Choice)) this.taps.choice = pad as Choice;
    if (pad !== 'steer') return;
    this.steer = this.lean = 0;
    this.zone.dataset.lean = '0';
    this.grip.style.transform = this.knob.style.transform = '';
  }

  release(): void {
    for (const id of [...this.fingers.keys()]) this.up(id);
  }

  /**
   * Legt die Tippflächen über die vier Wörter der Auswahl. Rechtecke in Pixeln ab der Ecke der Bühne. `place` nennt Anordnung
   * und Breite: Erst wenn sich daran etwas ändert, liegen die Felder woanders und die Finger verlieren den Halt.
   */
  layout(boxes: readonly { x: number; y: number; width: number; height: number }[], place: string): void {
    if (place !== this.place) this.release();
    this.place = place;
    boxes.forEach((b, i) => Object.assign(this.words[i]!.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.width}px`, height: `${b.height}px` }));
  }

  /** Ergänzt die Steuerung für dieses Bild. */
  steerInto(out: ShipInput, grounded: boolean): void {
    if (this.steer) out.steer = this.steer;
    out.leanLeft ||= this.lean < 0;
    out.leanRight ||= this.lean > 0;
    // Mit Einschlag wird aus der Bremse der Drift und bleibt es, bis der Daumen loslässt oder der Gleiter abhebt. In der Luft gleitet sie
    if (!grounded) this.drifting = false;
    else if (this.held && Math.abs(this.steer) > DRIFT_FROM) this.drifting = true;
    if (this.drifting) out.drift = true;
    else if (this.held) out.brake = 1;
    if (this.go && !this.away && !out.brake) out.throttle = 1;
  }

  /** Legt dazu, was seit dem letzten Bild angetippt wurde. */
  collect(into: Taps): void {
    const { taps } = this;
    into.boost ||= taps.boost;
    into.reset ||= taps.reset;
    into.enter ||= taps.enter;
    into.leave ||= taps.leave;
    into.choice = taps.choice;
    Object.assign(taps, NOTHING);
  }

  /** Beschriftet die große Taste. Schreibt nur bei Änderung ins DOM. */
  update(): void {
    if (this.shown === this.stand) return;
    this.shown = this.stand;
    this.root.dataset.stand = this.stand;
    this.word.textContent = WORD[this.stand];
    this.word.parentElement!.ariaLabel = WORD[this.stand];
  }
}
