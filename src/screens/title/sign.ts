import { AdditiveBlending, BoxGeometry, CanvasTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, NoColorSpace, PlaneGeometry, ShaderMaterial, type IUniform, type Texture } from 'three';
import type { Track } from '../../track/track';
import type { World } from '../../worlds/types';

/** Breite des Schriftzugs in Metern. */
const WORD = 27;
/** Der Schriftzug aus wordmark-plain.svg: Höhe je Breite. Auf der Textur bleibt um ihn Platz für den Schein, in Breiten und Höhen des Schriftzugs. */
const SHAPE = 108 / 755.2;
const ROOM = { wide: 1.24, high: 1.95 } as const;
/** Dann zündet das Neon, da ist die Blende halb offen. Und so lange braucht es dafür, in Sekunden. */
const DARK = 0.35;
const STRIKE = 0.8;

/** Der Name des Spiels als Neonschild am Starttor, links Cyan, rechts Pink. Hängt vor der Tafel, die dort im Rennen zu sehen ist. */
export class GateSign {
  readonly object = new Group();
  /** Der Schriftzug ist geladen. Kommt er nicht, bleibt die Tafel vom Rennen zu sehen. */
  readonly ready: Promise<void>;
  private readonly power: IUniform<number> = { value: 0 };
  private readonly board = new Mesh(new BoxGeometry(1, 1, 0.3), new MeshBasicMaterial({ color: 0x04050b }));

  constructor() {
    const word = wordTexture();
    const neon = new Mesh(new PlaneGeometry(WORD * ROOM.wide, WORD * SHAPE * ROOM.high), new ShaderMaterial({
      name: 'neon', uniforms: { uWord: { value: word.texture }, uPower: this.power }, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D uWord; uniform float uPower; varying vec2 vUv;
        void main() {
          vec4 t = texture2D(uWord, vUv); // Rot = Buchstaben, Grün = Schein darum
          vec3 tint = mix(vec3(0.10, 1.05, 1.35), vec3(1.45, 0.08, 0.72), smoothstep(0.44, 0.54, vUv.x));
          gl_FragColor = vec4((t.r * (vec3(1.5) + tint * 0.9) + t.g * tint * 0.55) * uPower, 1.0);
        }`,
    }));
    neon.name = 'neon';
    this.object.visible = false;
    this.ready = word.ready.then(() => { this.object.visible = true; }, () => {});
    neon.position.z = 0.3;
    this.object.add(this.board, neon);
  }

  hang(track: Track, { high, out, wide, tall }: World['gate']): void {
    const { pos, tangent } = track.frameAt(0);
    const { object } = this;
    this.board.scale.set(wide, tall, 1);
    object.position.copy(pos).addScaledVector(tangent, -out);
    object.position.y += high;
    object.lookAt(object.position.clone().sub(tangent));
  }

  /** Zündet beim ersten Anblick mit zwei kurzen Aussetzern und brennt dann fast ruhig. `age` = seit er zu sehen ist, in Sekunden. `still` lässt beides weg. */
  update(age: number, time: number, still: boolean): void {
    if (still) {
      this.power.value = 1;
      return;
    }
    const lit = age - DARK;
    const dip = (at: number, over: number): number => (lit > at && lit < at + over ? 0.12 : 1);
    this.power.value = Math.max(0, Math.min(1, lit / 0.12)) * (lit < STRIKE ? dip(0.2, 0.09) * dip(0.48, 0.14) : 1) * (1 + 0.03 * Math.sin(time * 9.1));
  }
}

function wordTexture(): { texture: Texture; ready: Promise<void> } {
  const width = 2048;
  const height = Math.round((width / ROOM.wide) * SHAPE * ROOM.high);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = NoColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 4;
  const image = new Image();
  image.src = 'wordmark-plain.svg';
  const ready = image.decode().then(() => {
    const g = canvas.getContext('2d')!;
    const w = width / ROOM.wide;
    const h = w * SHAPE;
    const letters = (color: string): HTMLCanvasElement => sheet(width, height, (c) => {
      c.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
      c.globalCompositeOperation = 'source-in';
      c.fillStyle = color;
      c.fillRect(0, 0, width, height);
    });
    const green = letters('#0f0');
    g.fillStyle = '#000';
    g.fillRect(0, 0, width, height);
    g.globalCompositeOperation = 'lighter';
    g.drawImage(letters('#f00'), 0, 0);
    g.drawImage(soft(green, 16), 0, 0, width, height);
    g.globalAlpha = 0.63;
    g.drawImage(soft(green, 46), 0, 0, width, height);
    texture.needsUpdate = true;
  });
  return { texture, ready };
}

function sheet(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  return canvas;
}

/** Weichgezeichnet und auf ein Viertel verkleinert. Safari kennt keine Filter auf der Leinwand, darum aus versetzten Kopien: erst quer, dann hoch. */
function soft(source: HTMLCanvasElement, blur: number): HTMLCanvasElement {
  const width = source.width / 4;
  const height = Math.round(source.height / 4);
  const taps = Array.from({ length: 13 }, (_, i) => (i - 6) * 0.42);
  const sum = taps.reduce((s, t) => s + Math.exp(-t * t / 2), 0);
  const pass = (from: HTMLCanvasElement, across: number, down: number): HTMLCanvasElement => sheet(width, height, (c) => {
    c.globalCompositeOperation = 'lighter';
    for (const t of taps) {
      c.globalAlpha = Math.exp(-t * t / 2) / sum;
      c.drawImage(from, t * across, t * down, width, height);
    }
  });
  return pass(pass(source, blur / 4, 0), 0, blur / 4);
}
