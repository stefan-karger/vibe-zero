import type { Plan } from './plan.ts';
import { relief } from './relief.ts';
import '../ts-resolve.mjs';
const { Track } = await import('../../src/track/track.ts');
const { MARKS, moondogRidge } = await import('../../src/worlds/moondog/layout.ts');
const { BOUNCE, MOONLIGHT, NIGHT, SKYLIGHT } = await import('../../src/worlds/moondog/polar/air.ts');
const { GLACIER, ROCK, SEA_ICE, SNOW, snowTexture } = await import('../../src/worlds/moondog/polar/ground.ts');
const { Mountain, SEA } = await import('../../src/worlds/moondog/polar/mountain.ts');
const { buildBodies } = await import('../../src/worlds/moondog/environment.ts');
const { Skin } = await import('../../src/worlds/shared/body.ts');

const track = new Track(moondogRidge);
const pad = moondogRidge.zones.find(({ kind }) => kind === 'dash')!;
/** Härter als im Spiel: Von oben sieht man den Berg nur an Licht und Schatten. Dazu kommt schwaches Mondlicht von schräg oben, sonst sähe ein Schatten aus wie ein See. */
const EXPOSURE = 1.5;
const CONTRAST = 1.5;
const FILL = 0.14;
const step = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: readonly number[], b: readonly number[], t: number): number[] => a.map((v, i) => v + (b[i]! - v) * t);

/** Dieselben Flecken und Risse wie im Spiel, Wert 0 bis 1. */
const { data, width } = snowTexture().image as { data: Uint8Array; width: number };
const snow = (u: number, v: number, channel: number): number => {
  const x = u * width; const y = v * width; const i = Math.floor(x); const j = Math.floor(y); const p = x - i; const q = y - j;
  const g = (a: number, b: number): number => data[((((b % width) + width) % width) * width + (((a % width) + width) % width)) * 4 + channel]! / 255;
  return (g(i, j) * (1 - p) + g(i + 1, j) * p) * (1 - q) + (g(i, j + 1) * (1 - p) + g(i + 1, j + 1) * p) * q;
};
/** Licht der Nacht auf einen Stoff wie in ground.ts: Mond, Himmel, Widerschein des Schnees und Polarlicht aus Norden. 0 bis 255. */
const night = (body: readonly number[], lit: number, [x, y, z]: readonly [number, number, number]): number[] => {
  const moon = lit / (0.55 + 0.45 * lit); const fill = FILL * Math.max(0, 0.88 * y - 0.42 * x - 0.22 * z); const north = Math.max(0, Math.min(1, 0.15 - 0.85 * z));
  return body.map((c, i) => 255 * (1 - Math.exp(-((EXPOSURE * c * (MOONLIGHT[i]! * (moon + fill) + (BOUNCE[i]! + (SKYLIGHT[i]! - BOUNCE[i]!) * (0.5 + 0.5 * y)) * (0.82 + 0.30 * x) + [0.002, 0.034, 0.026][i]! * north)) ** CONTRAST))) ** (1 / 2.2));
};

/** Plan der Polarnacht: Gletscherberg und Meereis im Licht des tiefen Monds. */
export const moondog: Plan = {
  track,
  file: 'docs/polar-map.webp',
  about: 'circuit over the glacier at Whiteline Station',
  span: 4300,
  at: [770, -1215],
  lean: 0.2,
  sections: [
    [1.5, -1, 'Station', 'Recharge strip above the frozen sea'],
    [MARKS.climb + 4, 1, 'Climb', 'Up the glacier, 350 m higher'],
    [pad.t0, -1, 'Flank', 'Boost pad, the data archive straight ahead'],
    [MARKS.ridge + 2, -1, 'Ridge', 'Recharge at the highest point'],
    [MARKS.second - 5, -1, 'First hairpin', 'Off the ridge, across a first strip of ice'],
    [MARKS.bend + 2.6, -1, 'Ice hairpin', 'Clear ice from wall to wall'],
    [MARKS.third + 3, -1, 'Descent', 'Fast run down to the shore'],
    [MARKS.home - 4, 1, 'Last hairpin', 'Ice again, right before it tightens'],
  ],
  key: [['#7fefff', 'Track'], ['#a4f04a', 'Recharge strip'], ['#ffd866', 'Boost pad'], ['#ffffff', 'Clear ice']],
  plain: track.zones.map(({ s0, s1 }) => [s0 - 60, s1 + 60]),

  backdrop(sheet) {
    const mountain = new Mountain(track); const { arch, base, under, drifts } = buildBodies(track, mountain);
    return relief(sheet, moondog, {
      land: mountain, lamp: NIGHT, reach: NIGHT.shade.along, soft: 45, bodies: [arch, base, under, drifts], // ferne Gipfel beschatten auch im Spiel nichts
      // Wie in ground.ts: Steile Wände halten keinen Schnee, auf dem Meer liegt er nur dünn
      ground(lit, n, x, y, z) {
        const wide = snow(z / 710, x / 710, 3); const steep = 1 - n[1] + (wide - 0.5) * 0.16;
        let body = mix(SNOW.map((c) => c * (0.90 + 0.16 * wide)), GLACIER, step(0.17, 0.24, steep) * 0.8);
        body = mix(body, ROCK, step(0.29, 0.36, steep));
        const sea = 1 - step(SEA + 1, SEA + 5, y);
        if (sea > 0) {
          const floe = [(x * 0.8 - z * 0.6) / 1370, (x * 0.6 + z * 0.8) / 1370] as const; const patch = snow(...floe, 3);
          body = mix(body, SEA_ICE, sea * step(0.47, 0.58, 0.55 * wide + 0.45 * patch));
          body = body.map((c) => c * (1 - 0.55 * sea * Math.max(snow(x / 520, z / 520, 2) * step(0.38, 0.56, patch), snow(...floe, 2))));
        }
        return night(body, lit, n);
      },
      wall(color, skin, lit, n) { return skin === Skin.Light ? color.map((c) => 255 * (1 - Math.exp(-2.6 * c)) ** (1 / 2.2)) : night(color, lit, n); },
    }) + `<linearGradient id="oben" x2="0" y2="1">${[1, 0.84, 0.5, 0.16, 0].map((o, i) => `<stop offset="${i / 4}" stop-color="#0a1020" stop-opacity="${o}"/>`).join('')}</linearGradient><rect width="${sheet.MAP}" height="80" fill="url(#oben)"/>`; // sonst endet dort ein Schatten wie abgeschnitten
  },
};
