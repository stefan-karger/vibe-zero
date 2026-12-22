import {
  AdditiveBlending, BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Group, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, RepeatWrapping, ShaderMaterial, SRGBColorSpace,
  type Texture,
} from 'three';
import { createFrame, createSurfacePoint, type Track, type Zone } from '../track/track';

const RING = 4;
const TILE = 48;
const LANES = 14;
/** Seefahrt: Backbord rot, Steuerbord grün. Hilft in der Rolle bei der Orientierung. */
export const PORT = 0xff5a3c;
export const STARBOARD = 0x2fe0b0;

interface Span { from: number; to: number }

/** Bereiche einer Zonenart als zusammenhängende Abschnitte, der Rest als Gegenstück. */
function outside(track: Track, zones: readonly Zone[]): Span[] {
  const cuts = [...zones].sort((a, b) => a.s0 - b.s0);
  if (cuts.length === 0) return [{ from: 0, to: track.length }];
  return cuts.map((z, i) => {
    const next = cuts[(i + 1) % cuts.length]!;
    return { from: z.s1, to: next.s0 + (i === cuts.length - 1 ? track.length : 0) };
  });
}

/** Zieht ein Querschnittsprofil entlang eines Streckenabschnitts. */
function sweep(
  track: Track, span: Span,
  profile: (half: number) => readonly { u: number; h: number; v: number }[],
  step = RING,
): BufferGeometry {
  const len = span.to - span.from;
  const rings = Math.max(2, Math.ceil(len / step) + 1);
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const f = createFrame();
  const sp = createSurfacePoint();
  const tile = track.length / Math.round(track.length / TILE);
  let cols = 0;
  for (let i = 0; i < rings; i++) {
    const s = span.from + (len * i) / (rings - 1);
    track.frameAt(s, f);
    const pts = profile(f.width / 2);
    cols = pts.length;
    for (const p of pts) {
      track.surface(f, p.u, p.h, sp);
      pos.push(sp.pos.x, sp.pos.y, sp.pos.z);
      uv.push(p.v, s / tile);
    }
  }
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const t = new CanvasTexture(canvas);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

function roadMaterial(): MeshStandardMaterial {
  const W = 1024;
  const H = 1024;
  const map = canvasTexture(W, H, (c) => {
    c.fillStyle = '#2c3f47';
    c.fillRect(0, 0, W, H);
    // Versetzte Platten
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 8; col++) {
        const shade = 58 + ((row * 5 + col * 3) % 7) * 4;
        c.fillStyle = `rgb(${shade - 6},${shade + 18},${shade + 27})`;
        c.fillRect(col * 128 + 2, row * 256 + (col % 2) * 128 + 2, 124, 252);
        c.fillRect(col * 128 + 2, row * 256 + (col % 2) * 128 + 2 - H, 124, 252);
      }
    }
    // Salzränder an den Kanten
    for (const x of [0, W - 58]) {
      c.fillStyle = '#cfc8ba';
      c.fillRect(x, 0, 58, H);
      c.fillStyle = '#25343b';
      for (let y = 0; y < H; y += 256) c.fillRect(x, y, 58, 128);
    }
    c.fillStyle = 'rgba(207,200,186,0.55)';
    c.fillRect(W / 2 - 4, 0, 8, H * 0.5);
    c.fillStyle = 'rgba(207,200,186,0.28)';
    c.fillRect(W * 0.27, 0, 5, H);
    c.fillRect(W * 0.73, 0, 5, H);
  });
  const emissive = canvasTexture(W, H, (c) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#ff5a3c';
    c.fillRect(70, 0, 9, H * 0.62);
    c.fillStyle = '#2fe0b0';
    c.fillRect(W - 79, 0, 9, H * 0.62);
    c.fillStyle = '#7fb8b0';
    c.fillRect(W / 2 - 3, 0, 6, H * 0.5);
  });
  return new MeshStandardMaterial({
    map, emissiveMap: emissive, emissive: 0xffffff, emissiveIntensity: 1.25,
    roughness: 0.42, metalness: 0.35, side: DoubleSide,
  });
}

