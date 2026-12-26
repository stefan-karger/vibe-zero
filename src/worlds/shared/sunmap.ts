import { BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, DataUtils, DepthTexture, DoubleSide, HalfFloatType, LessEqualCompare, LinearFilter, Matrix4, NearestFilter, Mesh, OrthographicCamera, Points, RedFormat, ShaderMaterial, UnsignedShortType, Vector3, WebGLRenderTarget, type IUniform, type Object3D, type WebGLRenderer } from 'three';

/** Boden, der selbst Schatten wirft. */
export interface Ground { height(x: number, z: number): number }
/** Eine feste Lichtquelle am Himmel und das Gebiet, für das ihre Schatten gerechnet werden. */
export interface Lamp {
  /** Richtung zum Licht. */
  dir: Vector3;
  /** Blickfeld der Aufnahme in Metern: quer, in ihrer Bildhöhe und in der Tiefe, dazu die Mitte. Reicht über die ganze Strecke. */
  view: { wide: number; tall: number; deep: number; middle: Vector3 };
  /** Schatten des Bodens: Raster längs des Lichts und quer dazu, halbe Ausdehnung in Metern und Punkte. Mitte wie bei view. */
  shade: { along: number; across: number; n: number; m: number };
}
/** Ebene Richtung zum Licht und wie weit seine Strahlen je Meter fallen. */
const flat = ({ dir }: Lamp): [number, number, number] => { const l = Math.hypot(dir.x, dir.z); return [dir.x / l, dir.z / l, dir.y / l]; };

/**
 * Bis zu welcher Höhe der Schatten des Bodens über jeder Stelle reicht. Aus der glatten Höhe gerechnet und nicht aus dem
 * Netz, sonst würde bei tiefem Licht aus jeder kleinen Kante ein langer Zahn. Ein Durchgang vom Licht weg genügt.
 */
export function groundShade(ground: Ground, lamp: Lamp): Float32Array {
  const { along, across, n, m } = lamp.shade; const [SX, SZ, FALL] = flat(lamp); const top = new Float32Array(n * m); const step = (2 * along) / (n - 1); const { x, z } = lamp.view.middle;
  for (let k = 0; k < m; k++) {
    const b = (k / (m - 1)) * 2 * across - across; let shade = -1e3;
    for (let i = n - 1; i >= 0; i--) { const a = i * step - along; top[k * n + i] = shade; shade = Math.max(shade, ground.height(x + a * SX - b * SZ, z + a * SZ + b * SX)) - step * FALL; }
  }
  return top;
}

/** Bis zu diesem Anteil der Karte, von der Mitte aus, gilt sie allein. Dahinter geht der Boden in die Werte an seinen Netzpunkten über. */
export const SHADE_EDGE = 0.46;
/** Gilt an dieser Stelle die Karte allein? */
export function onShade(lamp: Lamp, px: number, pz: number): boolean {
  const { view: { middle }, shade: { along, across } } = lamp; const [SX, SZ] = flat(lamp); const dx = px - middle.x; const dz = pz - middle.z;
  return Math.max(Math.abs(dx * SX + dz * SZ) / along, Math.abs(dz * SX - dx * SZ) / across) < 2 * SHADE_EDGE - 0.01;
}

/** Bis zu welcher Höhe der Boden diesen Punkt beschattet. Dieselbe Rechnung wie im Shader, für die Tests. */
export function shadeAt(lamp: Lamp, top: Float32Array, px: number, pz: number): number {
  const { view: { middle }, shade: { along, across, n, m } } = lamp; const [SX, SZ] = flat(lamp); const dx = px - middle.x; const dz = pz - middle.z; const u = Math.max(0, Math.min(n - 1.001, ((dx * SX + dz * SZ + along) / (2 * along)) * (n - 1))); const v = Math.max(0, Math.min(m - 1.001, ((dz * SX - dx * SZ + across) / (2 * across)) * (m - 1)));
  const i = Math.floor(u); const k = Math.floor(v); const p = u - i; const q = v - k; const o = k * n + i; return (top[o]! * (1 - p) + top[o + 1]! * p) * (1 - q) + (top[o + n]! * (1 - p) + top[o + n + 1]! * p) * q;
}

