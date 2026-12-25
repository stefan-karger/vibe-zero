import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, NoColorSpace, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../../render/shading';
import { LOOP, MARKS } from '../layout';
import { isTube, type Track } from '../../../track/track';
import type { Dunes } from './dunes';
import { Body, Skin, type Look } from '../../shared/body';

const PALE: Look = { skin: Skin.Stone, color: [0.66, 0.60, 0.52] };
const GOLD: Look = { skin: Skin.Gold, color: [0.80, 0.47, 0.17] };
const DARK: Look = { skin: Skin.Stone, color: [0.05, 0.05, 0.055] };
const CYAN: Look = { skin: Skin.Light, color: [0.10, 0.85, 0.95] };
const WARM: Look = { skin: Skin.Light, color: [1.0, 0.62, 0.28] };
const UP = new Vector3(0, 1, 0);

/** Alle Fußpunkte der Stützen: x, z, Halbmesser, Oberkante. Für die Kollision und die Tests. */
export type Post = readonly [number, number, number, number];

/** Bis zu dieser Wölbung passt eine Stütze zwischen die Ränder der Fahrbahn, die sich zur Röhre einrollt. */
const ROLLED = -4.9;
/** Stützen unter der Fahrbahn: ein Blatt, das sich nach oben zur Fahrbahnbreite öffnet. Hohe stehen weiter auseinander. */
export function pillars(b: Body, track: Track, dunes: Dunes): Post[] {
  const posts: Post[] = []; const p = new Vector3(); const L = track.length; const low = new Vector3();
  for (let s = 40; s < L - 40;) {
    const f = track.frameAt(s); const ground = dunes.height(f.pos.x, f.pos.z); const h = f.pos.y - ground; const next = h > 60 ? 190 : 118;
    // Nicht im Looping, nicht in der Röhre und nicht auf einer Fahrbahn, die darunter kreuzt
    let free = f.up.y > 0.72 && Math.abs(f.tangent.y) < 0.3 && f.curl > ROLLED && f.curl < 0.4;
    if (free) for (let q = 0; q < L && free; q += 14) { if (Math.abs(track.delta(q, s)) < 260) continue; track.frameAt(q).pos.toArray(XYZ); if (Math.hypot(XYZ[0]! - f.pos.x, XYZ[2]! - f.pos.z) < 44 && XYZ[1]! < f.pos.y) free = false; }
    if (!free) { s += 24; continue; }
    // Schräge Fahrbahn: Der Kopf folgt ihrer Neigung, der Fuß steht senkrecht darunter
    const top = f.pos.clone().addScaledVector(f.up, -2.1); const flat = f.tangent.clone().setY(0).normalize(); const side = f.right; const across = new Vector3().crossVectors(flat, UP); low.set(top.x, ground - 5, top.z); const tall = Math.min(1, h / 90);
    const ring = (t: number, w: number, d: number): Vector3[] => { const m = Math.max(0, (t - 0.55) / 0.45); p.lerpVectors(low, top, t); const c = p.clone(); const u = across.clone().lerp(side, m * m).normalize(); return Array.from({ length: 14 }, (_, j) => { const a = (-j / 14) * Math.PI * 2; const co = Math.cos(a); const si = Math.sin(a); const x = Math.sign(co) * Math.abs(co) ** 0.7 * w; return c.clone().addScaledVector(u, x).addScaledVector(flat, Math.sign(si) * Math.abs(si) ** 0.8 * d).addScaledVector(f.up, -m * sag(x)); }); };
    // Unter einer gewölbten Fahrbahn reicht die Stütze von innen an den Scheitel: Ihr Kopf ist schmaler und folgt der Wölbung
    const bow = f.width / Math.max(Math.abs(f.curl), 1e-3) - 2.1; const head = Math.min(15.5, 0.6 * bow); const sag = (x: number): number => bow - Math.sqrt(Math.max(0, bow * bow - x * x));
    const w0 = Math.min(4 + 3.5 * tall, 0.55 * head); const d0 = 1.8 + 1.8 * tall; const flare = Math.max(0.35, 1 - 22 / Math.max(h, 10));
    b.skin([0, flare * 0.5, flare, flare + (1 - flare) * 0.45, flare + (1 - flare) * 0.78, 1].map((t, i) => ring(t, [w0, w0 * 0.86, w0 * 0.80, w0 * 1.15, Math.min(w0 * 2.0, head * 0.86), head][i]!, [d0, d0 * 0.86, d0 * 0.80, d0 * 0.80, d0 * 0.85, d0][i]!)), PALE, { caps: false });
    posts.push([f.pos.x, f.pos.z, w0, f.pos.y - 3]); s += next;
  }
  return posts;
}
const XYZ = [0, 0, 0];

