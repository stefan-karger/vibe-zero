/**
 * Umgebung ohne Spiel ansehen, mit echter Fahrbahn und echter Pipeline.
 * ?s=<m> oder &t=<Kontrollpunkt> &h=<m> &back=<m> &yaw=<grad> &fov=<grad> | ?view=top | ?eye=x,y,z&look=x,y,z
 * &hide=a,b blendet Netze nach Namensanfang aus, &time=<s> hält die Uhr an, &ratio=<0..1> Auflösung
 * &fly=<m/s> fährt die Runde ab, &stats=1 blendet Zahlen ein, &check=0 überspringt die Korridorprüfung.
 */
import { type InstancedBufferGeometry, Matrix4, Mesh, NoToneMapping, PerspectiveCamera, Scene, ShaderMaterial, BackSide, Vector3, WebGLRenderTarget, WebGLRenderer, type Material, type Object3D } from 'three';
import type { City } from '../src/worlds/saltglass/city/kit';
import { createEnvironment } from '../src/worlds/saltglass/environment';
import { Pipeline } from '../src/render/pipeline';
import { shared } from '../src/render/shading';
import { createTrackVisual } from '../src/render/track-mesh';
import { saltglassBarrage } from '../src/worlds/saltglass/layout';
import { Track, createFrame } from '../src/track/track';

let q = new URLSearchParams(location.search);
const num = (k: string, d: number): number => (q.has(k) ? Number(q.get(k)) : d);

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const renderer = new WebGLRenderer({ canvas, powerPreference: 'high-performance', antialias: false, alpha: false, depth: false, stencil: false });
renderer.toneMapping = NoToneMapping;
renderer.autoClear = false;
renderer.info.autoReset = false;
const gl = renderer.getContext();
const px = new Uint8Array(4);
const sync = (): void => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);

const scene = new Scene();
const camera = new PerspectiveCamera(num('fov', 82), innerWidth / innerHeight, 0.3, 9000);
const track = new Track(saltglassBarrage);

const t0 = performance.now();
const env = createEnvironment(scene, track);
const built = performance.now() - t0;
const world = scene.getObjectByName('umgebung')!;
const city = world.userData.city as City;
const road = createTrackVisual(track, env.road);
scene.add(road.object);

const fx = new Pipeline(renderer, scene, camera);
fx.resize(innerWidth, innerHeight, num('ratio', 1));

const frame = createFrame();
const m4 = new Matrix4(); const eye = new Vector3(); const look = new Vector3(); const right = new Vector3(); const up = new Vector3(); const back = new Vector3();
function place(s: number): void {
  const yaw = (num('yaw', 0) * Math.PI) / 180;
  camera.up.set(0, 1, 0);
  if (q.get('view') === 'top') {
    camera.position.set(900, 3300, -2600);
    camera.lookAt(900, 0, -450);
  } else if (q.has('eye')) {
    camera.position.fromArray(q.get('eye')!.split(',').map(Number));
    camera.lookAt(look.fromArray((q.get('look') ?? '1000,0,0').split(',').map(Number)));
  } else {
    track.frameAt(s - num('back', 0), frame);
    eye.copy(frame.pos).addScaledVector(frame.up, num('h', 4));
    look.copy(frame.tangent).multiplyScalar(Math.cos(yaw)).addScaledVector(frame.right, Math.sin(yaw)).addScaledVector(frame.up, -0.06).normalize();
    right.crossVectors(look, frame.up).normalize();
    up.crossVectors(right, look);
    back.copy(look).negate();
    camera.position.copy(eye);
    camera.quaternion.setFromRotationMatrix(m4.makeBasis(right, up, back));
  }
  camera.updateMatrixWorld();
}

function draw(time: number, dt = 0.016): void {
  shared.uTime.value = time;
  env.update(camera, dt, time);
  road.update(camera);
  renderer.info.reset();
  fx.render({ blur: 0, flash: 0 });
}

const compile0 = performance.now();
place(q.has('t') ? track.sAtT(num('t', 0)) : num('s', 0));
draw(0); sync();
const first = performance.now() - compile0;

