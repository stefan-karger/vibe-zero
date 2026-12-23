import { trackOf, type World } from '../worlds';
import { Outline } from './minimap';
import { trace, type Visor } from './visor';

const SVG = 'http://www.w3.org/2000/svg';

/** Lage in rem von der Bildmitte aus: Grundlinien von Name und Ort, Abstand der Pfeile, Größe der Karte und ihr Abstand vom rechten und unteren Rand. */
const PLACE = {
  wide: { name: -13.5, where: -9.2, arrows: 43, map: { size: 19, room: 24, right: 5.6, bottom: 5.6 } },
  flat: { name: -8.4, where: -4.6, arrows: 38, map: { size: 14, room: 18, right: 4.6, bottom: 4.6 } },
  tall: { name: -13, where: -9.6, arrows: 21.8, map: { size: 17, room: 20, right: 4.6, bottom: 4.6 } },
} as const;

/** Tasten für die Auswahl. Am Touchscreen tippt man auf die Pfeile und auf „Race“. */
const KEYS = {
  keys: [['A D', 'Track'], ['Enter', 'Race']],
  pad: [['Stick', 'Track'], ['A', 'Race']],
} as const;

/** Eine Taste mit Beschriftung darunter, Mitte bei x, Grundlinie der Kappe bei y. */
export function cap(into: Element, visor: Visor, key: string, what: string, x: number, y: number): void {
  const { rem } = visor;
  const make = (tag: string, at: Record<string, number>, text = '', cls = ''): void => {
    const e = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(at)) e.setAttribute(k, v.toFixed(1));
    if (cls) e.setAttribute('class', cls);
    e.textContent = text;
    into.append(e);
  };
  const caps = key.split(' ');
  caps.forEach((one, j) => {
    const width = Math.max(2.5, one.length * 0.8 + 1.4) * rem;
    const cx = x + (j - (caps.length - 1) / 2) * 2.9 * rem;
    make('rect', { x: cx - width / 2, y: y - 1.75 * rem, width, height: 2.5 * rem, rx: 0.35 * rem }, '', 'key');
    make('text', { x: cx, y }, one);
  });
  make('text', { x, y: y + 2.8 * rem }, what);
}

/** Auswahl der Strecke: ihr Name und Ort über dem Blick von außen, dazu die Karte. */
export class Chooser {
  private readonly title: SVGSVGElement;
  private readonly plan: SVGSVGElement;
  private readonly keys: SVGSVGElement;
  private readonly visor: Visor;
  private world: World | null = null;
  private outline: Outline | null = null;

  constructor(root: HTMLElement, visor: Visor) {
    this.title = root.querySelector<SVGSVGElement>('.title')!;
    this.plan = root.querySelector<SVGSVGElement>('.plan')!;
    this.keys = root.querySelector<SVGSVGElement>('.pickkeys')!;
    this.visor = visor;
  }

  show(world: World): void {
    if (world === this.world) return;
    this.world = world;
    this.outline = new Outline(trackOf(world));
    this.title.querySelector('.name')!.textContent = world.layout.name;
    this.title.querySelector('.where')!.textContent = world.place;
    this.draw();
  }

  /** Nach jeder Änderung der Bühne. */
  layout(): void {
    const { visor, title, keys } = this;
    const { rem, stage } = visor;
    const at = PLACE[stage.layout];
    const mid = (stage.inset.top - stage.inset.bottom) / 2;
    const set = (e: Element, values: Record<string, number>): void => { for (const [k, v] of Object.entries(values)) e.setAttribute(k, v.toFixed(1)); };
    set(title.querySelector('ellipse')!, { cx: 0, cy: mid + (at.name + 0.6) * rem, rx: (at.arrows + 6) * rem, ry: 11 * rem });
    set(title.querySelector('.name')!, { x: 0, y: mid + at.name * rem });
    set(title.querySelector('.where')!, { x: 0, y: mid + at.where * rem });
    // Zwei offene Winkel auf halber Höhe der Schrift
    const y = mid + (at.name - 2.1) * rem;
    const tip = (side: number): string => trace([[side * at.arrows * rem, y - 2 * rem], [side * (at.arrows + 1.8) * rem, y], [side * at.arrows * rem, y + 2 * rem]]);
    for (const p of title.querySelectorAll('.turn')) p.setAttribute('d', tip(-1) + tip(1));
    const list = stage.device === 'touch' ? [] : KEYS[stage.device];
    const row = keys.querySelector('g')!;
    row.textContent = '';
    list.forEach(([key, what], i) => cap(row, visor, key, what, (i - 0.5) * 11 * rem, visor.y(true, 7.6)));
    set(keys.querySelector('ellipse')!, { cx: 0, cy: visor.y(true, 6.8), rx: list.length ? 16 * rem : 0, ry: 5 * rem });
    this.draw();
  }

  private draw(): void {
    const { outline, visor } = this;
    if (!outline) return;
    const { map } = PLACE[visor.stage.layout];
    const k = Math.min(map.size / outline.span, map.room / outline.wide) * visor.rem;
    outline.put(this.plan, visor, visor.x(true, map.right) - outline.wide * k, visor.y(true, map.bottom), k);
  }
}
