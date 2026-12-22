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

/** Dunstfarbe über dem Horizont und in der Tiefe der Stadt, linear. */
export const FOG = { high: [0.030, 0.022, 0.085], low: [0.16, 0.045, 0.20], density: 0.00042 } as const;

const v3 = (c: readonly number[]) => `vec3(${c.map((x) => x.toFixed(4)).join(', ')})`;

export const FOG_VERTEX = /* glsl */ `
  varying vec4 vFog;
  vec3 fogColor(float height) {
    return mix(${v3(FOG.low)}, ${v3(FOG.high)}, smoothstep(-40.0, 260.0, height));
  }
  /** rgb = beigemischte Farbe, a = Anteil, der vom Objekt übrig bleibt. */
  vec4 fogAt(vec3 world) {
    float x = distance(world, cameraPosition) * ${FOG.density.toFixed(6)};
    float keep = exp(-x * x - 0.35 * x);
    return vec4(fogColor(world.y) * (1.0 - keep), keep);
  }`;

export const FOG_FRAGMENT = /* glsl */ `
  varying vec4 vFog;
  vec3 applyFog(vec3 c, vec4 f) { return c * f.a + f.rgb; }`;
