import {
  BufferAttribute, BufferGeometry, Camera, LinearFilter, Mesh, NoBlending, OneFactor, AddEquation,
  CustomBlending, HalfFloatType, RGBAFormat, RGBFormat, ShaderMaterial, UnsignedByteType, UnsignedInt101111Type, Vector2, WebGLRenderTarget,
  type IUniform, type PerspectiveCamera, type PixelFormat, type Scene, type Texture, type TextureDataType, type WebGLRenderer,
} from 'three';

const VERTEX = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** Bloom läuft auf 1/4, 1/8, 1/16 und 1/32 der Auflösung. */
const BLOOM_LEVELS = 4;

/** ACES-Näherung nach Narkowicz, danach Gamma. Nur einmal pro Pixel, das ist der teure Teil. */
export const GRADE = /* glsl */ `
  vec3 grade(vec3 c) {
    c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
    return sqrt(c);
  }`;

/**
 * Zahlenformat der Zwischenbilder. Am liebsten 32 Bit pro Pixel statt 64 bei HalfFloat-RGBA: halbe Speicherbandbreite, darauf
 * kommt es bei integrierten GPUs an. Manche Handys können darin nicht zeichnen, dann das größere, zur Not eins ohne Überstrahlen.
 */
const HDR = {
  packed: { format: RGBFormat, type: UnsignedInt101111Type },
  half: { format: RGBAFormat, type: HalfFloatType },
  plain: { format: RGBAFormat, type: UnsignedByteType },
} as const;
let hdr: { format: PixelFormat; type: TextureDataType } = HDR.packed;

/** Probiert aus, worin die Grafikkarte zeichnen kann. Vor dem ersten `hdrTarget` aufrufen. `wanted` erzwingt ein Format zum Prüfen. */
export function chooseHdr(renderer: WebGLRenderer, wanted: string | null = null): keyof typeof HDR {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const draws = (internal: number, format: number, type: number): boolean => {
    const texture = gl.createTexture();
    const frame = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, 4, 4, 0, format, type, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.deleteFramebuffer(frame);
    gl.deleteTexture(texture);
    return ok;
  };
  const found = wanted && wanted in HDR ? (wanted as keyof typeof HDR)
    : draws(gl.R11F_G11F_B10F, gl.RGB, gl.UNSIGNED_INT_10F_11F_11F_REV) ? 'packed' : draws(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT) ? 'half' : 'plain';
  hdr = HDR[found];
  renderer.resetState(); // three weiß nichts von den Versuchen
  return found;
}

export function hdrTarget(depth: boolean): WebGLRenderTarget {
  return new WebGLRenderTarget(4, 4, {
    ...hdr, minFilter: LinearFilter, magFilter: LinearFilter,
    depthBuffer: depth, stencilBuffer: false, generateMipmaps: false,
  });
}

/** Dunkle Bildecken unter den Anzeigen, je Anordnung: links oben, rechts oben, links unten, rechts unten. Breite und Höhe in Bildhöhen (Breite mal 16/9), Deckkraft. */
const CORNERS = {
  wide: [0.34, 0.44, 0.52, 0.28, 0.25, 0.26, 0.28, 0.40, 0.44, 0.42, 0.56, 0.64],
  flat: [0.46, 0.50, 0.52, 0.42, 0.50, 0.46, 0.01, 0.01, 0, 0.01, 0.01, 0],
  tall: [0.30, 0.46, 0.50, 0.24, 0.34, 0.30, 0.18, 0.36, 0.44, 0.36, 0.36, 0.60],
} as const;

export interface FrameLook {
  /** Radiale Unschärfe am Rand, 0 bis etwa 0,2. */
  blur: number;
  /** Rotes Aufblitzen bei Treffern, 0..1. */
  flash: number;
  /** Boost, 0..1: kühler Rand. */
  rush: number;
}
/** Ganz ohne Zutaten. */
export const PLAIN: Readonly<FrameLook> = { blur: 0, flash: 0, rush: 0 };

