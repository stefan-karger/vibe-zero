import { Group, Mesh, Vector3, Vector4 } from 'three';
import type { ShipModel, ShipVisualState } from '../../render/contracts';
import type { Form } from './form';
import { baked, FLAPS, hullMaterial, plain, texturesReady, TOW } from './hull';
import type { P3 } from './math';
import { plumeGeometry, plumeMaterial } from './plume';

/** Anteil, um den sich ein Wert in dt seinem Ziel nähert, unabhängig von der Bildrate. */
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

/** Warnfarben bei wenig Energie: Bernstein, dann Orangerot. */
const WARN: readonly P3[] = [[1.0, 0.30, 0.025], [1.0, 0.045, 0.030]];

export function createPlayer(form: Form): ShipModel {
  const shape = form.mesh(0); const joints = form.joints();
  // Je Gelenk erst links, dann rechts. Die linke Seite ist gespiegelt
  const flaps = Array.from({ length: FLAPS }, (_, i) => { const [x, y, z] = joints[i >> 1]?.axis ?? [1, 0, 0]; return i % 2 ? new Vector4(x, y, z, 0) : new Vector4(x, -y, -z, 0); });
  const hinges = Array.from({ length: FLAPS }, (_, i) => { const [x, y, z] = joints[i >> 1]?.hinge ?? [0, 0, 0]; return new Vector3(i % 2 ? x : -x, y, z); });
  const glow = new Vector4(1, 1.5, 0, 0.8);
  const power = { value: new Vector4() }; const time01 = { value: 0 };
  const alarm = { value: new Vector4(...WARN[0]!, 0) };
  const drawing = form.drawing(true); const shade = baked(form.shades[0], plain(255, 0, 0)); const relief = baked(form.relief, plain(128, 128, 128));
  const material = hullMaterial([form.paint], 1, drawing, shade, {
    uAlarm: alarm,
    uRelief: relief,
    uWeave: { value: 8 / TOW },
    uGlow: { value: glow },
    uFlap: { value: flaps },
    uHinge: { value: hinges },
    uSeat: { value: new Vector3(...form.seat) },
  });
  const object = new Group();
  object.name = form.name;
  const hull = new Mesh(shape, material);
  hull.name = 'hull';
  const plumes = new Mesh(plumeGeometry(16, form.jets), plumeMaterial(power, time01, alarm));
  plumes.name = 'plumes';
  plumes.renderOrder = 2;
  object.add(hull, plumes);

  let throttle = 0; let boost = 0; let brake = 0; let lamp = 0; let speed = 0; let ground = 1; let warn = 0;
  const update = (state: ShipVisualState, dt: number, time: number): void => {
    throttle += (state.throttle - throttle) * ease(7, dt);
    boost += (state.boost - boost) * ease(state.boost > boost ? 14 : 5, dt);
    brake += (state.brake - brake) * ease(12, dt);
    lamp += (state.brake - lamp) * ease(26, dt); // Licht in rund 90 ms, die Klappen folgen etwas träger
    speed += (state.speed - speed) * ease(4, dt);
    ground += ((state.airborne ? 0 : 1) - ground) * ease(8, dt);

    const flicker = 1 + 0.03 * Math.sin(time * 47) + 0.02 * Math.sin(time * 83 + 1.3);
    glow.x = (1.05 + 0.65 * throttle + 0.7 * boost) * flicker;
    glow.z = 0.035 + 2.1 * lamp; // aus: dunkles Rubinrot
    glow.w = (0.35 + 0.9 * Math.min(speed, 1.45)) * (0.3 + 0.7 * ground);
    // Warnung: Schwebelicht, Positionslichter und Strahlmantel stehen in der Warnfarbe, nur ihre Helligkeit pulsiert (gemischt mit Eisblau würde Rot lila). Das Bremslicht bleibt frei
    const level = state.alarm ?? 0; const pulse = state.pulse ?? 0;
    warn += ((level > 0 ? 1 : 0) - warn) * ease(level > 0 ? 12 : 40, dt);
    if (level > 0) { const [r, g, b] = WARN[level - 1]!; const k = 0.35 + 0.65 * pulse; alarm.value.set(r * k, g * k, b * k, 0); }
    alarm.value.w = warn;
    glow.y = 1.5 + warn * 1.3 * pulse;
    glow.w += warn * (1.2 * pulse - 0.1);
    power.value.set(throttle, Math.min(1, Math.max(0, boost)), 0, 0);
    time01.value = time % 1000;

    joints.forEach((j, i) => { flaps[2 * i]!.w = flaps[2 * i + 1]!.w = j.angle(brake); });
  };
  update({ throttle: 0, boost: 0, brake: 0, steer: 0, lean: 0, speed: 0, airborne: false }, 0, 0);

  return {
    object, update, ready: texturesReady(),
    nozzles: form.jets.map((j) => new Vector3(j.x, j.y, j.exit)),
    dispose() {
      for (const { geometry, material } of [hull, plumes]) { geometry.dispose(); material.dispose(); }
      for (const slot of [drawing, shade, relief]) slot.dispose();
    },
  };
}
