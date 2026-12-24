import { ClampToEdgeWrapping, DataTexture, LinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector3 } from 'three';
import { createFrame, type Track, type TrackLocal } from '../../../track/track';
import { FOCAL, type Batch } from './batch';
import type { City } from './kit';

/**
 * Lichttafel: was der nasse Asphalt spiegelt. Die Umgebung der Strecke wird auf zwei Kästen um die Fahrbahn abgewickelt,
 * einen nahen für Masten, Bögen und Tore und einen weiten für Schilder an Häusern. Waagerecht liegt die Strecke,
 * senkrecht der Umfang: linke Wand von unten nach oben, Decke, rechte Wand nach unten.
 *
 * Jeder Kasten hat fünf Stufen für fünf Entfernungen des Betrachters. Ein Schild quer zur Fahrt ist von weit weg auf der
 * Wand viel breiter zu sehen als aus der Nähe, und was hinter der Wand steht, rückt mit der Entfernung nach vorn.
 * Jede Stufe ist halb so breit wie die vorige: die feinste füllt einen Block allein, alle anderen teilen sich den nächsten.
 */
export const GLOW = {
  columns: 4096, rows: 32, levels: 5,
  /** Abstand der Seitenwand von der Fahrbahnkante und Höhe der Decke in Metern. */
  boxes: [{ side: 10, top: 30 }, { side: 32, top: 60 }],
  /** Entfernung des Betrachters in der feinsten Stufe, jede weitere verdoppelt sie. */
  near: 21,
  /** Größte darstellbare Helligkeit. Gespeichert wird die Wurzel. */
  peak: 2,
} as const;

/** Augenhöhe der Kamera über der Fahrbahn. */
const EYE = 3.6;
const TOTAL = GLOW.boxes.length * 2 * GLOW.rows;
/** Spalten zwischen zwei Stufen. Darin steht der Anschluss über die Startlinie. */
const GAP = 8;

/** Lage einer Stufe in der Tafel: erste Spalte, Breite und Zeile, in der sie beginnt. */
export function glowPart(box: number, k: number): { x: number; width: number; y: number } {
  const { columns, rows } = GLOW;
  return { x: k ? columns * (1 - 2 ** (1 - k)) + GAP * k : 0, width: columns / 2 ** k, y: (box * 2 + (k ? 1 : 0)) * rows };
}

