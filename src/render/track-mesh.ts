import {
  AdditiveBlending, BufferGeometry, Color, DataTexture, DoubleSide, Float32BufferAttribute, Group, LinearFilter,
  LinearMipmapLinearFilter, Mesh, RepeatWrapping, RGBAFormat, ShaderMaterial, Sphere, UnsignedByteType, Vector3,
  type PerspectiveCamera,
} from 'three';
import { createFrame, createSurfacePoint, type Track, type Zone } from '../track/track';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from './shading';

/** Länge eines Abschnitts, der einzeln ausgeblendet werden kann. */
const CHUNK = 320;
const STEP = 8;
const TILE = 48;
/** Weiter weg ist die Fahrbahn im Dunst verschwunden. */
const FAR = 3200;

/** Seefahrt: Backbord rot, Steuerbord grün. Hilft in der Rolle bei der Orientierung. */
export const PORT = 0xff4a2c;
export const STARBOARD = 0x1fe8b4;

/** Punkt eines Querschnitts. `tex` = 1 nimmt die Fahrbahntextur, sonst zählt nur die Farbe. */
interface ProfilePoint { u: number; h: number; x: number; color: readonly [number, number, number]; tex: number }

const linear = (hex: number, gain = 1): [number, number, number] => {
  const c = new Color(hex);
  return [c.r * gain, c.g * gain, c.b * gain];
};
const RAIL_BODY = linear(0x3b3f5c);
const RAIL_DARK = linear(0x0b0c18);
const UNDER = linear(0x0d0e1c);
const UNDER_EDGE = linear(0x23264a);

class Strip {
  readonly pos: number[] = [];
  readonly nrm: number[] = [];
  readonly uv: number[] = [];
  readonly col: number[] = [];
  readonly idx: number[] = [];