/** Radius der Ringe um die Röhre und wie weit ihre Magnete an die Fahrbahn heranreichen. */
const HOOP = { r: 41, reach: 15, every: 178 } as const;
/** Bogenlängen der Ringe. */
export function hoopSpots(track: Track): number[] {
  const pipe = track.zones.find((z) => z.kind === 'open' && isTube(track.frameAt((z.s0 + z.s1) / 2)))!; const from = pipe.s0 + 12; const to = pipe.s1 - 12; const n = Math.round((to - from) / HOOP.every);
  return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
}

/** Magnetringe: Sie stehen im Sand und halten die Röhre in ihrer Mitte in der Schwebe. So bleibt rundherum Platz zum Fahren. */
export function hoops(b: Body, track: Track): void {
  for (const s of hoopSpots(track)) {
    const f = track.frameAt(s); if (!isTube(f)) continue; const tube = f.width / (2 * Math.PI); const c = f.pos.clone().addScaledVector(f.up, -tube);
    const at = (a: number, r: number, along = 0): Vector3 => c.clone().addScaledVector(f.right, Math.sin(a) * r).addScaledVector(f.up, Math.cos(a) * r).addScaledVector(f.tangent, along);
    const m = 48; const rings = Array.from({ length: m + 1 }, (_, k) => { const a = (k / m) * Math.PI * 2; return [[HOOP.r, -2.6], [HOOP.r + 3.4, -3.4], [HOOP.r + 6.4, 0], [HOOP.r + 3.4, 3.4], [HOOP.r, 2.6]].map(([r, z]) => at(a, r!, z!)); });
    b.skin(rings, PALE, { smooth: false, caps: false });
    // Lichtband auf der Vorderseite, zum Fahrer hin
    b.skin(Array.from({ length: m + 1 }, (_, k) => { const a = (k / m) * Math.PI * 2; return [[HOOP.r + 0.6, -3.1], [HOOP.r + 2.6, -3.56], [HOOP.r + 2.6, -3.2], [HOOP.r + 0.6, -2.7]].map(([r, z]) => at(a, r!, z!)); }), CYAN, { smooth: false, caps: false });
    for (let k = 0; k < 6; k++) {
      const a = ((k + 0.5) / 6) * Math.PI * 2; const side = f.right.clone().multiplyScalar(Math.cos(a)).addScaledVector(f.up, -Math.sin(a)); const end = tube + HOOP.reach;
      b.beam(at(a, HOOP.r + 1), at(a, end + 1.6), side, 7.5, 4.6, DARK, 4.2, 2.8); b.beam(at(a, end + 1.6), at(a, end), side, 4.4, 3.0, CYAN, 3.6, 2.2);
    }
  }
}

/** Zwei geneigte Bögen, die den Looping zwischen sich halten. Alle Streben greifen von außen an, wo niemand fährt. */
export function cradle(b: Body, track: Track, dunes: Dunes): void {
  const a = track.frameAt(track.sAtT(MARKS.loopIn)); const d = a.tangent.clone().setY(0).normalize(); const r = new Vector3().crossVectors(d, UP); const c = a.pos.clone().addScaledVector(r, LOOP.aside / 2);
  const wide = 218; const high = LOOP.radius * 2 + 34; const arch = (side: number, t: number): Vector3 => { const h = Math.sin(t * Math.PI); return c.clone().addScaledVector(d, -Math.cos(t * Math.PI) * wide * (1 - 0.10 * h)).addScaledVector(r, side * (33 + 92 * (1 - h) ** 1.05)).setY(c.y - 34 + (high + 34) * h ** 0.86); };
  for (const side of [-1, 1]) {
    const path = Array.from({ length: 41 }, (_, i) => arch(side, i / 40)); for (const end of [0, 40]) path[end]!.y = Math.min(path[end]!.y, dunes.height(path[end]!.x, path[end]!.z) - 8);
    b.pipe(path, (k) => 6.2 - 2.9 * Math.sin((k / 40) * Math.PI), PALE, 8); b.pipe(path.slice(3, 38).map((p, i, all) => { const q = i / (all.length - 1); return p.clone().addScaledVector(r, side * (4.4 - 1.9 * Math.sin(q * Math.PI))); }), () => 0.9, GOLD, 4);
  }
  const s0 = track.sAtT(MARKS.loopIn); const s1 = track.sAtT(MARKS.loopOut);
  // Der Looping steigt in Fahrtrichtung vorn auf, dort endet der Bogen: Die erste Strebe greift darum nahe seinem Ende an
  for (const [t, u] of [[0.26, 0.80], [0.35, 0.68], [0.43, 0.57], [0.57, 0.43], [0.65, 0.32], [0.74, 0.20]] as const) for (const side of [-1, 1]) {
    // Von der Außenkante der Fahrbahn nach außen zum Bogen auf derselben Seite, nie quer durch den Looping
    const f = track.frameAt(s0 + (s1 - s0) * t); const p = f.pos.clone().addScaledVector(f.up, -1.9).addScaledVector(f.right, side * (f.right.dot(r) > 0 ? 1 : -1) * (f.width / 2 - 1.5)); b.beam(p, arch(side, u), d, 3.4, 2.2, PALE, 2.6, 1.8);
  }
  // Querträger unter der Fahrbahn im Scheitel und auf halber Höhe: Er liegt an der Rückseite an
  for (const t of [0.35, 0.5, 0.65]) { const f = track.frameAt(s0 + (s1 - s0) * t); const at = (x: number): Vector3 => f.pos.clone().addScaledVector(f.up, -3.2).addScaledVector(f.right, x * (f.width / 2 + 1)); b.beam(at(-1), at(1), f.tangent, 5, 2, GOLD); }
}

