import { DoubleSide, ShaderMaterial, type DataTexture } from 'three';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../render/shading';
import { CYAN, linear, roadTexture, type Paint, type RoadLook } from '../../render/track-mesh';
import type { Track } from '../../track/track';
import { shell } from '../shared/shell';
import { SUNMAP_FRAGMENT, type SunMap } from '../shared/sunmap';
import { MOONSHINE } from './polar/ground';
import { AURORA } from './polar/sky';

/** Bande in Anthrazit mit eisblauer Kante. Die Linien bleiben, wie man sie kennt. */
const FROST: Paint = { ...CYAN, glass: [0.022, 0.095, 0.130], arrow: [0.42, 1.10, 1.16], rail: [0.95, 2.05, 2.05], foot: [0.16, 0.70, 0.76], post: [0.012, 0.018, 0.028], opacity: 0.55 };
/** Bilder, die sich Fahrbahn, Boden und Himmel teilen: Schnee und Risse, Strahlen des Polarlichts. */
export interface Prints { snow: DataTexture; beams: DataTexture }

/** Dunkle Fahrbahn, von den Rändern her verweht, an einer Stelle Blankeis. Hell und glänzend heißt glatt, dunkel heißt griffig. */
export function polarRoad(moon: SunMap, prints: Prints): RoadLook {
  return {
    paint: FROST,
    concrete: linear(0x4a5866), top: linear(0xaebccb), back: linear(0x3c4856), under: linear(0x2c3744), edge: linear(0x24303d),
    extra: () => [0, 0, 0],
    material: (track, tile) => roadMaterial(moon, prints, track, tile),
  };
}

