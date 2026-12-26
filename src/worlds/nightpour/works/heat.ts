import type { Progress } from '../../../render/contracts';
import { FURNACE } from './structures';

/** Wie weit die Hitze ist. Beginnt der Führende eine neue Runde, läuft sie der Reihe nach durchs Werk: Der Schacht glüht von unten nach oben auf, oben schlägt ihr Licht in den Dampf und breitet sich darin aus, zugleich füllt sich die Leitung vom Turm weg, die Tafel klappt um, und zuletzt wandert die Grenze über die Fahrbahn. */
export interface Heat {
  /** Grenze der Hitze auf der Fahrbahn und auf der Tafel, als Anteil der halben Breite. Rechts ist innen, über 1 ist alles kalt. */
  edge: number; sign: number;
  /** Wie weit die Fahrbahn vor und in der Kurve umgestellt ist, 0 bis 1. */
  power: number;
  /** So viele Sekunden läuft die Hitze schon durch Schacht, Dampf und Leitung, und von welcher Glut zu welcher. */
  front: number; from: number; to: number;
}

/** Sekunden nach Beginn der Runde. Mit der Fahrbahn muss alles fertig sein, bevor sie brennt, siehe `WAKE` in race.ts. */
export const AWAKE = { shaft: 1.8, pipe: 560, steam: 1500 /* m/s, die Leitung entlang und durch den Dampf */, sign: [3.4, 4], road: [3.7, 4.8] } as const;
/** Grenze und Glut je Stand des Rennens. Wo es dann brennt, steht im Verlauf der Strecke. */
const EDGE = [1.1, 1 / 3, 0] as const;
const GLUT = [0, 0.55, 1] as const;
/** So hell ist der Dampf, solange der Turm kalt ist. Dann strahlen ihn nur die Gießhallen an. */
const DARK = 0.42;

const ease = ([a, b]: readonly [number, number], t: number): number => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x); };

/** So lange nach Beginn der Runde ist überall Ruhe. */
const SETTLED = 60;
export const cold = (): Heat => ({ edge: EDGE[0], sign: EDGE[0], power: 0, front: SETTLED, from: 0, to: 0 });

const next = cold();
/** Stellt die Hitze auf den Stand des Rennens, sofort oder mit `dt` in einer halben Sekunde. Die Uhr springt immer sofort, sonst liefe die Welle dabei rückwärts durchs Werk. */
export function kindle(heat: Heat, { stage, since }: Pick<Progress, 'stage' | 'since'>, dt = Infinity): void {
  const now = Math.min(stage, 2); const t = Math.min(since, SETTLED); const last = Math.max(0, now - 1); const sweep = (x: number): number => EDGE[last]! + (EDGE[now]! - EDGE[last]!) * x;
  next.edge = sweep(ease(AWAKE.road, t)); next.sign = sweep(ease(AWAKE.sign, t)); next.power = now > 1 ? 1 : now * ease([AWAKE.road[0] - 0.4, AWAKE.road[0]], t);
  next.front = heat.front = t; next.from = GLUT[last]!; next.to = GLUT[now]!;
  const pace = 1 - Math.exp(-6 * dt); for (const k of Object.keys(next) as (keyof Heat)[]) heat[k] += (next[k] - heat[k]) * pace;
}

export const HEAT = 'struct Heat { float edge; float sign; float power; float front; float from; float to; }; uniform Heat uHeat;';

/** Glut an einer Stelle, an der die Hitze nach `due` Sekunden ankommt: Dort lodert sie erst auf, dann bleibt sie. Nach `QUIET` Sekunden ist sie überall gleich, dann entfällt die Rechnung. */
const ARRIVE = /* glsl */ `const float QUIET = 12.0; float arrive(float due, float flare, float fade) { float t = uHeat.front - due; float here = smoothstep(0.0, 0.45, t); return mix(uHeat.from, uHeat.to, here) + flare * here * exp(-fade * max(t, 0.0)) * step(0.001, uHeat.to); }`;
const TOP = FURNACE.high * 0.84;

/** Glut von Schacht und Leitung. `base` ist die Höhe des Bodens am Turm. */
export const glut = (base: number): string => /* glsl */ `${ARRIVE}
  float glut(vec3 at) {
    if (uHeat.front > QUIET) return uHeat.to;
    float d = distance(at.xz, vec2(${FURNACE.x.toFixed(1)}, ${FURNACE.z.toFixed(1)})); float due = d < 18.0 ? (at.y - ${base.toFixed(1)}) * ${(AWAKE.shaft / TOP).toFixed(5)} : ${AWAKE.shaft.toFixed(2)} + d / ${AWAKE.pipe.toFixed(1)};
    return arrive(due, 5.0, 0.9);
  }`;

/** Licht im Dampf, gesehen in Richtung `dir`: je näher der Blick am Turm vorbeigeht, desto früher und heller. Aus der Nähe lodert es schwächer, sonst würde der ganze Himmel blass. */
export const haze = (base: number): string => /* glsl */ `${ARRIVE} const float DARK = ${DARK.toFixed(2)};
  float haze(vec3 dir) {
    if (uHeat.front > QUIET) return DARK + (1.0 - DARK) * uHeat.to;
    vec3 to = vec3(${FURNACE.x.toFixed(1)}, ${(base + TOP).toFixed(1)}, ${FURNACE.z.toFixed(1)}) - cameraPosition; float r = dot(dir, to) > 0.0 ? length(cross(dir, to)) : length(to);
    return DARK + (1.0 - DARK) * arrive(${AWAKE.shaft.toFixed(2)} + r / ${AWAKE.steam.toFixed(1)}, 2.5 * min(1.0, length(to) / 2600.0) * exp(-r * r / 1100000.0), 1.1);
  }`;
