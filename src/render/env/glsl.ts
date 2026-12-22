import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping, UnsignedByteType, Vector2, Vector3, type IUniform } from 'three';
import { makeRandom } from './batch';

/** Dunstdichte pro Meter (exp²), auch für scene.fog. */
export const HAZE_DENSITY = 0.00036;
/** Der Glanz am Horizont steht rechts voraus, wenn man über den Wellenbrecher fährt. */
export const SUN = new Vector3(-0.42, 0.1, 0.9).normalize();

export interface SharedUniforms {
  [name: string]: IUniform;
  uNoise: IUniform<DataTexture>;
  uSun: IUniform<Vector3>;
  uTime: IUniform<number>;
  uView: IUniform<Vector2>;
}

/** Kachelbares Rauschen: R, G = Wolkenrauschen, B, A = Gradient von R. */
function noiseTexture(): DataTexture {
  const N = 256;
  const rnd = makeRandom(7);
  const fbm = (octaves: readonly number[]): Float32Array => {
    const out = new Float32Array(N * N);
    let amp = 0.5;
    for (const f of octaves) {
      const g = new Float32Array(f * f);
      for (let i = 0; i < g.length; i++) g[i] = rnd();
      const w = new Float32Array(N); const i0 = new Int32Array(N); const i1 = new Int32Array(N);
      for (let i = 0; i < N; i++) {
        const x = (i / N) * f; const k = Math.floor(x); const t = x - k;
        w[i] = t * t * (3 - 2 * t); i0[i] = k % f; i1[i] = (k + 1) % f;
      }
      for (let y = 0; y < N; y++) {
        const a = i0[y]! * f; const b = i1[y]! * f; const wy = w[y]!;
        for (let x = 0; x < N; x++) {
          const l = i0[x]!; const r = i1[x]!; const wx = w[x]!;
          const p = g[a + l]! + (g[a + r]! - g[a + l]!) * wx;
          const q = g[b + l]! + (g[b + r]! - g[b + l]!) * wx;
          out[y * N + x]! += (p + (q - p) * wy) * amp;
        }
      }
      amp *= 0.55;
    }
    let lo = Infinity; let hi = -Infinity;
    for (const v of out) { if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let i = 0; i < out.length; i++) out[i] = (out[i]! - lo) / (hi - lo);
    return out;
  };
  const a = fbm([4, 9, 19, 41, 83]);
  const b = fbm([5, 11, 23, 47]);
  const d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const gx = a[y * N + ((x + 1) % N)]! - a[y * N + ((x + N - 1) % N)]!;
      const gy = a[((y + 1) % N) * N + x]! - a[((y + N - 1) % N) * N + x]!;
      d[i * 4] = a[i]! * 255;
      d[i * 4 + 1] = b[i]! * 255;
      d[i * 4 + 2] = Math.max(0, Math.min(255, 127.5 + gx * 1100));
      d[i * 4 + 3] = Math.max(0, Math.min(255, 127.5 + gy * 1100));
    }
  }
  const t = new DataTexture(d, N, N, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export function createUniforms(): SharedUniforms {
  return {
    uNoise: { value: noiseTexture() },
    uSun: { value: SUN },
    uTime: { value: 0 },
    uView: { value: new Vector2(1280, 720) },
  };
}

export const SKY_GLSL = /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uSun;
uniform float uTime;

vec3 skyBase(vec3 d) {
  float e = max(d.y, 0.0);
  float k = dot(normalize(d.xz + 1e-5), normalize(uSun.xz)) * 0.5 + 0.5;
  vec3 hor = mix(vec3(0.150, 0.125, 0.165), vec3(0.42, 0.165, 0.140), smoothstep(0.15, 0.9, k));
  hor = mix(hor, vec3(0.68, 0.265, 0.115), smoothstep(0.68, 1.0, k) * 0.9);
  vec3 mid = mix(vec3(0.105, 0.095, 0.145), vec3(0.36, 0.145, 0.165), smoothstep(0.1, 1.0, k));
  vec3 c = mix(hor, mid, smoothstep(0.0, 0.2, e));
  c = mix(c, vec3(0.036, 0.092, 0.115), smoothstep(0.1, 0.44, e));
  c = mix(c, vec3(0.008, 0.036, 0.046), smoothstep(0.36, 0.95, e));
  float g = max(dot(d, normalize(vec3(uSun.x, 0.0, uSun.z))), 0.0);
  c += vec3(1.0, 0.38, 0.12) * (pow(g, 160.0) * 0.38 + pow(g, 14.0) * 0.10);
  return c;
}

vec3 hazeColor(vec3 d) {
  return skyBase(normalize(vec3(d.x, 0.012 + max(d.y, 0.0) * 0.6, d.z))) * 0.94;
}

/** Dunst, der nach oben dünner wird. */
float hazeAmount(vec3 p) {
  vec3 v = p - cameraPosition;
  float a = max(min(p.y, cameraPosition.y), 0.0) / 420.0;
  float b = max(max(p.y, cameraPosition.y), 0.0) / 420.0;
  float f = (exp(-a) - exp(-b)) / max(b - a, 1e-3);
  if (b - a < 2e-3) f = exp(-a);
  float x = length(v) * ${HAZE_DENSITY.toFixed(6)} * (0.35 + 0.72 * f);
  return 1.0 - exp(-x * x);
}

float hash12(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
`;

export const OUTPUT_GLSL = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;
