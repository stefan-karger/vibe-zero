import { AdditiveBlending, BufferAttribute, BufferGeometry, CustomBlending, DoubleSide, DynamicDrawUsage, Group, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector3, Vector4 } from 'three';
import { FOG_VERTEX, shared } from '../../render/shading';
import type { Form } from './form';
import { plumeGeometry, plumeMaterial } from './plume';

/** Violett kommt auf keiner Fahrbahn vor: Dort leuchten Türkis, Gelb, Orange und Grün. */
const VIOLET = { fill: '0.60, 0.28, 1.10', rim: '1.40, 0.72, 2.30', trail: '1.55, 0.62, 2.90' } as const;
/** Zuletzt gezeichnet, dann verdeckt seine Tiefe nichts, was selbst durchsichtig ist. */
const ORDER = 20;

/** Beide Durchgänge rechnen den Ort gleich, sonst träfe der zweite die Tiefe des ersten nicht genau. */
const PLACE = 'vec4 w = modelMatrix * vec4(position, 1.0); vec4 v = viewMatrix * w; gl_Position = projectionMatrix * v;';
const VERTEX = /* glsl */ `
  invariant gl_Position;
  varying vec3 vN; varying vec3 vV; varying vec3 vSide; // vSide: Lage längs, Nähe zur Kamera, Ferne
  ${FOG_VERTEX}
  void main() {
    ${PLACE}
    vN = mat3(modelMatrix) * normal; vV = cameraPosition - w.xyz;
    // Direkt vor der Kamera stünde er im Weg. Weit weg ist er klein, dafür dichter und heller
    vSide = vec3(position.z, smoothstep(3.0, 7.0, -v.z), smoothstep(15.0, 90.0, -v.z));
    vFog = fogAt(w.xyz);
  }`;
/** Milchglas mit leuchtendem Rand: Die Flächen lassen etwas durch, die Kanten zeichnen die Form. */
const FRAGMENT = /* glsl */ `
  uniform float uSeen; uniform float uTime;
  varying vec3 vN; varying vec3 vV; varying vec3 vSide; varying vec4 vFog;
  void main() {
    vec3 n = normalize(vN); float edge = 1.0 - abs(dot(n, normalize(vV))); float far = vSide.z;
    float rim = edge * edge * edge;
    float band = smoothstep(0.90, 1.0, sin(vSide.x * 1.3 + uTime * 5.0)); // ein schmaler Schimmer wandert nach hinten
    float a = mix(0.50, 0.85, max(rim, far));
    vec3 c = vec3(${VIOLET.fill}) * a * (0.60 + 0.30 * n.y + 0.60 * far) + vec3(${VIOLET.rim}) * rim * (1.0 + far) + vec3(0.30, 0.18, 0.46) * band;
    float k = uSeen * vSide.y * mix(0.4, 1.0, vFog.a); // auch im Dunst bleibt ein Schimmer
    gl_FragColor = vec4(c * k, a * k);
  }`;