/** Sammelt das Licht aller nahen Flächen der Stadt. `atlas` sind die Bildpunkte, aus denen auch die Stadt gezeichnet wird. */
export function gatherGlow(track: Track, city: City, batches: readonly Batch[], atlas: Uint8Array, size: number): Float32Array {
  const { columns, rows, levels, boxes } = GLOW; const L = track.length; const parts = boxes.map((_, box) => Array.from({ length: levels }, (_, k) => glowPart(box, k)));
  const out = new Float32Array(columns * TOTAL * 3);
  const at: TrackLocal = { s: 0, u: 0, h: 0, frame: createFrame() }; const c = new Vector3(); const last = new Vector3(Infinity); const spot = new Vector3(Infinity); let hint = 0; let away = true;
  const n = new Vector3(); const e1 = new Vector3(); const e2 = new Vector3(); const d = new Vector3();
  const local = new Float32Array(9); // s, u, h der drei Ecken
  const sq = (x: number): number => (x / 255) ** 2;
  const eyes = Array.from({ length: levels }, (_, k) => GLOW.near * 2 ** k); const fades = eyes.map((d) => Math.exp(-d / 330));

  for (const b of batches) for (let i = 0; i < b.iCount; i += 3) {
    const v = [b.index[i]!, b.index[i + 1]!, b.index[i + 2]!] as const; const p = v[0] * 4;
    const ia = (b.a[p + 3]! / 255) * 8; const ib = (b.b[p + 3]! / 255) * 8; if (ia + ib < 0.05) continue;
    const P = b.pos; const [i0, i1, i2] = [v[0] * 3, v[1] * 3, v[2] * 3];
    c.set((P[i0]! + P[i1]! + P[i2]!) / 3, (P[i0 + 1]! + P[i1 + 1]! + P[i2 + 1]!) / 3, (P[i0 + 2]! + P[i1 + 2]! + P[i2 + 2]!) / 3);
    // Benachbarte Flächen teilen sich Streckenstelle und Bezugssystem
    if (c.distanceToSquared(last) > 900) { const q = city.nearest(c.x, c.z); last.copy(c); spot.set(Infinity, 0, 0); hint = q.s; away = q.d > 150; }
    if (away) continue;
    if (c.distanceToSquared(spot) > 100) { track.locate(c, hint, at); hint = at.s; spot.copy(c); }
    const f = at.frame; const half = f.width / 2; d.subVectors(c, spot); const cs = at.s + d.dot(f.tangent); const cu = at.u + d.dot(f.right); const ch = at.h + d.dot(f.up);
    if (Math.abs(cu) > half + 75 || ch < -30 || ch > 170) continue;
    e1.set(P[i1]! - P[i0]!, P[i1 + 1]! - P[i0 + 1]!, P[i1 + 2]! - P[i0 + 2]!); e2.set(P[i2]! - P[i0]!, P[i2 + 1]! - P[i0 + 1]!, P[i2 + 2]! - P[i0 + 2]!);
    n.crossVectors(e1, e2); const area = n.length() / 2; if (area < 0.05) continue; n.divideScalar(area * 2);
    const ns = n.dot(f.tangent); const nu = n.dot(f.right); const nh = n.dot(f.up);
    for (let k = 0; k < 3; k++) { const j = v[k]! * 3; d.set(P[j]! - c.x, P[j + 1]! - c.y, P[j + 2]! - c.z); local[k * 3] = cs + d.dot(f.tangent); local[k * 3 + 1] = cu + d.dot(f.right); local[k * 3 + 2] = ch + d.dot(f.up); }
    // Rund alle drei Meter eine Probe
    const long = Math.sqrt(Math.max(e1.lengthSq(), e2.lengthSq(), e1.distanceToSquared(e2))); const m = Math.min(24, Math.max(1, Math.ceil(long / 3))); const share = area / (m * m);
    const layer = b.body[p + 3]! * size * size * 4; const [t0, t1, t2] = [v[0] * 2, v[1] * 2, v[2] * 2];
    const A = [sq(b.a[p]!) * ia, sq(b.a[p + 1]!) * ia, sq(b.a[p + 2]!) * ia] as const; const B = [sq(b.b[p]!) * ib, sq(b.b[p + 1]!) * ib, sq(b.b[p + 2]!) * ib] as const;
    for (let y = 0; y < m; y++) for (let x = 0; x < 2 * (m - y) - 1; x++) {
      // Schwerpunkt des Teildreiecks: gerade x stehen aufrecht, ungerade auf der Spitze
      const up = (x & 1) === 0; const w1 = ((x >> 1) + (up ? 1 / 3 : 2 / 3)) / m; const w2 = (y + (up ? 1 / 3 : 2 / 3)) / m; const w0 = 1 - w1 - w2;
      const h = local[2]! * w0 + local[5]! * w1 + local[8]! * w2; if (h < 0.3) continue;
      const tu = b.uv[t0]! * w0 + b.uv[t1]! * w1 + b.uv[t2]! * w2; const tv = b.uv[t0 + 1]! * w0 + b.uv[t1 + 1]! * w1 + b.uv[t2 + 1]! * w2;
      const px = layer + ((Math.floor((tv - Math.floor(tv)) * size) & (size - 1)) * size + (Math.floor((tu - Math.floor(tu)) * size) & (size - 1))) * 4;
      const r = atlas[px]! / 255; const g = atlas[px + 1]! / 255; if (r * ia + g * ib < 0.05) continue;
      splat(local[0]! * w0 + local[3]! * w1 + local[6]! * w2, local[1]! * w0 + local[4]! * w1 + local[7]! * w2, h, half, A[0] * r + B[0] * g, A[1] * r + B[1] * g, A[2] * r + B[2] * g);
    }

    /** Trägt eine Probe in alle Stufen des passenden Kastens ein. */
    function splat(s: number, u: number, h: number, half: number, r: number, g: number, bl: number): void {
      const box = Math.abs(u) - half < 22 && h < 48 ? 0 : 1; const U = half + boxes[box]!.side; const H = boxes[box]!.top; const wide = Math.abs(u);
      // Der gespiegelte Betrachter sitzt so tief unter der Fahrbahn, wie die Kamera darüber schwebt. Wo durchstößt sein Blick den Kasten?
      const side = U / Math.max(wide, 0.01); const top = (H + EYE) / (h + EYE); const roof = top < side; const f = Math.min(side, top);
      const y = (h + EYE) * f - EYE; const q = roof ? (u * f) / U : Math.sign(u) * (2 - Math.max(0, y) / H);
      const row = ((q + 2) / 4) * rows - 0.5; const tall = roof ? (2 * U) / (rows / 2) : H / (rows / 4);
      const low = Math.floor(row); const part = parts[box]!;
      for (let k = 0; k < levels; k++) {
        const { x: from, width: count, y: base } = part[k]!; const width = L / count; const back = eyes[k]! / f; const dist = Math.sqrt(back * back + u * u + (h + EYE) * (h + EYE));
        const seen = (-ns * back - nu * u - nh * (h + EYE)) / dist; if (seen <= 0.02) continue;
        const slant = Math.max(0.05, (roof ? h + EYE : wide) / dist);
        const power = ((share * seen * f * f) / (width * tall * slant)) * fades[k]!;
        const x = (s - back * (1 - f)) / width - 0.5; const left = Math.floor(x);
        for (let i = left; i <= left + 1; i++) {
          const a = power * (1 - Math.abs(i - x)); const col = from + (((i % count) + count) % count);
          for (let j = low; j <= low + 1; j++) {
            if (j < 0 || j >= rows) continue; const w = a * (1 - Math.abs(j - row)); const o = ((base + j) * columns + col) * 3;
            out[o]! += w * r; out[o + 1]! += w * g; out[o + 2]! += w * bl;
          }
        }
      }
    }
  }
  // Anschluss über die Startlinie. Die feinste Stufe hat keinen Rand, dort wiederholt sich die Textur selbst
  for (const part of parts) for (const { x, width, y } of part.slice(1)) for (let j = y; j < y + rows; j++) for (let k = 0; k < 3; k++) {
    out[(j * columns + x - 1) * 3 + k] = out[(j * columns + x + width - 1) * 3 + k]!; out[(j * columns + x + width) * 3 + k] = out[(j * columns + x) * 3 + k]!;
  }
  return out;
}