let violations = 0;
if (q.get('check') !== '0') {
  const bad = [...city.corridor.verify(world), ...city.corridor.verifyPaths(city.streaks)];
  violations = bad.length;
  for (const b of bad.slice(0, 40)) console.error(`Korridor verletzt: ${b}`);
  if (bad.length > 40) console.error(`... und ${bad.length - 40} weitere`);
}

const hidden = (q.get('hide') ?? '').split(',').filter(Boolean);
const wants = (o: Object3D, names: readonly string[]): boolean => names.some((h) => o.name.startsWith(h));
/** Blendet Netze für die Dauer von f aus. Über layers, weil die Umgebung `visible` selbst setzt. */
function without<T>(names: readonly string[], f: () => T): T {
  const off: Object3D[] = [];
  scene.traverse((o) => { if (wants(o, names)) { o.traverse((c) => { if (c.layers.mask) { off.push(c); c.layers.mask = 0; } }); } });
  try { return f(); } finally { for (const o of off) o.layers.set(0); }
}
if (hidden.length) scene.traverse((o) => { if (wants(o, hidden)) o.traverse((c) => { c.layers.mask = 0; }); });

/** Echte Zeit je Bild in ms, wartet auf die GPU. Median über mehrere Bilder. */
function bench(s: number, hide: readonly string[] = [], n = 40): number {
  return without(hide, () => {
    place(s);
    for (let i = 0; i < 4; i++) { draw(i); sync(); }
    const t: number[] = [];
    for (let i = 0; i < n; i++) { const a = performance.now(); draw(4 + i * 0.016); sync(); t.push(performance.now() - a); }
    return t.sort((a, b) => a - b)[n >> 1]!;
  });
}

/**
 * Kosten der Umgebung allein. Bilder mit und ohne Umgebung wechseln sich ab, gewertet wird der Median
 * der Paardifferenzen: so heben sich Schwankungen durch andere Programme auf dem Rechner heraus.
 */
function cost(s: number, pairs = 25): { full: number; world: number } {
  place(s);
  for (let i = 0; i < 4; i++) { draw(i); sync(); }
  const full: number[] = []; const diff: number[] = [];
  for (let i = 0; i < pairs; i++) {
    const t = [0, 0];
    for (const on of i & 1 ? [0, 1] : [1, 0]) { world.visible = on === 1; const a = performance.now(); draw(4 + i * 0.016); sync(); t[on] = performance.now() - a; }
    full.push(t[1]!); diff.push(t[1]! - t[0]!);
  }
  world.visible = true;
  const mid = (a: number[]): number => a.sort((x, y) => x - y)[a.length >> 1]!;
  return { full: mid(full), world: mid(diff) };
}

/** Zeichenaufrufe und Dreiecke der Umgebung allein, ohne Fahrbahn und Nachbearbeitung. */
function load(s: number): { calls: number; triangles: number } {
  return without(['strecke'], () => {
    place(s); shared.uTime.value = 0; env.update(camera, 0.016, 0);
    // Zählt nur, was gezeichnet würde. Dafür reicht ein winziges Ziel.
    maskTarget.setSize(64, 36); renderer.setRenderTarget(maskTarget); renderer.info.reset(); renderer.clear(); renderer.render(scene, camera);
    return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
  });
}

/** Mittlerer Rotwert des reinen Szenenbilds, für die Zählung von Mehrfachzeichnung mit Zählmaterialien. */
function raw(s: number): number {
  place(s); shared.uTime.value = 3; env.update(camera, 0.016, 3);
  const w = 672; const h = 378; const d = new Uint8Array(w * h * 4);
  maskTarget.setSize(w, h); renderer.setRenderTarget(maskTarget); renderer.setClearColor(0, 1); renderer.clear(); renderer.render(scene, camera); renderer.readRenderTargetPixels(maskTarget, 0, 0, w, h, d);
  let sum = 0; for (let i = 0; i < d.length; i += 4) sum += d[i]!;
  return sum / (w * h);
}

