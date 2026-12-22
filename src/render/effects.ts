import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, HalfFloatType, LineSegments, Points,
  ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, type PerspectiveCamera, type Scene, type WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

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

/** Kurze Funken beim Schrammen an der Bande. */
export class Sparks {
  readonly object: Points;
  private readonly count = 160;
  private readonly pos = new Float32Array(this.count * 3);
  private readonly vel = new Float32Array(this.count * 3);
  private readonly life = new Float32Array(this.count);
  private next = 0;

  constructor() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    g.setAttribute('aLife', new BufferAttribute(this.life, 1));
    this.object = new Points(g, new ShaderMaterial({
      uniforms: { uColor: { value: new Color(0xffb070) } },
      vertexShader: /* glsl */ `
        attribute float aLife; varying float vL;
        void main() {
          vL = aLife;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aLife > 0.0 ? clamp(90.0 * aLife / -mv.z, 1.0, 9.0) : 0.0;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; varying float vL;
        void main() {
          if (vL <= 0.0 || length(gl_PointCoord - 0.5) > 0.5) discard;
          gl_FragColor = vec4(uColor * 2.4 * vL, 1.0);
        }`,
      blending: AdditiveBlending, transparent: true, depthWrite: false,
    }));
    this.object.frustumCulled = false;
  }

  emit(at: Vector3, vel: Vector3, normal: Vector3, amount: number): void {
    for (let n = 0; n < amount; n++) {
      const i = this.next;
      this.next = (i + 1) % this.count;
      const j = i * 3;
      const r = () => (Math.random() - 0.5) * 34;
      this.pos[j] = at.x; this.pos[j + 1] = at.y; this.pos[j + 2] = at.z;
      this.vel[j] = vel.x * 0.72 + normal.x * 14 + r();
      this.vel[j + 1] = vel.y * 0.72 + normal.y * 14 + r();
      this.vel[j + 2] = vel.z * 0.72 + normal.z * 14 + r();
      this.life[i] = 0.6 + Math.random() * 0.4;
    }
  }

  update(dt: number): void {
    for (let i = 0; i < this.count; i++) {
      if (this.life[i]! <= 0) continue;
      this.life[i] = this.life[i]! - dt * 2.6;
      for (let k = 0; k < 3; k++) this.pos[i * 3 + k] = this.pos[i * 3 + k]! + this.vel[i * 3 + k]! * dt;
    }
    this.object.geometry.getAttribute('position').needsUpdate = true;
    this.object.geometry.getAttribute('aLife').needsUpdate = true;
  }
}

/** Bloom, dazu eine radiale Unschärfe am Bildrand, die mit Tempo und Boost zunimmt. */
export class PostFx {
  private readonly composer: EffectComposer;
  private readonly blur: ShaderPass;
  private readonly fxaa = new FXAAPass();

  constructor(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
    const size = renderer.getDrawingBufferSize(new Vector2());
    const target = new WebGLRenderTarget(size.x, size.y, { type: HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    this.composer.addPass(new UnrealBloomPass(new Vector2(size.x / 2, size.y / 2), 0.42, 0.55, 0.85));
    this.blur = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uAmount: { value: 0 }, uFlash: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse; uniform float uAmount; uniform float uFlash;
        varying vec2 vUv;
        void main() {
          vec2 d = vUv - vec2(0.5, 0.52);
          float r = smoothstep(0.16, 0.8, length(d));
          vec3 sum = vec3(0.0);
          float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
          for (int i = 0; i < 8; i++) {
            float k = (float(i) + jitter) / 8.0;
            sum += texture2D(tDiffuse, vUv - d * r * uAmount * k).rgb;
          }
          vec3 c = sum / 8.0;
          c *= 1.0 - 0.38 * r * r;
          c += vec3(0.9, 0.16, 0.08) * uFlash * r;
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.composer.addPass(this.blur);
    this.composer.addPass(new OutputPass());
    this.composer.addPass(this.fxaa);
  }

  resize(w: number, h: number, ratio: number, msaa: number): void {
    for (const t of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (t.samples !== msaa) {
        t.samples = msaa;
        t.dispose();
      }
    }
    this.fxaa.enabled = msaa === 0;
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
  }

  render(amount: number, flash: number): void {
    this.blur.uniforms.uAmount!.value = amount;
    this.blur.uniforms.uFlash!.value = flash;
    this.composer.render();
  }
}
