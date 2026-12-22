import type { Track } from '../track/track';
import { Minimap } from './minimap';

export interface HudState {
  kmh: number;
  energy: number;
  maxEnergy: number;
  boosting: boolean;
  /** Genug Energie für den nächsten Boost. */
  boostReady: boolean;
  recharging: boolean;
  lap: number;
  lapTime: number;
  lastLap: number;
  bestLap: number;
  wrongWay: boolean;
  message: string;
  showHelp: boolean;
  /** Lage auf der Karte in Weltkoordinaten. */
  x: number;
  z: number;
}

export function formatTime(t: number): string {
  if (t <= 0) return '–:––.–––';
  const ms = Math.round(t * 1000);
  const m = Math.floor(ms / 60000);
  const s = Math.floor(ms / 1000) % 60;
  return `${m}:${String(s).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
}

/** Schreibt nur bei Änderung ins DOM. */
export class Hud {
  private readonly cache = new Map<string, string>();
  private readonly root: HTMLElement;
  private readonly map: Minimap;

  constructor(root: HTMLElement, track: Track, onReset: () => void) {
    this.root = root;
    this.map = new Minimap(this.el('map'), track);
    const button = this.el('reset') as HTMLButtonElement;
    button.addEventListener('click', () => {
      onReset();
      button.blur(); // sonst löst die Leertaste (Boost) den Knopf erneut aus
    });
  }

  private el(name: string): HTMLElement {
    const e = this.root.querySelector<HTMLElement>(`[data-hud="${name}"]`);
    if (!e) throw new Error(`HUD-Element fehlt: ${name}`);
    return e;
  }

  private text(name: string, value: string): void {
    if (this.cache.get(name) === value) return;
    this.cache.set(name, value);
    this.el(name).textContent = value;
  }

  private flag(name: string, on: boolean): void {
    const v = String(on);
    if (this.cache.get(`flag:${name}`) === v) return;
    this.cache.set(`flag:${name}`, v);
    this.root.dataset[name] = v;
  }

  private scale(name: string, value: number): void {
    const v = value.toFixed(3);
    if (this.cache.get(`scale:${name}`) === v) return;
    this.cache.set(`scale:${name}`, v);
    this.el(name).style.transform = `scaleX(${v})`;
  }

  update(s: HudState): void {
    this.text('kmh', String(Math.round(s.kmh)));
    const e = s.energy / s.maxEnergy;
    this.scale('energybar', 1 - e); // deckt den verbrauchten Teil ab
    this.text('boost', s.boosting ? 'aktiv' : s.boostReady ? 'bereit' : 'leer');
    this.text('energy', String(Math.ceil(s.energy)));
    this.text('lap', String(s.lap));
    this.text('time', formatTime(s.lapTime));
    this.text('last', formatTime(s.lastLap));
    this.text('best', formatTime(s.bestLap));
    this.text('message', s.wrongWay && !s.message ? 'Falsche Richtung' : s.message);
    this.flag('boosting', s.boosting);
    this.flag('empty', !s.boosting && !s.boostReady);
    this.flag('recharging', s.recharging);
    this.flag('low', e < 0.25);
    this.flag('help', s.showHelp);
    this.map.update(s.x, s.z);
    this.flag('alert', s.wrongWay || s.message !== '');
  }

  fade(on: boolean): void {
    this.flag('fade', on);
  }
}