function roadMaterial(map: SunMap, { snow, beams }: Prints, track: Track, tile: number): ShaderMaterial {
  const ice = track.zones.find((z) => z.kind === 'ice')!; const half = track.frameAt(ice.s0).width / 2; const at = (x: number): string => x.toFixed(3);
  return new ShaderMaterial({
    name: 'fahrbahn', side: DoubleSide,
    uniforms: { uAir: shared.uAir, uTime: shared.uTime, uMap: { value: roadTexture(FROST) }, uSnow: { value: snow }, uRays: { value: beams }, ...map.uniforms },
    vertexShader: /* glsl */ `
      ${FOG_VERTEX} ${map.vertex}
      attribute vec4 aCol;
      varying vec2 vUv; varying vec4 vCol; varying vec3 vN; varying vec3 vView; varying vec3 vSky; varying vec3 vRoad; // vRoad: Meter ab Beginn des Eises, bis zu seinem Ende, quer
      void main() {
        vUv = uv; vCol = aCol; vSun = sunAt(position, normal); vN = normal; vView = cameraPosition - position;
        vRoad = vec3(uv.y * ${at(tile)} - ${at(ice.s0)}, ${at(ice.s1)} - uv.y * ${at(tile)}, uv.x * 2.0 - 1.0);
        vFog = fogAt(position); vSky = fogColor(position + (position - cameraPosition) * 4.0 + vec3(0.0, 260.0, 0.0));
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${FOG_FRAGMENT} ${MOONSHINE} ${SUNMAP_FRAGMENT} ${AURORA}
      uniform sampler2D uMap; uniform sampler2D uSnow; uniform mat4 uSunView;
      varying vec2 vUv; varying vec4 vCol; varying vec3 vN; varying vec3 vView; varying vec3 vSky; varying vec3 vRoad;
      void main() {
        vec3 col = vCol.rgb; vec3 v = normalize(vView);
        if (vCol.a > 0.5 && vCol.a < 1.5) {
          float lit = sunny(); vec4 t = texture2D(uMap, vUv); t.rgb *= t.rgb;
          vec3 n = normalize(vN); vec3 light = MOONLIGHT * max(dot(n, MOON), 0.0) * lit * 1.5 + ambient(n) * 1.3;
          // Schnee weht von den Rändern herein: mal gar nicht, mal in Zungen von einigen Metern
          float side = abs(vRoad.z); float y = vUv.y + step(0.0, vRoad.z) * 3.7;
          float tongue = sin(y * 0.83) + sin(y * 2.17 + 1.3) + 0.8 * sin(y * 5.3 + vUv.x * 9.0) + 0.5 * sin(y * 13.7 - vUv.x * 21.0) + 0.3 * sin(y * 31.0 + vUv.x * 33.0);
          float drift = smoothstep(0.0, 0.13, side - 0.965 + 0.052 * max(tongue, -0.6) + (t.g - 0.04) * 0.7) * 0.85;
          vec3 base = mix(t.rgb * 1.5 + vec3(0.010, 0.013, 0.017), vec3(0.80, 0.86, 0.93), drift);
          float bare = 0.0; float clear = 0.0; vec2 tilt = vec2(0.0);
          float along = min(vRoad.x, vRoad.y); float across = (${at(ice.u1)} - vRoad.z) * ${at(half)}; // Meter bis zum Rand des Eises, außen reicht es bis an die Bande
          if (min(along + 8.0, across + 3.0) > 0.0) {
            vec2 m = vec2(vRoad.z * ${at(half)}, vRoad.x); vec4 grain = texture2D(uSnow, m / 34.0);
            float rim = min(across + (grain.a - 0.5) * 2.4, along + (grain.a - 0.5) * 14.0); bare = smoothstep(-0.4, 0.4, rim);
            // Wenige große Risse laufen quer durch, feine nur stellenweise, darüber verwehter Schnee. Drei gedrehte Lagen, damit sich nichts wiederholt
            vec4 wide = texture2D(uSnow, vec2(m.x * 0.8 - m.y * 0.6, m.x * 0.6 + m.y * 0.8) / 167.0); vec4 fine = texture2D(uSnow, vec2(m.x * 0.6 + m.y * 0.8, m.y * 0.6 - m.x * 0.8) / 27.0);
            float crack = max(wide.b * wide.b, 0.7 * fine.b * fine.b * smoothstep(0.46, 0.60, wide.a));
            // Ein schmaler, ausgefranster Saum aus Schnee trennt Eis und Asphalt
            float dust = max(smoothstep(1.7, 0.2, abs(rim - 0.3) + (grain.r - 0.5) * 1.6), 0.6 * smoothstep(0.58, 0.76, 0.65 * texture2D(uSnow, m.yx / vec2(97.0, 41.0)).a + 0.35 * grain.a) * bare);
            vec3 sheet = mix(mix(vec3(0.045, 0.165, 0.235), vec3(0.12, 0.32, 0.41), wide.a * 0.6 + fine.a * 0.4), vec3(0.62, 0.77, 0.85), crack);
            base = mix(mix(base, sheet, bare), vec3(0.78, 0.85, 0.92), dust); clear = bare * (1.0 - 0.8 * max(crack, dust)); bare = max(bare, dust); tilt = (grain.rg - 0.5) * 0.04 * clear;
          }
          col = base * light;
          // Flach gesehen glänzt die Fahrbahn matt, das Eis fast wie ein Spiegel
          float graze = 1.0 - abs(dot(v, n)); float edge = graze * graze; edge *= edge; vec3 r = reflect(-v, normalize(n + vec3(tilt.x, 0.0, tilt.y))); float gleam = max(dot(r, MOON), 0.0); gleam *= gleam; gleam *= gleam; gleam *= gleam;
          col += (vSky * (0.30 + 0.9 * clear) + MOONLIGHT * lit * (0.10 * gleam + (0.5 + 2.0 * clear) * gleam * gleam * gleam)) * edge * (1.0 - 0.8 * max(drift, bare) * (1.0 - clear));
          if (clear > 0.01) col += aurora(r) * clear * (0.06 + 0.94 * edge);
          col += t.rgb * t.a * 3.0 * (1.0 - max(drift, bare));
        } else {${shell({ light: 'MOONLIGHT', dir: 'MOON', slot: 0.008, lamp: [2.1, 0.60, 0.05], tile })}
        }
        gl_FragColor = vec4(applyFog(col, vFog), 1.0);
      }`,
  });
}
