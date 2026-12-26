import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, DataTexture, DoubleSide, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, RepeatWrapping, ShaderMaterial, SphereGeometry } from 'three';
import { FOG_VERTEX, shared } from '../../../render/shading';
import type { Progress } from '../../../render/contracts';
import { LAPS } from '../../../sim/race';
import { CLEAR, MOON } from './air';

/** Vorhänge des Polarlichts über dem Norden: Ort z, Länge, Ausschlag der Falten, Helligkeit, Versatz und Höhe. */
const CURTAINS = [[-210, 900, 60, 1.00, 0.0, 150], [-420, 1300, 90, 0.75, 2.1, 230], [-60, 620, 38, 0.55, 4.4, 130], [300, 1100, 80, 0.70, 1.2, 190]] as const;
const ALONG = 150;
/** Stand des Polarlichts, am Himmel, in jeder Spiegelung und als Schein auf dem Schnee: 0 ruhig, 1 ganz entfaltet. */
export interface Glow { value: number }
/** So viele Sekunden braucht es dafür, sobald der Führende in die letzte Runde geht. */
const RISE = 8;
export function swell({ stage, since }: Pick<Progress, 'stage' | 'since'>): number { const t = stage < LAPS - 1 ? 0 : Math.min(1, since / RISE); return t * t * (3 - 2 * t); }
/** Was sich beim Entfalten ändert. Himmel und Spiegelung rechnen damit gleich. */
const UNFOLD = /* glsl */ `
  float tall() { return 1.0 + 0.45 * uGlow; } // der Vorhang wächst in die Höhe
  float full(float wide) { return smoothstep(0.22 - 0.15 * uGlow, 0.72 - 0.13 * uGlow, wide); } // seine Lücken schließen sich
  float hue(float up) { return up * (1.0 + 0.30 * uGlow); } // die Farben wachsen nicht ganz mit, sonst stünde das Violett über dem Bild`;
const num = (x: number): string => x.toFixed(6);
/** Am Himmel fest: Die Richtung zählt, nicht der Ort. Liegt hinter allem. */
const AT_SKY = 'vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * d * 100.0, 1.0); gl_Position = p.xyww;';

/** Himmel der Polarnacht: Mond mit Ring und zwei Nebenmonden, Sterne und Polarlicht. */
export function skyDome(beams: DataTexture, glow: Glow): Group {
  const root = new Group(); root.name = 'himmel'; const dome = new Mesh(new SphereGeometry(1, 48, 48), domeMaterial(glow)); dome.renderOrder = 4;
  const light = new Mesh(curtains(), auroraMaterial(beams, glow)); light.name = 'polarlicht'; light.renderOrder = 5;
  for (const m of [dome, light]) { m.frustumCulled = false; root.add(m); } return root;
}

