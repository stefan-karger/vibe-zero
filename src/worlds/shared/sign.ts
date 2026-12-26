import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, NoColorSpace, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../render/shading';
import type { Track } from '../../track/track';
import { dashes, frame, glyph } from './glyphs';
import { canWrite, steps, word } from './lettering';

/** Breite und Höhe in Metern, Höhe über der Fahrbahn, Abstand vor der Linie, Farbe von Grund und Schrift. */
export interface Sign { wide: number; high: number; up: number; out: number; ground: readonly [number, number, number]; ink: readonly [number, number, number] }
const v3 = (c: readonly number[]): string => `vec3(${c.map((x) => x.toFixed(4)).join(', ')})`;

/** Tafel mit Leuchtschrift, noch ohne Ort. */
export function litSign(text: string, { wide, high, ground, ink }: Pick<Sign, 'wide' | 'high' | 'ground' | 'ink'>): Mesh {
  const canvas = document.createElement('canvas'); canvas.width = 2048; canvas.height = Math.round((2048 * high) / wide); const c = canvas.getContext('2d')!;
  const name = text.toUpperCase(); const [w, h] = [canvas.width, canvas.height]; if (!canWrite(name)) throw new Error(`Für „${text}“ fehlen Buchstaben`);
  // Wie die Schilder der ersten Stadt: Blockbuchstaben in einem Rahmen mit gekappten Ecken, an beiden Enden ein Zeichen, davor ein Strichband
  const tall = h * 0.52; const long = Math.min(steps(name) * tall * 1.18, w - 2.8 * h); const end = (w - long) / 2;
  c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.fillStyle = c.strokeStyle = c.shadowColor = '#fff'; c.shadowBlur = h * 0.09; word(c, name, w / 2, h / 2, long, tall); c.shadowBlur = 0; word(c, name, w / 2, h / 2, long, tall);
  c.fillStyle = c.strokeStyle = '#8a8a8a'; frame(c, h * 0.09, h * 0.09, w - h * 0.18, h * 0.82, h * 0.035, h * 0.2);
  for (const [k, x] of [h * 0.72, w - h * 0.72].entries()) glyph(c, text.length * 3 + k * 5, x, h / 2, h * 0.46);
  const band = end - 1.6 * h; if (band > h * 0.5) for (const x of [h * 1.25, w - h * 1.25 - band]) dashes(c, text.length, x, h / 2, band, h * 0.07);
  const map = new CanvasTexture(canvas); map.colorSpace = NoColorSpace; map.minFilter = LinearMipmapLinearFilter; map.magFilter = LinearFilter; map.anisotropy = 4;
  const mesh = new Mesh(new PlaneGeometry(wide, high), new ShaderMaterial({
    name: 'schild', uniforms: { uAir: shared.uAir, uText: { value: map } },
    vertexShader: `${FOG_VERTEX} varying vec2 vUv; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vFog = fogAt(w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${FOG_FRAGMENT} uniform sampler2D uText; varying vec2 vUv; void main() { gl_FragColor = vec4(applyFog(mix(${v3(ground)}, ${v3(ink)}, texture2D(uText, vUv).r), vFog), 1.0); }`,
  }));
  mesh.name = 'schild'; return mesh;
}

/** Leuchtschrift auf dem Balken des Starttors, zum Feld hin. */
export function gateSign(track: Track, text: string, sign: Sign): Mesh {
  const { up, out } = sign; const mesh = litSign(text, sign); const f = track.frameAt(0); mesh.position.copy(f.pos).addScaledVector(new Vector3(0, 1, 0), up).addScaledVector(f.tangent, -out); mesh.lookAt(mesh.position.clone().sub(f.tangent)); return mesh;
}