/** Zieht das Licht senkrecht auseinander, wie es rauer nasser Asphalt tut, und packt es in eine Textur. */
export function glowTexture(light: Float32Array): DataTexture {
  const { columns, rows, peak } = GLOW; const data = new Uint8Array(columns * TOTAL * 4); const reach = 7;
  const weight = Array.from({ length: reach * 2 + 1 }, (_, i) => Math.exp(-(((i - reach) / 3) ** 2))); const sum = weight.reduce((a, b) => a + b, 0);
  const width = columns * 3; const line = new Float64Array(width);
  for (let block = 0; block < TOTAL; block += rows) for (let row = 0; row < rows; row++) {
    line.fill(0);
    for (let j = -reach; j <= reach; j++) { const from = (block + Math.min(rows - 1, Math.max(0, row + j))) * width; const w = weight[j + reach]!; for (let i = 0; i < width; i++) line[i]! += light[from + i]! * w; }
    let to = (block + row) * columns * 4;
    for (let i = 0; i < width; to++) { for (let k = 0; k < 3; k++, i++, to++) { const v = line[i]!; if (v > 0) data[to] = Math.min(255, Math.round(Math.sqrt((v * 2) / sum / peak) * 255)); } data[to] = 255; }
  }
  return texture(data, columns, TOTAL);
}

function texture(data: Uint8Array<ArrayBuffer>, w: number, h: number): DataTexture {
  const t = new DataTexture(data, w, h, RGBAFormat, UnsignedByteType);
  t.wrapS = RepeatWrapping; t.wrapT = ClampToEdgeWrapping; t.magFilter = t.minFilter = LinearFilter; t.generateMipmaps = false; t.colorSpace = NoColorSpace; t.needsUpdate = true;
  return t;
}

