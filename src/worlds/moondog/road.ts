import { DoubleSide, ShaderMaterial } from 'three';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../render/shading';
import { CYAN, linear, roadTexture, type Paint, type RoadLook } from '../../render/track-mesh';
import type { Track } from '../../track/track';
import { shell } from '../shared/shell';
import { SUNMAP_FRAGMENT, type SunMap } from '../shared/sunmap';
import { MOONSHINE, SNOW, v3, type Prints } from './polar/ground';
import { AURORA } from './polar/sky';

/** Bande in Türkis wie überall, nur eisiger. Die Linien bleiben, wie man sie kennt. */
const FROST: Paint = { ...CYAN, glass: [0.030, 0.360, 0.420], arrow: [0.42, 1.10, 1.16], rail: [0.95, 2.05, 2.05], foot: [0.16, 0.70, 0.76], post: [0.012, 0.018, 0.028], opacity: 0.55 };
/** So viele Meter vor und hinter einem Feld läuft das Eis im Bild als Zunge an der Bande aus. Die Regel gilt erst im Feld selbst. */
const TONGUE = 90;

/** Dunkle Fahrbahn, von den Rändern her verweht, an drei Stellen Blankeis. Hell und glänzend heißt glatt, dunkel heißt griffig. */
export function polarRoad(moon: SunMap, prints: Prints): RoadLook {
  return {
    paint: FROST,
    concrete: linear(0x4a5866), top: linear(0xaebccb), back: linear(0x5a6a7c), under: linear(0x7b8da1), edge: linear(0x627489),
    extra: () => [0, 0, 0],
    material: (track, tile) => roadMaterial(moon, prints, track, tile),
  };
}