const SIGN = { wide: 34, high: 2.9 } as const;

/** Starttor: zwei schlanke Blätter und ein Balken, an dem die Ampel hängt. */
export function gate(b: Body, track: Track, dunes: Dunes): void {
  const f = track.frameAt(0); const w = f.width / 2 + 8; const at = (x: number, y: number, z = 0): Vector3 => f.pos.clone().addScaledVector(f.right, x).addScaledVector(UP, y).addScaledVector(f.tangent, z - 1.6);
  for (const side of [-1, 1]) {
    const foot = at(side * (w + 3), 0); const deep = dunes.height(foot.x, foot.z) - foot.y - 6;
    b.skin([[deep, 3, 5, 2.4], [6, 1.6, 4.2, 2.0], [24, 0, 3.4, 1.6], [33, -1.5, 3.0, 1.2], [41, -6, 1.4, 0.8]].map(([y, x, d, t]) => [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([i, k]) => at(side * (w + x!) + i! * t!, y!, k! * d!))), PALE, { smooth: false });
  }
  b.beam(at(-w - 0.5, 27.2), at(w + 0.5, 27.2), f.tangent, 4.2, 5.0, PALE); b.beam(at(-SIGN.wide / 2 - 0.6, 27.2, -2.0), at(SIGN.wide / 2 + 0.6, 27.2, -2.0), f.tangent, 0.7, SIGN.high + 0.8, DARK); b.beam(at(-w + 1, 24.55), at(w - 1, 24.55), f.tangent, 3.0, 0.4, WARM); b.beam(at(-w - 0.5, 30.0), at(w + 0.5, 30.0), f.tangent, 4.8, 0.6, GOLD);
}

/** Leuchtschrift auf dem Balken des Starttors, zum Feld hin. */
export function gateSign(track: Track, text: string): Mesh {
  const canvas = document.createElement('canvas'); canvas.width = 2048; canvas.height = Math.round((2048 * SIGN.high) / SIGN.wide); const c = canvas.getContext('2d')!;
  c.fillStyle = '#000'; c.fillRect(0, 0, canvas.width, canvas.height); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 ${canvas.height * 0.78}px Bahnschrift, 'DIN Alternate', 'Segoe UI', system-ui, sans-serif`; c.letterSpacing = '26px'; c.fillText(text.toUpperCase(), canvas.width / 2, canvas.height * 0.54, canvas.width * 0.96);
  const map = new CanvasTexture(canvas); map.colorSpace = NoColorSpace; map.minFilter = LinearMipmapLinearFilter; map.magFilter = LinearFilter; map.anisotropy = 4;
  const f = track.frameAt(0); const mesh = new Mesh(new PlaneGeometry(SIGN.wide, SIGN.high), new ShaderMaterial({
    name: 'schild', uniforms: { uAir: shared.uAir, uText: { value: map } },
    vertexShader: `${FOG_VERTEX} varying vec2 vUv; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vFog = fogAt(w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${FOG_FRAGMENT} uniform sampler2D uText; varying vec2 vUv; void main() { gl_FragColor = vec4(applyFog(mix(vec3(0.020, 0.022, 0.028), vec3(2.4, 1.35, 0.50), texture2D(uText, vUv).r), vFog), 1.0); }`,
  }));
  mesh.name = 'schild'; mesh.position.copy(f.pos).addScaledVector(UP, 27.2).addScaledVector(f.tangent, -1.6 - 2.0 - 0.42); mesh.lookAt(mesh.position.clone().sub(f.tangent)); return mesh;
}
