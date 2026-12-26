import { Vector3 } from 'three';
import type { Game } from '../app/game';
import type { Screen } from '../app/screen';
import { PARKED, type Drive } from '../audio/soundscape';
import { EnergyAlarm } from '../game/alarm';
import { CUP, YOU } from '../game/cup';
import type { Presses } from '../game/input';
import type { Option } from '../game/panel';
import { honorPage, standingsPage } from '../game/table';
import { PLAIN } from '../render/pipeline';
import { NEUTRAL_INPUT, type ShipInput } from '../sim/ship-sim';

/** Ein Platz unter dem Bogen: Meter vor oder hinter der Marke, auf die die Kamera zielt, Spur (-1 bis 1, von der Kamera aus ist +1 links) und wann er losfährt, in Sekunden. */
interface Spot { ahead: number; lane: number; from: number }
/** Die Plätze stehen fest, egal wer der Spieler ist: der Erste vorn in der Mitte, der Zweite links, der Dritte rechts. Vorn steht, wer zuletzt kommt. */
const PODIUM: readonly Spot[] = [{ ahead: -2, lane: 0, from: 1.1 }, { ahead: -5.5, lane: 0.32, from: 0.65 }, { ahead: -8.5, lane: -0.34, from: 0.2 }];
/** Wer nicht unter die ersten drei kam, fährt allein vor. */
const ALONE: Spot = { ahead: -2, lane: 0.2, from: 0.2 };
/** So weit hinter dem Bogen hält der Sieger, von so weit her kommen sie, und so lange rollen sie aus. Meter und Sekunden. */
const STAND = 42;
const COMES = { from: 150, over: 1.9 } as const;
/** Der Bogen füllt sich von den Füßen bis zum Scheitel, dann steht das Ergebnis da. In Sekunden, `alone` für die Fahrt ohne die anderen. */
const LIGHT = { from: 1.2, over: 1.5, alone: 0.5 } as const;
/** Gold, Silber, Bronze. Bronze ist dunkler angegeben als auf dem Zeichen: Was so hell leuchtet, bleicht sonst zu Gelb aus. */
const GLOWS = ['#ffcf4a', '#b9cedd', '#9c4a30'] as const;
/** Ab dem vierten Platz leuchtet er wie alle Lichtbögen. Das Rot der Strecke sähe aus wie Bronze. */
const CYAN = '#1ab3c7';
/** Kamera vor den Gleitern: Meter voraus und hoch, dann wohin sie schaut, der Öffnungswinkel in Grad und wie hoch die Namen über den Gleitern stehen. */
interface View { away: number; up: number; back: number; high: number; fov: number; tag: number }
const VIEW: Record<'wide' | 'flat' | 'tall', View> = {
  wide: { away: 11.8, up: 2.5, back: 40, high: 14, fov: 62, tag: 3.4 },
  flat: { away: 11.8, up: 2.4, back: 40, high: 14, fov: 62, tag: 3.4 },
  tall: { away: 18, up: 3.6, back: 40, high: 27, fov: 58, tag: 4.4 },
};
/** Die Tabelle liegt über dem stehenden Bild. So oft wird es trotzdem erneuert, in Sekunden. */
const REFRESH = 1;
const STILL = new Vector3();
const UP = new Vector3(0, 1, 0);

const OFFERS: readonly Option[] = [{ id: 'done', text: 'Done' }, { id: 'again', text: 'New cup' }, { id: 'all', text: 'All standings' }];

/** Siegerehrung nach dem letzten Rennen: Die ersten drei gleiten unter den Lichtbogen, er leuchtet im Metall des Spielers. */
export class CeremonyScreen implements Screen {
  readonly driving = false;
  readonly pace = 'off';
  private readonly game: Game;
  private readonly input: ShipInput = { ...NEUTRAL_INPUT };
  /** Schlägt nie an, aber der Gleiter fragt danach. */
  private readonly alarm = new EnergyAlarm();
  private readonly drive: Drive = { ...PARKED, alive: true };
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  /** Wer wo steht, mit seinem Schild auf dem Bild. */
  private cast: { who: number; spot: Spot; plate: HTMLElement | null }[] = [];
  private age = 0;
  /** Ab dann steht das Ergebnis da. */
  private saysAt = 0;
  private said = false;
  /** Die Tabelle mit allen ist zu sehen. */
  private listing = false;
  private stillFor = 0;
  private readonly eye = new Vector3();
  private readonly spot = new Vector3();

  constructor(game: Game) {
    this.game = game;
  }

  get still(): boolean {
    return this.listing;
  }

  enter(): void {
    const { session: { table, mine }, venue: { field, sim }, race: { craft }, title } = this.game;
    const top = mine.place <= PODIUM.length;
    this.cast = top ? table.slice(0, PODIUM.length).map(({ who }, i) => ({ who, spot: PODIUM[i]!, plate: null })) : [{ who: YOU, spot: ALONE, plate: null }];
    this.saysAt = top ? LIGHT.from + LIGHT.over : LIGHT.alone + LIGHT.over;
    this.said = this.listing = false;
    this.age = this.calm.matches ? this.saysAt + COMES.over : 0;
    field.unhide();
    sim.reset();
    craft.settle();
    this.game.panel.show('honor');
    this.game.pads.stand = 'title';
    this.game.pads.update();
    void title.ready(); // dorthin geht es danach
  }

  leave(): void {
    const { audio, panel, venue: { environment, field }, race: { craft } } = this.game;
    environment.finale?.light(null);
    field.hide();
    craft.object.visible = false;
    audio.hush();
    panel.hide();
  }

  /** Hier ist kein Platz dafür. */
  notice(): void {}