// Eigenes Ziel, weil die Leinwand keinen Tiefenpuffer hat
const maskTarget = new WebGLRenderTarget(4, 4);
const maskBlack = new ShaderMaterial({
  vertexShader: 'attribute vec4 aFx; varying float d; varying float h; void main() { h = aFx.w; vec4 w = modelMatrix * vec4(position, 1.0); d = distance(w.xyz, cameraPosition); gl_Position = projectionMatrix * viewMatrix * w; }',
  // Was weiter als 900 m weg ist, steckt im Dunst und zählt wie freier Himmel
  // Grün zählt die Hochstraßen
  fragmentShader: 'varying float d; varying float h; void main() { gl_FragColor = vec4(step(900.0, d), step(3.5, h) * step(d, 900.0), 0.0, 1.0); }',
});
const maskWhite = new ShaderMaterial({
  side: BackSide, depthWrite: false,
  vertexShader: 'varying float e; void main() { e = position.y; gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position * 100.0, 1.0)).xyww; }',
  // Blau trägt die Höhe über dem Horizont
  fragmentShader: 'varying float e; void main() { gl_FragColor = vec4(1.0, 0.0, max(e, 0.02), 1.0); }',
});

interface Score { mean: readonly number[]; dark: number; vivid: number; magenta: number; cyan: number; warm: number; sky: number; road: number; edge: number; high: readonly number[]; low: readonly number[]; left: number; right: number; over: number; onSide: boolean }
/** Bildstatistik für B1 bis B3 an einem Streckenpunkt. */
function score(s: number, time = 3): Score {
  const w = canvas.width; const h = canvas.height; const data = new Uint8Array(w * h * 4);
  place(s); draw(time);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
  let dark = 0; let vivid = 0; let magenta = 0; let cyan = 0; let warm = 0;
  // Jedes zweite Pixel je Richtung: 250000 Proben sind genau genug und viermal so schnell
  let seen = 0; const mean = [0, 0, 0]; let upper = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
    const i = (y * w + x) * 4; seen++;
    const r = data[i]! / 255; const g = data[i + 1]! / 255; const b = data[i + 2]! / 255;
    if (0.299 * r + 0.587 * g + 0.114 * b < 0.25) dark++;
    // Mittlere Farbe der oberen 45 %
    if (y > h * 0.55) { upper++; mean[0]! += data[i]!; mean[1]! += data[i + 1]!; mean[2]! += data[i + 2]!; }
    const hi = Math.max(r, g, b); const lo = Math.min(r, g, b);
    // Leuchtend und gesättigt: HSV-Helligkeit ab 0,5, Sättigung ab 0,45
    if (hi < 0.5 || (hi - lo) / hi < 0.45) continue;
    vivid++;
    const c = hi - lo; let hue = hi === r ? ((g - b) / c + 6) % 6 : hi === g ? (b - r) / c + 2 : (r - g) / c + 4; hue *= 60;
    if (hue >= 255 && hue < 345) magenta++; else if (hue >= 170 && hue < 255) cyan++; else if (hue < 60 || hue >= 345) warm++;
  }
  // B6: Glasbande gegen das, was direkt darüber zu sehen ist, als Kontrastverhältnis nach WCAG, Median über beide Ränder
  const lin = (i: number): number => { const f = (v: number): number => (v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4); return 0.2126 * f(data[i]!) + 0.7152 * f(data[i + 1]!) + 0.0722 * f(data[i + 2]!); };
  const p = new Vector3(); const ratios: number[] = []; const f = createFrame();
  const spot = (at: Vector3): number => { at.project(camera); if (at.z > 1 || Math.abs(at.x) > 0.98 || Math.abs(at.y) > 0.98) return -1; let sum = 0; const cx = Math.round((at.x * 0.5 + 0.5) * w); const cy = Math.round((at.y * 0.5 + 0.5) * h); for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) sum += lin(((cy + y) * w + cx + x) * 4); return sum / 9; };
  for (let ahead = 25; ahead <= 160; ahead += 5) for (const side of [-1, 1]) {
    // In der Lücke gibt es keinen Rand, vor und hinter ihr statt der Glasbande nur eine flache Leuchtkante
    if (track.zoneAt('gap', s + ahead)) continue;
    const open = track.zoneAt('open', s + ahead) !== undefined;
    track.frameAt(s + ahead, f); const u = side * f.width / 2;
    const a = spot(p.copy(open ? track.surface(f, u * 0.98, 0.25).pos : track.surface(f, u * 1.02, 1.6).pos)); const b = spot(p.copy(track.surface(f, u * 1.02, 6).pos));
    if (a >= 0 && b >= 0) ratios.push((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
  }
  const edge = ratios.length ? ratios.sort((a, b) => a - b)[ratios.length >> 1]! : 0;
  const shot = data.slice();
  // Maske: Himmel weiß, alles Feste schwarz
  const swap: [Mesh, Material | Material[]][] = [];
  scene.traverse((o) => { if (o instanceof Mesh) { swap.push([o, o.material as Material]); o.material = o.name === 'himmel' ? maskWhite : maskBlack; } });
  without(['hologramme', 'lichtspuren'], () => { maskTarget.setSize(w, h); renderer.setRenderTarget(maskTarget); renderer.clear(); renderer.render(scene, camera); });
  renderer.readRenderTargetPixels(maskTarget, 0, 0, w, h, data);
  for (const [o, m] of swap) o.material = m as Material;
  let highway = 0; const tone = [[0, 0, 0, 0], [0, 0, 0, 0]];
  for (let i = 0; i < data.length; i += 4) if (data[i]! > 127 && data[i + 2]! > 0) { const e = data[i + 2]! / 255; const q = e > 0.32 ? tone[0]! : e < 0.12 ? tone[1]! : null; if (q) { for (let k = 0; k < 3; k++) q[k]! += shot[i + k]!; q[3]!++; } }
  let sky = 0; let left = 0; let rightN = 0; let over = 0; const y0 = h >> 1; const third = Math.floor(w / 3);
  for (let y = y0; y < h; y++) for (let x = 0; x < w; x++) {
    if (data[(y * w + x) * 4 + 1]! > 127) highway++;
    if (data[(y * w + x) * 4]! > 127) sky++; else if (x < third) left++; else if (x >= w - third) rightN++; else over++;
  }
  const all = seen; const half = (h - y0) * w; const side = (h - y0) * third;
  track.frameAt(s, f); // liegt die Fahrbahn auf der Seite, ist eine Bildseite Boden und die andere Himmel
  return { mean: mean.map((x) => x / upper), dark: dark / all, vivid: vivid / all, magenta: magenta / Math.max(1, vivid), cyan: cyan / Math.max(1, vivid), warm: warm / Math.max(1, vivid), sky: sky / half, road: highway / half, edge, high: tone[0]!, low: tone[1]!, left: left / side, right: rightN / side, over: over / ((h - y0) * (w - 2 * third)), onSide: Math.abs(f.up.y) < 0.35 };
}

const total = { meshes: 0, triangles: 0 };
world.traverse((o) => { if (o instanceof Mesh) { total.meshes++; total.triangles += o.geometry.index!.count / 3 * (o.name === 'lichtspuren' ? o.geometry.instanceCount : 1); } });
Object.assign(window, { env: { streaks: () => (scene.getObjectByName('lichtspuren') as Mesh<InstancedBufferGeometry>).geometry.instanceCount,
  raw, bench, cost, load, score, track, scene, city, total, built, first, violations, passers: city.passers, openEnds: city.openEnds,
  size: () => `${canvas.width}x${canvas.height}`,
  view: (search: string) => { q = new URLSearchParams(search); }, sAtT: (x: number) => track.sAtT(x),
} });

const info = document.getElementById('info')!;
const fly = num('fly', 0);
let last = performance.now(); let time = num('time', 0); let frames = 0; let acc = 0;
renderer.setAnimationLoop(() => {
  const now = performance.now(); const dt = Math.min(0.1, (now - last) / 1000); last = now; if (!q.has('time')) time += dt;
  place((q.has('t') ? track.sAtT(num('t', 0)) : num('s', 0)) + fly * time);
  draw(time, dt);
  frames++; acc += dt;
  if (acc > 0.8) {
    if (q.has('stats')) info.textContent = `Set-up ${built.toFixed(0)} ms, first frame ${first.toFixed(0)} ms\n${(frames / acc).toFixed(0)} fps\nin view: ${renderer.info.render.calls} draw calls (with track and post-processing), ${renderer.info.render.triangles} triangles\ntotal: ${total.meshes} meshes, ${total.triangles} triangles`;
    frames = 0; acc = 0;
  }
});
