import { BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, DataUtils, DepthTexture, DoubleSide, HalfFloatType, LessEqualCompare, LinearFilter, Matrix4, NearestFilter, Mesh, OrthographicCamera, Points, RedFormat, ShaderMaterial, UnsignedShortType, Vector3, WebGLRenderTarget, type IUniform, type Object3D, type WebGLRenderer } from 'three';
import { SUN } from './air';
import type { Dunes } from './dunes';

/** Blickfeld der Sonne in Metern: quer, in ihrer Bildhöhe und in der Tiefe, dazu die Mitte. Reicht über die ganze Strecke. */
const VIEW = { wide: 5700, tall: 2100, deep: 9000, middle: new Vector3(-150, 190, 1290) } as const;

/** Ebene Richtung zur Sonne und wie weit ihre Strahlen je Meter fallen. */
const FLAT = Math.hypot(SUN.x, SUN.z); const [SX, SZ] = [SUN.x / FLAT, SUN.z / FLAT]; const FALL = SUN.y / FLAT;
/** Schatten der Dünen: Raster längs der Sonne und quer dazu, halbe Ausdehnung in Metern und Punkte. Mitte wie bei VIEW. */
const SHADE = { along: 2900, across: 2850, n: 580, m: 475 } as const;

/**
 * Bis zu welcher Höhe der Schatten der Dünen über jeder Stelle reicht. Aus der glatten Höhe gerechnet und nicht aus dem
 * Netz, sonst würde bei der tiefen Sonne aus jeder kleinen Kante ein langer Zahn. Ein Durchgang von der Sonne weg genügt.
 */
export function duneShade(dunes: Pick<Dunes, 'height'>): Float32Array {
  const { along, across, n, m } = SHADE; const top = new Float32Array(n * m); const step = (2 * along) / (n - 1); const { x, z } = VIEW.middle;
  for (let k = 0; k < m; k++) {
    const b = (k / (m - 1)) * 2 * across - across; let shade = -1e3;
    for (let i = n - 1; i >= 0; i--) { const a = i * step - along; top[k * n + i] = shade; shade = Math.max(shade, dunes.height(x + a * SX - b * SZ, z + a * SZ + b * SX)) - step * FALL; }
  }
  return top;
}

/** Bis zu diesem Anteil der Karte, von der Mitte aus, gilt sie allein. Dahinter geht der Sand in die Werte an seinen Netzpunkten über. */
export const SHADE_EDGE = 0.46;
/** Gilt an dieser Stelle die Karte allein? */
export function onShade(px: number, pz: number): boolean {
  const dx = px - VIEW.middle.x; const dz = pz - VIEW.middle.z; const { along, across } = SHADE;
  return Math.max(Math.abs(dx * SX + dz * SZ) / along, Math.abs(dz * SX - dx * SZ) / across) < 2 * SHADE_EDGE - 0.01;
}

/** Liegt der Punkt im Schatten einer Düne? Dieselbe Rechnung wie im Shader, für die Tests. */
export function duneShadeAt(top: Float32Array, px: number, pz: number): number {
  const { along, across, n, m } = SHADE; const dx = px - VIEW.middle.x; const dz = pz - VIEW.middle.z; const u = Math.max(0, Math.min(n - 1.001, ((dx * SX + dz * SZ + along) / (2 * along)) * (n - 1))); const v = Math.max(0, Math.min(m - 1.001, ((dz * SX - dx * SZ + across) / (2 * across)) * (m - 1)));
  const i = Math.floor(u); const k = Math.floor(v); const p = u - i; const q = v - k; const o = k * n + i; return (top[o]! * (1 - p) + top[o + 1]! * p) * (1 - q) + (top[o + n]! * (1 - p) + top[o + n + 1]! * p) * q;
}

/**
 * Schatten der festen Bauwerke: Die Szene wird beim Laden einmal aus Sicht der Sonne aufgenommen. Weil sich weder Sonne noch
 * Bauwerke bewegen, kostet der Schatten danach nur einen Zugriff je Bildpunkt.
 */
export class SunMap {
  readonly uniforms: { uSunMap: IUniform<DepthTexture | null>; uSunView: IUniform<Matrix4>; uDunes: IUniform<DataTexture> };
  private readonly camera = new OrthographicCamera(-VIEW.wide / 2, VIEW.wide / 2, VIEW.tall / 2, -VIEW.tall / 2, 0, VIEW.deep);
  private target: WebGLRenderTarget | null = null;

  constructor(dunes: Dunes) {
    const top = new DataTexture(Uint16Array.from(duneShade(dunes), (y) => DataUtils.toHalfFloat(y)), SHADE.n, SHADE.m, RedFormat, HalfFloatType); top.minFilter = top.magFilter = LinearFilter; top.wrapS = top.wrapT = ClampToEdgeWrapping; top.needsUpdate = true;
    this.uniforms = { uSunMap: { value: null }, uSunView: { value: new Matrix4() }, uDunes: { value: top } };
    this.camera.position.copy(VIEW.middle).addScaledVector(SUN, VIEW.deep / 2); this.camera.lookAt(VIEW.middle); this.camera.updateMatrixWorld(true);
    this.uniforms.uSunView.value.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
  }

