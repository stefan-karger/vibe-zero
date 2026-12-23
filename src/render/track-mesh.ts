import {
  AdditiveBlending, BufferGeometry, Color, CustomBlending, DataTexture, DoubleSide, Float32BufferAttribute, Group, LinearFilter,
  LinearMipmapLinearFilter, Mesh, OneFactor, OneMinusSrcAlphaFactor, RepeatWrapping, RGBAFormat, ShaderMaterial, Sphere, UnsignedByteType, Vector3,
  type PerspectiveCamera,
} from 'three';
import { createFrame, createSurfacePoint, isTube, type SurfacePoint, type Track, type TrackFrame, type Zone } from '../track/track';
import { GLOW_GLSL } from './env/glow';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from './shading';

/** Länge eines Abschnitts, der einzeln ausgeblendet werden kann. */
const CHUNK = 320;
const STEP = 8;
const TILE = 48;
/** Weiter weg ist die Fahrbahn im Dunst verschwunden. */
const FAR = 3200;

/** Leuchtfarben der Strecke: Glasbande und Spurlinien, Lichtleisten am Bandenfuß. */
export const GLASS = 0x39e6e0;
export const AMBER = 0xff8a24;

/**
 * Punkt eines Querschnitts. `tex`: 0 = nur Farbe, 1 bis 1,49 = Fahrbahntextur, je nach Wölbung, 2 = Bandenfuß mit
 * Lichtleisten. Bei der Fahrbahn steht in `color` die Fahrtrichtung.
 */
interface ProfilePoint { u: number; h: number; x: number; color: readonly [number, number, number]; tex: number }

export const linear = (hex: number, gain = 1): [number, number, number] => {
  const c = new Color(hex);
  return [c.r * gain, c.g * gain, c.b * gain];
};
/** Aussehen der Fahrbahn: Farben von Bandenfuß, Unterseite und Kante, das Material und was es an jedem Punkt noch wissen will. */
export interface RoadLook {
  concrete: Rgb; top: Rgb; back: Rgb; under: Rgb; edge: Rgb;
  extra(half: number, spot: SurfacePoint, bow: { lateral: number; normal: number }): Rgb;
  material(track: Track, tile: number): ShaderMaterial;
}
type Rgb = readonly [number, number, number];
/** Nasser Asphalt bei Nacht. Für die Spiegelung zählen halbe Breite und Krümmung quer und senkrecht. */
const NIGHT: RoadLook = {
  concrete: linear(0x6b7080), top: linear(0x8a92a6), back: linear(0x33384a), under: linear(0x12141f), edge: linear(0x3a4056),
  extra: (half, _, bow) => [half, bow.lateral, bow.normal],
  material: (track, tile) => trackMaterial(track, tile),
};
const WARNING = linear(AMBER, 2.4);

class Strip {
  readonly pos: number[] = [];
  readonly nrm: number[] = [];
  readonly uv: number[] = [];
  readonly col: number[] = [];
  /** Drei Werte je Punkt, siehe RoadLook.extra. */
  readonly road: number[] = [];
  private readonly extra: RoadLook['extra'];

  constructor(extra: RoadLook['extra']) { this.extra = extra; }
  readonly idx: number[] = [];

