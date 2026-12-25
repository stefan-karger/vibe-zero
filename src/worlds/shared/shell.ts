/** Rand der Fahrbahn: Farbe der Schlitze und ihrer Lichter, linear, dazu die Namen von Lichtfarbe und Richtung im Shader und zusätzliches Licht je Normale. */
export interface Shell { light: string; dir: string; slot: number; lamp: readonly [number, number, number]; tile: number; more?: string }

/** Alles an der Fahrbahn, was nicht Belag ist: Rand mit Lichtleisten, Kante und Unterseite. Steht im Fragment-Shader und ändert `col`. */
export const shell = ({ light, dir, slot, lamp, tile, more = '' }: Shell): string => /* glsl */ `
          // Die Fläche selbst gibt die Normale, zum Betrachter hin
          vec3 n = normalize(cross(dFdx(vView), dFdy(vView))); n *= sign(dot(n, v) + 1e-5);
          // Das Netz kennt nur die Normale der Fahrbahn. Für ihre Unterseite muss der Punkt nach unten aus dem Beton heraus, nicht nach oben hinein
          float lit = duneLit(duneAbove()); if (lit > 0.0) lit *= builtLit(vSun + mat3(uSunView) * ((n - vN) * 1.1));
          vec3 light = ${light} * max(dot(n, ${dir}), 0.0) * lit + ambient(n) * 1.25${more};
          if (vCol.a > 1.5) {
            float along = fract(vUv.y * 4.0); float seam = smoothstep(0.012, 0.0, abs(fract(vUv.y * 2.0 + 0.41) - 0.5));
            float bar = smoothstep(0.08, 0.1, along) * smoothstep(0.62, 0.6, along); float slot = smoothstep(0.30, 0.36, vUv.x) * smoothstep(0.76, 0.70, vUv.x);
            col *= light * (0.72 + 0.28 * vUv.x) * (1.0 - 0.5 * seam);
            col = mix(col, vec3(${slot.toFixed(3)}), slot * smoothstep(0.05, 0.07, along) * smoothstep(0.65, 0.63, along)) + vec3(${lamp.map((x) => x.toFixed(2)).join(', ')}) * bar * slot;
          } else if (max(col.r, col.g) < 1.0) {
            float seam = smoothstep(0.018, 0.0, abs(fract(vUv.y * ${(tile / 16).toFixed(4)}) - 0.5));
            col *= light * (1.0 - 0.35 * seam);
          }`;