/**
 * Ferne Blickfänge am Ende der Geraden. Für sie zählt nur die Richtung: je Streckenstelle eine Spalte, je Tangens des
 * Seitenwinkels eine Zeile. Gespeichert sind die Farbe und im vierten Kanal die mittlere Höhe über dem Horizont.
 */
export const FAR = { columns: 512, rows: 64, wide: 0.7, tall: 0.8, peak: 2 } as const;

export function farGlow(track: Track, city: City, atlas: Uint8Array, size: number): DataTexture {
  const { columns, rows, wide, tall, peak } = FAR; const groups = new Map<number, number[]>(); // Ort und Farbe, beides mal Leuchtkraft, dazu die Summe
  const p = [new Vector3(), new Vector3(), new Vector3()] as const; const e1 = new Vector3(); const e2 = new Vector3();
  const mean = new Map<number, readonly [number, number, number]>();
  /** Mittlere Deckung einer Bildlage: a, b und Durchschein. */
  const cover = (layer: number): readonly [number, number, number] => {
    let m = mean.get(layer); if (m) return m; const sum = [0, 0, 0] as [number, number, number]; const from = layer * size * size * 4;
    for (let i = 0; i < size * size; i += 7) for (let k = 0; k < 3; k++) sum[k]! += atlas[from + i * 4 + (k < 2 ? k : 3)]! / 255;
    const n = Math.ceil((size * size) / 7); m = [sum[0] / n, sum[1] / n, sum[2] / n]; mean.set(layer, m); return m;
  };
  /** Im Mittel über alle Richtungen zeigt ein geschlossener Körper ein Viertel seiner Oberfläche, ein freies Blatt die Hälfte. */
  const add = (r: number, g: number, bl: number, share: number): void => {
    if (r + g + bl < 0.05) return;
    e1.subVectors(p[1], p[0]); e2.subVectors(p[2], p[0]); const m = Math.min(12, Math.ceil(Math.sqrt(Math.max(e1.lengthSq(), e2.lengthSq())) / 14)); const area = (e1.cross(e2).length() * 0.5 * share) / (m * m); if (area < 1e-3) return;
    for (let y = 0; y < m; y++) for (let x = 0; x < 2 * (m - y) - 1; x++) {
      const up = (x & 1) === 0; const w1 = ((x >> 1) + (up ? 1 / 3 : 2 / 3)) / m; const w2 = (y + (up ? 1 / 3 : 2 / 3)) / m; const w0 = 1 - w1 - w2;
      const px = p[0].x * w0 + p[1].x * w1 + p[2].x * w2; const py = p[0].y * w0 + p[1].y * w1 + p[2].y * w2; const pz = p[0].z * w0 + p[1].z * w1 + p[2].z * w2;
      const key = ((Math.floor(px / 12) + 512) * 1024 + Math.floor(py / 12) + 512) * 1024 + Math.floor(pz / 12) + 512; let q = groups.get(key); if (!q) groups.set(key, q = [0, 0, 0, 0, 0, 0, 0]);
      const w = (r + g + bl) * area; q[0]! += px * w; q[1]! += py * w; q[2]! += pz * w; q[3]! += r * area; q[4]! += g * area; q[5]! += bl * area; q[6]! += w;
    }
  };
  const b = city.horizon; const sq = (x: number): number => (x / 255) ** 2;
  for (let i = 0; i < b.iCount; i += 3) {
    const v = b.index[i]!; if (b.fx[v * 4 + 3] !== FOCAL) continue;
    const ia = (b.a[v * 4 + 3]! / 255) * 8; const ib = (b.b[v * 4 + 3]! / 255) * 8; if (ia + ib < 0.05) continue;
    for (let k = 0; k < 3; k++) { const j = b.index[i + k]! * 3; p[k]!.set(b.pos[j]!, b.pos[j + 1]!, b.pos[j + 2]!); }
    const [ca, cb] = cover(b.body[v * 4 + 3]!); const c = (k: number): number => sq(b.a[v * 4 + k]!) * ia * ca + sq(b.b[v * 4 + k]!) * ib * cb; add(c(0), c(1), c(2), 0.25);
  }
  const h = city.holo;
  for (let i = 0; i < h.index.length; i += 3) {
    const v = h.index[i]!; for (let k = 0; k < 3; k++) { const j = h.index[i + k]! * 3; p[k]!.set(h.pos[j]!, h.pos[j + 1]!, h.pos[j + 2]!); }
    const [ca, cb, cd] = cover(h.fx[v * 4 + 3]!); const [r, g, bl, power] = h.tint.slice(v * 4, v * 4 + 4) as [number, number, number, number]; const x = power * (ca + cd); const y = power * cb * 0.7;
    add(r * x + g * y, g * x + bl * y, bl * x + r * y, 0.5);
  }

  const spots = new Float32Array([...groups.values()].flatMap((q) => [q[0]! / q[6]!, q[1]! / q[6]!, q[2]! / q[6]!, q[3]!, q[4]!, q[5]!]));
  const data = new Uint8Array(columns * rows * 4); const f = createFrame(); const row = new Float32Array(rows * 4); const L = track.length;
  for (let x = 0; x < columns; x++) {
    track.frameAt(((x + 0.5) / columns) * L, f); row.fill(0); const { pos, tangent: t, right: r, up: u } = f;
    for (let i = 0; i < spots.length; i += 6) {
      const dx = spots[i]! - pos.x; const dy = spots[i + 1]! - pos.y; const dz = spots[i + 2]! - pos.z;
      const a = dx * t.x + dy * t.y + dz * t.z; if (a < 90) continue; const s = (dx * r.x + dy * r.y + dz * r.z) / a; if (Math.abs(s) > wide) continue;
      const e = (dx * u.x + dy * u.y + dz * u.z) / a; if (e < 0.01 || e > tall) continue;
      const d2 = dx * dx + dy * dy + dz * dz; const side = Math.min(1, (wide - Math.abs(s)) / 0.3); // läuft zum Rand der Tafel hin aus
      const w = (1 / d2) * Math.exp(-Math.sqrt(d2) / 900) * 40 * side * side * (3 - 2 * side); const at = ((s / wide + 1) / 2) * rows - 0.5;
      for (let j = Math.ceil(at - 1.6); j <= at + 1.6; j++) {
        if (j < 1 || j > rows - 2) continue; const k = w * (1 - Math.abs(j - at) / 1.6); const o = j * 4; const [cr, cg, cb] = [spots[i + 3]! * k, spots[i + 4]! * k, spots[i + 5]! * k];
        row[o]! += cr; row[o + 1]! += cg; row[o + 2]! += cb; row[o + 3]! += (cr + cg + cb) * e;
      }
    }
    let e = 0; let sum = 0; for (let j = 0; j < rows; j++) { e += row[j * 4 + 3]!; sum += row[j * 4]! + row[j * 4 + 1]! + row[j * 4 + 2]!; }
    for (let j = 0; j < rows; j++) {
      const o = (j * columns + x) * 4; const [cr, cg, cb] = [row[j * 4]!, row[j * 4 + 1]!, row[j * 4 + 2]!]; const all = cr + cg + cb;
      for (const [k, v] of [cr, cg, cb].entries()) data[o + k] = Math.min(255, Math.round(Math.sqrt(v / peak) * 255));
      data[o + 3] = Math.round(((all > 1e-4 ? row[j * 4 + 3]! / all : sum > 0 ? e / sum : 0) / tall) * 255);
    }
  }
  return texture(data, columns, rows);
}

