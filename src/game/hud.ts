import type { Track } from '../track/track';
import type { AlarmLevel } from './alarm';
import { Minimap } from './minimap';
import { trace, Visor, type Point } from './visor';

const SVG = 'http://www.w3.org/2000/svg';

/** Rückspiegel: Abstände vom rechten und oberen Bildrand in rem. Die Oberkante ist die Visierlinie. */
const MIRROR = { left: 29, right: 5, top: 2.8, height: 7, cut: 1.3 } as const;
const LINE = 2.8;
const SEGMENTS = 20;

/** Tasten vor dem Losfahren. */
const KEYS: readonly (readonly [string, string, string?])[] = [
  ['W', 'Gas'], ['S', 'Bremse', 'Luft: gleiten'], ['A D', 'Lenken'], ['Q E', 'Seitenschub'], ['Shift', 'Drift', 'Luft: sinken'],
  ['Leertaste', 'Boost', 'kostet Energie'], ['R', 'Zum Start', 'Pad: Start'],
];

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
  /** Kleine Zeile unter der Meldung. */
  detail: string;
  /** Die Meldung gilt einer neuen Bestzeit. */
  record: boolean;
  showHelp: boolean;
  /** Warnung bei wenig Energie und ihr Takt von 0 bis 1. */
  alarm: AlarmLevel;
  pulse: number;
  /** Lage auf der Karte in Weltkoordinaten. */
  x: number;
  z: number;
}

/** Fläche des Rückspiegels auf dem Bildschirm. */
export interface MirrorShape {
  /** Je Spalte oben und unten ein Punkt, von links nach rechts, in Bildschirmkoordinaten von -1 bis 1. */
  mesh: Float32Array;
  /** Größe und abgeschrägte untere Ecken in CSS-Pixeln. */
  width: number;
  height: number;
  cut: number;
}

