import { BufferAttribute, BufferGeometry, Group, Mesh, SphereGeometry, type Object3D } from 'three';
import type { Track } from '../../track/track';
import type { Environment } from '../../render/contracts';
import { createAtlas } from './city/atlas';
import { GROUND } from './city/batch';
import { BLOCK, buildCity } from './city/build';
import { farGlow, gatherGlow, glowTexture } from './city/glow';
import { CraftLight } from './city/light';
import { cityMaterial, groundMaterial, hologramMaterial, skyMaterial, streakMaterial } from './city/materials';
import { DUSK } from './city/air';
import { setAir } from '../../render/shading';
import { nightRoad } from './road';

/** Baut Saltglass, die senkrechte Megastadt rund um die Strecke. */
export function createEnvironment(scene: Object3D, track: Track): Environment {
  const root = new Group();
  root.name = 'umgebung';
  const atlas = createAtlas();
  const city = buildCity(track);

  // Vor finish(): die Batches geben ihre Puffer danach an die Grafikkarte ab
  const { mass, fine } = city.batches();
  const texels = atlas.image.data as Uint8Array; const size = atlas.image.width;
  const glow = gatherGlow(track, city, [...mass, ...fine], texels, size);
  const near = glowTexture(glow);
  const craft = new CraftLight(track, city.solids.list, glow, city.holo);
  const far = farGlow(track, city, texels, size);
  city.finish(root, cityMaterial(atlas));
  root.add(city.holo.build(hologramMaterial(atlas)), city.streaks.build(streakMaterial()));

  const ground = new Mesh(groundGrid(), groundMaterial(atlas, BLOCK));
  ground.name = 'grund'; ground.renderOrder = 3; ground.frustumCulled = false;
  const sky = new Mesh(new SphereGeometry(1, 32, 40), skyMaterial(atlas));
  sky.name = 'himmel'; sky.renderOrder = 4; sky.frustumCulled = false;
  root.add(ground, sky);

  root.userData.city = city; root.userData.light = craft;
  root.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  scene.add(root);
  root.updateMatrixWorld(true);

  const enter = (): void => setAir(DUSK);
  enter();
  return {
    enter,
    road: nightRoad(near, far),
    light(at, dt) { craft.update(at, dt); },
    update(camera) { city.cull(camera.position.x, camera.position.z, DUSK.end); },
    solid(at) { return city.solids.inside(at.x, at.y, at.z); },
    arches: city.arches.sort((a, b) => a - b),
    stands: [],
    dispose() { near.dispose(); far.dispose(); },
  };
}

/** Bodennetz, feiner als der Dunst sich ändert. */
function groundGrid(): BufferGeometry {
  const n = 44; const x0 = -2900; const z0 = -4700; const w = 7600 / n;
  const pos = new Float32Array((n + 1) * (n + 1) * 3); const idx = new Uint16Array(n * n * 6);
  let p = 0; let q = 0;
  for (let k = 0; k <= n; k++) for (let i = 0; i <= n; i++) { pos[p++] = x0 + i * w; pos[p++] = GROUND; pos[p++] = z0 + k * w; }
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) { const a = k * (n + 1) + i; const b = a + n + 1; idx.set([a, b, a + 1, a + 1, b, b + 1], q); q += 6; }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3)); g.setIndex(new BufferAttribute(idx, 1));
  return g;
}