/**
 * Schatten der festen Bauwerke: Die Szene wird beim Laden einmal aus Sicht der Lichtquelle aufgenommen. Weil sich weder sie noch
 * die Bauwerke bewegen, kostet der Schatten danach nur einen Zugriff je Bildpunkt.
 */
export class SunMap {
  readonly uniforms: { uSunMap: IUniform<DepthTexture | null>; uSunView: IUniform<Matrix4>; uDunes: IUniform<DataTexture> };
  /** GLSL im Vertex-Shader: `sunAt` liefert die Stelle auf der Aufnahme, ein Stück vor der Fläche, sonst beschattet sie sich selbst. */
  readonly vertex: string;
  private readonly camera: OrthographicCamera;
  private target: WebGLRenderTarget | null = null;

  constructor(ground: Ground, lamp: Lamp) {
    const { dir, view: { wide, tall, deep, middle }, shade } = lamp; this.vertex = vertex(lamp); this.camera = new OrthographicCamera(-wide / 2, wide / 2, tall / 2, -tall / 2, 0, deep);
    const top = new DataTexture(Uint16Array.from(groundShade(ground, lamp), (y) => DataUtils.toHalfFloat(y)), shade.n, shade.m, RedFormat, HalfFloatType); top.minFilter = top.magFilter = LinearFilter; top.wrapS = top.wrapT = ClampToEdgeWrapping; top.needsUpdate = true;
    this.uniforms = { uSunMap: { value: null }, uSunView: { value: new Matrix4() }, uDunes: { value: top } };
    this.camera.position.copy(middle).addScaledVector(dir, deep / 2); this.camera.lookAt(middle); this.camera.updateMatrixWorld(true);
    this.uniforms.uSunView.value.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
  }

  /**
   * Nimmt die Bauwerke auf. Die Glasbande wirft keinen Schatten: Von ihren Pfosten blieben auf dem Boden nur gepunktete Linien. Der Boden fehlt, seinen Schatten kennt `uDunes`. Die Bildpunkte sind flach: Weil das Licht tief
   * steht, wird jeder auf dem Boden dreimal so lang wie hoch. 16 Bit Tiefe sind 14 Zentimeter, das reicht.
   */
  bake(renderer: WebGLRenderer, parts: readonly Object3D[]): void {
    const height = Math.min(4096, renderer.capabilities.maxTextureSize); const width = height * 0.75; this.target?.dispose();
    const depth = new DepthTexture(width, height, UnsignedShortType); depth.compareFunction = LessEqualCompare; depth.minFilter = depth.magFilter = LinearFilter;
    this.target = new WebGLRenderTarget(width, height, { depthTexture: depth, minFilter: NearestFilter, magFilter: NearestFilter });
    const material = new ShaderMaterial({ side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 2.5, polygonOffsetUnits: 4, vertexShader: 'void main() { gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }', fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }' });
    const before = renderer.getRenderTarget(); const auto = renderer.autoClear; renderer.setRenderTarget(this.target); renderer.autoClear = false; renderer.clear();
    for (const object of parts) {
      const kept: [Mesh, Mesh['material'], boolean, boolean][] = [];
      object.traverse((o) => { if (o instanceof Mesh) { kept.push([o, o.material, o.visible, o.frustumCulled]); o.material = material; o.visible = o.name !== 'glasbande'; } });
      renderer.render(object, this.camera); for (const [o, m, visible, culled] of kept) { o.material = m; o.visible = visible; o.frustumCulled = culled; }
    }
    renderer.setRenderTarget(before); renderer.autoClear = auto; material.dispose(); this.uniforms.uSunMap.value = depth;
  }

  dispose(): void {
    this.target?.dispose();
    this.uniforms.uDunes.value.dispose();
  }

  /** Fragt die Aufnahme an einzelnen Stellen ab, je drei Zahlen. Liefert 1 im Licht und 0 im Schatten. */
  probe(renderer: WebGLRenderer, spots: Float32Array): Float32Array<ArrayBuffer> {
    const n = spots.length / 3; const target = new WebGLRenderTarget(n, 1, { depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter });
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(spots, 3)); g.setAttribute('aSlot', new BufferAttribute(Float32Array.from({ length: n }, (_, i) => ((i + 0.5) / n) * 2 - 1), 1));
    const m = new ShaderMaterial({ uniforms: this.uniforms, depthTest: false, vertexShader: `attribute float aSlot; ${this.vertex} void main() { vSun = sunAt(position, vec3(0.0)); gl_Position = vec4(aSlot, 0.0, 0.0, 1.0); gl_PointSize = 1.0; }`, fragmentShader: `${SUNMAP_FRAGMENT} void main() { gl_FragColor = vec4(sunny()); }` });
    const p = new Points(g, m); p.frustumCulled = false; const before = renderer.getRenderTarget(); renderer.setRenderTarget(target); renderer.clear(); renderer.render(p, this.camera);
    const px = new Uint8Array(n * 4); renderer.readRenderTargetPixels(target, 0, 0, n, 1, px); renderer.setRenderTarget(before); target.dispose(); g.dispose(); m.dispose();
    return Float32Array.from({ length: n }, (_, i) => px[i * 4]! / 255);
  }
}

