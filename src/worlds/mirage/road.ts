import { DoubleSide, ShaderMaterial } from 'three';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../render/shading';
import { linear, roadTexture, type RoadLook } from '../../render/track-mesh';
import { DAYLIGHT } from './desert/ground';
import { SUNMAP_FRAGMENT, SUNMAP_VERTEX, type SunMap } from './desert/sunmap';

/** Trockene Fahrbahn in der Sonne, heller Beton, Kanten aus Bronze. */
export function desertRoad(sun: SunMap): RoadLook {
  return {
    concrete: linear(0xd6c9b4), top: linear(0xe9dfce), back: linear(0xc8b89f), under: linear(0xbfae95), edge: linear(0x9a6a34),
    extra: () => [0, 0, 0],
    material: (_, tile) => roadMaterial(sun, tile),
  };
}

function roadMaterial(map: SunMap, tile: number): ShaderMaterial {
  return new ShaderMaterial({
    name: 'fahrbahn', side: DoubleSide,
    uniforms: { uAir: shared.uAir, uMap: { value: roadTexture() }, ...map.uniforms },
    vertexShader: /* glsl */ `
      ${FOG_VERTEX} ${SUNMAP_VERTEX}
      attribute vec4 aCol;
      varying vec2 vUv; varying vec4 vCol; varying vec3 vN; varying vec3 vView; varying vec3 vSky;
      void main() {
        vUv = uv; vCol = aCol; vSun = sunAt(position, normal); vN = normal; vView = cameraPosition - position;
        vFog = fogAt(position); vSky = fogColor(position + (position - cameraPosition) * 4.0 + vec3(0.0, 260.0, 0.0));
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${FOG_FRAGMENT} ${DAYLIGHT} ${SUNMAP_FRAGMENT}
      uniform sampler2D uMap; uniform mat4 uSunView;
      varying vec2 vUv; varying vec4 vCol; varying vec3 vN; varying vec3 vView; varying vec3 vSky;
      void main() {
        vec3 col = vCol.rgb; vec3 v = normalize(vView);
        if (vCol.a > 0.5 && vCol.a < 1.5) {
          float lit = sunny();
          vec4 t = texture2D(uMap, vUv); t.rgb *= t.rgb;
          vec3 n = normalize(vN); float sun = max(dot(n, SUN), 0.0) * lit;
          vec3 light = SUNLIGHT * sun * 1.5 + ambient(n) * 1.3;
          // Vom Wind hereingewehter Sand liegt an den Rändern, aber nur, wo er liegen bleibt
          float side = abs(vUv.x * 2.0 - 1.0); float y = vUv.y + step(0.5, vUv.x) * 3.7;
          float tongue = sin(y * 0.83) + sin(y * 2.17 + 1.3) + 0.6 * sin(y * 5.3 + vUv.x * 9.0) + 0.3 * sin(y * 13.7 - vUv.x * 21.0);
          float drift = smoothstep(0.0, 0.10, side - 0.985 + 0.045 * max(tongue, -0.5) + (t.g - 0.04) * 0.5) * smoothstep(0.55, 0.9, n.y) * 0.7;
          vec3 base = mix(t.rgb * 1.7 + vec3(0.020, 0.016, 0.012), vec3(0.50, 0.29, 0.14), drift);
          col = base * light;
          // Flach gesehen glänzt der Asphalt: der Himmel überall, die Sonne auf der Seite, auf der sie steht
          float graze = 1.0 - abs(dot(v, n)); float edge = graze * graze; edge *= edge;
          float gleam = max(dot(reflect(-v, n), SUN), 0.0); gleam *= gleam; gleam *= gleam; gleam *= gleam;
          col += (vSky * 0.20 * edge + SUNLIGHT * lit * edge * (0.10 * gleam + 0.45 * gleam * gleam * gleam)) * (1.0 - 0.7 * drift);
          col += t.rgb * t.a * 3.0 * (1.0 - drift);
        } else {
          // Beton: Die Fläche selbst gibt die Normale, zum Betrachter hin
          vec3 n = normalize(cross(dFdx(vView), dFdy(vView))); n *= sign(dot(n, v) + 1e-5);
          // Das Netz kennt nur die Normale der Fahrbahn. Für ihre Unterseite muss der Punkt nach unten aus dem Beton heraus, nicht nach oben hinein
          float lit = duneLit(duneAbove()); if (lit > 0.0) lit *= builtLit(vSun + mat3(uSunView) * ((n - vN) * 1.1));
          vec3 light = SUNLIGHT * max(dot(n, SUN), 0.0) * lit + ambient(n) * 1.25;
          if (vCol.a > 1.5) {
            float along = fract(vUv.y * 4.0); float seam = smoothstep(0.012, 0.0, abs(fract(vUv.y * 2.0 + 0.41) - 0.5));
            float bar = smoothstep(0.08, 0.1, along) * smoothstep(0.62, 0.6, along); float slot = smoothstep(0.30, 0.36, vUv.x) * smoothstep(0.76, 0.70, vUv.x);
            col *= light * (0.72 + 0.28 * vUv.x) * (1.0 - 0.5 * seam);
            col = mix(col, vec3(0.012), slot * smoothstep(0.05, 0.07, along) * smoothstep(0.65, 0.63, along)) + vec3(2.3, 0.62, 0.05) * bar * slot;
          } else if (max(col.r, col.g) < 1.0) {
            float seam = smoothstep(0.018, 0.0, abs(fract(vUv.y * ${(tile / 16).toFixed(4)}) - 0.5));
            col *= light * (1.0 - 0.35 * seam);
          }
        }
        gl_FragColor = vec4(applyFog(col, vFog), 1.0);
      }`,
  });
}
