import { Vector3 } from 'three';
import type { Game } from '../app/game';
import type { Screen } from '../app/screen';
import { saveGlider } from '../app/storage';
import { PARKED, type Drive } from '../audio/soundscape';
import { EnergyAlarm } from '../game/alarm';
import type { Presses } from '../game/input';
import { PLAIN } from '../render/pipeline';
import { NEUTRAL_INPUT, type ShipInput } from '../sim/ship-sim';
import { VEHICLES, type Vehicle } from '../vehicles';

/** Kamera schräg vor dem Gleiter: Winkel zur Fahrtrichtung in Grad, Abstand und Höhe in Metern, wohin sie neben und über ihn schaut, Öffnungswinkel in Grad. */
interface View { angle: number; away: number; up: number; side: number; high: number; fov: number }
const VIEW: Record<'wide' | 'flat' | 'tall', View> = {
  wide: { angle: -43, away: 12.2, up: 2.8, side: 0.7, high: 0.95, fov: 42 },
  flat: { angle: -43, away: 13.4, up: 3.1, side: 0.8, high: 0.7, fov: 42 },
  tall: { angle: -38, away: 12.6, up: 3.9, side: 0, high: 0.6, fov: 39 },
};
/** So weit hinter dem Tor steht er, in Metern. Es rahmt ihn von hinten. */
const STAND = 30;
/** und so weit neben der Mitte, von -1 bis 1: zwischen dem weißen Strich und der türkisen Linie. */
const LANE = -0.27;
/** Beim Wechsel schießt der eine an der Kamera vorbei: Beschleunigung in m/s² und ab wo er nicht mehr zu sehen ist, in Metern. */
const AWAY = { thrust: 420, gone: 24 } as const;
/** Der andere rollt durch das Tor heran: von wo, in Metern, und wie schnell er ausrollt. */
const NEAR = { from: -44, rate: 7.5 } as const;
const STILL = new Vector3();

/** Auswahl des Gleiters: Er steht am Start der gewählten Strecke, dazu sein Name, was ihn ausmacht und vier Balken. */
export class HangarScreen implements Screen {
  readonly driving = false;
  /** Ohne Gegner kostet das Bild weniger als die Fahrt, nach ihm richtet sich die Qualität nicht. */
  readonly pace = 'off';
  private readonly game: Game;
  private readonly input: ShipInput = { ...NEUTRAL_INPUT };
  /** Schlägt nie an, aber der Gleiter fragt danach. */
  private readonly alarm = new EnergyAlarm();
  private readonly drive: Drive = { ...PARKED, alive: true };
  /** Wer im System weniger Bewegung wünscht: Kamera und Gleiter stehen still, gewechselt wird auf der Stelle. */
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  /** Der gerade genannte. Bis der alte aus dem Bild ist, steht dort noch der. */
  private named: Vehicle;
  /** Gebaut und mit allen Bildern bereit. */
  private readonly prepared = new Set<Vehicle>();
  /** Es kann losgehen, sobald der genannte da ist. */
  private wanted = false;
  /** Wie weit er vor seinem Platz ist, in Metern, und wie schnell er wegfliegt. */
  private along = 0;
  private speed = 0;
  private readonly start = new Vector3();
  private readonly ahead = new Vector3();
  private readonly right = new Vector3();
  private readonly eye = new Vector3();
  private readonly spot = new Vector3();

  constructor(game: Game) {
    this.game = game;
    this.named = game.vehicle;
  }

  enter(): void {
    const { hud, pads, vehicle, venue: { field, track }, stage } = this.game;
    this.named = vehicle;
    this.prepared.clear();
    this.prepared.add(vehicle);
    // Am Rechner stehen alle bereit, dann wechseln sie ohne Wartezeit. Am Handy ist mehr als einer zu viel für den Speicher
    if (!stage.phone) for (const v of VEHICLES) this.prepare(v);
    hud.pick(vehicle);
    pads.stand = 'hangar';
    pads.update();
    field.hide();
    const frame = track.frameAt(STAND);
    this.ahead.copy(frame.tangent);
    this.right.copy(frame.right);
    this.wanted = false;
    this.along = this.speed = 0;
    this.input.throttle = 0.4;
    this.park();
    void this.game.title.ready(); // im Cup führt Esc dorthin
  }

  leave(): void {
    const { audio, hud, race: { craft } } = this.game;
    craft.object.visible = false;
    audio.hush();
    audio.quiet('roll');
    hud.pick(null);
  }

  /** Hier ist kein Platz dafür. */
  notice(): void {}

  update(dt: number, { step, tap, enter, leave, back }: Presses): void {
    const { game } = this;
    const { audio, curtain } = game;
    const turn = step || (tap ?? 0);
    const go = enter || tap === 0;
    if ((leave || back) && !curtain.closing) curtain.close(() => (game.session.mode === 'cup' ? game.title.back() : game.show(game.choose)));
    else if (turn && !curtain.closing) this.turn(turn);
    else if (go) this.wanted = true;
    if (turn || go) {
      game.openSound();
      audio.play('pick');
    }
    this.move(Math.min(dt, 1 / 30)); // wer zum ersten Mal gezeichnet wird, hält kurz auf
    if (this.wanted && this.named === game.vehicle && !curtain.closing) curtain.close(() => this.confirm());
  }

