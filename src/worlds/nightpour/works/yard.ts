import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial, type DataTexture } from 'three';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../../render/shading';
import type { Ground } from '../../shared/sunmap';
import { BOUNCE, EMBER, GLOW, SKYLIGHT } from './air';

export const v3 = (c: readonly number[]): string => `vec3(${c.map((x) => x.toFixed(4)).join(', ')})`;
/** Licht im Werk, für Boden, Fahrbahn und Bauten: Himmel von oben, Schlacke von unten, die Gießhalle flach aus Osten. */
export const NIGHTSHIFT = /* glsl */ `
  const vec3 GLOW = ${v3(GLOW.toArray())}; const vec3 EMBER = ${v3(EMBER)};
  vec3 ambient(vec3 n) { return mix(${v3(BOUNCE)}, ${v3(SKYLIGHT)}, 0.5 + 0.5 * n.y); }`;

/** Das Werksgelände: eine Ebene aus Schlacke, im Norden die Halde, über die die Bahn klettert, im Süden eine Mulde unter ihrer tiefsten Kurve. */
export class Yard implements Ground {
  height(x: number, z: number): number { const a = x - 2650; const b = z + 1500; const c = x - 2690; const d = z - 1180; return 30 + 52 * Math.exp(-(a * a + b * b) / 845000) - 8 * Math.exp(-(c * c + d * d) / 58000); }
}

/** Schlackeboden. Seine Flecken kommen aus der Wolkentextur, das kostet weit weniger als Rauschen je Bildpunkt. */
export function groundMesh(yard: Yard, sheet: DataTexture): Mesh {
  const n = 160; const size = 14000; const pos: number[] = []; const idx: number[] = []; const warp = (t: number): number => Math.sign(t) * Math.abs(t) ** 1.7;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = 1200 + warp((i / n) * 2 - 1) * size * 0.5; const z = -300 + warp((j / n) * 2 - 1) * size * 0.5; pos.push(x, yard.height(x, z), z); if (i < n && j < n) { const a = j * (n + 1) + i; idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); } }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals();
  const mesh = new Mesh(g, new ShaderMaterial({
    name: 'boden', uniforms: { uAir: shared.uAir, uClouds: { value: sheet } },
    vertexShader: `${FOG_VERTEX} varying vec3 vN; varying vec3 vAt; void main() { vN = normal; vAt = position; vFog = fogAt(position); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `${FOG_FRAGMENT} ${NIGHTSHIFT} uniform sampler2D uClouds; varying vec3 vN; varying vec3 vAt;
      void main() {
        float far = distance(vAt, cameraPosition); vec3 v = (cameraPosition - vAt) / far; vec3 n = normalize(vN); vec3 k = clamp((vec3(texture2D(uClouds, vAt.xz / 3040.0).r, texture2D(uClouds, vAt.xz / 370.0).g, texture2D(uClouds, vAt.xz / 53.0).r) - 0.5) * 1.7 + 0.5, 0.0, 1.0); float a = k.x; float b = k.y; float c = k.z;
        vec3 body = vec3(0.40, 0.36, 0.40) * (0.45 + 0.75 * a) * (0.6 + 0.5 * b) * (0.7 + 0.6 * c);
        // Flach gegen das Licht glänzt die Schlacke matt rot
        float gleam = max(dot(reflect(-v, normalize(n + vec3(b - 0.5, 0.0, c - 0.5) * 0.25)), GLOW), 0.0); gleam *= gleam; gleam *= gleam;
        gl_FragColor = vec4(applyFog(body * (ambient(n) + EMBER * 0.10 * max(dot(n, GLOW), 0.0)) + EMBER * 0.035 * gleam * a, vFog), 1.0);
      }`,
  }));
  mesh.name = 'boden'; mesh.frustumCulled = false; return mesh;
}
