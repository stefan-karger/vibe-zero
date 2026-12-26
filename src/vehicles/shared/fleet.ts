import {
  DynamicDrawUsage, Group, InstancedInterleavedBuffer, InstancedMesh, InterleavedBufferAttribute, Vector4,
  type BufferGeometry, type InstancedBufferAttribute, type Matrix4, type PerspectiveCamera, type ShaderMaterial,
} from 'three';
import type { ShipFleet } from '../../render/contracts';
import { outline, Shadows, type Sun } from '../../render/shadows';
import type { Form } from './form';
import { baked, hullMaterial, plain } from './hull';
import { plumeGeometry, plumeMaterial } from './plume';
import { SCHEMES } from './skins';
import { Smoke } from './smoke';

/** Höchstzahl je Detailstufe über alle Bauarten; der Rest rutscht eine Stufe tiefer. */
const NEAR_MAX = 4;
const MID_MAX = 9;
const PLUME_REACH = 9;
/** So weit ist eine Rauchfahne zu sehen, in Metern bei üblichem Blickwinkel. */
const SMOKE_REACH = 260;

/** Instanzen einer Stufe: ihr Netz und ihr fester Platz im gemeinsamen Puffer. */
interface Layer { mesh: InstancedMesh<BufferGeometry, ShaderMaterial>; to: Float32Array; first: number }
interface Kind {
  form: Form;
  /** Nummer ihrer ersten Düse. */
  jet: number;
  /** Platz ihrer drei Stufen im Puffer. */
  first: readonly [number, number, number];
  /** Fehlt, bis die Form geladen ist. So lange fährt an ihrer Stelle die erste Bauart. */
  hulls: readonly [Layer, Layer, Layer] | null;
}

