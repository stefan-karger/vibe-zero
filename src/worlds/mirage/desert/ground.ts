import { BatchedMesh, BufferAttribute, BufferGeometry, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGFormat, ShaderMaterial, UnsignedByteType, type Texture } from 'three';
import type { Track } from '../../../track/track';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../../render/shading';
import { BOUNCE, DAY, SKYLIGHT, SUN, SUNLIGHT } from './air';
import { CITY, Dunes } from './dunes';
import { onShade, SHADE_EDGE, SUNMAP_FRAGMENT, type SunMap } from '../../shared/sunmap';

/**
 * Felder je Kachel längs des Winds und quer dazu. Jede Kachel hat gleich viele, nahe Kacheln sind kleiner. Quer sind es doppelt so
 * viele: So rückt ein schräg laufender Kamm von Zeile zu Zeile höchstens eine Spalte weiter, sonst hätte er dort eine Kerbe.
 */
const N = 24;
const ROWS = 48;
const SIDE = N + 3;
const LINES = ROWS + 3;
/** Kleinste Kachel in Metern, dann die Entfernung zur Strecke, bis zu der jede Größe gilt. */
const LEAF = 256;
const RANGE = [70, 260, 1000, 2600] as const;
/** Das ganze Feld: Mitte in Windrichtung und quer dazu, halbe Kante. */
const FIELD = 8192;

const v3 = (c: readonly number[]): string => `vec3(${c.map((x) => x.toFixed(4)).join(', ')})`;
export const DAYLIGHT = /* glsl */ `
  const vec3 SUN = ${v3([SUN.x, SUN.y, SUN.z])}; const vec3 SUNLIGHT = ${v3(SUNLIGHT)}; const vec3 SKYLIGHT = ${v3(SKYLIGHT)}; const vec3 BOUNCE = ${v3(BOUNCE)};
  /** Himmel von oben, Widerschein des Sands von unten. */
  vec3 ambient(vec3 n) { return mix(BOUNCE, SKYLIGHT, 0.5 + 0.5 * n.y); }`;

