import { AdditiveBlending, BufferAttribute, BufferGeometry, ShaderMaterial, Sphere, Vector3, Vector4, type IUniform } from 'three';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../render/shading';
import type { Jet } from './form';
import { INSTANCE_GLSL, TINT_GLSL } from './hull';

/*
 * Ein Strahl ist eine einzige Kegelhülle, je Pixel genau einmal gezeichnet. Der Shader sucht den Punkt der
 * Düsenachse, dem der Blickstrahl am nächsten kommt, und färbt nach diesem Abstand. So bleibt der Kern aus
 * jedem Winkel gleich schmal und brennt auch beim Blick längs der Achse nicht aus.
 */
const PLUME_VERTEX = /* glsl */ `
  #ifdef USE_INSTANCING
    uniform vec4 uJet[JETS]; uniform vec3 uMouth[JETS];
  #else
    attribute vec4 aJet; // Mitte x, Mitte y, Radius, Mündung
    attribute vec3 aMouth; // Tiefe des Schlunds, Breite und Höhe
  #endif
  varying vec3 vP; varying vec3 vD; varying vec4 vJet; varying vec2 vPower; varying vec3 vTint;
  ${FOG_VERTEX}
  uniform vec2 uPower; // Gas, Boost
  uniform vec4 uAlarm;
  uniform float uTime;
  #ifdef USE_INSTANCING
    ${TINT_GLSL}
  #endif
  void main() {
    #ifdef USE_INSTANCING
      ${INSTANCE_GLSL}
      int which = int(instanceMatrix[2].w + 0.5); vec4 aJet = uJet[which]; vec3 aMouth = uMouth[which];
      vec2 power = vec2(min(aShip.y, 1.0), clamp(aShip.y - 1.0, 0.0, 1.0));
      float phase = aShip.x * 1.7;
      mat4 world = modelMatrix * place;
      vTint = TINT[int(aShip.x + 0.5)];
      // Kurz vor dem Ende: roter Mantel, und die Zündung setzt aus
      if (aHarm > 0.0) { vTint = ALARM * 1.1 * aHarm; power *= 1.0 - 0.7 * smoothstep(0.15, 0.55, sin(uTime * 21.0 + phase * 5.0) * sin(uTime * 13.7 + phase * 3.0)); }
    #else
      vec2 power = uPower; float phase = 0.0;
      mat4 world = modelMatrix;
      vTint = mix(vec3(0.02, 0.50, 1.10), uAlarm.rgb * 1.1, uAlarm.a); // nur der Mantel warnt, der Kern bleibt weiß
    #endif
    float big = 0.04 + 2.72 * aJet.z; // große Düse, langer Strahl
    // Beide Seiten flackern im Takt, sonst sind die Strahlen nie gleich lang
    float flicker = 1.0 + 0.030 * sin(uTime * 61.0 + phase) + 0.018 * sin(uTime * 97.0 + phase);
    float len = (0.28 + 1.17 * power.x + 2.10 * power.y) * big * flicker;
    // Die Hülle umschließt den Mantel knapp: im Schlund ein Rohr, dahinter spitz zulaufend
    float s = max(position.z, 0.0);
    float hull = mix(0.93 * (1.0 - s), 1.05 * (1.0 - s * s), power.y) + 0.03;
    vec3 p = vec3(position.xy * hull * aJet.z, position.z < 0.0 ? -aMouth.x : position.z * len);
    vec4 w = world * vec4(aJet.xy + p.xy * aMouth.yz, aJet.w + p.z, 1.0);
    // Gerechnet wird mit runder Düse, eine flache ist nur gestaucht
    vP = p; vD = transpose(mat3(world)) * (w.xyz - cameraPosition); vD.xy /= aMouth.yz;
    vJet = vec4(aJet.z, len, aMouth.x, uTime + phase); vPower = power;
    vFog = fogAt(w.xyz);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const PLUME_FRAGMENT = /* glsl */ `
  varying vec3 vP; varying vec3 vD; varying vec4 vJet; varying vec2 vPower; varying vec3 vTint;
  ${FOG_FRAGMENT}
  void main() {
    float len = vJet.y; float boost = vPower.y;
    // Punkt der Achse, dem der Blickstrahl am nächsten kommt, und sein Abstand in Düsenradien
    float across = dot(vD.xy, vD.xy); float full = across + vD.z * vD.z;
    float z = clamp(vP.z - vD.z * dot(vP.xy, vD.xy) / max(across, 1e-4 * full), -vJet.z, len);
    vec3 off = vP - vec3(0.0, 0.0, z); off -= vD * (dot(off, vD) / full);
    float b = length(off) / vJet.x;
    float s = max(z, 0.0) / len;
    // Zug nach hinten: feine Schlieren, zu schwach und zu dicht für einzelne Knoten
    float rush = 0.6 * sin(z * 11.0 - vJet.w * 71.0) + 0.4 * sin(z * 23.0 - vJet.w * 113.0 + 1.7);
    float shell = mix(0.76 + 0.16 * exp(-s * 6.0), 1.0, boost) * (1.0 - pow(s, 1.0 + 0.65 * boost)) + 0.01;
    float lance = 0.35 * (1.0 - pow(min(s / mix(0.78, 0.88, boost), 1.0), 1.3)) + 0.001;
    float m = clamp(1.0 - b / shell, 0.0, 1.0);
    float core = (1.0 - smoothstep(0.62, 1.0, b / lance)) * smoothstep(0.0, 0.30, vPower.x); // ohne Gas kein Kern
    // Mantel in Strahlfarbe, Violett am Saum und zur Spitze hin
    vec3 tint = vTint * mix(vec3(1.0), vec3(2.0, 1.10, 1.18), boost);
    vec3 violet = tint * vec3(1.0, 0.16, 0.85) + vec3(0.09, 0.0, 0.06);
    float body = smoothstep(0.0, mix(0.40, 0.26, boost), m);
    vec3 c = mix(violet, tint, body * (1.0 - s * s * mix(1.0, s, boost))) * body * (0.42 + 0.42 * m + boost * (0.95 - 0.50 * s)) * (1.0 + 0.07 * rush);
    // Kern kühlt nach hinten ab: Weiß, Eisblau, Strahlfarbe. Boost heizt ihn auf und schiebt das Weiß nach hinten
    vec3 hot = mix(vec3(0.85, 1.05, 1.15), vec3(1.55, 1.75, 1.80), boost) + vTint * 0.12;
    float cool = smoothstep(mix(0.05, 0.35, boost), mix(0.85, 1.0, boost), s);
    c = mix(c, mix(hot, vTint * 1.15 + 0.10, cool) * (1.0 + 0.04 * rush), core);
    c *= 1.0 - smoothstep(0.88, 1.0, s); // Spitze läuft aus, statt als Pixelfaden zu flimmern
    c *= 0.05 + 0.95 * vPower.x;
    gl_FragColor = vec4(c * vFog.a, 1.0);
  }`;

/** Mitte, Radius und Mündung, dazu Schlund und Streckung. */
const jetData = (j: Jet): [Vector4, Vector3] => [new Vector4(j.x, j.y, j.r, j.exit), new Vector3(j.exit - j.hearth - 0.01, ...(j.stretch ?? [1, 1]))];

/** Hülle eines Strahls. `jets` fehlt in der Flotte, dort kommt die Düse je Instanz dazu. */
export function plumeGeometry(round: number, jets?: readonly Jet[]): BufferGeometry {
  const pos: number[] = []; const jet: number[] = []; const mouth: number[] = []; const index: number[] = [];
  const wide = 1 / Math.cos(Math.PI / round); // Ecken so weit außen, dass die Kanten den Mantel nicht beschneiden
  for (const j of jets ?? [null]) {
    const base = pos.length / 3; const data = j && jetData(j);
    for (const z of [-1, 0, 0.35, 0.7, 1]) for (let k = 0; k < round; k++) {
      const a = (k / round) * Math.PI * 2;
      pos.push(Math.cos(a) * wide, Math.sin(a) * wide, z);
      if (data) { jet.push(...data[0].toArray()); mouth.push(...data[1].toArray()); }
    }
    for (let i = 0; i < 4; i++) for (let k = 0; k < round; k++) {
      const a = base + i * round + k; const b = base + i * round + ((k + 1) % round);
      index.push(a, b, b + round, a, b + round, a + round);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  if (jets) { g.setAttribute('aJet', new BufferAttribute(new Float32Array(jet), 4)); g.setAttribute('aMouth', new BufferAttribute(new Float32Array(mouth), 3)); }
  g.setIndex(index);
  // Die Form entsteht im Shader, deshalb hier von Hand
  g.boundingSphere = new Sphere(new Vector3(0, 0, 5.5), 4);
  return g;
}

/** `table`: alle Düsen der Flotte, die Instanz nennt ihre Nummer. */
export function plumeMaterial(power: IUniform, time: IUniform<number>, alarm: IUniform<Vector4>, table: readonly Jet[] = []): ShaderMaterial {
  const data = table.map(jetData);
  return new ShaderMaterial({
    vertexShader: PLUME_VERTEX, fragmentShader: PLUME_FRAGMENT, defines: { JETS: Math.max(1, table.length) },
    uniforms: { uAir: shared.uAir, uPower: power, uTime: time, uAlarm: alarm, ...(table.length ? { uJet: { value: data.map(([a]) => a) }, uMouth: { value: data.map(([, b]) => b) } } : {}) },
    blending: AdditiveBlending, transparent: true, depthWrite: false,
  });
}