  update(dt: number, pressed: Presses): void {
    const { audio, curtain, panel } = this.game;
    this.age += dt;
    if (curtain.closing) return;
    if (!this.said) {
      if ((pressed.any || pressed.leave || pressed.back) && this.age > 0.5) this.age = Math.max(this.age, this.saysAt + COMES.over);
      if (this.age >= this.saysAt) this.say();
      return;
    }
    const back = (pressed.leave || pressed.back) && panel.ready;
    const choice = back ? (this.listing ? 'back' : 'done') : panel.update(dt, pressed);
    if (!choice) return;
    audio.play('pick');
    if (choice === 'all') {
      this.listing = true;
      this.stillFor = REFRESH;
      panel.show('table', standingsPage(this.game.session), [{ id: 'back', text: 'Back' }]);
    } else if (choice === 'back') {
      this.listing = false;
      this.write(0);
    } else curtain.close(() => this.close(choice === 'again'));
  }

  /** Der Bogen ist voll: Jetzt steht da, was es geworden ist. */
  private say(): void {
    const { audio, session: { mine: { place } }, venue: { world } } = this.game;
    this.said = true;
    this.write(0.6);
    audio.play(place <= PODIUM.length ? 'best' : 'finish');
    audio.play(`crowd-${world.id}`, place <= PODIUM.length ? 1 : 0.5);
    if (place <= PODIUM.length) audio.perform('voice', `place-${place}`, 0.7);
  }

  private write(lock: number): void {
    const { panel, root, session } = this.game;
    panel.show('honor', honorPage(session), OFFERS, lock);
    const plates = root.querySelectorAll<HTMLElement>('#panel .tag');
    this.cast.forEach((c, i) => { c.plate = plates[i] ?? null; });
  }

  /** Der Cup ist vorbei. Zurück zu den Karten oder gleich in den nächsten, in derselben Klasse. */
  private close(again: boolean): void {
    const { game } = this;
    const { session } = game;
    if (again) {
      this.leave(); // räumt auf, solange es diese Strecke noch gibt
      game.travel(CUP.tracks[0]!); // zeichnet zum Aufwärmen, dafür braucht es das Ergebnis noch
    }
    session.choose('cup', session.cup?.level ?? session.level);
    session.close();
    if (again) game.show(game.hangar);
    else game.title.back();
  }

  draw(dt: number): void {
    if (this.listing) {
      if (dt > 0 && (this.stillFor -= dt) > 0) return;
      this.stillFor = REFRESH;
      dt = 0;
    }
    const { game, input, drive } = this;
    const { audio, display: { chase, fx, sparks, streaks }, pads, race: { craft }, session: { mine: { place } }, time, venue } = game;
    const { environment: { finale }, field, sim, track } = venue;
    if (!finale) return;
    const base = finale.at + STAND;
    field.clear();
    let speed = 0;
    for (const { who, spot } of this.cast) {
      const rest = 1 - Math.max(0, Math.min(1, (this.age - spot.from) / COMES.over));
      const s = track.wrap(base + spot.ahead - COMES.from * rest ** 3);
      const pace = rest ** 2;
      if (who !== YOU) {
        field.pose(who, s, spot.lane, 0.3 + 0.7 * pace, time);
        continue;
      }
      speed = pace;
      sim.recover(s, spot.lane, 0, 0, sim.params.maxEnergy, 0);
      craft.snap(sim);
      input.throttle = 0.35 + 0.65 * pace;
      craft.update(venue, input, this.alarm, 0, 0, dt, time);
      craft.hover(this.calm.matches ? 0 : 1, time);
    }
    const from = this.cast.length > 1 ? LIGHT.from : LIGHT.alone;
    finale.light(GLOWS[place - 1] ?? CYAN, (this.age - from) / LIGHT.over);

    const { away, up, back, high, fov } = VIEW[game.stage.layout];
    const sway = this.calm.matches ? 0 : time;
    this.at(base + away, 0.5 * Math.sin(sway * 0.21), up + 0.12 * Math.sin(sway * 0.17), this.eye);
    chase.watch(this.eye, this.at(base - back, 0, high, this.spot), fov);
    streaks.update(chase.camera.position, STILL, 0, 0);
    sparks.update(time);
    venue.draw(chase.camera, dt, time, 0, -1);
    field.show(chase.camera, time);
    if (this.said && !this.listing) this.plates();
    if (game.hudDue(dt)) {
      audio.drive(Object.assign(drive, { throttle: input.throttle, speed }));
      pads.update();
    }
    fx.render(PLAIN);
  }

  /** Ein Punkt über der Fahrbahn: Bogenlänge, Meter nach rechts und hoch. */
  private at(s: number, side: number, up: number, out: Vector3): Vector3 {
    const { track } = this.game.venue;
    const f = track.frameAt(track.wrap(s));
    return out.copy(f.pos).addScaledVector(f.right, side).addScaledVector(UP, up);
  }

  /** Die Namen schweben über ihren Gleitern. */
  private plates(): void {
    const { stage, display: { chase: { camera } }, venue: { track } } = this.game;
    const { at } = this.game.venue.environment.finale!;
    for (const { spot, plate } of this.cast) {
      if (!plate) continue;
      const s = at + STAND + spot.ahead;
      const p = this.at(s, (spot.lane * track.frameAt(track.wrap(s)).width) / 2, VIEW[stage.layout].tag, this.spot).project(camera);
      plate.style.transform = `translate(${((0.5 + p.x / 2) * stage.width).toFixed(1)}px, ${((0.5 - p.y / 2) * stage.height).toFixed(1)}px)`;
    }
  }
}
