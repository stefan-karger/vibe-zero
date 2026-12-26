import {
  BufferAttribute, BufferGeometry, ClampToEdgeWrapping, CustomBlending, DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, OneFactor,
  OneMinusSrcAlphaFactor, RedFormat, ShaderMaterial, Vector4, ZeroFactor, type Matrix4, type Vector3,
} from 'three';
import { createFrame, createSurfacePoint, isTube, type Track, type TrackLocal } from '../track/track';
import { FOG_VERTEX, shared } from './shading';

/** Eine Lichtquelle am Himmel, die auf der Fahrbahn Schatten wirft. */
export interface Sun {
  /** Richtung zum Licht. */
  dir: Vector3;
  /** Ihr Anteil am Licht auf der Fahrbahn: So viel fehlt im Schatten. */
  share: number;
  /** Liegt die Fahrbahn an dieser Bogenlänge in ihrem Licht? 0 = im Schatten eines Bauwerks. */
  lit(s: number): number;
}

/** Zahlen je Schatten: Ort und Höhe des Gleiters darüber, Normale und Wölbung quer, Fahrtrichtung und Wölbung längs, dann Querlage, halbe Breite, Drehung und Umriss mit Licht. */
export const SPOT = 16;
/** So weit vor und hinter dem Gleiter wird die Fahrbahn abgetastet, in Metern: etwa seine halbe Länge. */
const REACH = 6;
/** Die Fahrbahn besteht aus ebenen Stücken. So weit weichen sie von der gedachten Fläche ab: immer, und je nach Wölbung mal dem Quadrat ihrer Länge, längs 8 m. */
export const FLAT = 0.05;
export const FACET = 0.13;
/** Je Meter, den der Schatten der Sonne zur Seite rückt, zählt er um so viel näher an der Kamera: Weiter außen weicht die Fahrbahn stärker von der gedachten Fläche ab. */
export const SLANT = 0.06;
/** Mehr nie, in Metern: Darüber schwebt schon der Rumpf, und den dunkelt er nicht ab. */
export const LIFT = 0.8;
/** So hoch über der Fahrbahn wirft ein Gleiter keinen Schatten mehr. */
const HIGH = 26;

/** Findet zu einem Gleiter die Stelle auf der Fahrbahn, über der er schwebt. */
export class Footing {
  sun: Sun | null = null;
  private readonly track: Track;
  private readonly local: TrackLocal = { s: 0, u: 0, h: 0, frame: createFrame() };
  private readonly spot = createSurfacePoint();
  private readonly fore = createSurfacePoint();
  private readonly aft = createSurfacePoint();
  private readonly frame = createFrame();
  private readonly out = new Float32Array(SPOT);
  private readonly pos = { x: 0, y: 0, z: 0 } as Vector3;

  constructor(track: Track) { this.track = track; }

