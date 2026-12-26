import {
  CanvasTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, ShaderMaterial, Texture, TextureLoader, Vector3, Vector4, type IUniform,
} from 'three';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../render/shading';
import { clamp01, type P2, type P3 } from './math';
import { FAR } from './shell';
import { SCHEMES } from './skins';

let reflection: CanvasTexture | null = null;
/**
 * Die Stadt, wie sie sich im Lack spiegelt: Mitte = Blick längs der Strecke,
 * oben = Himmel. Gespeichert als Wurzel, im Shader quadriert und verstärkt.
 */
function reflectionTexture(): CanvasTexture {
  if (reflection) return reflection;
  const n = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const g = canvas.getContext('2d')!;
  const y = (up: number): number => (1 - (up * 0.5 + 0.5)) * n; const x = (to: number): number => (to * 0.5 + 0.5) * n;
  const sky = g.createLinearGradient(0, 0, 0, n);
  const stop = (up: number, c: string): void => sky.addColorStop(clamp01(y(up) / n), c);
  // Himmel der blauen Stunde: oben hell genug für klare Flächen im Klarlack, zum Horizont hin Glut, darunter dunkle Bahn
  stop(1, '#1d2338'); stop(0.80, '#161a2e'); stop(0.55, '#141930'); stop(0.36, '#26284a'); stop(0.20, '#5c4d62'); stop(0.11, '#94766e'); stop(0.0, '#40374a');
  stop(-0.07, '#221a2c'); stop(-0.30, '#0e0b16'); stop(-1, '#08070e');
  g.fillStyle = sky; g.fillRect(0, 0, n, n);
  // Häuserzeile links und rechts: harte dunkle Kanten vor dem Himmel, darin Fensterbänder und Leuchtschilder
  let seed = 11; const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const side of [-1, 1]) for (let i = 0; i < 9; i++) {
    const a = side * (0.30 + i * 0.076); const top = 0.16 + 0.05 * i + 0.16 * rnd(); const w = 0.040 + 0.022 * rnd();
    g.fillStyle = '#10111f'; g.fillRect(x(a) - (w * n) / 2, y(top), w * n, (top + 0.04) * 0.5 * n);
    g.fillStyle = rnd() > 0.5 ? '#6f5f4c' : '#3d5268'; for (let k = 0; k < 3; k++) g.fillRect(x(a) - w * n * 0.35, y(top * (0.85 - k * 0.24)), w * n * 0.7, 1);
    if (i % 3 === 1) { g.fillStyle = side > 0 ? '#d0509c' : '#2fb6cf'; g.fillRect(x(a + side * 0.03), y(top * 0.9), 3, top * 0.32 * n); }
  }
  /** Leuchtlinie längs der Bahn: läuft als schmaler Strich über Schulter und Flanke. */
  const neon = (points: readonly P2[], thick: number, color: string): void => { g.strokeStyle = color; g.lineWidth = thick; g.beginPath(); points.forEach(([a, b], i) => (i ? g.lineTo(x(a), y(b)) : g.moveTo(x(a), y(b)))); g.stroke(); };
  // Nur die Glasbanden knapp unter dem Horizont: Sie stehen wirklich überall an der Strecke. Alles andere kommt aus light.ts der Strecke
  neon([[-0.10, 0.0], [-0.95, -0.10]], 4, '#35b0be'); neon([[0.10, 0.0], [0.95, -0.10]], 4, '#35b0be');
  reflection = new CanvasTexture(canvas);
  reflection.colorSpace = NoColorSpace;
  reflection.minFilter = LinearMipmapLinearFilter;
  reflection.magFilter = LinearFilter;
  return reflection;
}

/** Ein Pixel, der nichts verändert: Bis das Bild da ist, steht der Gleiter einfach ohne Feinschatten da. */
export function plain(r: number, g: number, b: number): Texture { const t = new DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return t; }
const loading = new Set<Promise<void>>();
/** Holt jedes Bild, das gerade in Gebrauch ist, noch einmal. */
const again = new Set<() => void>();
/** Fertig, sobald alle bisher angeforderten Bilder da sind oder endgültig fehlen. */
export function texturesReady(): Promise<unknown> { return Promise.all(loading); }
/** Wenn die Grafikkarte alles vergessen hat: Ausgepackt hält die Bilder sonst niemand vor. */
export function reloadTextures(): void { for (const load of [...again]) load(); }

