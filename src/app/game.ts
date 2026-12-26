import type { Hud } from '../game/hud';
import type { InputReader, Presses } from '../game/input';
import { Panel } from '../game/panel';
import type { Mixer } from '../audio/mixer';
import type { Stage } from '../game/stage';
import type { TouchPads } from '../game/touch';
import type { Venue } from '../game/venue';
import { ChooseScreen } from '../screens/choose';
import { HangarScreen } from '../screens/hangar';
import { RaceScreen } from '../screens/race';
import { CeremonyScreen } from '../screens/ceremony';
import { StandingsScreen } from '../screens/standings';
import type { Craft } from '../screens/race/craft';
import { TitleScreen } from '../screens/title';
import { reloadTextures, texturesReady } from '../vehicles/shared/hull';
import { VEHICLES, type Vehicle } from '../vehicles';
import type { World } from '../worlds';
import type { Config } from './config';
import { Curtain } from './curtain';
import type { Display } from './display';
import { Recovery } from './recovery';
import { createReport } from './report';
import type { Screen } from './screen';
import { Session } from './session';
import { Tuning } from './tuning';
import type { Venues } from './venues';

/** Bei langsamer Leitung geht es nach so vielen ms auch ohne die Detailtexturen los. */
const LONGEST_WAIT = 2000;
/** Das HUD ist DOM. So viele Aktualisierungen je Sekunde reichen dem Auge und entlasten das Layout. */
const HUD_RATE = 30;

interface Parts {
  config: Config;
  vehicle: Vehicle;
  display: Display;
  venues: Venues;
  stage: Stage;
  reader: InputReader;
  pads: TouchPads;
  hud: Hud;
  audio: Mixer;
  craft: Craft;
}

/** Hält alles zusammen, was über einen Bildschirm hinaus lebt, und zeigt immer genau einen davon. */
export class Game {
  readonly config: Config;
  /** Spielart, Klasse und Cup. */
  readonly session: Session;
  /** Der Gleiter des Spielers. */
  vehicle: Vehicle;
  readonly display: Display;
  readonly venues: Venues;
  readonly stage: Stage;
  readonly reader: InputReader;
  readonly pads: TouchPads;
  readonly hud: Hud;
  readonly audio: Mixer;
  readonly tuning: Tuning;
  readonly curtain: Curtain;
  readonly choose: ChooseScreen;
  readonly hangar: HangarScreen;
  readonly race: RaceScreen;
  readonly title: TitleScreen;
  readonly standings: StandingsScreen;
  readonly ceremony: CeremonyScreen;
  /** Pause, Ergebnis, Zwischenstand und Siegerehrung. */
  readonly panel: Panel;
  /** Was gerade zu sehen ist. */
  screen: Screen;
  /** Eine neue Größe leert die Leinwand. Dann zeichnet auch, wer gerade stillsteht. */
  private blank = false;
  /** Seit dem Laden, in Sekunden. Steht still, wenn das Spiel stillsteht. */
  time = 0;
  /** Bis zur nächsten Aktualisierung der Anzeige. */
  private hudIn = 0;
  /** Das Element um Bühne, Anzeigen und Tasten. */
  readonly root: HTMLElement;
  private readonly recovery: Recovery;
  /** Die Bühne hat sich verändert, im nächsten Bild wird neu gelegt. */
  private shifted = false;