  /** `at` = Lage des Gleiters in der Welt, `hint` = seine letzte Bogenlänge. Null, wenn unter ihm keine Fahrbahn ist. Das Ergebnis gilt bis zum nächsten Aufruf. */
  under({ elements: m }: Matrix4, hint: number): Float32Array | null {
    const { track, local, spot, fore, aft, out, pos, sun } = this; pos.x = m[12]!; pos.y = m[13]!; pos.z = m[14]!;
    if (pos.y < -5e4) return null; // so weit unten warten alle, die gerade nicht zu sehen sind
    const { frame, s, u, h } = track.locate(pos, hint, local);
    const round = isTube(frame); const half = frame.width / 2;
    if (!(h > -0.6 && h < HIGH) || (!round && Math.abs(u) > half + 3) || track.zoneAt('gap', s)) return null;
    const { pos: p, normal: n, lateral: r } = track.surface(frame, u, 0, spot); const t = frame.tangent;
    if (track.zoneAt('gap', s + REACH) || track.zoneAt('gap', s - REACH)) return null; // sonst ragte er über die Kante
    track.surface(track.frameAt(s + REACH, this.frame), u, 0, fore); track.surface(track.frameAt(s - REACH, this.frame), u, 0, aft); const a = fore.pos.sub(p); const b = aft.pos.sub(p); const far = a.distanceTo(b) / 2;
    const ahead = -(m[8]! * t.x + m[9]! * t.y + m[10]! * t.z); const aside = -(m[8]! * r.x + m[9]! * r.y + m[10]! * r.z);
    out[0] = p.x; out[1] = p.y; out[2] = p.z; out[3] = Math.max(0, h);
    out[4] = n.x; out[5] = n.y; out[6] = n.z; out[7] = frame.curl / frame.width;
    // Fahrtrichtung und Wölbung so, dass die Fläche durch beide Punkte geht: Beim Übergang in eine Röhre hebt oder senkt sich der Rand anders als die Mitte
    const k = 1 / (2 * far); out[8] = (a.x - b.x) * k; out[9] = (a.y - b.y) * k; out[10] = (a.z - b.z) * k; out[11] = (a.dot(n) + b.dot(n)) / (far * far);
    out[12] = u; out[13] = round ? -half : half; out[14] = Math.atan2(aside, ahead); out[15] = sun ? 0.99 * Math.max(0, Math.min(1, sun.lit(s))) : 0;
    return out;
  }
}

/** Raster der Umrisse: Kantenlänge einer Zelle in Metern, Zellen quer und längs. Der Gleiter steht in der Mitte. */
export const CELL = 0.15;
export const ACROSS = 64;
export const ALONG = 96;
/** So weich ist der Rand, Standardabweichung in Metern. */
const SOFT = 0.5;
/** Mehr Gleiterformen als diese gibt es nicht. */
const FORMS = 8;

/** Umriss eines Gleiters von oben, weichgezeichnet, 0 bis 255 je Zelle. Zeilen von vorn nach hinten. */
export function silhouette(mesh: BufferGeometry): Uint8Array {
  const at = mesh.getAttribute('position'); const index = mesh.getIndex(); const n = index?.count ?? at.count; const hit = new Float32Array(ACROSS * ALONG);
  const x = (i: number): number => at.getX(index ? index.getX(i) : i) / CELL + ACROSS / 2; const z = (i: number): number => at.getZ(index ? index.getX(i) : i) / CELL + ALONG / 2;
  for (let i = 0; i + 2 < n; i += 3) {
    const [ax, az, bx, bz, cx, cz] = [x(i), z(i), x(i + 1), z(i + 1), x(i + 2), z(i + 2)]; const area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax); if (Math.abs(area) < 1e-6) continue;
    for (let k = Math.max(0, Math.floor(Math.min(az, bz, cz))); k <= Math.min(ALONG - 1, Math.max(az, bz, cz)); k++) for (let j = Math.max(0, Math.floor(Math.min(ax, bx, cx))); j <= Math.min(ACROSS - 1, Math.max(ax, bx, cx)); j++) {
      const p = j + 0.5; const q = k + 0.5; const u = ((bx - ax) * (q - az) - (bz - az) * (p - ax)) / area; const v = ((p - ax) * (cz - az) - (q - az) * (cx - ax)) / area;
      if (u >= 0 && v >= 0 && u + v <= 1) hit[k * ACROSS + j] = 1;
    }
  }
  const reach = Math.ceil((3 * SOFT) / CELL); const bell = Array.from({ length: 2 * reach + 1 }, (_, i) => Math.exp(-0.5 * (((i - reach) * CELL) / SOFT) ** 2)); const sum = bell.reduce((a, b) => a + b);
  const blur = (from: Float32Array, step: number, rows: boolean): Float32Array => from.map((_, o) => {
    const place = rows ? Math.floor(o / ACROSS) : o % ACROSS; const end = rows ? ALONG : ACROSS; let got = 0;
    for (let i = -reach; i <= reach; i++) if (place + i >= 0 && place + i < end) got += from[o + i * step]! * bell[i + reach]!;
    return got / sum;
  });
  const soft = blur(blur(hit, 1, false), ACROSS, true);
  // Der Rand bleibt leer, sonst zöge sich dort ein Streifen bis zum Ende der Fläche
  return Uint8Array.from(soft, (v, o) => { const j = o % ACROSS; const k = Math.floor(o / ACROSS); return j && k && j < ACROSS - 1 && k < ALONG - 1 ? Math.round(255 * v) : 0; });
}

