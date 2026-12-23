import { Matrix3, type IUniform, type Texture } from 'three';

/**
 * Gemeinsame Regeln für alle Materialien.
 *
 * - Fragment-Shader geben lineares HDR aus: kein Tonemapping, keine Farbraumumrechnung.
 *   Das macht die Pipeline im letzten Durchgang.
 * - Alles ab Helligkeit 1 beginnt zu glühen. Leuchtflächen liegen bei 1,2 bis 4.
 * - Dunst wird pro Eckpunkt gerechnet: im Vertex-Shader `vFog = fogAt(world.xyz);`,
 *   im Fragment-Shader `col = applyFog(col, vFog);`
 */
export const shared: { uTime: IUniform<number>; uGlow: IUniform<Texture | null>; uFar: IUniform<Texture | null>; uFrame: IUniform<Matrix3>; uShine: IUniform<Matrix3>; uOpen: IUniform<number> } = {
  uTime: { value: 0 }, uGlow: { value: null }, uFar: { value: null },
  // Licht am Gleiter (env/light.ts): Welt nach Strecke, farbiger Schein von links, rechts und oben als Spalten, Himmelslicht. So wie hier ist es neutral
  uFrame: { value: new Matrix3() }, uShine: { value: new Matrix3().set(0, 0, 0, 0, 0, 0, 0, 0, 0) }, uOpen: { value: 1 },
};

/**
 * Blaue Stunde, linear. `high` ist der Himmel oben, `low` die Tiefe der Straßen.
 * Ab `end` Metern ist nur noch Dunst übrig, dahinter wird nichts gezeichnet.
 */
export const FOG = { high: [0.056, 0.100, 0.186], low: [0.060, 0.074, 0.118], density: 0.00112, end: 1550 } as const;

/** Himmel zwischen Horizont und Scheitel. `sun` ist die Richtung des Nachglühens in der Ebene. */
export const DUSK = { mid: [0.108, 0.162, 0.266], cool: [0.212, 0.180, 0.226], warm: [0.560, 0.325, 0.215], sun: [0.40, 0.9165] } as const;

/** Farbinseln des Dunsts: Mitte x, z, Radius in Metern, Farbe. Nur noch ein Hauch über dem Abendlicht. */
export const HAZE = [
  { at: [1080, 1230, 560], color: [0.454, 0.165, 0.069] },
  { at: [1560, -2090, 520], color: [0.461, 0.158, 0.076] },
  { at: [-420, -860, 330], color: [0.440, 0.103, 0.117] },
  { at: [2230, -320, 760], color: [0.076, 0.172, 0.495] },
  { at: [180, 1120, 380], color: [0.055, 0.282, 0.378] },
  { at: [2060, -1600, 330], color: [0.055, 0.282, 0.378] },
  { at: [-260, -1640, 480], color: [0.055, 0.275, 0.398] },
] as const;
/** Grundton zwischen den Farbinseln. */
const TINT = [0.140, 0.125, 0.225] as const;

const v3 = (c: readonly number[]) => `vec3(${c.map((x) => x.toFixed(4)).join(', ')})`;
const f1 = (x: number) => x.toFixed(6);

export const FOG_VERTEX = /* glsl */ `
  varying vec4 vFog;
  vec3 hazeTint(vec2 p) {
    vec4 sum = vec4(${v3(TINT)}, 1.0) * 0.30;
    vec2 d; float w;
    ${HAZE.map((h) => `d = (p - vec2(${f1(h.at[0])}, ${f1(h.at[1])})) * ${f1(1 / h.at[2])}; w = exp(-dot(d, d)); sum += vec4(${v3(h.color)}, 1.0) * w;`).join('\n    ')}
    return sum.rgb / sum.a;
  }
  /** Dunst bei voller Entfernung, zugleich der Himmel: warm am Horizont, zum Nachglühen hin stärker, oben schieferblau. */
  vec3 fogColor(vec3 world) {
    vec2 to = world.xz - cameraPosition.xz;
    float sun = 0.5 + 0.5 * dot(to, vec2(${DUSK.sun.map(f1).join(', ')})) / max(length(to), 1.0);
    vec3 c = mix(${v3(FOG.low)}, mix(${v3(DUSK.cool)}, ${v3(DUSK.warm)}, sun * sun), smoothstep(-70.0, 170.0, world.y));
    c = mix(c, ${v3(DUSK.mid)}, smoothstep(150.0, 560.0, world.y));
    c = mix(c, ${v3(FOG.high)}, smoothstep(420.0, 1350.0, world.y));
    // Am Sprung steht die Fahrbahnkante vor dem freien Horizont: dort ist der tiefe Dunst etwas dunkler, sonst verschwimmt sie
    vec2 j = (cameraPosition.xz - vec2(2235.0, -420.0)) / 300.0;
    return (c + hazeTint(world.xz) * 0.14 * (1.0 - smoothstep(40.0, 420.0, world.y))) * (1.0 - 0.32 * exp(-dot(j, j)) * (1.0 - smoothstep(120.0, 420.0, world.y)));
  }
  /** rgb = beigemischte Farbe, a = Anteil, der vom Objekt übrig bleibt. Jede fernere Reihe wird heller und flacher. */
  vec4 fogAt(vec3 world) {
    float d = distance(world, cameraPosition);
    float x = d * ${f1(FOG.density)} * mix(1.15, 0.80, smoothstep(-60.0, 520.0, world.y));
    float keep = exp(-x * x - 0.35 * x) * (1.0 - smoothstep(${f1(FOG.end * 0.72)}, ${f1(FOG.end)}, d));
    return vec4(fogColor(world) * ((1.0 - keep) * mix(0.55, 1.0, smoothstep(0.25, 0.98, 1.0 - keep))), keep);
  }`;

export const FOG_FRAGMENT = /* glsl */ `
  varying vec4 vFog;
  vec3 applyFog(vec3 c, vec4 f) { return c * f.a + f.rgb; }`;
