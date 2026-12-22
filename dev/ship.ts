// Drehteller für den Gleiter.
// ?angle=<Grad> 0 = von vorn, 90 = rechte Seite, 180 = von hinten. Ohne angle dreht sich die Kamera.
// ?pitch=<Grad>&dist=<m>&boost=<0..1>, dazu throttle, brake, steer, lean, speed, air=1, bloom=0, fov
import {
  ACESFilmicToneMapping,
  Box3,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { ShipVisualState } from '../src/render/contracts';
import { createShipModel } from '../src/render/ship-model';

const query = new URLSearchParams(location.search);
const num = (key: string, fallback: number): number => {
  const v = Number.parseFloat(query.get(key) ?? '');
  return Number.isFinite(v) ? v : fallback;
};

const renderer = new WebGLRenderer({ antialias: true });
renderer.toneMapping = ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new Scene();
scene.background = new Color(0x4b5a60);
scene.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;

const sun = new DirectionalLight(0xffc793, 2.6);
sun.position.set(-7, 5, 3.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = sun.shadow.camera.bottom = -6;
sun.shadow.camera.right = sun.shadow.camera.top = 6;
sun.shadow.normalBias = 0.02;
const fill = new DirectionalLight(0x6fc3c6, 0.7);
fill.position.set(6, 3, 2);
scene.add(sun, fill, new HemisphereLight(0x8fb3bb, 0x3a302a, 0.5));

const floor = new Mesh(new PlaneGeometry(200, 200), new MeshStandardMaterial({ color: 0x3b4144, roughness: 0.9 }));
floor.rotation.x = -Math.PI / 2;
floor.position.y = -1.05;
floor.receiveShadow = true;
scene.add(floor);

const ship = createShipModel();
scene.add(ship.object);

const camera = new PerspectiveCamera(num('fov', 45), 1, 0.1, 300);
const composer = new EffectComposer(renderer);
composer.renderTarget1.samples = composer.renderTarget2.samples = 4;
composer.addPass(new RenderPass(scene, camera));
if (num('bloom', 1) > 0) composer.addPass(new UnrealBloomPass(new Vector2(1, 1), 0.45, 0.5, 0.85));
composer.addPass(new OutputPass());

const resize = (): void => {
  renderer.setPixelRatio(devicePixelRatio);
  renderer.setSize(innerWidth, innerHeight);
  composer.setPixelRatio(devicePixelRatio);
  composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
addEventListener('resize', resize);
resize();

let triangles = 0;
let meshes = 0;
ship.object.traverse((o) => {
  if (!(o instanceof Mesh)) return;
  meshes++;
  triangles += (o.geometry.index?.count ?? o.geometry.attributes['position']!.count) / 3;
});
const bounds = new Box3();
for (const o of ship.object.children) if (o.name !== 'plumes') bounds.expandByObject(o);
const size = bounds.getSize(new Vector3());
document.getElementById('info')!.textContent =
  `${triangles} Dreiecke, ${meshes} Draw Calls, ${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)} m, y ab ${bounds.min.y.toFixed(2)}`;

const boost = num('boost', 0);
const state: ShipVisualState = {
  throttle: num('throttle', 0.85),
  boost,
  brake: num('brake', 0),
  steer: num('steer', 0),
  lean: num('lean', 0),
  speed: num('speed', 0.85 + boost * 0.55),
  airborne: num('air', 0) > 0,
};
const pitch = (num('pitch', 14) * Math.PI) / 180;
const dist = num('dist', 11);
const target = new Vector3(0, 0.15, -0.3);

let last = performance.now();
renderer.setAnimationLoop((now: number) => {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  ship.update(state, dt, now / 1000);
  const angle = ((query.has('angle') ? num('angle', 200) : (now / 1000) * 24) * Math.PI) / 180;
  camera.position
    .set(Math.sin(angle) * Math.cos(pitch), Math.sin(pitch), -Math.cos(angle) * Math.cos(pitch))
    .multiplyScalar(dist)
    .add(target);
  camera.lookAt(target);
  composer.render();
});
