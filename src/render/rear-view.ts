import {
  BufferAttribute, BufferGeometry, Camera, Mesh, NoBlending, PerspectiveCamera, ShaderMaterial, Sphere, Vector2,
  type Object3D, type Scene, type Vector3, type WebGLRenderer,
} from 'three';
import { GRADE, hdrTarget } from './pipeline';

/** Aufnahmen je Sekunde, aber nie in zwei Bildern nacheinander. Jede kostet rund 1 ms Rechen- und 1 ms Grafikzeit. */
const RATE = 30;
/** Spalten des Netzes, damit der Spiegel der Wölbung des Visiers folgt. */
export const MIRROR_COLUMNS = 24;
/** So viele Meter weit sieht er, viel kürzer als der Blick nach vorn. Eine Strecke darf mehr verlangen. */
const FAR = 1700;
/** Breiter als so viele Pixel wird das Spiegelbild nie aufgenommen. */
const MAX_WIDTH = 720;

/** Fläche des Rückspiegels auf dem Bildschirm. */
export interface MirrorShape {
  /** Je Spalte oben und unten ein Punkt, von links nach rechts, in Bildschirmkoordinaten von -1 bis 1. */
  mesh: Float32Array;
  /** Größe und abgeschrägte untere Ecken in CSS-Pixeln. */
  width: number;
  height: number;
  cut: number;
}

/**
 * Rückspiegel: eine zweite Kamera schaut nach hinten und zeichnet mit weniger Fernsicht in ein kleines Ziel.
 * Das Bild landet seitenverkehrt auf einer gewölbten Fläche, so wie in einem echten Spiegel.
 */
export class RearView {
  readonly camera = new PerspectiveCamera(22, 4, 0.5, FAR);
  /** Mit true wird beim nächsten Bild auf jeden Fall neu aufgenommen. */
  due = true;
  private readonly target = hdrTarget(true);
  private readonly material: ShaderMaterial;
  private readonly quad: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly quadCamera = new Camera();
  private wait = 0;
  private rested = false;
  private shown = false;

  constructor() {
    const uv = new Float32Array((MIRROR_COLUMNS + 1) * 4);
    const index: number[] = [];
    for (let i = 0; i <= MIRROR_COLUMNS; i++) {
      uv.set([i / MIRROR_COLUMNS, 1, i / MIRROR_COLUMNS, 0], i * 4);
      if (i < MIRROR_COLUMNS) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array((MIRROR_COLUMNS + 1) * 4), 2));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setIndex(index);
    g.boundingSphere = new Sphere(); // Punkte ohne Tiefe, three soll sie nicht selbst vermessen
    this.material = new ShaderMaterial({
      depthTest: false, depthWrite: false, blending: NoBlending,
      uniforms: { tSrc: { value: this.target.texture }, uSize: { value: new Vector2(1, 1) }, uCut: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tSrc; uniform vec2 uSize; uniform float uCut; varying vec2 vUv;
        ${GRADE}
        void main() {
          vec2 p = min(vUv, 1.0 - vUv) * uSize;
          if (p.x + vUv.y * uSize.y < uCut) discard;
          vec3 c = grade(texture2D(tSrc, vec2(1.0 - vUv.x, vUv.y)).rgb);
          // Zum Rand dunkler, das setzt den Spiegel vom Bild dahinter ab
          float edge = smoothstep(0.0, uSize.y * 0.22, min(p.x, p.y));
          gl_FragColor = vec4(c * mix(0.55, 1.0, edge) + vec3(0.0, 0.012, 0.022), 1.0);
        }`,
    });
    this.quad = new Mesh(g, this.material);
    this.quad.frustumCulled = false;
    this.quad.matrixAutoUpdate = false;
  }

  /** Neue Lage auf dem Bildschirm, null blendet den Spiegel aus. `ratio` ist die Auflösung der Leinwand. */
  place(at: MirrorShape | null, ratio: number): void {
    this.shown = at !== null;
    if (!at) return;
    const u = this.material.uniforms;
    const pos = this.quad.geometry.getAttribute('position') as BufferAttribute;
    pos.array.set(at.mesh);
    pos.needsUpdate = true;
    (u.uSize!.value as Vector2).set(at.width, at.height);
    u.uCut!.value = at.cut;
    const width = Math.min(MAX_WIDTH, Math.max(16, Math.round(at.width * ratio)));
    this.target.setSize(width, Math.max(8, Math.round((width * at.height) / at.width)));
    this.camera.aspect = at.width / at.height;
    this.camera.updateProjectionMatrix();
    this.due = true;
  }

  /** Ist es Zeit für eine neue Aufnahme? */
  tick(dt: number): boolean {
    if (!this.shown) return false;
    this.wait -= dt;
    if (!this.due && (this.wait > 0 || !this.rested)) {
      this.rested = true;
      return false;
    }
    this.wait = Math.max(0, this.wait + 1 / RATE);
    this.due = this.rested = false;
    return true;
  }

  /** Stellt die Kamera über das Heck, Blick zurück. `forward` ist die geglättete Fahrtrichtung, damit das Bild nicht zappelt. */
  aim(ship: Vector3, forward: Vector3, up: Vector3, far = FAR): void {
    const { camera } = this;
    if (camera.far !== far) { camera.far = far; camera.updateProjectionMatrix(); }
    camera.position.copy(ship).addScaledVector(up, 2.1).addScaledVector(forward, -3.4);
    camera.up.copy(up);
    camera.lookAt(ship.x - forward.x * 40 + up.x * 0.8, ship.y - forward.y * 40 + up.y * 0.8, ship.z - forward.z * 40 + up.z * 0.8);
    camera.updateMatrixWorld();
  }

  /** Nimmt neu auf. Was in `hide` steht, ist im Spiegel nicht zu sehen. */
  capture(renderer: WebGLRenderer, scene: Scene, hide: readonly Object3D[]): void {
    const before = hide.map((o) => o.visible);
    for (const o of hide) o.visible = false;
    renderer.autoClear = true;
    renderer.setRenderTarget(this.target);
    renderer.render(scene, this.camera);
    renderer.autoClear = false;
    hide.forEach((o, i) => { o.visible = before[i]!; });
  }

  /** Legt das letzte Bild über das fertige Spielbild. */
  draw(renderer: WebGLRenderer): void {
    if (!this.shown) return;
    renderer.setRenderTarget(null);
    renderer.render(this.quad as unknown as Scene, this.quadCamera);
  }
}
