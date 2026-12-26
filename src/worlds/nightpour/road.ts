import { DoubleSide, ShaderMaterial, type DataTexture, type IUniform } from 'three';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../render/shading';
import { CYAN, linear, roadTexture, type Paint, type RoadLook } from '../../render/track-mesh';
import type { Track } from '../../track/track';
import { shell } from '../shared/shell';
import { HEAT, type Heat } from './works/heat';
import { NIGHTSHIFT } from './works/yard';

/** Bande und Spurlinien in Türkis wie überall. Die äußeren Linien und die Lichtleisten am Fuß bleiben weiß: Gelb und Rot gehören hier der Glut. */
const WORKS: Paint = { ...CYAN, glass: [0.030, 0.360, 0.410], arrow: [0.24, 1.20, 1.24], rail: [0.55, 2.00, 2.05], foot: [0.12, 0.78, 0.84], post: [0.020, 0.022, 0.032], outer: '#dce6ee' };

export function steelRoad(heat: IUniform<Heat>, sheet: DataTexture): RoadLook {
  return {
    paint: WORKS, concrete: linear(0x4a4b57), top: linear(0x8f959b), back: linear(0x3a3c48), under: linear(0x5a5a66), edge: linear(0x4a4b57),
    extra: (half, { lateral }) => /* nach rechts, so lang wie die halbe Breite */ [lateral.x * half, lateral.y * half, lateral.z * half], material: (track, tile) => roadMaterial(heat, sheet, track, tile),
  };
}

