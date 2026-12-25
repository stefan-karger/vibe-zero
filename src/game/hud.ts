import type { Vector3 } from 'three';
import type { MirrorShape } from '../render/rear-view';
import type { Race, Racer } from '../sim/race';
import type { Track } from '../track/track';
import type { Vehicle } from '../vehicles/types';
import type { World } from '../worlds';
import type { AlarmLevel } from './alarm';
import { cap, Chooser } from './chooser';
import { CHOICES, DRIVERS, LEVELS, type Choice } from './drivers';
import { Minimap } from './minimap';
import type { Stage } from './stage';
import { trace, Visor, type Point } from './visor';

const SVG = 'http://www.w3.org/2000/svg';

/** Rückspiegel: Abstände vom rechten und oberen Bildrand in rem. Die Oberkante ist die Visierlinie. */
const MIRROR = { left: 29, right: 5, top: 2.8, height: 7, cut: 1.3 } as const;
const LINE = 2.8;
/** Mitten der vier Wörter der Auswahl in rem, dazu die Pfeile. Auf kleinen Bühnen enger. */
const WORDS = { wide: [-13.4, -2.6, 6.6, 16, -20.6, 20.4], small: [-12.9, -2.4, 6.4, 15.3, -19.9, 19.7] } as const;
const SEGMENTS = 20;

/** Tasten vor dem Losfahren, für Tastatur und Gamepad. Am Touchscreen stehen die Hinweise an den Feldern selbst. */
const KEYS: Record<'keys' | 'pad', readonly (readonly [string, string, string?])[]> = {
  keys: [
    ['W', 'Throttle'], ['S', 'Brake', 'Air: glide'], ['A D', 'Steer'], ['Q E', 'Strafe'], ['Shift', 'Drift', 'Air: dive'],
    ['Space', 'Boost', 'burns energy'], ['M', 'Sound', 'on/off'], ['R', 'Restart', 'Esc: tracks'],
  ],
  pad: [
    ['A', 'Throttle'], ['B', 'Brake', 'Air: glide'], ['Stick', 'Steer'], ['LB RB', 'Strafe'], ['Y', 'Drift', 'Air: dive'],
    ['X', 'Boost', 'burns energy'], ['M', 'Sound', 'on/off'], ['Start', 'Restart', 'Back: tracks'],
  ],
};
/** Hinweise in Worten, je nach Eingabe. */
const SAY = {
  keys: { go: 'Hit the throttle', again: 'R: race again', retry: 'R: try again', lost: 'Press R to restart' },
  pad: { go: 'Hit the throttle', again: 'Start: race again', retry: 'Start: try again', lost: 'Press Start to restart' },
  touch: { go: 'Tap Start', again: '', retry: '', lost: 'Tap the arrow to restart' },
} as const;

/** 2 → 2nd, 11 → 11th. */
function ordinal(n: number): string {
  const teen = n % 100 > 10 && n % 100 < 14;
  return `${n}${(!teen && ['th', 'st', 'nd', 'rd'][n % 10]) || 'th'}`;
}

export interface HudState {
  kmh: number;
  energy: number;
  maxEnergy: number;
  boosting: boolean;
  /** Genug Energie für den nächsten Boost. */
  boostReady: boolean;
  recharging: boolean;
  /** Im Windschatten eines anderen. */
  draft: boolean;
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
  /** Laufendes Rennen, auch im Zeitfahren. Null, wenn nur der Autopilot seine Runden dreht. */
  race: Race | null;
  /** Zeitfahren: die Zeit des Geists (0 = noch keiner), der Abstand zu ihm in Sekunden, positiv = zurück, und wo er gerade ist. */
  trial: { target: number; gap: number; at: Vector3 | null } | null;
  me: Racer;
  /** Schnellste Runde dieses Rennens. */
  fastest: number;
  /** Auswahl für den nächsten Start, null = gerade nicht möglich. */
  choice: Choice | null;
  /** Was gerade läuft. */
  level: Choice;
}

/** Zeilen der Ergebnisliste: die ersten fünf, dazu bei Bedarf der Spieler. */
const ROWS = 6;

const millis = (t: number): number => Math.round(t * 1000);

