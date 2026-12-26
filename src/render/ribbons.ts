import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, ShaderMaterial, Vector3 } from 'three';
import { FOG_VERTEX, shared } from './shading';

/** So viele Bänder sind höchstens zugleich zu sehen, die nächsten zuerst. */
const SHOWN = 8;
/** Stützpunkte je Band und ihr Abstand in Metern. Der erste sitzt am Heck. */
const POINTS = 16;
const APART = 9;
/** Halbe Breite in Metern. In der Ferne wird es nie schmaler als ein Bildpunkt, nur dunkler. */
const HALF = 0.42;

/**
 * Lichtbänder hinter boostenden Gegnern: So sieht man von weitem, wer gerade Energie verbrennt. Jedes bleibt dort in der Luft
 * stehen, wo der Gleiter war, und erlischt nach hinten.
 *
 * Die Stützpunkte gehen als Uniforms zur Grafikkarte, nicht als Puffer, siehe Sparks.
 */
export class Ribbons {
  readonly object: Mesh;
  /** Je Gleiter und Stützpunkt: Ort und Glut. */
  private readonly past: Float32Array;
  /** Je Gleiter: Glut am Heck, und ob irgendwo auf dem Band noch etwas glüht. */
  private readonly heat: Float32Array;
  private readonly alive: Uint8Array;
  private readonly near: Float32Array;
  private readonly order: number[] = [];
  private readonly at = new Float32Array(SHOWN * POINTS * 4);
  private readonly tints: readonly Vector3[];
  private readonly tint = Array.from({ length: SHOWN }, () => new Vector3());
  private readonly pixel = { value: 0.002 };