function vertex(lamp: Lamp): string {
  const { dir, view: { middle }, shade } = lamp; const [SX, SZ] = flat(lamp);
  return /* glsl */ `
  uniform mat4 uSunView; varying vec3 vSun; varying vec3 vDune;
  vec3 sunAt(vec3 at, vec3 n) {
    vec2 d = at.xz - vec2(${middle.x.toFixed(1)}, ${middle.z.toFixed(1)}); vec2 s = vec2(${SX.toFixed(6)}, ${SZ.toFixed(6)});
    // Lage auf dem Raster von groundShade(), Mitte des ersten und des letzten Punkts zählen
    vDune = vec3(vec2(dot(d, s), dot(d, vec2(-s.y, s.x))) * vec2(${((shade.n - 1) / shade.n / 2 / shade.along).toFixed(9)}, ${((shade.m - 1) / shade.m / 2 / shade.across).toFixed(9)}) + 0.5, at.y);
    return (uSunView * vec4(at + n * 2.2 + vec3(${[dir.x, dir.y, dir.z].map((x) => (x * 3).toFixed(4)).join(', ')}), 1.0)).xyz * 0.5 + 0.5;
  }`;
}
export const SUNMAP_FRAGMENT = /* glsl */ `
  uniform sampler2DShadow uSunMap; uniform sampler2D uDunes; varying vec3 vSun; varying vec3 vDune;
  /** Höhe über dem Schatten des Bodens, darunter negativ. */
  float duneAbove() { return vDune.z - texture2D(uDunes, vDune.xy).r; }
  /** Weich auch dort, wo das Licht gerade noch an einem Hang entlangstreift. */
  float duneLit(float above) { return smoothstep(0.0, 1.9, above); }
  /** 1 = Licht, 0 = Schatten. Außerhalb der Aufnahme ist es immer hell. */
  float builtLit(vec3 at) {
    vec2 q = abs(at.xy - 0.5); if (max(q.x, q.y) > 0.499) return 1.0;
    // Vier Proben, eine allein ergäbe Treppen
    vec2 e = 0.8 / vec2(textureSize(uSunMap, 0));
    return 0.25 * (textureLod(uSunMap, at + vec3(e.x, e.y, 0.0), 0.0) + textureLod(uSunMap, at + vec3(-e.x, e.y, 0.0), 0.0) + textureLod(uSunMap, at + vec3(e.x, -e.y, 0.0), 0.0) + textureLod(uSunMap, at - vec3(e, 0.0), 0.0));
  }
  float builtLit() { return builtLit(vSun); }
  float sunny() { float lit = duneLit(duneAbove()); return lit > 0.0 ? lit * builtLit() : 0.0; }`;
