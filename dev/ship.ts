// Drehteller für den Gleiter, mit der echten Render-Pipeline.
// ?angle=<Grad> 0 = von vorn, 90 = rechte Seite, 180 = von hinten. Ohne angle dreht sich die Kamera.
// ?pitch=<Grad>&dist=<m>&fov=<Grad>, dazu throttle, boost, brake, steer, lean, speed, roll=<Grad>, air=1, alarm=1|2 mit pulse=0..1
// ?fleet=<n> zeigt ein Feld aus n Gleitern, ?bg=neon|grey|black|white
// ?form=parallax|undertow|longshot zeigt einen Gleiter aus Blender
// ?flossen=0 blendet beim einzelnen Gleiter die Heckflossen aus
// ?licht=links-magenta zeigt eine Lichtlage der Strecke: links, rechts oder oben mit magenta, cyan, violett oder amber, dazu dunkel,
// mit Komma verbunden (links-magenta,rechts-cyan,dunkel). Ohne den Parameter ist das Licht neutral
// ?netz=1 legt das Gitter seiner Dreiecke darüber, ?ton=1 zeigt ihn als Tonmodell mit seinen echten Normalen: so vergleicht man Formen
// ?bloom=0&plumes=0&info=0 für Messbilder (scripts/score-ship.mjs)
import { BackSide, Box3, Color, Group, LineBasicMaterial, LineSegments, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, SphereGeometry, Vector3, WebGLRenderer, WireframeGeometry } from 'three';
import type { ShipVisualState } from '../src/render/contracts';
import { Pipeline } from '../src/render/pipeline';
import { FINLESS, FORM as LIMELIGHT } from '../src/vehicles/limelight/model';
import { VEHICLES } from '../src/vehicles';
import { createFleet } from '../src/vehicles/shared/fleet';
import { createPlayer } from '../src/vehicles/shared/player';
import { setAir, shared } from '../src/render/shading';

const query = new URLSearchParams(location.search);
const kind = query.get('form');
const FORM = VEHICLES.find((v) => v.id === kind)?.form ?? LIMELIGHT;
await FORM.load?.();
const num = (key: string, fallback: number): number => {
  const v = Number.parseFloat(query.get(key) ?? '');
  return Number.isFinite(v) ? v : fallback;
};
const rad = Math.PI / 180;

const renderer = new WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
document.body.appendChild(renderer.domElement);
const scene = new Scene();
const camera = new PerspectiveCamera(num('fov', 45), 1, 0.3, 4000);
const pipeline = new Pipeline(renderer, scene, camera);
pipeline.bloom = num('bloom', pipeline.bloom);