  /** `colors` nennt je Gleiter die Farbe seines Bands. */
  constructor(colors: readonly string[]) {
    const count = colors.length;
    this.past = new Float32Array(count * POINTS * 4);
    this.heat = new Float32Array(count);
    this.alive = new Uint8Array(count);
    this.near = new Float32Array(count);
    this.tints = colors.map((c) => {
      // Kräftiger als auf der Karte: Additives Licht bleicht aus
      const { r, g, b } = new Color(c);
      const most = Math.max(r, g, b);
      return new Vector3((r / most) ** 1.3, (g / most) ** 1.3, (b / most) ** 1.3);
    });
    const slot = new Float32Array(SHOWN * POINTS * 6);
    const index: number[] = [];
    for (let r = 0; r < SHOWN; r++) {
      for (let i = 0; i < POINTS; i++) {
        const v = (r * POINTS + i) * 2;
        slot.set([r, i, -1, r, i, 1], v * 3);
        if (i) index.push(v - 2, v - 1, v, v, v - 1, v + 1);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(slot, 3));
    g.setIndex(index);
    this.object = new Mesh(g, new ShaderMaterial({
      name: 'lichtband',
      uniforms: { uAt: { value: this.at }, uTint: { value: this.tint }, uPixel: this.pixel, uAir: shared.uAir },
      vertexShader: /* glsl */ `
        uniform vec4 uAt[${SHOWN * POINTS}]; uniform vec3 uTint[${SHOWN}]; uniform float uPixel;
        varying vec3 vTint; varying float vSide;
        ${FOG_VERTEX}
        void main() {
          int r = int(position.x) * ${POINTS}; int i = int(position.y);
          vec4 at = uAt[r + i];
          vec3 way = uAt[r + max(i - 1, 0)].xyz - uAt[r + min(i + 1, ${POINTS - 1})].xyz;
          vec3 eye = cameraPosition - at.xyz; float d = length(eye);
          float wide = max(${HALF}, d * uPixel);
          vec3 side = cross(way, eye);
          at.xyz += side / max(length(side), 1e-4) * position.z * wide;
          vSide = position.z;
          // Dicht vor der Kamera verblassen, sonst zieht ein Band quer durchs Bild
          vTint = uTint[int(position.x)] * at.w * at.w * fogAt(at.xyz).a * (${HALF} / wide) * smoothstep(5.0, 22.0, d);
          gl_Position = projectionMatrix * viewMatrix * vec4(at.xyz, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vTint; varying float vSide;
        void main() {
          float x = vSide * vSide;
          float glow = (1.0 - x) * (1.0 - x); float core = exp(-x * 14.0);
          gl_FragColor = vec4(vTint * (1.3 * glow + 1.7 * core) + dot(vTint, vec3(0.34)) * core * 0.5, 1.0);
        }`,
      blending: AdditiveBlending, transparent: true, depthWrite: false, side: DoubleSide,
    }));
    this.object.frustumCulled = false;
    this.object.visible = false;
  }

  /** Höhe des gerechneten Bilds in Bildpunkten. */
  resize(height: number): void {
    this.pixel.value = 1 / height; // halber Bildpunkt je Meter Entfernung bei etwa 90 Grad
  }

  /** Nichts glüht mehr. */
  clear(): void {
    this.heat.fill(0);
    this.alive.fill(0);
    this.object.visible = false;
  }

  /** Einmal je Bild und Gleiter: wo sein Heck ist und ob er boostet. */
  trace(id: number, x: number, y: number, z: number, boosting: boolean, dt: number): void {
    const { past, heat } = this;
    heat[id]! += ((boosting ? 1 : 0) - heat[id]!) * (1 - Math.exp(-(boosting ? 14 : 5) * dt));
    if (!this.alive[id]) {
      if (!boosting) return;
      for (let i = id * POINTS * 4, n = 0; n < POINTS; n++, i += 4) past.set([x, y, z, 0], i);
      this.alive[id] = 1;
    }
    const at = id * POINTS * 4;
    const step = Math.hypot(x - past[at + 4]!, y - past[at + 5]!, z - past[at + 6]!);
    if (step > 10 * APART) { // nach einem Sturz geht es woanders weiter
      this.alive[id] = 0;
      return;
    }
    if (step >= APART) past.copyWithin(at + 4, at, at + (POINTS - 1) * 4);
    past[at] = x;
    past[at + 1] = y;
    past[at + 2] = z;
    past[at + 3] = heat[id]!;
    let hot = 0;
    for (let i = 0; i < POINTS; i++) hot = Math.max(hot, past[at + i * 4 + 3]!);
    if (hot < 0.02) this.alive[id] = 0;
  }

  /** Wählt nach allen `trace` aus, was von hier aus zu sehen ist. */
  show(from: Vector3): void {
    const { past, alive, near, order, at, tint, tints } = this;
    order.length = 0;
    for (let id = 0; id < alive.length; id++) {
      if (!alive[id]) continue;
      const p = id * POINTS * 4;
      near[id] = Math.hypot(past[p]! - from.x, past[p + 1]! - from.y, past[p + 2]! - from.z);
      let k = order.length;
      while (k > 0 && near[order[k - 1]!]! > near[id]!) k--;
      if (k < SHOWN) order.splice(k, 0, id);
      if (order.length > SHOWN) order.length = SHOWN;
    }
    this.object.visible = order.length > 0;
    this.object.geometry.setDrawRange(0, order.length * (POINTS - 1) * 6);
    if (!order.length) return;
    order.forEach((id, r) => {
      const p = id * POINTS * 4;
      const out = r * POINTS * 4;
      at.set(past.subarray(p, p + POINTS * 4), out);
      tint[r]!.copy(tints[id]!);
      // Nach hinten erlischt es gleitend, auch während ein neuer Stützpunkt entsteht
      const part = Math.min(1, Math.hypot(past[p]! - past[p + 4]!, past[p + 1]! - past[p + 5]!, past[p + 2]! - past[p + 6]!) / APART);
      for (let i = 1; i < POINTS; i++) at[out + i * 4 + 3]! *= Math.max(0, 1 - (i - 1 + part) / (POINTS - 2));
    });
  }
}
