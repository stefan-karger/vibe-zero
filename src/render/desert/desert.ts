import { Group, Mesh, type Object3D } from 'three';
import type { Track } from '../../track/track';
import type { Environment } from '../contracts';
import { setAir } from '../shading';
import { AFTERNOON } from './air';
import { Dunes } from './dunes';
import { facadeMaterial } from './facade';
import { sandMaterial, sandMesh, sandTiles } from './ground';
import { Body } from './kit';
import { SunOnCraft } from './light';
import { desertRoad } from './road';
import { skyDome } from './sky';
import { cradle, gate, gateSign, hoops, pillars, type Post } from './structures';
import { SunMap } from './sunmap';
import { buildTowers, inTower } from './towers';

/** Alle Bauwerke als Netze, dazu die Stützen für die Kollision. */
export function buildBodies(track: Track, dunes: Dunes): { city: Body; rings: Body; under: Body; posts: Post[] } {
  const city = new Body(); buildTowers(city, dunes); cradle(city, track, dunes); gate(city, track, dunes);
  const rings = new Body(); hoops(rings, track); const under = new Body(); return { city, rings, under, posts: pillars(under, track, dunes) };
}

/** Baut die Wüste vor Neo Dubai. */
export function createDesert(scene: Object3D, track: Track): Environment {
  const enter = (): void => setAir(AFTERNOON);
  enter();
  const root = new Group(); root.name = 'umgebung';
  const dunes = new Dunes(track); const sun = new SunMap(dunes);
  const sand = sandMesh(sandTiles(track, dunes), sandMaterial(sun));
  const facade = facadeMaterial(sun); const built = new Group(); built.name = 'bauwerke';
  const { city, rings, under, posts } = buildBodies(track, dunes);
  for (const [name, body] of Object.entries({ stadt: city, ringe: rings, stuetzen: under })) { const mesh = new Mesh(body.geometry(), facade); mesh.name = name; built.add(mesh); }
  root.add(sand, built, gateSign(track, track.name), skyDome());
  root.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  scene.add(root); root.updateMatrixWorld(true);
  const craft = new SunOnCraft(track);
  return {
    enter,
    road: desertRoad(sun),
    bake(renderer, road) { sun.bake(renderer, [built, road]); craft.lit = sun.probe(renderer, craft.spots); },
    light(at, dt) { craft.update(at, dt); },
    update() {},
    solid(at) { return solidAt(at, dunes, posts); },
    dispose() { sun.dispose(); },
  };
}

/** Steckt der Punkt im Sand, in einem Turm oder in einer Stütze? */
export function solidAt(at: { x: number; y: number; z: number }, dunes: Dunes, posts: readonly Post[]): boolean {
  return at.y < dunes.height(at.x, at.z) || inTower(at.x, at.y, at.z, dunes) || posts.some(([x, z, r, top]) => at.y < top && Math.hypot(at.x - x, at.z - z) < r);
}