/**
 * Szene in ein kompaktes HDR-Ziel, Bloom in vier kleinen Stufen, dann ein einziger letzter
 * Durchgang mit Kantenglättung, Tempo-Unschärfe, Tonemapping und Vignette.
 */
export class Pipeline {
  bloom = 0.85;
  /** Dunkle Bildecken als Grund für die Anzeige, 0 bis 1. Ansichtsseiten ohne Anzeige lassen sie aus. */
  corners = 0;
  /** Nachschärfen, 0 = aus. */
  sharp = 0;
  private readonly renderer: WebGLRenderer;
  private readonly scene: Scene;
  private readonly camera: PerspectiveCamera;
  private readonly hdr = hdrTarget(true);
  /** Abstand der Abtastpunkte für die erste Stufe des Leuchtens, in Bildpunkten. */
  private wide = 1;
  private readonly down: WebGLRenderTarget[] = [];
  private readonly quad: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly quadCamera = new Camera();
  private readonly first: ShaderMaterial;
  private readonly shrink: ShaderMaterial;
  private readonly grow: ShaderMaterial;
  private readonly final: ShaderMaterial;

  constructor(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    for (let i = 0; i < BLOOM_LEVELS; i++) this.down.push(hdrTarget(false));

    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const pass = (fragmentShader: string, uniforms: Record<string, IUniform>, add = false) => new ShaderMaterial({
      vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false,
      ...(add ? { blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor, transparent: true } : { blending: NoBlending }),
    });
    const src = () => ({ tSrc: { value: null as Texture | null }, uPx: { value: new Vector2() } });

    this.first = pass(/* glsl */ `
      uniform sampler2D tSrc; uniform vec2 uPx; varying vec2 vUv;
      vec3 tap(vec2 o) {
        vec3 c = min(texture2D(tSrc, vUv + o * uPx).rgb, vec3(8.0));
        float l = max(c.r, max(c.g, c.b));
        // Weiche Schwelle und Karis-Gewicht gegen flackernde Einzelpixel
        return c * smoothstep(0.75, 1.5, l) / (1.0 + 0.35 * l);
      }
      void main() { gl_FragColor = vec4((tap(vec2(-1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0))) * 0.25, 1.0); }`, src());
    this.shrink = pass(/* glsl */ `
      uniform sampler2D tSrc; uniform vec2 uPx; varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tSrc, vUv).rgb * 4.0;
        c += texture2D(tSrc, vUv + vec2(-uPx.x, -uPx.y)).rgb + texture2D(tSrc, vUv + vec2(uPx.x, -uPx.y)).rgb;
        c += texture2D(tSrc, vUv + vec2(-uPx.x, uPx.y)).rgb + texture2D(tSrc, vUv + uPx).rgb;
        gl_FragColor = vec4(c * 0.125, 1.0);
      }`, src());
    this.grow = pass(/* glsl */ `
      uniform sampler2D tSrc; uniform vec2 uPx; varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tSrc, vUv + vec2(-uPx.x, 0.0)).rgb + texture2D(tSrc, vUv + vec2(uPx.x, 0.0)).rgb;
        c += texture2D(tSrc, vUv + vec2(0.0, -uPx.y)).rgb + texture2D(tSrc, vUv + vec2(0.0, uPx.y)).rgb;
        gl_FragColor = vec4(c * 0.25, 1.0);
      }`, src(), true);
    this.final = pass(/* glsl */ `
      uniform sampler2D tSrc; uniform sampler2D tBloom;
      uniform vec2 uPx; uniform float uBloom; uniform float uBlur; uniform float uFlash; uniform float uRush; uniform float uCorners; uniform vec3 uCorner[4]; uniform float uSharp;
      varying vec2 vUv;
      const vec3 LUMA = vec3(0.299, 0.587, 0.114);
      ${GRADE}
      // Gemittelt wird in einem gestauchten Raum, sonst fransen Kanten an hellen Lichtern aus.
      vec3 squash(vec3 c) { return c / (1.0 + dot(c, LUMA)); }
      vec3 expand(vec3 c) { return c / max(1.0 - dot(c, LUMA), 0.02); }
      vec3 at(vec2 uv) { return squash(texture2D(tSrc, uv).rgb); }
      float lum(vec2 uv) { float l = dot(texture2D(tSrc, uv).rgb, LUMA); return l / (l + 0.18); }
      void main() {
        vec2 d = vUv - vec2(0.5, 0.52);
        float r = smoothstep(0.18, 0.8, length(d));
        vec3 raw = texture2D(tSrc, vUv).rgb;
        vec3 c = squash(raw);
        float amount = r * uBlur; float gain = 1.0;
        if (amount > 0.006) {
          float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          // Lange Wege brauchen mehr Schritte, sonst zeichnet sich das Punktmuster ab
          float steps = amount > 0.07 ? 8.0 : 4.0;
          vec2 stepUv = d * amount / steps;
          // Under about three pixels per step the jitter only draws a dot pattern on hard edges.
          j = mix(0.5, j, smoothstep(1.0, 3.0, length(stepUv / uPx)));
          vec2 p = vUv - stepUv * (j + 0.35);
          c += at(p); p -= stepUv; c += at(p); p -= stepUv; c += at(p); p -= stepUv; c += at(p);
          if (steps > 4.0) { p -= stepUv; c += at(p); p -= stepUv; c += at(p); p -= stepUv; c += at(p); p -= stepUv; c += at(p); }
          c /= steps + 1.0;
        } else {
          float m = dot(raw, LUMA); m = m / (m + 0.18);
          float a = lum(vUv + vec2(-0.5, -0.5) * uPx); float b = lum(vUv + vec2(0.5, -0.5) * uPx);
          float e = lum(vUv + vec2(-0.5, 0.5) * uPx); float f = lum(vUv + vec2(0.5, 0.5) * uPx);
          float lo = min(m, min(min(a, b), min(e, f))); float hi = max(m, max(max(a, b), max(e, f)));
          if (hi - lo > max(0.05, hi * 0.12)) {
            vec2 dir = vec2(-((a + b) - (e + f)), (a + e) - (b + f));
            dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + (a + b + e + f) * 0.03 + 0.008), -6.0, 6.0) * uPx;
            vec3 near = 0.5 * (at(vUv + dir * -0.16667) + at(vUv + dir * 0.16667));
            vec3 wide = near * 0.5 + 0.25 * (at(vUv + dir * -0.5) + at(vUv + dir * 0.5));
            float w = dot(expand(wide), LUMA); w = w / (w + 0.18);
            c = w < lo || w > hi ? near : wide;
          }
          // Nachschärfen gegen das weiche Hochrechnen im Browser, nur über die Helligkeit: Sie liegt vom Glätten schon vor, und
          // Farben fransen nicht aus. An harten Kanten weniger, sonst entstehen Säume, und zum unscharfen Rand hin auslaufend.
          float crisp = uSharp * (1.0 - smoothstep(0.25, 0.7, hi - lo)) * (1.0 - amount / 0.006);
          gain = clamp(1.0 + (m - (a + b + e + f) * 0.25) / max(m, 0.08) * crisp, 0.5, 1.5);
        }
        // Erst nach der Tonwertkurve, davor würden Leuchtkanten ins Weiße kippen
        c = min(grade(expand(c)) * gain, 1.0);
        vec3 glow = texture2D(tBloom, vUv).rgb * uBloom;
        c = 1.0 - (1.0 - c) * (1.0 - glow / (1.0 + glow));
        c *= 1.0 - 0.34 * r * r;
        // Boost: Der äußere Rand kühlt ab, die Mitte bleibt, wie sie ist
        c = mix(c, c * vec3(0.66, 0.92, 1.10) + vec3(0.0, 0.030, 0.055), uRush * r * r);
        // Bildecken unter den Anzeigen: Mitte genau in der Ecke, läuft weich auf null aus. x = Breite, y = Höhe, z = Deckkraft
        vec3 corner = vUv.y > 0.5 ? (vUv.x < 0.5 ? uCorner[0] : uCorner[1]) : (vUv.x < 0.5 ? uCorner[2] : uCorner[3]);
        // Im Hochformat ist spätestens in der Bildmitte Schluss, sonst stießen zwei Ecken dort mit einer sichtbaren Kante aneinander
        vec2 k = min(vUv, 1.0 - vUv) / corner.xy; k.x *= max(uPx.y / (uPx.x * 1.7778), 2.0 * corner.x);
        float dark = 1.0 - smoothstep(0.1, 1.0, length(k));
        c = mix(c, vec3(0.020, 0.040, 0.094), dark * corner.z * uCorners);
        c += vec3(0.75, 0.10, 0.05) * uFlash * r;
        gl_FragColor = vec4(c, 1.0);
      }`, { ...src(), tBloom: { value: null }, uBloom: { value: 0 }, uBlur: { value: 0 }, uFlash: { value: 0 }, uRush: { value: 0 }, uCorners: { value: 0 }, uCorner: { value: [...CORNERS.wide] }, uSharp: { value: 0 } });

    this.quad = new Mesh(g, this.final);
    this.quad.frustumCulled = false;
    this.quad.matrixAutoUpdate = false;
  }