export function formatTime(t: number): string {
  if (t <= 0) return '–:––.–––';
  const ms = Math.round(t * 1000);
  const m = Math.floor(ms / 60000);
  const s = Math.floor(ms / 1000) % 60;
  return `${m}:${String(s).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
}

/** Anzeigen auf der Visierscheibe. Schreibt nur bei Änderung ins DOM. */
export class Hud {
  private readonly cache = new Map<string, string>();
  private readonly slots = new Map<string, Element>();
  private readonly root: HTMLElement;
  private readonly visor = new Visor();
  private readonly map: Minimap;
  private readonly bar: SVGPathElement;
  private readonly gaugeBox: SVGSVGElement;
  private barLength = 1;
  private warming = true;

  constructor(root: HTMLElement, track: Track) {
    this.root = root;
    // Texte liegen auf Bögen: der Inhalt wandert in einen textPath, dessen Linie layout() zeichnet
    root.querySelectorAll<SVGTextElement>('[data-at]').forEach((text, i) => {
      const line = document.createElementNS(SVG, 'path');
      line.id = `hud-bogen-${i}`;
      line.setAttribute('fill', 'none');
      const on = document.createElementNS(SVG, 'textPath');
      on.setAttribute('href', `#${line.id}`);
      on.append(...text.childNodes);
      if (text.dataset.hud) {
        on.dataset.hud = text.dataset.hud;
        delete text.dataset.hud;
      }
      text.before(line);
      text.append(on);
    });
    for (const e of root.querySelectorAll<HTMLElement | SVGElement>('[data-hud]')) this.slots.set(e.dataset.hud!, e);
    this.bar = root.querySelector<SVGPathElement>('.bar .full')!;
    this.gaugeBox = root.querySelector<SVGSVGElement>('.gauge')!;
    this.map = new Minimap(root.querySelector<SVGElement>('.map')!, root.querySelector<HTMLElement>('.marker')!, this.visor, track);
    this.layout();
    this.warmUp();
  }

  /**
   * Zeigt die große Meldung zu Beginn ein paar Bilder lang unsichtbar blass. Chrome übersetzt für sie eigene Zeichenprogramme,
   * das kostet einmal rund 30 ms und fiele sonst mitten in die Fahrt.
   */
  private warmUp(): void {
    const box = this.root.querySelector<SVGElement>('.message')!;
    box.ariaHidden = 'true';
    this.text('message', 'Keine Energie mehr');
    this.text('detail', '0:12.345');
    this.flag('warming', true);
    let left = 12;
    const next = (): void => {
      if (left-- > 0) { requestAnimationFrame(next); return; }
      this.warming = false;
      this.flag('warming', false);
      box.ariaHidden = null;
    };
    requestAnimationFrame(next);
  }

  /** Legt alles neu auf die Scheibe, nach jeder Änderung der Fenstergröße. */
  layout(): void {
    const { visor, root } = this;
    visor.measure();
    const { rem } = visor;
    for (const svg of root.querySelectorAll<SVGSVGElement>('svg[data-corner]')) {
      const [corner, w, h, top] = svg.dataset.corner!.split(' ') as [string, string, string, string?];
      const right = corner[0] === 'r';
      const bottom = corner[1] === 'b';
      const width = Number(w) * rem;
      const height = Number(h) * rem;
      const left = corner[0] === 'm' ? (visor.width - width) / 2 : right ? visor.width - width : 0;
      const y0 = corner[1] === 'm' ? visor.height / 2 + Number(top) * rem : top ? Number(top) * rem : bottom ? visor.height - height : 0;
      Object.assign(svg.style, { left: `${left}px`, top: `${y0}px`, width: `${width}px`, height: `${height}px` });
      svg.setAttribute('viewBox', `${left - visor.width / 2} ${y0 - visor.height / 2} ${width} ${height}`);
      const X = (v: number): number => visor.x(right, v);
      const Y = (v: number): number => visor.y(bottom, v);

      // Visierlinie: langer Bogen, der zur Bildmitte ausläuft, außen ein kurzer Knick
      const line = svg.querySelector('.visor');
      if (line) {
        const fade = svg.querySelector('linearGradient')!;
        fade.setAttribute('x1', String(X(3)));
        fade.setAttribute('x2', String(X(44)));
        line.setAttribute('d', trace([visor.bend(X(LINE), Y(7.4)), visor.bend(X(LINE), Y(4.6)), ...visor.arc(X(4.6), X(44), Y(LINE))]));
      }
      for (const text of svg.querySelectorAll<SVGTextElement>('[data-at]')) {
        const [x, y, anchor] = text.dataset.at!.split(' ');
        const a = X(Number(x));
        const reach = 26 * rem;
        const kind = anchor ?? (right ? 'end' : 'start');
        const from = kind === 'start' ? a : kind === 'end' ? a - reach : a - reach / 2;
        text.previousElementSibling!.setAttribute('d', trace(visor.arc(from, from + reach, Y(Number(y)))));
        text.style.textAnchor = kind;
        text.firstElementChild!.setAttribute('startOffset', kind === 'start' ? '0' : kind === 'end' ? '100%' : '50%');
      }
      if (corner === 'rb') this.gauge(svg, X, Y);
      if (corner === 'rt') this.mirrorFrame(svg);
      if (svg.classList.contains('help')) this.help(svg, y0 - visor.height / 2);
      if (svg.classList.contains('message')) this.message(svg, y0 - visor.height / 2);
    }
    this.map.layout();
  }

  /** Energiebalken aus schrägen Segmenten auf dem unteren Bogen, darüber das Feld für den Boost. */
  private gauge(svg: SVGSVGElement, X: (v: number) => number, Y: (v: number) => number): void {
    const { visor } = this;
    const { rem } = visor;
    const [x0, x1, y0, y1] = [X(30.6), X(5), Y(5.4), Y(7)];
    const slant = 0.55 * rem;
    const gap = 0.28 * rem;
    const step = (x1 - x0 - slant) / SEGMENTS;
    const cell = (a: number, b: number, up: number, down: number, s: number): string => `${trace([visor.bend(a, down), visor.bend(a + s, up), visor.bend(b + s, up), visor.bend(b, down)])}Z`;
    svg.querySelector('clipPath path')!.setAttribute('d', Array.from({ length: SEGMENTS }, (_, i) => cell(x0 + i * step, x0 + (i + 1) * step - gap, y1, y0, slant)).join(''));
    const pad = 0.35 * rem;
    svg.querySelector('.bed')!.setAttribute('d', `${trace([...visor.arc(x0 - pad * 1.3, x1 - slant - gap + pad * 0.7, y0 + pad), ...visor.arc(x1 - gap + pad * 1.3, x0 + slant - pad * 0.7, y1 - pad)])}Z`);
    for (const p of svg.querySelectorAll<SVGPathElement>('.bar path')) {
      p.setAttribute('d', trace(visor.arc(x0, x1, (y0 + y1) / 2, 40)));
      p.setAttribute('stroke-width', String(2.4 * rem));
    }
    this.barLength = this.bar.getTotalLength();
    this.cache.delete('bar');
    svg.querySelector('.chip')!.setAttribute('d', cell(X(17), X(5), Y(9.75), Y(7.7), 0));
    svg.querySelector('.plate')!.setAttribute('d', cell(X(31.2), X(17.6), Y(9.85), Y(7.6), 0));
  }

  /** Punkt auf dem Rückspiegel, `down` rem unter der Oberkante. Beide Kanten laufen parallel, sonst würde er zum Keil. */
  private onMirror(x: number, down: number): Point {
    const { visor } = this;
    const [px, py] = visor.bend(x, visor.y(false, MIRROR.top));
    return [px, py + down * visor.rem];
  }

  /** Fassung des Rückspiegels. Er hängt an der Visierlinie, sie ist seine Oberkante. */
  private mirrorFrame(svg: SVGSVGElement): void {
    const { visor } = this;
    const [x0, x1] = [visor.x(true, MIRROR.left), visor.x(true, MIRROR.right)];
    const { height, cut } = MIRROR;
    const inner = cut * visor.rem;
    const floor = Array.from({ length: 25 }, (_, i) => this.onMirror(x1 - inner + ((x0 - x1 + 2 * inner) * i) / 24, height));
    svg.querySelector('.mirror')!.setAttribute('d', trace([this.onMirror(x1, 0), this.onMirror(x1, height - cut), ...floor, this.onMirror(x0, height - cut), this.onMirror(x0, 0)]));
  }

  /** Dieselbe Fläche als Netz für das Spiegelbild aus der Grafikkarte. */
  mirrorShape(columns: number): MirrorShape {
    const { visor } = this;
    const [x0, x1] = [visor.x(true, MIRROR.left), visor.x(true, MIRROR.right)];
    const mesh = new Float32Array((columns + 1) * 4);
    const put = (i: number, [x, y]: Point): void => { mesh.set([x / (visor.width / 2), -y / (visor.height / 2)], i * 2); };
    for (let i = 0; i <= columns; i++) {
      const x = x0 + ((x1 - x0) * i) / columns;
      put(i * 2, this.onMirror(x, 0));
      put(i * 2 + 1, this.onMirror(x, MIRROR.height));
    }
    return { mesh, width: x1 - x0, height: MIRROR.height * visor.rem, cut: MIRROR.cut * visor.rem };
  }

  private message(svg: SVGSVGElement, y0: number): void {
    const { rem } = this.visor;
    const place = (name: string, at: Record<string, number>): void => { for (const [k, v] of Object.entries(at)) svg.querySelector(name)!.setAttribute(k, String(v)); };
    place('ellipse', { rx: 30 * rem, ry: 6.2 * rem, cy: y0 + 6.3 * rem });
    place('.call', { x: 0, y: y0 + 5.4 * rem });
    place('.detail', { x: 0, y: y0 + 8.2 * rem });
  }

  private help(svg: SVGSVGElement, y0: number): void {
    const { rem } = this.visor;
    const shade = svg.querySelector('ellipse')!;
    for (const [k, v] of Object.entries({ rx: 39 * rem, ry: 6 * rem, cy: y0 + 6.6 * rem })) shade.setAttribute(k, String(v));
    const make = (tag: string, at: Record<string, number>, text = '', cls = ''): void => {
      const e = document.createElementNS(SVG, tag);
      for (const [k, v] of Object.entries(at)) e.setAttribute(k, v.toFixed(1));
      if (cls) e.setAttribute('class', cls);
      e.textContent = text;
      keys.append(e);
    };
    const keys = svg.querySelector('g')!;
    keys.textContent = '';
    KEYS.forEach(([key, what, more], i) => {
      // Die letzte Taste ist etwas abgesetzt: sie gehört nicht zum Fahren
      const x = ((i - 3) * 9.8 + (i === KEYS.length - 1 ? 1.2 : -0.6)) * rem;
      const y = this.visor.bend(x, y0 + 4.6 * rem)[1];
      const caps = key.split(' ');
      caps.forEach((cap, j) => {
        const width = Math.max(2.5, cap.length * 0.8 + 1.4) * rem;
        const cx = x + (j - (caps.length - 1) / 2) * 2.9 * rem;
        make('rect', { x: cx - width / 2, y: y - 1.75 * rem, width, height: 2.5 * rem, rx: 0.35 * rem }, '', 'key');
        make('text', { x: cx, y }, cap);
      });
      make('text', { x, y: y + 2.8 * rem }, what);
      if (more) make('text', { x, y: y + 4.5 * rem }, more, 'fine');
    });
  }

  private text(name: string, value: string): void {
    if (this.cache.get(name) === value) return;
    this.cache.set(name, value);
    this.slots.get(name)!.textContent = value;
  }

  private flag(name: string, on: boolean | number): void {
    const v = String(on);
    if (this.cache.get(`flag:${name}`) === v) return;
    this.cache.set(`flag:${name}`, v);
    this.root.dataset[name] = v;
  }

  update(s: HudState): void {
    this.text('kmh', String(Math.round(s.kmh)));
    const e = s.energy / s.maxEnergy;
    const dash = `${(this.barLength * e).toFixed(1)} 9999`;
    if (this.cache.get('bar') !== dash) {
      this.cache.set('bar', dash);
      this.bar.setAttribute('stroke-dasharray', dash);
    }
    this.text('boost', s.boosting ? 'Boost aktiv' : s.boostReady ? 'Boost bereit' : 'Boost leer');
    this.text('lap', String(s.lap));
    this.text('time', s.lapTime > 0 ? formatTime(s.lapTime) : '0:00.000');
    this.text('last', formatTime(s.lastLap));
    this.text('best', formatTime(s.bestLap));
    const lost = s.wrongWay && !s.message;
    if (!this.warming) {
      this.text('message', lost ? 'Falsche Richtung' : s.message);
      this.text('detail', lost ? 'Taste R: zum Start' : s.detail);
    }
    this.flag('boosting', s.boosting);
    this.flag('empty', !s.boosting && !s.boostReady);
    this.flag('recharging', s.recharging);
    // Der Takt geht nur ins DOM, solange gewarnt wird
    this.text('energy', s.alarm === 2 ? 'Energie kritisch' : s.alarm ? 'Energie niedrig' : 'Energie');
    this.flag('alarm', s.alarm);
    if (s.alarm) this.gaugeBox.style.setProperty('--pulse', s.pulse.toFixed(2));
    this.flag('hasBest', s.bestLap > 0);
    this.flag('hasLast', s.lastLap > 0);
    this.flag('record', s.record);
    this.flag('wrong', lost);
    this.flag('help', s.showHelp);
    this.flag('alert', !s.showHelp && (s.wrongWay || s.message !== ''));
    this.map.update(s.x, s.z);
  }

  fade(on: boolean): void {
    this.flag('fade', on);
  }
}
