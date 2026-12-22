/** Geschlossener uniformer kubischer B-Spline. C2-stetig, also ohne Krümmungssprünge bei 1000 km/h. */
export function bsplineWeights(f: number): [number, number, number, number] {
  const f2 = f * f;
  const f3 = f2 * f;
  return [
    (1 - 3 * f + 3 * f2 - f3) / 6,
    (4 - 6 * f2 + 3 * f3) / 6,
    (1 + 3 * f + 3 * f2 - 3 * f3) / 6,
    f3 / 6,
  ];
}

/**
 * Wertet eine zyklische Skalarfolge bei Parameter t aus.
 * `lapOffset` wird pro Umlauf addiert (für den Rollwinkel, der pro Runde -360° sammelt).
 */
export function evalClosed(values: readonly number[], t: number, lapOffset = 0): number {
  const n = values.length;
  const i = Math.floor(t);
  const w = bsplineWeights(t - i);
  let out = 0;
  for (let k = 0; k < 4; k++) {
    const idx = i + k - 1;
    const wrapped = ((idx % n) + n) % n;
    const laps = Math.floor(idx / n);
    out += w[k]! * (values[wrapped]! + laps * lapOffset);
  }
  return out;
}
