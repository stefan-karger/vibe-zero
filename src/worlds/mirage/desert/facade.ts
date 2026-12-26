import { DoubleSide, ShaderMaterial } from 'three';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../../render/shading';
import { AFTERNOON } from './air';
import { DAYLIGHT } from './ground';
import { SUNMAP_FRAGMENT, type SunMap } from '../../shared/sunmap';

const v3 = (c: readonly number[]): string => `vec3(${c.map((x) => x.toFixed(4)).join(', ')})`;

/** Nur die Tiefe, vor allem anderen gezeichnet: Was hinter einem anderen Bauteil liegt, wird danach nicht mehr mit dem teuren Glas gerechnet. Der Versatz hält die Tiefe knapp dahinter. */
export const depthMaterial = (): ShaderMaterial => new ShaderMaterial({
  name: 'tiefe', side: DoubleSide, colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2,
  vertexShader: 'void main() { gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }', fragmentShader: 'void main() {}',
});

/** Material aller Bauwerke der Wüste: Stein und Schiefer, Glas mit Stockwerken, Gold und Licht. */
export function facadeMaterial(sun: SunMap): ShaderMaterial {
  return new ShaderMaterial({
    name: 'bauwerk', side: DoubleSide, uniforms: { uAir: shared.uAir, uTime: shared.uTime, ...sun.uniforms },
    vertexShader: /* glsl */ `
      attribute vec4 aCol; varying vec3 vN; varying vec3 vView; varying vec2 vUv; varying vec3 vCol; flat varying float vSkin;
      ${FOG_VERTEX} ${sun.vertex}
      void main() {
        vN = normal; vView = cameraPosition - position; vUv = uv; vCol = aCol.rgb / 255.0; vCol *= vCol; vSkin = aCol.a; vFog = fogAt(position); vSun = sunAt(position, normal);
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vN; varying vec3 vView; varying vec2 vUv; varying vec3 vCol; flat varying float vSkin;
      ${FOG_FRAGMENT} ${DAYLIGHT} ${SUNMAP_FRAGMENT}
      /** Was sich spiegelt: Sand unter dem Horizont, darüber der Himmel mit dem Schein der Sonne. */
      vec3 around(vec3 d) {
        float s = 0.5 + 0.5 * dot(d.xz, ${`vec2(${AFTERNOON.sun.map((x) => x.toFixed(4)).join(', ')})`}) / max(length(d.xz), 0.01);
        vec3 c = mix(mix(${v3(AFTERNOON.cool)}, ${v3(AFTERNOON.warm)}, s * s), ${v3(AFTERNOON.mid)}, smoothstep(0.09, 0.34, d.y));
        c = mix(c, ${v3(AFTERNOON.high)}, smoothstep(0.26, 0.85, d.y));
        return mix(vec3(0.40, 0.215, 0.100), c, smoothstep(-0.05, 0.03, d.y));
      }
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      /** Streifen der Breite w je Einheit. Wird er schmaler als ein Bildpunkt, bleibt sein Mittelwert. */
      float stripe(float x, float w) { float p = fwidth(x); float f = abs(fract(x) - 0.5) * 2.0; return mix(smoothstep(1.0 - w - p, 1.0 - w + p, f), w, smoothstep(0.35, 1.1, p)); }
      void main() {
        vec3 v = normalize(vView); vec3 n = normalize(vN); n *= sign(dot(n, v) + 1e-5); float lit = sunny();
        float nv = max(dot(n, v), 0.0); vec3 r = 2.0 * nv * n - v; float edge = 1.0 - nv; float fres = edge * edge; fres *= fres * edge;
        vec3 sun = SUNLIGHT * 0.62 * max(dot(n, SUN), 0.0) * lit; float glint = max(dot(r, SUN), 0.0) * lit; vec3 col;
        if (vSkin > 2.5) col = vCol * 2.6;
        else if (vSkin > 1.5) { glint *= glint; glint *= glint; glint *= glint; col = vCol * (sun * 0.55 + ambient(n) * 0.5 + around(r) * 0.75 + SUNLIGHT * glint * 1.2); }
        else if (vSkin > 0.5) {
          // Glas: dunkler Raum dahinter, davor spiegeln Himmel und Sand. Geschossdecken und Pfosten sind Stein
          float slab = stripe(vUv.y, 0.12); float post = stripe(vUv.x, 0.07); vec2 cell = floor(vec2(vUv.x + 0.5, vUv.y + 0.5)); vec2 fw = fwidth(vUv); float fine = 1.0 - smoothstep(0.25, 0.8, max(fw.x, fw.y));
          // Jalousien und Licht reichen immer über ein paar Fenster eines Stockwerks, einzelne helle Scheiben sähen aus wie Flecken
          float blind = 0.0; float lamp = 0.0; float bent = 0.0; float glitter = 0.22; // aus der Ferne ist davon nichts zu sehen
          if (fine > 0.0) { vec2 suite = vec2(floor(cell.x / 5.0 + 0.37 * cell.y), cell.y); float dice = hash(suite); blind = step(0.84, dice) * fine; lamp = step(abs(dice - 0.4), 0.0225) * fine; float own = hash(cell + 3.0); bent = (own - 0.5) * 0.014 * fine; glitter = mix(0.22, 0.08 + 0.55 * step(0.82, own), fine); } // die Sonne blitzt nur in einzelnen Scheiben, nie auf dem ganzen Block
          vec3 inside = vCol * 0.10 + blind * vec3(0.040, 0.036, 0.032) + lamp * vec3(0.34, 0.20, 0.08) + (1.0 - fine) * vec3(0.05, 0.036, 0.022);
          float spot = glint * glint; spot *= spot; spot *= spot; spot *= spot; spot *= spot; spot *= spot;
          // Von weit unten gesehen spiegelt die Fassade vor allem den Himmel, nicht den Horizont
          vec3 tilt = around(normalize(r + vec3(0.0, 0.20, 0.0) + bent));
          vec3 glass = inside * (0.5 + 0.5 * lit) + tilt * mix(vCol, vec3(1.0), 0.75 * fres) * (0.85 + 0.15 * fres) + SUNLIGHT * spot * glitter;
          vec3 stone = (vCol.b > vCol.r ? vec3(0.098, 0.106, 0.136) : vec3(0.54, 0.47, 0.39)) * (sun + ambient(n) * 1.2); // kühles Glas in Schiefer, warmes in hellem Stein
          col = mix(glass, stone, max(slab, post * 0.8));
        } else col = vCol * (sun + ambient(n) * 1.2);
        gl_FragColor = vec4(applyFog(col, vFog), 1.0);
      }`,
  });
}