/** Lichtspur: So viele Punkte seines Wegs zieht er hinter sich her. */
export const TRAIL = 16;
const TRAIL_VERTEX = /* glsl */ `
  attribute vec3 aNext; attribute vec2 aEdge; // aEdge: Seite und Platz in der Spur, 0 am Gleiter
  varying vec2 vEdge; varying float vGlow;
  ${FOG_VERTEX}
  void main() {
    vec3 to = cameraPosition - position; vec3 side = cross(aNext - position, to); float d = length(to);
    // Nie schmaler als zwei Bildpunkte, sonst zerfiele sie in der Ferne
    vec3 p = position + side / max(length(side), 1e-4) * aEdge.x * max(0.36 * (1.0 - 0.5 * aEdge.y), d * 0.0018);
    // Dicht vor der Kamera läge sie über dem eigenen Gleiter. In der Ferne muss sie gegen nasse, helle Fahrbahn bestehen
    vEdge = aEdge; vGlow = smoothstep(10.0, 32.0, d) + 1.2 * smoothstep(50.0, 110.0, d);
    vFog = fogAt(p);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
const TRAIL_FRAGMENT = /* glsl */ `
  uniform float uSeen; varying vec2 vEdge; varying float vGlow; varying vec4 vFog;
  void main() {
    float across = 1.0 - vEdge.x * vEdge.x; float along = 1.0 - vEdge.y;
    gl_FragColor = vec4(vec3(${VIOLET.trail}) * (across * along * vGlow * uSeen * mix(0.4, 1.0, vFog.a)), 1.0);
  }`;

function trailGeometry(): BufferGeometry {
  const g = new BufferGeometry();
  const index: number[] = [];
  const edge = new Float32Array(TRAIL * 4);
  for (let i = 0; i < TRAIL; i++) {
    edge.set([-1, i / (TRAIL - 1), 1, i / (TRAIL - 1)], i * 4);
    if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
  }
  for (const name of ['position', 'aNext']) g.setAttribute(name, new BufferAttribute(new Float32Array(TRAIL * 6), 3).setUsage(DynamicDrawUsage));
  g.setAttribute('aEdge', new BufferAttribute(edge, 2));
  g.setIndex(index);
  return g;
}

/** Der Geist einer früheren Fahrt: die Form eines Gleiters aus Licht. Es gibt höchstens einen. */
export class Hologram {
  readonly object = new Group();
  private readonly seen = { value: 0 };
  private readonly time = { value: 0 };
  private readonly power = { value: new Vector4() };
  /** Schreibt nur die Tiefe. So scheint nie die abgewandte Seite durch, und er wirkt aus einem Guss. */
  private readonly depth = new Mesh(new BufferGeometry(), new ShaderMaterial({ vertexShader: `invariant gl_Position; void main() { ${PLACE} }`, fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }', colorWrite: false, transparent: true }));
  private readonly glass = new Mesh(new BufferGeometry(), new ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { uAir: shared.uAir, uSeen: this.seen, uTime: this.time },
    transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
  }));
  private readonly plumes = new Mesh(new BufferGeometry(), plumeMaterial(this.power, this.time, { value: new Vector4() }));
  /** Liegt in Weltkoordinaten, nicht im Gleiter. */
  readonly trail = new Mesh(trailGeometry(), new ShaderMaterial({
    vertexShader: TRAIL_VERTEX, fragmentShader: TRAIL_FRAGMENT, uniforms: { uAir: shared.uAir, uSeen: this.seen },
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
  }));
  private form: Form | null = null;

  constructor() {
    this.object.name = 'ghost';
    this.object.visible = false;
    [this.depth, this.glass, this.plumes].forEach((m, i) => { m.renderOrder = ORDER + i; });
    this.object.add(this.depth, this.glass, this.plumes);
    this.trail.renderOrder = ORDER + 3;
    this.trail.frustumCulled = this.trail.visible = this.trail.matrixAutoUpdate = false;
  }

  /** Nimmt die Form dieses Gleiters an. Er muss geladen sein. Das Netz gehört auch der Flotte und bleibt ihr. */
  wear(form: Form): void {
    if (form === this.form) return;
    this.form = form;
    this.depth.geometry = this.glass.geometry = form.mesh(1);
    this.plumes.geometry.dispose();
    this.plumes.geometry = plumeGeometry(8, form.jets);
  }

  /** `power` wie bei der Flotte: 0 bis 1 Gas, bis 2 Boost. `seen` blendet ihn aus, 0 bis 1. */
  update(power: number, seen: number, time: number): void {
    this.object.visible = this.trail.visible = seen > 0.004;
    this.seen.value = seen;
    this.time.value = time % 1000;
    this.power.value.set(Math.min(1, power) * seen, Math.max(0, power - 1) * seen, 0, 0);
  }

  /** Wo er zuletzt war, der jüngste Ort zuerst, immer TRAIL Stück. */
  follow(path: readonly Vector3[]): void {
    const place = this.trail.geometry.getAttribute('position') as BufferAttribute;
    const next = this.trail.geometry.getAttribute('aNext') as BufferAttribute;
    path.forEach((p, i) => {
      // Der letzte schaut in dieselbe Richtung wie der vorletzte
      const q = path[i + 1];
      const o = path[i - 1]!;
      for (const k of [2 * i, 2 * i + 1]) {
        place.setXYZ(k, p.x, p.y, p.z);
        if (q) next.setXYZ(k, q.x, q.y, q.z);
        else next.setXYZ(k, 2 * p.x - o.x, 2 * p.y - o.y, 2 * p.z - o.z);
      }
    });
    place.needsUpdate = next.needsUpdate = true;
  }

  hide(): void {
    this.object.visible = this.trail.visible = false;
  }
}