const bg = query.get('bg') ?? 'neon';
if (bg === 'neon') {
  const vertexShader = 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  const sky = new ShaderMaterial({
    side: BackSide, depthWrite: false, vertexShader,
    fragmentShader: /* glsl */ `
      varying vec3 vP;
      float hash(float n) { return fract(sin(n) * 43758.5453); }
      void main() {
        vec3 d = normalize(vP);
        float h = d.y; float a = atan(d.x, d.z) * 12.0;
        vec3 c = mix(vec3(0.10, 0.02, 0.14), vec3(0.004, 0.005, 0.022), smoothstep(-0.02, 0.45, h));
        c += vec3(0.35, 0.05, 0.28) * exp(-abs(h) * 22.0);
        float id = floor(a); float top = 0.05 + 0.24 * hash(id) * hash(id + 7.0);
        float x = fract(a);
        if (h < top && x > 0.08 && x < 0.92) {
          c = vec3(0.010, 0.010, 0.030);
          vec3 neon = hash(id + 3.0) > 0.5 ? vec3(0.95, 0.06, 0.55) : vec3(0.04, 0.55, 0.95);
          c += neon * step(abs(x - 0.5 - 0.3 * (hash(id + 5.0) - 0.5)), 0.035) * step(0.45, hash(id + 1.0)) * 0.8;
          c += vec3(0.5, 0.35, 0.2) * step(0.86, hash(floor(h * 160.0) + id * 31.0 + floor(x * 8.0) * 7.0)) * 0.35;
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  scene.add(new Mesh(new SphereGeometry(1500, 32, 24), sky));
  const floor = new Mesh(new PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new ShaderMaterial({
    vertexShader,
    fragmentShader: /* glsl */ `
      varying vec3 vP;
      void main() {
        float d = length(vP.xz);
        vec2 g = abs(fract(vP.xz * vec2(0.125, 0.0625)) - 0.5);
        vec3 c = vec3(0.012, 0.011, 0.030);
        c += vec3(0.05, 0.10, 0.22) * (1.0 - smoothstep(0.0, 0.012, 0.5 - max(g.x, g.y)));
        ${query.has('fleet') ? '' : `
        // Schatten und Schwebefeld unter dem Gleiter
        vec2 q = vP.xz / vec2(2.3, 3.9); float s = dot(q, q);
        c *= 1.0 - 0.85 * exp(-s * 1.6);
        c += vec3(0.02, 0.13, 0.22) * exp(-s * 2.2);`}
        c = mix(c, vec3(0.10, 0.02, 0.14), smoothstep(20.0, 420.0, d));
        gl_FragColor = vec4(c, 1.0);
      }`,
  }));
  floor.position.y = -1.0;
  scene.add(floor);
} else {
  scene.background = new Color(bg === 'white' ? 0xffffff : bg === 'black' ? 0x000000 : 0x565c66);
}

const boost = num('boost', 0);
const state: ShipVisualState = {
  throttle: num('throttle', 0.85), boost, brake: num('brake', 0), steer: num('steer', 0), lean: num('lean', 0),
  speed: num('speed', 0.85 + boost * 0.55), airborne: num('air', 0) > 0,
  alarm: num('alarm', 0), pulse: num('pulse', 1),
};

// Klare Luft: Auf dem Drehteller soll nichts im Dunst verschwinden
setAir({ low: [0.02, 0.02, 0.05], high: [0.01, 0.01, 0.03], mid: [0.02, 0.02, 0.05], cool: [0.05, 0.03, 0.08], warm: [0.05, 0.03, 0.08], sun: [1, 0], density: 0, end: 9000, rise: 1, haze: [], tint: [0, 0, 0], hazeGain: 0, dip: { at: [0, 0, 1], by: 0 } });
const NEON: Record<string, readonly [number, number, number]> = { magenta: [0.17, 0.01, 0.13], cyan: [0.00, 0.12, 0.17], violett: [0.09, 0.02, 0.18], amber: [0.17, 0.09, 0.01] };
for (const part of (query.get('licht') ?? '').split(',')) {
  const [side = '', color = ''] = part.split('-'); const column = ['links', 'rechts', 'oben'].indexOf(side); const c = NEON[color];
  if (part === 'dunkel') shared.uOpen.value = 0.35;
  if (column >= 0 && c) c.forEach((x, i) => { shared.uShine.value.elements[column * 3 + i] = x * (side === 'oben' ? 0.4 : 1); });
}

const fleetSize = Math.max(0, Math.round(num('fleet', 0)));
const root = new Group();
scene.add(root);
const ship = createPlayer(num('flossen', 1) === 0 ? FINLESS : FORM);
const fleet = createFleet(Array.from({ length: Math.max(1, fleetSize) }, () => FORM), FORM);
if (fleetSize) root.add(fleet.object); else root.add(ship.object);
if (num('plumes', 1) === 0) root.traverse((o) => { if (o.name === 'plumes') o.scale.setScalar(1e-6); });
// Wie im Spiel: Lenken und Seitenschub legen den Gleiter in die Kurve
ship.object.rotation.z = num('roll', -(state.steer * 0.3 + state.lean * 0.34) / rad) * rad;

const resize = (): void => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  pipeline.resize(innerWidth, innerHeight, Math.min(2, devicePixelRatio) * num('scale', 1));
};
addEventListener('resize', resize);
resize();

const hull = ship.object.getObjectByName('hull') as Mesh;
if (query.has('ton') || query.has('netz')) {
  hull.material = new ShaderMaterial({
    vertexShader: 'varying vec3 vN; void main() { vN = normalize(normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 vN; void main() { vec3 n = normalize(vN); float l = 0.10 + 0.55 * max(dot(n, normalize(vec3(0.5, 0.9, 0.35))), 0.0) + 0.16 * max(dot(n, normalize(vec3(-0.8, 0.3, -0.5))), 0.0); gl_FragColor = vec4(vec3(l), 1.0); }',
  });
  if (query.has('netz')) hull.add(new LineSegments(new WireframeGeometry(hull.geometry), new LineBasicMaterial({ color: 0x0a3a66 })));
}
const size = new Box3().setFromBufferAttribute(hull.geometry.attributes['position'] as never);
const extent = size.getSize(new Vector3());
const info = document.getElementById('info')!;
info.hidden = num('info', 1) === 0;

const place = new Matrix4();
const pitch = num('pitch', 14) * rad;
const dist = num('dist', 9);
const target = new Vector3(0, num('ziely', 0.1), num('zielz', fleetSize ? 0 : 0.1)); // Blickpunkt, z. B. -2.8 für die Nase
renderer.info.autoReset = false;

ship.update(state, 10, 0); // Übergänge überspringen, damit schon das erste Bild stimmt
let last = performance.now();
let frames = 0;
renderer.setAnimationLoop((now: number) => {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  const time = now / 1000;
  const angle = query.has('angle') ? num('angle', 200) * rad : time * 24 * rad;
  camera.position.set(Math.sin(angle) * Math.cos(pitch), Math.sin(pitch), -Math.cos(angle) * Math.cos(pitch)).multiplyScalar(dist).add(target);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  if (fleetSize) {
    for (let i = 0; i < fleetSize; i++) {
      const row = Math.floor(i / 4);
      place.makeRotationZ(0.12 * Math.sin(time * 1.3 + i * 2.1));
      place.setPosition((i % 4 - 1.5) * 6.2 + (row % 2) * 2.4, 0.15 * Math.sin(time * 2 + i), 4 - row * 11 - (i % 3) * 2.5);
      fleet.set(i, place, i % 5 === 0 ? 1 + Math.max(boost, 0.8) : state.throttle);
    }
    fleet.commit(fleetSize, camera, time);
  } else ship.update(state, dt, time);
  renderer.info.reset();
  pipeline.render({ blur: num('blur', 0), flash: 0 });
  if (frames++ % 20 === 0) {
    // Himmel und Boden (2) und die acht Durchgänge der Pipeline abziehen
    const extra = bg === 'neon' ? 2 : 0;
    const post = bg === 'neon' ? 32 * 23 * 2 + 2 : 0;
    const calls = renderer.info.render.calls - extra - 8;
    const triangles = renderer.info.render.triangles - post - 8;
    info.textContent = fleetSize
      ? `${fleetSize} gliders, ${triangles} triangles, ${calls} draw calls, ${fleet.object.children.map((m) => `${m.name} ${(m as unknown as { count: number }).count} x ${((m as Mesh).geometry.index?.count ?? 0) / 3}`).join(', ')}`
      : `${triangles} triangles, ${calls} draw calls, ${extent.x.toFixed(2)} x ${extent.y.toFixed(2)} x ${extent.z.toFixed(2)} m, lowest y ${size.min.y.toFixed(2)}`;
  }
  document.body.dataset['ready'] = String(frames);
});
