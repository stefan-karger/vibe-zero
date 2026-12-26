import { Vector3 } from 'three';
import type { Presses } from '../../game/input';
import type { CameraTarget, ChaseCamera } from '../../render/chase-camera';
import { createFrame, type Track } from '../../track/track';

/** Dauer in Sekunden, dort beginnt er, vom ersten Startplatz aus, und um so viel steigt die Kamera unterwegs, in Metern. */
const TIME = 2.6;
const AHEAD = -9;
const RISE = 4.5;
/** So viel tiefer schaut sie dabei, in Metern. */
const DIP = 3;

/**
 * Kurzer Flug rückwärts über die Startaufstellung: von den Ersten bis genau dorthin, wo die Kamera im Rennen hängt. So sieht der
 * Spieler einmal, gegen wen er fährt. Jede Taste überspringt ihn.
 */
export class Flight {
  private left = 0;
  private readonly root: HTMLElement;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly here = createFrame();
  private readonly there = createFrame();
  private readonly from = new Vector3();
  private readonly at = new Vector3();

  constructor(root: HTMLElement) {
    this.root = root;
  }

  get on(): boolean {
    return this.left > 0;
  }

  begin(): void {
    if (this.calm.matches) return;
    this.left = TIME;
    this.root.dataset.fly = 'true';
  }

  stop(): void {
    this.left = 0;
    this.root.dataset.fly = 'false';
  }

  /** Was ihn überspringt, zählt sonst für nichts. */
  update(dt: number, pressed: Presses): void {
    if ((this.left -= dt) <= 0 || pressed.any || pressed.leave || pressed.back) this.stop();
    pressed.leave = pressed.back = false;
  }

  /** Nach chase.update() aufrufen: verschiebt die Kamera von ihrem Platz hinter dem Gleiter aus. `s` = wo er steht, `pole` = wo der Erste steht. */
  move(chase: ChaseCamera, target: CameraTarget, track: Track, s: number, pole: number): void {
    const { here, there, from, at } = this;
    const t = 1 - this.left / TIME;
    const k = t * t * t * (t * (t * 6 - 15) + 10);
    track.frameAt(s, here);
    track.frameAt(s + (1 - k) * (track.delta(s, pole) + AHEAD), there);
    const lift = RISE * 4 * k * (1 - k);
    from.copy(chase.camera.position).add(there.pos).sub(here.pos).addScaledVector(there.up, lift);
    at.copy(target.pos).addScaledVector(chase.fwd, 26).addScaledVector(chase.up, 1.7).add(there.pos).sub(here.pos).addScaledVector(there.up, -DIP * 4 * k * (1 - k));
    chase.watch(from, at, 62);
  }
}
