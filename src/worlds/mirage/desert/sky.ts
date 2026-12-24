import { BackSide, Mesh, ShaderMaterial, SphereGeometry } from 'three';
import { FOG_VERTEX, shared } from '../../../render/shading';
import { AFTERNOON, SUN } from './air';

/** Himmel über der Wüste: Verlauf je Eckpunkt, darauf die Sonne mit ihrem Hof und ein paar Schleier in großer Höhe. */
export function skyDome(): Mesh {
  const sky = new Mesh(new SphereGeometry(1, 48, 48), new ShaderMaterial({
    name: 'himmel', uniforms: { uAir: shared.uAir }, side: BackSide, depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vCol; varying vec3 vDir;
      ${FOG_VERTEX}
      void main() {
        vec3 d = normalize(position); vDir = d; vFog = vec4(0.0);
        vCol = fogColor(cameraPosition + d * ${AFTERNOON.end.toFixed(1)});
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * d * 100.0, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vCol; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir); float s = max(dot(d, vec3(${[SUN.x, SUN.y, SUN.z].map((x) => x.toFixed(6)).join(', ')})), 0.0);
        float halo = pow(s, 12.0); float near = pow(s, 160.0); float disc = smoothstep(0.99965, 0.99980, s);
        vec3 c = vCol + vec3(0.42, 0.24, 0.08) * halo + vec3(1.3, 0.85, 0.42) * near + vec3(9.0, 7.6, 5.2) * disc;
        // Das Ziel hat nur 5 bis 6 Bit je Farbe: ein Hauch Streuung verhindert Stufen im Verlauf
        float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        gl_FragColor = vec4(c * (0.985 + 0.03 * j), 1.0);
      }`,
  }));
  sky.name = 'himmel'; sky.renderOrder = 4; sky.frustumCulled = false;
  return sky;
}