  /** Zieht ein Profil von s0 bis s1. */
  sweep(track: Track, s0: number, s1: number, tile: number, profile: (half: number) => readonly ProfilePoint[]): void {
    const rings = Math.max(2, Math.ceil((s1 - s0) / STEP) + 1);
    const f = createFrame();
    const sp = createSurfacePoint();
    const first = this.pos.length / 3;
    let cols = 0;
    for (let i = 0; i < rings; i++) {
      const s = s0 + ((s1 - s0) * i) / (rings - 1);
      track.frameAt(s, f);
      const pts = profile(f.width / 2);
      cols = pts.length;
      for (const p of pts) {
        track.surface(f, p.u, p.h, sp);
        this.pos.push(sp.pos.x, sp.pos.y, sp.pos.z);
        this.nrm.push(sp.normal.x, sp.normal.y, sp.normal.z);
        this.uv.push(p.x, s / tile);
        this.col.push(p.color[0], p.color[1], p.color[2], p.tex);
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
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** Fahrbahntextur: rgb = Farbe, a = Leuchtkraft. Eine einzige Textur, ein Zugriff pro Pixel. */
function roadTexture(): DataTexture {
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
  // Leuchtelemente: [x, y, Breite, Höhe, Farbe, Kraft]
  const lights: [number, number, number, number, string, number][] = [
    [30, 0, 6, H * 0.7, '#ff5230', 1], [W - 36, 0, 6, H * 0.7, '#24ecb8', 1],
    [W / 2 - 3, 0, 6, H * 0.36, '#d8ecff', 0.8],
    [W * 0.27, H * 0.5, 3, H * 0.18, '#7a8cff', 0.45], [W * 0.73 - 3, H * 0.5, 3, H * 0.18, '#7a8cff', 0.45],
  ];
  const color = layer((c) => {
    c.fillStyle = '#1b1d30';
    c.fillRect(0, 0, W, H);
    const tones = ['#1d2036', '#20243d', '#191b2d', '#23284a'];
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 4; col++) {
        const skew = col < 2 ? 1 : -1;
        const y = row * 128;
        c.fillStyle = tones[(row * 3 + col * 5) % 4]!;
        for (const wrap of [0, H, -H]) {
          c.beginPath();
          c.moveTo(col * 128 + 2, y + wrap + 2);
          c.lineTo(col * 128 + 126, y + wrap + 2 + skew * 40);
          c.lineTo(col * 128 + 126, y + wrap + 124 + skew * 40);
          c.lineTo(col * 128 + 2, y + wrap + 124);
          c.fill();
        }
      }
    }
    // Randstreifen
    for (const x of [0, W - 24]) {
      for (let y = 0; y < H; y += 128) {
        c.fillStyle = (y / 128) % 2 ? '#c9cee8' : '#262a48';
        c.fillRect(x, y, 24, 128);
      }
    }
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
    for (let k = 0; k < 3; k++) data[i * 4 + k] = Math.pow(color[i * 4 + k]! / 255, 2.2) ** (1 / 2) * 255; // Wurzelkodiert, der Shader quadriert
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

function trackMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    name: 'fahrbahn',
    side: DoubleSide,
    uniforms: { uMap: { value: roadTexture() } },
    vertexShader: /* glsl */ `
      ${FOG_VERTEX}
      attribute vec4 aCol;
      varying vec2 vUv; varying vec4 vCol; varying vec3 vN; varying vec3 vView;
      void main() {
        vUv = uv; vCol = aCol; vN = normal; vView = cameraPosition - position;
        vFog = fogAt(position);
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${FOG_FRAGMENT}
      uniform sampler2D uMap;
      varying vec2 vUv; varying vec4 vCol; varying vec3 vN; varying vec3 vView;
      void main() {
        vec3 col = vCol.rgb;
        if (vCol.a > 0.5) {
          vec4 t = texture2D(uMap, vUv);
          t.rgb *= t.rgb;
          // Lichtschein der Banden, nasser Glanz des Himmels bei flachem Blick
          float l = vUv.x; float r = 1.0 - vUv.x;
          vec3 spill = vec3(1.0, 0.16, 0.06) / (1.0 + 260.0 * l * l) + vec3(0.03, 0.95, 0.55) / (1.0 + 260.0 * r * r);
          float graze = 1.0 - abs(dot(normalize(vView), normalize(vN)));
          graze *= graze; graze *= graze;
          col = t.rgb * (vec3(0.75, 0.72, 1.05) + spill * 5.0) + spill * 0.05;
          col += vec3(0.20, 0.07, 0.34) * graze * graze * (0.55 + 6.0 * t.b);
          col += t.rgb * t.a * 3.4;
        }
        gl_FragColor = vec4(applyFog(col, vFog), 1.0);
      }`,
  });
}

function zoneMaterial(kind: 'dash' | 'recharge'): ShaderMaterial {
  const body = kind === 'dash'
    ? /* glsl */ `
      float c = fract(vUv.y / 9.0 - uTime * 3.0 + abs(vUv.x - 0.5) * 1.3);
      float a = smoothstep(0.0, 0.08, c) * smoothstep(0.58, 0.5, c);
      vec3 col = mix(vec3(1.0, 0.42, 0.04), vec3(1.0, 0.85, 0.3), c) * (0.3 + a * 2.6);`
    : /* glsl */ `
      float w = abs(fract(vUv.y / 22.0 - uTime * 1.6) * 2.0 - 1.0);
      float lane = smoothstep(0.40, 0.5, abs(fract(vUv.x * 4.0) - 0.5));
      vec3 col = mix(vec3(0.02, 0.32, 0.5), vec3(0.45, 1.0, 1.2), w * w) * (0.35 + 0.9 * w * w + lane * 0.7);`;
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
        col *= smoothstep(0.0, 0.03, vUv.x) * smoothstep(1.0, 0.97, vUv.x);
        gl_FragColor = vec4(col * vFog.a, 1.0);
      }`,
    blending: AdditiveBlending, transparent: true, depthWrite: false, side: DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
}

function zoneMesh(track: Track, zones: readonly Zone[], kind: 'dash' | 'recharge'): Mesh {
  const strip = new Strip();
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

function split(from: number, to: number, cuts: readonly number[]): number[] {
  return [from, ...cuts.filter((c) => c > from + 0.01 && c < to - 0.01).sort((a, b) => a - b), to];
}

export interface TrackVisual {
  object: Group;
  /** Blendet Abschnitte aus, die im Dunst liegen. */
  update(camera: PerspectiveCamera): void;
}

export function createTrackVisual(track: Track): TrackVisual {
  const object = new Group();
  object.name = 'strecke';
  const material = trackMaterial();
  const tile = track.length / Math.round(track.length / TILE);
  const port = linear(PORT, 2.1);
  const starboard = linear(STARBOARD, 1.7);
  const cuts = track.zones.filter((z) => z.kind === 'gap' || z.kind === 'open').flatMap((z) => [z.s0, z.s1]);
  const chunks: { mesh: Mesh; sphere: Sphere }[] = [];
  const count = Math.round(track.length / CHUNK);

  for (let c = 0; c < count; c++) {
    const strip = new Strip();
    const parts = split((c * track.length) / count, ((c + 1) * track.length) / count, cuts);
    for (let k = 0; k + 1 < parts.length; k++) {
      const a = parts[k]!;
      const b = parts[k + 1]!;
      const mid = (a + b) / 2;
      if (track.zoneAt('gap', mid)) continue;
      const curl = Math.max(...[0, 0.5, 1].map((t) => Math.abs(track.frameAt(a + (b - a) * t).curl)));
      const lanes = curl > 0.05 ? 14 : 4;
      strip.sweep(track, a, b, tile, (half) => Array.from({ length: lanes + 1 }, (_, i) => ({
        u: ((i / lanes) * 2 - 1) * half, h: 0, x: i / lanes, color: [0, 0, 0] as const, tex: 1,
      })));
      const bottom = curl > 0.05 ? 8 : 1;
      strip.sweep(track, a, b, tile, (half) => [
        { u: -half - 0.6, h: -0.9, x: 0, color: UNDER_EDGE, tex: 0 },
        ...Array.from({ length: bottom + 1 }, (_, i) => ({ u: ((i / bottom) * 2 - 1) * 0.8 * half, h: -2.4, x: 0, color: UNDER, tex: 0 })),
        { u: half + 0.6, h: -0.9, x: 0, color: UNDER_EDGE, tex: 0 },
      ]);
      const open = track.zoneAt('open', mid) !== undefined;
      for (const side of [-1, 1]) {
        const light = side < 0 ? port : starboard;
        if (open) {
          // Keine Bande: nur eine flache Leuchtkante warnt vor dem Abgrund
          strip.sweep(track, a, b, tile, (half) => [
            { u: side * (half - 0.7), h: 0.07, x: 0, color: [2.4, 1.3, 0.1] as const, tex: 0 },
            { u: side * half, h: 0.07, x: 0, color: [2.4, 1.3, 0.1] as const, tex: 0 },
            { u: side * (half + 0.6), h: -0.9, x: 0, color: UNDER_EDGE, tex: 0 },
          ]);
          continue;
        }
        strip.sweep(track, a, b, tile, (half) => [
          { u: side * half, h: 0, x: 0, color: RAIL_DARK, tex: 0 },
          { u: side * (half + 0.25), h: 1.05, x: 0, color: RAIL_BODY, tex: 0 },
        ]);
        strip.sweep(track, a, b, tile, (half) => [
          { u: side * (half + 0.25), h: 1.05, x: 0, color: light, tex: 0 },
          { u: side * (half + 0.5), h: 1.7, x: 0, color: light, tex: 0 },
          { u: side * (half + 0.95), h: 1.45, x: 0, color: light, tex: 0 },
        ]);
        strip.sweep(track, a, b, tile, (half) => [
          { u: side * (half + 0.95), h: 1.45, x: 0, color: RAIL_BODY, tex: 0 },
          { u: side * (half + 0.6), h: -0.9, x: 0, color: UNDER_EDGE, tex: 0 },
        ]);
      }
    }
    if (!strip.idx.length) continue;
    const mesh = new Mesh(strip.geometry(), material);
    mesh.name = `abschnitt-${c}`;
    object.add(mesh);
    chunks.push({ mesh, sphere: mesh.geometry.boundingSphere! });
  }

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
