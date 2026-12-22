import { AdditiveBlending, CanvasTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, NoBlending, NormalBlending, SRGBColorSpace, ShaderMaterial } from 'three';
import { OUTPUT_GLSL, SKY_GLSL, type SharedUniforms } from './glsl';

/** Ein Shader für alle festen Körper: Dämmerlicht, Fenster, Beton, Glas, Lampen, Dunst. */
export function solidMaterial(u: SharedUniforms): ShaderMaterial {
  return new ShaderMaterial({
    name: 'env-solid',
    uniforms: u,
    side: DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 aCol;
      attribute vec4 aMat;
      varying vec3 vP; varying vec3 vN; varying vec4 vC; varying vec3 vM; varying vec2 vUv; varying float vSeed;
      void main() {
        vec4 p = vec4(position, 1.0);
        vec3 n = normal;
        vSeed = 0.0;
        #ifdef USE_INSTANCING
          mat3 im = mat3(instanceMatrix);
          n = im * (n / vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2])));
          p = instanceMatrix * p;
          vSeed = fract(instanceMatrix[3].x * 0.137 + instanceMatrix[3].z * 0.071) * 97.0;
        #endif
        vec4 w = modelMatrix * p;
        vP = w.xyz;
        vN = mat3(modelMatrix) * n;
        vC = aCol;
        #ifdef USE_INSTANCING_COLOR
          vC.rgb *= instanceColor;
        #endif
        vM = vec3(aMat.x, aMat.y / 255.0, aMat.z / 255.0);
        vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${SKY_GLSL}
      varying vec3 vP; varying vec3 vN; varying vec4 vC; varying vec3 vM; varying vec2 vUv; varying float vSeed;
      float band(float x, float a, float b, float w) { return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
      void main() {
        vec3 N = normalize(vN + 1e-6);
        vec3 toP = vP - cameraPosition;
        float dist = length(toP);
        vec3 V = -toP / dist;
        int kind = int(vM.x + 0.5);
        float glow = vM.y;
        float par = vM.z;
        vec3 alb = vC.rgb;
        vec3 emi = vec3(0.0);
        float refl = 0.0;

        vec3 lamp = vec3(1.0, 0.56, 0.25);
        float along = abs(N.y) > 0.7 ? vP.x : dot(vP.xz, normalize(vec2(-N.z, N.x) + 1e-5));
        float upw = abs(N.y) > 0.7 ? vP.z : vP.y;
        vec2 wall = vec2(along, upw);
        vec4 n1 = texture2D(uNoise, wall * 0.011);
        vec4 n2 = texture2D(uNoise, vec2(along * 0.045, upw * 0.0045));
        bool rows = kind == 1;
        vec2 g = rows ? vec2(vUv.x, vP.y / 3.3) : vUv;
        vec2 fw = max(fwidth(g), 1e-4);
        vec2 wf = max(fwidth(wall), 1e-4);

        if (kind == 1) {
          float side = 1.0 - smoothstep(0.55, 0.8, abs(N.y));
          vec2 id = floor(g); vec2 f = fract(g);
          float aa = smoothstep(0.25, 0.85, max(fw.x, fw.y));
          float st = hash12(vec2(vSeed, 3.0));
          float hx = st < 0.33 ? 0.02 : st < 0.66 ? 0.16 : 0.27;
          float m = band(f.x, hx, 1.0 - hx, fw.x) * band(f.y, 0.3, st < 0.33 ? 0.72 : 0.84, fw.y);
          float fill = (1.0 - 2.0 * hx) * (st < 0.33 ? 0.42 : 0.54);
          float r = hash12(id + vSeed);
          float r2 = hash12(id.yx * 1.7 + vSeed + 11.0);
          float r3 = hash12(vec2(id.y, floor(id.x / 5.0)) + vSeed + 5.0);
          float lit = step(1.0 - par * (0.35 + 1.1 * r3), r);
          vec3 warm = mix(vec3(1.0, 0.42, 0.14), vec3(1.0, 0.72, 0.42), r2);
          warm = mix(warm, vec3(0.45, 0.95, 0.85), step(0.94, r2));
          vec3 glassC = mix(alb * 0.16, vec3(0.03, 0.065, 0.075), 0.6);
          float close = 1.0 - smoothstep(0.03, 0.12, max(fw.x, fw.y));
          float mull = st < 0.33 ? (1.0 - smoothstep(0.018, 0.03, abs(f.x - 0.5))) * close : 0.0;
          // Rundbogenfenster an zwei von drei Häusern.
          if (st >= 0.33) {
            vec2 ar = vec2((f.x - 0.5) / (0.5 - hx), max(f.y - 0.56, 0.0) / 0.28);
            m *= 1.0 - smoothstep(0.9, 1.05 + 2.0 * fw.x, length(ar)) * (1.0 - aa);
          }
          float reveal = 1.0 - 0.45 * close * smoothstep(0.62, 0.84, f.y);
          m *= 1.0 - mull;
          vec3 a1 = mix(alb * (0.84 + 0.16 * band(f.y, 0.03, 0.94, fw.y)), glassC, m);
          a1 *= mix(1.0, 0.82 + 0.3 * n1.g, 0.7);
          vec3 e1 = warm * m * lit * (0.25 + 0.85 * r2 * r2 + 0.2 * (1.0 - f.y)) * reveal;
          vec3 a2 = mix(alb * 0.96, glassC, fill);
          vec3 e2 = vec3(1.0, 0.56, 0.27) * fill * par * 1.15 * (0.35 + 1.1 * n1.r);
          alb = mix(alb, mix(a1, a2, aa), side);
          emi = mix(e1, e2, aa) * side;
          refl = mix(m, fill, aa) * 0.55 * side;
        } else if (kind == 2) {
          vec2 q = wall / vec2(9.0, 6.0);
          vec2 f = abs(fract(q) - 0.5);
          vec2 jw = wf / vec2(9.0, 6.0);
          float joint = max(smoothstep(0.492 - jw.x, 0.5, f.x) * clamp(0.02 / jw.x, 0.0, 1.0), smoothstep(0.488 - jw.y, 0.5, f.y) * clamp(0.025 / jw.y, 0.0, 1.0));
          float tone = hash12(floor(q)) * 0.12;
          alb *= 0.62 + 0.42 * n1.r + tone;
          alb *= 1.0 - 0.26 * smoothstep(0.4, 0.95, n2.g) * (abs(N.y) > 0.7 ? 0.3 : 1.0);
          alb *= 1.0 - 0.5 * joint;
          float wet = 1.0 - smoothstep(1.0, 9.0, vP.y + n1.g * 5.0);
          alb = mix(alb, vec3(0.022, 0.055, 0.045), wet * 0.8);
        } else if (kind == 3) {
          vec2 id = floor(g);
          float r = hash12(id + vSeed + floor(vP.y * 0.02));
          vec3 c = r < 0.24 ? vec3(0.42, 0.10, 0.05) : r < 0.44 ? vec3(0.05, 0.20, 0.21) : r < 0.6 ? vec3(0.55, 0.42, 0.28) : r < 0.74 ? vec3(0.62, 0.58, 0.50) : r < 0.88 ? vec3(0.20, 0.07, 0.06) : vec3(0.03, 0.09, 0.13);
          vec2 f = fract(g);
          float edge = band(f.x, 0.015, 0.985, fw.x) * band(f.y, 0.04, 0.96, fw.y);
          float rib = 0.82 + 0.18 * sin(g.x * 50.0) * (1.0 - smoothstep(0.02, 0.06, fw.x));
          alb = c * rib * mix(0.35, 1.0, edge);
        } else if (kind == 4) {
          vec2 f = abs(fract(g) - 0.5);
          float fr = max(smoothstep(0.45 - fw.x, 0.46 + fw.x, f.x), smoothstep(0.45 - fw.y, 0.46 + fw.y, f.y));
          fr = mix(fr, 0.18, smoothstep(0.3, 0.9, max(fw.x, fw.y)));
          float cell = 0.55 + 0.6 * hash12(floor(g) + vSeed);
          cell = mix(cell, 0.85, smoothstep(0.3, 0.9, max(fw.x, fw.y)));
          float facing = abs(dot(N, V));
          emi = vC.rgb * glow * cell * (0.35 + 0.65 * facing) * (0.55 + 0.9 * n1.g) * (1.0 - fr * 0.85) * 1.5;
          alb = mix(vec3(0.02, 0.06, 0.065), vec3(0.62, 0.58, 0.5), fr);
          refl = 1.0 - fr;
          glow *= 0.12;
        } else if (kind == 5) {
          vec2 q = mat2(0.88, 0.47, -0.47, 0.88) * vP.xz / 27.0 + (n1.rg - 0.5) * 0.16;
          vec2 f = abs(fract(q) - 0.5);
          float road = smoothstep(0.40, 0.47, max(f.x, f.y));
          emi = lamp * glow * (0.07 + 0.26 * road * (0.4 + 0.9 * n1.g));
          alb *= 0.6 + 0.5 * n1.r;
          glow = 0.0;
        } else if (kind == 6) {
          float b = par > 0.0 ? 0.12 + 0.88 * smoothstep(0.75, 0.95, sin(uTime * 2.4 + par * 40.0)) : 1.0;
          emi = vC.rgb * glow * 7.0 * b;
          alb = vec3(0.0);
          glow = 0.0;
        } else {
          alb *= 0.84 + 0.24 * n1.r;
        }

        // Breites Abendleuchten statt harter Sonne.
        float s = dot(N, uSun);
        float wrap = max((s + 0.3) / 1.3, 0.0);
        vec3 L = vec3(1.28, 0.56, 0.29) * wrap * wrap;
        L += mix(vec3(0.045, 0.085, 0.095), vec3(0.17, 0.225, 0.28), N.y * 0.5 + 0.5);
        L += vec3(0.115, 0.085, 0.13) * max(-s, 0.0);
        L *= vC.a;
        L += lamp * glow * 1.9;
        vec3 col = alb * L + emi;
        if (refl > 0.0) {
          vec3 R = reflect(-V, N);
          float fr = 0.05 + 0.95 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
          vec3 env = R.y > 0.0 ? skyBase(R) : mix(hazeColor(R), vec3(0.012, 0.045, 0.052), smoothstep(0.0, 0.25, -R.y));
          col += env * fr * refl;
        }
        float h = hazeAmount(vP);
        if (kind == 6 || kind == 1) h *= 0.93;
        col = mix(col, hazeColor(-V), h);
        gl_FragColor = vec4(col, 1.0);
        ${OUTPUT_GLSL}
      }`,
  });
}

/** Fallendes Wasser. uv.x in Metern quer, uv.y = 0 oben .. 1 unten, uv2 steckt in aFall (Länge, Deckkraft). */
export function fallMaterial(u: SharedUniforms): ShaderMaterial {
  return new ShaderMaterial({
    name: 'env-falls',
    uniforms: u,
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: NormalBlending,
    vertexShader: /* glsl */ `
      attribute vec2 aFall;
      varying vec3 vP; varying vec2 vUv; varying vec2 vF;
      void main() { vP = position; vUv = uv; vF = aFall; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      ${SKY_GLSL}
      varying vec3 vP; varying vec2 vUv; varying vec2 vF;
      void main() {
        float y = vUv.y * vF.x;
        float t = uTime * (0.55 + 0.25 * vUv.y);
        float a = texture2D(uNoise, vec2(vUv.x * 0.055, y * 0.006 - t * 0.33)).r;
        float b = texture2D(uNoise, vec2(vUv.x * 0.16 + 0.3, y * 0.013 - t * 0.6)).g;
        float m = smoothstep(0.28, 0.75, a * 0.6 + b * 0.55);
        float foam = smoothstep(0.7, 1.0, vUv.y);
        float al = clamp(m * (0.55 + 0.45 * vUv.y) + foam * 0.35, 0.0, 1.0) * vF.y;
        vec3 v = normalize(vP - cameraPosition);
        float k = pow(max(dot(v, normalize(vec3(uSun.x, 0.0, uSun.z))), 0.0), 3.0);
        vec3 col = mix(vec3(0.13, 0.25, 0.27), vec3(0.42, 0.50, 0.50), m) + vec3(0.5, 0.22, 0.1) * k * m;
        col = mix(col, hazeColor(v), hazeAmount(vP));
        gl_FragColor = vec4(col, al * 0.9);
        ${OUTPUT_GLSL}
      }`,
  });
}

/** Lichthöfe der Lampen als Punkte. Weit entfernt bleiben sie mindestens anderthalb Pixel groß. */
export function flareMaterial(u: SharedUniforms): ShaderMaterial {
  return new ShaderMaterial({
    name: 'env-flares',
    uniforms: u,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      ${SKY_GLSL}
      attribute vec4 aLight; // rgb, Radius
      attribute float aBlink;
      uniform vec2 uView;
      varying vec3 vCol; varying float vSoft;
      void main() {
        vec4 mv = viewMatrix * vec4(position, 1.0);
        float px = aLight.w * projectionMatrix[1][1] * uView.y / max(-mv.z, 1.0);
        float want = max(px, 1.6);
        float big = min(want, 150.0);
        float e = min(1.0, px / want + 0.32);
        float bl = aBlink > 0.0 ? 0.1 + 0.9 * smoothstep(0.7, 0.95, sin(uTime * 2.4 + aBlink * 40.0)) : 1.0;
        float near = smoothstep(2.0, 45.0, -mv.z);
        vCol = aLight.rgb * e * bl * near * (1.0 - hazeAmount(position) * 0.88);
        vSoft = smoothstep(4.0, 24.0, big);
        gl_PointSize = big;
        gl_Position = projectionMatrix * mv;
        gl_Position.z -= 0.0006 * gl_Position.w;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vCol; varying float vSoft;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        if (r > 1.0) discard;
        float halo = pow(max(1.0 - r, 0.0), 2.6) * 0.42 + exp(-r * r * 60.0) * 1.3;
        float a = mix(1.0 - r * r, halo, vSoft);
        gl_FragColor = vec4(vCol * a, 1.0);
        ${OUTPUT_GLSL}
      }`,
  });
}

