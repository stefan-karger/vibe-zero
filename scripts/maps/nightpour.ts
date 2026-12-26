import { Vector3 } from 'three';
import type { Lamp } from '../../src/worlds/shared/sunmap.ts';
import type { Body } from '../../src/worlds/shared/body.ts';
import type { Plan } from './plan.ts';
import { relief } from './relief.ts';
import '../ts-resolve.mjs';
const { Track } = await import('../../src/track/track.ts');
const { MARKS, nightpourFoundry } = await import('../../src/worlds/nightpour/layout.ts');
const { EMBER } = await import('../../src/worlds/nightpour/works/air.ts');
const { Yard } = await import('../../src/worlds/nightpour/works/yard.ts');
const { buildBodies } = await import('../../src/worlds/nightpour/environment.ts');
const { Skin } = await import('../../src/worlds/shared/body.ts');
const { lattice, seeded } = await import('../../src/worlds/shared/noise.ts');

const track = new Track(nightpourFoundry);
/** Mitte des Blatts. So weit im Südosten, dass an keinem Rand ein Bau angeschnitten wird. */
const AT = [1285, -200] as const;
/** Der Schein der Gießhalle kommt wie im Spiel aus Osten, aber von höher oben: So flach wie dort läge das ganze Werk im Schatten. */
const lamp: Lamp = { dir: new Vector3(0.80, 0.56, -0.21).normalize(), view: { wide: 0, tall: 0, deep: 0, middle: new Vector3(AT[0], 60, AT[1]) }, shade: { along: 0, across: 0, n: 0, m: 0 } }; // Raster und Ausdehnung setzt relief.ts
const SKY = [0.030, 0.029, 0.038] as const;
const SHINE = [0.30, 0.225, 0.225] as const;

/** Flecken der Schlacke, grob, mittel und fein, je 0 bis 1. */
const rnd = seeded(41); const FIELD = 4000; const patches = [18, 70, 330].map((cells) => lattice(rnd, cells, cells));
const slag = (x: number, z: number, i: number): number => { const t = (v: number): number => ((v / FIELD) % 1 + 1) % 1; return patches[i]!(t(x), t(z)); };
/** Linear nach Bildschirm, 0 bis 255. */
const show = (c: readonly number[]): number[] => c.map((v) => 255 * (1 - Math.exp(-2.4 * v)) ** (1 / 2.2));
/** `red` ist der Schein der glühenden Flächen. */
const night = (body: readonly number[], lit: number, up: number, red = 0): number[] => show(body.map((c, i) => c * (SKY[i]! * (1.4 + 1.6 * up) + SHINE[i]! * lit + 2.4 * EMBER[i]! * red)));

/** Schein der glühenden Flächen auf dem Boden, je Punkt eines Rasters von 20 m aufsummiert. */
function shine(bodies: readonly Body[]): (x: number, z: number) => number {
  const STEP = 20; const n = 280; const [x0, z0] = [AT[0] - 2800, AT[1] - 2800]; const field = new Float32Array(n * n);
  for (const body of bodies) {
    const g = body.geometry(); const [pos, col] = [g.getAttribute('position'), g.getAttribute('aCol')]; const idx = g.index!;
    for (let t = 0; t < idx.count; t += 3) {
      const [r, , blue, skin] = [0, 1, 2, 3].map((k) => col.getComponent(idx.getX(t), k)) as [number, number, number, number];
      // Schacht und Leitung glühen gleichmäßig, Bögen und flüssiger Stahl so stark wie ihre Farbe. Weißes Licht und kaltes Eisen zählen nicht
      const hot = skin === Skin.Gold ? 1 : (skin === Skin.Cast || skin === Skin.Light) && r > 1.3 * blue ? (r / 255) ** 2 / 0.25 : 0; if (!hot) continue;
      const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(pos, idx.getX(t + k))) as [Vector3, Vector3, Vector3]; const [p, q] = [b.sub(a), c.sub(a)]; const up = 45;
      // Lange Flächen wie die Rinne in Stücke von höchstens 60 m teilen, sonst käme ihr ganzer Schein aus der Mitte
      const parts = Math.ceil(Math.max(p.length(), q.length(), p.distanceTo(q)) / 60); const power = hot * new Vector3().crossVectors(p, q).length() / 2 / parts ** 2 * up;
      const spot = (u: number, v: number): void => {
        const mid = a.clone().addScaledVector(p, u / parts).addScaledVector(q, v / parts); const [ci, cj] = [(mid.x - x0) / STEP, (mid.z - z0) / STEP];
        for (let j = Math.max(0, Math.floor(cj) - 25); j < Math.min(n, cj + 25); j++) for (let i = Math.max(0, Math.floor(ci) - 25); i < Math.min(n, ci + 25); i++) field[j * n + i]! += power / ((x0 + i * STEP - mid.x) ** 2 + (z0 + j * STEP - mid.z) ** 2 + up * up) ** 1.5;
      };
      for (let u = 0; u < parts; u++) for (let v = 0; u + v < parts; v++) { spot(u + 1 / 3, v + 1 / 3); if (u + v < parts - 1) spot(u + 2 / 3, v + 2 / 3); }
    }
  }
  return (x, z) => { const u = Math.max(0, Math.min(n - 1.001, (x - x0) / STEP)); const v = Math.max(0, Math.min(n - 1.001, (z - z0) / STEP)); const i = Math.floor(u); const j = Math.floor(v); const [p, q, o] = [u - i, v - j, j * n + i]; return (field[o]! * (1 - p) + field[o + 1]! * p) * (1 - q) + (field[o + n]! * (1 - p) + field[o + n + 1]! * p) * q; };
}

