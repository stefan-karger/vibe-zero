import type { ShipInput } from '../sim/ship-sim';
import type { Choice } from './drivers';
import type { Device } from './stage';
import type { TouchPads } from './touch';

const KEYS: Record<string, string> = {
  KeyW: 'throttle', ArrowUp: 'throttle',
  KeyS: 'brake', ArrowDown: 'brake',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  KeyQ: 'leanLeft', KeyE: 'leanRight',
  ShiftLeft: 'drift', ShiftRight: 'drift',
  Space: 'boost', KeyR: 'reset', Escape: 'leave', Enter: 'enter', NumpadEnter: 'enter',
};
/** In der Auswahl der Strecke geht es auch mit diesen Tasten los. */
const ALSO_ENTER = ['throttle', 'boost', 'enter'];
/** So weit muss ein Finger wischen, damit es kein Tippen mehr ist, in Pixeln. */
const SWIPE = 40;

const DEADZONE = 0.12;

/** Tastatur, Gamepad (Standardbelegung) und Touch. Flanken für Boost und Reset. */
export class InputReader {
  /** Womit zuletzt gesteuert wurde. Am Anfang entscheidet, ob das Gerät mit dem Finger bedient wird. */
  device: Device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys';
  private readonly pads: TouchPads;
  private readonly held = new Set<string>();
  private boostEdge = false;
  private resetEdge = false;
  private padBoost = false;
  private padReset = false;
  private pick: -1 | 0 | 1 = 0;
  private padPick: -1 | 0 | 1 = 0;
  private enterEdge = false;
  private leaveEdge = false;
  private backEdge = false;
  private padEnter = false;
  private padLeave = false;
  private padBack = false;
  private tap: -1 | 0 | 1 | null = null;

  constructor(pads: TouchPads, view: HTMLElement, target: Window = window) {
    this.pads = pads;
    // Auswahl der Strecke: Das linke und das rechte Drittel des Bildes blättern, wischen geht auch. Die Mitte gehört der Maus
    let from = NaN;
    view.addEventListener('pointerdown', (e) => { if (e.button === 0) from = e.clientX; });
    view.addEventListener('pointerup', (e) => {
      const box = view.getBoundingClientRect();
      const u = (e.clientX - box.left) / box.width;
      const way = e.clientX - from;
      from = NaN;
      if (Math.abs(way) > SWIPE) this.tap = way < 0 ? 1 : -1;
      else if (Number.isFinite(way)) this.tap = u < 0.33 ? -1 : u > 0.67 ? 1 : e.pointerType === 'mouse' ? 0 : null;
    });
    target.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') this.device = 'touch'; }, true);
    target.addEventListener('keydown', (e) => {
      const action = KEYS[e.code];
      if (!action || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      this.device = 'keys';
      if (e.repeat) return;
      this.held.add(e.code);
      if (action === 'boost') this.boostEdge = true;
      if (action === 'reset') this.resetEdge = true;
      if (ALSO_ENTER.includes(action)) this.enterEdge = true;
      if (action === 'leave') this.leaveEdge = true;
      if (action === 'left') this.pick = -1;
      if (action === 'right') this.pick = 1;
    });
    target.addEventListener('keyup', (e) => this.held.delete(e.code));
    target.addEventListener('blur', () => this.held.clear());
  }

  private is(action: string): boolean {
    for (const code of this.held) if (KEYS[code] === action) return true;
    return false;
  }

  /** Füllt `out` für dieses Bild. Boost ist eine Flanke und gilt nur für den ersten Tick. */
  read(out: ShipInput, grounded: boolean): ShipInput {
    out.throttle = this.is('throttle') ? 1 : 0;
    out.brake = this.is('brake') ? 1 : 0;
    out.steer = (this.is('right') ? 1 : 0) - (this.is('left') ? 1 : 0);
    out.leanLeft = this.is('leanLeft');
    out.leanRight = this.is('leanRight');
    out.drift = this.is('drift');
    out.boost = this.boostEdge;
    this.boostEdge = false;

    const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard');
    if (pad) {
      const b = (i: number) => pad.buttons[i]?.pressed ?? false;
      const x = pad.axes[0] ?? 0;
      if (Math.abs(x) > DEADZONE) {
        const m = (Math.abs(x) - DEADZONE) / (1 - DEADZONE);
        out.steer = Math.sign(x) * Math.pow(m, 1.35);
      }
      if (b(14)) out.steer = -1;
      if (b(15)) out.steer = 1;
      const pick = x < -0.5 || b(14) ? -1 : x > 0.5 || b(15) ? 1 : Math.abs(x) < 0.3 ? 0 : this.padPick;
      if (pick && pick !== this.padPick) this.pick = pick;
      this.padPick = pick;
      out.throttle = Math.max(out.throttle, b(0) ? 1 : 0, pad.buttons[7]?.value ?? 0);
      out.brake = Math.max(out.brake, b(1) ? 1 : 0, pad.buttons[6]?.value ?? 0);
      out.leanLeft ||= b(4);
      out.leanRight ||= b(5);
      out.drift ||= b(3);
      if (b(2) && !this.padBoost) out.boost = true;
      this.padBoost = b(2);
      if (b(9) && !this.padReset) this.resetEdge = true;
      this.padReset = b(9);
      const enter = b(0) || b(9);
      if (enter && !this.padEnter) this.enterEdge = true;
      this.padEnter = enter;
      if (b(8) && !this.padLeave) this.leaveEdge = true;
      this.padLeave = b(8);
      if (b(1) && !this.padBack) this.backEdge = true;
      this.padBack = b(1);
      if (Math.abs(x) > 0.3 || pad.buttons.some((button) => button.pressed)) this.device = 'pad';
    }
    if (this.device === 'touch') this.pads.read(out, grounded);
    return out;
  }

  /** Ein Druck nach links oder rechts zählt genau einmal, für die Auswahl in der Aufstellung. */
  takePick(): -1 | 0 | 1 {
    const p = this.pick;
    this.pick = 0;
    return p;
  }

  /** Wohin ins Bild getippt oder geklickt wurde: links, rechts oder mit der Maus in die Mitte. Wischen zählt wie Blättern. */
  takeTap(): -1 | 0 | 1 | null {
    const t = this.tap;
    this.tap = null;
    return t;
  }

  /** In der Auswahl der Strecke: Diese soll es sein. */
  takeEnter(): boolean {
    const e = this.pads.takeEnter() || this.enterEdge;
    this.enterEdge = false;
    return e;
  }

  /** Zurück zur Auswahl der Strecke. Die B-Taste zählt nur im `rest`, in der Fahrt bremst sie. */
  takeLeave(rest: boolean): boolean {
    const leave = this.leaveEdge || this.pads.takeLeave() || (rest && this.backEdge);
    this.leaveEdge = this.backEdge = false;
    return leave;
  }

  /** Am Touchscreen wird die Klasse direkt angetippt. */
  takeChoice(): Choice | null {
    return this.pads.takeChoice();
  }

  takeReset(): boolean {
    const r = this.pads.takeReset() || this.resetEdge;
    this.resetEdge = false;
    return r;
  }
}