function domeMaterial(glow: Glow): ShaderMaterial {
  return new ShaderMaterial({
    name: 'himmel', uniforms: { uAir: shared.uAir, uGlow: glow }, side: BackSide, depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uGlow; varying vec3 vCol; varying vec3 vDir;
      ${FOG_VERTEX}
      void main() { vec3 d = normalize(position); vDir = d; vFog = vec4(0.0); vCol = fogColor(cameraPosition + d * ${CLEAR.end.toFixed(1)});
        // Entfaltet schimmert auch der Himmel zwischen den Vorhängen, vor allem im Norden
        vCol += uGlow * mix(vec3(0.002, 0.026, 0.019), vec3(0.012, 0.007, 0.024), smoothstep(0.15, 0.80, d.y)) * smoothstep(-0.05, 0.22, d.y) * (0.5 - 0.5 * d.z); ${AT_SKY} }`,
    fragmentShader: /* glsl */ `
      varying vec3 vCol; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir); float s = max(dot(d, vec3(${[MOON.x, MOON.y, MOON.z].map(num).join(', ')})), 0.0); float a = acos(min(s, 1.0));
        float off = a - 0.384; float q0 = off * (off < 0.0 ? 30.0 : 24.0); float ring = exp(-q0 * q0); vec3 halo = mix(vec3(0.0250, 0.0245, 0.0275), vec3(0.0170, 0.0225, 0.0300), smoothstep(-0.035, 0.020, off)); // bei 22 Grad, zu beiden Seiten weich
        // Der Hof um den Mond ist innen heller als außen, sonst sähe der Ring aus wie der Rand einer dunklen Blase
        // Nebenmonde: links und rechts auf der Höhe des Monds, zu ihm hin rötlich, nach außen mit kurzem Schweif. Sie sitzen als sanfte Verdickungen im Ring
        float level = (d.y - ${num(MOON.y)}) * 19.0; float away = off - 0.012; float dogs = exp(-level * level); ring *= 1.0 + 0.6 * exp(-level * level * 0.12); dogs *= (away < 0.0 ? exp(-away * away * 800.0) : exp(-away * away * 420.0 - away * 9.0)); vec3 dog = mix(vec3(0.112, 0.096, 0.092), vec3(0.082, 0.098, 0.120), smoothstep(-0.040, 0.030, away));
        float s2 = s * s; float s4 = s2 * s2; float s8 = s4 * s4; float s32 = s8 * s8; s32 *= s32;
        vec3 c = vCol + vec3(0.10, 0.13, 0.18) * s32 * s8 + vec3(0.024, 0.034, 0.050) * s8 * s2 + halo * ring + dog * dogs + vec3(3.2, 3.5, 3.9) * smoothstep(0.99955, 0.99972, s);
        // Sterne: je Feld höchstens einer, zum Horizont hin verschluckt sie die Luft
        vec3 q = d * 90.0; vec3 cell = floor(q); vec3 h = fract(sin(vec3(dot(cell, vec3(127.1, 311.7, 74.7)), dot(cell, vec3(269.5, 183.3, 246.1)), dot(cell, vec3(113.5, 271.9, 124.6)))) * 43758.5453);
        vec3 o = q - cell - 0.25 - 0.5 * h; float star = step(0.90, h.x) * smoothstep(0.012, 0.0, dot(o, o)) * (0.25 + h.y * h.y); c += vec3(0.62, 0.72, 0.85) * star * smoothstep(0.10, 0.45, d.y);
        // Das Ziel hat nur 5 bis 6 Bit je Farbe: ein Hauch Streuung verhindert Stufen im Verlauf
        float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); gl_FragColor = vec4(c * (0.985 + 0.03 * j) + (j - 0.5) * 0.0012, 1.0);
      }`,
  });
}

function curtains(): BufferGeometry {
  const n = CURTAINS.length * (ALONG + 1) * 2; const at = new Float32Array(n * 3); const look = new Float32Array(n * 4); const end = new Float32Array(n); const idx: number[] = []; let q = 0;
  for (const [z, long, sway, bright, shift, high] of CURTAINS) {
    const from = q; for (let i = 0; i <= ALONG; i++) for (const up of [0, 1]) { at.set([(i / ALONG - 0.5) * long, up, z], q * 3); look.set([sway, bright, shift, high], q * 4); end[q] = long * 0.47; q++; }
    for (let i = 0; i < ALONG; i++) { const a = from + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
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

function auroraMaterial(beams: DataTexture, glow: Glow): ShaderMaterial {
  return new ShaderMaterial({
    name: 'polarlicht', uniforms: { uTime: shared.uTime, uRays: { value: beams }, uGlow: glow }, side: DoubleSide, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime; uniform float uGlow; ${UNFOLD}
      attribute vec4 aLook; attribute float aEnd; varying vec3 vAt; varying float vBright; varying float vFold; // aEnd: So weit nach links und rechts ist der Vorhang zu sehen
      /** Falten: lange Wellen wandern langsam, kurze schneller. */
      float place(float x, float t) { return position.z + aLook.x * (sin(x * 0.0071 + t) + 0.34 * sin(x * 0.019 - t * 2.3 + aLook.z) + 0.05 * sin(x * 0.053 + t * 4.1)); }
      vec2 look(float x, float t) { x = clamp(x, -aEnd, aEnd); return normalize(vec2(x, place(x, t))); }
      void main() {
        float x = position.x; float t = uTime * 0.05 + aLook.z;
        // Der untere Saum liegt überall gleich hoch, wie in Wirklichkeit. Entfaltet wächst der Vorhang darüber in die Höhe
        vec3 d = vec3(x, 62.0 + position.y * aLook.w * tall(), place(x, t)); float far = length(d.xz); vec2 here = d.xz / far;
        // Wie weit ist es am Himmel bis zur nächsten Falte oder zum Ende? Dafür zählt der größte Winkel, den der Vorhang nach links und nach rechts noch erreicht.
        // Dorthin läuft er aus, gemessen im Winkel: Wo er schräg wegläuft, wären auch viele Meter nur ein paar Bildpunkte
        float turn = place(x + 1.0, t) - place(x - 1.0, t); float way = sign(here.x * turn - here.y * 2.0); vec2 open = vec2(0.0);
        for (float k = 20.0; k < 340.0; k = k * 1.5 + 18.0) {
          vec2 a = look(x - k, t); vec2 b = look(x + k, t);
          open = max(open, way * vec2(a.x * here.y - a.y * here.x, here.x * b.y - here.y * b.x));
        }
        // Kleine Falten überspringt das. An ihnen steht der Vorhang längs zum Blick, dort wird er zusätzlich dunkel
        float skew = abs(here.x * turn - here.y * 2.0) / length(vec2(2.0, turn)); vFold = smoothstep(0.0, 0.32, min(open.x, open.y)) * smoothstep(0.0, 0.60, skew);
        vAt = vec3(x * 0.0016 + aLook.z, position.y, x * 0.0007 - uTime * 0.006 + aLook.z);
        vBright = aLook.y * step(abs(x), aEnd) * (1.0 - smoothstep(560.0, 820.0, far));
        ${AT_SKY}
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uRays; uniform float uTime; uniform float uGlow; ${UNFOLD}
      varying vec3 vAt; varying float vBright; varying float vFold;
      void main() {
        // Zur Falte hin drängen sich die Strahlen. Gröber abgetastet verschwimmen sie dort, statt zu harten Linien zu werden
        float blur = 5.0 * (1.0 - vFold) * (1.0 - vFold); float up = vAt.y; float r = texture2D(uRays, vec2(vAt.x + uTime * 0.0035, 0.5), blur).r; float wide = texture2D(uRays, vec2(vAt.z, 0.5), blur).g;
        float ray = smoothstep(0.18, 0.85, r); float reach = mix(3.0, 1.15, ray) * mix(2.4, 1.0, vFold) * (1.0 - 0.36 * uGlow); // helle Strahlen reichen höher
        float live = vFold * mix(vFold, 1.0, 0.7 * ray); // zum Rand hin werden die schwachen Strahlen zuerst dunkel
        // Entfaltet enden sie oben ungleich hoch, sonst sähe man die Kante des Vorhangs
        float body = smoothstep(0.0, 0.05, up) * exp(-up * reach * 2.1) * (1.0 - smoothstep(0.75 - 0.25 * uGlow, 1.0, up * (1.0 + 0.40 * uGlow * (1.0 - ray))));
        float k = vBright * full(wide) * body * live * (0.30 + 1.15 * ray) * (0.78 + 0.22 * uGlow * smoothstep(0.12, 0.45, up)); // entfaltet schließt es seine Lücken und reicht höher. Heller wird nur die Krone, sonst überstrahlte es, wo Vorhänge hintereinander hängen
        vec3 c = mix(vec3(0.10, 1.00, 0.42), vec3(0.08, 0.55, 0.62), smoothstep(0.10, 0.40, hue(up))); c = mix(c, vec3(0.46, 0.16, 0.80), smoothstep(0.30, 0.75, hue(up)));
        gl_FragColor = vec4(c * k, 1.0);
      }`,
  });
}

