import { BufferAttribute, BufferGeometry, Sphere, Vector3 } from 'three';
import type { Form, Jet, Level } from './form';
import { baked, plain } from './hull';
import type { P3 } from './math';

/** Maße eines Gleiters aus Blender, geschrieben von tools/blender/gliders/build.mjs. */
export interface Shape {
  jets: readonly (Omit<Jet, 'stretch'> & { stretch?: number[] })[];
  seat: number[];
  reach: number;
  /** Winkel in Grad. */
  joints: readonly { hinge: number[]; axis: number[]; angle: number }[];
}
interface Head { vertices: number; index: number; wide: boolean; keys: [name: string, type: string, size: number, normalized: boolean][] }

const TYPES = { Int8Array, Uint8Array, Int16Array, Uint16Array, Uint32Array };

/** Liest die Netze einer Datei: Die Bytes liegen spaltenweise, so wie `pack` in tools/blender/gliders/assemble.ts sie ablegt. */
async function unpack(url: string, reach: number): Promise<BufferGeometry[]> {
  const answer = await fetch(url);
  if (!answer.ok || !answer.body) throw new Error(`${answer.status} ${url}`);
  const data = new Uint8Array(await new Response(answer.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const size = new DataView(data.buffer).getUint32(0, true); let at = 4 + size;
  const take = (type: string, rows: number, width: number): InstanceType<(typeof TYPES)[keyof typeof TYPES]> => {
    const Kind = TYPES[type as keyof typeof TYPES]; const stride = width * Kind.BYTES_PER_ELEMENT; const bytes = new Uint8Array(rows * stride);
    for (let c = 0; c < stride; c++) for (let r = 0; r < rows; r++) bytes[r * stride + c] = data[at++]!;
    return new Kind(bytes.buffer);
  };
  return (JSON.parse(new TextDecoder().decode(data.subarray(4, at))) as Head[]).map((head) => {
    const g = new BufferGeometry();
    for (const [name, type, width, normalized] of head.keys) {
      const raw = take(type, head.vertices, width);
      g.setAttribute(name, name === 'position' ? new BufferAttribute(Float32Array.from(raw, (x) => x / 6000), 3) : new BufferAttribute(raw, width, normalized));
    }
    g.setIndex(new BufferAttribute(take(head.wide ? 'Uint32Array' : 'Uint16Array', head.index, 1), 1));
    g.boundingSphere = new Sphere(new Vector3(0, 0.1, 0), reach);
    return g;
  });
}

/** Adressen seiner Dateien. */
export interface Files { player: string; fleet: string; marks: string; seams: string; playerShade: string; nearShade: string; middleShade: string; relief: string }

/** Ein Gleiter aus Blender. Netze und Bilder werden erst geladen, wenn sie jemand braucht. */
export function packed(name: string, shape: Shape, paint: readonly P3[], files: Files): Form {
  let meshes: BufferGeometry[] | null = null; let coming: Promise<void> | null = null;
  return {
    name, paint, reach: shape.reach, jets: shape.jets as readonly Jet[], seat: shape.seat as unknown as P3,
    get loaded() { return meshes !== null; },
    load: () => coming ??= Promise.all([unpack(files.player, shape.reach), unpack(files.fleet, shape.reach)]).then((all) => { meshes = all.flat(); }, (error: unknown) => { coming = null; throw error; }),
    mesh: (level: Level) => { if (!meshes) throw new Error(`${name} ist noch nicht geladen`); return meshes[level]!; },
    // Das Scharnier liegt vorn, die Hinterkante hebt sich
    joints: () => shape.joints.map(({ hinge, axis, angle }) => ({ hinge: hinge as unknown as P3, axis: axis as unknown as P3, angle: (brake) => -angle * Math.PI / 180 * brake })),
    drawing: (own) => baked(own ? files.marks : files.seams, plain(128, 0, 0)),
    shades: [files.playerShade, files.nearShade, files.middleShade],
    relief: files.relief,
  };
}
