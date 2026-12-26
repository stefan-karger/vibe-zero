import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readConfig } from '../src/app/config';
import { Curtain } from '../src/app/curtain';
import { InputReader } from '../src/game/input';
import type { TouchPads } from '../src/game/touch';
import { NEUTRAL_INPUT } from '../src/sim/ship-sim';

describe('Adresse', () => {
  it('ohne Angaben: Auswahl, volles Feld, Spiegel an, Qualität frei', () => {
    expect(readConfig('', false)).toEqual({
      world: undefined, direct: false, auto: 'none', rivals: 19, choice: undefined, sound: false, level: null, mirror: true, skip: 0, freeze: false, info: false, brake: 0, hdr: null, energy: 0, pulse: null, blast: null,
    });
  });

  it('eine Strecke oder der Autopilot lassen die Auswahl weg, eine unbekannte nicht', () => {
    expect(readConfig('?track=mirage', false)).toMatchObject({ direct: true, world: { id: 'mirage' } });
    expect(readConfig('?track=mars', false)).toMatchObject({ direct: false, world: undefined });
    expect(readConfig('?auto', false)).toMatchObject({ direct: true, auto: 'race', rivals: 0 });
    expect(readConfig('?auto=calm&rivals=5', false)).toMatchObject({ auto: 'calm', rivals: 5 });
  });

  it('Unsinn schadet nicht', () => {
    expect(readConfig('?rivals=viele&skip=x&brems=9&class=insane', false)).toMatchObject({ rivals: 0, skip: 0, brake: 1, choice: undefined });
    expect(readConfig('?rivals=900&skip=9999', false)).toMatchObject({ rivals: 40, skip: 300 });
  });

  it('was nur dem Prüfen dient, gilt im fertigen Spiel nicht', () => {
    const search = '?energie=18&takt=0&knall=0.3&hdr=half';
    expect(readConfig(search, false)).toMatchObject({ energy: 0, pulse: null, blast: null, hdr: null });
    expect(readConfig(search, true)).toMatchObject({ energy: 18, pulse: 0, blast: 0.3, hdr: 'half' });
  });
});

describe('Blende', () => {
  const make = (): { curtain: Curtain; log: string[] } => {
    const log: string[] = [];
    return { log, curtain: new Curtain((on) => log.push(on ? 'zu' : 'auf')) };
  };

  it('tut erst etwas, wenn sie zu ist, und geht dann wieder auf', () => {
    const { curtain, log } = make();
    curtain.close(() => log.push('Wechsel'));
    expect(curtain.update(0.2)).toBe(false);
    expect(curtain.closing).toBe(true);
    expect(curtain.update(0.2)).toBe(true);
    expect(curtain.update(0.2)).toBe(false);
    expect(log).toEqual(['zu', 'Wechsel', 'auf']);
  });

  it('hängt an, was dazukommt, ohne von vorn zu beginnen', () => {
    const { curtain, log } = make();
    curtain.close(() => log.push('Strecke'));
    curtain.update(0.2);
    curtain.add(() => log.push('Rennen'));
    expect(curtain.update(0.1)).toBe(true);
    expect(log).toEqual(['zu', 'Strecke', 'Rennen', 'auf']);
  });

  it('lässt sich zurücknehmen', () => {
    const { curtain, log } = make();
    curtain.close(() => log.push('Wechsel'));
    curtain.cancel();
    expect(curtain.update(1)).toBe(false);
    expect(log).toEqual(['zu', 'auf']);
  });
});

describe('Eingabe', () => {
  const window = new EventTarget();
  let buttons: number[] = [];
  let way = 0;
  const pads = { collect() {}, steerInto() {} } as unknown as TouchPads;
  const make = (): InputReader => new InputReader(pads, new EventTarget() as HTMLElement, window as Window);
  const key = (type: string, code: string, repeat = false): void => { window.dispatchEvent(Object.assign(new Event(type), { code, repeat, ctrlKey: false, metaKey: false, altKey: false })); };

  beforeEach(() => {
    buttons = [];
    way = 0;
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal('navigator', { getGamepads: () => [{ connected: true, mapping: 'standard', axes: [way], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: buttons.includes(i), value: buttons.includes(i) ? 1 : 0 })) }] });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('eine Taste zählt genau einmal, auch wenn sie liegen bleibt, und das Gas so lange sie liegt', () => {
    const reader = make(); const out = { ...NEUTRAL_INPUT };
    key('keydown', 'KeyW');
    key('keydown', 'KeyW', true);
    expect(reader.poll()).toMatchObject({ enter: true, sure: false, step: 0, rise: -1 }); // hoch heißt nicht „diese soll es sein“
    expect(reader.poll().enter).toBe(false);
    reader.drive(out, true);
    expect(out.throttle).toBe(1);
    key('keyup', 'KeyW');
    reader.drive(out, true);
    expect(out.throttle).toBe(0);
  });

  it('was niemand braucht, verfällt: Boost aus der Auswahl zündet nicht erst im Rennen', () => {
    const reader = make(); const out = { ...NEUTRAL_INPUT };
    key('keydown', 'Space');
    expect(reader.poll().enter).toBe(true);
    reader.poll();
    reader.drive(out, true);
    expect(out.boost).toBe(false);
  });

  it('fährt der Autopilot, zählt das Gamepad nicht', () => {
    const reader = make(); const out = { ...NEUTRAL_INPUT };
    buttons = [0, 9]; way = 0.9;
    expect(reader.poll(false)).toMatchObject({ enter: false, reset: false, step: 0 });
    reader.drive(out, true);
    expect(out).toEqual(NEUTRAL_INPUT);
    expect(reader.device).toBe('keys');
  });

  it('Gamepad: Tasten und Richtung zählen beim Drücken, nicht beim Halten', () => {
    const reader = make(); const out = { ...NEUTRAL_INPUT };
    buttons = [0, 2]; way = 0.9;
    expect(reader.poll()).toMatchObject({ enter: true, step: 1, back: false });
    expect(reader.device).toBe('pad');
    reader.drive(out, true);
    expect(out).toMatchObject({ throttle: 1, boost: true });
    expect(out.steer).toBeGreaterThan(0.8);
    expect(reader.poll()).toMatchObject({ enter: false, step: 0 });
    reader.drive(out, true);
    expect(out).toMatchObject({ throttle: 1, boost: false });
    buttons = [1]; way = -0.9;
    expect(reader.poll()).toMatchObject({ back: true, step: -1, enter: false });
  });

  it('die Start-Taste hält an, neu beginnen kann nur R', () => {
    const reader = make();
    buttons = [9];
    expect(reader.poll()).toMatchObject({ pause: true, reset: false });
    expect(reader.poll().pause).toBe(false);
    buttons = [];
    key('keydown', 'KeyR');
    expect(reader.poll()).toMatchObject({ pause: false, reset: true });
    key('keydown', 'Escape');
    expect(reader.poll()).toMatchObject({ leave: true, pause: false });
    key('keydown', 'ArrowDown');
    expect(reader.poll()).toMatchObject({ rise: 1, step: 0, sure: false });
    key('keydown', 'Enter');
    expect(reader.poll()).toMatchObject({ sure: true, enter: true });
  });
});