/** Sandrippeln als Neigung in zwei Richtungen, nahtlos. Der Wind legt sie quer, Störungen gabeln sie. */
function rippleTexture(): Texture {
  const n = 256; const h = new Float32Array(n * n); const data = new Uint8Array(n * n * 2); const T = Math.PI * 2;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n; const v = y / n;
    const bend = 0.42 * Math.sin(T * (v * 2 + 0.13)) + 0.22 * Math.sin(T * (v * 5 + u + 0.4)) + 0.16 * Math.sin(T * (v * 3 - u * 2)) + 0.07 * Math.sin(T * (v * 11 + u * 3 + 0.7));
    const p = u * 21 + bend; const f = p - Math.floor(p); const full = 0.65 + 0.35 * Math.sin(T * (v * 3 + u * 2 + 0.2)) * Math.sin(T * (u * 3 - v + 0.6));
    h[y * n + x] = (f < 0.68 ? f / 0.68 : (1 - f) / 0.32) * full;
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = h[y * n + ((x + 1) % n)]! - h[y * n + ((x + n - 1) % n)]!; const dy = h[((y + 1) % n) * n + x]! - h[((y + n - 1) % n) * n + x]!;
    data[(y * n + x) * 2] = Math.round(127.5 + 127 * Math.max(-1, Math.min(1, dx * 2.4))); data[(y * n + x) * 2 + 1] = Math.round(127.5 + 127 * Math.max(-1, Math.min(1, dy * 2.4)));
  }
  const t = new DataTexture(data, n, n, RGFormat, UnsignedByteType); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export function sandMaterial(sun: SunMap): ShaderMaterial {
  const lake = `vec2(${turn(CITY.x, CITY.z).map((x) => x.toFixed(1)).join(', ')})`;
  return new ShaderMaterial({
    name: 'sand',
    uniforms: { uAir: shared.uAir, uTime: shared.uTime, uRipple: { value: rippleTexture() }, ...sun.uniforms },
    vertexShader: /* glsl */ `
      attribute vec4 aLook; // Normale und Sonne
      varying vec3 vN; varying vec4 vAt; varying vec4 vView; // vAt: längs und quer zum Wind, Farbton, Sonne. vView: Blick und Luftspiegelung
      ${FOG_VERTEX} ${sun.vertex}
      void main() {
        vN = aLook.xyz; vSun = sunAt(position, vN);
        vec2 at = vec2(dot(position.xz, ${`vec2(${Dunes.wind.map((x) => x.toFixed(6)).join(', ')})`}), dot(position.xz, ${`vec2(${(-Dunes.wind[1]).toFixed(6)}, ${Dunes.wind[0].toFixed(6)})`}));
        float patch_ = sin(at.x / 83.0 + 1.7 * sin(at.y / 141.0)) * sin(at.y / 117.0 + 1.3 * sin(at.x / 190.0));
        vAt = vec4(at, clamp(0.35 + 0.22 * patch_ + position.y * 0.008, 0.0, 1.0), aLook.w); vView = vec4(cameraPosition - position, 0.0); vFog = fogAt(position);
        // Gebiet der Luftspiegelung: der Sand um die Stadt, von weitem und flach gesehen, nur von unten und nicht aus der Senke vor dem Looping. Von dort und von der hohen Brücke aus lägen Pfützen an den Hängen
        float far = length(vView.xyz); vView.w = smoothstep(0.095, 0.050, vView.y / far) * smoothstep(300.0, 700.0, far) * smoothstep(62.0, 54.0, cameraPosition.y) * (1.0 - smoothstep(-900.0, -800.0, cameraPosition.x) * smoothstep(-60.0, -110.0, cameraPosition.z)) * smoothstep(900.0, 860.0, distance(at, ${lake}));
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uRipple; uniform float uTime;
      varying vec3 vN; varying vec4 vAt; varying vec4 vView;
      ${FOG_FRAGMENT} ${DAYLIGHT} ${SUNMAP_FRAGMENT}
      /** Wie builtLit(), die vier Proben verteilen sich aber über das Stück Boden, das der Bildpunkt abdeckt. Sonst zerfiele der Schatten einer fernen Stütze in Punkte. */
      float builtFar() {
        vec2 q = abs(vSun.xy - 0.5); if (max(q.x, q.y) > 0.499) return 1.0;
        vec2 e = 0.8 / vec2(textureSize(uSunMap, 0)); vec3 a = dFdx(vSun); vec3 b = dFdy(vSun); vec3 wide = dot(a.xy, a.xy) > dot(b.xy, b.xy) ? a : b;
        return 0.25 * (textureLod(uSunMap, vSun + vec3(e.x, e.y, 0.0) + 0.375 * wide, 0.0) + textureLod(uSunMap, vSun + vec3(-e.x, e.y, 0.0) - 0.125 * wide, 0.0) + textureLod(uSunMap, vSun + vec3(e.x, -e.y, 0.0) + 0.125 * wide, 0.0) + textureLod(uSunMap, vSun - vec3(e, 0.0) - 0.375 * wide, 0.0));
      }
      void main() {
        float far = length(vView.xyz); vec3 v = vView.xyz / far; float close = exp(-far / 235.0);
        // Rippeln: nahe zu sehen, in der Ferne mittelt die Textur sie weg. An steilen Hängen rutscht der Sand und bleibt glatt
        vec3 up = normalize(vN); float flank = dot(up, SUN);
        // Mal stärker, mal schwächer, damit sich das Muster nirgends sichtbar wiederholt
        vec2 grain = (texture2D(uRipple, vAt.xy / 34.0).rg * 2.0 - 1.0) * smoothstep(0.80, 0.96, up.y) * (0.25 + 0.65 * vAt.z);
        // Im Streiflicht flacher, sonst würden aus den Rippeln schwarze Streifen
        vec2 lean = grain * close * mix(0.06, 0.21, smoothstep(0.10, 0.55, flank));
        vec3 n = normalize(up - vec3(${Dunes.wind[0].toFixed(4)}, 0.0, ${Dunes.wind[1].toFixed(4)}) * lean.x - vec3(${(-Dunes.wind[1]).toFixed(4)}, 0.0, ${Dunes.wind[0].toFixed(4)}) * lean.y);
        // Weit draußen, wo die Karte der Dünenschatten endet, gilt der Wert je Netzpunkt
        vec2 q = abs(vDune.xy - 0.5); float out_ = smoothstep(${SHADE_EDGE.toFixed(2)}, 0.49, max(q.x, q.y)); float above = duneAbove() * (1.0 - out_); float lit = mix(duneLit(above), vAt.w, out_);
        if (lit > 0.0) lit *= builtFar();
        // Tief stehende Sonne: Flächen, die sich ihr zuwenden, werden schnell hell, streifendes Licht bleibt weich
        float sun = max(dot(n, SUN), 0.0); sun = sun / (0.62 + 0.38 * sun);
        vec3 sand = mix(vec3(0.560, 0.262, 0.108), vec3(0.640, 0.345, 0.165), vAt.z);
        // Gegen die Sonne glimmt der Sand, weil jedes Korn nach vorn streut
        float toward = max(dot(-v, SUN), 0.0); toward *= toward; toward *= toward;
        // Im Schatten leuchtet nur der Himmel: kühler, am Kamm noch heller, nach unten hin dunkler
        vec3 shade = ambient(n) * mix(vec3(0.88, 1.00, 1.42) * mix(1.12, 0.66, smoothstep(0.0, 46.0, -above)) * (1.0 + 0.09 * grain.x * close), vec3(1.0), lit);
        vec3 col = sand * (SUNLIGHT * sun * lit + shade) + SUNLIGHT * sand * toward * lit * 0.35 * (1.0 - max(dot(n, v), 0.0));
        // Luftspiegelung: Dort liegt der Himmel wie ein See auf dem Sand, mit scharfem, zerrissenem Ufer. Kommt man näher, weicht er zurück
        if (vView.w > 0.01) {
          float w = textureLod(uRipple, vec2(vAt.x + 6.0 * uTime, vAt.y) / 1500.0, 2.0).r + textureLod(uRipple, vec2(vAt.y, vAt.x - 6.0 * uTime) / 2300.0, 2.0).g - 1.0;
          // Nur wo der Sand eben liegt, Wasser läuft keinen Hang hinauf. Heller, je flacher der Blick und wo die Luft gerade flimmert
          float pond = vView.w * smoothstep(740.0, 640.0, distance(vAt.xy, ${lake}) + 640.0 * w) * smoothstep(0.92, 0.98, up.y);
          float glow = clamp(1.0 - v.y / 0.055, 0.0, 1.0) * 0.6 + 0.4 * smoothstep(0.35, 0.75, texture2D(uRipple, vec2(vAt.x + 11.0 * uTime, vAt.y - 4.0 * uTime) / 210.0).r);
          col = mix(col, mix(vec3(0.24, 0.51, 0.74), vec3(0.46, 0.68, 0.82), glow), 0.92 * smoothstep(0.24, 0.56, pond));
        }
        gl_FragColor = vec4(applyFog(col, vFog), 1.0);
      }`,
  });
}

