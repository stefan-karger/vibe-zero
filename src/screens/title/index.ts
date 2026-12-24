import { Quaternion, Vector3, type PerspectiveCamera } from 'three';
import type { Game } from '../../app/game';
import type { Screen } from '../../app/screen';
import type { Drive } from '../../audio/soundscape';
import { EnergyAlarm } from '../../game/alarm';
import type { Presses } from '../../game/input';
import { shared } from '../../render/shading';
import { FIXED_DT, NEUTRAL_INPUT, type ShipInput } from '../../sim/ship-sim';
import { GateSign } from './sign';

/** Kamera hinter dem wartenden Gleiter: Meter zurück, zur Seite und hoch, Ziel voraus und hoch, Öffnungswinkel in Grad. */
interface View { back: number; side: number; up: number; ahead: number; high: number; fov: number }
const VIEW: Record<'wide' | 'tall', View> = {
  wide: { back: 12.4, side: 2.1, up: 2.8, ahead: 30, high: 4.9, fov: 53 },
  tall: { back: 12.2, side: 0.9, up: 3.0, ahead: 30, high: 3.3, fov: 46 },
};
/** So weit vor dem Tor steht er, in Metern. Dichter als im Rennen, sonst schöben sich Bauten davor ins Bild. */
const STAND = 43;
/** Erst zünden die Triebwerke, dann reißt es die Kamera mit. In Sekunden nach dem Druck. */
const PULL = { from: 0.06, over: 0.7 } as const;
/** So lange nach dem Druck geht die Blende zu, in Sekunden. */
const LAUNCH = 1.05;
/** Vorher ist die Blende noch nicht offen. Wer schon drückt, fährt danach los, in Sekunden. */
const OPEN = 0.65;
const STILL = new Vector3();

const smooth = (x: number): number => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };

/**
 * Startbildschirm: Der Gleiter steht allein vor dem Starttor, daran leuchtet der Name des Spiels. Der erste Druck gibt den Ton
 * frei, die Ampel springt auf Grün, und er schießt hindurch in die Auswahl der Strecke. Gezeigt wird die Strecke vom letzten Mal.
 */
export class TitleScreen implements Screen {
  readonly driving = false;
  /** Ohne Gegner kostet das Bild weniger als die Fahrt, nach ihm richtet sich die Qualität nicht. */
  readonly pace = 'off';
  private readonly game: Game;
  /** Hängt erst, wenn es gebraucht wird: Wer gleich ins Rennen geht, lädt ihn nicht. */
  private sign?: GateSign;
  private readonly input: ShipInput = { ...NEUTRAL_INPUT };
  /** Schlägt nie an, aber der Gleiter fragt danach. */
  private readonly alarm = new EnergyAlarm();
  private readonly drive: Drive = { alive: true, speed: 0, throttle: 0, boost: 0, airborne: false, draft: 0, scraping: false, recharging: false, rival: 0, side: 0, doppler: 1 };
  private readonly look = { blur: 0, flash: 0, rush: 0 };
  /** Wer im System weniger Bewegung wünscht: Kamera und Gleiter stehen still, das Schild flackert nicht. */
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  /** Es hat schon jemand gedrückt. */
  private wanted = false;
  /** Seit dem Druck, in Sekunden. NaN = noch wartet er. */
  private since = NaN;
  /** Seit er zu sehen ist, in Sekunden. */
  private age = 0;
  /** Noch nicht gerechnete Zeit, weniger als ein Physik-Tick. */
  private rest = 0;
  private readonly start = new Vector3();
  private readonly ahead = new Vector3();
  private readonly right = new Vector3();
  private readonly eye = new Vector3();
  private readonly spot = new Vector3();
  private readonly held = { pos: new Vector3(), turn: new Quaternion(), fov: 0 };

  constructor(game: Game) {
    this.game = game;
  }

  /** Wartet auf den Schriftzug. */
  ready(): Promise<void> {
    return (this.sign ??= new GateSign()).ready;
  }

  /** Los geht es, sobald die Blende offen ist. */
  press(): void {
    this.wanted = true;
  }

  enter(): void {
    const sign = this.sign ??= new GateSign();
    const { venue: { field, sim, track, world }, race: { craft }, display: { chase, fx, scene }, hud, pads } = this.game;
    this.fill(true);
    hud.title('wait');
    pads.stand = 'title';
    pads.update();
    fx.corners = 0;
    field.hide();
    sign.hang(track, world.gate);
    scene.add(sign.object);
    sim.reset();
    sim.recover(track.wrap(-STAND), 0, 0, 0, sim.params.maxEnergy, 0);
    sim.events.length = 0;
    this.start.copy(sim.pos);
    this.ahead.copy(sim.forward);
    this.right.crossVectors(sim.forward, sim.normal).normalize();
    craft.settle();
    craft.snap(sim);
    chase.snap(craft.target);
    this.since = NaN;
    this.wanted = false;
    this.age = this.rest = 0;
    Object.assign(this.input, NEUTRAL_INPUT);
  }