function roadMaterial(heat: IUniform<Heat>, sheet: DataTexture, track: Track, tile: number): ShaderMaterial {
  const hot = track.zones.find((z) => z.kind === 'heat')!; const half = track.frameAt(hot.s0 + 300).width / 2; const at = (x: number): string => x.toFixed(3);
  return new ShaderMaterial({
    name: 'fahrbahn', side: DoubleSide, uniforms: { uAir: shared.uAir, uTime: shared.uTime, uMap: { value: roadTexture(WORKS) }, uHeat: heat, uClouds: { value: sheet } },
    vertexShader: `${FOG_VERTEX} attribute vec4 aCol; attribute vec3 aRoad; varying vec3 vMirror; varying vec2 vUv; varying vec4 vCol; varying vec3 vN; varying vec3 vView; varying vec3 vSky; varying vec3 vRoad;
      void main() { vUv = uv; vCol = aCol; vN = normal; vView = cameraPosition - position; vMirror = vec3(dot(vView, normal), dot(vView, aRoad) / max(dot(aRoad, aRoad), 1.0), dot(vView, normalize(cross(normal, aRoad)))); vRoad = vec3(uv.y * ${at(tile)} - ${at(hot.s0)}, ${at(hot.s1)} - uv.y * ${at(tile)}, uv.x * 2.0 - 1.0);
        vFog = fogAt(position); vSky = fogColor(position + (position - cameraPosition) * 4.0 + vec3(0.0, 260.0, 0.0)); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      ${FOG_FRAGMENT} ${NIGHTSHIFT}
      ${HEAT} uniform float uTime; uniform sampler2D uMap; uniform sampler2D uClouds; varying vec2 vUv; varying vec4 vCol; varying vec3 vN; varying vec3 vView; varying vec3 vSky; varying vec3 vRoad; varying vec3 vMirror; // Höhe der Kamera über der Fläche in Metern, ihr Abstand nach rechts in halben Breiten und nach vorn in Metern
      // Hier scheint keine Sonne, der Rand der Fahrbahn fragt trotzdem danach
      const mat4 uSunView = mat4(1.0); const vec3 vSun = vec3(0.0); float duneAbove() { return -1.0; } float duneLit(float a) { return 0.0; } float builtLit(vec3 a) { return 1.0; }
      void main() {
        vec3 col = vCol.rgb; vec3 v = normalize(vView);
        if (vCol.a > 0.5 && vCol.a < 1.5) {
          vec4 t = texture2D(uMap, vUv); float wet = smoothstep(0.205, 0.135, t.g); t.rgb *= t.rgb; vec3 n = normalize(vN);
          vec2 m = vec2(vRoad.z * ${at(half)}, vRoad.x); vec4 dm = vec4(dFdx(m), dFdy(m)); float along = min(vRoad.x, vRoad.y); float edge = (vRoad.z - uHeat.edge) * ${at(half)}; float field = smoothstep(-60.0, 0.0, along) * uHeat.power;
          // Wo es heiß wird, enden die Spurlinien schon vor der Einfahrt, Anstrich wie Leuchten. Die einzige helle Linie ist dann die Grenze
          float bare = smoothstep(-6.0, -4.0, edge) * smoothstep(-240.0, -110.0, along) * uHeat.power; t.rgb = min(t.rgb, vec3(mix(1.0, 0.045, bare))); t.a *= (1.0 - 0.72 * field) * (1.0 - bare);
          vec3 base = t.rgb * 1.5 + vec3(0.012);
          // Lampen in der Bande beleuchten die Bahn, zur Mitte hin schwächer
          float side = abs(vRoad.z); vec2 q = vec2(vUv.x, 1.0 - vUv.x); q *= q; vec2 far = 1.0 / (1.0 + 60.0 * q); float calm = 1.0 - smoothstep(-240.0, -110.0, along) * uHeat.power;
          vec3 spill = vec3(0.03, 0.42, 0.48) * (far.x + far.y) * 0.34 * calm; vec3 light = vec3(0.165, 0.172, 0.205) * (0.60 + 0.70 * side * side) + ambient(n) * 1.3 + spill * 2.2;
          col = base * light; float graze = 1.0 - abs(dot(v, n)); graze *= graze; graze *= graze; col += (vSky * 0.75 + spill * 0.5) * graze * (0.30 + 0.70 * wet);
          // Der Boden ist feucht vom Kühlwasser. Trifft der gespiegelte Strahl die Glasbande, steht dort ihr Türkis. Die Glut spiegelt er nicht, Rot auf der Bahn heißt immer heiß
          if (calm > 0.0) { float way = (1.0 + sign(vMirror.y) * vRoad.z) / max(abs(vMirror.y), 0.002); float y = way * vMirror.x; float gone = length(vView); // so hoch trifft er sie, gespiegelt ist nur die Senkrechte
            float post = abs(fract((vRoad.x + ${at(hot.s0)} - way * vMirror.z) / 20.0) - 0.5) * 20.0; post = smoothstep(1.5, 0.5, post) * smoothstep(300.0, 120.0, gone); // Pfosten wie in der Bande, alle 20 m
            col += vec3(0.05, 0.75, 0.85) * 0.26 * (1.0 - 0.85 * post) * wet * (0.35 + 0.65 * wet) * smoothstep(0.5, 1.6, y) * smoothstep(3.6, 1.9, y) * calm / (1.0 + way * gone * 0.008); }
          if (field > 0.0) {
            // Verzunderter, fast schwarzer Stahl. Wo der Zunder in breiten Schrägen abgeplatzt ist, glüht er: im Kern hell, zu den krustigen Rändern dunkel, zur Leitung hin immer heißer
            const vec2 A = 1.0 / vec2(80.0, 270.0); const vec2 B = 1.0 / vec2(26.0, 64.0); float rough = textureGrad(uClouds, m * A, dm.xy * A, dm.zw * A).r; float crust = textureGrad(uClouds, m * B, dm.xy * B, dm.zw * B).g; float px = abs(dm.x + dm.y) + abs(dm.z + dm.w) + 0.02;
            float rim = edge + (crust - 0.5) * 1.2; float on = smoothstep(-0.3, 0.3, rim) * field; float deep = clamp(edge / (${at(half)} * max(1.0 - uHeat.edge, 0.05)), 0.0, 1.0);
            float w = abs(fract((m.x + m.y) / 11.0) - 0.5) * 11.0 + (crust - 0.5) * 1.5; float bar = smoothstep(2.65 + px, 2.20 - px, w);
            // Die Fugen zwischen den Stahlplatten bleiben kälter
            float gap = min(abs(fract(m.y / 14.0) - 0.5) * 14.0, abs(fract(m.x / 9.0) - 0.5) * 9.0); float joint = smoothstep(0.26 + px, 0.10, gap) * smoothstep(1.1, 0.3, px);
            float hot = (1.0 - 0.55 * joint) * (0.62 + 0.38 * smoothstep(2.4, 0.7, w)) * mix(0.82, 1.10, deep) * (0.80 + 0.44 * rough) * (0.95 + 0.05 * sin(uTime * 1.7 + m.y * 0.05));
            vec3 skin = vec3(0.0075, 0.0062, 0.0070) * (0.2 + 1.6 * crust) + vec3(0.014, 0.0010, 0.0005) * (0.3 + 1.7 * deep); col = mix(col, mix(skin, vec3(0.94, 0.076 * hot, 0.013 * hot * hot) * hot, bar), on);
            // Quer gemessen, sonst zöge der flache Blick die Grenze in der Ferne zu einem Schleier auseinander
            float pe = abs(dm.x) + abs(dm.z) + 0.02; col = mix(col, vec3(1.48, 1.66, 1.86), smoothstep(0.45 + pe, 0.45 - 0.5 * pe, abs(edge)) * min(1.0, 1.8 / pe) * field);
          }
          col += t.rgb * t.a * 2.6;
        } else {${shell({ light: 'EMBER', dir: 'GLOW', slot: 0.008, lamp: [1.05, 1.18, 1.32], tile })}
        }
        gl_FragColor = vec4(applyFog(col, vFog), 1.0);
      }`,
  });
}
