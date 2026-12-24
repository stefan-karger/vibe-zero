export type P3 = readonly [number, number, number];
export type P2 = readonly [number, number];

export const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smooth = (a: number, b: number, x: number): number => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const range = (a: number, b: number, n: number): number[] => Array.from({ length: n + 1 }, (_, i) => (i === n ? b : mix(a, b, i / n)));

/** Monotone kubische Kurve durch Stützstellen: keine Überschwinger zwischen den Spanten. */
export function curve(keys: readonly P2[]): (x: number) => number {
  const n = keys.length;
  const slope = keys.map((_, i) => {
    if (i === 0 || i === n - 1) { const [x0, y0] = keys[i ? i - 1 : 0]!; const [x1, y1] = keys[i || 1]!; return (y1 - y0) / (x1 - x0); }
    const [x0, y0] = keys[i - 1]!; const [x1, y1] = keys[i]!; const [x2, y2] = keys[i + 1]!;
    const a = (y1 - y0) / (x1 - x0); const b = (y2 - y1) / (x2 - x1);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (x) => {
    if (x <= keys[0]![0]) return keys[0]![1];
    if (x >= keys[n - 1]![0]) return keys[n - 1]![1];
    let i = 0;
    while (x > keys[i + 1]![0]) i++;
    const [x0, y0] = keys[i]!; const [x1, y1] = keys[i + 1]!; const h = x1 - x0; const t = (x - x0) / h;
    const t2 = t * t; const t3 = t2 * t;
    return y0 * (2 * t3 - 3 * t2 + 1) + slope[i]! * h * (t3 - 2 * t2 + t) + y1 * (3 * t2 - 2 * t3) + slope[i + 1]! * h * (t3 - t2);
  };
}
