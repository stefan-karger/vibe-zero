import { BatchedMesh, BufferAttribute, BufferGeometry, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, ShaderMaterial, UnsignedByteType } from 'three';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../../render/shading';
import type { Track } from '../../../track/track';
import { SHADE_EDGE, SUNMAP_FRAGMENT, type SunMap } from '../../shared/sunmap';
import { BOUNCE, MOON, MOONLIGHT, SKYLIGHT } from './air';
import { SEA, type Mountain } from './mountain';
import type { Glow } from './sky';

/** Felder je Kachel. Jede hat gleich viele, nahe Kacheln sind kleiner. Außen hängt eine Schürze. */
const N = 32;
const SIDE = N + 3;
/** Kleinste Kachel in Metern, dann die Entfernung zur Strecke, bis zu der jede Größe gilt. */
const LEAF = 256;
const RANGE = [90, 420, 1500, 3200] as const;
/** Das ganze Feld: Mitte und halbe Kante. */
const FIELD = { x: 756, z: -1425, half: 8192 } as const;

/** Farben des Bodens: Schnee, blankes Gletschereis an Hängen, Fels an Wänden und offenes Meereis. Fahrbahn, Bauten und Streckenplan nutzen sie auch. */
export const SNOW = [0.80, 0.86, 0.93] as const;
export const GLACIER = [0.20, 0.42, 0.56] as const;
export const ROCK = [0.125, 0.140, 0.168] as const;
export const SEA_ICE = [0.075, 0.150, 0.205] as const;

/** Was sich Fahrbahn, Boden und Himmel teilen: Schnee und Risse, Strahlen und Stand des Polarlichts. */
export interface Prints { snow: DataTexture; beams: DataTexture; glow: Glow }

export const v3 = (c: readonly number[]): string => `vec3(${c.map((x) => x.toFixed(4)).join(', ')})`;
/** Licht der Nacht. Jedes Material damit braucht `uGlow`. */
export const MOONSHINE = /* glsl */ `
  uniform float uGlow;
  const vec3 MOON = ${v3([MOON.x, MOON.y, MOON.z])}; const vec3 MOONLIGHT = ${v3(MOONLIGHT)}; const vec3 SKYLIGHT = ${v3(SKYLIGHT)}; const vec3 BOUNCE = ${v3(BOUNCE)};
  /** Himmel von oben, Widerschein des Schnees von unten, Polarlicht vor allem aus Norden. Schwillt es an, färbt es den Schnee von oben. */
  vec3 ambient(vec3 n) { return mix(BOUNCE, SKYLIGHT, 0.5 + 0.5 * n.y) * (0.82 + 0.30 * n.x) + vec3(0.002, 0.034, 0.026) * clamp(0.15 - 0.85 * n.z, 0.0, 1.0) * (1.0 + 0.7 * uGlow) + uGlow * vec3(0.012, 0.031, 0.029) * (0.5 + 0.5 * n.y); }
  /** Was der Schnee im Mondlicht ringsum auf Wände und Unterseiten zurückwirft. */
  vec3 snowlight(vec3 n) { return MOONLIGHT * 0.20 * (0.5 - 0.5 * n.y); }`;

/** Schnee und Eis in einer Textur: Neigung der Windgangeln längs und quer (rg), Risse im Eis (b), weiche Flecken (a). Nahtlos. */
export function snowTexture(): DataTexture {
  const n = 256; let seed = 31; const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const lattice = (cx: number, cy: number): ((u: number, v: number) => number) => {
    const t = Float32Array.from({ length: cx * cy }, rnd); const s = (x: number): number => x * x * (3 - 2 * x);
    return (u, v) => { const x = u * cx; const y = v * cy; const i = Math.floor(x); const k = Math.floor(y); const p = s(x - i); const q = s(y - k); const g = (a: number, b: number): number => t[(b % cy) * cx + (a % cx)]!; return (g(i, k) * (1 - p) + g(i + 1, k) * p) * (1 - q) + (g(i, k + 1) * (1 - p) + g(i + 1, k + 1) * p) * q; };
  };
  // Windgangeln: lange, flache Zungen in Windrichtung, vorn steil abgebrochen
  const [a, b, c, e, m1, m2, m3] = [lattice(5, 22), lattice(11, 46), lattice(26, 90), lattice(4, 7), lattice(4, 4), lattice(9, 9), lattice(21, 21)];
  const h = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n; const v = y / n; h[y * n + x] = (0.55 * a!(u, v) + 0.30 * b!(u, v) + 0.15 * c!(u, v)) * (0.35 + 0.9 * e!(u, v)); }
  // Risse: Grenzen zwischen Schollen
  const spots = Array.from({ length: 26 }, () => [rnd(), rnd()] as const); const crack = (u: number, v: number): number => { let d1 = 9; let d2 = 9; for (const [p, q] of spots) { let dx = Math.abs(u - p); let dy = Math.abs(v - q); dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy); const d = Math.hypot(dx, dy); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; } return d2 - d1; };
  const data = new Uint8Array(n * n * 4); const at = (x: number, y: number): number => h[((y + n) % n) * n + ((x + n) % n)]!; const byte = (x: number): number => Math.round(127.5 + 127 * Math.max(-1, Math.min(1, x)));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n; const v = y / n; const wob = 0.018 * (m3!(u, v) - 0.5) + 0.03 * (m2!(u, v) - 0.5); const gap = crack((u + wob + 1) % 1, (v + wob + 1) % 1);
    data.set([byte((at(x + 1, y) - at(x - 1, y)) * 5), byte((at(x, y + 1) - at(x, y - 1)) * 3.2), Math.round(255 * Math.max(0, 1 - gap / 0.016)), Math.round(255 * (0.5 * m1!(u, v) + 0.32 * m2!(u, v) + 0.18 * m3!(u, v)))], (y * n + x) * 4);
  }
  const t = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

