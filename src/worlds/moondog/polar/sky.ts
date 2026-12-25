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
export function skyDome(): Group {
  const root = new Group(); root.name = 'himmel'; const dome = new Mesh(new SphereGeometry(1, 48, 48), domeMaterial()); dome.renderOrder = 4;
  const light = new Mesh(curtains(), auroraMaterial()); light.name = 'polarlicht'; light.renderOrder = 5;
  for (const m of [dome, light]) { m.frustumCulled = false; root.add(m); } return root;
}

function domeMaterial(): ShaderMaterial {
  // Nebenmonde stehen links und rechts auf gleicher Höhe, knapp außerhalb des Rings
  const flat = Math.hypot(MOON.x, MOON.z); const turn = 0.402 / flat; const dog = (a: number): string => { const c = Math.cos(a); const s = Math.sin(a); return `vec3(${[MOON.x * c - MOON.z * s, MOON.y, MOON.x * s + MOON.z * c].map(num).join(', ')})`; };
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
        float ring = exp(-pow((a - 0.384) * (a < 0.384 ? 60.0 : 22.0), 2.0)); // bei 22 Grad, innen scharf, außen weich
        float dogs = 0.0; vec3 e = d - ${dog(turn)}; dogs += exp(-dot(e, e) * 900.0); e = d - ${dog(-turn)}; dogs += exp(-dot(e, e) * 900.0);
        vec3 c = vCol + vec3(0.10, 0.13, 0.18) * pow(s, 40.0) + vec3(0.050, 0.065, 0.085) * ring + vec3(0.34, 0.42, 0.50) * dogs + vec3(3.2, 3.5, 3.9) * smoothstep(0.99955, 0.99972, s);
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
function rays(): DataTexture {
  const W = 512; const d = new Uint8Array(W * 4); let seed = 7; const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const band = (cells: number): ((x: number) => number) => { const v = Array.from({ length: cells }, rnd); return (x) => { const p = x * cells; const i = Math.floor(p); const t = p - i; const s = t * t * (3 - 2 * t); return v[i % cells]! * (1 - s) + v[(i + 1) % cells]! * s; }; };
  const [a, b, c, e] = [band(16), band(60), band(190), band(9)];
  for (let i = 0; i < W; i++) { const x = i / W; d.set([255 * (0.30 * a!(x) + 0.42 * b!(x) + 0.28 * c!(x)), 255 * e!(x), 0, 255], i * 4); }
  const t = new DataTexture(d, W, 1); t.wrapS = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

function auroraMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    name: 'polarlicht', uniforms: { uTime: shared.uTime, uRays: { value: rays() } }, side: DoubleSide, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime; attribute vec4 aLook; attribute float aEnd; varying vec3 vAt; varying float vBright;
      void main() {
        float x = position.x; float t = uTime * 0.05 + aLook.z;
        // Falten: lange Wellen wandern langsam, kurze schneller. Der untere Saum liegt überall gleich hoch, wie in Wirklichkeit
        float z = position.z + aLook.x * (sin(x * 0.0071 + t) + 0.45 * sin(x * 0.019 - t * 2.3 + aLook.z) + 0.16 * sin(x * 0.053 + t * 4.1));
        vec3 d = vec3(x, 62.0 + position.y * aLook.w, z); float far = length(d.xz);
        // Wo sich der Vorhang vom Betrachter wegdreht, läuft er weich aus, statt an der Falte abzureißen
        vec2 along = normalize(vec2(1.0, aLook.x * (0.0071 * cos(x * 0.0071 + t) + 0.00855 * cos(x * 0.019 - t * 2.3 + aLook.z) + 0.00848 * cos(x * 0.053 + t * 4.1)))); float turned = abs(along.x * d.z - along.y * d.x) / far; d = normalize(d);
        vAt = vec3(x * 0.0016 + aLook.z, position.y, x * 0.0007 - uTime * 0.006 + aLook.z);
        vBright = aLook.y * (1.0 - smoothstep(0.62, 1.0, aEnd)) * (1.0 - smoothstep(420.0, 760.0, far)) * smoothstep(0.02, 0.42, turned);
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
        gl_FragColor = vec4(c * k * 1.25, 1.0);
      }`,
  });
}