/** Packt das Bild nebenher aus. Beim ersten Zeichnen hielte das sonst für jedes große bis zu 50 ms lang alles an. Danach braucht es nur noch die Grafikkarte. */
async function picture(url: string): Promise<Texture> {
  try {
    const answer = await fetch(url);
    if (!answer.ok) throw new Error(String(answer.status));
    const image = await createImageBitmap(await answer.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const t = new Texture(image); t.onUpdate = () => image.close(); t.needsUpdate = true;
    return t;
  } catch { return new TextureLoader().loadAsync(url); } // ältere Browser
}

/** Ein Bild im Uniform, das man auch wieder loswird. */
export interface Slot extends IUniform<Texture> { dispose(): void }
/** Verwirft ein Bild. Kam es nie auf die Grafikkarte, liegt es noch ausgepackt im Speicher. */
function drop(t: Texture): void { t.dispose(); if (typeof ImageBitmap !== 'undefined' && t.image instanceof ImageBitmap) t.image.close(); }

/** Lädt im Hintergrund und tauscht dann das Bild im Uniform aus. Wer das Uniform vorher freigibt, bekommt es nicht mehr. */
export function baked(url: string, rest: Texture): Slot {
  let latest = 0;
  const slot: Slot = { value: rest, dispose() { latest = -1; again.delete(load); drop(slot.value); } };
  const load = (): void => {
    const mine = ++latest;
    slot.value = rest;
    const coming: Promise<void> = picture(url).then((t) => {
      if (mine !== latest) { drop(t); return; }
      t.flipY = false; t.colorSpace = NoColorSpace; t.anisotropy = 4;
      t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter;
      slot.value = t; rest.dispose();
    }, () => console.warn(`Gleitertextur fehlt: ${url}`)).finally(() => loading.delete(coming));
    loading.add(coming);
  };
  again.add(load); load();
  return slot;
}

/** Bewegliche Teile: zwei je Seite. */
export const FLAPS = 4;
/** Breite eines Carbonbands in Metern. */
export const TOW = 0.022;

/** Strahlfarben der Flotte, passend zu SCHEMES. Der Spieler fliegt immer eisblau. */
export const TINTS = [[0.05, 0.72, 1.25], [0.95, 0.10, 0.95], [0.08, 1.05, 0.32], [0.42, 0.16, 1.35], [0.05, 0.80, 1.10], [1.25, 0.42, 0.04], [1.10, 0.12, 0.62], [0.10, 0.60, 1.30]];
export const TINT_GLSL = `const vec3 ALARM = vec3(1.0, 0.045, 0.030); const vec3 TINT[${TINTS.length}] = vec3[](${TINTS.map((c) => `vec3(${c.map((x) => x.toFixed(3)).join(', ')})`).join(', ')});`;

/** Lackschema, Leistung und Warnung stecken in der letzten Zeile der Matrix, die sonst immer 0, 0, 0, 1 wäre: spart einen Puffer. */
export const INSTANCE_GLSL = 'vec2 aShip = vec2(instanceMatrix[0].w, instanceMatrix[1].w); float aHarm = instanceMatrix[3].w; mat4 place = mat4(vec4(instanceMatrix[0].xyz, 0.0), vec4(instanceMatrix[1].xyz, 0.0), vec4(instanceMatrix[2].xyz, 0.0), vec4(instanceMatrix[3].xyz, 1.0));';

const HULL_VERTEX = /* glsl */ `
  attribute vec4 aColor; attribute vec4 aSurf; attribute vec4 aId; attribute vec2 aMap;
  #ifdef BAKED
    attribute vec2 aBake; varying vec3 vBake;
    attribute vec2 aRim; varying vec2 vRim; varying vec3 vNext;
  #endif
  varying vec3 vN; varying vec3 vV; varying vec4 vColor; varying vec3 vSurf; varying vec3 vEmit; varying vec2 vMap;
  ${FOG_VERTEX}
  uniform vec4 uGlow; // Düse, Positionslicht, Bremslicht, Schwebefeld
  uniform mat3 uFrame; // Das Licht rollt mit der Strecke: oben ist, wo kein Asphalt liegt
  #ifdef USE_INSTANCING
    uniform vec3 uPaint[${SCHEMES.length * 3}];
    ${TINT_GLSL}
  #else
    uniform vec3 uPaint[4];
    uniform vec4 uAlarm; // Warnfarbe und wie weit sie das Eisblau verdrängt
    uniform vec4 uFlap[${FLAPS}]; // Drehachse, Winkel
    uniform vec3 uHinge[${FLAPS}];
    uniform vec3 uSeat;
    vec3 turn(vec3 p, vec4 r) {
      float c = cos(r.w); float s = sin(r.w);
      return p * c + cross(r.xyz, p) * s + r.xyz * dot(r.xyz, p) * (1.0 - c);
    }
  #endif
  void main() {
    vec3 p = position; vec3 n = normal;
    vec4 glow = uGlow;
    int slot = int(aId.x + 0.5);
    vec3 base = aColor.rgb * aColor.rgb;
    #ifdef USE_INSTANCING
      ${INSTANCE_GLSL}
      if (slot > 0) base = uPaint[int(aShip.x + 0.5) * 3 + slot - 1];
      glow.x = 0.55 + 0.85 * min(aShip.y, 1.0) + 0.7 * max(aShip.y - 1.0, 0.0);
      mat4 world = modelMatrix * place;
    #else
      if (slot > 0) base = uPaint[slot - 1];
      if (aId.z > 0.5 && aId.z < 4.5 && abs(aId.z - 3.0) > 0.5) base = mix(base, uAlarm.rgb * (aId.z < 1.5 ? base.b : 1.0), uAlarm.a); // Glut, Positionslicht und Schwebefeld, nicht das Bremslicht
      int flap = int(aId.y + 0.5);
      // Geschlossen nicht drehen: Schon der Rundungsfehler reißt Haarrisse, durch die der Schacht als schwarzer Punkt blitzt
      if (flap > 0 && abs(uFlap[flap - 1].w) > 0.002) { p = turn(p - uHinge[flap - 1], uFlap[flap - 1]) + uHinge[flap - 1]; n = turn(n, uFlap[flap - 1]); }
      mat4 world = modelMatrix;
    #endif
    vec4 w = world * vec4(p, 1.0);
    vN = uFrame * (mat3(world) * n);
    vV = uFrame * (cameraPosition - w.xyz);
    int kind = int(aId.z + 0.5);
    #ifdef USE_INSTANCING
      float heat = base.b; // vor dem Färben: Manche Strahlfarbe hat kaum Blau
      if (kind == 1 && base.r < 0.5) base = TINT[int(aShip.x + 0.5)] * heat;
    #endif
    float e = kind == 0 ? 0.0 : kind == 1 ? glow.x : kind == 2 ? glow.y : kind == 3 ? glow.z : kind == 4 ? glow.w : 0.0;
    if (kind == 1 && aColor.g < 0.45) e *= 0.5 * e; // Schlundwand: ohne Gas dunkel
    #ifdef USE_INSTANCING
      if (kind == 6) { base = TINT[int(aShip.x + 0.5)] + 0.12; e = 0.9; }
      if (aHarm > 0.0 && (kind == 1 || kind == 2 || kind == 4 || kind == 6)) base = ALARM * aHarm * (kind == 1 ? heat : 1.0);
    #endif
    if (kind == 2) e *= smoothstep(0.35, 0.70, dot(normalize(vN), normalize(vV))); // Streifend gesehen zerfiele der schmale Schlitz in Punkte
    vEmit = kind == 5 ? vec3(0.0) : kind == 3 ? vec3(1.0, 0.007, 0.004) * e : base * e * aColor.a;
    vColor = vec4(kind == 0 || kind == 3 || kind == 5 ? base : vec3(0.0), aColor.a);
    vSurf = vec3(aSurf.x, aSurf.y * 8.0, aSurf.z);
    vMap = aMap;
    #ifdef BAKED
      // Farbkante: Abstand und der Lack dahinter
      vRim = (aRim * 2.0 - 1.0) * ${FAR.toFixed(1)}; int next = int(aSurf.w * 255.0 + 0.5); vNext = base;
      #ifdef USE_INSTANCING
        if (next > 0 && next < 4) vNext = uPaint[int(aShip.x + 0.5) * 3 + next - 1];
      #else
        if (next > 0) vNext = uPaint[next - 1];
      #endif
      vBake = vec3(aBake, aId.w - 1.0); // rechte Hälfte 1, gespiegelte -1, Klappen 0
    #endif
    #ifndef USE_INSTANCING
      // Kanzelglas: Ort und Blick im Gleiter, damit das Cockpit dahinter Tiefe bekommt
      if (kind == 5) { vEmit = p - uSeat; vColor.rgb = transpose(mat3(world)) * (cameraPosition - world[3].xyz) - p; }
    #endif
    vFog = fogAt(w.xyz);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const HULL_FRAGMENT = /* glsl */ `
  uniform sampler2D uSky; uniform sampler2D uDrawing; uniform float uOwn;
  uniform mat3 uFrame; uniform mat3 uShine; uniform float uOpen; uniform float uVeil; // Licht der Umgebung, siehe shading.ts
  #ifdef BAKED
    uniform sampler2D uShade; varying vec3 vBake; varying vec2 vRim; varying vec3 vNext;
    #ifndef FLEET
      uniform sampler2D uRelief; uniform mat4 modelMatrix; uniform float uWeave;
    #endif
  #endif
  varying vec3 vN; varying vec3 vV; varying vec4 vColor; varying vec3 vSurf; varying vec3 vEmit; varying vec2 vMap;
  ${FOG_FRAGMENT}
  #ifndef FLEET
  /** Cockpit hinter dem Glas: Boden, Instrumente und Helm, vom Blickstrahl getroffen. */
  vec3 cockpit(vec3 p, vec3 toEye) {
    vec3 d = -normalize(toEye); d.y = min(d.y, -0.06);
    vec3 c = vec3(0.004, 0.007, 0.011);
    float t = (0.40 - p.y) / d.y; // Ebene der Instrumente
    if (t > 0.0) {
      vec2 q = p.xz + d.xz * t; vec2 a = vec2(abs(q.x), q.y);
      float panel = step(a.x, 0.21 - 0.12 * (a.y + 0.62)) * step(-0.86, a.y) * step(a.y, -0.52);
      float rows = step(0.45, fract(a.y * 26.0)) * step(0.25, fract(q.x * 17.0 + floor(a.y * 26.0) * 0.37));
      c += vec3(0.02, 0.60, 0.80) * panel * (0.10 + 0.75 * rows);
      c += vec3(0.02, 0.45, 0.62) * step(abs(a.x - 0.255), 0.010) * step(-0.95, a.y) * step(a.y, 0.75);
      c += vec3(0.75, 0.05, 0.40) * step(abs(a.x - 0.215), 0.016) * step(0.16, a.y) * step(a.y, 0.40);
      c += vec3(0.035, 0.050, 0.065) * step(a.x, 0.17) * step(-0.10, a.y) * step(a.y, 0.62); // Sitz
    }
    float w = (-0.50 - p.z) / d.z; // Schwebeanzeige vor dem Piloten
    if (w > 0.0) {
      vec2 q = p.xy + d.xy * w - vec2(0.0, 0.535); vec2 a = abs(q * 1.25);
      float frame = step(a.x, 0.19) * step(a.y, 0.075) * (1.0 - step(a.x, 0.175) * step(a.y, 0.060));
      c += vec3(0.03, 0.75, 1.0) * (frame + 0.7 * step(a.x, 0.14) * step(a.y, 0.045) * step(0.55, fract(q.y * 30.0)) * step(0.3, fract(q.x * 14.0)) + 0.10 * step(max(a.x - 0.19, a.y - 0.075), 0.0));
    }
    // Pilot: Helm und Schultern, durch die getönte Scheibe nur als Umriss mit Lichtsaum
    vec3 e = vec3(8.7, 7.4, 6.9); vec3 m = (p - vec3(0.0, 0.500, 0.05)) * e; vec3 k = d * e; float a2 = dot(k, k); float b = dot(m, k) / a2; float h = b * b - (dot(m, m) - 1.0) / a2;
    vec3 es = vec3(4.6, 11.0, 8.0); vec3 ms = (p - vec3(0.0, 0.365, 0.09)) * es; vec3 ks = d * es; float as = dot(ks, ks); float bs = dot(ms, ks) / as; float hs = bs * bs - (dot(ms, ms) - 1.0) / as;
    float near = 1e3;
    if (hs > 0.0) { near = -bs - sqrt(hs); vec3 n = normalize((ms + ks * near) * es); c = vec3(0.006, 0.008, 0.011) + vec3(0.004, 0.10, 0.14) * pow(1.0 - abs(dot(n, d)), 3.0); }
    if (h > 0.0 && -b - sqrt(h) < near) {
      near = -b - sqrt(h); vec3 q = m + k * near; vec3 n = normalize(q * e);
      float visor = step(q.z, -0.30) * step(abs(q.y - 0.02), 0.42);
      c = mix(vec3(0.012, 0.014, 0.018) * (1.0 + 2.0 * max(n.y, 0.0)), vec3(0.002, 0.030, 0.042) + vec3(0.0, 0.20, 0.28) * smoothstep(0.24, 0.42, q.y), visor);
      c += vec3(0.030, 0.033, 0.038) * step(abs(q.x), 0.16) * step(0.0, q.y) * (1.0 - visor) + vec3(0.005, 0.16, 0.22) * pow(1.0 - abs(dot(n, d)), 3.0);
    }
    vec3 el = vec3(7.4, 5.6, 11.0); vec3 ml = (p - vec3(0.0, 0.405, 0.27)) * el; vec3 kl = d * el; // Sitzlehne, rund gepolstert
    float al = dot(kl, kl); float bl = dot(ml, kl) / al; float hl = bl * bl - (dot(ml, ml) - 1.0) / al; float enter = -bl - sqrt(max(hl, 0.0));
    if (hl > 0.0 && enter > 0.0 && enter < near) {
      vec3 q = ml + kl * enter; vec3 n = normalize(q * el);
      c = vec3(0.030, 0.034, 0.044) * (0.5 + 0.9 * max(n.y, 0.0)) * (1.0 - 0.5 * step(abs(abs(q.x) - 0.42), 0.035)) + vec3(0.004, 0.10, 0.14) * pow(1.0 - abs(dot(n, d)), 3.0);
    }
    return c * 0.72;
  }
  #endif
  void main() {
    vec3 n = vN; vec3 v = normalize(vV);
    float ao = vColor.a; vec3 worn = vec3(1.0, 0.0, 0.0);
    #ifndef BAKED
      ao *= 0.88; // so hell wie die Stufen mit gebackenem Schatten im Mittel
    #endif
    #ifdef BAKED
      worn = texture2D(uShade, vBake.xy).rgb; // Verschattung, blanke Kanten, Schmutz
      ao *= worn.r;
      #ifndef FLEET
        // Runde Kanten, Fugen und Schlitze als Abweichung der Normalen
        vec3 relief = (texture2D(uRelief, vBake.xy).rgb * 255.0 - 128.0) / 127.0;
        relief *= step(vSurf.x, 0.95); // Glas bleibt glatt
        n = normalize(n) + uFrame * (mat3(modelMatrix) * vec3(relief.x * vBake.z, relief.yz * abs(vBake.z)));
      #endif
    #endif
    n = normalize(n);
    bool glass = vSurf.x > 0.95; float shine = glass ? 0.35 : vSurf.x;
    float metal = glass ? 0.0 : smoothstep(0.30, 0.38, shine);
    float paint = glass ? 0.0 : (1.0 - metal) * (1.0 - vSurf.z) * step(0.03, shine);
    // Klarlack verläuft über kleine Unebenheiten: Er spiegelt mit der ruhigeren Normale
    vec3 top = normalize(mix(n, normalize(vN), paint + 0.5 * metal));
    float nv = dot(top, v);
    vec3 r = 2.0 * nv * top - v;
    // Unschärfe fest nach Stoff, aber nie feiner als ein Bildpunkt: sonst flimmert es in der Ferne
    vec2 at = r.xy * 0.495 + 0.5; vec2 sx = dFdx(at) * 256.0; vec2 sy = dFdy(at) * 256.0;
    float haze = 0.5 * log2(max(dot(sx, sx), dot(sy, sy)) + 1e-6);
    vec3 sky = textureLod(uSky, at, max(vSurf.y, haze)).rgb;
    sky *= sky * 4.0;
    float edge = 1.0 - clamp(nv, 0.0, 1.0);
    float fresnel = edge * edge; fresnel *= fresnel;
    float gloss = shine + max(0.50 - shine, 0.0) * fresnel * smoothstep(0.03, 0.10, shine) * (1.0 - 0.6 * vSurf.z);
    // Kühles Licht von oben, warmer Widerschein von der Bahn
    vec3 light = mix(vec3(0.05, 0.035, 0.07), vec3(0.34, 0.37, 0.42), clamp(n.y * 0.85 + 0.15, 0.0, 1.0))
      + vec3(0.56, 0.55, 0.50) * pow(max(dot(n, vec3(-0.12, 0.90, 0.31)), 0.0), 2.6); // fast mittig, sonst steht immer dieselbe Finne im Dunkeln
    // Unter Dächern und in der Gasse fehlt der Himmel, dafür scheint die Stadt: links, rechts und oben je eine Farbe
    light *= uOpen; vec3 side = max(vec3(-n.x, n.x, n.y) * 0.75 + 0.25, 0.0); vec3 neon = uShine * (side * side);
    vec3 wash = mix(vec3(dot(neon, vec3(0.4, 0.4, 0.2))), neon, 0.4); // im Lack nur halb gefärbt, sonst kippt der Lack neben Magenta um
    // Das Schwebefeld leuchtet die Unterseite an und füllt die Schatten zwischen Flügel und Kiel
    float below = max(-n.y, 0.0); light += vec3(0.05, 0.17, 0.23) * below; ao = mix(ao, 1.0, 0.55 * below);
    // Hauptlicht im Spiegel, von breit (hoch 8) bis spitz (hoch 128)
    float spark = max(dot(r, vec3(-0.41, 0.76, -0.50)), 0.0);
    spark *= spark; spark *= spark; spark *= spark; float broad = spark;
    spark *= spark; spark *= spark; float halo = spark; spark *= spark; spark *= spark;
    // Lack: breiter seidiger Schein, darin die schmale Spitze. Neon spiegelt sich gedämpft
    float lobe = paint * (0.075 * broad + 0.24 * halo + 2.0 * spark) + (glass ? 0.25 * (1.5 * spark + 0.16 * halo) : 0.0) + vSurf.z * (0.05 * broad + 0.05 * halo) + metal * 0.40 * broad;
    // Auf den steilen Flanken läuft der Glanz gegen eine Grenze, sonst brennt der Schriftzug aus
    lobe = mix(lobe, lobe / (1.0 + 3.0 * lobe), paint * smoothstep(0.50, 0.80, abs(top.x)));
    sky = mix(sky, sky / (1.0 + 0.9 * max(sky.r, max(sky.g, sky.b))), paint);
    // Neon zeichnet sonst einzelne farbige Striche in den Lack: halb entsättigt, auf schmalen Rundungen ganz grau
    sky = mix(sky, vec3(dot(sky, vec3(0.3, 0.6, 0.1)) * 0.7), paint * max(0.5, smoothstep(0.7, 2.0, haze)));
    lobe *= uOpen; sky *= mix(1.0, uOpen, 0.7);
    // Metall: offener Himmel über den Dächern hell, darunter dunkel. Das trennt jede Fläche hart von der nächsten
    sky = mix(sky, vec3(dot(sky, vec3(0.3, 0.6, 0.1))) * vec3(0.94, 1.0, 1.05), 0.78 * metal);
    sky += metal * (vec3(0.56, 0.62, 0.71) * smoothstep(0.18, 0.95, r.y) - 0.5 * sky * smoothstep(0.05, -0.25, r.y));
    // Zeichnung: Fugen dunkel, Kratzer blank, die Nummer hell auf dunklem und dunkel auf hellem Lack
    vec3 mark = mix(texture2D(uDrawing, vMap).rgb, vec3(0.5, 0.0, 0.0), vSurf.z);
    vec3 base = vColor.rgb; vec3 emit = vEmit;
    #ifdef BAKED
      // Farbkanten der Streifen: über einen Bildpunkt gemischt statt getreppt
      vec4 slope = vec4(dFdx(vRim), dFdy(vRim)); vec2 inside = vRim / max(sqrt(slope.xy * slope.xy + slope.zw * slope.zw), 1e-5);
      base = mix(vNext, base, clamp(min(inside.x, inside.y) + 0.5, 0.0, 1.0));
    #endif
    #ifndef FLEET
      if (glass) { emit = cockpit(vEmit, vColor.rgb); base = vec3(0.004, 0.006, 0.008); }
    #endif
    float ink = dot(base, vec3(0.3, 0.6, 0.1));
    base *= 0.22 + 0.78 * min(mark.r * 2.0, 1.0);
    base = mix(base, vec3(0.30, 0.29, 0.28), max(mark.r * 2.0 - 1.0, 0.0) * 0.8);
    base = mix(base, vec3(0.27, 0.28, 0.30), mark.g * uOwn * (1.0 - metal));
    base = mix(base, ink > 0.30 ? vec3(0.018, 0.020, 0.025) : vec3(0.74), mark.b * uOwn * (1.0 - metal)); // nur auf Lack: Auf dem Metallfuß der Flosse zerfiel sie in Punkte
    // Nur Lack und Metall altern, Glut und Glas nicht
    base = mix(base, vec3(0.36, 0.36, 0.37), worn.g * 0.75);
    base *= 1.0 - (0.55 - 0.25 * metal) * worn.b; gloss *= 1.0 - (0.6 - 0.35 * metal) * worn.b;
    vec3 tint = mix(vec3(1.0), base * 2.6, metal); base *= 1.0 - 0.72 * metal; // Metall streut kaum und färbt, was es spiegelt
    #if defined(BAKED) && !defined(FLEET)
      if (vSurf.z > 0.5) {
        // Köpergewebe: zwei Bänder drüber, zwei drunter. Unter drei Bildpunkten je Band blendet es in seinen Mittelwert aus
        vec2 q = vMap * uWeave; vec2 w = fwidth(q); vec2 cell = floor(q);
        float over = step(mod(cell.x + cell.y, 4.0), 1.5); vec2 f = fract(q) - 0.5; float across = mix(f.x, f.y, over);
        float weave = (over - 0.5) * 0.9 + 0.35 - 4.2 * across * across;
        weave *= 1.0 - smoothstep(0.16, 0.34, max(w.x, w.y));
        base *= 1.0 + 0.55 * weave; gloss *= 1.0 + 0.75 * weave; lobe *= 1.0 + 0.9 * weave;
      }
    #endif
    // Der Schein färbt den Lack und legt sich als Hauch auf den Klarlack, stärker wo man flach darauf schaut
    vec3 c = base * (light + wash) * ao + neon * (glass ? 0.0 : (0.16 + 0.34 * edge * edge) * ao * mix(uVeil, 1.0, smoothstep(0.03, 0.15, ink))) + (sky * gloss + vec3(1.0, 0.97, 0.90) * lobe) * tint * mix(ao, 1.0, 0.25) + emit;
    #ifdef FLEET
      c += (vec3(0.05, 0.07, 0.10) + vColor.rgb * 0.35) * edge * edge * ao * step(0.001, vSurf.x); // Saum: hebt dunkle Gegner von der Bahn ab
    #endif
    gl_FragColor = vec4(applyFog(c, vFog), 1.0);
  }`;

export function hullMaterial(schemes: readonly (readonly P3[])[], own: number, drawing: IUniform<Texture>, shade: IUniform<Texture> | null, uniforms: Record<string, IUniform>): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: HULL_VERTEX, fragmentShader: HULL_FRAGMENT, // Three.js setzt USE_INSTANCING nur im Vertex-Shader, deshalb ein eigener Schalter für die Flotte
    defines: { ...(shade ? { BAKED: 1 } : {}), ...(own ? {} : { FLEET: 1 }) },
    uniforms: {
      uAir: shared.uAir, uFrame: shared.uFrame, uShine: shared.uShine, uOpen: shared.uOpen, uVeil: shared.uVeil,
      uSky: { value: reflectionTexture() }, uDrawing: drawing, uOwn: { value: own },
      uPaint: { value: schemes.flatMap((s) => s.map((c) => new Vector3(...c))) },
      uGlow: { value: new Vector4(1, 1.5, 0, 0.8) },
      ...(shade ? { uShade: shade } : {}), ...uniforms,
    },
  });
}
