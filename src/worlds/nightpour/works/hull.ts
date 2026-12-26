import { DoubleSide, ShaderMaterial, type DataTexture, type IUniform } from 'three';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../../render/shading';
import { glut, HEAT, type Heat } from './heat';
import { FURNACE } from './structures';
import { NIGHTSHIFT, type Yard } from './yard';

/** Stahl und Schiefer mit Fugen, Schüttgut (`Skin.Glass`, Glas gibt es hier nicht) mit Korn, dazu Flächen, die leuchten. Was zur Gießhalle zeigt, ist rostrot angehaucht, was von ihr weg zeigt, blau vom Nachthimmel. */
export function hullMaterial(heat: IUniform<Heat>, sheet: DataTexture, yard: Yard): ShaderMaterial {
  return new ShaderMaterial({
    name: 'bauwerk', side: DoubleSide, uniforms: { uAir: shared.uAir, uTime: shared.uTime, uHeat: heat, uClouds: { value: sheet } },
    vertexShader: `attribute vec4 aCol; varying vec3 vN; varying vec3 vView; varying vec2 vUv; varying vec3 vCol; flat varying float vSkin; ${FOG_VERTEX}
      void main() { vN = normal; vView = cameraPosition - position; vUv = uv; vCol = aCol.rgb / 255.0; vCol *= vCol; vSkin = aCol.a; vFog = fogAt(position); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vN; varying vec3 vView; varying vec2 vUv; varying vec3 vCol; flat varying float vSkin; ${FOG_FRAGMENT} ${NIGHTSHIFT} ${HEAT} uniform float uTime; uniform sampler2D uClouds; const vec3 COOL = vec3(-0.80, 0.35, 0.49); ${glut(yard.height(FURNACE.x, FURNACE.z))}
      float seam(float x, float w) { float p = fwidth(x) + 1e-5; float f = abs(fract(x) - 0.5) * 2.0; return mix(smoothstep(1.0 - w - p, 1.0 - w + p, f), w, smoothstep(0.35, 1.1, p)); }
      void main() {
        vec3 v = normalize(vView); vec3 n = normalize(vN); n *= sign(dot(n, v) + 1e-5); vec3 col;
        // Glühender Guss ist rund, zum Rand hin und an den Fugen seiner Segmente dunkler, Lampen und flüssiger Stahl leuchten gleichmäßig
        if (vSkin > 3.5) col = vCol * 2.6 * (0.25 + 0.80 * max(dot(n, v), 0.0)) * (1.0 - 0.6 * seam(vUv.y / 3.2, 0.05));
        else if (vSkin > 2.5) col = vCol * 2.6;
        else {
          float edge = 1.0 - max(dot(n, v), 0.0); edge *= edge; edge *= edge; bool loose = vSkin > 0.5 && vSkin < 1.5; float gap = loose ? 0.0 : max(seam(vUv.x, 0.03), seam(vUv.y, 0.03));
          float warm = max(dot(n, GLOW), 0.0); col = vCol * (1.0 - 0.5 * gap) * (ambient(n) * 2.2 + EMBER * 0.36 * warm + vec3(0.110, 0.145, 0.260) * max(dot(n, COOL), 0.0)) + EMBER * 0.035 * edge * (0.15 + warm);
          // Schlacke und Erz sind körnig und liegen fleckig, sonst stünden ihre Flanken da wie Papier. Zum Fuß hin werden sie dunkler, dort liegt das Älteste
          if (loose) { vec3 p = cameraPosition - vView; col *= (0.20 + 0.70 * texture2D(uClouds, p.xz / 180.0).r + 0.60 * texture2D(uClouds, p.xz / 52.0).g) * mix(0.60, 1.0, smoothstep(0.0, 26.0, vUv.y)); }
          // Leitung und Schacht glühen, solange der Turm heizt, an den Fugen dunkler
          if (vSkin > 1.5) { col += vec3(0.36, 0.019, 0.012) * glut(cameraPosition - vView) * (1.0 - 0.7 * gap) * (0.55 + 0.45 * max(dot(n, v), 0.0)) * (0.92 + 0.08 * sin(uTime * 1.7)); }
        }
        gl_FragColor = vec4(applyFog(col, vFog), 1.0);
      }`,
  });
}
