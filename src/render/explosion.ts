import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CustomBlending, DoubleSide, Group, LineSegments, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial,
  Vector3, ZeroFactor,
} from 'three';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from './shading';

/** Zeiten in Sekunden seit dem Knall. */
export const BLAST = {
  /** Ab hier überdeckt der Blitz den Gleiter, er verschwindet. */
  gone: 0.045,
  /** Danach ist alles verglüht. */
  end: 1.9,
} as const;

const SHARDS = 52;
const EMBERS = 190;

type Paint = readonly (readonly [number, number, number])[];

/**
 * Der Gleiter platzt: Blitz, Glutball, Druckwelle auf der Fahrbahn, Trümmer in Lackfarben, Glut.
 *
 * Alles liegt im Bezugssystem der Unglücksstelle (vorn -Z, oben +Y, Fahrbahn bei -`hover`) und bewegt sich allein im
 * Vertex-Shader. Der Aufrufer schiebt das Objekt mit der auslaufenden Bewegung weiter. Ohne Explosion ist es unsichtbar.
 */
export class Explosion {
  readonly object = new Group();
  /** Sekunden seit dem Knall, negativ = keine Explosion. */
  age = -1;
  private readonly uAge = { value: 0 };
  /** Anderes Flammenbild je Explosion. */
  private readonly uSeed = { value: 0 };
  /** Höhe der Fahrbahn unter der Mitte. */
  private readonly uFloor = { value: 0 };
  private readonly hover: number;

  /** `paint` = Farben der Trümmer, linear. */
  constructor(hover: number, paint: Paint) {
    this.hover = hover;
    const uniforms = { uAge: this.uAge, uSeed: this.uSeed, uFloor: this.uFloor };
    this.object.add(shards(uniforms, paint), glow(uniforms), embers(uniforms));
    for (const o of this.object.children) o.frustumCulled = false;
    this.object.visible = false;
  }

  get active(): boolean {
    return this.age >= 0;
  }

  /** `floor` = Höhe des Bodens unter der Mitte. Liegt er tief, fehlt sein Lichtschein und nichts springt ab. */
  fire(floor = -this.hover): void {
    this.age = 0;
    this.uFloor.value = floor;
    this.uSeed.value = (this.uSeed.value + 3.7) % 40;
  }

  stop(): void {
    this.age = -1;
    this.object.visible = false;
  }

  update(dt: number): void {
    if (this.age < 0) return;
    this.age += dt;
    this.uAge.value = this.age;
    this.object.visible = this.age < BLAST.end;
  }
}

type Uniforms = Record<string, { value: unknown }>;

/** Flug eines Teils: Der Schub läuft sich in der Luft tot, dann fällt es und springt einmal flach von der Fahrbahn ab. */
const FLIGHT = /* glsl */ `
  uniform float uAge; uniform float uFloor;
  vec3 flight(vec3 from, vec3 push, float drag, float t) {
    vec3 p = from + push * (1.0 - exp(-drag * t)) / drag; p.y -= 13.0 * t * t;
    float h = p.y - uFloor - 0.12; if (h < 0.0) p.y = uFloor + 0.12 + min(0.9, -h * 0.22);
    return p;
  }`;

