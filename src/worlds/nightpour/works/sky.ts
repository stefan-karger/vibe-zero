import { BackSide, BufferAttribute, BufferGeometry, Mesh, ShaderMaterial, SphereGeometry } from 'three';
import { FOG_VERTEX, shared } from '../../../render/shading';
import { NIGHT } from './air';
import { NIGHTSHIFT } from './yard';

/** Schwarzer Himmel, nur der Verlauf der Luft. */
export function skyDome(): Mesh {
  const sky = new Mesh(new SphereGeometry(1, 48, 48), new ShaderMaterial({
    name: 'himmel', uniforms: { uAir: shared.uAir }, side: BackSide, depthWrite: false,
    vertexShader: `varying vec3 vCol; ${FOG_VERTEX} void main() { vec3 d = normalize(position); vFog = vec4(0.0); vCol = fogColor(cameraPosition + d * ${NIGHT.end.toFixed(1)}); gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * d * 100.0, 1.0)).xyww; }`,
    fragmentShader: 'varying vec3 vCol; void main() { float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); gl_FragColor = vec4(vCol * (0.97 + 0.06 * j) + (j - 0.5) * 0.0006, 1.0); }',
  }));
  sky.name = 'himmel'; sky.renderOrder = 4; sky.frustumCulled = false; return sky;
}

/** Dampf über dem Werk: stehende Wände, von unten rostrot angestrahlt. Mitte x, z, Breite, Höhe, Helligkeit. */
const PLUMES = [[4700, -350, 5600, 3300, 1.0], [2900, -4200, 4600, 1900, 0.86], [1100, 3700, 5000, 1900, 0.85], [-3300, 700, 4600, 1900, 0.90]] as const;
export function steam(): Mesh {
  const pos: number[] = []; const uv: number[] = []; const at: number[] = []; const idx: number[] = []; const n = 24;
  PLUMES.forEach(([x, z, wide, high, gain], p) => {
    const a = Math.atan2(z + 300, x - 1200); const base = pos.length / 3; // Jede Wand steht quer zur Mitte der Strecke, leicht um sie gebogen
    for (let i = 0; i <= n; i++) { const t = i / n - 0.5; const px = x - Math.sin(a) * t * wide - Math.cos(a) * t * t * wide * 0.5; const pz = z + Math.cos(a) * t * wide - Math.sin(a) * t * t * wide * 0.5; for (const h of [0, 1]) { pos.push(px, 20 + h * high, pz); uv.push(i / n, h, gain, p); at.push((i / n) * wide, h * high); } if (i < n) { const k = base + i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); } }
  });
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('aUv', new BufferAttribute(new Float32Array(uv), 4)); g.setAttribute('uv', new BufferAttribute(new Float32Array(at), 2)); g.setIndex(idx);
  const mesh = new Mesh(g, new ShaderMaterial({
    name: 'dampf', uniforms: { uTime: shared.uTime }, transparent: true, depthWrite: false, side: 2,
    vertexShader: 'attribute vec4 aUv; varying vec4 vUv; varying vec2 vAt; void main() { vUv = aUv; vAt = uv; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    fragmentShader: `${NIGHTSHIFT} uniform float uTime; varying vec4 vUv; varying vec2 vAt;
      float cloud(vec2 p) { return 0.52 * grain(p) + 0.27 * grain(p * 2.1 + 3.7) + 0.14 * grain(p * 4.3 + 9.1) + 0.07 * grain(p * 8.9 + 1.3); }
      void main() {
        vec2 u = vUv.xy; vec2 p = vAt / 520.0 + vec2(vUv.w * 17.3, -uTime * 0.010); float c = cloud(p + 1.1 * vec2(cloud(p * 0.7 + 5.0), cloud(p * 0.7 + vec2(uTime * 0.004, 21.0))));
        float side = smoothstep(0.0, 0.28, u.x) * smoothstep(1.0, 0.72, u.x); float body = smoothstep(0.22, 0.86, c * 1.1 + 0.45 * side - 0.70 * u.y) * side * smoothstep(1.0, 0.5, u.y);
        float lit = exp(-u.y * 1.5) * (0.58 + 0.78 * c); vec3 col = mix(vec3(0.030, 0.0095, 0.0085), vec3(0.340, 0.140, 0.100), clamp(lit * vUv.z * 1.1, 0.0, 1.0));
        gl_FragColor = vec4(col, body * 0.94);
      }`,
  }));
  mesh.name = 'dampf'; mesh.renderOrder = 5; mesh.frustumCulled = false; return mesh;
}