  /**
   * Nimmt die Bauwerke auf. Der Sand fehlt, seinen Schatten kennt `uDunes`. Die Bildpunkte sind flach: Weil die Sonne tief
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
      object.traverse((o) => { if (o instanceof Mesh) { kept.push([o, o.material, o.visible, o.frustumCulled]); o.material = material; o.visible = true; } });
      renderer.render(object, this.camera); for (const [o, m, visible, culled] of kept) { o.material = m; o.visible = visible; o.frustumCulled = culled; }
    }
    renderer.setRenderTarget(before); renderer.autoClear = auto; material.dispose(); this.uniforms.uSunMap.value = depth;
  }

  dispose(): void {
    this.target?.dispose();
    this.uniforms.uDunes.value.dispose();
  }

  /** Fragt die Aufnahme an einzelnen Stellen ab, je drei Zahlen. Liefert 1 in der Sonne und 0 im Schatten. */
  probe(renderer: WebGLRenderer, spots: Float32Array): Float32Array<ArrayBuffer> {
    const n = spots.length / 3; const target = new WebGLRenderTarget(n, 1, { depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter });
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(spots, 3)); g.setAttribute('aSlot', new BufferAttribute(Float32Array.from({ length: n }, (_, i) => ((i + 0.5) / n) * 2 - 1), 1));
    const m = new ShaderMaterial({ uniforms: this.uniforms, depthTest: false, vertexShader: `attribute float aSlot; ${SUNMAP_VERTEX} void main() { vSun = sunAt(position, vec3(0.0)); gl_Position = vec4(aSlot, 0.0, 0.0, 1.0); gl_PointSize = 1.0; }`, fragmentShader: `${SUNMAP_FRAGMENT} void main() { gl_FragColor = vec4(sunny()); }` });
    const p = new Points(g, m); p.frustumCulled = false; const before = renderer.getRenderTarget(); renderer.setRenderTarget(target); renderer.clear(); renderer.render(p, this.camera);
    const px = new Uint8Array(n * 4); renderer.readRenderTargetPixels(target, 0, 0, n, 1, px); renderer.setRenderTarget(before); target.dispose(); g.dispose(); m.dispose();
    return Float32Array.from({ length: n }, (_, i) => px[i * 4]! / 255);
  }
}

/** Im Vertex-Shader: Stelle auf der Aufnahme, ein Stück vor der Fläche, sonst beschattet sie sich selbst. */
export const SUNMAP_VERTEX = /* glsl */ `
  uniform mat4 uSunView; varying vec3 vSun; varying vec3 vDune;
  vec3 sunAt(vec3 at, vec3 n) {
    vec2 d = at.xz - vec2(${VIEW.middle.x.toFixed(1)}, ${VIEW.middle.z.toFixed(1)}); vec2 s = vec2(${SX.toFixed(6)}, ${SZ.toFixed(6)});
    // Lage auf dem Raster von duneShade(), Mitte des ersten und des letzten Punkts zählen
    vDune = vec3(vec2(dot(d, s), dot(d, vec2(-s.y, s.x))) * vec2(${((SHADE.n - 1) / SHADE.n / 2 / SHADE.along).toFixed(9)}, ${((SHADE.m - 1) / SHADE.m / 2 / SHADE.across).toFixed(9)}) + 0.5, at.y);
    return (uSunView * vec4(at + n * 2.2 + vec3(${[SUN.x, SUN.y, SUN.z].map((x) => (x * 3).toFixed(4)).join(', ')}), 1.0)).xyz * 0.5 + 0.5;
  }`;
export const SUNMAP_FRAGMENT = /* glsl */ `
  uniform sampler2DShadow uSunMap; uniform sampler2D uDunes; varying vec3 vSun; varying vec3 vDune;
  /** Höhe über dem Schatten der Dünen, darunter negativ. */
  float duneAbove() { return vDune.z - texture2D(uDunes, vDune.xy).r; }
  /** Weich auch dort, wo die Sonne gerade noch an einem Hang entlangstreift. */
  float duneLit(float above) { return smoothstep(0.0, 1.9, above); }
  /** 1 = Sonne, 0 = Schatten. Außerhalb der Aufnahme scheint sie immer. */
  float builtLit(vec3 at) {
    vec2 q = abs(at.xy - 0.5); if (max(q.x, q.y) > 0.499) return 1.0;
    // Vier Proben, eine allein ergäbe Treppen
    vec2 e = 0.8 / vec2(textureSize(uSunMap, 0));
    return 0.25 * (textureLod(uSunMap, at + vec3(e.x, e.y, 0.0), 0.0) + textureLod(uSunMap, at + vec3(-e.x, e.y, 0.0), 0.0) + textureLod(uSunMap, at + vec3(e.x, -e.y, 0.0), 0.0) + textureLod(uSunMap, at - vec3(e, 0.0), 0.0));
  }
  float builtLit() { return builtLit(vSun); }
  float sunny() { float lit = duneLit(duneAbove()); return lit > 0.0 ? lit * builtLit() : 0.0; }`;
