import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Batch } from '../src/worlds/saltglass/city/batch';
import { gatherGlow, GLOW, glowPart, glowTexture } from '../src/worlds/saltglass/city/glow';
import type { City } from '../src/worlds/saltglass/city/kit';
import { saltglassBarrage } from '../src/worlds/saltglass/layout';
import { Track } from '../src/track/track';

const track = new Track(saltglassBarrage);
const SIZE = 4;
const atlas = new Uint8Array(SIZE * SIZE * 4 * 64).fill(255);

/** Ein leuchtendes Schild quer zur Fahrt, `u` Meter neben der Mitte und `h` Meter über der Fahrbahn. */
function sign(s: number, u: number, h: number): Batch {
  const f = track.frameAt(s); const at = (du: number, dh: number): Vector3 => f.pos.clone().addScaledVector(f.right, u + du).addScaledVector(f.up, h + dh);
  const b = new Batch(); b.style({ layer: 1, a: [1, 0, 0], ai: 3 });
  b.quad(at(-3, -4), at(3, -4), at(3, 4), at(-3, 4), 0, 0, 1, 1); b.quad(at(3, -4), at(-3, -4), at(-3, 4), at(3, 4), 0, 0, 1, 1);
  return b;
}

/** Hellste Stelle einer Stufe: Streckenmeter und Zeile im abgewickelten Kasten. */
function brightest(light: Float32Array, box: number, level = 0): { s: number; row: number; power: number } {
  let best = { s: 0, row: 0, power: 0 }; const part = glowPart(box, level);
  for (let row = 0; row < GLOW.rows; row++) for (let x = 0; x < part.width; x++) {
    const power = light[((part.y + row) * GLOW.columns + part.x + x) * 3]!;
    if (power > best.power) best = { s: ((x + 0.5) / part.width) * track.length, row, power };
  }
  return best;
}

describe('Lichttafel', () => {
  const s = track.length * 0.05; const half = track.frameAt(s).width / 2;
  const nearest = (): { d: number; s: number; y: number } => ({ d: 0, s, y: 0 });
  const light = (u: number, h: number): Float32Array => gatherGlow(track, { nearest } as unknown as City, [sign(s, u, h)], atlas, SIZE);

  it('legt ein Schild an der Wand dorthin, wo es an der Strecke steht', () => {
    const right = brightest(light(half + GLOW.boxes[0].side, 12), 0); const left = brightest(light(-half - GLOW.boxes[0].side, 12), 0);
    expect(right.power).toBeGreaterThan(0);
    expect(Math.abs(right.s - s)).toBeLessThan(6); expect(Math.abs(left.s - s)).toBeLessThan(6);
    // Linke Wand in den unteren, rechte Wand in den oberen Zeilen, beide gleich weit vom Rand
    expect(left.row).toBeLessThan(GLOW.rows / 4); expect(right.row).toBeGreaterThanOrEqual((GLOW.rows * 3) / 4);
    expect(Math.abs(left.row + right.row - (GLOW.rows - 1))).toBeLessThanOrEqual(1);
  });

  it('rückt Schilder hinter der Wand mit der Entfernung nach vorn', () => {
    const far = light(half + GLOW.boxes[1].side + 25, 12); const at = [1, 2, 3].map((k) => brightest(far, 1, k).s);
    expect(at[1]!).toBeLessThan(at[0]!); expect(at[2]!).toBeLessThan(at[1]!);
  });

  it('legt die Stufen nebeneinander, ohne dass sie sich berühren', () => {
    for (let k = 2; k < GLOW.levels; k++) { const a = glowPart(0, k - 1); expect(glowPart(0, k).x - a.x - a.width).toBeGreaterThanOrEqual(2); }
    const last = glowPart(0, GLOW.levels - 1); expect(last.x + last.width).toBeLessThan(GLOW.columns);
  });

  it('packt das Licht ohne Überlauf in die Textur', () => {
    const t = glowTexture(light(half + 5, 8)); const data = t.image.data as Uint8Array;
    expect(data.length).toBe(GLOW.columns * GLOW.rows * 2 * GLOW.boxes.length * 4);
    expect(Math.max(...[0, 1, 2].map((k) => { let m = 0; for (let i = k; i < data.length; i += 4) m = Math.max(m, data[i]!); return m; }))).toBeGreaterThan(20);
  });
});
