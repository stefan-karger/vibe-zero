import { describe, expect, it } from 'vitest';
import { Box3, Vector3 } from 'three';
import { Body, Skin, type Look } from '../src/worlds/shared/body';

const LOOK: Look = { skin: Skin.Stone, color: [1, 1, 1] };
const AXES = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) };

describe('Balken', () => {
  // Zeigt `side` längs des Balkens, blieb von ihm früher nur ein unsichtbarer Strich
  it.each(Object.entries(AXES).flatMap(([way, d]) => Object.entries(AXES).map(([name, side]) => [way, name, d, side] as const)))('längs %s mit der Seite %s hat er Breite und Dicke', (_, __, d, side) => {
    const body = new Body().beam(new Vector3(), d.clone().multiplyScalar(20), side, 2, 3, LOOK);
    const size = new Box3().setFromBufferAttribute(body.geometry().getAttribute('position') as never).getSize(new Vector3()).toArray().sort((a, b) => a - b);
    [2, 3, 20].forEach((want, i) => expect(size[i]).toBeCloseTo(want, 4));
  });
});