export function groundMaterial(moon: SunMap, { snow, glow }: Prints): ShaderMaterial {
  return new ShaderMaterial({
    name: 'schnee', uniforms: { uAir: shared.uAir, uSnow: { value: snow }, uGlow: glow, ...moon.uniforms },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vAt; varying vec3 vView;
      ${FOG_VERTEX} ${moon.vertex}
      void main() { vN = normal; vSun = sunAt(position, normal); vAt = position; vView = cameraPosition - position; vFog = fogAt(position); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uSnow; varying vec3 vN; varying vec3 vAt; varying vec3 vView;
      ${FOG_FRAGMENT} ${MOONSHINE} ${SUNMAP_FRAGMENT}
      void main() {
        float far = length(vView); vec3 v = vView / far; vec3 up = normalize(vN);
        vec4 fine = texture2D(uSnow, vAt.xz / 46.0); vec4 wide = texture2D(uSnow, vAt.zx / 710.0);
        // Windgangeln: nahe zu sehen, in der Ferne mittelt die Textur sie weg
        // Im Streiflicht und an steilen Hängen flacher, sonst werden daraus Flecken
        vec2 lean = (fine.rg * 2.0 - 1.0) * exp(-far / 260.0) * smoothstep(0.65, 0.94, up.y);
        vec3 n = normalize(up - vec3(lean.x, 0.0, lean.y) * mix(0.08, 0.30, smoothstep(0.08, 0.50, dot(up, MOON))));
        vec2 q = abs(vDune.xy - 0.5); float out_ = smoothstep(${SHADE_EDGE.toFixed(2)}, 0.49, max(q.x, q.y)); // weit draußen, wo die Karte der Schatten endet, zählt nur die Neigung
        float lit = mix(sunny(), 1.0, out_); float moon = max(dot(n, MOON), 0.0); moon = moon / (0.55 + 0.45 * moon);
        // Steile Wände halten keinen Schnee: erst blankes Gletschereis, dann Fels
        float steep = 1.0 - up.y + (wide.a - 0.5) * 0.16 + (fine.a - 0.5) * 0.07;
        float ice = smoothstep(0.17, 0.24, steep); float stone = smoothstep(0.29, 0.36, steep);
        vec3 body = mix(${v3(SNOW)} * (0.90 + 0.16 * wide.a), ${v3(GLACIER)}, ice * 0.8);
        body = mix(body, ${v3(ROCK)} * (0.55 + 0.9 * fine.a), stone);
        // Meereis: dünn überweht, dazwischen dunkle Flächen und Risse
        float sea = smoothstep(${(SEA + 5).toFixed(1)}, ${(SEA + 1).toFixed(1)}, vAt.y); vec4 floe2 = texture2D(uSnow, vec2(vAt.x * 0.8 - vAt.z * 0.6, vAt.x * 0.6 + vAt.z * 0.8) / 1370.0); float bare = sea * smoothstep(0.47, 0.58, 0.55 * wide.a + 0.45 * floe2.a); vec4 floe = texture2D(uSnow, vAt.xz / 520.0);
        body = mix(body, ${v3(SEA_ICE)}, bare); body *= 1.0 - 0.55 * sea * max(floe.b * smoothstep(0.38, 0.56, floe2.a), floe2.b);
        vec3 col = body * (MOONLIGHT * moon * lit + ambient(normalize(up - vec3(lean.x, 0.0, lean.y) * 0.45)) * (0.86 + 0.28 * wide.a));
        // Blankes Eis spiegelt den Himmel, zum Mond hin mit einem Streifen
        float face = max(dot(n, v), 0.0); float edge = 1.0 - face; edge *= edge; float glint = max(dot(reflect(-v, n), MOON), 0.0); glint *= glint; glint *= glint; glint *= glint;
        col += (SKYLIGHT * 0.9 * edge + MOONLIGHT * glint * lit * 0.9) * max(bare, ice * 0.5 * (1.0 - stone));
        gl_FragColor = vec4(applyFog(col, vFog), 1.0);
      }`,
  });
}

/** Kacheln: nahe der Strecke fein, zum Horizont hin grob. */
export function groundTiles(track: Track, mountain: Pick<Mountain, 'height'>): BufferGeometry[] {
  const tiles: BufferGeometry[] = []; const index = facets(); const spots: { x: number; z: number }[] = []; for (let s = 0; s < track.length; s += 60) { const { x, z } = track.frameAt(s).pos; spots.push({ x, z }); }
  const add = (x0: number, z0: number, size: number): void => {
    let d = Infinity; for (const { x, z } of spots) d = Math.min(d, Math.hypot(Math.max(x0 - x, 0, x - x0 - size), Math.max(z0 - z, 0, z - z0 - size)));
    const level = Math.log2(size / LEAF);
    if (level > 0 && (level > RANGE.length || d < RANGE[level - 1]!)) { const h = size / 2; for (const [i, k] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) add(x0 + i * h, z0 + k * h, h); return; }
    tiles.push(tile(mountain, x0, z0, size, index));
  };
  add(FIELD.x - FIELD.half, FIELD.z - FIELD.half, FIELD.half * 2); return tiles;
}

/** Alle Kacheln in einem Netz: ein einziger Zeichenaufruf, und was die Kamera nicht sieht, bleibt trotzdem weg. */
export function groundMesh(tiles: readonly BufferGeometry[], material: ShaderMaterial): BatchedMesh {
  const mesh = new BatchedMesh(tiles.length, tiles.length * SIDE * SIDE, tiles.length * (SIDE - 1) * (SIDE - 1) * 6, material); for (const t of tiles) mesh.addInstance(mesh.addGeometry(t));
  mesh.name = 'schnee'; mesh.frustumCulled = false; mesh.renderOrder = 3; return mesh; // nach allem, was ihn verdeckt, aber vor dem Himmel
}

/** Zwei Dreiecke je Feld, von Feld zu Feld anders herum geteilt: So zieht sich keine Richtung durch den Hang. */
function facets(): BufferAttribute {
  const idx = new Uint16Array((SIDE - 1) * (SIDE - 1) * 6); let q = 0;
  for (let k = 0; k < SIDE - 1; k++) for (let i = 0; i < SIDE - 1; i++) { const a = k * SIDE + i; const b = a + 1; const c = a + SIDE; const d = c + 1; idx.set((i + k) % 2 ? [a, c, d, a, d, b] : [a, c, b, b, c, d], q); q += 6; }
  return new BufferAttribute(idx, 1);
}

function tile(mountain: Pick<Mountain, 'height'>, x0: number, z0: number, size: number, index: BufferAttribute): BufferGeometry {
  // Höhen mit einem Rand rundum, daraus auch die Normalen: So wird jede Stelle nur einmal gerechnet
  const cell = size / N; const h = new Float32Array(SIDE * SIDE); for (let k = 0; k < SIDE; k++) for (let i = 0; i < SIDE; i++) h[k * SIDE + i] = mountain.height(x0 + (i - 1) * cell, z0 + (k - 1) * cell);
  const pos = new Float32Array(SIDE * SIDE * 3); const nrm = new Int8Array(SIDE * SIDE * 4);
  for (let k = 0; k < SIDE; k++) for (let i = 0; i < SIDE; i++) {
    // Der äußere Ring hängt als Schürze nach unten und deckt die Fugen zwischen groben und feinen Kacheln
    const ii = Math.max(1, Math.min(SIDE - 2, i)); const kk = Math.max(1, Math.min(SIDE - 2, k)); const rim = ii !== i || kk !== k; const o = kk * SIDE + ii;
    const dx = (h[o + 1]! - h[o - 1]!) / (2 * cell); const dz = (h[o + SIDE]! - h[o - SIDE]!) / (2 * cell); const l = Math.sqrt(dx * dx + 1 + dz * dz);
    pos.set([x0 + (ii - 1) * cell, h[o]! - (rim ? cell * 0.7 : 0), z0 + (kk - 1) * cell], (k * SIDE + i) * 3); nrm.set([(-dx / l) * 127, 127 / l, (-dz / l) * 127], (k * SIDE + i) * 4);
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('normal', new BufferAttribute(nrm, 4, true)); g.setIndex(index); g.computeBoundingSphere(); return g;
}