/** Plan des Stahlwerks: schwarze Schlacke, Stahl und die Leitung zur heißen Kurve, wie in der letzten Runde. */
export const nightpour: Plan = {
  track,
  file: 'docs/foundry-map.webp',
  about: 'circuit through the works at Cinder Basin',
  span: 4600,
  at: AT,
  lean: 0.2,
  sections: [
    [1, 1, 'Gantry', 'Short recharge strip past the start gantry'],
    [MARKS.narrow + 2, -1, 'Narrows', 'Half as wide, climbing past the tower'],
    [MARKS.tower + 3, -1, 'Furnace bend', 'The inside burns more every lap'],
    [nightpourFoundry.zones.find((z) => z.kind === 'dash')!.t0, -1, 'Chute', 'Boost pad on the way down'],
    [MARKS.hall + 1.5, -1, 'Basin', 'Recharge before the lowest bend'],
    [MARKS.slalom + 5, 1, 'Slalom', 'Quick left and right past the arches'],
    [MARKS.home + 4, -1, 'Last bend', 'Wide again, all the way to the line'],
  ],
  key: [['#7fefff', 'Track'], ['#a4f04a', 'Recharge strip'], ['#ffd866', 'Boost pad'], ['#ff4a3d', 'Hot steel']],
  plain: track.zones.map(({ s0, s1 }) => [s0 - 60, s1 + 60]),

  backdrop(sheet) {
    const yard = new Yard(); const { arch, under, plant } = buildBodies(track, yard); const red = shine([arch, under, plant]);
    return relief(sheet, nightpour, {
      land: yard, lamp, reach: 6000, soft: 8, bodies: [arch, under, plant],
      ground(lit, n, x, _y, z) { const a = slag(x, z, 0); const b = slag(x, z, 1); const c = slag(x, z, 2); const body = 0.105 * (0.62 + 0.5 * a) * (0.80 + 0.32 * b) * (0.84 + 0.3 * c); return night([body, 0.95 * body, 1.04 * body], lit, n[1], Math.min(1.2, red(x, z))); },
      wall(color, skin, lit, n) {
        if (skin === Skin.Light) return color[0] > 1.5 * color[2] ? show(color.map((c) => 5 * c)) : night([0.5, 0.5, 0.5], lit, 1); // Flüssiger Stahl leuchtet. Flutlichter nicht, hell blieben von ihnen nur Striche übrig
        if (skin === Skin.Cast) return show(color.map((c) => 5 * c + 0.01));
        if (skin === Skin.Gold) return show([0.50, 0.030, 0.018].map((c) => c * (0.7 + 0.6 * lit))); // Schacht und Leitung glühen
        return night(color.map((c) => 0.24 + 6 * c), lit, Math.max(0, n[1]));
      },
    });
  },
};