function hazardMaterial(): MeshBasicMaterial {
  const map = canvasTexture(128, 512, (c) => {
    c.fillStyle = '#141a1d';
    c.fillRect(0, 0, 128, 512);
    c.fillStyle = '#ffb35c';
    for (let y = -128; y < 640; y += 128) {
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(128, y + 64);
      c.lineTo(128, y + 128);
      c.lineTo(0, y + 64);
      c.fill();
    }
  });
  return new MeshBasicMaterial({ map, side: DoubleSide });
}

const ZONE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying float vDist;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDist = -mv.z;
    gl_Position = projectionMatrix * mv;
  }`;

function zoneMaterial(kind: 'dash' | 'recharge', length: number): ShaderMaterial {
  const pattern = kind === 'dash'
    ? /* glsl */ `
      float y = vUv.y * uLength / 9.0 - uTime * 3.0;
      float chevron = fract(y + abs(vUv.x - 0.5) * 1.3);
      float a = smoothstep(0.0, 0.08, chevron) * smoothstep(0.58, 0.5, chevron);
      vec3 col = mix(vec3(1.0, 0.36, 0.16), vec3(1.0, 0.78, 0.4), chevron);
      col *= 0.35 + a * 1.9;
      float alpha = 0.55 + 0.45 * a;`
    : /* glsl */ `
      float y = vUv.y * uLength / 22.0 - uTime * 1.6;
      float wave = 0.5 + 0.5 * sin(6.2831 * (y + 0.12 * sin(vUv.x * 9.0)));
      float cell = smoothstep(0.42, 0.5, abs(fract(vUv.x * 4.0) - 0.5));
      vec3 col = mix(vec3(0.08, 0.5, 0.42), vec3(0.62, 1.0, 0.86), wave * wave);
      col *= 0.45 + 0.75 * wave * wave + cell * 0.3;
      float alpha = 0.6;`;
  return new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uLength: { value: length } },
    vertexShader: ZONE_VERTEX,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uLength;
      varying vec2 vUv;
      varying float vDist;
      void main() {
        ${pattern}
        float edge = smoothstep(0.0, 0.03, vUv.x) * smoothstep(1.0, 0.97, vUv.x);
        float fade = exp(-vDist * 0.0007);
        gl_FragColor = vec4(col * edge * alpha * fade, 1.0);
        #include <colorspace_fragment>
      }`,
    blending: AdditiveBlending, transparent: true, depthWrite: false, side: DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
}