/** Spiegelungen der Lampen als flache Streifen auf dem Wasser, zur Kamera hin ausgerichtet. */
export function streakMaterial(u: SharedUniforms): ShaderMaterial {
  return new ShaderMaterial({
    name: 'env-streaks',
    uniforms: u,
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      ${SKY_GLSL}
      attribute vec3 aAt; attribute vec4 aLight;
      varying vec3 vCol; varying vec2 vQ; varying vec3 vP;
      void main() {
        vec2 c = cameraPosition.xz; vec2 d = aAt.xz - c; float D = length(d); d /= D;
        float hc = max(cameraPosition.y, 1.0);
        float h = aAt.y * mix(0.12, 3.6, position.y);
        float s = D * hc / (hc + h);
        float w = aLight.w * (0.55 + 0.7 * position.y) * max(1.0, s / 900.0);
        vP = vec3(c.x + d.x * s - d.y * position.x * w, 0.25, c.y + d.y * s + d.x * position.x * w);
        vQ = vec2(position.x, position.y);
        vCol = aLight.rgb * (1.0 - hazeAmount(vP) * 0.9);
        gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNoise; uniform float uTime;
      varying vec3 vCol; varying vec2 vQ; varying vec3 vP;
      void main() {
        float n = texture2D(uNoise, vP.xz / 47.0 + vec2(uTime * 0.02, -uTime * 0.03)).r;
        float x = vQ.x + (n - 0.5) * 1.1;
        float peak = smoothstep(0.0, 0.22, vQ.y) * pow(max(1.0 - vQ.y, 0.0), 1.6);
        float a = exp(-x * x * 7.0) * peak * smoothstep(0.25, 0.65, n);
        gl_FragColor = vec4(vCol * a * 0.6, 1.0);
        ${OUTPUT_GLSL}
      }`,
  });
}

/** Zeilen des Schilderatlas, von oben nach unten. */
export const SIGN_ROWS = ['KEELBURN', 'SALTGLASS', 'BARRAGE', 'glyphA', 'glyphB', 'chevron', 'SALTGLASS BARRAGE', 'glyphC'] as const;
export type SignId = (typeof SIGN_ROWS)[number];

function signTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 1024;
  const g = c.getContext('2d')!;
  g.fillStyle = '#04100f';
  g.fillRect(0, 0, 1024, 1024);
  const H = 128;
  const colors = ['#ffb27a', '#7ff0dc', '#ff7a5c', '#7ff0dc', '#ffd9a0', '#ff8a4c', '#ffcf96', '#7ff0dc'];
  // Eigene Abzeichen: Kielbogen, Schleusentor, Salzkristall, Welle.
  const glyph = (kind: number, x: number, y: number, r: number): void => {
    g.save();
    g.translate(x, y);
    g.lineWidth = r * 0.2;
    g.beginPath();
    if (kind === 0) { g.arc(0, -r * 0.4, r, 0.15 * Math.PI, 0.85 * Math.PI); g.moveTo(0, -r * 0.8); g.lineTo(0, r); }
    else if (kind === 1) { g.rect(-r * 0.85, -r * 0.8, r * 0.7, r * 1.6); g.rect(r * 0.15, -r * 0.8, r * 0.7, r * 1.6); }
    else if (kind === 2) { g.moveTo(0, -r); g.lineTo(r * 0.8, 0); g.lineTo(0, r); g.lineTo(-r * 0.8, 0); g.closePath(); g.moveTo(-r * 0.4, 0); g.lineTo(r * 0.4, 0); }
    else { for (let k = -1; k <= 1; k++) { g.moveTo(-r, k * r * 0.55); g.quadraticCurveTo(-r * 0.5, k * r * 0.55 - r * 0.5, 0, k * r * 0.55); g.quadraticCurveTo(r * 0.5, k * r * 0.55 + r * 0.5, r, k * r * 0.55); } }
    g.stroke();
    g.restore();
  };
  SIGN_ROWS.forEach((row, i) => {
    const y = i * H + H / 2;
    const col = colors[i]!;
    g.fillStyle = col; g.strokeStyle = col;
    if (row === 'chevron') {
      for (let k = 0; k < 9; k++) {
        const x = 40 + k * 112;
        g.beginPath(); g.moveTo(x, y - 46); g.lineTo(x + 40, y - 46); g.lineTo(x + 84, y); g.lineTo(x + 40, y + 46); g.lineTo(x, y + 46); g.lineTo(x + 44, y); g.closePath(); g.fill();
      }
    } else if (row.startsWith('glyph')) {
      const o = row.charCodeAt(5) - 65;
      for (let k = 0; k < 8; k++) glyph((k * (o + 1) + o) % 4, 64 + k * 128, y, 36);
    } else {
      g.font = '800 92px "Arial Narrow", Arial, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.letterSpacing = row.length > 12 ? '4px' : '22px';
      g.fillText(row, 512, y + 6, row.length > 12 ? 960 : 700);
      if (row.length <= 12) { glyph(i % 4, 76, y, 36); glyph((i + 2) % 4, 948, y, 36); }
    }
  });
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 8;
  return t;
}

export function signMaterial(u: SharedUniforms): ShaderMaterial {
  return new ShaderMaterial({
    name: 'env-signs',
    uniforms: { ...u, uMap: { value: signTexture() } },
    side: DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vP;
      void main() { vUv = uv; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      ${SKY_GLSL}
      uniform sampler2D uMap;
      varying vec2 vUv; varying vec3 vP;
      void main() {
        vec3 t = texture2D(uMap, vUv).rgb;
        vec3 v = normalize(vP - cameraPosition);
        vec3 col = gl_FrontFacing ? vec3(0.012, 0.03, 0.03) + t * 1.5 : vec3(0.03, 0.045, 0.05);
        gl_FragColor = vec4(mix(col, hazeColor(v), hazeAmount(vP) * 0.9), 1.0);
        ${OUTPUT_GLSL}
      }`,
  });
}

export function skyMaterial(u: SharedUniforms): ShaderMaterial {
  return new ShaderMaterial({
    name: 'env-sky',
    uniforms: u,
    side: DoubleSide,
    transparent: true,
    blending: NoBlending,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vD;
      void main() {
        vD = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position * 8000.0, 1.0);
        gl_Position.z = gl_Position.w * 0.9999995;
      }`,
    fragmentShader: /* glsl */ `
      ${SKY_GLSL}
      varying vec3 vD;
      void main() {
        vec3 d = normalize(vD);
        vec3 c = skyBase(d);
        float e = max(d.y, 0.0);
        vec2 sh = normalize(uSun.xz);
        float k = dot(normalize(d.xz), sh) * 0.5 + 0.5;
        // Dünne Streifenwolken, quer zum Abendlicht gezogen.
        vec2 q = d.xz / (e + 0.16);
        q = vec2(dot(q, vec2(-sh.y, sh.x)), dot(q, sh));
        float t = uTime * 0.0012;
        float a = texture2D(uNoise, q * vec2(0.055, 0.30) + t).r;
        float b = texture2D(uNoise, q * vec2(0.17, 1.05) + vec2(-t * 1.7, a * 0.16)).g;
        float w = texture2D(uNoise, q * vec2(0.03, 0.06) + 0.37).g;
        float cl = smoothstep(0.52, 0.95, a * 0.62 + b * 0.38 + (w - 0.5) * 0.62) * smoothstep(0.015, 0.1, e) * (1.0 - smoothstep(0.5, 0.95, e) * 0.7);
        vec3 lit = mix(vec3(0.20, 0.115, 0.15), vec3(0.92, 0.36, 0.20), smoothstep(0.35, 1.0, k));
        lit = mix(lit, vec3(0.16, 0.15, 0.185), smoothstep(0.15, 0.7, e));
        c = mix(c, lit, cl * 0.72);
        // Erste Sterne.
        if (e > 0.12) {
          vec2 g = d.xz / (1.0 + d.y) * 110.0;
          vec2 id = floor(g);
          float h = hash12(id);
          if (h > 0.955) {
            vec2 o = vec2(hash12(id + 3.1), hash12(id + 7.7)) * 0.6 + 0.2;
            float r = length(fract(g) - o);
            float tw = 0.7 + 0.3 * sin(uTime * (1.0 + 3.0 * o.x) + h * 900.0);
            float mag = (h - 0.955) / 0.045;
            c += vec3(0.8, 0.9, 1.0) * smoothstep(0.11, 0.0, r) * tw * mag * mag * smoothstep(0.12, 0.6, e) * (1.0 - cl);
          }
        }
        gl_FragColor = vec4(c, 1.0);
        ${OUTPUT_GLSL}
      }`,
  });
}

export function waterMaterial(u: SharedUniforms): ShaderMaterial {
  return new ShaderMaterial({
    name: 'env-water',
    uniforms: u,
    side: DoubleSide,
    transparent: true,
    blending: NoBlending,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vP;
      void main() {
        vP = vec3(position.x + cameraPosition.x, 0.0, position.z + cameraPosition.z);
        gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${SKY_GLSL}
      varying vec3 vP;
      void main() {
        vec3 toP = vP - cameraPosition;
        float dist = length(toP);
        vec3 v = toP / dist;
        vec2 x = vP.xz;
        vec4 a = texture2D(uNoise, x / 310.0 + uTime * vec2(0.006, 0.004));
        vec4 b = texture2D(uNoise, x.yx / 83.0 + uTime * vec2(-0.016, 0.011));
        vec4 c = texture2D(uNoise, x / 23.0 + uTime * vec2(0.03, -0.035));
        vec2 g = (a.ba - 0.5) * 0.16 + (b.ab - 0.5) * 0.15 + (c.ba - 0.5) * 0.12;
        vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
        vec3 r = reflect(v, n);
        r.y = abs(r.y) + 0.02;
        float ndv = max(dot(-v, n), 0.0);
        float f = 0.025 + 0.80 * pow(1.0 - ndv, 4.2);
        vec3 deep = mix(vec3(0.004, 0.032, 0.040), vec3(0.010, 0.062, 0.066), smoothstep(0.35, 0.8, a.r));
        vec3 col = deep + skyBase(normalize(r)) * f;

        // Glitzerpfad unter dem Abendrot.
        vec2 sh = normalize(uSun.xz);
        float al = max(dot(normalize(v.xz), sh), 0.0);
        float path = pow(al, 260.0) + 0.22 * pow(al, 28.0);
        float spark = smoothstep(0.56, 0.80, b.r * 0.55 + c.g * 0.5 + (a.r - 0.5) * 0.35);
        float graze = pow(1.0 - max(-v.y, 0.0), 6.0);
        col += vec3(1.0, 0.46, 0.18) * path * (spark * 1.5 + 0.10) * graze;

        // Meeresleuchten: weiche Fäden in der Strömung.
        vec4 wv = texture2D(uNoise, x / 1500.0 + uTime * 0.0008);
        vec2 q = vec2(dot(x, vec2(0.8, 0.6)) * 0.0026, dot(x, vec2(-0.6, 0.8)) * 0.0007) + (wv.rg - 0.5) * 1.1;
        float th = abs(texture2D(uNoise, q).r - 0.5);
        float thread = 0.45 * exp(-th * 48.0) + 0.22 * exp(-th * 13.0);
        thread *= smoothstep(0.45, 0.75, wv.g) * (0.15 + 1.6 * c.r * b.g);
        col += vec3(0.015, 0.46, 0.40) * thread * 0.75 * (1.0 - smoothstep(900.0, 3000.0, dist));

        col = mix(col, hazeColor(v), hazeAmount(vP));
        gl_FragColor = vec4(col, 1.0);
        ${OUTPUT_GLSL}
      }`,
  });
}