/** Alle Umrisse in einem Bild, für jede Form eine Lage. */
const layers = new Map<object, number>();
const outlines = new DataArrayTexture(new Uint8Array(ACROSS * ALONG * FORMS), ACROSS, ALONG, FORMS);
Object.assign(outlines, { format: RedFormat, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, generateMipmaps: true, unpackAlignment: 1 });

/** Lage dieser Form. Beim ersten Mal wird ihr Umriss aus dem Netz gerechnet, das dauert rund eine Millisekunde. */
export function outline(form: object, mesh: BufferGeometry): number {
  const known = layers.get(form); if (known !== undefined) return known;
  const layer = layers.size; if (layer >= FORMS) throw new Error('Zu viele Gleiterformen');
  layers.set(form, layer); (outlines.image.data as Uint8Array).set(silhouette(mesh), layer * ACROSS * ALONG); outlines.needsUpdate = true;
  return layer;
}

/** Netz je Schatten: Felder quer und längs, damit er sich in Röhren und Kuppen an die Fahrbahn schmiegt. */
const GRID = [6, 4] as const;

/** Tiefste Stelle unter dem Rumpf, als Anteil des Lichts, das dort fehlt. */
const CORE = 0.88;

/**
 * Weiche Schatten der Gleiter auf der Fahrbahn: direkt unter dem Rumpf, weil er den Himmel und die Lichter verdeckt, und wo eine Sonne
 * steht, noch einer auf ihrer abgewandten Seite. Ein Zeichenaufruf für die ganze Flotte. Die Lagen gehen als Uniforms zur Grafikkarte, siehe Sparks.
 */
export class Shadows {
  readonly object: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly spots: Float32Array;
  private readonly light = new Vector4();