  leave(): void {
    const { race: { craft }, display: { fx }, audio, hud } = this.game;
    this.sign?.object.removeFromParent();
    craft.object.visible = false;
    fx.corners = 1;
    audio.hush();
    hud.title(null);
    this.fill(false);
  }

  /** Hochkant am Handy füllt er alles, das Bedienfeld kommt erst danach. */
  private fill(on: boolean): void {
    const { stage } = this.game;
    if (stage.bare === on) return;
    stage.bare = on;
    this.game.arrange();
  }

  /** Hier ist kein Platz dafür. */
  notice(): void {}

  update(dt: number, { any, back, leave }: Presses): void {
    const { game, input } = this;
    const { curtain, venue: { sim }, race: { craft } } = game;
    const before = this.since;
    this.age += dt;
    this.since += dt;
    // Wer eben erst zurückging und noch einmal drückt, meint nicht los
    if (any && !((back || leave) && this.age < 2 * OPEN)) this.press();
    if (Number.isNaN(before)) {
      if (this.wanted && this.age >= OPEN) this.go();
    }
    // Wer es eilig hat, drückt noch einmal
    else if ((any || (before < LAUNCH && this.since >= LAUNCH)) && !curtain.closing) curtain.close(() => game.show(game.choose));
    if (Number.isNaN(this.since)) return;
    for (this.rest += dt; this.rest >= FIXED_DT; this.rest -= FIXED_DT) {
      craft.before(sim);
      sim.step(input);
      input.boost = false;
      craft.after(sim);
      sim.events.length = 0;
    }
  }

  private go(): void {
    const { audio, hud } = this.game;
    this.since = 0;
    this.input.throttle = 1;
    this.input.boost = true;
    this.game.openSound();
    audio.startMusic();
    audio.play('go');
    audio.play('boost');
    hud.title('go');
  }

  draw(dt: number): void {
    const { game, input, look, drive, since } = this;
    const { audio, display: { chase, fx, sparks, streaks }, race: { craft }, time, venue } = game;
    const { environment, lights, sim, trackVisual } = venue;
    const waiting = Number.isNaN(since);
    if (waiting) input.throttle = 0.42 + 0.06 * Math.sin(time * 1.9);
    craft.update(venue, input, this.alarm, 0, this.rest / FIXED_DT, dt, time);
    // Er schwebt auf der Stelle
    const sway = this.calm.matches ? 0 : waiting ? 1 : Math.max(0, 1 - since * 4);
    craft.object.position.y += sway * 0.055 * Math.sin(time * 1.35);
    craft.object.rotateZ(sway * 0.01 * Math.sin(time * 0.8));
    craft.object.rotateX(sway * 0.006 * Math.sin(time * 1.1 + 1));

    // Erst der ruhige Blick auf Gleiter und Schild, dann zieht es ihn in die Kamera der Fahrt
    const pulled = waiting ? 0 : smooth((since - PULL.from) / PULL.over);
    this.aim(this.calm.matches ? 0 : time);
    this.hold(chase.camera);
    chase.update(craft.target, dt, time);
    this.blend(chase.camera, 1 - pulled);

    this.sign?.update(this.age, time, this.calm.matches);
    streaks.update(chase.camera.position, STILL, 0, 0);
    sparks.update(time);
    environment.light(sim.local, dt);
    environment.update(chase.camera, dt, time);
    trackVisual.update(chase.camera);
    lights.update(0, waiting ? -1 : since);
    shared.uTime.value = time;
    look.blur = 0.16 * pulled;
    look.rush = craft.glow;
    if (game.hudDue(dt)) {
      audio.drive(Object.assign(drive, { speed: craft.target.speed, throttle: input.throttle, boost: craft.glow }));
      game.pads.update();
    }
    fx.render(look);
  }

  /** Die Kamera schwebt fast auf der Stelle, das hält das Bild lebendig. */
  private aim(time: number): void {
    const { eye, spot, start, ahead, right, game: { stage, display: { chase } } } = this;
    const view = VIEW[stage.layout === 'tall' ? 'tall' : 'wide'];
    eye.copy(start).addScaledVector(ahead, 0.5 * Math.sin(time * 0.16) - view.back).addScaledVector(right, view.side + 0.9 * Math.sin(time * 0.23));
    eye.y += view.up + 0.12 * Math.sin(time * 0.19);
    spot.copy(start).addScaledVector(ahead, view.ahead);
    spot.y += view.high;
    chase.watch(eye, spot, view.fov);
  }

  private hold({ position, quaternion, fov }: PerspectiveCamera): void {
    this.held.pos.copy(position);
    this.held.turn.copy(quaternion);
    this.held.fov = fov;
  }

  /** Mischt den gemerkten Blick in den der Kamera, 1 ersetzt ihn ganz. */
  private blend(cam: PerspectiveCamera, share: number): void {
    if (share <= 0) return;
    const { pos, turn, fov } = this.held;
    cam.position.lerp(pos, share);
    cam.quaternion.slerp(turn, share);
    cam.fov += (fov - cam.fov) * share;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
}