  /** Verdunkelt die Bildecken passend zur Anordnung der Anzeigen. */
  shade(layout: keyof typeof CORNERS): void {
    this.final.uniforms.uCorner!.value = [...CORNERS[layout]];
  }

  /** Größe in CSS-Pixeln mal Auflösungsfaktor. Der Browser skaliert die Leinwand hoch. */
  resize(width: number, height: number, ratio: number): void {
    const w = Math.max(8, Math.round(width * ratio));
    const h = Math.max(8, Math.round(height * ratio));
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.hdr.setSize(w, h);
    // Ab etwa 1440p eine Stufe gröber beginnen, sonst würde das Leuchten auf 4K nur halb so breit
    const from = h >= 1400 ? 3 : 2;
    this.wide = from - 1;
    this.down.forEach((t, i) => t.setSize(Math.max(2, w >> (i + from)), Math.max(2, h >> (i + from))));
  }

  private draw(material: ShaderMaterial, from: WebGLRenderTarget, to: WebGLRenderTarget | null, spread: number): void {
    const u = material.uniforms;
    u.tSrc!.value = from.texture;
    (u.uPx!.value as Vector2).set(spread / from.width, spread / from.height);
    this.quad.material = material;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.quad as unknown as Scene, this.quadCamera);
  }

  /** Lässt die Grafikkarte alle Shader der Szene gleichzeitig übersetzen. Sonst wartet das erste Bild auf einen nach dem anderen. */
  prepare(): void {
    this.renderer.setRenderTarget(this.hdr); // das Ziel bestimmt die Fassung der Shader mit
    this.renderer.compile(this.scene, this.camera);
  }

  render(look: FrameLook): void {
    const { renderer, down } = this;
    renderer.autoClear = true;
    renderer.setRenderTarget(this.hdr);
    renderer.render(this.scene, this.camera);
    renderer.autoClear = false;
    this.draw(this.first, this.hdr, down[0]!, this.wide);
    for (let i = 1; i < down.length; i++) this.draw(this.shrink, down[i - 1]!, down[i]!, 1);
    for (let i = down.length - 1; i > 0; i--) this.draw(this.grow, down[i]!, down[i - 1]!, 1);
    const u = this.final.uniforms;
    u.tBloom!.value = down[0]!.texture;
    u.uBloom!.value = this.bloom;
    u.uBlur!.value = look.blur;
    u.uFlash!.value = look.flash;
    u.uRush!.value = look.rush;
    u.uCorners!.value = this.corners;
    u.uSharp!.value = this.sharp;
    this.draw(this.final, this.hdr, null, 1);
  }
}