function shards(uniforms: Uniforms, paint: Paint): Mesh {
  let seed = 41;
  const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pos: number[] = []; const nrm: number[] = []; const from: number[] = []; const push: number[] = []; const color: number[] = []; const spin: number[] = [];
  const a = new Vector3(); const b = new Vector3(); const n = new Vector3();
  for (let i = 0; i < SHARDS; i++) {
    // Blechsplitter: dünn, lang und spitz, wenige große, viele kleine
    const size = 0.16 + 0.62 * rnd() ** 3; const thick = 0.010 + 0.014 * rnd(); const slim = 0.28 + 0.4 * rnd();
    const corner = [0, 1, 2].map((k) => { const w = k * 2.09 + (rnd() - 0.5) * 1.3; const r = size * (0.6 + 0.8 * rnd()); return [Math.cos(w) * r, Math.sin(w) * r * slim] as const; });
    const at = (k: number, up: number): Vector3 => new Vector3(corner[k]![0], up * thick, corner[k]![1]);
    const faces: [Vector3, Vector3, Vector3, number][] = [[at(0, 1), at(2, 1), at(1, 1), 0], [at(0, -1), at(1, -1), at(2, -1), 0]];
    for (let k = 0; k < 3; k++) { const m = (k + 1) % 3; faces.push([at(k, 1), at(m, 1), at(m, -1), 1], [at(k, 1), at(m, -1), at(k, -1), 1]); }
    // Start dort, wo das Teil am Gleiter saß: 4,4 m breit, 7 m lang
    const start = new Vector3((rnd() - 0.5) * 3.6, (rnd() - 0.3) * 0.7, (rnd() - 0.5) * 5.6);
    const out = new Vector3(start.x * 6 + (rnd() - 0.5) * 16, 7 + rnd() * 19, start.z * 2.6 + (rnd() - 0.62) * 22);
    const c = paint[i % paint.length]!; const s = [(rnd() - 0.5), (rnd() - 0.5), (rnd() - 0.5), 5 + rnd() * 13];
    for (const [p, q, r, edge] of faces) {
      n.crossVectors(a.subVectors(q, p), b.subVectors(r, p)).normalize();
      for (const v of [p, q, r]) { pos.push(v.x, v.y, v.z); nrm.push(n.x, n.y, n.z); from.push(start.x, start.y, start.z); push.push(out.x, out.y, out.z); color.push(...c, edge); spin.push(...s); }
    }
  }
  const g = new BufferGeometry();
  const set = (name: string, data: number[], size: number): void => { g.setAttribute(name, new BufferAttribute(new Float32Array(data), size)); };
  set('position', pos, 3); set('normal', nrm, 3); set('aFrom', from, 3); set('aPush', push, 3); set('aColor', color, 4); set('aSpin', spin, 4);
  return new Mesh(g, new ShaderMaterial({
    name: 'truemmer', uniforms: { ...uniforms, uAir: shared.uAir }, side: DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec3 aFrom; attribute vec3 aPush; attribute vec4 aColor; attribute vec4 aSpin;
      varying vec3 vN; varying vec4 vC; varying vec3 vP; ${FOG_VERTEX} ${FLIGHT}
      vec3 turn(vec3 v, vec3 k, float w) { float c = cos(w); float s = sin(w); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
      void main() {
        vec3 axis = normalize(aSpin.xyz + vec3(0.001)); float w = aSpin.w * (1.0 - exp(-1.6 * uAge)) * 1.4;
        vec3 at = flight(aFrom, aPush, 2.6, uAge); float size = 1.0 - smoothstep(1.25, 1.8, uAge);
        vec3 p = at + turn(position, axis, w) * size; vP = p; vN = turn(normal, axis, w); vC = aColor;
        vec4 world = modelMatrix * vec4(p, 1.0); vFog = fogAt(world.xyz); gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uAge; varying vec3 vN; varying vec4 vC; varying vec3 vP; ${FOG_FRAGMENT}
      void main() {
        vec3 n = normalize(gl_FrontFacing ? vN : -vN);
        // Himmel von oben, der Glutball aus der Mitte, dazu glühende Bruchkanten, die auskühlen
        float ball = max(dot(n, normalize(-vP + vec3(0.0, 0.4, 0.0))), 0.0) * 5.0 * exp(-3.4 * uAge) / (1.0 + 0.12 * dot(vP, vP));
        vec3 c = vC.rgb * (vec3(0.30, 0.36, 0.52) * (0.55 + 0.45 * n.y) + vec3(1.0, 0.55, 0.22) * ball);
        float hot = exp(-1.5 * uAge); c += vC.a * mix(vec3(0.7, 0.04, 0.01), vec3(3.4, 1.1, 0.16), hot) * hot;
        gl_FragColor = vec4(applyFog(c, vFog), 1.0);
      }`,
  }));
}

/** Leuchtende Flächen in einem Zug: 0 Lichtschein und 1 Druckwelle auf der Fahrbahn, 2 Glutball und 3 Blitz zur Kamera gedreht. */
function glow(uniforms: Uniforms): Mesh {
  const at: number[] = []; const index: number[] = [];
  for (let kind = 0; kind < 4; kind++) {
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) at.push(x, y, kind);
    index.push(...[0, 1, 2, 0, 2, 3].map((k) => kind * 4 + k));
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setIndex(index);
  const mesh = new Mesh(g, new ShaderMaterial({
    // Licht addiert sich (Alpha 0), nur der Glutball deckt auch ab
    name: 'explosion', uniforms, side: DoubleSide, transparent: true, depthWrite: false,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    vertexShader: /* glsl */ `
      uniform float uAge; uniform float uFloor; varying vec2 vUv; varying float vKind; varying float vLow; varying float vDeep;
      void main() {
        vUv = position.xy; vKind = position.z; vLow = 9.0; vec4 p;
        if (vKind < 1.5) {
          float r = vKind < 0.5 ? 30.0 : 4.0 + 40.0 * (1.0 - exp(-3.0 * uAge));
          // In der Luft: kein Lichtschein, die Druckwelle liegt auf Höhe des Gleiters
          bool air = uFloor < -50.0; if (air && vKind < 0.5) r = 0.0;
          p = modelViewMatrix * vec4(vUv.x * r, air ? 0.0 : uFloor + (vKind < 0.5 ? 0.10 : 0.35), vUv.y * r, 1.0);
        } else {
          float r = vKind < 2.5 ? 2.2 + 3.6 * (1.0 - exp(-8.0 * uAge)) : 9.0; float up = vKind < 2.5 ? 0.9 + 2.6 * uAge : 0.4;
          p = modelViewMatrix * vec4(0.0, up, 0.0, 1.0); p.xy += vUv * r; p.z += vKind < 2.5 ? 2.0 : 4.6; vLow = up + vUv.y * r - uFloor; // Höhe über der Fahrbahn
        }
        vDeep = -p.z; gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uAge; uniform float uSeed; varying vec2 vUv; varying float vKind; varying float vLow; varying float vDeep;
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float noise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), f.x), f.y); }
      void main() {
        float d = length(vUv); if (d > 1.0) discard; vec3 c; float cover = 0.0;
        if (vKind < 0.5) {
          float fall = 1.0 - d; fall *= fall * fall;
          c = fall * (vec3(0.40, 0.68, 0.92) * exp(-20.0 * uAge) + vec3(0.85, 0.25, 0.07) * exp(-4.2 * uAge));
        } else if (vKind < 1.5) {
          float band = smoothstep(0.70, 0.95, d) * (1.0 - smoothstep(0.95, 1.0, d)); float on = 1.0 - smoothstep(0.30, 0.68, uAge);
          on *= smoothstep(6.0, 34.0, vDeep); // dicht vor der Kamera wäre sie nur noch eine Fläche mit harter Kante
          c = mix(vec3(0.25, 1.5, 2.1), vec3(1.7, 0.25, 1.2), smoothstep(0.1, 0.5, uAge)) * (band * 0.9 + 0.05 * d * d) * on;
        } else if (vKind < 2.5) {
          // Der Ball reißt von außen nach innen auf und kühlt von Gelb über Orange nach Magenta ab
          vec2 q = vUv * 2.6 / (1.0 + uAge) + vec2(uSeed, 40.0 - uAge * 1.6); mat2 m = mat2(0.80, 0.60, -0.60, 0.80);
          q += (vec2(noise(q * 1.9 + 11.0), noise(q * 1.9 + 23.0)) - 0.5) * 0.9; vec2 q2 = m * q * 2.7 + 7.0; vec2 q3 = m * q2 * 2.3 + 3.0; vec2 q4 = m * q3 * 2.1 + 5.0;
          float n = noise(q * 1.3) * 0.46 + noise(q2) * 0.29 + noise(q3) * 0.16 + noise(q4) * 0.09;
          float open = 0.16 + uAge * 1.30 + d * d * 0.62; float body = smoothstep(open - 0.06, open + 0.15, n + 0.20);
          float heat = clamp(body * (0.55 + 0.9 * n) - uAge * 1.1 - d * 0.35, 0.0, 1.0);
          float vein = smoothstep(0.30, 0.62, noise(q2 * 0.8 + 19.0) * 0.6 + noise(q3 + 31.0) * 0.4);
          vec3 top = mix(vec3(0.95, 0.32, 0.04), vec3(1.35, 0.72, 0.22), exp(-12.0 * uAge));
          vec3 rim = mix(vec3(0.85, 0.05, 0.10), vec3(0.62, 0.03, 0.42), smoothstep(0.08, 0.35, uAge));
          c = mix(rim, mix(vec3(0.95, 0.16, 0.01), top, smoothstep(0.30, 0.85, heat)), smoothstep(0.05, 0.45, heat)) * mix(0.30, 1.0, vein);
          float on = body * (1.0 - smoothstep(0.40, 0.95, uAge)) * (1.0 - smoothstep(0.75, 1.0, d)) * smoothstep(0.0, 1.4, vLow);
          c *= on * 1.25; cover = 0.62 * on;
        } else {
          float core = exp(-d * d * 10.0) * 2.6 + exp(-d * 5.0) * 0.5; float ray = exp(-abs(vUv.y) * 60.0) * (1.0 - d) * 1.2;
          c = vec3(0.72, 0.92, 1.0) * (core + ray) * (1.0 - d) * smoothstep(0.0, 1.0, vLow) * exp(-24.0 * uAge);
        }
        gl_FragColor = vec4(c, cover);
      }`,
  }));
  mesh.renderOrder = 3;
  return mesh;
}

/** Glut: kurze Leuchtstriche, die länger leben als Blitz und Druckwelle. */
function embers(uniforms: Uniforms): LineSegments {
  let seed = 977;
  const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const from: number[] = []; const push: number[] = []; const life: number[] = [];
  for (let i = 0; i < EMBERS; i++) {
    const w = rnd() * 6.283; const r = 6 + 40 * rnd(); const f = [(rnd() - 0.5) * 3, rnd() * 0.8, (rnd() - 0.5) * 4]; const p = [Math.cos(w) * r, 4 + rnd() * 30, Math.sin(w) * r - 6]; const l = [0.7 + 1.1 * rnd(), i % 5 === 0 ? 1 : 0];
    for (const end of [0, 1]) { from.push(...f); push.push(...p); life.push(...l, end); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(from), 3)); g.setAttribute('aPush', new BufferAttribute(new Float32Array(push), 3)); g.setAttribute('aLife', new BufferAttribute(new Float32Array(life), 3));
  const lines = new LineSegments(g, new ShaderMaterial({
    name: 'glut', uniforms, blending: AdditiveBlending, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec3 aPush; attribute vec3 aLife; varying vec3 vC; ${FLIGHT}
      void main() {
        float left = max(1.0 - uAge / aLife.x, 0.0); vec3 p = flight(position, aPush, 2.2, max(0.0, uAge - (0.03 + 0.03 * uAge) * aLife.z));
        vC = mix(mix(vec3(3.0, 0.25, 0.05), vec3(7.0, 2.6, 0.5), left), vec3(1.6, 4.2, 6.4), aLife.y) * smoothstep(0.0, 0.5, left) * (1.0 - 0.9 * aLife.z);
        gl_Position = left > 0.0 ? projectionMatrix * modelViewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
        vC *= smoothstep(1.5, 5.0, gl_Position.w);
      }`,
    fragmentShader: /* glsl */ `varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0); }`,
  }));
  lines.renderOrder = 4;
  return lines;
}
