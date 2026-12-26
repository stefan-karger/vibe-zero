import { Group, Mesh, PlaneGeometry, ShaderMaterial, Vector3, type BufferGeometry, type IUniform, type Object3D } from 'three';
import type { Environment, Finale } from '../../render/contracts';
import { FOG_FRAGMENT, FOG_VERTEX, setAir, shared } from '../../render/shading';
import type { Track } from '../../track/track';
import { bladeMesh, type Blade } from '../shared/boards';
import { Body, Skin } from '../shared/body';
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

/** Der Lichtbogen hinter dem Start, unter dem der Cup endet. `from` und `to` nennen seine Punkte im Netz des Werks. */
function finale(works: BufferGeometry, [from, to]: readonly [number, number]): Finale {
  const col = works.getAttribute('aCol'); const pos = works.getAttribute('position'); const paint = col.array as Uint8Array; const rest = paint.slice(from * 4, to * 4);
  const tubes: number[] = []; for (let i = from; i < to; i++) if (paint[i * 4 + 3] === Skin.Light) tubes.push(i);
  const low = Math.min(...tubes.map((i) => pos.getY(i))); const high = Math.max(...tubes.map((i) => pos.getY(i)));
  return {
    at: FINISHED,
    light(color, share = 1) {
      paint.set(rest, from * 4);
      // Farbe wie auf dem Bildschirm, so liegt sie auch im Netz. Aus ist eine Röhre nicht schwarz, sondern matt
      if (color) { const rgb = [1, 3, 5].map((k) => parseInt(color.slice(k, k + 2), 16)); for (const i of tubes) { const on = 0.2 + 0.8 * Math.max(0, Math.min(1, (share * 1.12 - (pos.getY(i) - low) / (high - low)) / 0.12)); rgb.forEach((c, k) => { paint[i * 4 + k] = c * on; }); } }
      col.needsUpdate = true;
    },
  };
}

/** Alles Gebaute neben und unter der Fahrbahn. `bow` nennt die Punkte des Bogens aus finale() in `plant`. */
export function buildBodies(track: Track, yard: Yard): { arch: Body; under: Body; plant: Body; bow: readonly [number, number]; signs: Blade[]; posts: Post[] } {
  const arch = new Body(); gate(arch, track, yard); const under = new Body(); const posts = pillars(under, track, yard, STONE, DARK); const plant = new Body(); works(plant, yard); mains(plant, track, yard); nearby(plant, track, yard); const from = plant.size; finished(plant, track, yard); const bow = [from, plant.size] as const; const signs = signals(plant, track, yard); return { arch, under, plant, bow, signs, posts };
}

/** Steckt der Punkt im Boden oder in einem Pfeiler? */
export const solidAt = (at: Vector3, yard: Yard, posts: readonly Post[]): boolean => at.y < yard.height(at.x, at.z) || posts.some(([x, z, r, top]) => at.y < top && Math.hypot(at.x - x, at.z - z) < r);

/** Baut das Stahlwerk im Cinder Basin. */
export function createFoundry(scene: Object3D, track: Track): Environment {
  let waited = false; const enter = (): void => { setAir(NIGHT); waited = false; }; enter();
  const root = new Group(); root.name = 'umgebung'; const yard = new Yard(); const heat: IUniform<Heat> = { value: cold() }; const sheet = clouds(); const hull = hullMaterial(heat, sheet, yard);
  const { arch, under, plant, bow, signs, posts } = buildBodies(track, yard); const works = plant.geometry();
  for (const [name, shape] of Object.entries({ tor: arch.geometry(), stuetzen: under.geometry(), werk: works })) { const mesh = new Mesh(shape, hull); mesh.name = name; root.add(mesh); }
  root.add(groundMesh(yard, sheet), gateSign(track, track.name, SIGN), heatSign(track, heat), bladeMesh(signs), skyDome(), steam(sheet, heat, yard));
  root.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; }); scene.add(root); root.updateMatrixWorld(true);
  const craft = new LightOnCraft(track, ON_CRAFT);
  return {
    enter, road: steelRoad(heat, sheet), light(at, dt) { craft.update(at, dt); },
    // Weich nur, wer in der Aufstellung zwischen Rennen und Zeitfahren wechselt. Nach einem Neustart steht das Werk sofort, wie es soll
    update(_camera, dt, _time, race) { const waits = race.phase !== 'green'; kindle(heat.value, race, waits && waited ? dt : Infinity); waited = waits; },
    solid(at) { return solidAt(at, yard, posts); },
    finale: finale(works, bow),
    arches: [0, FINISHED, portalAt(track), RACK, STACKER], stands: [], rear: 5000 /* sonst verschwände der Heizturm mitten auf der Geraden vor dem hellen Dampf */, dispose() {},
  };
}