  /** Zieht ein Profil von s0 bis s1. */
  sweep(track: Track, s0: number, s1: number, tile: number, profile: (half: number, frame: TrackFrame) => readonly ProfilePoint[], step = STEP): void {
    const rings = Math.max(2, Math.ceil((s1 - s0) / step) + 1);
    const f = createFrame();
    const sp = createSurfacePoint();
    const first = this.pos.length / 3;
    let cols = 0;
    for (let i = 0; i < rings; i++) {
      const s = s0 + ((s1 - s0) * i) / (rings - 1);
      track.frameAt(s, f);
      const pts = profile(f.width / 2, f);
      const bow = track.curvatureAt(s, 14);
      cols = pts.length;
      for (const p of pts) {
        track.surface(f, p.u, p.h, sp);
        this.pos.push(sp.pos.x, sp.pos.y, sp.pos.z);
        this.nrm.push(sp.normal.x, sp.normal.y, sp.normal.z);
        this.uv.push(p.x, s / tile);
        this.col.push(p.color[0], p.color[1], p.color[2], p.tex);
        this.road.push(...this.extra(f.width / 2, sp, bow));
      }
    }
    for (let i = 0; i < rings - 1; i++) {
      for (let j = 0; j < cols - 1; j++) {
        const a = first + i * cols + j;
        this.idx.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols);
      }
    }
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aCol', new Float32BufferAttribute(this.col, 4));
    g.setAttribute('aRoad', new Float32BufferAttribute(this.road, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** Fahrbahntextur: rgb = Farbe, a = Leuchtkraft. Eine einzige Textur, ein Zugriff pro Pixel. */
export function roadTexture(): DataTexture {
  const W = 512;
  const H = 1024;
  const layer = (draw: (c: CanvasRenderingContext2D) => void): Uint8ClampedArray => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const c = canvas.getContext('2d', { willReadFrequently: true })!;
    draw(c);
    return c.getImageData(0, 0, W, H).data;
  };
  let seed = 73;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // Leuchtelemente: [x, y, Breite, Höhe, Farbe, Kraft]
  const lights: [number, number, number, number, string, number][] = [
    [W * 0.3 - 4, 0, 7, H, '#4fe6ff', 1], [W * 0.7 - 3, 0, 7, H, '#4fe6ff', 1],
    [W / 2 - 2, 0, 4, H * 0.2, '#cfe4ff', 0.4], [W / 2 - 2, H / 2, 4, H * 0.2, '#cfe4ff', 0.4],
    [12, 0, 3, H, '#ff9a34', 0.35], [W - 15, 0, 3, H, '#ff9a34', 0.35],
  ];
  const color = layer((c) => {
    c.fillStyle = '#343741';
    c.fillRect(0, 0, W, H);
    // Zeichnet über die Naht hinweg, damit die Kachel nahtlos bleibt
    const wrapped = (y: number, h: number, draw: (y: number) => void) => {
      draw(y);
      if (y + h > H) draw(y - H);
    };
    // Dunkle Stellen sind feucht und spiegeln stärker. Ineinander gelegte Schichten lassen ihren Rand weich auslaufen,
    // eine harte Kante sähe in der Spiegelung wie ein aufgeklebtes Rechteck aus
    const layers = 10;
    for (let i = 0; i < 26; i++) {
      const w = 75 + rnd() * 165;
      const h = 190 + rnd() * 400;
      const x = rnd() * W - w / 2;
      const [tone, alpha] = ([['18 20 30', 0.5], ['74 78 92', 0.28], ['26 28 40', 0.45]] as const)[i % 3]!;
      c.fillStyle = `rgb(${tone} / ${1 - (1 - alpha) ** (1 / layers)})`;
      wrapped(rnd() * H, h, (y) => {
        for (let k = 0; k < layers; k++) {
          const size = 0.5 * (1 - (0.75 * k) / layers);
          c.beginPath();
          c.ellipse(x + w / 2, y + h / 2, w * size, h * size, 0, 0, Math.PI * 2);
          c.fill();
        }
      });
    }
    // Abrieb in Fahrtrichtung
    for (let i = 0; i < 900; i++) {
      const h = 40 + rnd() * 260;
      const x = rnd() * W;
      const w = 1 + rnd() * 2.5;
      const [tone, alpha] = rnd() < 0.55 ? ['12 13 20', 0.2] : ['150 156 176', 0.09];
      wrapped(rnd() * H, h, (y) => {
        const fade = c.createLinearGradient(0, y, 0, y + h);
        fade.addColorStop(0, `rgb(${tone} / 0)`);
        fade.addColorStop(0.4, `rgb(${tone} / ${alpha})`);
        fade.addColorStop(0.6, `rgb(${tone} / ${alpha})`);
        fade.addColorStop(1, `rgb(${tone} / 0)`);
        c.fillStyle = fade;
        c.fillRect(x, y, w, h);
      });
    }
    // Verblasste Farbflächen quer zur Fahrt
    for (const [x, y, w, h, a] of [[176, 90, 92, 150, 0.12], [262, 610, 80, 120, 0.09], [392, 380, 96, 190, 0.1], [28, 700, 88, 170, 0.09]] as const) {
      c.fillStyle = `rgb(206 214 232 / ${a})`;
      c.beginPath();
      c.moveTo(x, y); c.lineTo(x + w, y + h * 0.35); c.lineTo(x + w, y + h); c.lineTo(x, y + h * 0.65);
      c.fill();
    }
    // Dehnungsfugen
    c.fillStyle = 'rgb(8 9 15 / 0.75)';
    for (let y = 0; y < H; y += 256) c.fillRect(0, y, W, 5);
    for (const x of [0.16, 0.5, 0.84]) c.fillRect(W * x - 1, 0, 2, H);
    // Fahrbahnmarkierung neben den Leuchtlinien
    c.fillStyle = 'rgb(168 176 196 / 0.6)';
    for (const x of [0.3 * W - 17, 0.7 * W + 12]) c.fillRect(x, 0, 5, H);
    for (const [x, y, w, h, fill] of lights) {
      c.fillStyle = fill;
      c.fillRect(x - 1, y, w + 2, h);
    }
  });
  const glow = layer((c) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, W, H);
    for (const [x, y, w, h, , power] of lights) {
      c.fillStyle = `rgb(${power * 255},0,0)`;
      c.fillRect(x, y, w, h);
    }
  });
  const data = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    for (let k = 0; k < 3; k++) data[i * 4 + k] = Math.pow(color[i * 4 + k]! / 255, 1.1) * 255; // Wurzelkodiert, der Shader quadriert
    data[i * 4 + 3] = glow[i * 4]!;
  }
  const t = new DataTexture(data, W, H, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Lichtleisten am Bandenfuß: Wiederholungen je Kachel und Anteil, der leuchtet. */
const BARS = 4;

/** Leuchtbögen der Halbröhre: Beginn und Abstand in Metern. Sie spiegeln sich in der gewölbten Fahrbahn. */
const ARCHES = { from: 57.9, every: 43 } as const;

function trackMaterial(track: Track, tile: number): ShaderMaterial {
  return new ShaderMaterial({
    name: 'fahrbahn',
    side: DoubleSide,
    uniforms: { uAir: shared.uAir, uMap: { value: roadTexture() }, uGlow: shared.uGlow, uFar: shared.uFar, uLap: { value: 1 / track.length } },
    vertexShader: /* glsl */ `
      ${FOG_VERTEX}
      attribute vec4 aCol; attribute vec3 aRoad;
      varying vec2 vUv; varying vec4 vCol; varying vec3 vN; varying vec3 vView; varying vec3 vSky; varying vec3 vRoad;
      void main() {
        vUv = uv; vCol = aCol; vRoad = aRoad; vN = normal; vView = cameraPosition - position;
        vFog = fogAt(position);
        vSky = fogColor(position + normal * 260.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${FOG_FRAGMENT}
      uniform sampler2D uMap;
      varying vec2 vUv; varying vec4 vCol; varying vec3 vN; varying vec3 vView; varying vec3 vSky; varying vec3 vRoad;
      ${GLOW_GLSL}
      const vec3 AMBER = vec3(1.0, 0.30, 0.035);
      const vec3 CYAN = vec3(0.05, 0.75, 0.85);
      void main() {
        vec3 col = vCol.rgb;
        if (vCol.a > 1.5) {
          // Betonfuß der Bande mit Fugen und eingelassenen Lichtleisten
          float along = fract(vUv.y * ${BARS}.0);
          float seam = smoothstep(0.012, 0.0, abs(fract(vUv.y * ${BARS}.0 * 0.5 + 0.41) - 0.5));
          float bar = smoothstep(0.08, 0.1, along) * smoothstep(0.62, 0.6, along);
          float slot = smoothstep(0.30, 0.36, vUv.x) * smoothstep(0.76, 0.70, vUv.x);
          col *= (0.55 + 0.45 * vUv.x) * (1.0 - 0.6 * seam);
          col += AMBER * bar * 0.10 + CYAN * 0.05 * vUv.x;
          col = mix(col, vec3(0.01), slot * smoothstep(0.05, 0.07, along) * smoothstep(0.65, 0.63, along));
          col += vec3(2.9, 0.78, 0.06) * bar * slot;
        } else if (vCol.a > 0.5) {
          vec4 t = texture2D(uMap, vUv);
          float wet = smoothstep(0.23, 0.13, t.g);
          t.rgb *= t.rgb;
          vec3 v = normalize(vView); vec3 n = normalize(vN);
          float face = abs(dot(v, n));
          float graze = 1.0 - face; graze *= graze; graze *= graze;
          float shine = graze * (0.28 + 0.72 * wet);
          // Schein der Lichtleisten und der Glasbanden, auf nassen Stellen länger gezogen
          float l = vUv.x; float r = 1.0 - vUv.x;
          float bars = 0.55 + 0.45 * cos((vUv.y * ${BARS}.0 - 0.35) * 6.2832);
          float near = 1.0 / (1.0 + 420.0 * l * l) + 1.0 / (1.0 + 420.0 * r * r);
          float wide = 1.0 / (1.0 + 60.0 * l * l) + 1.0 / (1.0 + 60.0 * r * r);
          vec3 spill = AMBER * near * bars * 1.5 + CYAN * wide * 0.28;
          col = t.rgb * (vSky * 1.3 + vec3(0.34, 0.37, 0.52) + spill * 2.2);
          // Spiegelung: heller Himmel am Horizont, darin die Lichter, die wirklich an der Strecke stehen
          vec3 h = reflect(-v, n);
          vec3 forth = normalize(vCol.rgb); vec3 ray = vec3(dot(h, forth), dot(h, cross(forth, n)), max(dot(h, n), 0.002));
          float bend = clamp((vCol.a - 1.0) * 2.04, 0.0, 1.0);
          vec3 neon = vec3(0.0); if (bend < 0.99) neon = glowAlong(vUv.y * ${tile.toFixed(4)}, (vUv.x * 2.0 - 1.0) * vRoad.x, ray, vRoad, -dot(vView, forth));
          // Glanzlichter auf nassem Grund wirken kräftiger, als sie gemittelt sind. Oben läuft es weich aus, damit nichts ausbrennt
          neon *= 4.0; neon /= 1.0 + 0.35 * max(neon.r, max(neon.g, neon.b));
          if (bend > 0.01) {
            // Halbröhre: Der gespiegelte Strahl trifft die Röhre der Leuchtbögen ein Stück weiter vorn
            float along = dot(h, normalize(vCol.rgb));
            float ahead = 54.0 * max(dot(h, n), 0.0) * along / max(1.0 - along * along, 0.03);
            float k = (vUv.y * ${tile.toFixed(4)} - ${track.sAtT(ARCHES.from).toFixed(2)} + ahead) / ${ARCHES.every}.0;
            float arch = smoothstep(0.17, 0.03, abs(fract(k + 0.5) - 0.5)) * exp(-abs(ahead) / 160.0);
            vec3 lit = mod(floor(k + 0.5), 2.0) > 0.5 ? vec3(1.25, 0.08, 0.80) : vec3(0.05, 0.62, 0.95);
            neon = mix(neon, lit * arch * 1.3, bend);
          }
          float glint = mix((0.17 + 0.60 * wet) * (0.45 + 0.55 * graze), (0.14 + 0.5 * wet) * shine, bend);
          col += (vSky * 0.75 + spill * 0.5) * shine + neon * glint;
          col += t.rgb * t.a * 3.6;
        }
        gl_FragColor = vec4(applyFog(col, vFog), 1.0);
      }`,
  });
}

/** Glasbande: ein einziges Band pro Seite, Pfosten, Pfeile und Handlauf entstehen im Shader. */
function glassMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    name: 'glasbande',
    uniforms: shared,
    vertexShader: /* glsl */ `
      ${FOG_VERTEX}
      varying vec2 vUv;
      void main() { vUv = uv; vFog = fogAt(position); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      ${FOG_FRAGMENT}
      uniform float uTime; varying vec2 vUv;
      /** Linie der halben Breite w um d = 0. Wird sie schmaler als ein Pixel, verblasst sie, statt zu flimmern. */
      float line(float d, float w, float px) { return smoothstep(w + px, w - px * 0.5, abs(d)) * min(1.0, 2.5 * w / px); }
      void main() {
        float v = vUv.x;
        float px = fwidth(vUv.y);
        float pv = fwidth(v);
        float post = line((fract(vUv.y / 20.0) - 0.5) * 20.0, 0.32, px);
        float arrow = line((fract(vUv.y / 20.0 + abs(v - 0.5) * 0.17) - 0.5) * 20.0 + 6.0, 0.45, px)
          + 0.5 * line((fract(vUv.y / 20.0 + abs(v - 0.5) * 0.17) - 0.5) * 20.0 + 4.2, 0.22, px);
        arrow *= smoothstep(0.14, 0.18, v) * smoothstep(0.80, 0.76, v);
        float rail = smoothstep(0.90 - pv, 0.93, v);
        float foot = line(v - 0.03, 0.025, pv);
        float sweep = fract(vUv.y / 160.0 - uTime * 1.1); sweep *= sweep; sweep *= sweep;
        float lines = 0.5 + 0.5 * sin(v * 56.0);
        vec3 glass = vec3(0.035, 0.62, 0.66) * (0.70 + 0.30 * v + 0.16 * lines * step(pv, 0.05) + 0.8 * sweep);
        vec3 col = glass + vec3(0.22, 1.35, 1.35) * arrow + vec3(0.30, 2.1, 2.05) * rail + vec3(0.1, 0.9, 0.95) * foot;
        float alpha = 0.5;
        col = mix(col, vec3(0.035, 0.045, 0.065), post * (1.0 - rail));
        alpha = mix(alpha, 1.0, max(post, rail * 0.8));
        gl_FragColor = vec4(col * vFog.a + vFog.rgb * alpha, alpha);
      }`,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    transparent: true, depthWrite: false, side: DoubleSide,
  });
}

