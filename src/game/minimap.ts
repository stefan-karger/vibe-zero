import type { Vector3 } from 'three';
import type { Race, Racer } from '../sim/race';
import type { Track } from '../track/track';
import { trace, type Point, type Visor } from './visor';

/** Höhe der Karte und ihr Abstand vom linken und unteren Rand, in rem. Quer am Handy hängt sie oben in der Mitte, unten sind die Daumen. */
const PLACE = { wide: { size: 15.2, left: 5, bottom: 5.4 }, tall: { size: 13, left: 5.2, bottom: 5.2 }, flat: { size: 9.8, top: 4, middle: -11.4 } } as const;
/** Farben der Gegner auf der Karte und in der Ergebnisliste, passend zu den Lackierungen. */
export const PAINTS = ['#f5c02a', '#ff7a2a', '#6fdc4c', '#a56bff', '#2ec4cf', '#e0393f', '#ff6fa8', '#cdb27a'] as const;
/** Der Geist im Zeitfahren, in der Farbe seines Lichts. */
const GHOST = '#c79bff';
/** Die Punkte der Gegner wandern so oft je Sekunde weiter. */
const DOT_RATE = 15;

/** Grundriss einer Strecke mit Ziellinie. `put` legt ihn auf die Visierscheibe. */
export class Outline {
  readonly span: number;
  readonly wide: number;
  readonly points: Point[] = [];
  private readonly finish: readonly [Point, Point];
  private readonly x0: number;
  private readonly z1: number;
  private visor: Visor | null = null;
  /** Punkt in der Ebene, an dem die linke untere Ecke liegt, und Pixel je Meter. */
  private ox = 0;
  private oy = 0;
  private k = 1;

  constructor(track: Track, samples = 260) {
    for (let i = 0; i < samples; i++) {
      const p = track.frameAt((i / samples) * track.length).pos;
      this.points.push([p.x, p.z]);
    }
    const xs = this.points.map((p) => p[0]);
    const zs = this.points.map((p) => p[1]);
    this.x0 = Math.min(...xs);
    this.z1 = Math.max(...zs);
    this.span = this.z1 - Math.min(...zs);
    this.wide = Math.max(...xs) - this.x0;
    // Ziellinie quer zur Fahrbahn
    const f = track.frameAt(0);
    const w = this.span * 0.042;
    this.finish = [[f.pos.x - f.right.x * w, f.pos.z - f.right.z * w], [f.pos.x + f.right.x * w, f.pos.z + f.right.z * w]];
  }

  /** Weltkoordinaten -> Punkt auf der Scheibe. */
  at(x: number, z: number): Point {
    return this.visor!.bend(this.ox + (x - this.x0) * this.k, this.oy + (z - this.z1) * this.k);
  }

  put(svg: SVGElement, visor: Visor, ox: number, oy: number, k: number): void {
    Object.assign(this, { visor, ox, oy, k });
    const line = `${trace(this.points.map(([x, z]) => this.at(x, z)))}Z`;
    for (const name of ['casing', 'road']) svg.querySelector(`.${name}`)!.setAttribute('d', line);
    svg.querySelector('.finish')!.setAttribute('d', trace(this.finish.map(([x, z]) => this.at(x, z))));
  }
}

/**
 * Grundriss der Strecke auf der Visierscheibe. Die Linie wird nur bei neuer Fenstergröße gezeichnet, danach
 * bewegt sich nur noch die Marke per transform. So bleibt das Neuzeichnen beim Compositor.
 */
export class Minimap {
  private outline: Outline;
  private readonly visor: Visor;
  private readonly svg: SVGElement;
  private readonly marker: HTMLElement;
  private readonly dots: HTMLCanvasElement;
  private readonly pen: CanvasRenderingContext2D;
  private left = 0;
  private top = 0;
  private skip = 0;
  private empty = true;
  private last = '';
  /** Zuletzt gezeigte Lage in Weltkoordinaten. */
  private x = 0;
  private z = 0;

  constructor(svg: SVGElement, marker: HTMLElement, dots: HTMLCanvasElement, visor: Visor, track: Track) {
    this.svg = svg;
    this.marker = marker;
    this.dots = dots;
    this.pen = dots.getContext('2d')!;
    this.visor = visor;
    this.outline = new Outline(track);
  }

  /** Andere Strecke. */
  chart(track: Track): void {
    this.outline = new Outline(track);
    this.layout();
  }

  layout(): void {
    const { outline } = this;
    const place = PLACE[this.visor.stage.layout];
    const k = (place.size * this.visor.rem) / outline.span;
    const ox = 'left' in place ? this.visor.x(false, place.left) : place.middle * this.visor.rem - (outline.wide * k) / 2;
    const oy = 'left' in place ? this.visor.y(true, place.bottom) : this.visor.y(false, place.top + place.size);
    outline.put(this.svg, this.visor, ox, oy, k);
    this.last = '';
    this.skip = DOT_RATE; // die Gegner gleich mit
    this.mark();
    // Leinwand für die Punkte, gerade so groß wie die Karte
    const { visor, dots } = this;
    const ends = outline.points.map(([x, z]) => outline.at(x, z));
    const pad = visor.rem;
    this.left = Math.min(...ends.map((p) => p[0])) - pad;
    this.top = Math.min(...ends.map((p) => p[1])) - pad;
    const width = Math.max(...ends.map((p) => p[0])) + pad - this.left;
    const height = Math.max(...ends.map((p) => p[1])) + pad - this.top;
    const fine = Math.min(2, window.devicePixelRatio);
    dots.width = Math.ceil(width * fine);
    dots.height = Math.ceil(height * fine);
    Object.assign(dots.style, { left: `${visor.width / 2 + this.left}px`, top: `${visor.height / 2 + this.top}px`, width: `${width}px`, height: `${height}px` });
    this.pen.setTransform(fine, 0, 0, fine, -this.left * fine, -this.top * fine);
    this.empty = true;
  }

  /** Alle Gegner in einem Zug auf eine kleine Leinwand. Einzelne Elemente wären je eine eigene Ebene für den Browser. */
  private drawDots(race: Race | null, me: Racer, ghost: Vector3 | null): void {
    if (!race && this.empty) return;
    const { pen, dots } = this;
    pen.clearRect(this.left, this.top, dots.width, dots.height);
    this.empty = race === null;
    if (!race) return;
    for (const c of race.racers) if (c !== me && !c.out) this.dot(c.sim.pos, 0.34, PAINTS[c.id % PAINTS.length]!);
    if (ghost) this.dot(ghost, 0.46, GHOST); // allein auf der Karte darf er größer sein
  }

  private dot({ x: wx, z: wz }: Vector3, size: number, color: string): void {
    const { pen } = this;
    const [x, y] = this.outline.at(wx, wz);
    const r = this.visor.rem * size;
    pen.fillStyle = color;
    pen.strokeStyle = 'rgb(5 10 24 / 0.85)';
    pen.lineWidth = r * 0.7;
    pen.beginPath();
    pen.arc(x, y, r, 0, 7);
    pen.stroke();
    pen.fill();
  }

  /** `ghost` = Ort des Geists im Zeitfahren. */
  update(x: number, z: number, race: Race | null, me: Racer, ghost: Vector3 | null): void {
    if (++this.skip >= 30 / DOT_RATE) {
      this.skip = 0;
      this.drawDots(race, me, ghost);
    }
    this.x = x;
    this.z = z;
    this.mark();
  }

  private mark(): void {
    const [px, py] = this.outline.at(this.x, this.z);
    const t = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
    if (t === this.last) return;
    this.last = t;
    this.marker.style.transform = t;
  }
}
