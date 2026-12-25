import { DoubleSide, ShaderMaterial, type DataTexture } from 'three';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../render/shading';
import { CYAN, linear, roadTexture, type Paint, type RoadLook } from '../../render/track-mesh';
import type { Track } from '../../track/track';
import { SUNMAP_FRAGMENT, type SunMap } from '../shared/sunmap';
import { MOONSHINE } from './polar/ground';

/** Bande in Anthrazit mit eisblauer Kante. Die Linien bleiben, wie man sie kennt. */
const FROST: Paint = { ...CYAN, glass: [0.022, 0.095, 0.130], arrow: [0.42, 1.10, 1.16], rail: [0.95, 2.05, 2.05], foot: [0.16, 0.70, 0.76], post: [0.012, 0.018, 0.028], opacity: 0.55 };
/** So weit vor und hinter dem Eis liegt festgefahrener Schnee auf der Straße, in Metern. Er macht das dunkle Eis von weitem sichtbar. */
const PACKED = { before: 170, after: 110 } as const;

/** Dunkle Fahrbahn unter Raureif, an einer Stelle Schnee und Blankeis. */
export function polarRoad(moon: SunMap, snow: DataTexture): RoadLook {
  return {
    paint: FROST,
    concrete: linear(0x4a5866), top: linear(0xaebccb), back: linear(0x3c4856), under: linear(0x2c3744), edge: linear(0x24303d),
    extra: () => [0, 0, 0],
    material: (track, tile) => roadMaterial(moon, snow, track, tile),
  };
}

function roadMaterial(map: SunMap, snow: DataTexture, track: Track, tile: number): ShaderMaterial {
  const ice = track.zones.find((z) => z.kind === 'ice')!; const at = (x: number): string => x.toFixed(3);
  return new ShaderMaterial({
    name: 'fahrbahn', side: DoubleSide,
    uniforms: { uAir: shared.uAir, uMap: { value: roadTexture(FROST) }, uSnow: { value: snow }, ...map.uniforms },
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
      ${FOG_FRAGMENT} ${MOONSHINE} ${SUNMAP_FRAGMENT}
      uniform sampler2D uMap; uniform sampler2D uSnow; uniform mat4 uSunView;
      varying vec2 vUv; varying vec4 vCol; varying vec3 vN; varying vec3 vView; varying vec3 vSky; varying vec3 vRoad;
      void main() {
        vec3 col = vCol.rgb; vec3 v = normalize(vView);
        if (vCol.a > 0.5 && vCol.a < 1.5) {
          float lit = sunny(); vec4 t = texture2D(uMap, vUv); t.rgb *= t.rgb;
          vec3 n = normalize(vN); vec3 light = MOONLIGHT * max(dot(n, MOON), 0.0) * lit * 1.5 + ambient(n) * 1.3;
          // Schnee weht von den Rändern herein, in langen Zungen
          float side = abs(vRoad.z); float y = vUv.y + step(0.0, vRoad.z) * 3.7;
          float tongue = sin(y * 0.83) + sin(y * 2.17 + 1.3) + 0.6 * sin(y * 5.3 + vUv.x * 9.0) + 0.3 * sin(y * 13.7 - vUv.x * 21.0);
          float drift = smoothstep(0.0, 0.10, side - 0.978 + 0.045 * max(tongue, -0.5) + (t.g - 0.04) * 0.5) * 0.85;
          float bare = 0.0; vec4 grain = vec4(0.5);
          float reach = min(vRoad.x + ${at(PACKED.before)}, vRoad.y + ${at(PACKED.after)});
          if (reach > 0.0) {
            // Festgefahrener Schnee auf voller Breite, darin das Blankeis genau dort, wo die Regel gilt
            grain = texture2D(uSnow, vec2(vRoad.z * 22.0, vRoad.x) / 34.0);
            float pack = smoothstep(0.0, 1.0, reach / 60.0 + (grain.a - 0.5) * 1.6 - 0.3); drift = max(drift, pack * (0.90 + 0.10 * grain.a));
            float across = (${at(ice.u1)} - vRoad.z) * 22.0; // reicht außen bis an die Bande
            float along = min(vRoad.x, vRoad.y);
            bare = smoothstep(-0.5, 0.5, across + (grain.r - 0.5) * 1.6) * smoothstep(-3.0, 3.0, along + (grain.a - 0.5) * 9.0);
          }
          vec3 base = mix(t.rgb * 1.5 + vec3(0.010, 0.013, 0.017), vec3(0.80, 0.86, 0.93) * (0.82 + 0.24 * grain.a), drift);
          base = mix(base, vec3(0.008, 0.030, 0.046) + vec3(0.13, 0.21, 0.25) * grain.b * smoothstep(0.42, 0.62, grain.a), bare);
          col = base * light;
          // Flach gesehen glänzt die Fahrbahn matt, das Eis fast wie ein Spiegel
          float graze = 1.0 - abs(dot(v, n)); float edge = graze * graze; edge *= edge; vec3 r = reflect(-v, normalize(n + vec3(grain.r - 0.5, 0.0, grain.g - 0.5) * 0.05 * bare)); float gleam = max(dot(r, MOON), 0.0); gleam *= gleam; gleam *= gleam; gleam *= gleam;
          // Nach Norden hin spiegelt sich das Polarlicht im Eis
          col += (vSky * (0.30 + 0.9 * bare) + vec3(0.02, 0.26, 0.15) * bare * smoothstep(0.2, -0.8, r.z) + MOONLIGHT * lit * (0.10 * gleam + (0.5 + 2.0 * bare) * gleam * gleam * gleam)) * edge * (1.0 - 0.8 * drift * (1.0 - bare));
          col += t.rgb * t.a * 3.0 * (1.0 - max(drift, bare));
        } else {
          // Blech: Die Fläche selbst gibt die Normale, zum Betrachter hin
          vec3 n = normalize(cross(dFdx(vView), dFdy(vView))); n *= sign(dot(n, v) + 1e-5);
          float lit = duneLit(duneAbove()); if (lit > 0.0) lit *= builtLit(vSun + mat3(uSunView) * ((n - vN) * 1.1));
          vec3 light = MOONLIGHT * max(dot(n, MOON), 0.0) * lit + ambient(n) * 1.25;
          if (vCol.a > 1.5) {
            float along = fract(vUv.y * 4.0); float seam = smoothstep(0.012, 0.0, abs(fract(vUv.y * 2.0 + 0.41) - 0.5));
            float bar = smoothstep(0.08, 0.1, along) * smoothstep(0.62, 0.6, along); float slot = smoothstep(0.30, 0.36, vUv.x) * smoothstep(0.76, 0.70, vUv.x);
            col *= light * (0.72 + 0.28 * vUv.x) * (1.0 - 0.5 * seam);
            col = mix(col, vec3(0.008), slot * smoothstep(0.05, 0.07, along) * smoothstep(0.65, 0.63, along)) + vec3(2.1, 0.60, 0.05) * bar * slot;
          } else if (max(col.r, col.g) < 1.0) {
            float seam = smoothstep(0.018, 0.0, abs(fract(vUv.y * ${(tile / 16).toFixed(4)}) - 0.5));
            col *= light * (1.0 - 0.35 * seam);
          }
        }
        gl_FragColor = vec4(applyFog(col, vFog), 1.0);
      }`,
  });
}
