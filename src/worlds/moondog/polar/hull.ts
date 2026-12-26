import { DoubleSide, ShaderMaterial } from 'three';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../../render/shading';
import { LIFT_LIGHT } from '../../shared/body';
import { SUNMAP_FRAGMENT, type SunMap } from '../../shared/sunmap';
import { MOONSHINE, SNOW, v3 } from './ground';
import type { Glow } from './sky';

/** Material aller Bauwerke der Polarnacht: lackiertes Blech mit Fugen, Fenster und Licht. Was nach oben zeigt, ist verschneit. */
export function hullMaterial(moon: SunMap, glow: Glow): ShaderMaterial {
  return new ShaderMaterial({
    name: 'bauwerk', side: DoubleSide, uniforms: { uAir: shared.uAir, uGlow: glow, ...moon.uniforms },
    vertexShader: /* glsl */ `
      attribute vec4 aCol; varying vec3 vN; varying vec3 vView; varying vec2 vUv; varying vec3 vCol; flat varying float vSkin;
      ${FOG_VERTEX} ${moon.vertex}
      void main() {
        vN = normal; vView = cameraPosition - position; vUv = uv; vCol = aCol.rgb / 255.0; vCol *= vCol; vSkin = aCol.a; vFog = fogAt(position); vSun = sunAt(position, normal);
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); ${LIFT_LIGHT}
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vN; varying vec3 vView; varying vec2 vUv; varying vec3 vCol; flat varying float vSkin;
      ${FOG_FRAGMENT} ${MOONSHINE} ${SUNMAP_FRAGMENT}
      /** Fuge der Breite w je Einheit. Wird sie schmaler als ein Bildpunkt, bleibt ihr Mittelwert. */
      float seam(float x, float w) { float p = fwidth(x) + 1e-5; float f = abs(fract(x) - 0.5) * 2.0; return mix(smoothstep(1.0 - w - p, 1.0 - w + p, f), w, smoothstep(0.35, 1.1, p)); }
      void main() {
        vec3 v = normalize(vView); vec3 n = normalize(vN); n *= sign(dot(n, v) + 1e-5); vec3 col;
        if (vSkin > 2.5) col = vCol * 2.6;
        else {
          float lit = sunny(); float edge = 1.0 - max(dot(n, v), 0.0); edge *= edge; edge *= edge; float glint = max(dot(reflect(-v, n), MOON), 0.0); glint *= glint; glint *= glint; glint *= glint;
          float snow = smoothstep(0.70, 0.86, n.y); float moon = max(dot(n, MOON), 0.0); moon = mix(moon, moon / (0.55 + 0.45 * moon), snow); // Schnee ist hier so hell wie am Boden
          vec3 light = MOONLIGHT * moon * lit + ambient(n) * mix(1.2, 1.0, snow) + snowlight(n);
          float gap = max(seam(vUv.x, 0.03), seam(vUv.y, 0.03));
          col = mix(vCol * (1.0 - 0.6 * gap), ${v3(SNOW)}, snow) * light + (SKYLIGHT * 0.8 * edge + MOONLIGHT * glint * lit * 0.07) * (1.0 - snow);
        }
        gl_FragColor = vec4(applyFog(col, vFog), 1.0);
      }`,
  });
}
