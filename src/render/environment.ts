import { CircleGeometry, Color, DirectionalLight, FogExp2, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, SphereGeometry, Vector3, type Scene } from 'three';
import type { Track } from '../track/track';
import type { Environment } from './contracts';
import { Batch } from './env/batch';
import { buildCity } from './env/city';
import { Corridor } from './env/clearance';
import { buildDam } from './env/dam';
import { HAZE_DENSITY, SUN, createUniforms } from './env/glsl';
import { Falls, Lights, Signs, type Kit } from './env/kit';
import { buildHarbour, buildLinks, buildSpillway, buildTower } from './env/landmarks';
import { fallMaterial, flareMaterial, signMaterial, skyMaterial, solidMaterial, streakMaterial, waterMaterial } from './env/materials';
import { buildTrackside } from './env/trackside';

/** Baut die Hafenstadt Saltglass Barrage samt Himmel, Wasser, Licht und Dunst um die Strecke. */
export function createEnvironment(scene: Scene, track: Track): Environment {
  const root = new Group();
  root.name = 'umgebung';
  const uniforms = createUniforms();
  const solid = solidMaterial(uniforms);

  const batches = new Map<string, Batch>();
  const kit: Kit = {
    track,
    corridor: new Corridor(track),
    lights: new Lights(),
    falls: new Falls(),
    signs: new Signs(),
    batch(name) {
      let b = batches.get(name);
      if (!b) batches.set(name, (b = new Batch()));
      return b;
    },
    S: (t) => track.sAtT(t),
  };

  buildTower(kit);
  buildDam(kit);
  buildSpillway(kit);
  buildTrackside(kit);
  const harbour = buildHarbour(kit, root, solid);
  buildLinks(kit);
  buildCity(kit, root, solid);

  const one = new Matrix4();
  const white = new Color(1, 1, 1);
  for (const [name, b] of batches) {
    if (!b.iCount) continue;
    // Als Instanznetz mit einem Exemplar: so gibt es nur ein Shaderprogramm, das spart beim Start rund 0,3 s.
    const m = new InstancedMesh(b.geometry(), solid, 1);
    m.setMatrixAt(0, one);
    m.setColorAt(0, white);
    m.computeBoundingSphere();
    m.name = name;
    m.userData.solid = true;
    root.add(m);
  }
  root.add(kit.signs.build(signMaterial(uniforms)), kit.falls.build(fallMaterial(uniforms)));
  const [flares, streaks] = kit.lights.build(flareMaterial(uniforms), streakMaterial(uniforms));
  flares.name = 'lichthoefe';
  streaks.name = 'spiegelungen';
  root.add(flares, streaks);

  // Himmel und Wasser laufen nach den festen Körpern, damit verdeckte Pixel nichts kosten.
  const sky = new Mesh(new SphereGeometry(1, 32, 24), skyMaterial(uniforms));
  sky.name = 'himmel';
  sky.renderOrder = -20;
  const water = new Mesh(new CircleGeometry(8400, 64).rotateX(-Math.PI / 2), waterMaterial(uniforms));
  water.name = 'wasser';
  water.renderOrder = -10;
  sky.frustumCulled = water.frustumCulled = false;
  root.add(sky, water);

  // Lichter für Strecke und Gleiter; die Umgebung rechnet dasselbe Licht im Shader.
  const key = new DirectionalLight(0xff9a66, 2.4);
  key.position.copy(SUN);
  const fill = new DirectionalLight(0x7fa6c4, 0.7);
  fill.position.set(-SUN.x, 0.8, -SUN.z);
  root.add(key, fill, new HemisphereLight(0x7f9db4, 0x2c3f42, 1.5));

  const fogColor = new Color();
  scene.background = new Color(0.3, 0.15, 0.13);
  scene.fog = new FogExp2(0x000000, HAZE_DENSITY);
  scene.fog.color = fogColor;
  scene.add(root);
  root.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  root.updateMatrixWorld(true);

  const dir = new Vector3();
  const sunAz = Math.hypot(SUN.x, SUN.z);
  return {
    sunDirection: SUN.clone(),
    update(camera, _dt, time) {
      uniforms.uTime.value = time;
      harbour.update(time);
      // Nebelfarbe für fremde Materialien: der Dunst in Blickrichtung (wie skyBase am Horizont).
      camera.getWorldDirection(dir);
      const l = Math.hypot(dir.x, dir.z) || 1;
      const k = (dir.x * SUN.x + dir.z * SUN.z) / (l * sunAz) * 0.5 + 0.5;
      const a = smooth(0.15, 0.9, k); const b = smooth(0.68, 1, k) * 0.9;
      fogColor.setRGB(
        mix(mix(0.15, 0.42, a), 0.68, b) * 0.94,
        mix(mix(0.125, 0.165, a), 0.265, b) * 0.94,
        mix(mix(0.165, 0.14, a), 0.115, b) * 0.94,
      );
    },
  };
}

function mix(a: number, b: number, t: number): number { return a + (b - a) * t; }
function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
