import type { IUniform } from 'three';

/**
 * Gemeinsame Regeln für alle Materialien.
 *
 * - Fragment-Shader geben lineares HDR aus: kein Tonemapping, keine Farbraumumrechnung.
 *   Das macht die Pipeline im letzten Durchgang.
 * - Alles ab Helligkeit 1 beginnt zu glühen. Leuchtflächen liegen bei 1,2 bis 4.
 * - Dunst wird pro Eckpunkt gerechnet: im Vertex-Shader `vFog = fogAt(world.xyz);`,
 *   im Fragment-Shader `col = applyFog(col, vFog);`
 */
export const shared: { uTime: IUniform<number> } = { uTime: { value: 0 } };

/**
 * Dunst, linear. `low` und `high` gelten für den violetten Grundton, die Viertel färben ihn
 * nach ihrer Lage (siehe HAZE). Ab `end` Metern ist nur noch Dunst übrig, dahinter wird nichts gezeichnet.
 */
export const FOG = { high: [0.012, 0.010, 0.040], low: [0.250, 0.085, 0.330], density: 0.00155, end: 1550 } as const;

/** Farbinseln des Dunsts: Mitte x, z, Radius in Metern, Farbe auf Straßenhöhe. */
export const HAZE = [
  { at: [1080, 1230, 560], color: [0.454, 0.165, 0.069] },
  { at: [1560, -2090, 520], color: [0.461, 0.158, 0.076] },
  { at: [-420, -860, 330], color: [0.440, 0.103, 0.117] },
  { at: [2230, -320, 760], color: [0.076, 0.172, 0.495] },
  { at: [180, 1120, 380], color: [0.055, 0.282, 0.378] },
  { at: [2060, -1600, 330], color: [0.055, 0.282, 0.378] },
  { at: [-260, -1640, 480], color: [0.055, 0.275, 0.398] },
] as const;

const v3 = (c: readonly number[]) => `vec3(${c.map((x) => x.toFixed(4)).join(', ')})`;
const f1 = (x: number) => x.toFixed(6);

export const FOG_VERTEX = /* glsl */ `
  varying vec4 vFog;
  vec3 hazeTint(vec2 p) {
    vec4 sum = vec4(${v3(FOG.low)}, 1.0) * 0.30;
    vec2 d; float w;
    ${HAZE.map((h) => `d = (p - vec2(${f1(h.at[0])}, ${f1(h.at[1])})) * ${f1(1 / h.at[2])}; w = exp(-dot(d, d)); sum += vec4(${v3(h.color)}, 1.0) * w;`).join('\n    ')}
    return sum.rgb / sum.a;
  }
  /** Dunst bei voller Entfernung: glüht zwischen den Turmfüßen, bleibt bis in Turmhöhe hell und läuft darüber aus. */
  vec3 fogColor(vec3 world) {
    float low = 1.0 - smoothstep(-175.0, 20.0, world.y);
    float up = smoothstep(120.0, 980.0, world.y);
    return hazeTint(world.xz) * (1.0 + 0.8 * low) * mix(1.0, 0.04, up) + ${v3(FOG.high)} * up;
  }
  /** rgb = beigemischte Farbe, a = Anteil, der vom Objekt übrig bleibt. Jede fernere Reihe wird heller und flacher. */
  vec4 fogAt(vec3 world) {
    float d = distance(world, cameraPosition);
    float x = d * ${f1(FOG.density)} * mix(1.15, 0.80, smoothstep(-60.0, 520.0, world.y));
    float keep = exp(-x * x - 0.35 * x) * (1.0 - smoothstep(${f1(FOG.end * 0.72)}, ${f1(FOG.end)}, d));
    return vec4(fogColor(world) * ((1.0 - keep) * mix(0.62, 1.0, smoothstep(0.1, 0.95, 1.0 - keep))), keep);
  }`;

export const FOG_FRAGMENT = /* glsl */ `
  varying vec4 vFog;
  vec3 applyFog(vec3 c, vec4 f) { return c * f.a + f.rgb; }`;
