import { DepthTexture, DoubleSide, LessEqualCompare, LinearFilter, Matrix4, NearestFilter, Mesh, OrthographicCamera, ShaderMaterial, UnsignedIntType, Vector3, WebGLRenderTarget, type IUniform, type Object3D, type WebGLRenderer } from 'three';
import { SUN } from './air';

/** Blickfeld der Sonne in Metern: quer, in ihrer Bildhöhe und in der Tiefe, dazu die Mitte. Reicht über die ganze Strecke. */
const VIEW = { wide: 5700, tall: 2100, deep: 9000, middle: new Vector3(-150, 190, 1290) } as const;

/**
 * Schatten der festen Bauwerke: Die Szene wird beim Laden einmal aus Sicht der Sonne aufgenommen. Weil sich weder Sonne noch
 * Bauwerke bewegen, kostet der Schatten danach nur einen Zugriff je Bildpunkt.
 */
export class SunMap {
  readonly uniforms: { uSunMap: IUniform<DepthTexture | null>; uSunView: IUniform<Matrix4> } = { uSunMap: { value: null }, uSunView: { value: new Matrix4() } };
  private readonly camera = new OrthographicCamera(-VIEW.wide / 2, VIEW.wide / 2, VIEW.tall / 2, -VIEW.tall / 2, 0, VIEW.deep);
  private target: WebGLRenderTarget | null = null;

  constructor() {
    this.camera.position.copy(VIEW.middle).addScaledVector(SUN, VIEW.deep / 2); this.camera.lookAt(VIEW.middle); this.camera.updateMatrixWorld(true);
    this.uniforms.uSunView.value.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
  }

  /** Nimmt die Teile auf. `lower` senkt ein Teil dabei ab, damit sich der Sand nicht selbst fleckig verschattet. */
  bake(renderer: WebGLRenderer, parts: readonly { object: Object3D; lower: number }[], width: number): void {
    const height = Math.round((width * VIEW.tall) / VIEW.wide / 4) * 4; this.target?.dispose();
    const depth = new DepthTexture(width, height, UnsignedIntType); depth.compareFunction = LessEqualCompare; depth.minFilter = depth.magFilter = LinearFilter;
    this.target = new WebGLRenderTarget(width, height, { depthTexture: depth, minFilter: NearestFilter, magFilter: NearestFilter });
    const material = new ShaderMaterial({ side: DoubleSide, uniforms: { uLower: { value: 0 } }, vertexShader: 'uniform float uLower; void main() { gl_Position = projectionMatrix * viewMatrix * (modelMatrix * vec4(position, 1.0) - vec4(0.0, uLower, 0.0, 0.0)); }', fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }' });
    const before = renderer.getRenderTarget(); const auto = renderer.autoClear; renderer.setRenderTarget(this.target); renderer.autoClear = false; renderer.clear();
    for (const { object, lower } of parts) {
      material.uniforms.uLower!.value = lower; material.uniformsNeedUpdate = true; const kept: [Mesh, Mesh['material'], boolean, boolean][] = [];
      object.traverse((o) => { if (o instanceof Mesh) { kept.push([o, o.material, o.visible, o.frustumCulled]); o.material = material; o.visible = true; } });
      renderer.render(object, this.camera); for (const [o, m, visible, culled] of kept) { o.material = m; o.visible = visible; o.frustumCulled = culled; }
    }
    renderer.setRenderTarget(before); renderer.autoClear = auto; material.dispose(); this.uniforms.uSunMap.value = depth;
  }
}

/** Im Vertex-Shader: Stelle auf der Aufnahme, ein Stück vor der Fläche, sonst beschattet sie sich selbst. */
export const SUNMAP_VERTEX = /* glsl */ `
  uniform mat4 uSunView; varying vec3 vSun;
  vec3 sunAt(vec3 at, vec3 n) { return (uSunView * vec4(at + n * 1.2 + vec3(${[SUN.x, SUN.y, SUN.z].map((x) => (x * 1.5).toFixed(4)).join(', ')}), 1.0)).xyz * 0.5 + 0.5; }`;
export const SUNMAP_FRAGMENT = /* glsl */ `
  uniform sampler2DShadow uSunMap; varying vec3 vSun;
  /** 1 = Sonne, 0 = Schatten. Außerhalb der Aufnahme scheint sie immer. */
  float sunny() { vec2 q = abs(vSun.xy - 0.5); return max(q.x, q.y) > 0.499 ? 1.0 : texture(uSunMap, vSun); }`;