function roadMaterial(map: SunMap, { snow, beams, glow }: Prints, track: Track, tile: number): ShaderMaterial {
  const ice = track.zones.filter((z) => z.kind === 'ice'); const half = track.frameAt(ice[0]!.s0).width / 2; const at = (x: number): string => x.toFixed(3);
  // Meter bis zum nächsten Ende eines Felds, positiv im Eis
  const along = ice.map(({ s0, s1 }) => `min(vRoad.x - ${at(s0)}, ${at(s1)} - vRoad.x)`).reduce((a, b) => `max(${a}, ${b})`);
  return new ShaderMaterial({
    name: 'fahrbahn', side: DoubleSide,
    uniforms: { uAir: shared.uAir, uTime: shared.uTime, uMap: { value: roadTexture(FROST) }, uSnow: { value: snow }, uRays: { value: beams }, uGlow: glow, ...map.uniforms },
    vertexShader: /* glsl */ `
      ${FOG_VERTEX} ${map.vertex}
      attribute vec4 aCol;
      varying vec2 vUv; varying vec4 vCol; varying vec3 vN; varying vec3 vView; varying vec3 vSky; varying highp vec2 vRoad; // Meter ab der Linie, quer von -1 bis 1
      void main() {
        vUv = uv; vCol = aCol; vSun = sunAt(position, normal); vN = normal; vView = cameraPosition - position;
        vRoad = vec2(uv.y * ${at(tile)}, uv.x * 2.0 - 1.0);
        vFog = fogAt(position); vSky = fogColor(position + (position - cameraPosition) * 4.0 + vec3(0.0, 260.0, 0.0));
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${FOG_FRAGMENT} ${MOONSHINE} ${SUNMAP_FRAGMENT} ${AURORA}
      uniform sampler2D uMap; uniform sampler2D uSnow; uniform mat4 uSunView;
      varying vec2 vUv; varying vec4 vCol; varying vec3 vN; varying vec3 vView; varying vec3 vSky; varying highp vec2 vRoad;
      void main() {
        vec3 col = vCol.rgb; vec3 v = normalize(vView);
        if (vCol.a > 0.5 && vCol.a < 1.5) {
          float lit = sunny(); vec4 t = texture2D(uMap, vUv); t.rgb *= t.rgb;
          vec3 n = normalize(vN); vec3 light = MOONLIGHT * max(dot(n, MOON), 0.0) * lit * 1.5 + ambient(n) * 1.3;
          // Schnee weht von den Rändern herein: mal gar nicht, mal in Zungen von einigen Metern
          float side = abs(vRoad.y); float y = vUv.y + step(0.0, vRoad.y) * 3.7;
          float tongue = sin(y * 0.83) + sin(y * 2.17 + 1.3) + 0.8 * sin(y * 5.3 + vUv.x * 9.0) + 0.5 * sin(y * 13.7 - vUv.x * 21.0) + 0.3 * sin(y * 31.0 + vUv.x * 33.0);
          float gust = smoothstep(0.86, 1.0, sin(y * 0.75 + 1.7 * sin(y * 0.21))); // selten ragt eine Wehe weiter herein
          float drift = smoothstep(0.0, 0.13, side - 0.965 + 0.15 * gust + 0.052 * max(tongue, -0.6) + (t.g - 0.04) * 0.7) * 0.85;
          vec3 base = mix(t.rgb * 1.5 + vec3(0.010, 0.013, 0.017), ${v3(SNOW)}, drift);
          float bare = 0.0; float clear = 0.0; vec2 tilt = vec2(0.0);
          float along = ${along};
          if (along > ${at(-TONGUE - 30)}) {
            vec2 m = vec2(vRoad.y * ${at(half)}, vRoad.x); vec4 grain = texture2D(uSnow, m / 34.0);
            // Im Feld reicht es von Bande zu Bande, davor und dahinter läuft es schräg zur linken Bande hin aus. Die Wellen im Rand sind gerechnet, damit sie auch von fern zu sehen sind
            float ahead = max(-along, 0.0); float t0 = ahead / ${at(TONGUE)}; float wave = sin(vRoad.x * 0.047 + 0.6) + 0.6 * sin(vRoad.x * 0.121 + 1.7);
            float rim = (1.0 - vRoad.y) * ${at(half)} + 5.0 - ${at(2 * half + 6)} * t0 * (1.5 - 0.5 * min(t0, 1.0)) + wave * (0.45 + 0.05 * min(ahead, 30.0)) + (grain.a - 0.5) * 2.4; bare = smoothstep(-0.4, 0.4, rim) * (1.0 - 0.8 * drift);
            // Wenige große Risse laufen quer durch und verlieren sich, feine nur stellenweise, darüber verwehter Schnee. Gedrehte und gestreckte Lagen, damit sich nichts wiederholt
            vec4 wide = texture2D(uSnow, vec2(m.x * 0.8 - m.y * 0.6, m.x * 0.6 + m.y * 0.8) / 167.0); vec4 fine = texture2D(uSnow, vec2(m.x * 0.6 + m.y * 0.8, m.y * 0.6 - m.x * 0.8) / 27.0);
            vec4 sift = texture2D(uSnow, m.yx / vec2(97.0, 41.0));
            float crack = max(max(wide.b * wide.b * smoothstep(0.34, 0.48, sift.a), 0.85 * sift.b * sift.b * smoothstep(0.40, 0.54, wide.a)), 0.6 * fine.b * fine.b * smoothstep(0.50, 0.62, 0.5 * wide.a + 0.5 * grain.a));
            // Ein schmaler, ausgefranster Saum aus Schnee trennt Eis und Asphalt
            float dust = max(1.0 - smoothstep(0.2, 1.7, abs(rim - 0.3) + (grain.r - 0.5) * 1.6), 0.6 * smoothstep(0.58, 0.76, 0.65 * sift.a + 0.35 * grain.a) * bare);
            vec3 sheet = mix(mix(vec3(0.034, 0.120, 0.200), vec3(0.155, 0.300, 0.400), smoothstep(0.30, 0.70, wide.a * 0.45 + fine.a * 0.55)), vec3(0.62, 0.77, 0.85), crack);
            base = mix(mix(base, sheet, bare), vec3(0.78, 0.85, 0.92), dust); clear = bare * (1.0 - 0.8 * max(crack, dust)); bare = max(bare, dust); tilt = (grain.rg - 0.5) * 0.04 * clear;
          }
          // Schein der Glasbanden und ihrer Lichtleisten auf dem Asphalt wie auf der ersten Strecke. Auf Schnee fast nichts, dort brennte er aus, auf Eis schwächer
          vec2 q = vec2(vUv.x, 1.0 - vUv.x); q *= q; vec2 far = 1.0 / (1.0 + 60.0 * q); vec2 close = 1.0 / (1.0 + 420.0 * q);
          vec3 spill = (vec3(0.03, 0.42, 0.48) * (far.x + far.y) * 0.42 + vec3(0.90, 0.32, 0.025) * (close.x + close.y) * (0.55 + 0.45 * cos((vUv.y * 4.0 - 0.35) * 6.2832))) * (1.0 - 0.85 * drift) * (1.0 - 0.6 * clear);
          col = base * (light + spill * 2.2);
          // Flach gesehen glänzt die Fahrbahn matt, das Eis fast wie ein Spiegel
          float graze = 1.0 - abs(dot(v, n)); float edge = graze * graze; edge *= edge; vec3 r = reflect(-v, normalize(n + vec3(tilt.x, 0.0, tilt.y))); float gleam = max(dot(r, MOON), 0.0); gleam *= gleam; gleam *= gleam; gleam *= gleam;
          col += (spill * 0.5 + vSky * (0.30 + 0.9 * clear) + MOONLIGHT * lit * (0.10 * gleam + (0.5 + 0.5 * clear) * gleam * gleam * gleam)) * edge * (1.0 - 0.8 * max(drift, bare) * (1.0 - clear));
          if (clear > 0.01) col += aurora(r) * clear * (0.06 + 0.94 * edge);
          col += t.rgb * t.a * 3.0 * (1.0 - max(drift, bare * 0.75)); // die Leuchtlinien schimmern durchs Eis
          if (clear > 0.01) { vec2 k = vUv.x - vec2(0.3, 0.7); k *= k; vec2 soft = 1.0 / (1.0 + 900.0 * k); col += (soft.x + soft.y) * vec3(0.05, 0.75, 0.85) * 0.34 * clear; } // und streuen darin gut 3 m weit
        } else {${shell({ light: 'MOONLIGHT', dir: 'MOON', slot: 0.008, lamp: [2.1, 0.60, 0.05], tile, more: ' + snowlight(n)' })}
        }
        gl_FragColor = vec4(applyFog(col, vFog), 1.0);
      }`,
  });
}
