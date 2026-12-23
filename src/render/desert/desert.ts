import { Group, Mesh, type Scene } from 'three';
import { createFrame, createSurfacePoint, type Track } from '../../track/track';
import type { Environment } from '../contracts';
import { setAir, shared } from '../shading';
import { AFTERNOON } from './air';
import { Dunes } from './dunes';
import { facadeMaterial } from './facade';
import { sandMaterial, sandMesh } from './ground';
import { Body } from './kit';
import { desertRoad } from './road';
import { skyDome } from './sky';
import { cradle, gate, hoops, pillars } from './structures';
import { SunMap } from './sunmap';
import { buildTowers, inTower } from './towers';

/** Baut die Wüste vor Neo Dubai. */
export function createDesert(scene: Scene, track: Track): Environment {
  setAir(AFTERNOON);
  const root = new Group(); root.name = 'umgebung';
  const dunes = new Dunes(track); const sun = new SunMap();
  const sand = sandMesh(track, dunes, sandMaterial(sun));
  const facade = facadeMaterial(sun); const built = new Group(); built.name = 'bauwerke';
  const city = new Body(); buildTowers(city, dunes); cradle(city, track, dunes); gate(city, track, dunes);
  const rings = new Body(); hoops(rings, track); const under = new Body(); const posts = pillars(under, track, dunes);
  for (const [name, body] of Object.entries({ stadt: city, ringe: rings, stuetzen: under })) { const mesh = new Mesh(body.geometry(), facade); mesh.name = name; built.add(mesh); }
  root.add(sand, built, skyDome());
  root.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  scene.background = null; scene.add(root); root.updateMatrixWorld(true);
  const frame = createFrame(); const spot = createSurfacePoint();
  return {
    road: desertRoad(sun),
    bake(renderer, road) { sun.bake(renderer, [{ object: sand, lower: 3 }, { object: built, lower: 0 }, { object: road, lower: 0 }], Math.min(4096, renderer.capabilities.maxTextureSize)); },
    light(at) {
      track.surface(track.frameAt(at.s, frame), at.u, 0, spot); const { lateral: r, normal: u } = spot; const v = frame.tangent;
      shared.uFrame.value.set(r.x, r.y, r.z, u.x, u.y, u.z, -v.x, -v.y, -v.z);
    },
    update() {},
    solid(at) { return at.y < dunes.height(at.x, at.z) || inTower(at.x, at.y, at.z) || posts.some(([x, z, r, top]) => at.y < top && Math.hypot(at.x - x, at.z - z) < r); },
  };
}