export function formatTime(t: number): string {
  if (t <= 0) return '–:––.–––';
  const ms = millis(t);
  const m = Math.floor(ms / 60000);
  const s = Math.floor(ms / 1000) % 60;
  return `${m}:${String(s).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
}

/** −0.53 oder +0.53, gleichauf 0.00. */
function signed(t: number): string {
  const size = Math.min(99, Math.abs(t)).toFixed(2);
  return `${size === '0.00' ? '' : t > 0 ? '+' : '\u2212'}${size}`;
}

/** Anzeigen auf der Visierscheibe. Schreibt nur bei Änderung ins DOM. */
export class Hud {
  private readonly cache = new Map<string, string>();
  private readonly slots = new Map<string, Element>();
  private readonly root: HTMLElement;
  /** Startnummer des Spielers. */
  private number = '';
  private readonly stage: Stage;
  private readonly visor: Visor;
  private readonly map: Minimap;
  private readonly chooser: Chooser;
  private readonly bar: SVGPathElement;
  private readonly gaugeBox: SVGSVGElement;
  private barLength = 1;
  private rows: SVGGElement[] = [];
  /** Stand der Ergebnisliste, damit sie nur bei neuen Zieleinläufen neu geschrieben wird. */
  private resultAt = -1;
  private chaseAt = NaN;
  private gapAt = -1;
  private warming = true;

  constructor(root: HTMLElement, stage: Stage, track: Track, vehicle: Vehicle) {
    this.root = root;
    this.board(vehicle);
    this.stage = stage;
    this.visor = new Visor(stage);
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
    this.map = new Minimap(root.querySelector<SVGElement>('.map')!, root.querySelector<HTMLElement>('.marker')!, root.querySelector<HTMLCanvasElement>('.dots')!, this.visor, track);
    this.chooser = new Chooser(root, this.visor);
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
    this.text('message', 'Out of energy');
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

  /** Legt alles neu auf die Scheibe, nach jeder Änderung der Bühne. */
  layout(): void {
    const { visor, root, stage } = this;
    const { rem } = visor;
    // Kleine Bühnen haben eigene Plätze: data-corner-tall, data-at-flat und so weiter. Ohne Angabe gilt der Platz vom Rechner
    const own = (e: SVGElement, name: 'corner' | 'at'): string[] =>
      (e.dataset[stage.layout === 'flat' ? `${name}Flat` : stage.layout === 'tall' ? `${name}Tall` : name] ?? e.dataset[name]!).split(' ');
    const reach = Math.min(44, visor.width / 2 / rem - 0.4);
    for (const svg of root.querySelectorAll<SVGSVGElement>('svg[data-corner]')) {
      const [corner, w, h, top, base] = own(svg, 'corner') as [string, string, string, string?, string?];
      const right = corner[0] === 'r';
      const bottom = corner[1] === 'b';
      const width = Number(w) * rem;
      const height = Number(h) * rem;
      const left = corner[0] === 'm' ? (visor.width - width) / 2 : right ? visor.width - width : 0;
      const { inset } = stage;
      const y0 = corner[1] === 'm' ? (visor.height + inset.top - inset.bottom) / 2 + Number(top) * rem : top ? inset.top + Number(top) * rem : bottom ? visor.height - height : 0;
      Object.assign(svg.style, { left: `${left}px`, top: `${y0}px`, width: `${width}px`, height: `${height}px` });
      svg.setAttribute('viewBox', `${left - visor.width / 2} ${y0 - visor.height / 2} ${width} ${height}`);
      const X = (v: number): number => visor.x(right, v);
      // Mit `base` hängt ein Feld, das sonst unten steht, unter etwas anderem: Dann zählt v von dieser Tiefe nach oben
      const Y = (v: number): number => (base ? visor.y(false, Number(base) - v) : visor.y(bottom, v));

      // Visierlinie: langer Bogen, der zur Bildmitte ausläuft, außen ein kurzer Knick
      const line = svg.querySelector('.visor');
      if (line) {
        const fade = svg.querySelector('linearGradient')!;
        fade.setAttribute('x1', String(X(3)));
        fade.setAttribute('x2', String(X(reach)));
        line.setAttribute('d', trace([visor.bend(X(LINE), Y(7.4)), visor.bend(X(LINE), Y(4.6)), ...visor.arc(X(4.6), X(reach), Y(LINE))]));
      }
      for (const text of svg.querySelectorAll<SVGTextElement>('[data-at]')) {
        const [x, y, anchor] = own(text, 'at');
        const a = X(Number(x));
        const length = 26 * rem;
        const kind = anchor ?? (right ? 'end' : 'start');
        const from = kind === 'start' ? a : kind === 'end' ? a - length : a - length / 2;
        text.previousElementSibling!.setAttribute('d', trace(visor.arc(from, from + length, Y(Number(y)))));
        text.style.textAnchor = kind;
        text.firstElementChild!.setAttribute('startOffset', kind === 'start' ? '0' : kind === 'end' ? '100%' : '50%');
      }
      if (svg === this.gaugeBox) this.gauge(svg, X, Y);
      if (svg.classList.contains('rear')) this.mirrorFrame(svg);
      if (svg.classList.contains('help')) this.help(svg, y0 - visor.height / 2);
      if (svg.classList.contains('message')) this.message(svg, y0 - visor.height / 2);
      if (svg.classList.contains('lamps')) this.lampRow(svg, y0 - visor.height / 2);
      if (svg.classList.contains('results')) this.resultTable(svg, y0 - visor.height / 2);
      if (svg.classList.contains('choice')) this.choiceRow(svg, y0 - visor.height / 2);
    }
    this.map.layout();
    this.chooser.layout();
    this.prompt();
  }

  /** Nummer und Farbe des Spielers. */
  board({ number, color }: Vehicle): void {
    this.number = number;
    this.root.style.setProperty('--me', color);
  }

  /** Karte für eine andere Strecke. */
  chart(track: Track): void {
    this.map.chart(track);
  }

  /** Startbildschirm: `wait` zeigt nur die Aufforderung, `go` gar nichts. Null beendet ihn. */
  title(state: 'wait' | 'go' | null): void {
    this.flag('title', state ?? 'none');
    this.flag('opening', false);
  }

  /** Das Spiel ist bereit, der Schriftzug vom Laden geht weg. */
  ready(): void {
    this.flag('loading', false);
    this.flag('opening', this.root.dataset.title === 'wait');
  }

  private prompt(): void {
    this.root.querySelector('.prompt span')!.textContent = { keys: 'Press any key', pad: 'Press any button', touch: 'Tap to start' }[this.stage.device];
  }

  /** Auswahl der Strecke: zeigt Name, Ort und Karte statt aller anderen Anzeigen. Null beendet sie. */
  choose(world: World | null): void {
    if (world) this.chooser.show(world);
    this.flag('choosing', world !== null);
  }

  /** Auswahl des Gleiters: zeigt Name, Eigenart und seine Balken. Null beendet sie. */
  pick(vehicle: Vehicle | null): void {
    if (vehicle) this.chooser.show(vehicle);
    this.flag('choosing', vehicle !== null);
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
    svg.querySelector('.plate')!.setAttribute('d', cell(X(31.2), X(this.stage.layout === 'wide' ? 17.6 : 20.8), Y(9.85), Y(7.6), 0));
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

  /** Startampel wie am Tor: drei Paare Pfeile, die zur Mitte zeigen. */
  private lampRow(svg: SVGSVGElement, y0: number): void {
    const { rem } = this.visor;
    const h = 1.75 * rem;
    const w = 1.5 * rem;
    svg.replaceChildren(...[15.2, 9.6, 4].flatMap((at, k) => [-1, 1].map((side) => {
      const p = document.createElementNS(SVG, 'path');
      const x = side * at * rem;
      const y = this.visor.bend(x, y0 + 4 * rem)[1];
      // Pfeil aus zwei schrägen Balken, die Spitze zeigt zur Mitte
      const point = (u: number, v: number): Point => [x - side * u * w, y + v * h];
      p.setAttribute('d', `${trace([point(0.85, 0), point(-0.35, -1), point(-1.25, -1), point(-0.05, 0), point(-1.25, 1), point(-0.35, 1)])}Z`);
      p.setAttribute('class', `p${k + 1}`);
      return p;
    })));
  }

  /** Ergebnis: Überschrift und eine Liste ohne Kasten, Platz, Nummer, Name und Zeit in Spalten. */
  private resultTable(svg: SVGSVGElement, y0: number): void {
    const { rem } = this.visor;
    const set = (e: Element, at: Record<string, number | string>): void => { for (const [k, v] of Object.entries(at)) e.setAttribute(k, typeof v === 'number' ? v.toFixed(1) : v); };
    set(svg.querySelector('ellipse')!, { rx: 31 * rem, ry: 13.5 * rem, cy: y0 + 13.5 * rem });
    set(svg.querySelector('.call')!, { x: 0, y: y0 + 4.4 * rem });
    set(svg.querySelector('.detail')!, { x: 0, y: y0 + 7.4 * rem });
    const g = svg.querySelector('g')!;
    g.replaceChildren(...Array.from({ length: ROWS }, (_, i) => {
      const row = document.createElementNS(SVG, 'g');
      const y = y0 + (11 + i * 2.6 + (i === ROWS - 1 ? 0.7 : 0)) * rem;
      const chip = document.createElementNS(SVG, 'rect');
      set(chip, { x: -13.4 * rem, y: y - 1.15 * rem, width: 0.5 * rem, height: 1.3 * rem });
      row.append(chip);
      ([['place', -15, 'end'], ['nr', -9.6, 'end'], ['name', -8.4, 'start'], ['gap', 17, 'end']] as const).forEach(([name, x, anchor]) => {
        const t = document.createElementNS(SVG, 'text');
        // Nicht `place` als Klasse: So heißt die Platzanzeige oben links, und die ist im Rennen immer zu sehen
        set(t, { x: x * rem, y, class: name === 'place' ? 'pos' : name });
        t.style.textAnchor = anchor;
        this.slots.set(`${name}${i}`, t);
        this.cache.delete(`${name}${i}`);
        row.append(t);
      });
      return row;
    }));
    this.rows = [...g.children] as SVGGElement[];
    this.resultAt = -1;
  }

  private choiceRow(svg: SVGSVGElement, y0: number): void {
    const { rem } = this.visor;
    const place = (name: string, at: Record<string, number>): void => { for (const [k, v] of Object.entries(at)) svg.querySelector(name)!.setAttribute(k, v.toFixed(1)); };
    const y = y0 + 2.6 * rem;
    place('ellipse', { rx: 30 * rem, ry: 3.4 * rem, cy: y0 + 2.8 * rem });
    const at = WORDS[this.stage.layout === 'wide' ? 'wide' : 'small'];
    CHOICES.forEach((name, i) => place(`.${name}`, { x: at[i]! * rem, y }));
    place('.fine', { x: 0, y: y + 2 * rem });
    const tip = (x: number, dir: number): string => `${trace([[x, y - 1.35 * rem], [x + dir * 0.9 * rem, y - 0.55 * rem], [x, y + 0.25 * rem]])}Z`;
    svg.querySelector('.arrows')!.setAttribute('d', tip(at[4] * rem, -1) + tip(at[5] * rem, 1));
  }

  /** Tippflächen über den vier Wörtern der Auswahl, in Pixeln ab der Ecke der Bühne. Sie stoßen aneinander, keine ist flacher als ein Daumen. */
  wordBoxes(): { x: number; y: number; width: number; height: number }[] {
    const { width, rem } = this.visor;
    const top = parseFloat(this.root.querySelector<SVGElement>('.choice')!.style.top);
    const edges = [-19.6, -6, 1.4, 11.4, 19.6];
    const height = Math.max(48, 5.4 * rem);
    return CHOICES.map((_, i) => ({ x: width / 2 + edges[i]! * rem, y: top + 2.2 * rem - height / 2, width: (edges[i + 1]! - edges[i]!) * rem, height }));
  }

  private help(svg: SVGSVGElement, y0: number): void {
    const { rem } = this.visor;
    const shade = svg.querySelector('ellipse')!;
    // Hochkant passen nicht alle Tasten nebeneinander
    const list = KEYS[this.stage.device === 'pad' ? 'pad' : 'keys'];
    const row = this.stage.layout === 'tall' ? 4 : list.length;
    for (const [k, v] of Object.entries({ rx: 39 * rem, ry: (row < list.length ? 10 : 6) * rem, cy: y0 + (row < list.length ? 10 : 6.6) * rem })) shade.setAttribute(k, String(v));
    const keys = svg.querySelector('g')!;
    keys.textContent = '';
    list.forEach(([key, what, more], i) => {
      // Einreihig sind die Tasten hinter dem Boost etwas abgesetzt: sie gehören nicht zum Fahren
      const rest = list.length - row;
      const x = (i >= row ? (i - row - (rest - 1) / 2) * (rest > 3 ? 11 : 13) : rest ? (i - 1.5) * 11 : (i - (row - 1) / 2) * 9.8 + (i > 5 ? 1.2 : -0.6)) * rem;
      const y = this.visor.bend(x, y0 + (i < row ? 4.6 : 12.4) * rem)[1];
      cap(keys, this.visor, key, what, x, y);
      // Stehen dort zwei Zustände, zeigt style.css den, der gilt
      const states = more?.split('/') ?? [];
      states.forEach((state, j) => {
        const e = document.createElementNS(SVG, 'text');
        e.setAttribute('x', x.toFixed(1));
        e.setAttribute('y', (y + 4.5 * rem).toFixed(1));
        e.setAttribute('class', states[1] ? `fine ${j ? 'mute' : 'loud'}` : 'fine');
        e.textContent = state;
        keys.append(e);
      });
    });
  }

  private text(name: string, value: string): void {
    if (this.cache.get(name) === value) return;
    this.cache.set(name, value);
    this.slots.get(name)!.textContent = value;
  }

  /** Platz, Runde, Ampel, Ergebnis und Auswahl. */
  private raceInfo(s: HudState): void {
    const { race, me, trial } = s;
    this.flag('race', race !== null && !trial);
    this.text('mode', trial ? 'Time trial' : 'Lap');
    this.text('lap', trial ? '' : race ? `${Math.min(s.lap, race.laps)}/${race.laps}` : String(s.lap));
    if (race && !trial) {
      this.text('place', String(me.place));
      this.text('starters', `/${race.racers.length}`);
    }
    this.chase(race, me);
    this.versus(race, me, trial);
    // Die Ampel bleibt nach Grün kurz stehen, dann ist sie weg
    const lamps = !race ? 0 : race.phase !== 'green' ? race.lamps : race.clock < 0.9 ? 4 : 0;
    this.flag('lamps', lamps);
    this.flag('choice', s.choice ?? 'none');
    const done = race !== null && me.finish > 0;
    const say = SAY[this.stage.device];
    const rivals = (race?.racers.length ?? 20) - 1;
    this.text('choiceHint', done ? ((s.choice ?? s.level) === 'solo' ? say.retry : say.again) : `${say.go} to ${!trial ? `race ${rivals} rival${rivals === 1 ? '' : 's'}` : trial.target ? 'race your ghost' : 'set a time'}`);
    this.flag('done', done);
    if (!done) this.resultAt = -1;
    else if (trial) this.verdict(me.finish, trial);
    else this.results(race, me, s);
  }

  /** Abstand zum Geist. Vorn mit Minus und grün, zurück mit Plus und bernsteinfarben. */
  private versus(race: Race | null, me: Racer, trial: HudState['trial']): void {
    if (!race || !trial?.target || race.phase !== 'green' || me.out) {
      this.flag('versus', 'none');
      this.gapAt = -1;
      return;
    }
    // Viermal je Sekunde, sonst flackern die Hundertstel. Im Ziel steht er still
    const beat = me.finish || Math.floor(race.clock * 4);
    if (beat === this.gapAt) return;
    this.gapAt = beat;
    this.flag('versus', trial.gap > 0 ? 'behind' : 'ahead'); // im selben Takt, sonst widerspräche die Farbe der Zahl
    this.text('gap', signed(trial.gap));
  }

  /** Ergebnis im Zeitfahren: neue Bestzeit oder nicht, und wie viel gefehlt hat. */
  private verdict(time: number, { target }: NonNullable<HudState['trial']>): void {
    if (time === this.resultAt) return;
    this.resultAt = time;
    const record = !target || time < target;
    this.flag('won', record);
    this.text('result', record ? 'New record' : 'Finished');
    const { layout, device } = this.stage;
    const again = layout !== 'wide' && device !== 'touch' ? `\u2003${SAY[device].retry}` : '';
    this.text('resultDetail', `Time ${formatTime(time)}\u2003${target ? `${(Math.abs(millis(time) - millis(target)) / 1000).toFixed(3)} s ${record ? 'faster' : 'slower'} than your ghost` : 'Now beat your ghost'}${again}`);
    for (const row of this.rows) row.style.display = 'none';
  }

  /** Wer vor dem Spieler fährt und wie weit in Sekunden. Führt er, der Verfolger. */
  private chase(race: Race | null, me: Racer): void {
    const other = race?.order[me.place === 1 ? 1 : me.place - 2];
    if (race?.phase !== 'green' || !other || other.out || me.out || me.finish) {
      this.flag('chase', false);
      this.chaseAt = NaN;
      return;
    }
    this.flag('chase', true);
    // Viermal je Sekunde, sonst flackern die Zehntel
    const beat = Math.floor(race.clock * 4);
    if (beat === this.chaseAt) return;
    this.chaseAt = beat;
    this.text('chaseLabel', me.place === 1 ? 'Behind' : 'Ahead');
    this.text('chaseName', DRIVERS[other.id % DRIVERS.length]!.name);
    this.flag('chasePaint', other.id % 8);
    const gap = other.finish ? 0 : Math.abs(other.sim.distance - me.sim.distance) / Math.max(60, me.place === 1 ? other.sim.speed : me.sim.speed);
    this.text('chaseGap', other.finish ? '\u2002finished' : `\u2002${Math.min(99, gap).toFixed(1)} s`);
  }

  private results(race: Race, me: Racer, { fastest, level }: HudState): void {
    // Neu schreiben, wenn jemand ankommt oder ausscheidet
    let state = me.place;
    for (let i = 0; i < race.order.length; i++) state += race.order[i]!.finish ? 100 : race.order[i]!.out ? 10000 : 0;
    if (state === this.resultAt) return;
    this.resultAt = state;
    const lead = race.order[0]!.finish;
    this.flag('won', me.place === 1);
    this.text('result', me.place === 1 ? 'Victory' : `${ordinal(me.place)} place`);
    // Auf kleinen Bühnen ist für die Auswahl kein Platz neben dem Ergebnis, sie erscheint wieder in der Aufstellung
    const { layout, device } = this.stage;
    const small = layout !== 'wide' && device !== 'touch';
    this.text('resultDetail', `${level === 'solo' || small ? '' : `${LEVELS[level].name}\u2003`}Time ${formatTime(me.finish)}\u2003Best lap ${formatTime(fastest)}${small ? `\u2003${SAY[device].again}` : ''}`);
    this.rows.forEach((row, i) => {
      const last = i === ROWS - 1;
      const r = last ? me : race.order[i];
      row.style.display = !r || (last && me.place < ROWS) ? 'none' : '';
      if (!r) return;
      const driver = DRIVERS[r.id % DRIVERS.length]!;
      row.classList.toggle('me', r === me);
      row.dataset.paint = r === me ? 'me' : String(r.id % 8);
      this.text(`place${i}`, String(r.place));
      this.text(`nr${i}`, r === me ? this.number : String(driver.number));
      this.text(`name${i}`, r === me ? 'You' : driver.name);
      this.text(`gap${i}`, !r.finish ? (r.out ? 'out' : 'racing') : r.place === 1 ? formatTime(r.finish) : `+${(r.finish - lead).toFixed(3)}`);
    });
  }

  private flag(name: string, on: boolean | number | string): void {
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
    this.text('boost', s.boosting ? 'Boosting' : s.draft ? 'Slipstream' : s.boostReady ? 'Boost ready' : 'Boost empty');
    this.raceInfo(s);
    // Im Rennen zählt die ganze Zeit seit Grün, sie bleibt im Ziel stehen
    const clock = s.race ? s.me.finish || s.race.clock : s.lapTime;
    this.text('time', clock > 0 ? formatTime(clock) : '0:00.000');
    this.text('last', formatTime(s.lastLap));
    this.text('best', formatTime(s.bestLap));
    const lost = s.wrongWay && !s.message;
    if (!this.warming) {
      this.text('message', lost ? 'Wrong way' : s.message);
      this.text('detail', lost ? SAY[this.stage.device].lost : s.detail);
    }
    this.flag('boosting', s.boosting);
    this.flag('draft', s.draft && !s.boosting);
    this.flag('empty', !s.boosting && !s.boostReady);
    this.flag('recharging', s.recharging);
    // Der Takt geht nur ins DOM, solange gewarnt wird
    const wide = this.stage.layout === 'wide';
    this.text('energy', s.alarm === 2 ? (wide ? 'Energy critical' : 'Critical') : s.alarm ? (wide ? 'Energy low' : 'Low') : 'Energy');
    this.flag('alarm', s.alarm);
    if (s.alarm) this.gaugeBox.style.setProperty('--pulse', s.pulse.toFixed(2));
    this.flag('hasBest', s.bestLap > 0);
    this.flag('hasLast', s.lastLap > 0);
    this.flag('record', s.record);
    this.flag('wrong', lost);
    this.flag('help', s.showHelp);
    this.flag('alert', !s.showHelp && (s.wrongWay || s.message !== ''));
    this.map.update(s.x, s.z, s.race, s.me, s.trial?.at ?? null);
  }

  fade(on: boolean): void {
    this.flag('fade', on);
  }
}
