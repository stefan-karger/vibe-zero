import type { ShipInput } from '../sim/ship-sim';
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
/** In den Auswahlen geht es auch mit diesen Tasten los. Wo es ein Oben und Unten gibt, gehört W dorthin, dort gilt `sure`. */
const ALSO_ENTER = ['throttle', 'boost', 'enter'];
const SURE = ['boost', 'enter'];
/** So weit muss ein Finger wischen, damit es kein Tippen mehr ist, in Pixeln. */
const SWIPE = 40;

/** Diese Tasten gehören dem Browser, dem System oder dem Ton. Esc heißt überall zurück. */
const SILENT = /^(Escape|KeyM|Tab|F\d+|Shift|Control|Alt|Meta|CapsLock|NumLock|ScrollLock|Print|Pause|Audio|Volume|Media|ContextMenu)/;

const DEADZONE = 0.12;
/** Tasten am Gamepad, die beim Drücken zählen, als Bits ihrer Nummern. */
const PAD = { a: 1 << 0, b: 1 << 1, x: 1 << 2, back: 1 << 8, start: 1 << 9, up: 1 << 12, down: 1 << 13, left: 1 << 14, right: 1 << 15 } as const;

const NOTHING: Presses & { boost: boolean } = { any: false, step: 0, rise: 0, tap: null, enter: false, sure: false, leave: false, back: false, pause: false, reset: false, boost: false };

/** Was in diesem Bild neu gedrückt wurde. Jeder Druck zählt genau einmal, auch wenn die Taste liegen bleibt. */
export interface Presses {
  /** Irgendetwas, für den Startbildschirm. */
  any: boolean;
  /** Nach links oder rechts. */
  step: -1 | 0 | 1;
  /** Nach oben (-1) oder unten (1). */
  rise: -1 | 0 | 1;
  /** Wohin ins Bild getippt oder geklickt wurde: links, rechts oder mit der Maus in die Mitte. Wischen zählt wie Blättern. */
  tap: -1 | 0 | 1 | null;
  /** Diese soll es sein. */
  enter: boolean;
  /** Dasselbe, aber ohne W und Pfeil nach oben. */
  sure: boolean;
  /** Zurück, in der Fahrt die Pause. */
  leave: boolean;
  /** Die B-Taste am Gamepad: heißt „zurück“, wo sie nicht bremst. */
  back: boolean;
  /** Die Start-Taste am Gamepad: hält das Rennen an. In den Auswahlen zählt sie wie A. */
  pause: boolean;
  /** Neustart, nur an der Tastatur. Sonst geht es über die Pause. */
  reset: boolean;
}

