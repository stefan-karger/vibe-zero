import { Matrix4, Vector3 } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ACROSS, ALONG, CELL, Footing, silhouette } from '../src/render/shadows';
import { createFrame, createSurfacePoint, isTube, type Track, type TrackLocal } from '../src/track/track';
import { VEHICLES } from '../src/vehicles';
import { trackOf, WORLDS } from '../src/worlds';

const HOVER = 1.6;

/** Lage eines Gleiters über dieser Stelle, um `turn` nach rechts gedreht. */
function above(track: Track, s: number, u: number, h = HOVER, turn = 0): Matrix4 {
  const f = track.frameAt(s); const { pos, normal, lateral } = track.surface(f, u, h, createSurfacePoint());
  const back = f.tangent.clone().multiplyScalar(-Math.cos(turn)).addScaledVector(lateral, -Math.sin(turn));
  return new Matrix4().makeBasis(new Vector3().crossVectors(normal, back), normal, back).setPosition(pos);
}

describe.each(WORLDS.map((world) => ({ track: trackOf(world) })))('Schatten auf $track.name', ({ track }) => {
  const footing = new Footing(track); const at = createSurfacePoint(); const p = new Vector3(); const n = new Vector3(); const t = new Vector3(); const r = new Vector3(); const local: TrackLocal = { s: 0, u: 0, h: 0, frame: createFrame() };

  it('liegen unter dem Gleiter und schmiegen sich an die Fahrbahn, auch in Röhre, Looping und Kuppe', () => {
    let worst = 0; let where = '';
    for (let s = 5; s < track.length; s += 23) {
      if (track.zoneAt('gap', s)) continue;
      const f = track.frameAt(s); const half = f.width / 2; const round = isTube(f);
      for (const lane of [-0.8, -0.3, 0, 0.5]) {
        const u = lane * half; const spot = footing.under(above(track, s, u), s)!; expect(spot, `s=${s} u=${u}`).not.toBeNull();
        track.surface(f, u, 0, at); p.fromArray(spot, 0); n.fromArray(spot, 4); t.fromArray(spot, 8); r.crossVectors(t, n).normalize();
        expect(p.distanceTo(at.pos)).toBeLessThan(0.05); expect(spot[3]).toBeCloseTo(HOVER, 1); expect(n.dot(at.normal)).toBeGreaterThan(0.9999); expect(r.dot(at.lateral)).toBeGreaterThan(0.995);
        expect(spot[12]).toBeCloseTo(u, 1); expect(Math.sign(spot[13]!)).toBe(round ? -1 : 1); expect(spot[14]).toBeCloseTo(0, 1);
        // Dieselbe Fläche wie im Shader: Sie darf nur wenig neben der Fahrbahn liegen, sonst schwebt der Schatten
        for (const [x, y] of [[-4, 0], [4, 0], [0, -6], [0, 6], [3, 5]] as const) {
          const q = p.clone().addScaledVector(r, x).addScaledVector(t, y).addScaledVector(n, 0.5 * (spot[7]! * x * x + spot[11]! * y * y));
          const to = track.locate(q, s + y, local); if (!round && Math.abs(to.u) > to.frame.width / 2) continue;
          if (Math.abs(to.h) > worst) { worst = Math.abs(to.h); where = `s=${s} u=${u.toFixed(1)} (${x}, ${y})`; }
        }
      }
    }
    expect(worst, where).toBeLessThan(0.3);
  });

  it('drehen sich mit dem Gleiter', () => {
    for (const turn of [-0.4, 0.25]) expect(footing.under(above(track, 300, 2, HOVER, turn), 300)![14]).toBeCloseTo(turn, 2);
  });

  it('fehlen, wo keine Fahrbahn ist, weit oben und bei allen, die gerade weg sind', () => {
    expect(footing.under(above(track, 300, 0, 30), 300)).toBeNull();
    expect(footing.under(new Matrix4().setPosition(0, -1e5, 0), 300)).toBeNull();
    const flat = [...Array(200).keys()].map((i) => i * 20).find((s) => !isTube(track.frameAt(s)) && Math.abs(track.frameAt(s).curl) < 1e-6)!;
    expect(footing.under(above(track, flat, track.frameAt(flat).width / 2 + 5), flat)).toBeNull();
    for (const { kind, s0, s1 } of track.zones) if (kind === 'gap') expect(footing.under(above(track, (s0 + s1) / 2, 0), (s0 + s1) / 2)).toBeNull();
  });

  it('der Sonne bleiben aus, wo ein Bauwerk im Weg steht', () => {
    const lit = new Footing(track); const at = above(track, 300, 0); const sun = { dir: new Vector3(0, 1, 0), share: 0.6 };
    expect(lit.under(at, 300)![15]).toBe(0);
    lit.sun = { ...sun, lit: () => 1 }; expect(lit.under(at, 300)![15]).toBeCloseTo(0.99);
    lit.sun = { ...sun, lit: () => 0 }; expect(lit.under(at, 300)![15]).toBe(0);
  });
});

describe('Umriss', () => {
  beforeAll(async () => {
    const files = import.meta.glob<string>('../src/vehicles/*/*.bin', { query: '?url&inline', import: 'default' }); const real = fetch;
    vi.stubGlobal('fetch', async (url: string) => real(await files[`../src${url.split('/src')[1]!}`]!()));
    await Promise.all(VEHICLES.map((v) => v.form.load?.()));
    vi.unstubAllGlobals();
  });

  it.each(VEHICLES.map((v) => ({ name: v.name, form: v.form })))('von $name: gefüllt, seitengleich, am Rand leer', ({ form }) => {
    for (const level of [0, 3] as const) {
      const g = form.mesh(level); g.computeBoundingBox(); const { min, max } = g.boundingBox!; const cells = silhouette(g); const cell = (j: number, k: number): number => cells[k * ACROSS + j]!;
      // Der ganze Gleiter passt mit seinem weichen Rand hinein
      expect(Math.max(-min.x, max.x)).toBeLessThan((ACROSS / 2) * CELL - 0.6); expect(Math.max(-min.z, max.z)).toBeLessThan((ALONG / 2) * CELL - 0.6);
      for (let j = 0; j < ACROSS; j++) expect(cell(j, 0) + cell(j, ALONG - 1)).toBe(0);
      let most = 0; let sum = 0; let skew = 0;
      for (let k = 0; k < ALONG; k++) { expect(cell(0, k) + cell(ACROSS - 1, k)).toBe(0); for (let j = 0; j < ACROSS / 2; j++) { const a = cell(j, k); const b = cell(ACROSS - 1 - j, k); most = Math.max(most, a, b); sum += a + b; skew += Math.abs(a - b); } }
      expect(most).toBeGreaterThan(225); expect(skew / sum).toBeLessThan(0.05);
      const area = (sum / 255) * CELL * CELL; expect(area).toBeGreaterThan(8); expect(area).toBeLessThan((max.x - min.x) * (max.z - min.z));
    }
  });
});