  constructor({ config, vehicle, display, venues, stage, reader, pads, hud, audio, craft }: Parts, root: HTMLElement) {
    this.config = config;
    this.session = new Session(config);
    this.vehicle = vehicle;
    this.display = display;
    this.venues = venues;
    this.stage = stage;
    this.reader = reader;
    this.pads = pads;
    this.hud = hud;
    this.audio = audio;
    this.root = root;
    this.curtain = new Curtain((on) => hud.fade(on));
    this.panel = new Panel(root, pads, () => audio.play('pick'));
    this.tuning = new Tuning({ config, display, stage, hud, draw: () => this.draw(0) });
    this.choose = new ChooseScreen(this);
    this.hangar = new HangarScreen(this);
    this.race = new RaceScreen(this, craft);
    this.title = new TitleScreen(this);
    this.standings = new StandingsScreen(this);
    this.ceremony = new CeremonyScreen(this);
    this.screen = this.race;
    const { domElement: canvas } = display.renderer;
    this.recovery = new Recovery(canvas, () => { venues.bake(); reloadTextures(); this.shifted = true; });
    window.addEventListener('resize', () => this.arrange());
    // Halb herum gedreht bleibt die Größe gleich, aber die Aussparung der Kamera wechselt die Seite
    screen.orientation?.addEventListener('change', () => { this.shifted = true; });
    // Handys melden Drehen und Adressleiste teils zu früh oder gar nicht. Dann merkt es dieser Beobachter, gezeichnet wird im nächsten Bild
    new ResizeObserver(() => { this.shifted ||= stage.stale; }).observe(canvas.parentElement!);
    // M zählt nicht als Wechsel zur Tastatur, sonst ordnete sich mit Gamepad mitten in der Fahrt alles zweimal neu
    window.addEventListener('keydown', (e) => { if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) this.toggleSound(); });
    this.soundButton.addEventListener('pointerup', () => this.toggleSound());
    this.showSound();
  }

  /** Die Strecke, die gerade zu sehen ist, mit allem, was dazugehört. */
  get venue(): Venue {
    return this.venues.current;
  }

  /** Misst, legt alles hin, wärmt die Grafikkarte auf und beginnt mit dem Startbildschirm oder gleich in der Aufstellung. */
  async start(): Promise<void> {
    const { config, tuning, audio, race, title } = this;
    await tuning.measure();
    this.arrange();
    race.restart();
    // Wessen Gleiter nicht rechtzeitig da ist, der fährt zuerst im Limelight und beim nächsten Rennen im eigenen
    const forms = config.rivals > 0 ? VEHICLES.map(({ form }) => form.load?.().catch(() => console.warn(`Gleiter fehlt: ${form.name}`))) : [];
    // Kommen sie später, holt sie erst gather() dazu, nicht mitten im Bild
    let late = false;
    const all = Promise.all([...forms, config.direct || title.ready()]).then(() => late || (this.venues.adopt(), texturesReady()));
    await Promise.race([all, new Promise((done) => setTimeout(done, LONGEST_WAIT))]);
    late = true;
    tuning.warmUp();
    if (!config.direct) {
      const { any } = this.poll();
      race.quit(title);
      if (any) title.press(); // schon beim Laden gedrückt
    }
    audio.visit(this.venue.world);
    audio.board(this.vehicle);
    audio.expect(config.rivals > 0 ? VEHICLES : []);
    audio.prepare();
    this.rush(config.skip, 1.5);
    if (config.blast !== null) this.detonate(config.blast);
    this.draw(0); // damit es fertig ist, wenn das Ladebild verschwindet
    this.hud.ready();
    this.run();
  }

  /** Der Spieler steigt um. Der Gleiter muss geladen sein, siehe Craft.prepare(). */
  board(vehicle: Vehicle): void {
    this.vehicle = vehicle;
    this.race.craft.wear(vehicle, this.stage.phone);
    this.venues.board(vehicle);
    this.hud.board(vehicle);
    this.audio.board(vehicle);
  }

  /** Zu einer anderen Strecke. Das dauert, darum nur hinter der Blende. */
  travel(to: World): void {
    const { audio, hud, stage, tuning, venues } = this;
    if (to === venues.current.world) return;
    // Zwei Welten zugleich sind für den Speicher eines Handys zu viel
    venues.enter(to, stage.phone);
    audio.visit(to);
    hud.chart(venues.current.track);
    tuning.compile();
  }

  /** Holt die Gleiter der Gegner dazu, sobald sie geladen sind. Das ruckelt kurz, also nur hinter der Blende aufrufen. */
  gather(): void {
    if (this.venues.adopt()) this.tuning.compile();
  }

  /** Wechselt den Bildschirm. Der alte bleibt, wie er ist, und kann wiederkommen. Sieht der neue ganz anders aus, gehört das hinter die Blende. */
  show(next: Screen): void {
    if (next === this.screen) return;
    this.poll(); // was eben noch gedrückt wurde, galt dem alten
    this.screen.leave();
    this.screen = next;
    this.venue.environment.enter();
    next.enter();
  }

  /** Rechnet ein Bild weiter, ohne es zu zeichnen. */
  advance(dt: number): void {
    if (!this.screen.still) this.time += dt;
    this.follow();
    if (this.curtain.update(dt)) return;
    const pressed = this.poll();
    this.follow(); // das Gamepad meldet sich erst beim Abfragen
    this.screen.update(dt, pressed);
  }

  /** Wird jetzt mit etwas anderem gesteuert, liegen Anzeigen und Tasten anders. */
  private follow(): void {
    const { reader, stage, pads } = this;
    if (reader.device === stage.device) return;
    stage.device = reader.device;
    pads.go = this.screen.driving; // wer mitten in der Fahrt zum Finger wechselt, behält das Gas
    this.arrange();
  }

  /** Was seit dem letzten Bild gedrückt wurde. Fährt der Autopilot, stört ihn kein Gamepad. */
  private poll(): Presses {
    return this.reader.poll(this.config.auto === 'none');
  }

  draw(dt: number): void {
    this.screen.draw(this.blank ? 0 : dt);
    this.blank = false;
  }

  /** Einmal je gezeichnetem Bild: Ist es Zeit, die Anzeige zu erneuern? */
  hudDue(dt: number): boolean {
    this.hudIn -= dt;
    if (this.hudIn > 0) return false;
    this.hudIn = 1 / HUD_RATE;
    return true;
  }

  /** Die Anzeige soll schon im nächsten Bild stimmen. */
  refreshHud(): void {
    this.hudIn = 0;
  }

  /** Neue Größe, gedreht oder andere Eingabe: Bühne messen, Anzeigen neu legen, Leinwand anpassen. */
  arrange(): void {
    const { stage, hud, pads, panel } = this;
    stage.measure();
    hud.layout();
    pads.layout(`${stage.device} ${stage.layout} ${stage.width}`);
    panel.layout(stage.device);
    this.tuning.resize();
    this.blank = true;
    this.refreshHud();
  }

  /** Gamepad und Autopilot lösen keine Eingabe aus, auf die der Lautsprecher hört. Am Touchscreen öffnet ihn das Loslassen. */
  openSound(): void {
    if (this.stage.device !== 'touch') this.audio.open();
  }

  private toggleSound(): void {
    this.audio.toggle();
    this.showSound();
    this.refreshHud(); // was sich im Stillen geändert hat
    this.screen.notice(this.audio.muted ? 'Sound off' : 'Sound on');
  }

  private showSound(): void {
    this.root.dataset.muted = String(this.audio.muted);
    this.soundButton.ariaPressed = String(!this.audio.muted);
  }

  private get soundButton(): HTMLElement {
    return this.root.querySelector<HTMLElement>('.sound')!;
  }

  /** Spult vor und zeichnet nur die letzten Sekunden, damit alles eingeschwungen ist. */
  private rush(seconds: number, shown: number): void {
    for (let t = 0; t < seconds; t += 1 / 60) {
      this.advance(1 / 60);
      if (t > seconds - shown) this.draw(1 / 60);
    }
  }

  /** Lässt den eigenen Gleiter explodieren und zeigt ihn so viele Sekunden danach. */
  private detonate(seconds: number): void {
    const { sim } = this.venue;
    sim.energy = 0;
    sim['lose']('energy');
    for (let t = 0; t < seconds; t += 1 / 120) {
      this.advance(1 / 120);
      this.draw(1 / 120);
    }
  }

  /** Ab hier läuft das Spiel mit dem Bildschirm mit. */
  private run(): void {
    const { config, display: { renderer }, stage, tuning, tuning: { period } } = this;
    const report = config.info ? createReport(renderer, stage) : null;
    /** Handys mit 120 Hz zeichnen jedes zweite Bild: 60 sind flüssig, das doppelte macht sie nur heiß und dann langsam. */
    const halved = period < 9.5 ? period * 1.5 : 0;
    let last = performance.now();
    renderer.setAnimationLoop((now) => {
      if (this.recovery.lost) {
        last = now;
        return;
      }
      // Nach der Uhr, nicht abwechselnd: Dauerte ein Bild schon zwei Takte, fiele sonst noch eines aus
      if (stage.phone && now - last < halved) return;
      const ms = now - last;
      const dt = Math.min(0.1, Math.max(0, ms / 1000));
      last = now;
      if (this.shifted) {
        this.shifted = false;
        this.arrange();
      }
      if (config.freeze) {
        this.draw(0);
        return;
      }
      const { pace } = this.screen;
      if (pace !== 'off' && tuning.watch(ms, dt, pace === 'idle')) last = performance.now();
      report?.(ms);
      this.advance(dt);
      this.draw(dt);
    });
  }
}
