import { Group, Mesh, Vector3, type Object3D } from 'three';
import type { Track } from '../../track/track';
import type { Environment } from '../../render/contracts';
import { setAir } from '../../render/shading';
import { AFTERNOON, DAY, ON_CRAFT } from './desert/air';
import { Dunes } from './desert/dunes';
import { depthMaterial, facadeMaterial } from './desert/facade';
import { sandMaterial, sandMesh, sandTiles } from './desert/ground';
import { bladeMesh, type Blade } from '../shared/boards';
import { Body } from '../shared/body';
import { LightOnCraft } from '../shared/craft-light';
import { pillars, type Post } from '../shared/pillars';
import { gateSign } from '../shared/sign';
import { desertRoad } from './road';
import { skyDome } from './desert/sky';
import { BRONZE, PALE } from './desert/looks';
import { signals } from './desert/signals';
import { cradle, gate, hoops, hoopSpots, SIGN } from './desert/structures';
import { SunMap } from '../shared/sunmap';
import { buildTowers, inTower, TOWERS } from './desert/towers';

/** Alle Bauwerke als Netze, dazu die Stützen für die Kollision. */
export function buildBodies(track: Track, dunes: Dunes): { city: Body; rings: Body; under: Body; signs: Blade[]; posts: Post[] } {
  const city = new Body(); buildTowers(city, dunes); cradle(city, track, dunes); gate(city, track, dunes); const signs = signals(city, track, dunes);
  const rings = new Body(); hoops(rings, track); const under = new Body(); return { city, rings, under, signs, posts: pillars(under, track, dunes, PALE, BRONZE) };
}

/** Baut die Wüste vor Neo Dubai. */
export function createDesert(scene: Object3D, track: Track): Environment {
  const enter = (): void => setAir(AFTERNOON);
  enter();
  const root = new Group(); root.name = 'umgebung';
  const dunes = new Dunes(track); const sun = new SunMap(dunes, DAY);
  const sand = sandMesh(sandTiles(track, dunes), sandMaterial(sun));
  const facade = facadeMaterial(sun); const depth = depthMaterial(); const front = new Group(); front.name = 'tiefe'; const built = new Group(); built.name = 'bauwerke';
  const { city, rings, under, signs, posts } = buildBodies(track, dunes);
  for (const [name, body] of Object.entries({ stadt: city, ringe: rings, stuetzen: under })) { const mesh = new Mesh(body.geometry(), facade); mesh.name = name; built.add(mesh); const ahead = new Mesh(mesh.geometry, depth); ahead.renderOrder = -1; front.add(ahead); }
  root.add(front, sand, built, gateSign(track, track.name, SIGN), bladeMesh(signs), skyDome());
  root.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  scene.add(root); root.updateMatrixWorld(true);
  const craft = new LightOnCraft(track, ON_CRAFT);
  return {
    enter,
    road: desertRoad(sun),
    bake(renderer, road) { sun.bake(renderer, [built, road]); craft.lit = sun.probe(renderer, craft.spots); },
    sun: { dir: ON_CRAFT.dir, share: 0.66, lit: (s) => craft.litAt(s) },
    light(at, dt) { craft.update(at, dt); },
    update() {},
    solid(at) { return solidAt(at, dunes, posts); },
    arches: [0, ...hoopSpots(track)],
    stands: TOWERS.filter(({ r }) => r > 0).map(({ x, z }) => new Vector3(x, dunes.height(x, z), z)),
    dispose() { sun.dispose(); },
  };
}

/** Steckt der Punkt im Sand, in einem Turm oder in einer Stütze? */
export function solidAt(at: { x: number; y: number; z: number }, dunes: Dunes, posts: readonly Post[]): boolean {
  return at.y < dunes.height(at.x, at.z) || inTower(at.x, at.y, at.z, dunes) || posts.some(([x, z, r, top]) => at.y < top && Math.hypot(at.x - x, at.z - z) < r);
}