/**
 * GLSL: Licht entlang eines gespiegelten Strahls. `ray` ist seine Richtung längs, quer und senkrecht zur Fahrbahn,
 * `road` die halbe Breite und die Krümmung der Strecke quer und senkrecht, `ahead` der Weg von der Kamera bis zur Stelle.
 */
export const GLOW_GLSL = /* glsl */ `
  uniform sampler2D uGlow; uniform sampler2D uFar; uniform float uLap; // 1 / Rundenlänge
  vec3 glowBox(float block, float side, float top, float s, float u, vec3 ray, vec3 road, float ahead) {
    float U = road.x + side; vec2 bow = 0.5 * ray.x * ray.x * road.yz;
    // Seitenwand: In der Kurve wandert die Fahrbahn unter dem Strahl weg, deshalb eine quadratische Gleichung
    float g = ray.y < 0.0 ? -1.0 : 1.0; float d = U - g * u; float q = ray.y * ray.y - 4.0 * g * bow.x * d;
    // Knapp an der inneren Wand vorbei springt der Treffer weit nach außen, ebenso an einer Kuppe von der Decke zur Wand.
    // Rauer Asphalt mittelt darüber, hier läuft das Licht zu beiden Seiten des Sprungs weich aus
    float touch = abs(q) / max(ray.y * ray.y, 1e-6); float inner = 2.0 * d / max(abs(ray.y), 1e-4);
    if (q < 0.0) { g = -g; d = U - g * u; q = ray.y * ray.y - 4.0 * g * bow.x * d; }
    float t = 2.0 * d / max(g * ray.y + sqrt(max(q, 0.0)), 1e-4);
    float c = ray.z * ray.z - 4.0 * bow.y * top;
    float rise = 2.0 * top / max(ray.z + sqrt(max(c, 0.0)), 1e-4); float roof = c > 0.0 ? rise : 1e5;
    float crest = c / max(ray.z * ray.z, 1e-6);
    float soft = mix(1.0, smoothstep(0.0, 0.4, touch), max(smoothstep(0.0, 0.4, rise / inner - 1.0), smoothstep(0.0, 0.4, -crest)))
      * mix(1.0, smoothstep(0.0, 0.4, abs(crest)), smoothstep(0.0, 0.4, t / rise - 1.0));
    float p; if (roof < t) { t = roof; p = (u + ray.y * t - bow.x * t * t) / U; } else p = g * (2.0 - clamp((ray.z - bow.y * t) * t / top, 0.0, 1.0));
    float far = abs(ahead + ray.x * t);
    float level = clamp(log2(max(far, 1.0) / ${GLOW.near.toFixed(1)}), 0.0, ${(GLOW.levels - 1).toFixed(1)}); float k = min(floor(level), ${(GLOW.levels - 2).toFixed(1)});
    float x = fract((s + ray.x * t) * uLap); float y = clamp((p + 2.0) * ${(GLOW.rows / 4).toFixed(1)}, 0.5, ${(GLOW.rows - 0.5).toFixed(1)}) + block * ${GLOW.rows.toFixed(1)};
    // Lage der beiden Stufen, siehe glowPart()
    float w = exp2(-k); vec2 one = k < 0.5 ? vec2(x, y) : vec2((x - 2.0) * w + 1.0 + k * ${(GAP / GLOW.columns).toFixed(8)}, y + ${GLOW.rows.toFixed(1)});
    vec2 two = vec2((x * 0.5 - 1.0) * w + 1.0 + (k + 1.0) * ${(GAP / GLOW.columns).toFixed(8)}, y + ${GLOW.rows.toFixed(1)});
    const vec2 size = vec2(1.0, ${(1 / TOTAL).toFixed(8)});
    vec3 a = mix(texture2D(uGlow, one * size).rgb, texture2D(uGlow, two * size).rgb, level - k);
    return a * a * soft * ${GLOW.peak.toFixed(1)};
  }
  vec3 glowFar(float s, vec3 ray) {
    if (ray.x < 0.05) return vec3(0.0);
    vec2 at = ray.yz / ray.x; vec4 c = texture2D(uFar, vec2(s * uLap, at.x * ${(0.5 / FAR.wide).toFixed(4)} + 0.5));
    // Rauer nasser Asphalt zieht das Licht zum Betrachter hin lang
    float e = at.y - c.a * ${FAR.tall.toFixed(2)}; e *= e > 0.0 ? 4.0 : 7.0;
    return c.rgb * c.rgb * ${FAR.peak.toFixed(1)} * exp(-e * e);
  }
  vec3 glowAlong(float s, float u, vec3 ray, vec3 road, float ahead) {
    return ${GLOW.boxes.map((b, i) => `glowBox(${(i * 2).toFixed(1)}, ${b.side.toFixed(1)}, ${b.top.toFixed(1)}, s, u, ray, road, ahead)`).join(' + ')} + glowFar(s, ray);
  }`;