/** Kacheln des Dünenmeers: nahe der Strecke fein, zum Horizont hin grob. Jede Dünenkante liegt genau auf einer Netzlinie, sonst wäre sie gezackt. */
export function sandTiles(track: Track, dunes: Dunes): BufferGeometry[] {
  const tiles: BufferGeometry[] = [];
  const spots: [number, number][] = []; for (let s = 0; s < track.length; s += 60) { const { x, z } = track.frameAt(s).pos; const [a, b] = turn(x, z); spots.push([a, b]); }
  const middle = turn(-125, 1275);
  const add = (a0: number, b0: number, size: number): void => {
    let d = Infinity; for (const [a, b] of spots) d = Math.min(d, Math.hypot(Math.max(a0 - a, 0, a - a0 - size), Math.max(b0 - b, 0, b - b0 - size)));
    const level = Math.log2(size / LEAF);
    if (level > 0 && (level > RANGE.length || d < RANGE[level - 1]!)) { const h = size / 2; for (const [i, k] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) add(a0 + i * h, b0 + k * h, h); return; }
    tiles.push(tile(dunes, a0, b0, size, d < 200));
  };
  add(middle[0] - FIELD, middle[1] - FIELD, FIELD * 2);
  return tiles;
}

/** Alle Kacheln in einem Netz: ein einziger Zeichenaufruf, und was die Kamera nicht sieht, bleibt trotzdem weg. */
export function sandMesh(tiles: readonly BufferGeometry[], material: ShaderMaterial): BatchedMesh {
  const mesh = new BatchedMesh(tiles.length, tiles.length * SIDE * LINES, tiles.length * (SIDE - 1) * (LINES - 1) * 6, material);
  for (const t of tiles) mesh.addInstance(mesh.addGeometry(t));
  mesh.name = 'sand'; mesh.frustumCulled = false; mesh.renderOrder = 3; return mesh; // nach allem, was ihn verdeckt, aber vor dem Himmel
}

/** Welt in Windrichtung (a) und quer dazu (b). */
const turn = (x: number, z: number): [number, number] => [x * Dunes.wind[0] + z * Dunes.wind[1], z * Dunes.wind[0] - x * Dunes.wind[1]];

