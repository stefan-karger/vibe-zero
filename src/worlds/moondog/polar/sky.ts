import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, DataTexture, DoubleSide, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, RepeatWrapping, ShaderMaterial, SphereGeometry } from 'three';
import { FOG_VERTEX, shared } from '../../../render/shading';
import { CLEAR, MOON } from './air';

/** Vorhänge des Polarlichts über dem Norden: Ort z, Länge, Ausschlag der Falten, Helligkeit, Versatz und Höhe. */
const CURTAINS = [[-210, 900, 60, 1.00, 0.0, 150], [-420, 1300, 90, 0.75, 2.1, 230], [-60, 620, 38, 0.55, 4.4, 130], [300, 1100, 80, 0.70, 1.2, 190]] as const;
const ALONG = 160;
const UP = 5;
const num = (x: number): string => x.toFixed(6);
/** Am Himmel fest: Die Richtung zählt, nicht der Ort. Liegt hinter allem. */
const AT_SKY = 'vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * d * 100.0, 1.0); gl_Position = p.xyww;';

/** Himmel der Polarnacht: Mond mit Ring und zwei Nebenmonden, Sterne und Polarlicht. */
export function skyDome(beams: DataTexture): Group {
  const root = new Group(); root.name = 'himmel'; const dome = new Mesh(new SphereGeometry(1, 48, 48), domeMaterial()); dome.renderOrder = 4;
  const light = new Mesh(curtains(), auroraMaterial(beams)); light.name = 'polarlicht'; light.renderOrder = 5;
  for (const m of [dome, light]) { m.frustumCulled = false; root.add(m); } return root;
}

function domeMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    name: 'himmel', uniforms: { uAir: shared.uAir }, side: BackSide, depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vCol; varying vec3 vDir;
      ${FOG_VERTEX}
      void main() { vec3 d = normalize(position); vDir = d; vFog = vec4(0.0); vCol = fogColor(cameraPosition + d * ${CLEAR.end.toFixed(1)}); ${AT_SKY} }`,
    fragmentShader: /* glsl */ `
      varying vec3 vCol; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir); float s = max(dot(d, vec3(${[MOON.x, MOON.y, MOON.z].map(num).join(', ')})), 0.0); float a = acos(min(s, 1.0));
        float off = a - 0.384; float q0 = off * (off < 0.0 ? 60.0 : 46.0); float ring = exp(-q0 * q0); vec3 halo = mix(vec3(0.044, 0.034, 0.030), vec3(0.022, 0.033, 0.046), smoothstep(-0.012, 0.012, off)); // bei 22 Grad, innen scharf, außen weich
        // Nebenmonde: links und rechts auf der Höhe des Monds, zu ihm hin rötlich, nach außen mit kurzem Schweif
        float level = (d.y - ${num(MOON.y)}) * 40.0; float away = off - 0.018; float dogs = exp(-level * level) * (away < 0.0 ? exp(-away * away * 6000.0) : exp(-away * 19.0)); vec3 dog = mix(vec3(0.62, 0.36, 0.24), vec3(0.36, 0.45, 0.54), smoothstep(-0.012, 0.022, away));
        vec3 c = vCol + vec3(0.10, 0.13, 0.18) * pow(s, 40.0) + halo * ring + dog * dogs + vec3(3.2, 3.5, 3.9) * smoothstep(0.99955, 0.99972, s);
        // Sterne: je Feld höchstens einer, zum Horizont hin verschluckt sie die Luft
        vec3 q = d * 90.0; vec3 cell = floor(q); vec3 h = fract(sin(vec3(dot(cell, vec3(127.1, 311.7, 74.7)), dot(cell, vec3(269.5, 183.3, 246.1)), dot(cell, vec3(113.5, 271.9, 124.6)))) * 43758.5453);
        vec3 o = q - cell - 0.25 - 0.5 * h; float star = step(0.90, h.x) * smoothstep(0.012, 0.0, dot(o, o)) * (0.25 + h.y * h.y); c += vec3(0.62, 0.72, 0.85) * star * smoothstep(0.10, 0.45, d.y);
        // Das Ziel hat nur 5 bis 6 Bit je Farbe: ein Hauch Streuung verhindert Stufen im Verlauf
        float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); gl_FragColor = vec4(c * (0.985 + 0.03 * j) + (j - 0.5) * 0.0012, 1.0);
      }`,
  });
}

function curtains(): BufferGeometry {
  const n = CURTAINS.length * (ALONG + 1) * (UP + 1); const at = new Float32Array(n * 3); const look = new Float32Array(n * 4); const end = new Float32Array(n); const idx: number[] = []; let q = 0;
  for (const [z, long, sway, bright, shift, high] of CURTAINS) {
    const from = q; for (let i = 0; i <= ALONG; i++) for (let k = 0; k <= UP; k++) { at.set([(i / ALONG - 0.5) * long, k / UP, z], q * 3); look.set([sway, bright, shift, high], q * 4); end[q] = Math.abs(i / ALONG - 0.5) * 2; q++; }
    for (let i = 0; i < ALONG; i++) for (let k = 0; k < UP; k++) { const a = from + i * (UP + 1) + k; const b = a + UP + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3)); g.setAttribute('aLook', new BufferAttribute(look, 4)); g.setAttribute('aEnd', new BufferAttribute(end, 1)); g.setIndex(idx); return g;
}

/** Strahlen im Vorhang: weiches Rauschen, nur längs. Zwei Bänder in einer kleinen Textur. */
export function rays(): DataTexture {
  const W = 512; const d = new Uint8Array(W * 4); let seed = 7; const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const band = (cells: number): ((x: number) => number) => { const v = Array.from({ length: cells }, rnd); return (x) => { const p = x * cells; const i = Math.floor(p); const t = p - i; const s = t * t * (3 - 2 * t); return v[i % cells]! * (1 - s) + v[(i + 1) % cells]! * s; }; };
  const [a, b, c, e] = [band(16), band(60), band(190), band(9)];
  for (let i = 0; i < W; i++) { const x = i / W; d.set([255 * (0.30 * a!(x) + 0.42 * b!(x) + 0.28 * c!(x)), 255 * e!(x), 0, 255], i * 4); }
  const t = new DataTexture(d, W, 1); t.wrapS = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

function auroraMaterial(beams: DataTexture): ShaderMaterial {
  return new ShaderMaterial({
    name: 'polarlicht', uniforms: { uTime: shared.uTime, uRays: { value: beams } }, side: DoubleSide, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime; attribute vec4 aLook; attribute float aEnd; varying vec3 vAt; varying float vBright;
      void main() {
        float x = position.x; float t = uTime * 0.05 + aLook.z;
        // Falten: lange Wellen wandern langsam, kurze schneller. Der untere Saum liegt überall gleich hoch, wie in Wirklichkeit
        float z = position.z + aLook.x * (sin(x * 0.0071 + t) + 0.34 * sin(x * 0.019 - t * 2.3 + aLook.z) + 0.05 * sin(x * 0.053 + t * 4.1));
        vec3 d = vec3(x, 62.0 + position.y * aLook.w, z); float far = length(d.xz);
        // Wo sich der Vorhang vom Betrachter wegdreht, läuft er weich aus, statt an der Falte abzureißen
        vec2 along = normalize(vec2(1.0, aLook.x * (0.0071 * cos(x * 0.0071 + t) + 0.00646 * cos(x * 0.019 - t * 2.3 + aLook.z) + 0.00265 * cos(x * 0.053 + t * 4.1)))); float turned = abs(along.x * d.z - along.y * d.x) / far; d = normalize(d);
        vAt = vec3(x * 0.0016 + aLook.z, position.y, x * 0.0007 - uTime * 0.006 + aLook.z);
        vBright = aLook.y * (1.0 - smoothstep(0.62, 1.0, aEnd)) * (1.0 - smoothstep(420.0, 760.0, far)) * smoothstep(0.08, 0.72, turned * turned);
        ${AT_SKY}
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uRays; uniform float uTime; varying vec3 vAt; varying float vBright;
      void main() {
        float up = vAt.y; float r = texture2D(uRays, vec2(vAt.x + uTime * 0.0035, 0.5)).r; float wide = texture2D(uRays, vec2(vAt.z, 0.5)).g;
        float ray = smoothstep(0.18, 0.85, r); float reach = mix(3.0, 1.15, ray); // helle Strahlen reichen höher
        float body = smoothstep(0.0, 0.05, up) * exp(-up * reach * 2.1) * (1.0 - smoothstep(0.75, 1.0, up));
        float k = vBright * smoothstep(0.22, 0.72, wide) * body * (0.30 + 1.15 * ray);
        vec3 c = mix(vec3(0.10, 1.00, 0.42), vec3(0.08, 0.55, 0.62), smoothstep(0.10, 0.40, up)); c = mix(c, vec3(0.46, 0.16, 0.80), smoothstep(0.30, 0.75, up));
        gl_FragColor = vec4(c * k * 0.88, 1.0);
      }`,
  });
}

