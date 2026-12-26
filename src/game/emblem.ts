import { CUP } from './cup';

type Point = readonly [number, number];
/** Farbe der Medaillen: Gold, Silber, Bronze. */
export const METALS = ['#ffcf4a', '#b9cedd', '#d9824a'] as const;
const NIGHT = '#0b1226';
const DARK = '#2b4760';

/** Die Null aus dem Schriftzug: außen und innen, Ecken reihum ab links oben. */
const OUTER: readonly Point[] = [[-30.6, -100], [73.4, -100], [101.6, -64], [74.4, 64], [30.8, 100], [-73.2, 100], [-101.6, 64], [-74.4, -64]];
const INNER: readonly Point[] = [[-8, -56], [32, -56], [43, -42], [25.2, 42], [8.2, 56], [-31.8, 56], [-42.8, 42], [-25, -42]];

const mix = ([a, b]: Point, [c, d]: Point, k: number): Point => [a + (c - a) * k, b + (d - b) * k];
const trace = (points: readonly Point[]): string => `M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`;
/** Der Ring auf der Bahn `k`, 0 außen, 1 innen. */
const lane = (k: number): Point[] => OUTER.map((p, i) => mix(p, INNER[i]!, k));

/** Ein Viertel davon als Zug, an beiden Enden um `cut` gekürzt. Gezählt ab oben rechts im Uhrzeigersinn. */
function quarter(k: number, q: number, cut: number): Point[] {
  const e = lane(k);
  const at = (i: number): Point => e[(i + 8) % 8]!;
  const half = (i: number): Point => mix(at(i), at(i + 1), 0.5);
  const short = (from: Point, to: Point): Point => mix(from, to, cut / Math.hypot(to[0] - from[0], to[1] - from[1]));
  const [a, b] = [at(2 * q + 1), at(2 * q + 2)];
  return [short(half(2 * q), a), a, b, short(half(2 * q + 2), b)];
}

const length = (p: readonly Point[]): number => p.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - p[i]![0], y - p[i]![1]), 0);

export interface EmblemState {
  /** So viele Rennen sind gefahren, ihre Viertel leuchten in der Farbe der Strecke. */
  raced?: number;
  /** Dieses Viertel ist das nächste und steht als Umriss da. */
  next?: number;
  /** Platz 1 bis 3: ganz aus Metall. */
  place?: number;
  /** In der Mitte, groß und klein dahinter. */
  text?: string;
  small?: string;
}

/** Zeichen des Cups: die Null aus vier Leuchtröhren, je Viertel eine Strecke. */
export function emblem({ raced = CUP.tracks.length, next = -1, place, text = '', small = '' }: EmblemState = {}): string {
  const metal = place === undefined ? undefined : METALS[place - 1];
  let body = '';
  for (let q = 0; q < CUP.tracks.length; q++) {
    const own = CUP.tracks[q]!.tint;
    const color = metal ?? (q < raced ? own : DARK);
    const lit = metal !== undefined || q < raced;
    body += `<path d="${trace([...quarter(-0.03, q, 3), ...quarter(1, q, 3).reverse()])}Z" fill="${NIGHT}" stroke="#04070f" stroke-width="4" stroke-linejoin="round"/><path d="${trace([...quarter(0.05, q, 6), ...quarter(0.92, q, 6).reverse()])}Z" fill="#18233f"/>`;
    for (const [k, width, tubes] of [[0.27, metal ? 13 : 10.5, 5], [0.71, metal ? 10 : 10.5, 4]] as const) {
      const p = quarter(k, q, 10);
      if (q === next) {
        body += `<path d="${trace(quarter(k, q, 8))}" fill="none" stroke="${own}" stroke-width="${width + 1}"/><path d="${trace(quarter(k, q, 9.5))}" fill="none" stroke="${NIGHT}" stroke-width="${width - 3}"/>`;
        continue;
      }
      const line = (stroke: string, w: number, opacity: number): string => `<path d="${trace(p)}" fill="none" stroke="${stroke}" stroke-width="${w.toFixed(1)}" stroke-dasharray="${((length(p) - 5 * (tubes - 1)) / tubes).toFixed(2)} 5" opacity="${opacity}"/>`;
      // Der Schein sind zwei breite blasse Striche: Ein Weichzeichner kostet auf dem Handy bei jedem Neumalen
      if (lit) body += line(color, width + 11, 0.16) + line(color, width + 6, 0.26);
      body += line(color, width, 1);
      if (lit) body += line('#fff', width * 0.32, 0.85);
    }
  }
  const words = text && `<text x="${small ? -1 : 0}" y="17" text-anchor="middle" font-size="${small ? 46 : 56}" fill="${metal ?? '#fff'}">${text}<tspan font-size="24" fill="#b9d3dd">${small}</tspan></text>`;
  return `<svg class="emblem" viewBox="-116 -116 232 232" aria-hidden="true">${body}${words}</svg>`;
}

/** Kleine Medaille in Schriftgröße: dieselbe Null als volle Fläche mit dem Platz darin. Leer ab Platz 4. */
export const medal = (place: number): string => (METALS[place - 1] ? `<svg class="medal" viewBox="-112 -110 224 220" role="img" aria-label="Best result: ${place}"><path d="${trace(lane(0))}Z" fill="${METALS[place - 1]}"/><text y="52" text-anchor="middle" font-size="150">${place}</text></svg>` : '');
