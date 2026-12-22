import {
  AdditiveBlending, BufferAttribute, BufferGeometry, LineSegments, ShaderMaterial, Vector3,
} from 'three';

/** Salzpartikel in der Luft, die mit dem Tempo zu Strichen werden. Läuft komplett im Shader. */
export class SpeedStreaks {
  readonly object: LineSegments;
  private readonly material: ShaderMaterial;

  constructor(count = 420, box = 130) {
    const base = new Float32Array(count * 6);
    const end = new Float32Array(count * 2);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < count; i++) {
      const p = [rnd() * box, rnd() * box, rnd() * box];
      base.set(p, i * 6);
      base.set(p, i * 6 + 3);
      end[i * 2 + 1] = 1;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(base, 3));
    g.setAttribute('aEnd', new BufferAttribute(end, 1));
    this.material = new ShaderMaterial({
      uniforms: { uCam: { value: new Vector3() }, uVel: { value: new Vector3() }, uAlpha: { value: 0 }, uBox: { value: box } },
      vertexShader: /* glsl */ `
        attribute float aEnd;
        uniform vec3 uCam; uniform vec3 uVel; uniform float uBox;
        varying float vA;
        void main() {
          vec3 p = mod(position - uCam, uBox) - 0.5 * uBox;
          float d = length(p) / (0.5 * uBox);
          vA = (1.0 - smoothstep(0.55, 1.0, d)) * smoothstep(0.06, 0.2, d) * (1.0 - aEnd);
          gl_Position = projectionMatrix * viewMatrix * vec4(p + uCam - uVel * 0.03 * aEnd, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uAlpha; varying float vA;
        void main() { gl_FragColor = vec4(vec3(1.0, 0.9, 0.78) * vA * uAlpha, 1.0); }`,
      blending: AdditiveBlending, transparent: true, depthWrite: false,
    });
    this.object = new LineSegments(g, this.material);
    this.object.frustumCulled = false;
  }

  update(cam: Vector3, vel: Vector3, speed: number): void {
    const u = this.material.uniforms;
    (u.uCam!.value as Vector3).copy(cam);
    (u.uVel!.value as Vector3).copy(vel);
    u.uAlpha!.value = Math.min(0.75, Math.max(0, speed - 0.25) * 0.55);
  }
}

/** So viele Stöße zu je `PER` Funken leben höchstens gleichzeitig. */
const BURSTS = 80;
const PER = 4;
/** Längste Lebensdauer in Sekunden. */
const LIFE = 0.42;

/**
 * Funken beim Schrammen an der Bande und beim Boost: kurze Lichtstriche, glutorange oder blauweiß.
 *
 * Die Bahnen rechnet der Vertex-Shader aus Ort, Tempo und Zeitpunkt des Stoßes. Es wird nie ein Puffer
 * nachgeladen: Punkte, die jedes Bild neu zur Grafikkarte gehen, ließen den Treiber eine Sekunde später
 * für 200 bis 600 ms hängen.
 */
export class Sparks {
  readonly object: LineSegments;
  /** Je Stoß: Ort und Zeitpunkt. */
  private readonly at = new Float32Array(BURSTS * 4).fill(-1e6);
  /** Je Stoß: Tempo der Funken und Streuung in m/s. */
  private readonly vel = new Float32Array(BURSTS * 4);
  private readonly now = { value: 0 };
  private next = 0;
  private until = 0;

  constructor() {
    const count = BURSTS * PER * 2;
    const seed = new Float32Array(count * 4);
    const slot = new Float32Array(count * 2);
    for (let i = 0; i < count; i += 2) {
      const r = [Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5, Math.random()];
      for (const end of [0, 1]) {
        seed.set(r, (i + end) * 4);
        slot.set([Math.floor(i / 2 / PER), end], (i + end) * 2);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('aSeed', new BufferAttribute(seed, 4));
    g.setAttribute('aSlot', new BufferAttribute(slot, 2));
    this.object = new LineSegments(g, new ShaderMaterial({
      name: 'funken',
      uniforms: { uNow: this.now, uAt: { value: this.at }, uVel: { value: this.vel } },
      vertexShader: /* glsl */ `
        uniform float uNow; uniform vec4 uAt[${BURSTS}]; uniform vec4 uVel[${BURSTS}];
        attribute vec4 aSeed; attribute vec2 aSlot; varying vec3 vC;
        void main() {
          vec4 at = uAt[int(aSlot.x)]; vec4 vel = uVel[int(aSlot.x)];
          float age = uNow - at.w;
          float left = 1.0 - age / (${LIFE} * (0.6 + 0.4 * aSeed.w));
          vec3 v = vel.xyz + aSeed.xyz * vel.w;
          vC = mix(vec3(3.6, 1.5, 0.35), vec3(1.4, 2.6, 4.0), step(0.5, fract(aSeed.w * 7.0))) * max(left, 0.0) * (1.0 - aSlot.y);
          // Hinten hängt der Schweif von einer Hundertstelsekunde Flug. Erloschene Funken liegen außerhalb des Bilds
          gl_Position = left > 0.0 ? projectionMatrix * viewMatrix * vec4(at.xyz + v * (age - 0.011 * aSlot.y), 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC;
        void main() { gl_FragColor = vec4(vC, 1.0); }`,
      blending: AdditiveBlending, transparent: true, depthWrite: false,
    }));
    this.object.frustumCulled = false;
  }

  /** Ein Stoß Funken. `keep` ist der Anteil des Tempos, den sie behalten, `spread` ihre Streuung in m/s. */
  emit(at: Vector3, vel: Vector3, normal: Vector3, keep: number, spread: number): void {
    const i = this.next * 4;
    this.next = (this.next + 1) % BURSTS;
    this.at.set([at.x, at.y, at.z, this.now.value], i);
    const push = spread * 0.4;
    this.vel.set([vel.x * keep + normal.x * push, vel.y * keep + normal.y * push, vel.z * keep + normal.z * push, spread], i);
    this.until = this.now.value + LIFE;
  }

  /** Vor `emit` aufrufen, neue Funken starten dann genau an ihrem Ort. */
  update(time: number): void {
    this.now.value = time;
    this.object.visible = time < this.until;
  }
}
