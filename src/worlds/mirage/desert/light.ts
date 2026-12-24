import { Vector3 } from 'three';
import { createFrame, createSurfacePoint, type Track, type TrackLocal } from '../../../track/track';
import { shared } from '../../../render/shading';
import { SUN } from './air';

/** Stützstellen je Runde und Zeit in Sekunden, in der das Licht zu zwei Dritteln nachzieht. */
const COUNT = 1024;
const LAG = 0.09;
/** Farbe der Sonne auf dem Lack und der Widerschein von Sand und Fahrbahn. */
const WARM = [1.10, 0.74, 0.42] as const;
const SAND = [0.10, 0.062, 0.030] as const;
/** So viel vom Sonnenschein liegt auf schwarzem Lack. Mit allem wäre er so braun wie die Fahrbahn. */
const VEIL = 0.25;

/** Sonne auf dem Gleiter: von der Seite, auf der sie steht, und aus, wo ein Turm, der Looping oder eine Düne davor steht. */
export class SunOnCraft {
  /** Punkte knapp über der Fahrbahn, an denen die Aufnahme der Sonne abgefragt wird. */
  readonly spots = new Float32Array(COUNT * 3);
  lit: Float32Array = new Float32Array(COUNT).fill(1);
  private readonly track: Track;
  private readonly frame = createFrame();
  private readonly spot = createSurfacePoint();
  private last = NaN;
  private now = 1;

  constructor(track: Track) {
    this.track = track; const p = new Vector3();
    for (let i = 0; i < COUNT; i++) { const f = track.frameAt((i / COUNT) * track.length); p.copy(f.pos).addScaledVector(f.up, 3).toArray(this.spots, i * 3); }
  }

  update(at: TrackLocal, dt: number): void {
    const { track, frame, spot, lit } = this; track.surface(track.frameAt(at.s, frame), at.u, 0, spot); const { lateral: r, normal: u } = spot; const v = frame.tangent;
    shared.uFrame.value.set(r.x, r.y, r.z, u.x, u.y, u.z, -v.x, -v.y, -v.z);
    const x = (track.wrap(at.s) / track.length) * COUNT; const i = Math.floor(x) % COUNT; const t = x - Math.floor(x); const side = SUN.dot(r); const top = SUN.dot(u);
    // Auf der sonnenabgewandten Seite der Röhre und unter der Fahrbahn schattet sie selbst
    const seen = (lit[i]! * (1 - t) + lit[(i + 1) % COUNT]! * t) * Math.max(0, Math.min(1, (top + 0.12) * 5));
    const jump = !(Math.abs(track.delta(this.last, at.s)) < 120); this.last = at.s; this.now += (seen - this.now) * (jump ? 1 : 1 - Math.exp(-dt / LAG));
    const e = shared.uShine.value.elements; const sun = this.now;
    for (let c = 0; c < 3; c++) { e[c] = SAND[c]! + WARM[c]! * sun * Math.max(0, -side) * 0.75; e[3 + c] = SAND[c]! + WARM[c]! * sun * Math.max(0, side) * 0.75; e[6 + c] = SAND[c]! * 0.4 + WARM[c]! * sun * Math.max(0, top) * 0.75; }
    shared.uOpen.value = 0.60 + 0.40 * sun; shared.uVeil.value = VEIL;
  }
}
