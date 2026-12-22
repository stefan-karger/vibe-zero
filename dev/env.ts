/**
 * Umgebung ohne Spiel ansehen.
 * ?s=<m> &h=<m> &back=<m> &yaw=<grad> | ?view=top | ?eye=x,y,z&look=x,y,z
 * &post=0 ohne Nachbearbeitung, &hide=a,b blendet Netze nach Namen aus (zum Messen)
 * &fly=<m/s> fährt die Runde ab, &stats=1 blendet Zahlen ein, &check=0 überspringt die Korridorprüfung.
 */
import { BufferAttribute, BufferGeometry, DoubleSide, HalfFloatType, Matrix4, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, ACESFilmicToneMapping, Vector2, Vector3, WebGLRenderTarget, WebGLRenderer } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Corridor } from '../src/render/env/clearance';
import { createEnvironment } from '../src/render/environment';
import { saltglassBarrage } from '../src/track/layout';
import { Track, createFrame } from '../src/track/track';

let q = new URLSearchParams(location.search);
const num = (k: string, d: number): number => (q.has(k) ? Number(q.get(k)) : d);

const renderer = new WebGLRenderer({ powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new Scene();
const camera = new PerspectiveCamera(75, innerWidth / innerHeight, 0.3, 9000);
const track = new Track(saltglassBarrage);

const t0 = performance.now();
const env = createEnvironment(scene, track);
const built = performance.now() - t0;

// Graues Band als Fahrbahn, mit Lücke am Sprung.
{
  const gap = track.zones.find((z) => z.kind === 'gap');
  const pos: number[] = []; const nrm: number[] = []; const idx: number[] = [];
  const f = createFrame(); const n = Math.round(track.length / 6); const m = 8;
  for (let i = 0; i <= n; i++) {
    track.frameAt((i / n) * track.length, f);
    for (let k = 0; k <= m; k++) {
      const p = track.surface(f, (k / m - 0.5) * f.width);
      pos.push(p.pos.x, p.pos.y, p.pos.z); nrm.push(p.normal.x, p.normal.y, p.normal.z);
      if (i > 0 && k > 0 && !(gap && f.s > gap.s0 && f.s < gap.s1)) {
        const a = i * (m + 1) + k; const b = a - m - 1;
        idx.push(a, b, b - 1, a, b - 1, a - 1);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3));
  g.setIndex(idx);
  scene.add(new Mesh(g, new MeshStandardMaterial({ color: 0x565656, roughness: 0.7, side: DoubleSide })));
}

const frame = createFrame();
const m4 = new Matrix4(); const eye = new Vector3(); const look = new Vector3(); const right = new Vector3(); const up = new Vector3(); const back = new Vector3();
function place(s: number): void {
  const yaw = (num('yaw', 0) * Math.PI) / 180;
  camera.up.set(0, 1, 0);
  if (q.get('view') === 'top') {
    camera.position.set(900, 3300, -2600);
    camera.lookAt(900, 0, -450);
    return;
  }
  if (q.has('eye')) {
    camera.position.fromArray(q.get('eye')!.split(',').map(Number));
    camera.lookAt(look.fromArray((q.get('look') ?? '1000,0,0').split(',').map(Number)));
    return;
  }
  track.frameAt(s - num('back', 0), frame);
  eye.copy(frame.pos).addScaledVector(frame.up, num('h', 4));
  look.copy(frame.tangent).multiplyScalar(Math.cos(yaw)).addScaledVector(frame.right, Math.sin(yaw)).addScaledVector(frame.up, -0.06).normalize();
  right.crossVectors(look, frame.up).normalize();
  up.crossVectors(right, look);
  back.copy(look).negate();
  camera.position.copy(eye);
  camera.quaternion.setFromRotationMatrix(m4.makeBasis(right, up, back));
}

const size = renderer.getDrawingBufferSize(new Vector2());
const composer = new EffectComposer(renderer, new WebGLRenderTarget(size.x, size.y, { type: HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(size.clone(), 0.55, 0.6, 0.85));
composer.addPass(new OutputPass());

if (q.get('check') !== '0') {
  const bad = new Corridor(track).verify(scene);
  for (const b of bad.slice(0, 40)) console.error(`Korridor verletzt: ${b}`);
  if (bad.length > 40) console.error(`... und ${bad.length - 40} weitere`);
}

const hidden = (q.get('hide') ?? '').split(',').filter(Boolean);
scene.traverse((o) => { if (hidden.some((h) => o.name.startsWith(h))) o.visible = false; });

/** Misst die echte Zeit je Bild in ms (wartet auf die GPU), höchstens etwa eine Sekunde. */
function bench(s: number, hide: string[] = [], post = true): number {
  const gl = renderer.getContext(); const px = new Uint8Array(4);
  const off = scene.children.flatMap((c) => [c, ...c.children]).filter((o) => o.visible && hide.some((h) => o.name.startsWith(h)));
  for (const o of off) o.visible = false;
  place(s); camera.updateMatrixWorld(); env.update(camera, 0.016, time);
  const draw = (): void => { if (post) composer.render(); else renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  draw(); draw();
  const a = performance.now(); let n = 0;
  while (n < 40 && performance.now() - a < 900) { draw(); n++; }
  const ms = (performance.now() - a) / n;
  for (const o of off) o.visible = true;
  return ms;
}
Object.assign(window, { bench, track, scene, view: (search: string) => { q = new URLSearchParams(search); }, sAtT: (x: number) => track.sAtT(x) });

const info = document.getElementById('info')!;
const fly = num('fly', 0);
let last = performance.now(); let time = 0; let frames = 0; let acc = 0;
renderer.info.autoReset = false;
renderer.setAnimationLoop(() => {
  const now = performance.now(); const dt = Math.min(0.1, (now - last) / 1000); last = now; time += dt;
  place(num('s', 0) + fly * time);
  camera.updateMatrixWorld();
  env.update(camera, dt, time);
  renderer.info.reset();
  if (q.get('post') === '0') renderer.render(scene, camera); else composer.render();
  frames++; acc += dt;
  if (acc > 0.8) {
    if (q.has('stats')) {
      let tris = 0; let meshes = 0;
      scene.traverse((o) => { if (o instanceof Mesh && o.userData.solid) { meshes++; tris += (o.geometry.index!.count / 3) * ('count' in o ? (o.count as number) : 1); } });
      info.textContent = `Aufbau ${built.toFixed(0)} ms\n${(frames / acc).toFixed(0)} fps\nim Bild: ${renderer.info.render.calls} Aufrufe (mit Nachbearbeitung), ${renderer.info.render.triangles} Dreiecke\ngesamt: ${meshes} Netze, ${tris} Dreiecke`;
    }
    frames = 0; acc = 0;
  }
});
