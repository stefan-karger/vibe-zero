import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, NoColorSpace, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../render/shading';
import type { Track } from '../../track/track';

/** Breite und Höhe in Metern, Höhe über der Fahrbahn, Abstand vor der Linie, Farbe von Grund und Schrift. */
export interface Sign { wide: number; high: number; up: number; out: number; ground: readonly [number, number, number]; ink: readonly [number, number, number] }
const v3 = (c: readonly number[]): string => `vec3(${c.map((x) => x.toFixed(4)).join(', ')})`;

/** Tafel mit Leuchtschrift, noch ohne Ort. */
export function litSign(text: string, { wide, high, ground, ink }: Pick<Sign, 'wide' | 'high' | 'ground' | 'ink'>): Mesh {
  const canvas = document.createElement('canvas'); canvas.width = 2048; canvas.height = Math.round((2048 * high) / wide); const c = canvas.getContext('2d')!;
  c.fillStyle = '#000'; c.fillRect(0, 0, canvas.width, canvas.height); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 ${canvas.height * 0.78}px Bahnschrift, 'DIN Alternate', 'Segoe UI', system-ui, sans-serif`; c.letterSpacing = '26px'; c.fillText(text.toUpperCase(), canvas.width / 2, canvas.height * 0.54, canvas.width * 0.96);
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
