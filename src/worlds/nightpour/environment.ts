import { Group, Mesh, PlaneGeometry, ShaderMaterial, Vector3, type IUniform, type Object3D } from 'three';
import type { Environment } from '../../render/contracts';
import { FOG_FRAGMENT, FOG_VERTEX, setAir, shared } from '../../render/shading';
import type { Track } from '../../track/track';
import { Body } from '../shared/body';
import { LightOnCraft } from '../shared/craft-light';
import { pillars, type Post } from '../shared/pillars';
import { gateSign } from '../shared/sign';
import { steelRoad } from './road';
import { NIGHT, ON_CRAFT } from './works/air';
import { hullMaterial } from './works/hull';
import { clouds, skyDome, steam } from './works/sky';
import { gate, mains, PORTAL, SIGN, STONE, works } from './works/structures';
import { groundMesh, HEAT, Yard, type Heat } from './works/yard';

/** Tafel am Portal, so breit wie die Fahrbahn darunter: Schraffiert ist, was heiß ist, daneben bleibt sie dunkel. */
function heatSign(track: Track, heat: IUniform<Heat>): Mesh {
  const f = track.frameAt(track.zones.find((z) => z.kind === 'heat')!.s0 - PORTAL.ahead); const wide = f.width; const { low, high } = PORTAL;
  const mesh = new Mesh(new PlaneGeometry(wide, high), new ShaderMaterial({
    name: 'hitzetafel', uniforms: { uAir: shared.uAir, uHeat: heat },
    vertexShader: `${FOG_VERTEX} varying vec2 vAt; void main() { vAt = position.xy; vec4 w = modelMatrix * vec4(position, 1.0); vFog = fogAt(w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${FOG_FRAGMENT} ${HEAT} varying vec2 vAt;
      void main() {
        float px = fwidth(vAt.x) + 0.02; float rim = vAt.x - uHeat.edge * ${(wide / 2).toFixed(2)}; float w = abs(fract((vAt.x + vAt.y) / 6.4) - 0.5) * 6.4; float bar = smoothstep(1.7 + px, 1.7 - px, w);
        float on = smoothstep(-px, px, rim) * uHeat.power; float line = smoothstep(0.4 + px, 0.4, abs(rim)) * uHeat.power;
        vec3 col = mix(vec3(0.012, 0.011, 0.012), mix(vec3(0.050, 0.0035, 0.0025), vec3(1.15, 0.060, 0.034), bar), on); gl_FragColor = vec4(applyFog(mix(col, vec3(1.25, 1.42, 1.60), line), vFog), 1.0);
      }`,
  }));
  mesh.name = 'hitzetafel'; mesh.position.copy(f.pos).addScaledVector(new Vector3(0, 1, 0), low + high / 2).addScaledVector(f.tangent, -0.2); mesh.lookAt(mesh.position.clone().sub(f.tangent)); return mesh;
}

/** Alles Gebaute neben und unter der Fahrbahn. */
export function buildBodies(track: Track, yard: Yard): { arch: Body; under: Body; plant: Body; posts: Post[] } {
  const arch = new Body(); gate(arch, track, yard); const under = new Body(); const posts = pillars(under, track, yard, STONE); const plant = new Body(); works(plant, yard); mains(plant, track, yard); return { arch, under, plant, posts };
}

/** Steckt der Punkt im Boden oder in einem Pfeiler? */
export const solidAt = (at: Vector3, yard: Yard, posts: readonly Post[]): boolean => at.y < yard.height(at.x, at.z) || posts.some(([x, z, r, top]) => at.y < top && Math.hypot(at.x - x, at.z - z) < r);

/** Baut das Stahlwerk im Cinder Basin. ENTWURF für die Probe auf Verwechslung. */
export function createFoundry(scene: Object3D, track: Track): Environment {
  const enter = (): void => setAir(NIGHT); enter();
  const root = new Group(); root.name = 'umgebung'; const yard = new Yard(); const heat: IUniform<Heat> = { value: { edge: 1 / 3, power: 0, level: 0 } }; const sheet = clouds(); const hull = hullMaterial(heat);
  const { arch, under, plant, posts } = buildBodies(track, yard);
  for (const [name, body] of Object.entries({ tor: arch, stuetzen: under, werk: plant })) { const mesh = new Mesh(body.geometry(), hull); mesh.name = name; root.add(mesh); }
  root.add(groundMesh(yard), gateSign(track, track.name, SIGN), heatSign(track, heat), skyDome(), steam(sheet));
  root.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; }); scene.add(root); root.updateMatrixWorld(true);
  const craft = new LightOnCraft(track, ON_CRAFT);
  return {
    enter, road: steelRoad(heat, sheet), light(at, dt) { craft.update(at, dt); },
    update(_camera, _dt, _time, race) { heat.value.power = race.stage > 0 ? 1 : 0; heat.value.edge = race.stage > 1 ? 0 : 1 / 3; heat.value.level = race.stage > 1 ? 1 : 0; },
    solid(at) { return solidAt(at, yard, posts); },
    arches: [0], stands: [], rear: 5000 /* sonst verschwände der Heizturm mitten auf der Geraden vor dem hellen Dampf */, dispose() {},
  };
}