/** Die Gleiter der Gegner, je Nummer seine Bauart. `standIn` ist sofort da und springt ein, solange eine andere noch lädt. */
export function createFleet(members: readonly Form[], standIn: Form): ShipFleet {
  const object = new Group();
  object.name = 'fleet';
  const capacity = members.length;
  const matrices = new Float32Array(capacity * 16);
  const powers = new Float32Array(capacity);
  const harms = new Float32Array(capacity);
  const depth = new Float32Array(capacity);
  const order = new Int32Array(capacity);
  const reaches = members.map((f) => f.reach);
  const time01 = { value: 0 };
  let places = 0; let jets = 0;
  const kinds = [...new Set([standIn, ...members])].map((form, k): Kind => {
    const count = k ? members.filter((f) => f === form).length : capacity;
    const near = places; const middle = near + Math.min(NEAR_MAX, count); const far = middle + Math.min(MID_MAX, count);
    places = far + count;
    const jet = jets; jets += form.jets.length;
    return { form, jet, first: [near, middle, far], hulls: null };
  });
  const kindOf = members.map((form) => kinds.findIndex((k) => k.form === form));
  // Zwei Puffer je Bild: Alle Rumpfstufen lesen aus demselben, jede ab ihrem festen Platz
  const stream = (count: number): InstancedInterleavedBuffer => new InstancedInterleavedBuffer(new Float32Array(count * 16), 16, 1).setUsage(DynamicDrawUsage) as InstancedInterleavedBuffer;
  const hullStream = stream(places); const jetStream = stream(capacity * Math.max(...kinds.map((k) => k.form.jets.length)));
  const layers: Layer[] = [];
  const layer = (geometry: BufferGeometry, material: ShaderMaterial, buffer: InstancedInterleavedBuffer, first: number, name: string): Layer => {
    const mesh = new InstancedMesh(geometry, material, 0);
    mesh.instanceMatrix = new InterleavedBufferAttribute(buffer, 16, first * 16) as unknown as InstancedBufferAttribute;
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.name = name;
    object.add(mesh);
    const made: Layer = { mesh, to: buffer.array as Float32Array, first };
    layers.push(made);
    return made;
  };
  const build = ({ form, first }: Kind): Kind['hulls'] => {
    const hull = (level: 1 | 2 | 3, name: string): Layer => layer(form.mesh(level), hullMaterial(SCHEMES, 0, form.drawing(false), level < 3 ? baked(form.shades[level as 1 | 2], plain(255, 0, 0)) : null, {}), hullStream, first[level - 1]!, `${form.name} ${name}`);
    return [hull(1, 'near'), hull(2, 'middle'), hull(3, 'far')];
  };
  const adopt = (): boolean => {
    const fresh = kinds.filter((k) => !k.hulls && k.form.loaded !== false);
    for (const k of fresh) k.hulls = build(k);
    return fresh.length > 0;
  };
  adopt();
  const plumes = layer(plumeGeometry(8), plumeMaterial({ value: new Vector4() }, time01, { value: new Vector4() }, kinds.flatMap((k) => k.form.jets)), jetStream, 0, 'plumes');
  plumes.mesh.renderOrder = 2;
  const smoke = new Smoke(time01);
  const shadows = new Shadows(capacity);
  object.add(smoke.mesh, shadows.object);

  const put = ({ mesh, to, first }: Layer, i: number, jet = 0): void => {
    const o = (first + mesh.count++) * 16; const s = i * 16;
    for (let k = 0; k < 16; k++) to[o + k] = matrices[s + k]!;
    to[o + 3] = i % SCHEMES.length; to[o + 7] = powers[i]!; to[o + 11] = jet; to[o + 15] = harms[i]!; // liest INSTANCE_GLSL
  };

  return {
    object,
    adopt,
    set(index: number, matrix: Matrix4, power: number, harm: number, spot: Float32Array | null, sun: Sun | null): void {
      if (index < 0 || index >= capacity) return;
      matrix.toArray(matrices, index * 16);
      powers[index] = power;
      harms[index] = harm;
      const kind = kinds[kindOf[index]!]!; const { form } = kind.hulls ? kind : kinds[0]!;
      shadows.set(index, spot, spot ? outline(form, form.mesh(3)) : 0, sun);
    },
    commit(count: number, camera: PerspectiveCamera, time: number): void {
      time01.value = time % 1000;
      for (const m of layers) m.mesh.count = 0;
      camera.updateMatrixWorld(); // sonst sortiert die Flotte nach der Kamera des letzten Bildes
      const v = camera.matrixWorldInverse.elements;
      const tanY = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom; const tanX = tanY * camera.aspect;
      const lenY = Math.sqrt(1 + tanY * tanY); const lenX = Math.sqrt(1 + tanX * tanX);
      let visible = 0;
      const n = Math.min(count, capacity);
      for (let i = 0; i < n; i++) {
        const o = i * 16;
        // Mittelpunkt zwischen Rumpf und Strahlspitze
        const reach = powers[i]! > 1 ? PLUME_REACH * 0.25 : 0.5;
        const x = matrices[o + 12]! + matrices[o + 8]! * reach; const y = matrices[o + 13]! + matrices[o + 9]! * reach; const z = matrices[o + 14]! + matrices[o + 10]! * reach;
        const cx = v[0]! * x + v[4]! * y + v[8]! * z + v[12]!;
        const cy = v[1]! * x + v[5]! * y + v[9]! * z + v[13]!;
        const cz = -(v[2]! * x + v[6]! * y + v[10]! * z + v[14]!);
        const r = reaches[i]! + reach;
        if (cz < -r + camera.near || cz > camera.far + r) continue;
        if (Math.abs(cx) > cz * tanX + r * lenX || Math.abs(cy) > cz * tanY + r * lenY) continue;
        const d = (cx * cx + cy * cy + cz * cz) * tanY * tanY;
        // Einsortieren nach Bildgröße: nah zuerst, das spart auch verdeckte Pixel
        let k = visible++;
        while (k > 0 && depth[k - 1]! > d) { depth[k] = depth[k - 1]!; order[k] = order[k - 1]!; k--; }
        depth[k] = d; order[k] = i;
      }
      let near = 0; let middle = 0;
      smoke.clear();
      for (let k = 0; k < visible; k++) {
        const i = order[k]!; const d = depth[k]!; const kind = kinds[kindOf[i]!]!; const hull = kind.hulls ?? kinds[0]!.hulls!;
        if (d < 14 * 14 && near < NEAR_MAX) { near++; put(hull[0], i); }
        else if (d < 42 * 42 && middle < MID_MAX) { middle++; put(hull[1], i); }
        else put(hull[2], i);
        if (harms[i]! > 0 && d < SMOKE_REACH * SMOKE_REACH) smoke.add(matrices, i * 16, i, harms[i]!);
        if (d < 220 * 220) { const { jet, form } = kind.hulls ? kind : kinds[0]!; for (let j = 0; j < form.jets.length; j++) put(plumes, i, jet + j); }
      }
      for (const m of layers) m.mesh.visible = m.mesh.count > 0;
      if (visible) { hullStream.needsUpdate = true; jetStream.needsUpdate = true; }
    },
  };
}


