import { DoubleSide, ShaderMaterial } from 'three';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../render/shading';
import { CYAN, linear, roadTexture, type Paint, type RoadLook } from '../../render/track-mesh';
import { DAYLIGHT } from './desert/ground';
import { shell } from '../shared/shell';
import { SUNMAP_FRAGMENT, type SunMap } from '../shared/sunmap';

/** Vor hellem Sand braucht die Scheibe mehr Farbe als bei Nacht, sonst bliebe von ihr nur ein Hauch. */
const DUNE: Paint = { ...CYAN, glass: [0.030, 0.400, 0.450], arrow: [0.42, 1.35, 1.38], post: [0.020, 0.024, 0.034], opacity: 0.72 };

/** Trockener, blaugrauer Asphalt in der Sonne, der Sockel der Bande dunkel wie in der Stadt. */
export function desertRoad(sun: SunMap): RoadLook {
  return {
    paint: DUNE, concrete: linear(0x4c5468), top: linear(0x8f959d), back: linear(0x464955), under: linear(0x62626a), edge: linear(0x23262f), lip: { color: linear(0xff5f18, 2.4), brim: 1.6 },
    extra: () => [0, 0, 0],
    material: (_, tile) => roadMaterial(sun, tile),
  };
}

function roadMaterial(map: SunMap, tile: number): ShaderMaterial {
  return new ShaderMaterial({
    name: 'fahrbahn', side: DoubleSide,
    uniforms: { uAir: shared.uAir, uMap: { value: roadTexture(DUNE) }, ...map.uniforms },
    vertexShader: /* glsl */ `
      ${FOG_VERTEX} ${map.vertex}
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
          vec3 base = mix(t.rgb * vec3(1.15, 1.45, 1.95) + vec3(0.010, 0.014, 0.022), vec3(0.50, 0.29, 0.14), drift);
          col = base * light;
          // Flach gesehen glänzt der Asphalt: der Himmel überall, die Sonne auf der Seite, auf der sie steht
          float graze = 1.0 - abs(dot(v, n)); float edge = graze * graze; edge *= edge;
          float gleam = max(dot(reflect(-v, n), SUN), 0.0); gleam *= gleam; gleam *= gleam; gleam *= gleam;
          // Der Himmel am Horizont ist sandfarben, auf dem Asphalt bliebe davon nur Braun. Darum zählt seine Helligkeit, die Farbe bleibt kühl
          col += (dot(vSky, vec3(0.3, 0.5, 0.2)) * vec3(0.62, 0.78, 1.10) * 0.20 * edge + SUNLIGHT * lit * edge * (0.03 * gleam + 0.08 * gleam * gleam * gleam)) * (1.0 - 0.7 * drift);
          col += t.rgb * t.a * 3.0 * (1.0 - drift);
        } else {${shell({ light: 'SUNLIGHT', dir: 'SUN', slot: 0.012, lamp: [2.3, 0.62, 0.05], tile })}
        }
        gl_FragColor = vec4(applyFog(col, vFog), 1.0);
      }`,
  });
}
