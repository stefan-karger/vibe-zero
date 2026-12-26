import { Group, Mesh, PlaneGeometry, ShaderMaterial, Vector3, type IUniform, type Object3D } from 'three';
import type { Environment } from '../../render/contracts';
import { FOG_FRAGMENT, FOG_VERTEX, setAir, shared } from '../../render/shading';
import type { Track } from '../../track/track';
import { bladeMesh, type Blade } from '../shared/boards';
import { Body } from '../shared/body';
import { LightOnCraft } from '../shared/craft-light';
import { pillars, type Post } from '../shared/pillars';
import { gateSign } from '../shared/sign';
import { steelRoad } from './road';
import { NIGHT, ON_CRAFT } from './works/air';
import { cold, HEAT, kindle, type Heat } from './works/heat';
import { hullMaterial } from './works/hull';
import { clouds, skyDome, steam } from './works/sky';
import { nearby, RACK, STACKER } from './works/nearby';
import { signals } from './works/signals';
import { DARK, finished, FINISHED, gate, mains, PORTAL, SIGN, STONE, works } from './works/structures';
import { groundMesh, Yard } from './works/yard';

/** Bogenlänge des Portals vor dem Hitzefeld. */
const portalAt = (track: Track): number => track.zones.find((z) => z.kind === 'heat')!.s0 - PORTAL.ahead;

/** Tafel am Portal, so breit wie die Fahrbahn darunter: Schraffiert ist, was heiß ist, daneben bleibt sie dunkel. */
function heatSign(track: Track, heat: IUniform<Heat>): Mesh {
  const f = track.frameAt(portalAt(track)); const wide = f.width; const { low, high } = PORTAL;
  const mesh = new Mesh(new PlaneGeometry(wide, high), new ShaderMaterial({
    name: 'hitzetafel', uniforms: { uAir: shared.uAir, uHeat: heat },
    vertexShader: `${FOG_VERTEX} varying vec2 vAt; void main() { vAt = position.xy; vec4 w = modelMatrix * vec4(position, 1.0); vFog = fogAt(w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${FOG_FRAGMENT} ${HEAT} varying vec2 vAt;
      void main() {
        float px = fwidth(vAt.x) + 0.02; float rim = vAt.x - uHeat.sign * ${(wide / 2).toFixed(2)}; float w = abs(fract((vAt.x + vAt.y) / 6.4) - 0.5) * 6.4; float bar = smoothstep(1.7 + px, 1.7 - px, w);
        float on = smoothstep(-px, px, rim); float line = smoothstep(0.4 + px, 0.4, abs(rim));
        vec3 col = mix(vec3(0.012, 0.011, 0.012), mix(vec3(0.050, 0.0035, 0.0025), vec3(1.15, 0.060, 0.034), bar), on); gl_FragColor = vec4(applyFog(mix(col, vec3(1.25, 1.42, 1.60), line), vFog), 1.0);
      }`,
  }));
  mesh.name = 'hitzetafel'; mesh.position.copy(f.pos).addScaledVector(new Vector3(0, 1, 0), low + high / 2).addScaledVector(f.tangent, -0.2); mesh.lookAt(mesh.position.clone().sub(f.tangent)); return mesh;
}

/** Alles Gebaute neben und unter der Fahrbahn. */
export function buildBodies(track: Track, yard: Yard): { arch: Body; under: Body; plant: Body; signs: Blade[]; posts: Post[] } {
  const arch = new Body(); gate(arch, track, yard); const under = new Body(); const posts = pillars(under, track, yard, STONE, DARK); const plant = new Body(); works(plant, yard); mains(plant, track, yard); nearby(plant, track, yard); finished(plant, track, yard); const signs = signals(plant, track, yard); return { arch, under, plant, signs, posts };
}

/** Steckt der Punkt im Boden oder in einem Pfeiler? */
export const solidAt = (at: Vector3, yard: Yard, posts: readonly Post[]): boolean => at.y < yard.height(at.x, at.z) || posts.some(([x, z, r, top]) => at.y < top && Math.hypot(at.x - x, at.z - z) < r);

/** Baut das Stahlwerk im Cinder Basin. */
export function createFoundry(scene: Object3D, track: Track): Environment {
  let waited = false; const enter = (): void => { setAir(NIGHT); waited = false; }; enter();
  const root = new Group(); root.name = 'umgebung'; const yard = new Yard(); const heat: IUniform<Heat> = { value: cold() }; const sheet = clouds(); const hull = hullMaterial(heat, sheet, yard);
  const { arch, under, plant, signs, posts } = buildBodies(track, yard);
  for (const [name, body] of Object.entries({ tor: arch, stuetzen: under, werk: plant })) { const mesh = new Mesh(body.geometry(), hull); mesh.name = name; root.add(mesh); }
  root.add(groundMesh(yard, sheet), gateSign(track, track.name, SIGN), heatSign(track, heat), bladeMesh(signs), skyDome(), steam(sheet, heat, yard));
  root.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; }); scene.add(root); root.updateMatrixWorld(true);
  const craft = new LightOnCraft(track, ON_CRAFT);
  return {
    enter, road: steelRoad(heat, sheet), light(at, dt) { craft.update(at, dt); },
    // Weich nur, wer in der Aufstellung zwischen Rennen und Zeitfahren wechselt. Nach einem Neustart steht das Werk sofort, wie es soll
    update(_camera, dt, _time, race) { const waits = race.phase !== 'green'; kindle(heat.value, race, waits && waited ? dt : Infinity); waited = waits; },
    solid(at) { return solidAt(at, yard, posts); },
    arches: [0, FINISHED, portalAt(track), RACK, STACKER], stands: [], rear: 5000 /* sonst verschwände der Heizturm mitten auf der Geraden vor dem hellen Dampf */, dispose() {},
  };
}