function startGate(track: Track): Group {
  const group = new Group();
  const f = track.frameAt(0);
  const half = f.width / 2 + 3;
  const shape: [number, number][] = [];
  for (let i = 0; i <= 28; i++) {
    const a = Math.PI * (i / 28);
    shape.push([Math.cos(a) * half, Math.pow(Math.sin(a), 0.6) * 19]);
  }
  const make = (depth: number, inner: number, outer: number): BufferGeometry => {
    const pos: number[] = [];
    const idx: number[] = [];
    for (const [x, y] of shape) {
      for (const [k, z] of [[inner, -depth], [outer, -depth], [outer, depth], [inner, depth]] as const) {
        const len = Math.hypot(x, y) || 1;
        pos.push(x + (x / len) * k, y + (y / len) * k, z);
      }
    }
    for (let i = 0; i < shape.length - 1; i++) {
      for (let j = 0; j < 4; j++) {
        const a = i * 4 + j;
        const b = i * 4 + ((j + 1) % 4);
        idx.push(a, b, a + 4, b, b + 4, a + 4);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  group.add(new Mesh(make(2.2, 0, 2.2), new MeshStandardMaterial({ color: 0xcfc6b6, roughness: 0.6, side: DoubleSide })));
  group.add(new Mesh(make(0.35, -0.35, 0.1), new MeshBasicMaterial({ color: 0xffc98a, side: DoubleSide })));
  // Ziellinie
  const line = sweep(track, { from: -5, to: 5 }, (h) => [{ u: -h, h: 0.05, v: 0 }, { u: h, h: 0.05, v: 1 }], 2.5);
  const uv = line.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setY(i, Math.floor(i / 2) / (uv.count / 2 - 1));
  const checker = canvasTexture(1024, 256, (c) => {
    for (let y = 0; y < 4; y++) for (let x = 0; x < 16; x++) {
      c.fillStyle = (x + y) % 2 ? '#141c20' : '#d8d1c3';
      c.fillRect(x * 64, y * 64, 64, 64);
    }
  });
  const lineMesh = new Mesh(line, new MeshStandardMaterial({
    map: checker, roughness: 0.5, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  group.userData.line = lineMesh;
  group.position.copy(f.pos);
  group.up.copy(f.up);
  group.lookAt(f.pos.clone().add(f.tangent));
  return group;
}

export interface TrackVisual {
  object: Group;
  update(time: number): void;
}

export function createTrackVisual(track: Track): TrackVisual {
  const object = new Group();
  const gaps = track.zones.filter((z) => z.kind === 'gap');
  const open = track.zones.filter((z) => z.kind === 'open');
  const animated: ShaderMaterial[] = [];

  const road = roadMaterial();
  const under = new MeshStandardMaterial({ color: 0x2b3438, roughness: 0.85, metalness: 0.1, side: DoubleSide });
  for (const span of outside(track, gaps)) {
    object.add(new Mesh(sweep(track, span, (half) => Array.from({ length: LANES + 1 }, (_, i) => {
      const k = i / LANES;
      return { u: (k * 2 - 1) * half, h: 0, v: k };
    })), road));
    object.add(new Mesh(sweep(track, span, (half) => [
      { u: -half, h: 0, v: 0 }, { u: -half - 0.6, h: -0.9, v: 0.05 },
      // Genug Stützpunkte, sonst schneidet die Unterseite in der Halbröhre als Sehne durch die Fahrbahn
      ...Array.from({ length: 9 }, (_, i) => ({ u: (i / 4 - 1) * 0.8 * half, h: -2.4, v: 0.1 + i * 0.1 })),
      { u: half + 0.6, h: -0.9, v: 0.95 }, { u: half, h: 0, v: 1 },
    ]), under));
  }

  const railBody = new MeshStandardMaterial({ color: 0xd2cabb, roughness: 0.55, metalness: 0.1, side: DoubleSide });
  for (const span of outside(track, open)) {
    for (const side of [-1, 1]) {
      object.add(new Mesh(sweep(track, span, (half) => [
        { u: side * half, h: 0, v: 0 }, { u: side * (half + 0.25), h: 1.15, v: 0.4 },
        { u: side * (half + 0.95), h: 1.3, v: 0.6 }, { u: side * (half + 1.2), h: -0.8, v: 1 },
      ]), railBody));
      object.add(new Mesh(sweep(track, span, (half) => [
        { u: side * (half + 0.24), h: 1.12, v: 0 }, { u: side * (half + 0.42), h: 1.62, v: 0.5 },
        { u: side * (half + 0.86), h: 1.34, v: 1 },
      ]), new MeshBasicMaterial({ color: side < 0 ? PORT : STARBOARD, side: DoubleSide })));
    }
  }

  const hazard = hazardMaterial();
  for (const z of open) {
    for (const gap of gaps) {
      for (const span of [{ from: z.s0, to: gap.s0 }, { from: gap.s1, to: z.s1 }]) {
        for (const side of [-1, 1]) {
          object.add(new Mesh(sweep(track, span, (half) => [
            { u: side * (half - 1.6), h: 0.05, v: 0 }, { u: side * half, h: 0.05, v: 1 },
          ]), hazard));
        }
      }
    }
  }

  for (const z of track.zones) {
    if (z.kind !== 'dash' && z.kind !== 'recharge') continue;
    const g = sweep(track, { from: z.s0, to: z.s1 }, (half) => Array.from({ length: 5 }, (_, i) => {
      const k = i / 4;
      return { u: (z.u0 + (z.u1 - z.u0) * k) * half, h: 0.06, v: k };
    }));
    const uv = g.getAttribute('uv');
    const rings = uv.count / 5;
    for (let i = 0; i < uv.count; i++) uv.setY(i, Math.floor(i / 5) / (rings - 1));
    const m = zoneMaterial(z.kind, z.s1 - z.s0);
    animated.push(m);
    object.add(new Mesh(g, m));
  }

  const gate = startGate(track);
  object.add(gate, gate.userData.line as Mesh);

  return {
    object,
    update(time) {
      for (const m of animated) m.uniforms.uTime!.value = time;
    },
  };
}