/** Polarlicht in Richtung d, für Spiegelungen: dieselben Vorhänge wie am Himmel, ohne ihre kleinen Falten. Gehört hinter `MOONSHINE`. */
export const AURORA = /* glsl */ `
  uniform float uTime; uniform sampler2D uRays; ${UNFOLD}
  vec3 curtain(vec3 d, float place, float sway, float bright, float shift, float high) {
    if (place * d.z <= 0.0 || d.z * d.z < 0.02 * dot(d.xz, d.xz)) return vec3(0.0); // dahinter, oder längs am Vorhang vorbei
    float t = uTime * 0.05 + shift; float k = place / d.z;
    float z = place + 0.7 * sway * sin(d.x * k * 0.0071 + t); k = max(z / d.z, 0.0); float x = d.x * k;
    float up = (d.y * k - 62.0) / (high * tall()); float ray = smoothstep(0.18, 0.85, textureLod(uRays, vec2(x * 0.0016 + shift + uTime * 0.0035, 0.5), 1.0).r); float wide = textureLod(uRays, vec2(x * 0.0007 - uTime * 0.006 + shift, 0.5), 0.0).g;
    float body = smoothstep(-0.10, 0.12, up) * exp(-max(up, 0.0) * 3.0 * (1.0 - 0.34 * uGlow)) * smoothstep(1.0, 0.7 - 0.2 * uGlow, up) * (1.0 - smoothstep(420.0, 760.0, length(vec2(x, z)))) * smoothstep(0.02, 0.26, d.z * d.z / dot(d.xz, d.xz)) * 1.2;
    return mix(vec3(0.10, 1.00, 0.42), vec3(0.20 + 0.16 * uGlow, 0.36 - 0.12 * uGlow, 0.72), smoothstep(0.10, 0.65, hue(up))) * bright * full(wide) * body * (0.30 + 1.15 * ray);
  }
  vec3 aurora(vec3 d) { return (1.0 + 0.2 * uGlow) * (${CURTAINS.map(([z, , sway, bright, shift, high]) => `curtain(d, ${[z, sway, bright, shift, high].map((x) => x.toFixed(2)).join(', ')})`).join(' + ')}); }`;
