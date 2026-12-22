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

/** Länge eines Funkens in Sekunden Flug. */
const TAIL = 0.011;

/** Funken beim Schrammen an der Bande und beim Boost: kurze Lichtstriche entlang ihrer Flugrichtung, glutorange oder blauweiß. */
export class Sparks {
  readonly object: LineSegments;
  private readonly count = 220;
  /** Je Funke zwei Eckpunkte: Kopf und Schweif. */
  private readonly line = new Float32Array(this.count * 6);
  private readonly glow = new Float32Array(this.count * 2);
  private readonly vel = new Float32Array(this.count * 3);
  private readonly life = new Float32Array(this.count);
  /** 0 = Glut, 1 = blauweiß. */
  private readonly tint = new Float32Array(this.count * 2);
  private next = 0;
  /** Beginnt bei 1: So wird der Shader schon beim Aufwärmen übersetzt und nicht erst beim ersten Funken. */
  private alive = 1;

  constructor() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.line, 3));
    g.setAttribute('aGlow', new BufferAttribute(this.glow, 1));
    g.setAttribute('aTint', new BufferAttribute(this.tint, 1));
    this.object = new LineSegments(g, new ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute float aGlow; attribute float aTint; varying vec3 vC;
        void main() {
          vC = mix(vec3(3.6, 1.5, 0.35), vec3(1.4, 2.6, 4.0), aTint) * aGlow;
          gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC;
        void main() { gl_FragColor = vec4(vC, 1.0); }`,
      blending: AdditiveBlending, transparent: true, depthWrite: false,
    }));
    this.object.frustumCulled = false;
  }

  /**
   * `keep` ist der Anteil der Geschwindigkeit, den die Funken behalten, `spread` ihre Streuung in m/s,
   * `cold` der Anteil blauweißer Funken.
   */
  emit(at: Vector3, vel: Vector3, normal: Vector3, amount: number, keep = 0.74, spread = 38, cold = 0.33): void {
    for (let n = 0; n < amount; n++) {
      const i = this.next;
      this.next = (i + 1) % this.count;
      const r = () => (Math.random() - 0.5) * spread;
      const push = spread * 0.4;
      this.vel[i * 3] = vel.x * keep + normal.x * push + r();
      this.vel[i * 3 + 1] = vel.y * keep + normal.y * push + r();
      this.vel[i * 3 + 2] = vel.z * keep + normal.z * push + r();
      at.toArray(this.line, i * 6);
      for (let k = 0; k < 3; k++) this.line[i * 6 + 3 + k] = this.line[i * 6 + k]! - this.vel[i * 3 + k]! * TAIL;
      this.tint[i * 2] = this.tint[i * 2 + 1] = Math.random() < cold ? 1 : 0;
      this.glow[i * 2] = this.life[i] = 0.6 + Math.random() * 0.4;
    }
    this.alive = 1;
    this.object.visible = true;
    this.upload('position', 'aGlow', 'aTint');
  }

  /** Bewegt die vorhandenen Funken weiter. Vor `emit` aufrufen, neue starten dann genau an ihrem Ort. */
  update(dt: number): void {
    // Ohne Funken gibt es nichts zu zeichnen und nichts zur Grafikkarte zu schicken
    this.object.visible = this.alive > 0;
    if (!this.alive) return;
    this.alive = 0;
    for (let i = 0; i < this.count; i++) {
      const left = Math.max(0, this.life[i]! - dt * 2.4);
      this.life[i] = left;
      this.glow[i * 2] = left;
      if (left <= 0) continue;
      this.alive++;
      for (let k = 0; k < 3; k++) {
        const v = this.vel[i * 3 + k]!;
        const head = this.line[i * 6 + k]! + v * dt;
        this.line[i * 6 + k] = head;
        this.line[i * 6 + 3 + k] = head - v * TAIL;
      }
    }
    this.upload('position', 'aGlow');
  }

  private upload(...names: string[]): void {
    for (const name of names) this.object.geometry.getAttribute(name).needsUpdate = true;
  }
}
