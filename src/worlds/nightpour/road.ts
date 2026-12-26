import { DoubleSide, ShaderMaterial, type IUniform } from 'three';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../render/shading';
import { linear, roadTexture, type Paint, type RoadLook } from '../../render/track-mesh';
import type { Track } from '../../track/track';
import { shell } from '../shared/shell';
import { HEAT, NIGHTSHIFT, type Heat } from './works/yard';

/** Bande aus Milchglas mit weißer Kante, alle Linien weiß: Gelb und Rot gehören hier der Glut und den Signalen. */
const MILK: Paint = { glass: [0.15, 0.180, 0.210], arrow: [0.62, 0.70, 0.78], rail: [1.25, 1.42, 1.60], foot: [0.50, 0.56, 0.62], post: [0.030, 0.028, 0.030], opacity: 0.5, lane: '#dce6ee', middle: '#ffffff', outer: '#dce6ee' };

export function steelRoad(heat: IUniform<Heat>): RoadLook {
  return {
    paint: MILK, concrete: linear(0x3a3638), top: linear(0x8f959b), back: linear(0x3a3a40), under: linear(0x5a5558), edge: linear(0x4a4648),
    extra: () => [0, 0, 0], material: (track, tile) => roadMaterial(heat, track, tile),
  };
}

function roadMaterial(heat: IUniform<Heat>, track: Track, tile: number): ShaderMaterial {
  const hot = track.zones.find((z) => z.kind === 'heat')!; const half = track.frameAt(hot.s0 + 300).width / 2; const at = (x: number): string => x.toFixed(3);
  return new ShaderMaterial({
    name: 'fahrbahn', side: DoubleSide, uniforms: { uAir: shared.uAir, uTime: shared.uTime, uMap: { value: roadTexture(MILK) }, uHeat: heat },
    vertexShader: `${FOG_VERTEX} attribute vec4 aCol; varying vec2 vUv; varying vec4 vCol; varying vec3 vN; varying vec3 vView; varying vec3 vSky; varying vec3 vRoad;
      void main() { vUv = uv; vCol = aCol; vN = normal; vView = cameraPosition - position; vRoad = vec3(uv.y * ${at(tile)} - ${at(hot.s0)}, ${at(hot.s1)} - uv.y * ${at(tile)}, uv.x * 2.0 - 1.0);
        vFog = fogAt(position); vSky = fogColor(position + (position - cameraPosition) * 4.0 + vec3(0.0, 260.0, 0.0)); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      ${FOG_FRAGMENT} ${NIGHTSHIFT}
      ${HEAT} uniform float uTime; uniform sampler2D uMap; varying vec2 vUv; varying vec4 vCol; varying vec3 vN; varying vec3 vView; varying vec3 vSky; varying vec3 vRoad;
      // Hier scheint keine Sonne, der Rand der Fahrbahn fragt trotzdem danach
      const mat4 uSunView = mat4(1.0); const vec3 vSun = vec3(0.0); float duneAbove() { return -1.0; } float duneLit(float a) { return 0.0; } float builtLit(vec3 a) { return 1.0; }
      void main() {
        vec3 col = vCol.rgb; vec3 v = normalize(vView);
        if (vCol.a > 0.5 && vCol.a < 1.5) {
          vec4 t = texture2D(uMap, vUv); t.rgb *= t.rgb; vec3 n = normalize(vN); vec3 base = t.rgb * 1.5 + vec3(0.012);
          // Lampen in der Bande beleuchten die Bahn, zur Mitte hin schwächer
          float side = abs(vRoad.z); vec3 light = vec3(0.150, 0.158, 0.170) * (0.55 + 0.75 * side * side) + ambient(n);
          col = base * light; float graze = 1.0 - abs(dot(v, n)); float edge = graze * graze; edge *= edge; col += vSky * 0.5 * edge;
          float along = min(vRoad.x, vRoad.y);
          if (along > -60.0 && uHeat.power > 0.0) {
            vec2 m = vec2(vRoad.z * ${at(half)}, vRoad.x); float rough = grain(m / vec2(5.0, 17.0)); float rim = (vRoad.z - uHeat.edge) * ${at(half)} + (rough - 0.5) * 1.6; float px = fwidth(m.x + m.y) + 0.02;
            float on = smoothstep(-0.3, 0.3, rim) * smoothstep(-60.0, 0.0, along) * uHeat.power;
            // Verzunderter, fast schwarzer Stahl. Darauf eine breite dunkelrote Schraffur, die nach innen zur Leitung hin stärker glüht
            float deep = clamp(rim / ${at(half)}, 0.0, 1.0); vec3 skin = vec3(0.0075, 0.0062, 0.0070) * (0.4 + 1.2 * rough);
            float w = abs(fract((m.x + m.y) / 11.0) - 0.5) * 11.0; float bar = smoothstep(2.3 + px, 2.3 - px, w); float edge2 = (vRoad.z - uHeat.edge) * ${at(half)}; float line = smoothstep(0.45 + px, 0.45 - px, abs(edge2)) * smoothstep(-60.0, 0.0, along) * uHeat.power;
            float breath = 0.86 + 0.14 * sin(uTime * 1.7 + m.y * 0.05); vec3 red = mix(vec3(0.560, 0.050, 0.040), vec3(0.820, 0.072, 0.050), deep) * breath * (0.8 + 0.4 * rough);
            col = mix(col, mix(skin + vec3(0.012, 0.0012, 0.0009) * (0.4 + 1.6 * deep), red, bar), on);
            // Die alten Spurlinien verschwinden in der Hitze und knapp davor, die einzige helle Linie ist ihre Grenze
            float field = smoothstep(-60.0, 0.0, along) * uHeat.power; t.a *= (1.0 - 0.6 * field) * (1.0 - smoothstep(-6.0, -4.0, edge2) * field); col = mix(col, vec3(1.25, 1.42, 1.60), line);
          }
          col += t.rgb * t.a * 1.0;
        } else {${shell({ light: 'EMBER', dir: 'GLOW', slot: 0.008, lamp: [0.62, 0.69, 0.76], tile })}
        }
        gl_FragColor = vec4(applyFog(col, vFog), 1.0);
      }`,
  });
}