  constructor(count: number) {
    this.spots = new Float32Array(count * SPOT); const corner: number[] = []; const index: number[] = []; const [w, d] = GRID;
    for (let n = 0; n < count; n++) {
      const first = corner.length / 3; for (let k = 0; k <= d; k++) for (let i = 0; i <= w; i++) corner.push(i / w, k / d, n);
      for (let k = 0; k < d; k++) for (let i = 0; i < w; i++) { const a = first + k * (w + 1) + i; index.push(a, a + 1, a + w + 1, a + 1, a + w + 2, a + w + 1); }
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(corner), 3)); g.setIndex(index);
    this.object = new Mesh(g, new ShaderMaterial({
      name: 'schatten', transparent: true, depthWrite: false, // nur von oben: Durch die dünne Haut einer Röhre soll er nicht nach außen scheinen
      // Dunkelt nur ab, was schon da ist. Den Alphakanal lässt er in Ruhe
      blending: CustomBlending, blendSrc: ZeroFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
      uniforms: { uAir: shared.uAir, uSpot: { value: this.spots }, uSun: { value: this.light }, uShape: { value: outlines } },
      vertexShader: /* glsl */ `
        uniform vec4 uSpot[${count * 4}]; uniform vec4 uSun;
        varying vec4 vAt; varying vec3 vDark; varying vec3 vEdge; flat varying float vForm;
        ${FOG_VERTEX}
        const vec2 HALF = vec2(${((ACROSS * CELL) / 2).toFixed(3)}, ${((ALONG * CELL) / 2).toFixed(3)});
        void main() {
          int k = int(position.z) * 4; vec4 p = uSpot[k]; vec4 a = uSpot[k + 1]; vec4 b = uSpot[k + 2]; vec4 c = uSpot[k + 3];
          vec3 n = a.xyz; vec3 t = b.xyz; vec3 r = normalize(cross(t, n)); float h = p.w;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vAt = vec4(0.0); vDark = vec3(0.0); vEdge = vec3(0.0); vFog = vec4(0.0); vForm = floor(c.w); if (dot(n, n) < 0.5) return;
          // Schatten der Sonne: Je höher er schwebt, desto weiter liegt er zur Seite
          float up = dot(uSun.xyz, n); vec2 off = -vec2(dot(uSun.xyz, r), dot(uSun.xyz, t)) * h / max(up, 0.1); float away = length(off);
          float sunny = uSun.w * fract(c.w) * smoothstep(0.06, 0.2, up) * smoothstep(16.0, 9.0, away); if (sunny <= 0.0) off = vec2(0.0);
          float co = cos(c.z); float si = sin(c.z); vec2 half2 = vec2(abs(co) * HALF.x + abs(si) * HALF.y, abs(si) * HALF.x + abs(co) * HALF.y);
          vec2 q = mix(min(vec2(0.0), off) - half2, max(vec2(0.0), off) + half2, position.xy);
          vec3 w = p.xyz + r * q.x + t * q.y + n * 0.5 * (a.w * q.x * q.x + b.w * q.y * q.y);
          mat2 turn = mat2(co, -si, -si, -co); vAt = vec4(turn * q, turn * (q - off)) / (2.0 * HALF.xyxy) + 0.5;
          vFog = fogAt(w); float low = max(h - 1.6, 0.0) / 3.2;
          vDark = vec3(${CORE.toFixed(2)} / (1.0 + low * low), sunny, 1.2 * log2(1.0 + low)) * vec3(vFog.a, vFog.a, 1.0);
          vEdge = vec3(c.x + q.x, abs(c.y), c.y);
          vec4 at = viewMatrix * vec4(w, 1.0); gl_Position = projectionMatrix * at;
          // Die Fahrbahn besteht aus ebenen Stücken und ragt in Röhren über die gedachte Fläche. Darum zählt eine Tiefe, die um so viel vor ihr liegt
          float cell = vEdge.y / 7.0; float lift = min(${LIFT}, ${FLAT} + ${FACET} * (cell * cell * abs(a.w) + 64.0 * abs(b.w)) + ${SLANT} * length(off));
          vec3 eye = cameraPosition - w; float far = length(eye); float near = 1.0 - min(0.5, lift / max(abs(dot(eye, n)), 0.05 * far));
          at.xyz *= near; vec4 front = projectionMatrix * at; gl_Position.z = front.z / front.w * gl_Position.w;
        }`,
      fragmentShader: /* glsl */ `
        uniform mediump sampler2DArray uShape; varying vec4 vAt; varying vec3 vDark; varying vec3 vEdge; varying vec4 vFog; flat varying float vForm;
        void main() {
          float core = texture(uShape, vec3(vAt.xy, vForm), vDark.z).r * vDark.x; float sun = vDark.y > 0.0 ? texture(uShape, vec3(vAt.zw, vForm), vDark.z).r * vDark.y : 0.0;
          float road = vEdge.z < 0.0 ? 1.0 : smoothstep(0.0, 0.12, vEdge.y - abs(vEdge.x));
          gl_FragColor = vec4(0.0, 0.0, 0.0, (1.0 - (1.0 - core) * (1.0 - sun)) * road);
        }`,
    }));
    this.object.name = 'schatten'; this.object.frustumCulled = false; this.object.matrixAutoUpdate = false;
    this.object.renderOrder = -0.5; // nach den Streifen auf der Fahrbahn, vor allem, was darüber leuchtet
  }

  /** Legt einen Schatten hin. `spot` von Footing.under(), null nimmt ihn weg. */
  set(slot: number, spot: Float32Array | null, form: number, sun: Sun | null): void {
    const { spots, light } = this; const o = slot * SPOT; if (!spot) { spots.fill(0, o, o + SPOT); return; }
    spots.set(spot, o); spots[o + 15] = form + spot[15]!; if (sun) light.set(sun.dir.x, sun.dir.y, sun.dir.z, sun.share); else light.set(0, 0, 0, 0);
  }
}
