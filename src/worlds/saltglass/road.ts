import { DoubleSide, ShaderMaterial, type Texture } from 'three';
import { GLOW_GLSL } from './city/glow';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../render/shading';
import { linear, roadTexture, type RoadLook } from '../../render/track-mesh';
import type { Track } from '../../track/track';
import { ARCHES } from './layout';

/** Nasser Asphalt bei Nacht, in dem sich die Lichter der Stadt spiegeln: `near` und `far` kommen aus glow.ts. Dafür zählen halbe Breite und Krümmung quer und senkrecht. */
export const nightRoad = (near: Texture, far: Texture): RoadLook => ({
  concrete: linear(0x6b7080), top: linear(0x8a92a6), back: linear(0x33384a), under: linear(0x12141f), edge: linear(0x3a4056),
  extra: (half, _, bow) => [half, bow.lateral, bow.normal],
  material: (track, tile) => roadMaterial(track, tile, near, far),
});

/** So oft wiederholen sich die Lichtleisten am Bandenfuß je Kachel. */
const BARS = 4;

function roadMaterial(track: Track, tile: number, near: Texture, far: Texture): ShaderMaterial {
  return new ShaderMaterial({
    name: 'fahrbahn',
    side: DoubleSide,
    uniforms: { uAir: shared.uAir, uMap: { value: roadTexture() }, uGlow: { value: near }, uFar: { value: far }, uLap: { value: 1 / track.length } },
    vertexShader: /* glsl */ `
      ${FOG_VERTEX}
      attribute vec4 aCol; attribute vec3 aRoad;
      varying vec2 vUv; varying vec4 vCol; varying vec3 vN; varying vec3 vView; varying vec3 vSky; varying vec3 vRoad;
      void main() {
        vUv = uv; vCol = aCol; vRoad = aRoad; vN = normal; vView = cameraPosition - position;
        vFog = fogAt(position);
        vSky = fogColor(position + normal * 260.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${FOG_FRAGMENT}
      uniform sampler2D uMap;
      varying vec2 vUv; varying vec4 vCol; varying vec3 vN; varying vec3 vView; varying vec3 vSky; varying vec3 vRoad;
      ${GLOW_GLSL}
      const vec3 AMBER = vec3(1.0, 0.30, 0.035);
      const vec3 CYAN = vec3(0.05, 0.75, 0.85);
      void main() {
        vec3 col = vCol.rgb;
        if (vCol.a > 1.5) {
          // Betonfuß der Bande mit Fugen und eingelassenen Lichtleisten
          float along = fract(vUv.y * ${BARS}.0);
          float seam = smoothstep(0.012, 0.0, abs(fract(vUv.y * ${BARS}.0 * 0.5 + 0.41) - 0.5));
          float bar = smoothstep(0.08, 0.1, along) * smoothstep(0.62, 0.6, along);
          float slot = smoothstep(0.30, 0.36, vUv.x) * smoothstep(0.76, 0.70, vUv.x);
          col *= (0.55 + 0.45 * vUv.x) * (1.0 - 0.6 * seam);
          col += AMBER * bar * 0.10 + CYAN * 0.05 * vUv.x;
          col = mix(col, vec3(0.01), slot * smoothstep(0.05, 0.07, along) * smoothstep(0.65, 0.63, along));
          col += vec3(2.9, 0.78, 0.06) * bar * slot;
        } else if (vCol.a > 0.5) {
          vec4 t = texture2D(uMap, vUv);
          float wet = smoothstep(0.23, 0.13, t.g);
          t.rgb *= t.rgb;
          vec3 v = normalize(vView); vec3 n = normalize(vN);
          float face = abs(dot(v, n));
          float graze = 1.0 - face; graze *= graze; graze *= graze;
          float shine = graze * (0.28 + 0.72 * wet);
          // Schein der Lichtleisten und der Glasbanden, auf nassen Stellen länger gezogen
          float l = vUv.x; float r = 1.0 - vUv.x;
          float bars = 0.55 + 0.45 * cos((vUv.y * ${BARS}.0 - 0.35) * 6.2832);
          float near = 1.0 / (1.0 + 420.0 * l * l) + 1.0 / (1.0 + 420.0 * r * r);
          float wide = 1.0 / (1.0 + 60.0 * l * l) + 1.0 / (1.0 + 60.0 * r * r);
          vec3 spill = AMBER * near * bars * 1.5 + CYAN * wide * 0.28;
          col = t.rgb * (vSky * 1.3 + vec3(0.34, 0.37, 0.52) + spill * 2.2);
          // Spiegelung: heller Himmel am Horizont, darin die Lichter, die wirklich an der Strecke stehen
          vec3 h = reflect(-v, n);
          vec3 forth = normalize(vCol.rgb); vec3 ray = vec3(dot(h, forth), dot(h, cross(forth, n)), max(dot(h, n), 0.002));
          float bend = clamp((vCol.a - 1.0) * 2.04, 0.0, 1.0);
          vec3 neon = vec3(0.0); if (bend < 0.99) neon = glowAlong(vUv.y * ${tile.toFixed(4)}, (vUv.x * 2.0 - 1.0) * vRoad.x, ray, vRoad, -dot(vView, forth));
          // Glanzlichter auf nassem Grund wirken kräftiger, als sie gemittelt sind. Oben läuft es weich aus, damit nichts ausbrennt
          neon *= 4.0; neon /= 1.0 + 0.35 * max(neon.r, max(neon.g, neon.b));
          if (bend > 0.01) {
            // Halbröhre: Der gespiegelte Strahl trifft die Röhre der Leuchtbögen ein Stück weiter vorn
            float along = dot(h, normalize(vCol.rgb));
            float ahead = 54.0 * max(dot(h, n), 0.0) * along / max(1.0 - along * along, 0.03);
            float k = (vUv.y * ${tile.toFixed(4)} - ${track.sAtT(ARCHES.from).toFixed(2)} + ahead) / ${ARCHES.every.toFixed(2)};
            float arch = smoothstep(0.17, 0.03, abs(fract(k + 0.5) - 0.5)) * exp(-abs(ahead) / 160.0);
            vec3 lit = mod(floor(k + 0.5), 2.0) > 0.5 ? vec3(1.25, 0.08, 0.80) : vec3(0.05, 0.62, 0.95);
            neon = mix(neon, lit * arch * 1.3, bend);
          }
          float glint = mix((0.17 + 0.60 * wet) * (0.45 + 0.55 * graze), (0.14 + 0.5 * wet) * shine, bend);
          col += (vSky * 0.75 + spill * 0.5) * shine + neon * glint;
          col += t.rgb * t.a * 3.6;
        }
        gl_FragColor = vec4(applyFog(col, vFog), 1.0);
      }`,
  });
}