  /** Mit diesem ins Rennen. */
  private confirm(): void {
    const { game } = this;
    if (game.session.mode === 'cup') game.session.open(game.vehicle.id);
    game.show(game.race);
    game.race.begin();
  }

  /** Nennt den nächsten oder vorigen Gleiter. */
  private turn(by: number): void {
    this.named = VEHICLES[(VEHICLES.indexOf(this.named) + by + VEHICLES.length) % VEHICLES.length]!;
    this.game.audio.quiet('roll');
    this.wanted = false; // hat es sich anders überlegt, während der vorige noch lud
    this.game.hud.pick(this.named);
    if (this.game.stage.phone) this.free();
    this.prepare(this.named);
  }

  /** Behält nur den, der zu sehen ist, und den genannten. */
  private free(): void {
    this.game.race.craft.keep(this.named);
    for (const v of this.prepared) if (v !== this.named && v !== this.game.vehicle) this.prepared.delete(v);
  }

  /** Will ihn noch jemand? Am Handy zählt nur der genannte, dort ist mehr als einer zu viel für den Speicher. */
  private wants(vehicle: Vehicle): boolean {
    return this.game.screen === this && (!this.game.stage.phone || vehicle === this.named);
  }

  private prepare(vehicle: Vehicle): void {
    if (this.prepared.has(vehicle)) return;
    this.game.race.craft.prepare(vehicle, () => this.wants(vehicle)).then((ready) => { if (ready) this.prepared.add(vehicle); }, () => {
      console.warn(`Gleiter fehlt: ${vehicle.name}`);
      if (this.named !== vehicle || this.game.screen !== this) return;
      // Ohne ihn bleibt es beim bisherigen
      this.named = this.game.vehicle;
      this.wanted = false;
      this.game.hud.pick(this.named);
    });
  }

  /** Der alte fliegt weg, der neue rollt heran. */
  private move(dt: number): void {
    const { game, named } = this;
    const stays = named === game.vehicle;
    if (stays && this.along < AWAY.gone) {
      this.speed = 0;
      this.along *= this.calm.matches ? 0 : Math.exp(-NEAR.rate * dt);
      return;
    }
    if (this.along < AWAY.gone && !this.calm.matches) {
      this.speed += AWAY.thrust * dt;
      this.along += this.speed * dt;
      return;
    }
    if (!this.prepared.has(named)) return;
    if (!stays) {
      game.board(named);
      saveGlider(named.id);
    }
    if (game.stage.phone) this.free();
    this.speed = 0;
    this.along = this.calm.matches ? 0 : NEAR.from;
    this.park();
    game.audio.perform('roll', `roll-${named.id}`);
  }

  /** Stellt ihn an seinen Platz. */
  private park(): void {
    const { venue: { sim, track }, race: { craft } } = this.game;
    sim.reset();
    sim.recover(track.wrap(STAND), LANE, 0, 0, sim.params.maxEnergy, 0);
    sim.events.length = 0;
    this.start.copy(sim.pos);
    craft.settle();
    craft.snap(sim);
  }

  draw(dt: number): void {
    const { game, input, drive, along } = this;
    const { audio, display: { chase, fx, sparks, streaks }, pads, race: { craft }, time, venue } = game;
    const still = this.calm.matches ? 0 : 1;
    const leaving = this.speed > 0;
    craft.update(venue, input, this.alarm, 0, 0, dt, time);
    craft.hover(still, time);
    craft.object.position.addScaledVector(this.ahead, along);
    craft.object.visible = along < AWAY.gone;
    craft.ground(venue);
    this.aim(still * time);
    streaks.update(chase.camera.position, STILL, 0, 0);
    sparks.update(time);
    venue.draw(chase.camera, dt, time, 0, -1);
    if (game.hudDue(dt)) {
      audio.drive(Object.assign(drive, { throttle: leaving ? 1 : input.throttle, speed: leaving ? 0.4 : 0 }));
      pads.update();
    }
    fx.render(PLAIN);
  }

  /** Die Kamera schwenkt langsam um ihn herum, das zeigt seine Form. */
  private aim(time: number): void {
    const { eye, spot, start, ahead, right, game: { stage, display: { chase } } } = this;
    const view = VIEW[stage.layout];
    const a = (view.angle + 9 * Math.sin(time * 0.24)) * Math.PI / 180;
    eye.copy(start).addScaledVector(ahead, Math.cos(a) * view.away).addScaledVector(right, Math.sin(a) * view.away);
    eye.y += view.up + 0.25 * Math.sin(time * 0.19);
    // Neben ihn, damit rechts unten Platz für die Balken bleibt
    spot.copy(start).addScaledVector(ahead, Math.sin(a) * view.side).addScaledVector(right, -Math.cos(a) * view.side);
    spot.y += view.high;
    chase.watch(eye, spot, view.fov);
  }
}
