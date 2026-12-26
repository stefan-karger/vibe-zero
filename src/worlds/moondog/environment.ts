import { DoubleSide, Group, Mesh, type Object3D } from 'three';
import type { Environment } from '../../render/contracts';
import { setAir } from '../../render/shading';
import type { Track } from '../../track/track';
import { Body } from '../shared/body';
import { bladeMesh, type Blade } from '../shared/boards';
import { LightOnCraft } from '../shared/craft-light';
import { pillars, type Post } from '../shared/pillars';
import { gateSign, litSign } from '../shared/sign';
import { SunMap } from '../shared/sunmap';
import { CLEAR, NIGHT, ON_CRAFT } from './polar/air';
import { archive } from './polar/archive';
import { groundMaterial, groundMesh, groundTiles, snowTexture } from './polar/ground';
import { hullMaterial } from './polar/hull';
import { Mountain } from './polar/mountain';
import { archAt, signals } from './polar/signals';
import { rays, skyDome, swell } from './polar/sky';
import { NAME, signAt, STATION, station } from './polar/station';
import { banks, DARK, gate, SIGN, STONE } from './polar/structures';
import { polarRoad } from './road';

/** Alle Bauwerke als Netze, dazu die Stützen für die Kollision. */
export function buildBodies(track: Track, mountain: Mountain): { arch: Body; base: Body; signs: Blade[]; under: Body; drifts: Body; posts: Post[] } {
  const arch = new Body(); gate(arch, track, mountain); const base = new Body(); const signs = [station(base, track, mountain), ...signals(base, track, mountain)]; archive(base, mountain); const under = new Body(); const posts = pillars(under, track, mountain, STONE, DARK); const drifts = new Body(); banks(drifts, posts, mountain); return { arch, base, signs, under, drifts, posts };
}

/** Baut die Polarnacht an der Station Whiteline. */
export function createPolarNight(scene: Object3D, track: Track): Environment {
  const enter = (): void => setAir(CLEAR);
  enter();
  const root = new Group(); root.name = 'umgebung';
  const mountain = new Mountain(track); const moon = new SunMap(mountain, NIGHT); const prints = { snow: snowTexture(), beams: rays(), glow: { value: 0 } };
  const hull = hullMaterial(moon, prints.glow); const built = new Group(); built.name = 'bauwerke';
  const { arch, base, signs, under, drifts, posts } = buildBodies(track, mountain);
  for (const [name, body] of Object.entries({ tor: arch, station: base, stuetzen: under })) { const mesh = new Mesh(body.geometry(), hull); mesh.name = name; built.add(mesh); }
  // Die Wehen haben den Stoff des Bodens, so bleibt keine Naht. `Body` dreht seine Dreiecke anders herum als der Boden
  const snow = new Mesh(drifts.geometry(), groundMaterial(moon, prints)); snow.name = 'wehen'; snow.material.side = DoubleSide; for (const o of [built.getObjectByName('stuetzen')!, snow]) o.renderOrder = 1; // nach der Fahrbahn, unter der sie meist verschwinden
  const { pos, out } = signAt(track, mountain); const name = litSign(STATION, NAME); name.position.copy(pos); name.lookAt(pos.clone().add(out));
  root.add(groundMesh(groundTiles(track, mountain), groundMaterial(moon, prints)), built, snow, gateSign(track, track.name, SIGN), name, bladeMesh(signs), skyDome(prints.beams, prints.glow));
  root.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
  scene.add(root); root.updateMatrixWorld(true);
  const craft = new LightOnCraft(track, ON_CRAFT);
  return {
    enter,
    road: polarRoad(moon, prints),
    bake(renderer, road) { moon.bake(renderer, [built, road]); craft.lit = moon.probe(renderer, craft.spots); },
    sun: { dir: ON_CRAFT.dir, share: 0.6, lit: (s) => craft.litAt(s) },
    light(at, dt) { craft.update(at, dt, 1 + 0.9 * prints.glow.value); },
    update(_camera, _dt, _time, race) { prints.glow.value = swell(race); },
    solid(at) { return solidAt(at, mountain, posts); },
    arches: [0, archAt(track)],
    stands: [],
    dispose() { moon.dispose(); },
  };
}

/** Steckt der Punkt im Berg oder in einer Stütze? */
export function solidAt(at: { x: number; y: number; z: number }, mountain: Mountain, posts: readonly Post[]): boolean {
  return at.y < mountain.height(at.x, at.z) || posts.some(([x, z, r, top]) => at.y < top && Math.hypot(at.x - x, at.z - z) < r);
}
