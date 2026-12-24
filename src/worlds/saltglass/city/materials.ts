import { AdditiveBlending, BackSide, DoubleSide, ShaderMaterial, type DataArrayTexture } from 'three';
import { FOG_FRAGMENT, FOG_VERTEX, shared } from '../../../render/shading';
import { DUSK } from './air';
import { L } from './atlas';

/** Ein Material für alle festen Teile: ein Textur-Zugriff, alles andere aus den Eckpunkten. */
export function cityMaterial(atlas: DataArrayTexture): ShaderMaterial {
  return new ShaderMaterial({
    name: 'stadt',
    uniforms: { uAir: shared.uAir, uTime: shared.uTime, uAtlas: { value: atlas } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute vec4 aBody; attribute vec4 aA; attribute vec4 aB; attribute vec4 aFx;
      varying vec4 vUv; varying vec3 vBody; varying vec3 vA; varying vec3 vB; varying vec3 vHaze;
      ${FOG_VERTEX}
      void main() {
        vec3 w = position;
        float rate = (aFx.y - 128.0) / 32.0;
        float t = uTime * rate + aFx.z / 255.0;
        vec2 at = uv; float power = 1.0;
        if (aFx.x > 0.5) {
          if (aFx.x < 1.5) at.x += fract(t);
          else if (aFx.x < 2.5) at.y += fract(t);
          else if (aFx.x < 3.5) power = 0.08 + 0.92 * smoothstep(0.55, 0.8, abs(fract(t) * 2.0 - 1.0));
          else if (aFx.x < 4.5) { float f = floor(fract(t) * 4.0); at += 0.5 * vec2(mod(f, 2.0), floor(f * 0.5)); }
          else power = 0.72 + 0.28 * sin(t * 6.2832) * sin(t * 17.1);
        }
        // Horizontbauten liegen für den Dunst näher, sonst wären sie unsichtbar.
        // Blickfänge auf der Fahrlinie ebenso, aber weniger stark.
        float near = aFx.w < 1.5 || aFx.w > 3.5 ? 1.0 : aFx.w > 2.5 ? 0.30 : 0.20;
        vec4 fog = fogAt(cameraPosition + (w - cameraPosition) * near);
        // Der Dunst steckt schon in den Farben: das spart Rechnung je Pixel
        vHaze = fog.rgb;
        vUv = vec4(at, floor(aBody.a * 255.0 + 0.5), fog.a);
        vBody = aBody.rgb * aBody.rgb * fog.a;
        vA = aA.rgb * aA.rgb * (aA.a * 8.0 * power * fog.a);
        vB = aB.rgb * aB.rgb * (aB.a * 8.0 * power * fog.a);
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2DArray uAtlas;
      varying vec4 vUv; varying vec3 vBody; varying vec3 vA; varying vec3 vB; varying vec3 vHaze;
      void main() {
        vec4 t = texture(uAtlas, vUv.xyz);
        // Schriftlagen: liegt ein Bildpunkt der Vorlage über mehreren Pixeln, wird die Zeichenkante auf Pixelbreite geschärft, der Hof bleibt weich
        vec2 g = fwidth(vUv.xy) * 512.0;
        if (vUv.z > ${L.Ticker}.0 - 0.5) { float w = clamp(max(g.x, g.y), 0.12, 1.0); vec2 e = smoothstep(vec2(0.76 - 0.24 * w), vec2(0.76 + 0.24 * w), t.rg); t.rg = mix(min(t.rg, vec2(0.52)), vec2(1.0), e); }
        gl_FragColor = vec4(vBody * t.b + vA * t.r + vB * t.g + vec3(1.15, 0.78, 0.46) * (t.a * vUv.w) + vHaze, 1.0);
      }`,
  });
}

/** Leuchtendes Straßennetz am Grund. Zwei Zugriffe, die Fahrzeuge laufen in beide Richtungen. */
export function groundMaterial(atlas: DataArrayTexture, block: number): ShaderMaterial {
  return new ShaderMaterial({
    name: 'grund',
    uniforms: { uAir: shared.uAir, uTime: shared.uTime, uAtlas: { value: atlas } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vTint;
      ${FOG_VERTEX}
      void main() {
        vUv = position.xz / ${(block * 2).toFixed(1)};
        vTint = hazeTint(position.xz);
        vFog = fogAt(position);
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2DArray uAtlas; uniform float uTime;
      varying vec2 vUv; varying vec3 vTint;
      ${FOG_FRAGMENT}
      void main() {
        float s = uTime * 0.11;
        vec4 a = texture(uAtlas, vec3(vUv.x + s, vUv.y, ${L.Streets}.0));
        vec4 b = texture(uAtlas, vec3(vUv.x, vUv.y - s, ${L.Streets}.0));
        vec3 c = vec3(1.0, 0.46, 0.16) * (a.r * a.r * 2.0) + (vTint * 5.0 + 0.2) * (b.g * b.g * 1.5) + vec3(0.075, 0.085, 0.115) * (b.b + 0.25) + vec3(0.9, 0.7, 0.5) * b.a;
        gl_FragColor = vec4(applyFog(c, vFog), 1.0);
      }`,
  });
}

/** Himmel: Verlauf je Eckpunkt, geht am Horizont nahtlos in den Dunst über. Darauf dünne Schichtwolken aus einem Zugriff. */
export function skyMaterial(atlas: DataArrayTexture): ShaderMaterial {
  return new ShaderMaterial({
    name: 'himmel',
    uniforms: { uAir: shared.uAir, uAtlas: { value: atlas } },
    side: BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vCol; varying vec3 vCloud; varying vec2 vUv;
      ${FOG_VERTEX}
      void main() {
        vec3 d = normalize(position);
        vec3 w = cameraPosition + d * ${DUSK.end.toFixed(1)};
        vFog = vec4(0.0);
        vCol = fogColor(w);
        vUv = vec2(uv.x * 4.0, d.y * 1.9);
        // Wolken fangen unten noch Abendlicht, oben sind sie nur etwas dunkler als der Himmel
        vCloud = (fogColor(vec3(w.x, 90.0, w.z)) * vec3(0.72, 0.60, 0.72) - vCol * 0.62) * smoothstep(0.03, 0.14, d.y) * (1.0 - smoothstep(0.30, 0.75, d.y));
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * d * 100.0, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2DArray uAtlas;
      varying vec3 vCol; varying vec3 vCloud; varying vec2 vUv;
      void main() {
        // Das Ziel hat nur 5 bis 6 Bit je Farbe: ein Hauch Streuung verhindert Stufen im Verlauf
        float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        gl_FragColor = vec4((vCol + vCloud * texture(uAtlas, vec3(vUv, ${L.Cloud}.0)).r) * (0.985 + 0.03 * j), 1.0);
      }`,
  });
}

/** Hologramme: additive Flächen aus dem Atlas, bewegen sich im Vertex-Shader. */
export function hologramMaterial(atlas: DataArrayTexture): ShaderMaterial {
  return new ShaderMaterial({
    name: 'hologramm',
    uniforms: { uAir: shared.uAir, uTime: shared.uTime, uAtlas: { value: atlas } },
    side: DoubleSide, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute vec4 aA; attribute vec4 aMove; attribute vec4 aFx;
      varying vec3 vUv; varying vec3 vA; varying vec3 vB;
      ${FOG_VERTEX}
      void main() {
        float t = uTime * aMove.w + aFx.z;
        vec3 w = position + aMove.xyz * (0.5 + 0.5 * sin(t * 6.2832));
        vec2 at = uv;
        if (aFx.x > 0.5) { float f = floor(fract(uTime * aFx.y + aFx.z) * 4.0); at += 0.5 * vec2(mod(f, 2.0), floor(f * 0.5)); }
        vUv = vec3(at, aFx.w);
        vFog = fogAt(mix(cameraPosition, w, 0.45));
        float p = vFog.a * (0.9 + 0.1 * sin(uTime * 23.0 + aFx.z * 40.0));
        vA = aA.rgb * aA.a * p; vB = aA.gbr * aA.a * p * 0.7;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2DArray uAtlas;
      varying vec3 vUv; varying vec3 vA; varying vec3 vB;
      void main() {
        vec4 t = texture(uAtlas, vUv);
        gl_FragColor = vec4(vA * (t.r + t.a) + vB * t.g, 1.0);
      }`,
  });
}

/**
 * Lichtspuren als Instanzen: Fahrzeuge, Positionslichter, Suchscheinwerfer.
 * aFrom = Anfang, Phase. aSpan = Weg, Umläufe je Sekunde. aTint = Farbe, Breite (negativ = Suchscheinwerfer).
 * aLook = Länge der Spur, Blinktakt, Ausschlag des Strahls, Blinkphase.
 */
export function streakMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    name: 'lichtspuren',
    uniforms: { uTime: shared.uTime },
    side: DoubleSide, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime;
      attribute vec4 aFrom; attribute vec4 aSpan; attribute vec4 aTint; attribute vec4 aLook;
      varying vec2 vAt; varying vec3 vCol;
      void main() {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vAt = vec2(0.0); vCol = vec3(0.0);
        bool beam = aTint.w < 0.0;
        float len = length(aSpan.xyz);
        vec3 dir = aSpan.xyz / max(len, 0.001);
        vec3 a; vec3 b;
        if (beam) {
          float t = uTime * aSpan.w + aFrom.w * 6.2832;
          a = aFrom.xyz;
          b = a + aSpan.xyz + vec3(cos(t), 0.0, sin(t * 0.83)) * aLook.z;
        } else {
          a = aFrom.xyz + aSpan.xyz * fract(aFrom.w + uTime * aSpan.w);
          b = a - dir * aLook.x;
        }
        // Zu weit weg oder hinter der Kamera: gleich verwerfen. Dunst dämpft nur, deshalb reicht sein Anteil
        float dist = distance(a, cameraPosition) * ${DUSK.density.toFixed(6)};
        float keep = exp(-dist * dist - 0.35 * dist);
        if (keep < 0.06) return;
        vec4 ca = projectionMatrix * (viewMatrix * vec4(a, 1.0));
        vec4 cb = projectionMatrix * (viewMatrix * vec4(b, 1.0));
        if ((ca.w < 1.0 && cb.w < 1.0) || (ca.x > ca.w && cb.x > cb.w) || (ca.x < -ca.w && cb.x < -cb.w)) return;
        if (ca.w < 1.0) ca = mix(ca, cb, (1.0 - ca.w) / (cb.w - ca.w));
        if (cb.w < 1.0) cb = mix(cb, ca, (1.0 - cb.w) / (ca.w - cb.w));
        float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
        vec2 sa = ca.xy / ca.w; vec2 sb = cb.xy / cb.w;
        vec2 d = (sa - sb) * vec2(aspect, 1.0);
        float dl = length(d);
        d = dl > 0.0004 ? d / dl : vec2(1.0, 0.0);
        vec4 p = position.x > 0.0 ? ca : cb;
        float size = abs(aTint.w) * (beam ? (position.x > 0.0 ? 0.08 : 1.0) : 1.0);
        float r = size * projectionMatrix[1][1] / p.w;
        // Unter anderthalb Pixeln bleibt die Spur gleich breit und wird dafür schwächer.
        float rr = max(r, 0.0030);
        float blink = aLook.y > 0.0 ? smoothstep(0.62, 0.9, abs(fract(uTime * aLook.y + aLook.w) * 2.0 - 1.0)) : 1.0;
        vCol = aTint.rgb * keep * blink * (beam ? 1.0 : sqrt(r / rr));
        vec2 off = vec2(-d.y, d.x) * position.y * rr + (beam ? vec2(0.0) : d * position.x * rr);
        p.xy += off / vec2(aspect, 1.0) * p.w;
        vAt = beam ? vec2(position.x * 0.5 + 0.5, position.y) : position.xy;
        if (beam) vAt.x = -1.0 - vAt.x;
        gl_Position = p;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vAt; varying vec3 vCol;
      void main() {
        float w = max(0.0, 1.0 - vAt.y * vAt.y);
        // Fahrzeuge: vorn hell, Ende weich. Strahl: läuft zur Spitze hin aus.
        float k = vAt.x < -1.0 ? (-1.0 - vAt.x) : (1.0 - vAt.x * vAt.x) * 2.0;
        gl_FragColor = vec4(vCol * (w * w * min(k, 1.0)), 1.0);
      }`,
  });
}
