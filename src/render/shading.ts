import { Matrix3, type IUniform, type Texture } from 'three';

/**
 * Gemeinsame Regeln für alle Materialien.
 *
 * - Fragment-Shader geben lineares HDR aus: kein Tonemapping, keine Farbraumumrechnung.
 *   Das macht die Pipeline im letzten Durchgang.
 * - Alles ab Helligkeit 1 beginnt zu glühen. Leuchtflächen liegen bei 1,2 bis 4.
 * - Dunst wird pro Eckpunkt gerechnet: im Vertex-Shader `vFog = fogAt(world.xyz);`,
 *   im Fragment-Shader `col = applyFog(col, vFog);`. Das Material braucht dafür `uAir: shared.uAir`.
 */
export const shared: { uTime: IUniform<number>; uGlow: IUniform<Texture | null>; uFar: IUniform<Texture | null>; uFrame: IUniform<Matrix3>; uShine: IUniform<Matrix3>; uOpen: IUniform<number>; uAir: IUniform<Float32Array> } = {
  uTime: { value: 0 }, uGlow: { value: null }, uFar: { value: null },
  // Licht am Gleiter (env/light.ts): Welt nach Strecke, farbiger Schein von links, rechts und oben als Spalten, Himmelslicht. So wie hier ist es neutral
  uFrame: { value: new Matrix3() }, uShine: { value: new Matrix3().set(0, 0, 0, 0, 0, 0, 0, 0, 0) }, uOpen: { value: 1 },
  uAir: { value: new Float32Array((8 + 2 * 7) * 4) }, // siehe setAir()
};

type Rgb = readonly [number, number, number];

/** Luft einer Strecke: Dunst und Himmel gehen nahtlos ineinander über. Farben linear. */
export interface Air {
  /** Dunst tief unten, Himmel im Scheitel und auf halber Höhe, am Horizont gegenüber der Sonne und zu ihr hin. */
  low: Rgb; high: Rgb; mid: Rgb; cool: Rgb; warm: Rgb;
  /** Richtung der Sonne in der Ebene. */
  sun: readonly [number, number];
  density: number;
  /** Ab hier ist nur noch Dunst übrig, in Metern. */
  end: number;
  /** Stauchung der Höhenstufen: kleiner als 1 zieht den Verlauf höher hinauf. */
  rise: number;
  /** Farbinseln des Dunsts, höchstens sieben: Mitte x, z, Radius in Metern. `tint` gilt dazwischen, `hazeGain` 0 schaltet alle ab. */
  haze: readonly { at: Rgb; color: Rgb }[]; tint: Rgb; hazeGain: number;
  /** Eine Stelle mit dunklerem Dunst: Mitte x, z, Radius und um welchen Anteil. */
  dip: { at: Rgb; by: number };
}
const ISLANDS = 7;

/** Setzt die Luft für alle Materialien. */
export function setAir(air: Air): void {
  const v = shared.uAir.value; v.fill(0);
  v.set([...air.low, air.density, ...air.high, air.end * 0.72, ...air.mid, air.end, ...air.cool, air.rise, ...air.warm, air.hazeGain]);
  v.set([...air.sun, air.dip.by, 1 / air.dip.at[2], air.dip.at[0], air.dip.at[1], 0, 0, ...air.tint, 1], 20);
  air.haze.slice(0, ISLANDS).forEach((h, i) => {
    v.set([h.at[0], h.at[1], 1 / h.at[2]], (8 + i) * 4);
    v.set([...h.color, 1], (8 + ISLANDS + i) * 4);
  });
}

export const FOG_VERTEX = /* glsl */ `
  varying vec4 vFog;
  uniform vec4 uAir[${8 + 2 * ISLANDS}]; // Belegung siehe setAir()
  vec3 hazeTint(vec2 p) {
    vec4 sum = uAir[7] * 0.30;
    for (int i = 8; i < ${8 + ISLANDS}; i++) { vec2 d = (p - uAir[i].xy) * uAir[i].z; sum += uAir[i + ${ISLANDS}] * exp(-dot(d, d)); }
    return sum.rgb / sum.a;
  }
  /** Dunst bei voller Entfernung, zugleich der Himmel: am Horizont zur Sonne hin wärmer, darüber zwei Stufen bis zum Scheitel. */
  vec3 fogColor(vec3 world) {
    vec2 to = world.xz - cameraPosition.xz; float y = world.y * uAir[3].w;
    float sun = 0.5 + 0.5 * dot(to, uAir[5].xy) / max(length(to), 1.0);
    vec3 c = mix(uAir[0].rgb, mix(uAir[3].rgb, uAir[4].rgb, sun * sun), smoothstep(-70.0, 170.0, y));
    c = mix(c, uAir[2].rgb, smoothstep(150.0, 560.0, y));
    c = mix(c, uAir[1].rgb, smoothstep(420.0, 1350.0, y));
    if (uAir[4].w > 0.0) c += hazeTint(world.xz) * uAir[4].w * (1.0 - smoothstep(40.0, 420.0, y));
    vec2 j = (cameraPosition.xz - uAir[6].xy) * uAir[5].w;
    return c * (1.0 - uAir[5].z * exp(-dot(j, j)) * (1.0 - smoothstep(120.0, 420.0, y)));
  }
  /** rgb = beigemischte Farbe, a = Anteil, der vom Objekt übrig bleibt. Jede fernere Reihe wird heller und flacher. */
  vec4 fogAt(vec3 world) {
    float d = distance(world, cameraPosition);
    float x = d * uAir[0].w * mix(1.15, 0.80, smoothstep(-60.0, 520.0, world.y));
    float keep = exp(-x * x - 0.35 * x) * (1.0 - smoothstep(uAir[1].w, uAir[2].w, d));
    return vec4(fogColor(world) * ((1.0 - keep) * mix(0.55, 1.0, smoothstep(0.25, 0.98, 1.0 - keep))), keep);
  }`;

export const FOG_FRAGMENT = /* glsl */ `
  varying vec4 vFog;
  vec3 applyFog(vec3 c, vec4 f) { return c * f.a + f.rgb; }`;
