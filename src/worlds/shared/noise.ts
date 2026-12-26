/** Zufall mit festem Anfang, damit eine Textur bei jedem Laden gleich aussieht. */
export const seeded = (seed: number) => (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Weiches Rauschen auf einem Gitter aus cx mal cy Zellen, in beiden Richtungen nahtlos. u und v laufen von 0 bis 1. */
export function lattice(rnd: () => number, cx: number, cy: number): (u: number, v: number) => number {
  const t = Float32Array.from({ length: cx * cy }, rnd); const s = (x: number): number => x * x * (3 - 2 * x);
  return (u, v) => { const x = u * cx; const y = v * cy; const i = Math.floor(x); const k = Math.floor(y); const p = s(x - i); const q = s(y - k); const g = (a: number, b: number): number => t[(b % cy) * cx + (a % cx)]!; return (g(i, k) * (1 - p) + g(i + 1, k) * p) * (1 - q) + (g(i, k + 1) * (1 - p) + g(i + 1, k + 1) * p) * q; };
}
