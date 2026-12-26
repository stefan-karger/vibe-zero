import { Vector3 } from 'three';
import { createFrame, createSurfacePoint, type Track, type TrackLocal } from '../../track/track';
import { shared } from '../../render/shading';

/** Stützstellen je Runde und Zeit in Sekunden, in der das Licht zu zwei Dritteln nachzieht. */
const COUNT = 1024;
const LAG = 0.09;

/** Licht am Himmel, wie es auf dem Lack liegt: Richtung, Farbe, Widerschein des Bodens und wie viel vom Schein auf schwarzem Lack bleibt. */
export interface Shine { dir: Vector3; glow: readonly [number, number, number]; bounce: readonly [number, number, number]; veil: number }

/** Sonne oder Mond auf dem Gleiter: von der Seite, auf der das Licht steht, und aus, wo etwas davor steht. */
export class LightOnCraft {
  /** Punkte knapp über der Fahrbahn, an denen die Aufnahme der Schatten abgefragt wird. */
  readonly spots = new Float32Array(COUNT * 3);
  lit: Float32Array = new Float32Array(COUNT).fill(1);
  private readonly track: Track;
  private readonly shine: Shine;
  private readonly frame = createFrame();
  private readonly spot = createSurfacePoint();
  private last = NaN;
  private now = 1;

  constructor(track: Track, shine: Shine) {
    this.track = track; this.shine = shine; const p = new Vector3();
    for (let i = 0; i < COUNT; i++) { const f = track.frameAt((i / COUNT) * track.length); p.copy(f.pos).addScaledVector(f.up, 3).toArray(this.spots, i * 3); }
  }

  /** Wie viel vom Licht am Himmel die Fahrbahn an dieser Bogenlänge erreicht, 0 bis 1. */
  litAt(s: number): number {
    const { track, lit } = this; const x = (track.wrap(s) / track.length) * COUNT; const i = Math.floor(x) % COUNT; const t = x - Math.floor(x);
    return lit[i]! * (1 - t) + lit[(i + 1) % COUNT]! * t;
  }

  /** `lift` hebt den Widerschein, wenn es ringsum heller wird. */
  update(at: TrackLocal, dt: number, lift = 1): void {
    const { track, frame, spot, shine: { dir, glow, bounce, veil } } = this; track.surface(track.frameAt(at.s, frame), at.u, 0, spot); const { lateral: r, normal: u } = spot; const v = frame.tangent;
    shared.uFrame.value.set(r.x, r.y, r.z, u.x, u.y, u.z, -v.x, -v.y, -v.z);
    const side = dir.dot(r); const top = dir.dot(u);
    // Auf der lichtabgewandten Seite der Röhre und unter der Fahrbahn schattet sie selbst
    const seen = this.litAt(at.s) * Math.max(0, Math.min(1, (top + 0.12) * 5));
    const jump = !(Math.abs(track.delta(this.last, at.s)) < 120); this.last = at.s; this.now += (seen - this.now) * (jump ? 1 : 1 - Math.exp(-dt / LAG));
    const e = shared.uShine.value.elements; const now = this.now;
    for (let c = 0; c < 3; c++) { const b = bounce[c]! * lift; e[c] = b + glow[c]! * now * Math.max(0, -side) * 0.75; e[3 + c] = b + glow[c]! * now * Math.max(0, side) * 0.75; e[6 + c] = b * 0.4 + glow[c]! * now * Math.max(0, top) * 0.75; }
    shared.uOpen.value = 0.60 + 0.40 * now; shared.uVeil.value = veil;
  }
}