/** Polarlicht in Richtung d, für Spiegelungen: dieselben Vorhänge wie am Himmel, ohne ihre kleinen Falten. */
export const AURORA = /* glsl */ `
  uniform float uTime; uniform sampler2D uRays;
  vec3 curtain(vec3 d, float place, float sway, float bright, float shift, float high) {
    float t = uTime * 0.05 + shift; float k = place / d.z; if (k <= 0.0) return vec3(0.0);
    float z = place + 0.7 * sway * sin(d.x * k * 0.0071 + t); k = max(z / d.z, 0.0); float x = d.x * k;
    float up = (d.y * k - 62.0) / high; float ray = smoothstep(0.18, 0.85, textureLod(uRays, vec2(x * 0.0016 + shift + uTime * 0.0035, 0.5), 1.0).r); float wide = textureLod(uRays, vec2(x * 0.0007 - uTime * 0.006 + shift, 0.5), 0.0).g;
    float body = smoothstep(-0.10, 0.12, up) * exp(-max(up, 0.0) * 3.0) * smoothstep(1.0, 0.7, up) * (1.0 - smoothstep(420.0, 760.0, length(vec2(x, z)))) * smoothstep(0.02, 0.26, d.z * d.z / dot(d.xz, d.xz)) * 1.2;
    return mix(vec3(0.10, 1.00, 0.42), vec3(0.20, 0.36, 0.72), smoothstep(0.10, 0.65, up)) * bright * smoothstep(0.22, 0.72, wide) * body * (0.30 + 1.15 * ray);
  }
  vec3 aurora(vec3 d) { return ${CURTAINS.map(([z, , sway, bright, shift, high]) => `curtain(d, ${[z, sway, bright, shift, high].map((x) => x.toFixed(2)).join(', ')})`).join(' + ')}; }`;