function zoneMaterial(kind: 'dash' | 'recharge'): ShaderMaterial {
  // uv.x läuft quer von 0 bis 1, uv.y in Metern ab Beginn der Zone
  const body = kind === 'dash'
    ? /* glsl */ `
      float m = abs(vUv.x - 0.5) * 2.0;
      float d = fract(vUv.y / 9.5 + m * 0.62 - uTime * 1.4);
      float arrow = smoothstep(0.02, 0.06, d) * smoothstep(0.60, 0.56, d) * smoothstep(0.90, 0.86, m);
      float frame = smoothstep(0.955, 0.965, m);
      vec2 cell = abs(fract(vec2(vUv.x * 26.0, vUv.y * 2.4)) - 0.5);
      float grid = 0.72 + 0.28 * smoothstep(0.46, 0.38, max(cell.x, cell.y));
      vec3 col = vec3(1.0, 0.60, 0.05) * (0.10 + arrow * 1.55 * grid + frame * 1.8);`
    : /* glsl */ `
      float m = abs(vUv.x - 0.5) * 2.0;
      float w = abs(fract(vUv.y / 26.0 - uTime * 1.5) * 2.0 - 1.0); w *= w;
      float bars = smoothstep(0.30, 0.36, abs(fract(vUv.y / 3.0) - 0.5));
      float frame = smoothstep(0.93, 0.95, m);
      vec3 col = mix(vec3(0.03, 0.42, 0.16), vec3(0.55, 1.25, 0.35), w) * (0.16 + (0.22 + 0.75 * w) * bars * smoothstep(0.84, 0.80, m) + frame * 1.5);`;
  return new ShaderMaterial({
    name: `zone-${kind}`,
    uniforms: shared,
    vertexShader: /* glsl */ `
      ${FOG_VERTEX}
      varying vec2 vUv;
      void main() { vUv = uv; vFog = fogAt(position); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      ${FOG_FRAGMENT}
      uniform float uTime; varying vec2 vUv;
      void main() {
        ${body}
        gl_FragColor = vec4(col * vFog.a, 1.0);
      }`,
    blending: AdditiveBlending, transparent: true, depthWrite: false, side: DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
}

const plain = (): Rgb => [0, 0, 0];

function zoneMesh(track: Track, zones: readonly Zone[], kind: 'dash' | 'recharge'): Mesh {
  const strip = new Strip(plain);
  for (const z of zones) {
    if (z.kind !== kind) continue;
    const from = strip.uv.length;
    strip.sweep(track, z.s0, z.s1, 1, (half) => Array.from({ length: 4 }, (_, i) => ({
      u: (z.u0 + ((z.u1 - z.u0) * i) / 3) * half, h: 0.06, x: i / 3, color: [0, 0, 0] as const, tex: 0,
    })));
    for (let i = from + 1; i < strip.uv.length; i += 2) strip.uv[i]! -= z.s0;
  }
  const mesh = new Mesh(strip.geometry(), zoneMaterial(kind));
  mesh.renderOrder = 5;
  return mesh;
}

/** Höhe der Bande als Anteil. Wo sich die Fahrbahn zur Röhre schließt, läuft sie flach aus, statt dort stumpf zu enden. */
function rim(f: TrackFrame): number {
  return f.curl < 0 ? Math.min(1, (2 * Math.PI + f.curl) / 1.1) : 1;
}

/** Glas über dem Bandenfuß, überall dort, wo die Strecke Banden hat. */
function glassMesh(track: Track, parts: readonly number[]): Mesh {
  const strip = new Strip(plain);
  for (let k = 0; k + 1 < parts.length; k++) {
    const a = parts[k]!;
    const b = parts[k + 1]!;
    if (track.zoneAt('gap', (a + b) / 2) || track.zoneAt('open', (a + b) / 2)) continue;
    for (const side of [-1, 1]) {
      strip.sweep(track, a, b, 1, (half, f) => {
        const k = rim(f);
        return [
          { u: side * (half + 0.8 * k), h: 1.0 * k, x: 0, color: [0, 0, 0] as const, tex: 0 },
          { u: side * (half + 1.05 * k), h: 2.7 * k, x: 1, color: [0, 0, 0] as const, tex: 0 },
        ];
      });
    }
  }
  const mesh = new Mesh(strip.geometry(), glassMaterial());
  mesh.name = 'glasbande';
  mesh.renderOrder = 4;
  return mesh;
}

function split(from: number, to: number, cuts: readonly number[]): number[] {
  return [from, ...cuts.filter((c) => c > from + 0.01 && c < to - 0.01).sort((a, b) => a - b), to];
}

export interface TrackVisual {
  object: Group;
  /** Blendet Abschnitte aus, die im Dunst liegen. */
  update(camera: PerspectiveCamera): void;
}

export function createTrackVisual(track: Track, look: RoadLook = NIGHT): TrackVisual {
  const object = new Group();
  object.name = 'strecke';
  const tile = track.length / Math.round(track.length / TILE);
  const material = look.material(track, tile);
  const cuts = track.zones.filter((z) => z.kind === 'gap' || z.kind === 'open').flatMap((z) => [z.s0, z.s1]);
  const chunks: { mesh: Mesh; sphere: Sphere }[] = [];
  const count = Math.round(track.length / CHUNK);

  for (let c = 0; c < count; c++) {
    const strip = new Strip(look.extra);
    const parts = split((c * track.length) / count, ((c + 1) * track.length) / count, cuts);
    for (let k = 0; k + 1 < parts.length; k++) {
      const a = parts[k]!;
      const b = parts[k + 1]!;
      const mid = (a + b) / 2;
      if (track.zoneAt('gap', mid)) continue;
      const curl = Math.max(...[0, 0.5, 1].map((t) => Math.abs(track.frameAt(a + (b - a) * t).curl)));
      const lanes = curl > 0.05 ? 14 : 4;
      strip.sweep(track, a, b, tile, (half, f) => Array.from({ length: lanes + 1 }, (_, i) => ({
        u: ((i / lanes) * 2 - 1) * half, h: 0, x: i / lanes, color: [f.tangent.x, f.tangent.y, f.tangent.z] as const, tex: 1 + 0.49 * Math.min(1, Math.abs(f.curl) / 1.2),
      })), curl > 0.05 ? STEP / 2 : STEP);
      // Rundherum geschlossen gibt es weder Unterseite noch Rand
      if (isTube(track.frameAt(mid))) continue;
      const bottom = curl > 0.05 ? 8 : 1;
      strip.sweep(track, a, b, tile, (half) => [
        { u: -half - 0.9, h: -0.9, x: 0, color: look.edge, tex: 0 },
        ...Array.from({ length: bottom + 1 }, (_, i) => ({ u: ((i / bottom) * 2 - 1) * 0.8 * half, h: -2.4, x: 0, color: look.under, tex: 0 })),
        { u: half + 0.9, h: -0.9, x: 0, color: look.edge, tex: 0 },
      ]);
      const open = track.zoneAt('open', mid) !== undefined;
      for (const side of [-1, 1]) {
        if (open) {
          // Keine Bande: nur eine flache, hell leuchtende Lippe warnt vor dem Abgrund
          strip.sweep(track, a, b, tile, (half) => [
            { u: side * (half - 1.1), h: 0.05, x: 0, color: WARNING, tex: 0 },
            { u: side * half, h: 0.4, x: 0, color: WARNING, tex: 0 },
            { u: side * (half + 0.25), h: 0.4, x: 0, color: look.edge, tex: 0 },
            { u: side * (half + 0.9), h: -0.9, x: 0, color: look.edge, tex: 0 },
          ]);
          continue;
        }
        strip.sweep(track, a, b, tile, (half, f) => [
          { u: side * half, h: 0, x: 0, color: look.concrete, tex: 2 },
          { u: side * (half + 0.5 * rim(f)), h: 1.0 * rim(f), x: 1, color: look.concrete, tex: 2 },
        ]);
        strip.sweep(track, a, b, tile, (half, f) => [
          { u: side * (half + 0.5 * rim(f)), h: 1.0 * rim(f), x: 0, color: look.top, tex: 0 },
          { u: side * (half + 1.25 * rim(f)), h: 1.0 * rim(f), x: 0, color: look.concrete, tex: 0 },
          { u: side * (half + 0.9 * rim(f)), h: -0.9, x: 0, color: look.back, tex: 0 },
        ]);
      }
    }
    if (!strip.idx.length) continue;
    const mesh = new Mesh(strip.geometry(), material);
    mesh.name = `abschnitt-${c}`;
    object.add(mesh);
    chunks.push({ mesh, sphere: mesh.geometry.boundingSphere! });
  }

  object.add(glassMesh(track, split(0, track.length, cuts)));
  object.add(zoneMesh(track, track.zones, 'dash'), zoneMesh(track, track.zones, 'recharge'));
  object.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  object.updateMatrixWorld(true);
  object.matrixWorldAutoUpdate = false;

  const at = new Vector3();
  return {
    object,
    update(camera) {
      at.copy(camera.position);
      for (const c of chunks) c.mesh.visible = at.distanceTo(c.sphere.center) - c.sphere.radius < FAR;
    },
  };
}
