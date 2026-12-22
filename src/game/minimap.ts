import type { Track } from '../track/track';
import { trace, type Point, type Visor } from './visor';

/** Höhe der Karte und ihr Abstand vom linken und unteren Rand, in rem. */
const SIZE = 15.2;
const LEFT = 5;
const BOTTOM = 5.4;

/**
 * Grundriss der Strecke auf der Visierscheibe. Die Linie wird nur bei neuer Fenstergröße gezeichnet, danach
 * bewegt sich nur noch die Marke per transform. So bleibt das Neuzeichnen beim Compositor.
 */
export class Minimap {
  private readonly points: Point[] = [];
  private readonly finish: readonly [Point, Point];
  private readonly x0: number;
  private readonly z1: number;
  private readonly span: number;
  private readonly visor: Visor;
  private readonly svg: SVGElement;
  private readonly marker: HTMLElement;
  private last = '';

  constructor(svg: SVGElement, marker: HTMLElement, visor: Visor, track: Track, samples = 260) {
    this.svg = svg;
    this.marker = marker;
    this.visor = visor;
    for (let i = 0; i < samples; i++) {
      const p = track.frameAt((i / samples) * track.length).pos;
      this.points.push([p.x, p.z]);
    }
    const xs = this.points.map((p) => p[0]);
    const zs = this.points.map((p) => p[1]);
    this.x0 = Math.min(...xs);
    this.z1 = Math.max(...zs);
    this.span = this.z1 - Math.min(...zs);
    // Ziellinie quer zur Fahrbahn
    const f = track.frameAt(0);
    const w = this.span * 0.042;
    this.finish = [[f.pos.x - f.right.x * w, f.pos.z - f.right.z * w], [f.pos.x + f.right.x * w, f.pos.z + f.right.z * w]];
  }

  private at(x: number, z: number): Point {
    const { visor } = this;
    const k = (SIZE * visor.rem) / this.span;
    return visor.bend(visor.x(false, LEFT) + (x - this.x0) * k, visor.y(true, BOTTOM) + (z - this.z1) * k);
  }

  layout(): void {
    const line = `${trace(this.points.map(([x, z]) => this.at(x, z)))}Z`;
    for (const name of ['casing', 'road']) this.svg.querySelector(`.${name}`)!.setAttribute('d', line);
    this.svg.querySelector('.finish')!.setAttribute('d', trace(this.finish.map(([x, z]) => this.at(x, z))));
    this.last = '';
  }

  update(x: number, z: number): void {
    const [px, py] = this.at(x, z);
    const t = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
    if (t === this.last) return;
    this.last = t;
    this.marker.style.transform = t;
  }
}