/** Tastatur, Gamepad (Standardbelegung) und Touch: einmal je Bild poll(), wer fährt, holt sich danach mit drive() die Steuerung. */
export class InputReader {
  /** Womit zuletzt gesteuert wurde. Am Anfang entscheidet, ob das Gerät mit dem Finger bedient wird. */
  device: Device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys';
  private readonly pads: TouchPads;
  private readonly held = new Set<string>();
  /** Sammelt bis zum nächsten poll(), dann tauschen die beiden. */
  private next = { ...NOTHING };
  private last = { ...NOTHING };
  /** Boost in diesem Bild gedrückt und noch nicht abgeholt. */
  private boost = false;
  private gamepad: Gamepad | undefined;
  /** Was am Gamepad im letzten Bild gedrückt war: je Taste ein Bit, dazu die Richtung. */
  private padHeld = 0;
  private padStep: -1 | 0 | 1 = 0;
  private padRise: -1 | 0 | 1 = 0;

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
      if (Math.abs(way) > SWIPE) this.next.tap = way < 0 ? 1 : -1;
      else if (Number.isFinite(way)) this.next.tap = u < 0.33 ? -1 : u > 0.67 ? 1 : e.pointerType === 'mouse' ? 0 : null;
    });
    target.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') this.device = 'touch'; }, true);
    target.addEventListener('pointerup', (e) => { if (e.button === 0 && !(e.target as Element).closest?.('button')) this.next.any = true; });
    target.addEventListener('keydown', (e) => {
      if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !SILENT.test(e.code)) this.next.any = true;
      const action = KEYS[e.code];
      if (!action || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      this.device = 'keys';
      if (e.repeat) return;
      this.held.add(e.code);
      if (action === 'boost') this.next.boost = true;
      if (action === 'reset') this.next.reset = true;
      if (ALSO_ENTER.includes(action)) this.next.enter = true;
      if (SURE.includes(action)) this.next.sure = true;
      if (action === 'throttle') this.next.rise = -1;
      if (action === 'brake') this.next.rise = 1;
      if (action === 'leave') this.next.leave = true;
      if (action === 'left') this.next.step = -1;
      if (action === 'right') this.next.step = 1;
    });
    target.addEventListener('keyup', (e) => this.held.delete(e.code));
    target.addEventListener('blur', () => this.held.clear());
  }

  private is(action: string): boolean {
    for (const code of this.held) if (KEYS[code] === action) return true;
    return false;
  }

  /** Einmal je Bild: Was wurde seit dem letzten gedrückt? Die Antwort gilt bis zum nächsten Aufruf. Ohne `gamepad` zählt der nicht, auch nicht für drive(). */
  poll(gamepad = true): Presses {
    this.gamepad = (gamepad && navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard')) || undefined;
    if (this.gamepad) this.watch(this.gamepad);
    const pressed = this.next;
    this.pads.collect(pressed);
    this.boost = pressed.boost;
    this.next = Object.assign(this.last, NOTHING);
    this.last = pressed;
    return pressed;
  }

  /** Nimmt Tasten des Gamepads auf, die eben noch oben waren. */
  private watch({ axes, buttons }: Gamepad): void {
    const { next } = this;
    let held = 0;
    for (let i = 0; i < buttons.length; i++) if (buttons[i]!.pressed) held |= 1 << i;
    const fresh = held & ~this.padHeld;
    this.padHeld = held;
    if (fresh) next.any = true;
    if (fresh & (PAD.a | PAD.start)) next.enter = next.sure = true;
    if (fresh & PAD.b) next.back = true;
    if (fresh & PAD.x) next.boost = true;
    if (fresh & PAD.back) next.leave = true;
    if (fresh & PAD.start) next.pause = true;
    const way = axes[0] ?? 0;
    const step = way < -0.5 || held & PAD.left ? -1 : way > 0.5 || held & PAD.right ? 1 : Math.abs(way) < 0.3 ? 0 : this.padStep;
    if (step && step !== this.padStep) next.step = step;
    this.padStep = step;
    const tilt = axes[1] ?? 0;
    const rise = tilt < -0.5 || held & PAD.up ? -1 : tilt > 0.5 || held & PAD.down ? 1 : Math.abs(tilt) < 0.3 ? 0 : this.padRise;
    if (rise && rise !== this.padRise) next.rise = rise;
    this.padRise = rise;
    if (Math.abs(way) > 0.3 || Math.abs(tilt) > 0.5 || held) this.device = 'pad';
  }

  /** Füllt `out` für dieses Bild. Boost ist eine Flanke und gilt nur für den ersten Tick. */
  drive(out: ShipInput, grounded: boolean): void {
    out.throttle = this.is('throttle') ? 1 : 0;
    out.brake = this.is('brake') ? 1 : 0;
    out.steer = (this.is('right') ? 1 : 0) - (this.is('left') ? 1 : 0);
    out.leanLeft = this.is('leanLeft');
    out.leanRight = this.is('leanRight');
    out.drift = this.is('drift');
    out.boost = this.boost;
    this.boost = false;

    const pad = this.gamepad;
    if (pad) {
      const b = (i: number): boolean => pad.buttons[i]?.pressed ?? false;
      const x = pad.axes[0] ?? 0;
      if (Math.abs(x) > DEADZONE) {
        const m = (Math.abs(x) - DEADZONE) / (1 - DEADZONE);
        out.steer = Math.sign(x) * Math.pow(m, 1.35);
      }
      if (b(14)) out.steer = -1;
      if (b(15)) out.steer = 1;
      out.throttle = Math.max(out.throttle, b(0) ? 1 : 0, pad.buttons[7]?.value ?? 0);
      out.brake = Math.max(out.brake, b(1) ? 1 : 0, pad.buttons[6]?.value ?? 0);
      out.leanLeft ||= b(4);
      out.leanRight ||= b(5);
      out.drift ||= b(3);
    }
    if (this.device === 'touch') this.pads.steerInto(out, grounded);
  }
}
