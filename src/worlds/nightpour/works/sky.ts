import { BackSide, BufferAttribute, BufferGeometry, DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, RepeatWrapping, RGFormat, ShaderMaterial, SphereGeometry, UnsignedByteType, type IUniform } from 'three';
import { FOG_VERTEX, shared } from '../../../render/shading';
import { lattice, seeded } from '../../shared/noise';
import { NIGHT } from './air';
import { haze, HEAT, type Heat } from './heat';
import { FURNACE } from './structures';
import type { Yard } from './yard';

/** Nachthimmel, nur der Verlauf der Luft. */
export function skyDome(): Mesh {
  const sky = new Mesh(new SphereGeometry(1, 48, 48), new ShaderMaterial({
    name: 'himmel', uniforms: { uAir: shared.uAir }, side: BackSide, depthWrite: false,
    vertexShader: `varying vec3 vCol; ${FOG_VERTEX} void main() { vec3 d = normalize(position); vFog = vec4(0.0); vCol = fogColor(cameraPosition + d * ${NIGHT.end.toFixed(1)}); gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * d * 100.0, 1.0)).xyww; }`,
    fragmentShader: 'varying vec3 vCol; void main() { float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); gl_FragColor = vec4(vCol * (0.97 + 0.06 * j) + (j - 0.5) * 0.0006, 1.0); }',
  }));
  sky.name = 'himmel'; sky.renderOrder = 4; sky.frustumCulled = false; return sky;
}

/** So viele Meter überspannt die Wolkentextur, mehr als die breiteste Wand. */
const SPAN = 8320;
/** Wolken aus vier Lagen Rauschen, nahtlos, in g noch einmal quer gelegt (rg). Gerechnet je Bildpunkt kostete derselbe Dampf bis zu 5 ms. Die Fahrbahn nimmt sie für Zunder und Glut. */
export function clouds(): DataTexture {
  const n = 512; const rnd = seeded(77); const data = new Uint8Array(n * n * 2); const sum = new Float32Array(n * n);
  for (const [cells, gain] of [[16, 0.52], [34, 0.27], [69, 0.14], [142, 0.07]] as const) { const f = lattice(rnd, cells, cells); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) sum[y * n + x]! += gain * f(x / n, y / n); }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) data[(y * n + x) * 2] = data[(x * n + y) * 2 + 1] = Math.round(255 * sum[y * n + x]!);
  const t = new DataTexture(data, n, n, RGFormat, UnsignedByteType); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

/** Dampf über dem Werk: stehende Wände, von unten rostrot angestrahlt. Mitte x, z, Breite, Höhe, Helligkeit. */
const PLUMES = [[4750, -900, 6400, 3000, 1.0], [2900, -4200, 4600, 1300, 0.86], [1100, 3700, 5000, 1900, 0.85], [-2900, 2000, 5200, 2800, 0.90]] as const;
export function steam(sheet: DataTexture, heat: IUniform<Heat>, yard: Yard): Mesh {
  const pos: number[] = []; const uv: number[] = []; const at: number[] = []; const idx: number[] = []; const n = 24; let lane = 0;
  for (const [x, z, wide, high, gain] of PLUMES) {
    const a = Math.atan2(z + 300, x - 1200); const base = pos.length / 3; // Jede Wand steht quer zur Mitte der Strecke, leicht um sie gebogen
    for (let i = 0; i <= n; i++) { const t = i / n - 0.5; const px = x - Math.sin(a) * t * wide - Math.cos(a) * t * t * wide * 0.5; const pz = z + Math.cos(a) * t * wide - Math.sin(a) * t * t * wide * 0.5; for (const h of [0, 1]) { pos.push(px, 20 + h * high, pz); uv.push(i / n, h, gain); at.push((i / n) * wide, lane + h * high); } if (i < n) { const k = base + i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); } }
    lane += 0.8 * high; // Jede Wand hat ihren eigenen Streifen der Textur, sonst stünde dieselbe Wolke zweimal im Bild. Oben ist sie schon verweht
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('aUv', new BufferAttribute(new Float32Array(uv), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(at), 2)); g.setIndex(idx);
  const mesh = new Mesh(g, new ShaderMaterial({
    name: 'dampf', uniforms: { uTime: shared.uTime, uClouds: { value: sheet }, uHeat: heat }, transparent: true, depthWrite: false, side: 2,
    // Wie der Himmel ganz hinten: Wo der Rückspiegel aufhört, schnitte er die Wände sonst senkrecht ab
    vertexShader: 'attribute vec3 aUv; varying vec3 vUv; varying vec2 vAt; varying vec3 vRay; void main() { vUv = aUv; vAt = uv; vRay = position - cameraPosition; gl_Position = (projectionMatrix * viewMatrix * vec4(position, 1.0)).xyww; }',
    fragmentShader: `uniform float uTime; uniform sampler2D uClouds; varying vec3 vUv; varying vec2 vAt; varying vec3 vRay; ${HEAT} ${haze(yard.height(FURNACE.x, FURNACE.z))}
      void main() {
        vec2 u = vUv.xy; vec2 p = vAt / ${SPAN.toFixed(1)} - vec2(0.0, uTime * 0.0006);
        // Das eine Feld verbiegt das andere, so reißt der Dampf in Fetzen, statt zu fleckeln
        float c = texture2D(uClouds, p + 0.07 * texture2D(uClouds, p * 0.7 + vec2(uTime * 0.0002, 0.37)).rg).r;
        float side = smoothstep(0.0, 0.28, u.x) * smoothstep(1.0, 0.72, u.x); float body = smoothstep(0.22, 0.86, c * 1.1 + 0.45 * side - 0.70 * u.y) * side * smoothstep(1.0, 0.5, u.y);
        float lit = clamp(exp(-u.y * 1.5) * (0.58 + 0.78 * c) * vUv.z * 1.1, 0.0, 1.0);
        // Vier flache Stufen mit weichem Saum, wie die Wolken über den anderen Strecken
        float k = lit * 4.0; float w = max(fwidth(k), 0.10); lit = (floor(k) + smoothstep(1.0 - w, 1.0, fract(k))) / 4.0;
        vec3 col = mix(vec3(0.040, 0.020, 0.036), vec3(0.330, 0.120, 0.100), lit);
        gl_FragColor = vec4(col * haze(normalize(vRay)), body * 0.94);
      }`,
  }));
  mesh.name = 'dampf'; mesh.renderOrder = -1; /* vor allem, was durchsichtig ist, auch der Bande */ mesh.frustumCulled = false; return mesh;
}
