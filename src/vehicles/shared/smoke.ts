import { BufferAttribute, BufferGeometry, CustomBlending, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, ZeroFactor, type IUniform } from 'three';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../render/shading';

/** So viele Gleiter ziehen höchstens zugleich eine Fahne hinter sich her, jede aus so vielen Wolken. */
const TRAILS = 5;
const PUFFS = 13;

/**
 * Rauchfahnen der Gegner, die gleich platzen: gedrehte Flächen, die im Vertex-Shader nach hinten ziehen, wachsen und sich auflösen.
 * Die letzte Fläche jeder Fahne ist ein roter Schein am Heck, der mit der Warnung pulst und auch weit vorn groß genug bleibt. Er liegt über dem Rauch.
 */
export class Smoke {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  /** Je Fahne die Weltlage ihres Gleiters: Ort und Helligkeit des Scheins, dann Richtung nach hinten und eine Zahl, die ihn von anderen unterscheidet, dann wo für ihn oben ist. */
  private readonly from = new Float32Array(TRAILS * 4);
  private readonly back = new Float32Array(TRAILS * 4);
  private readonly up = new Float32Array(TRAILS * 3);
  private count = 0;

  constructor(time: IUniform<number>) {
    const corner: number[] = []; const index: number[] = [];
    for (let i = 0; i < TRAILS * PUFFS; i++) {
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) corner.push(x, y, i);
      index.push(...[0, 1, 2, 0, 2, 3].map((k) => i * 4 + k));
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(corner), 3));
    g.setIndex(index);
    this.mesh = new Mesh(g, new ShaderMaterial({
      name: 'rauch', transparent: true, depthWrite: false,
      // Glut am Anfang addiert sich, der Rauch dahinter deckt ab
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
      uniforms: { uAir: shared.uAir, uTime: time, uFrom: { value: this.from }, uBack: { value: this.back }, uUp: { value: this.up } },
      vertexShader: /* glsl */ `
        uniform float uTime; uniform vec4 uFrom[${TRAILS}]; uniform vec4 uBack[${TRAILS}]; uniform vec3 uUp[${TRAILS}]; varying vec2 vUv; varying vec4 vPuff; ${FOG_VERTEX}
        void main() {
          int which = int(position.z) / ${PUFFS}; float n = mod(position.z, ${PUFFS}.0); vec4 from = uFrom[which]; vec4 back = uBack[which];
          float run = uTime * 2.7 + n / ${PUFFS - 1}.0 + back.w * 0.37; float t = fract(run); float dice = fract(sin(floor(run) * 12.9898 + n * 78.233 + back.w * 3.7) * 43758.5453);
          vec3 p = from.xyz + back.xyz * (0.4 + 34.0 * t) + (vec3(dice, fract(dice * 7.3), fract(dice * 13.7)) - 0.5) * 2.2 * t + uUp[which] * (0.3 + 4.6 * t);
          vec4 seen = viewMatrix * vec4(p, 1.0); float size = 0.55 + 2.3 * sqrt(t); float turn = 6.283 * dice; mat2 m = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
          vUv = position.xy; vFog = fogAt(p);
          // Vor dunkler Luft heller Rauch, vor heller dunkler: So hebt er sich auf jeder Strecke ab
          float soot = mix(0.30, 0.035, smoothstep(0.07, 0.16, dot(fogColor(p), vec3(0.3, 0.6, 0.1))));
          // Genau von hinten liegen alle Wolken übereinander. Dann sind sie dünner, sonst sähe man den Gleiter nicht mehr
          float across = length(cross(back.xyz, normalize(p - cameraPosition))); float thin = mix(0.35, 1.0, smoothstep(0.04, 0.35, across));
          // Dicht vor der Kamera verschwindet er, sonst fährt man blind. Was man nicht sieht, wird auch nicht gezeichnet
          vPuff = vec4(t, dice, thin * smoothstep(0.0, 0.06, t) * (1.0 - t) * smoothstep(9.0, 36.0, -seen.z), soot); if (vPuff.z < 0.03) size = 0.0;
          // Der Schein rückt auf die Kamera zu und steigt mit der Entfernung, sonst schneidet ihn die Fahrbahn unten gerade ab. Weiter vor darf er nicht, sonst färbt er gesunde Gleiter davor.
          // Weit weg bleibt er im Bild gleich groß, auch im Rückspiegel, nah tritt er hinter den Gleiter zurück
          if (n > ${PUFFS - 1.5}) {
            p = from.xyz + uUp[which] * (0.4 + 0.012 * distance(from.xyz, cameraPosition)); vFog = fogAt(p); seen = viewMatrix * vec4(p, 1.0); float far = max(1.0, -seen.z);
            float near = 1.0 - min(0.4, max(0.11, 5.0 / far));
            seen.xyz *= near; size = max(1.8, 0.05 * far * near / projectionMatrix[1][1]); vPuff = vec4(-1.0, 0.0, from.w * mix(0.5, 1.0, smoothstep(10.0, 36.0, far)), 0.0);
          }
          seen.xy += m * position.xy * size; gl_Position = projectionMatrix * seen;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; varying vec4 vPuff; ${FOG_FRAGMENT}
        float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float noise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), f.x), f.y); }
        void main() {
          float d = dot(vUv, vUv); if (d > 1.0) discard;
          if (vPuff.x < 0.0) { d = 1.0 - sqrt(d); gl_FragColor = vec4(vec3(1.6, 0.10, 0.05) * d * d * vPuff.z * vFog.a, 0.0); return; }
          vec2 q = vUv * 1.7 + vPuff.y * 40.0; float n = 0.65 * noise(q) + 0.35 * noise(q * 2.3 + 9.0);
          float a = smoothstep(0.0, 0.85, (1.0 - d) * (0.25 + 1.2 * n)) * vPuff.z * 0.85; float hot = exp(-vPuff.x * 6.0);
          vec3 c = applyFog(vPuff.w * (0.55 + 0.9 * n) * vec3(1.0, 0.95, 0.92), vFog) * a + vec3(5.0, 1.1, 0.16) * hot * hot * a * n;
          gl_FragColor = vec4(c, a);
        }`,
    }));
    this.mesh.name = 'smoke';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 2;
  }

  /** Vor jedem Bild, danach je Gleiter `add`, der nächste zuerst. */
  clear(): void {
    this.count = 0;
    this.mesh.visible = false;
  }

  /** `m` = Weltlagen aller Gleiter, ab `at` steht die von Nummer `id`. `glow` = Helligkeit der Warnung. */
  add(m: Float32Array, at: number, id: number, glow: number): void {
    if (this.count === TRAILS) return;
    // Der Nächste kommt zuerst und wird zuletzt gezeichnet, sonst läge der Rauch der Fernen über seinem Schein
    const o = (TRAILS - ++this.count) * 4;
    this.from.set([m[at + 12]! + m[at + 8]! * 2.6, m[at + 13]! + m[at + 9]! * 2.6, m[at + 14]! + m[at + 10]! * 2.6, glow], o);
    this.back.set([m[at + 8]!, m[at + 9]!, m[at + 10]!, id], o);
    this.up.set([m[at + 4]!, m[at + 5]!, m[at + 6]!], (o / 4) * 3);
    this.mesh.geometry.setDrawRange((TRAILS - this.count) * PUFFS * 6, this.count * PUFFS * 6);
    this.mesh.visible = true;
  }
}
