import type { Ctx } from './glyphs';

/** Blockbuchstaben aller Leuchtschriften, Raster 4 x 6 mit gekappten Ecken. Nur was in Namen vorkommt. */
const LETTERS: Readonly<Record<string, readonly (readonly number[])[]>> = {
  A: [[0, 6, 0, 2, 2, 0, 4, 2, 4, 6], [1.2, 4, 4, 4]],
  B: [[0, 1.2, 0, 6, 3, 6, 4, 5, 4, 4, 3, 3, 1.2, 3], [0, 0, 3, 0, 3.7, 1, 3, 3]],
  D: [[0, 1.2, 0, 6, 3, 6, 4, 5, 4, 1, 3, 0, 0, 0]],
  E: [[4, 0, 0, 0], [0, 1.2, 0, 5, 1, 6, 4, 6], [1.2, 3, 3.6, 3]],
  F: [[4, 0, 0, 0], [0, 1.2, 0, 6], [1.2, 3, 3.6, 3]],
  G: [[4, 0, 1, 0, 0, 1, 0, 5, 1, 6, 4, 6, 4, 3.2, 2.2, 3.2]],
  H: [[0, 0, 0, 6], [4, 0, 4, 6], [1.2, 3, 4, 3]],
  I: [[2, 0, 2, 6]],
  L: [[0, 0, 0, 5, 1, 6, 4, 6]],
  M: [[0, 6, 0, 1, 1, 0, 3, 0, 4, 1, 4, 6], [2, 1.2, 2, 4]],
  N: [[0, 6, 0, 0, 3, 0, 4, 1, 4, 6]],
  O: [[2, 0, 3, 0, 4, 1, 4, 5, 3, 6, 1, 6, 0, 5, 0, 1, 1, 0, 2.1, 0]],
  P: [[0, 6, 0, 0, 3, 0, 4, 1, 4, 2.6, 3, 3.6, 1.2, 3.6]],
  R: [[0, 6, 0, 0, 3, 0, 4, 1, 4, 2, 3, 3, 1.2, 3], [2.4, 3.6, 4, 6]],
  S: [[4, 0, 1, 0, 0, 1, 0, 2, 1, 3, 3, 3, 4, 4, 4, 5, 3, 6, 0, 6]],
  T: [[0, 0, 4, 0], [2, 1.1, 2, 6]],
  U: [[0, 0, 0, 5, 1, 6, 3, 6, 4, 5, 4, 0]],
  V: [[0, 0, 0, 1.2, 2, 5.7, 4, 1.2, 4, 0]],
  W: [[0, 0, 0, 5, 1, 6, 3, 6, 4, 5, 4, 0], [2, 2, 2, 4.8]],
  Y: [[0, 0, 0, 2, 1, 3, 3, 3, 4, 2, 4, 0], [2, 3.8, 2, 6]],
  Z: [[0, 0, 4, 0, 4, 1, 0, 5, 0, 6, 4, 6]],
};

/** Lässt sich der Text schreiben? */
export const canWrite = (text: string): boolean => [...text].every((ch) => ch === ' ' || ch in LETTERS);
/** Breite eines Zeichens in Schritten. */
const stepOf = (ch: string): number => (ch === 'I' ? 0.46 : ch === ' ' ? 0.5 : 1);
export const steps = (text: string): number => [...text].reduce((sum, ch) => sum + stepOf(ch), 0);

/** Schreibt ein Wort in ein Feld der Breite w und Höhe h, Mitte bei (cx, cy). */
export function word(c: Ctx, text: string, cx: number, cy: number, w: number, h: number): void {
  const pitch = w / steps(text); let x = cx - w / 2;
  c.save(); c.lineCap = 'butt'; c.lineJoin = 'miter'; c.miterLimit = 2;
  for (const ch of text) {
    const step = pitch * stepOf(ch);
    c.save(); c.translate(x + step / 2 - pitch * 0.36, cy - h / 2); c.scale((pitch * 0.72) / 4, h / 6); c.lineWidth = 0.95;
    for (const p of LETTERS[ch] ?? []) { c.beginPath(); c.moveTo(p[0]!, p[1]!); for (let k = 2; k < p.length; k += 2) c.lineTo(p[k]!, p[k + 1]!); c.stroke(); }
    c.restore(); x += step;
  }
  c.restore();
}