/** Zwei Dreiecke je Feld. Läuft ein Kamm schräg hindurch, liegt ihre gemeinsame Kante auf ihm: Von beiden gilt die, die der wahren Höhe in der Mitte näher ist. */
function facets(pos: Float32Array, height: (x: number, z: number) => number): BufferAttribute {
  const idx = new Uint16Array((SIDE - 1) * (LINES - 1) * 6); let q = 0;
  for (let k = 0; k < LINES - 1; k++) for (let i = 0; i < SIDE - 1; i++) {
    const a = k * SIDE + i; const b = a + 1; const c = a + SIDE; const d = c + 1; const mid = (m: number, n: number, o: number): number => (pos[m * 3 + o]! + pos[n * 3 + o]!) / 2; const one = mid(b, c, 1); const two = mid(a, d, 1);
    const turned = Math.abs(one - two) > 0.2 && Math.abs(height(mid(a, d, 0), mid(a, d, 2)) - two) < Math.abs(height(mid(b, c, 0), mid(b, c, 2)) - one);
    idx.set(turned ? [a, c, d, a, d, b] : [a, c, b, b, c, d], q); q += 6;
  }
  return new BufferAttribute(idx, 1);
}

function tile(dunes: Dunes, a0: number, b0: number, size: number, near: boolean): BufferGeometry {
  // Liegt die ganze Kachel auf der Karte der Dünenschatten, braucht sie keinen eigenen Wert für die Sonne
  const mapped = [[a0, b0], [a0 + size, b0], [a0, b0 + size], [a0 + size, b0 + size]].every(([a, b]) => onShade(DAY, a! * Dunes.wind[0] - b! * Dunes.wind[1], a! * Dunes.wind[1] + b! * Dunes.wind[0]));
  const cell = size / N; const line = size / ROWS; const pos = new Float32Array(SIDE * LINES * 3); const look = new Int8Array(SIDE * LINES * 4); const [wx, wz] = Dunes.wind; const E = 0.6; const along = new Float64Array(SIDE);
  for (let k = 1; k < LINES - 1; k++) {
    const b = b0 + (k - 1) * line;
    for (let i = 1; i < SIDE - 1; i++) along[i] = a0 + (i - 1) * cell;
    // Kämme: die zwei Netzpunkte daneben rücken bis dicht an die Kante, einer auf jede Seite
    for (let a = a0; a < a0 + size;) {
      const x = a * wx - b * wz; const z = a * wz + b * wx; const t = dunes.crest(x, z); const c = a + t; if (t <= 0) { a += 90; continue; } if (c >= a0 + size) break;
      // Am Rand der Kachel ist nur einer der beiden beweglich, der liegt dann genau auf dem Kamm
      const i = Math.floor((c - a0) / cell) + 1; if (i === 1) along[2] = c; else if (i === N) along[N] = c; else { along[i] = c - 0.9; along[i + 1] = c + 0.9; }
      a = c + 90;
    }
    for (let i = 1; i <= N + 1; i++) {
      const a = along[i]!; const x = a * wx - b * wz; const z = a * wz + b * wx; const y = dunes.height(x, z, near); const o = k * SIDE + i;
      // Gefälle zu zwei Nachbarn. Am Rand der Kachel kann der Punkt genau auf dem Kamm liegen, dort zählen beide Seiten
      const back = i === 2 || i === N ? E : 0; const run = E + back;
      const dx = (dunes.height(x + E, z, near) - (back ? dunes.height(x - E, z, near) : y)) / run; const dz = (dunes.height(x, z + E, near) - (back ? dunes.height(x, z - E, near) : y)) / run; const l = Math.sqrt(dx * dx + 1 + dz * dz);
      let p = o * 3; pos[p++] = x; pos[p++] = y; pos[p] = z; p = o * 4; look[p++] = (-dx / l) * 127; look[p++] = 127 / l; look[p++] = (-dz / l) * 127; look[p] = mapped ? 127 : 127 * dunes.lit(x, z, y, near);
    }
  }
  // Der äußere Ring hängt als Schürze nach unten und deckt die Fugen zwischen groben und feinen Kacheln
  for (let k = 0; k < LINES; k++) for (let i = 0; i < SIDE; i++) {
    const from = Math.max(1, Math.min(LINES - 2, k)) * SIDE + Math.max(1, Math.min(SIDE - 2, i)); const o = k * SIDE + i; if (from === o) continue;
    pos.set([pos[from * 3]!, pos[from * 3 + 1]! - cell * 0.6, pos[from * 3 + 2]!], o * 3); look.copyWithin(o * 4, from * 4, from * 4 + 4);
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('aLook', new BufferAttribute(look, 4, true)); g.setIndex(facets(pos, (x, z) => dunes.height(x, z, near))); g.computeBoundingSphere();
  return g;
}
