import { BufferAttribute, BufferGeometry, Matrix4, Mesh, ShaderMaterial } from 'three';
import type { Track } from '../track/track';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from './shading';

/** Abstand der drei Paare von der Mitte und Höhe über der Fahrbahn, in Metern. Sie hängen unter der Schrift am Starttor. */
const ACROSS = [14.2, 9, 3.8] as const;
const HEIGHT = 20.2;
const SIZE = 1.95;
const GO_SECONDS = 2.2;

/**
 * Startampel am ersten Lichtbogen: drei Paare Pfeile, die zur Mitte zeigen. Sie zünden von außen nach innen in Bernstein,
 * dann springt alles auf Grün. Ein Netz, ein Zeichenaufruf.
 */
export class StartLights {
  readonly object: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly lamps = { value: 0 };
  private readonly go = { value: 0 };

  constructor(track: Track) {
    const pos: number[] = [];
    const pair: number[] = [];
    // Viereck aus vier Ecken gegen den Uhrzeigersinn, `lamp` -1 = dunkler Halter
    const quad = (p: readonly (readonly [number, number, number])[], lamp: number): void => {
      for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...p[i]!); pair.push(lamp); }
    };
    const box = (x: number, y: number, w: number, h: number): void => {
      const [a, b, c, d, z0, z1] = [x - w, x + w, y - h, y + h, 0.2, 0.9];
      quad([[a, c, z1], [b, c, z1], [b, d, z1], [a, d, z1]], -1);
      quad([[b, c, z0], [a, c, z0], [a, d, z0], [b, d, z0]], -1);
      quad([[a, c, z0], [a, c, z1], [a, d, z1], [a, d, z0]], -1);
      quad([[b, c, z1], [b, c, z0], [b, d, z0], [b, d, z1]], -1);
      quad([[a, c, z0], [b, c, z0], [b, c, z1], [a, c, z1]], -1);
    };
    ACROSS.forEach((x, k) => {
      for (const side of [-1, 1]) {
        box(side * x, HEIGHT, 2.5, 2.35);
        for (const q of [-1.6, 1.6]) box(side * x + q, HEIGHT + 3.3, 0.14, 1.1);
        // Zwei schräge Balken je Pfeil, Spitze zur Mitte
        const at = (u: number, v: number): [number, number, number] => [side * (x - u * SIZE), HEIGHT + v * SIZE, 1.0];
        for (const up of [1, -1]) {
          const c: [number, number, number][] = [at(0.75, 0), at(0.05, 0), at(-0.75, up * 0.95), at(-0.05, up * 0.95)];
          quad(side * up > 0 ? c : [...c].reverse(), k);
        }
      }
    });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('aPair', new BufferAttribute(new Float32Array(pair), 1));
    const f = track.frameAt(0);
    // +z zeigt den wartenden Gleitern entgegen
    g.applyMatrix4(new Matrix4().makeBasis(f.right, f.up, f.tangent.clone().negate()).setPosition(f.pos.clone().addScaledVector(f.tangent, -1.6)));
    this.object = new Mesh(g, new ShaderMaterial({
      name: 'ampel',
      uniforms: { uAir: shared.uAir, uLamps: this.lamps, uGo: this.go },
      vertexShader: /* glsl */ `
        attribute float aPair; uniform float uLamps; uniform float uGo; varying vec3 vC;
        ${FOG_VERTEX}
        void main() {
          vec3 dark = vec3(0.020, 0.023, 0.032);
          float lit = step(aPair + 0.5, uLamps);
          vec3 lamp = mix(vec3(0.055, 0.075, 0.095), vec3(3.4, 1.45, 0.16), lit);
          lamp = mix(lamp, vec3(0.35, 3.6, 1.25), uGo);
          vC = aPair < -0.5 ? dark : lamp;
          vFog = fogAt(position);
          gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC;
        ${FOG_FRAGMENT}
        void main() { gl_FragColor = vec4(applyFog(vC, vFog), 1.0); }`,
    }));
    this.object.name = 'ampel';
    this.object.matrixAutoUpdate = false;
  }

  /** `lamps` 0 bis 3, `since` = Sekunden seit Grün, negativ davor. Nach dem Start geht die Ampel aus. */
  update(lamps: number, since: number): void {
    const go = since < 0 ? 0 : Math.max(0, Math.min(1, (GO_SECONDS - since) * 2));
    this.go.value = go;
    this.lamps.value = since < 0 ? lamps : 0;
  }
}
