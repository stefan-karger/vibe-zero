import { BufferAttribute, BufferGeometry, Group, Mesh, SphereGeometry, type Scene } from 'three';
import type { Track } from '../track/track';
import type { Environment } from './contracts';
import { createAtlas } from './env/atlas';
import { GROUND } from './env/batch';
import { Corridor } from './env/clearance';
import { City } from './env/kit';
import { buildArcology, buildBasin, buildBeams, buildDam, buildFocals, buildHolograms, buildHorizon, buildLeaning, buildSignWall } from './env/landmarks';
import { cityMaterial, groundMaterial, hologramMaterial, skyMaterial, streakMaterial } from './env/materials';
import { buildHighways } from './env/highways';
import { buildAvenues, buildBridges, buildRoadside } from './env/roadside';
import { buildBlocks, buildCanyon } from './env/towers';
import { FOG } from './shading';

/** Kantenlänge eines Häuserblocks im Straßenraster. */
const BLOCK = 120;

/** Baut Saltglass, die senkrechte Megastadt um das Gezeitensperrwerk, rund um die Strecke. */
export function createEnvironment(scene: Scene, track: Track): Environment {
  const root = new Group();
  root.name = 'umgebung';
  const atlas = createAtlas();
  const city = new City(track, new Corridor(track));
  const { S } = city;

  // Reihenfolge = Vorrang im Grundriss, und innerhalb eines Stadtstücks auch die Zeichenreihenfolge
  buildDam(city);
  buildArcology(city);
  buildFocals(city);
  buildBasin(city);
  buildSignWall(city);
  buildRoadside(city);
  buildLeaning(city);
  buildHighways(city);
  buildAvenues(city);
  buildCanyon(city, (s, side) => {
    if (s > S(11.2) && s < S(19.6) && side > 0) return null;
    if (s > S(25.9) && s < S(29.3)) return null;
    const d = city.district(s);
    return { back: d.back[0] + (d.back[1] - d.back[0]) * (0.5 + 0.5 * Math.sin(s * 0.021 + side)), tall: 1 };
  });
  buildBridges(city);
  buildBlocks(city, BLOCK, 1150);
  buildHolograms(city);
  buildBeams(city);
  buildHorizon(city);

  city.finish(root, cityMaterial(atlas));
  root.add(city.holo.build(hologramMaterial(atlas)), city.streaks.build(streakMaterial()));

  const ground = new Mesh(groundGrid(), groundMaterial(atlas, BLOCK));
  ground.name = 'grund'; ground.renderOrder = 3; ground.frustumCulled = false;
  const sky = new Mesh(new SphereGeometry(1, 32, 40), skyMaterial(atlas));
  sky.name = 'himmel'; sky.renderOrder = 4; sky.frustumCulled = false;
  root.add(ground, sky);

  root.userData.city = city;
  root.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  scene.background = null;
  scene.add(root);
  root.updateMatrixWorld(true);

  return {
    update(camera) { city.cull(camera.position.x, camera.position.z, FOG.end); },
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
