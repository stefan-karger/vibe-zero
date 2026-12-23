import { Group, Matrix4, NoToneMapping, type Object3D, Quaternion, Scene, Vector3, WebGLRenderer } from 'three';
import './style.css';
import { EnergyAlarm } from './game/alarm';
import { formatTime, Hud, type HudState } from './game/hud';
import { InputReader } from './game/input';
import { CHOICES, DRIVERS, type Choice } from './game/drivers';
import { Stage } from './game/stage';
import { TouchPads } from './game/touch';
import { Music, NEON_VELOCITY } from './game/music';
import { Stock } from './game/sounds';
import { Soundscape, type Drive } from './game/soundscape';
import { Speaker } from './game/speaker';
import { Venue } from './game/venue';
import { ChaseCamera, type CameraTarget } from './render/chase-camera';
import type { ShipVisualState } from './render/contracts';
import { Sparks, SpeedStreaks } from './render/effects';
import { BLAST } from './render/explosion';
import { chooseHdr, Pipeline } from './render/pipeline';
import { fits, fullRatio, lastLevel, measureRefresh, pickLevel, QualityGovernor } from './render/quality';
import { MIRROR_COLUMNS, RearView } from './render/rear-view';
import { createShipFleet, createShipModel, shipTexturesReady } from './render/ship-model';
import { shared } from './render/shading';
import { Driver } from './sim/driver';
import { FIXED_DT, NEUTRAL_INPUT, type ShipInput, type ShipSim } from './sim/ship-sim';
import { isTube } from './track/track';
import { WORLDS, type World } from './worlds';

const query = new URLSearchParams(location.search);
/** Zuletzt gewählte Strecke. */
const TRACK_KEY = 'vibe-zero.track.v1';
function loadTrack(): string | null {
  try {
    return localStorage.getItem(TRACK_KEY);
  } catch {
    return null;
  }
}
const named = WORLDS.find((w) => w.id === query.get('track'));
/** ?track=mirage legt die Strecke fest und lässt die Auswahl weg, ebenso der Autopilot. */
const direct = named !== undefined || query.has('auto');
let world: World = named ?? (direct ? undefined : WORLDS.find((w) => w.id === loadTrack())) ?? WORLDS[0]!;
/** Bis 0.3.0 hieß das Spiel anders. Wer damals gefahren ist, behält seine Bestzeit. */
const OLD_KEY = 'keelburn.best.saltglass-barrage.v1';
/** Gesperrter Speicher (eingebettete Seite, strenger Datenschutz) wirft Fehler. Dann gilt die Bestzeit nur für diesen Besuch. */
function loadBest(of: World): number {
  try {
    return Number(localStorage.getItem(of.bestKey) ?? (of === WORLDS[0] ? localStorage.getItem(OLD_KEY) : null)) || 0;
  } catch {
    return 0;
  }
}
/** Zuletzt gewählte Klasse oder freie Fahrt. */
const CHOICE_KEY = 'vibe-zero.choice.v1';
function loadChoice(): Choice {
  try {
    const kept = localStorage.getItem(CHOICE_KEY) as Choice;
    return CHOICES.includes(kept) ? kept : 'medium';
  } catch {
    return 'medium';
  }
}

function saveBest(seconds: number): void {
  try {
    localStorage.setItem(world.bestKey, String(seconds));
  } catch { /* siehe loadBest */ }
}

const game = document.querySelector<HTMLElement>('#game')!;
const pads = new TouchPads(game);
const stageBox = document.querySelector<HTMLElement>('#stage')!;
const reader = new InputReader(pads, stageBox);
const stage = new Stage(game, stageBox, reader.device);
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const renderer = createRenderer();
function createRenderer(): WebGLRenderer {
  try {
    return new WebGLRenderer({ canvas, powerPreference: 'high-performance', antialias: false, alpha: false, depth: false, stencil: false });
  } catch (problem) {
    apologize();
    throw problem;
  }
}
/** Ohne Grafik bliebe die Seite sonst schwarz. */
function apologize(): void {
  const sorry = document.querySelector('.sorry') ?? document.body.appendChild(document.createElement('p'));
  sorry.className = 'sorry';
  sorry.textContent = 'This browser cannot show 3D graphics right now. It usually helps to restart or update it, or to turn on hardware acceleration in its settings.';
}
// Tonemapping und Farbraum macht der letzte Durchgang der Pipeline
renderer.toneMapping = NoToneMapping;
renderer.autoClear = false;
// Die Prüfung wartet auf jeden Shader einzeln
renderer.debug.checkShaderErrors = import.meta.env.DEV;

const scene = new Scene();
const ship = createShipModel();
const shipRoot = new Group();
shipRoot.add(ship.object);
scene.add(shipRoot);
const streaks = new SpeedStreaks();
const sparks = new Sparks();
scene.add(streaks.object, sparks.object);

chooseHdr(renderer, import.meta.env.DEV ? query.get('hdr') : null);
const chase = new ChaseCamera();
const fx = new Pipeline(renderer, scene, chase.camera);
fx.corners = 1;
const rear = new RearView();

/** ?auto fährt vor, wie es geht. ?auto=calm folgt nur der Mitte und fährt in jeder Version gleich, das ist die Messfahrt. */
const auto = !query.has('auto') ? 'none' : query.get('auto') === 'calm' ? 'calm' : 'race';
const input: ShipInput = { ...NEUTRAL_INPUT };

// Gegner. ?rivals=7 ändert ihre Zahl, ?rivals=0 heißt freie Fahrt. Mit Autopilot nur auf Wunsch, für Bilder und Messungen
const rivalCount = Math.min(40, Math.max(0, Number(query.get('rivals') ?? (auto === 'none' ? DRIVERS.length : 0)) || 0));
const fleet = createShipFleet(Math.max(1, rivalCount));
scene.add(fleet.object);
// Tagesform und Fehler der Gegner sind Zufall. Mit Autopilot immer derselbe, sonst wäre keine Messung wiederholbar
const SEED = 7;
let seed = SEED;
const dice = auto === 'none' ? Math.random : () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** Aufgebaute Strecken. Am Rechner bleiben während der Auswahl alle stehen, die schon zu sehen waren, dann wechseln sie ohne Wartezeit. */
const venues = new Map<World, Venue>();
let venue = open(world);
/** Was zur Strecke gehört. Beim Wechsel zeigen alle Namen auf die neue, siehe enter(). */
let { environment, trackVisual, lights, wreck, sim, pilot, field, race, me, cruise, cruiseEyes } = venue;
let { blast } = wreck;
/** Im Spiegel nicht zu sehen: der eigene Gleiter und was nur um die Kamera herum schwebt. */
let notInMirror = [shipRoot, streaks.object, sparks.object, blast.object];

/** Holt eine Strecke in die Szene, beim ersten Mal wird sie gebaut. */
function open(to: World): Venue {
  let v = venues.get(to);
  if (!v) {
    v = new Venue(to, { renderer, fleet, rivals: rivalCount, dice, auto });
    v.sim.bestLap = loadBest(to);
    v.field.onBang = bang;
    venues.set(to, v);
  }
  scene.add(v.object);
  v.environment.enter();
  return v;
}

/** Gibt alle Strecken frei, die gerade nicht zu sehen sind. */
function letGo(): void {
  for (const [w, v] of venues) {
    if (v.object.parent) continue;
    v.dispose();
    venues.delete(w);
  }
}

/** Wechselt die Strecke. Das dauert beim ersten Mal über eine Sekunde, darum nur hinter der Abblende. */
function enter(to: World): void {
  scene.remove(venue.object);
  // Zwei Welten zugleich sind für den Speicher eines Handys zu viel
  if (stage.phone) letGo();
  world = to;
  venue = open(to);
  ({ environment, trackVisual, lights, wreck, sim, pilot, field, race, me, cruise, cruiseEyes } = venue);
  ({ blast } = wreck);
  notInMirror = [shipRoot, streaks.object, sparks.object, blast.object];
  hudState.me = me;
  bestBefore = sim.bestLap;
  hud.chart(venue.track);
}

/** Freie Fahrt oder eine der drei Klassen, gewählt mit links und rechts in der Aufstellung und im Ziel. ?class=hard legt sie fest. */
const wanted = query.get('class') as Choice;
let choice: Choice = rivalCount === 0 ? 'solo' : CHOICES.includes(wanted) ? wanted : pilot ? 'medium' : loadChoice();
let mode: 'solo' | 'race' = choice === 'solo' ? 'solo' : 'race';
/** Gilt ab dem nächsten Start. */
let nextChoice: Choice = choice;
/** So viele Startlampen brennen schon, und seit wann die letzte. */
let lamps = 0;
let litAt = -1;
/** Steht noch in der Aufstellung und wartet auf Gas. */
let waiting = true;
/** Seit der Auswahl war das Gas schon einmal los. Sonst begänne das Rennen mit demselben Tastendruck. */
let released = true;
/** Die Auswahl der Strecke ist zu sehen. */
let choosing = false;
/** Strecke, die in der Auswahl gerade genannt wird. Bis die Blende zu ist, steht dahinter noch die alte. */
let shown = world;
/** Was geschieht, sobald die Blende zu ist, und wie lange das noch dauert. */
let dark: (() => void) | null = null;
let darkIn = 0;

// Darstellung zwischen zwei Physik-Ticks
const prevPos = new Vector3();
const prevQuat = new Quaternion();
const currQuat = new Quaternion();
const drawQuat = new Quaternion();
const basis = new Matrix4();
const right = new Vector3();
const back = new Vector3();
const target: CameraTarget = {
  pos: new Vector3(), forward: new Vector3(), normal: new Vector3(), vel: sim.vel, speed: 0, boost: 0, airborne: false,
};
// Nur Darstellung: ?brems=1 zeigt Bremslicht und Klappen, die Simulation merkt davon nichts
const shownBrake = Math.min(1, Math.max(0, Number(query.get('brems')) || 0));
/** Nur in der Entwicklung, zum Prüfen der Warnung: ?energie=18 hält den Vorrat bei 18 Prozent, &takt=1 den Puls auf dem Gipfel, &takt=0 im Tal. */
const heldEnergy = import.meta.env.DEV ? Number(query.get('energie')) || 0 : 0;
const heldPulse = import.meta.env.DEV ? query.get('takt') : null;
const visual: ShipVisualState = { throttle: 0, boost: 0, brake: 0, steer: 0, lean: 0, speed: 0, airborne: false };

const alarm = new EnergyAlarm();
// Entpackt belegt die Musik 55 MB, am Handy mit weniger Höhen 37
const speaker = new Speaker(stage.phone ? 32_000 : undefined);
const stock = new Stock(stage.phone ? 32_000 : 48_000);
const music = new Music(NEON_VELOCITY, speaker);
/** Geräusche gibt es, sobald der Browser Ton erlaubt. */
let sounds: Soundscape | null = null;
speaker.listen((context) => {
  if (!sounds) {
    sounds = new Soundscape(context, context.destination, stock, () => speaker.live);
    // Am Touchscreen startet der Finger beim Aufsetzen, der Ton öffnet erst beim Loslassen. Die erste Lampe kommt dann nach
    if (lamps === 1 && time - litAt < 0.4) sounds.play('lamp');
  }
  void stock.fill();
});
/** Gamepad und Autopilot lösen keine Eingabe aus, auf die der Lautsprecher hört. Am Touchscreen öffnet ihn das Loslassen. */
const openSound = (): void => { if (stage.device !== 'touch') speaker.free(); };
const soundButton = game.querySelector<HTMLElement>('.sound')!;
function showSound(): void {
  game.dataset.muted = String(speaker.muted);
  soundButton.ariaPressed = String(!speaker.muted);
}
function toggleSound(): void {
  speaker.toggle();
  showSound();
  hudIn = 0; // was sich im Stillen geändert hat, soll gleich stimmen
  // Im Stand steht es in der Tastenhilfe, am Touchscreen zeigt es das Symbol
  if (!hudState.showHelp && stage.device !== 'touch') say(speaker.muted ? 'Sound off' : 'Sound on', 1.2);
}
// M zählt nicht als Wechsel zur Tastatur, sonst ordnete sich mit Gamepad mitten in der Fahrt alles zweimal neu
window.addEventListener('keydown', (e) => { if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) toggleSound(); });
soundButton.addEventListener('pointerup', toggleSound);
showSound();
let accumulator = 0;
let time = 0;
let boostGlow = 0;
let flash = 0;
let message = '';
let detail = '';
let record = false;
let messageLeft = 0;
let lostFor = 0;
let wrongWayFor = 0;
/** Schon einmal losgefahren, die Tasten sind bekannt. */
let driven = false;
/** Schnellste Runde seit dem letzten Start. */
let fastest = 0;
/** So lange steht der Gleiter schon, nach ein paar Sekunden erscheint die Tastenhilfe wieder. */
let idleFor = 0;
let roll = 0;
let pitch = 0;

/** Vom Unglück bis zur Abblende und zum Neustart, in Sekunden. Nach einem Sturz geht es schneller weiter als nach dem Aus. */
const AFTER = { fall: { fade: 1.05, restart: 1.5 }, energy: { fade: 1.35, restart: 1.85 } } as const;
let doom: keyof typeof AFTER = 'fall';

function explode(): void {
  target.vel = wreck.vel;
  chase.bump(1);
  wreck.start(sim);
  sounds?.play('blast');
}

/** Nach der Explosion hängt die Kamera wieder am Gleiter. */
function mend(): void {
  blast.stop();
  target.vel = sim.vel;
  shipRoot.visible = true;
}

function shipQuaternion(out: Quaternion): Quaternion {
  right.crossVectors(sim.forward, sim.normal);
  back.copy(sim.forward).negate();
  return out.setFromRotationMatrix(basis.makeBasis(right, sim.normal, back));
}

function say(text: string, seconds: number, more = '', best = false): void {
  message = text;
  detail = more;
  record = best;
  messageLeft = seconds;
}

/** Nach einem Sturz im Rennen geht es hinter der Lücke weiter, siehe Race. */
function rejoin(): void {
  lostFor = 0;
  if (!me.finish) say('', 0);
  mend();
  view();
  hud.fade(false);
}

/** Setzt Kamera und Zwischenstände ohne Übergang auf den Gleiter. */
function view(): void {
  prevPos.copy(sim.pos);
  shipQuaternion(prevQuat);
  currQuat.copy(prevQuat);
  target.pos.copy(sim.pos);
  target.forward.copy(sim.forward);
  target.normal.copy(sim.normal);
  chase.snap(target);
  rear.due = true;
}

/**
 * Zurück an den Start. `fresh` lost Tagesform und Startplätze neu aus. Mit `rolling` geht es am Touchscreen gleich weiter:
 * Dort gibt es kein Gas zum Festhalten, sonst wartet „Start“.
 */
function restart(fresh = true, rolling = false): void {
  pads.go &&= rolling;
  choice = nextChoice;
  mode = choice === 'solo' ? 'solo' : 'race';
  waiting = true;
  if (fresh) {
    seed = SEED;
    field.draw();
  }
  race.lineUp(field.grid);
  field.reset(choice === 'solo' ? 'medium' : choice);
  cruise.reset();
  cruiseEyes.reset();
  if (pilot instanceof Driver) pilot.reset();
  // Freie Fahrt beginnt am festen Startpunkt, das Feld steht dann nicht da
  if (mode === 'solo') sim.reset();
  if (mode === 'solo') field.hide();
  else field.unhide();
  Object.assign(input, NEUTRAL_INPUT);
  accumulator = fastest = lamps = 0;
  lostFor = boostGlow = flash = wrongWayFor = roll = pitch = 0;
  say('', 0);
  alarm.reset();
  mend();
  view();
  hud.fade(false);
}

const hud = new Hud(game, stage, venue.track);
/** Bestzeit vor der letzten Zieldurchfahrt, für den Abstand in der Meldung. */
let bestBefore = sim.bestLap;

function tick(): void {
  const wasDone = me.finish > 0;
  prevPos.copy(sim.pos);
  prevQuat.copy(currQuat);
  if (me.finish) {
    cruiseEyes.step(FIXED_DT);
    cruise.read(input);
  }
  else if (pilot) pilot.read(input);
  if (mode === 'race') {
    // Bis Grün steht alles still, nur die Triebwerke laufen hoch
    if (race.phase === 'green') {
      sim.step(input);
      field.step(race);
    }
    race.step(FIXED_DT);
    if (race.lamps > lamps) {
      lamps = race.lamps;
      litAt = time;
      sounds?.play(race.phase === 'green' ? 'go' : 'lamp');
      if (race.phase === 'green') say('Go', 0.9);
    }
  } else if (!waiting) sim.step(input);
  input.boost = false;
  shipQuaternion(currQuat);
  for (const e of sim.events) {
    switch (e.type) {
      case 'wall':
        chase.bump(Math.min(0.9, e.impact / 60));
        sounds?.play('wall', 0.3 + e.impact / 50, e.side * 0.5, 1.1 - Math.min(0.25, e.impact / 200));
        flash = Math.min(0.5, flash + e.impact / 110);
        break;
      case 'hit':
        chase.bump(Math.min(0.6, e.impact / 55));
        sounds?.play('hit', 0.35 + e.impact / 40, e.side * 0.6);
        flash = Math.min(0.4, flash + e.impact / 220);
        roll += e.side * Math.min(0.35, e.impact / 90);
        break;
      case 'boost':
        chase.kick(1);
        sounds?.play('boost');
        break;
      case 'dash':
        chase.kick(0.8);
        sounds?.play('dash');
        break;
      case 'land':
        chase.bump(Math.min(0.6, e.impact / 130));
        sounds?.play('land', 0.35 + e.impact / 90);
        break;
      case 'lap': {
        const best = e.time <= sim.bestLap;
        if (!wasDone) fastest = fastest ? Math.min(fastest, e.time) : e.time;
        const gap = bestBefore > 0 ? `\u2003${e.time < bestBefore ? '\u2212' : '+'}${Math.abs(e.time - bestBefore).toFixed(3)}` : '';
        const last = mode === 'race' && sim.lap === race.laps;
        const over = mode === 'race' && sim.lap > race.laps;
        if (!wasDone) sounds?.play(over ? 'finish' : best || last ? 'best' : 'lap');
        if (over) say('', 0); // im Ziel spricht das Ergebnis
        else say(best ? 'Best lap' : last ? 'Final lap' : `Lap ${sim.lap - 1}`, 2.5, formatTime(e.time) + gap, best);
        bestBefore = sim.bestLap;
        if (!pilot && best) saveBest(e.time);
        break;
      }
      case 'lost':
        if (!me.finish) say(e.reason === 'fall' ? 'Off the track' : mode === 'race' ? 'Eliminated' : 'Out of energy', e.reason === 'fall' ? 1.6 : 2, mode === 'race' && e.reason === 'energy' ? 'Out of energy' : '');
        lostFor = 1e-6;
        doom = e.reason;
        explode();
        break;
    }
  }
  sim.events.length = 0;
}

const drive: Drive = { alive: true, speed: 0, throttle: 0, boost: 0, airborne: false, draft: 0, scraping: false, recharging: false, rival: 0, side: 0, doppler: 1 };
const toward = new Vector3();
/** Sucht den Gegner, der am lautesten zu hören ist: den nächsten. Beim Vorbeiziehen fällt seine Tonhöhe. */
function listen(): void {
  let near = Infinity;
  drive.rival = 0;
  if (mode !== 'race') return;
  for (const other of field.ships) {
    const d = other.pos.distanceToSquared(target.pos);
    if (other.lost || d >= near) continue;
    near = d;
    toward.copy(other.pos);
    drive.doppler = other.vel.length();
    right.copy(other.vel);
  }
  if (near > 120 ** 2) return;
  toward.sub(target.pos).normalize();
  const closing = -toward.dot(right.sub(target.vel));
  drive.doppler = Math.max(0.6, Math.min(1.5, (0.75 + drive.doppler / 900) * (1 + closing / 260)));
  drive.side = Math.max(-0.8, Math.min(0.8, toward.dot(right.crossVectors(chase.fwd, chase.up))));
  drive.rival = (race.phase === 'green' ? 1 : 0.4) / (1 + near / 14 ** 2);
}
function bang(other: ShipSim): void {
  if (choosing) return;
  toward.subVectors(other.pos, target.pos);
  const far = toward.length();
  sounds?.play('blast', 0.9 / (1 + (far / 55) ** 2), toward.dot(right.crossVectors(chase.fwd, chase.up)) / Math.max(far, 12), 1.15);
}

const look = { blur: 0, flash: 0, rush: 0 };
let hudIn = 0;
const hudState: HudState = {
  kmh: 0, energy: 0, maxEnergy: sim.params.maxEnergy, boosting: false, draft: false, boostReady: true, recharging: false, lap: 1,
  lapTime: 0, lastLap: 0, bestLap: 0, wrongWay: false, message: '', detail: '', record: false, showHelp: false, x: 0, z: 0,
  alarm: 0, pulse: 0, race: null, me, fastest: 0, choice: null, level: choice,
};
const sparkAt = new Vector3();
/** Zeit bis zum nächsten Stoß Funken. */
let sparkIn = 0;
/** Die beiden großen Düsen, sie wechseln sich ab. */
let jet = 0;
const jets = ship.nozzles.slice(0, 2);

/** Funken und ein Ruck, wo sich seit dem letzten Bild zwei Gleiter berührt haben. */
function clashes(): void {
  const { contacts } = race;
  for (let i = 0; i < contacts.touched; i++) {
    const { a, b, impact, side } = contacts.touches[i]!;
    field.jolt(a.id, side, impact);
    field.jolt(b.id, -side, impact);
    sparkAt.addVectors(a.sim.pos, b.sim.pos).multiplyScalar(0.5);
    if (sparkAt.distanceToSquared(target.pos) > 400 ** 2) continue;
    sparks.clash(sparkAt, a.sim.vel, a.sim.normal, impact);
  }
  contacts.touched = 0;
}

/** Blendet ab, tut im Dunkeln etwas und blendet wieder auf. */
function behindCurtain(work: () => void): void {
  dark = work;
  darkIn = 0.28;
  hud.fade(true);
}

/** Öffnet die Auswahl der Strecke: Blick von außen, die Gegner fahren über die ganze Strecke verteilt. */
function openChoice(): void {
  restart();
  hudIn = 0;
  draw(0); // räumt die Anzeigen auf, bevor sie verschwinden
  sounds?.hush();
  choosing = true;
  shown = world;
  hud.choose(world);
  parade();
}

function parade(): void {
  accumulator = 0;
  field.unhide();
  if (rivalCount > 0) field.parade(race, world.view.at);
  shipRoot.visible = false;
}

/** Zurück an den Start der gewählten Strecke. */
function closeChoice(): void {
  choosing = released = false;
  hud.choose(null);
  letGo();
  restart();
}

/** Auswahl der Strecke, ein Bild lang: blättern, bestätigen, die Gegner fahren weiter. */
function select(dt: number): void {
  const tap = reader.takeTap();
  const step = reader.takePick() || (tap ?? 0);
  const go = reader.takeEnter() || tap === 0;
  reader.takeReset();
  reader.takeLeave(true);
  reader.takeChoice();
  if (step) {
    shown = WORLDS[(WORLDS.indexOf(shown) + step + WORLDS.length) % WORLDS.length]!;
    try { localStorage.setItem(TRACK_KEY, shown.id); } catch { /* ohne Speicher gilt sie bis zum Neuladen */ }
    hud.choose(shown);
    if (shown === world) {
      dark = null;
      hud.fade(false);
    } else {
      behindCurtain(() => {
        enter(shown);
        parade();
        compile();
      });
    }
  } else if (go) {
    const before = dark;
    if (!before) behindCurtain(closeChoice);
    else dark = () => { before(); closeChoice(); };
  }
  if (step || go) {
    openSound();
    sounds?.play('pick');
  }
  pads.stand = 'pick';
  if (rivalCount === 0) return;
  for (accumulator += dt; accumulator >= FIXED_DT; accumulator -= FIXED_DT) {
    field.step(race);
    race.step(FIXED_DT);
    race.contacts.touched = 0;
  }
}

const eye = new Vector3();
const spot = new Vector3();
/** Bild der Auswahl. Die Kamera schwebt fast auf der Stelle, das hält das Bild lebendig. */
function survey(dt: number): void {
  const { from, at, fov } = world.view;
  eye.set(from[0] + 14 * Math.sin(time * 0.21), from[1] + 4 * Math.sin(time * 0.17), from[2] + 14 * Math.cos(time * 0.13));
  chase.watch(eye, spot.set(...at), fov);
  streaks.update(chase.camera.position, still, 0, 0);
  sparks.update(time);
  environment.light(sim.local, dt);
  environment.update(chase.camera, dt, time);
  trackVisual.update(chase.camera);
  lights.update(0, 99);
  shared.uTime.value = time;
  field.place(race, accumulator / FIXED_DT, dt, 1);
  field.show(chase.camera, time);
  hudIn -= dt;
  if (hudIn <= 0) {
    hudIn = 1 / 30;
    drive.alive = drive.scraping = drive.recharging = false;
    drive.rival = 0;
    sounds?.drive(drive);
    pads.update();
  }
  look.blur = look.rush = look.flash = 0;
  fx.render(look);
}
const still = new Vector3();

function draw(dt: number): void {
  if (choosing) {
    survey(dt);
    return;
  }
  const alpha = accumulator / FIXED_DT;
  target.pos.lerpVectors(prevPos, sim.pos, alpha);
  drawQuat.slerpQuaternions(prevQuat, currQuat, alpha);
  target.forward.set(0, 0, -1).applyQuaternion(drawQuat);
  target.normal.set(0, 1, 0).applyQuaternion(drawQuat);
  if (blast.active) {
    wreck.update(dt);
    target.pos.copy(wreck.pos);
    target.normal.copy(wreck.up);
    target.forward.copy(wreck.ahead);
    shipRoot.visible = blast.age < BLAST.gone;
  }
  const speed = target.vel.length() / sim.params.maxSpeed;
  const boosting = sim.boosting && !blast.active;
  boostGlow += ((boosting ? 1 : 0) - boostGlow) * (1 - Math.exp(-(boosting ? 14 : 3) * dt));
  target.speed = speed;
  target.boost = boostGlow;
  target.airborne = !sim.grounded;
  target.round = sim.grounded && isTube(sim.local.frame);

  const ease = 1 - Math.exp(-9 * dt);
  const bank = -(sim.steer * 0.3 * Math.min(1, speed * 1.4) + sim.lean * 0.34);
  roll += (bank - roll) * ease;
  const nose = !sim.grounded ? Math.atan2(sim.vel.dot(sim.normal), sim.speed + 20) * 0.8 + input.brake * 0.12 : input.brake * -0.05 + boostGlow * 0.03;
  pitch += (nose - pitch) * ease;
  // Beim Rollen anheben, damit die Außenkante nicht in die Fahrbahn taucht
  // Bis der Blitz ihn überdeckt, bleibt er am Unfallort, auch wenn die Kamera schon zurückweicht
  shipRoot.position.copy(blast.active ? blast.object.position : target.pos).addScaledVector(target.normal, Math.abs(Math.sin(roll)) * 1.5);
  shipRoot.quaternion.copy(drawQuat);
  shipRoot.rotateY(-sim.steer * sim.drift * 0.22);
  shipRoot.rotateX(pitch);
  shipRoot.rotateZ(roll);

  visual.throttle = input.throttle;
  visual.brake = Math.max(input.brake, shownBrake);
  visual.boost = boostGlow;
  visual.steer = sim.steer;
  visual.lean = sim.lean;
  visual.speed = speed;
  visual.airborne = !sim.grounded;
  visual.alarm = alarm.level;
  visual.pulse = alarm.pulse;
  ship.update(visual, dt, time);

  // Funken an der Bande und beim Boost aus den großen Düsen, gleich viele je Sekunde bei jeder Bildrate
  sparks.update(time);
  const scraping = !blast.active && sim.grounded && sim.sinceWall < 0.05 && sim.speed > 40;
  sparkIn = scraping || boosting ? sparkIn - dt : 0;
  if (sparkIn < 0) {
    sparkIn = Math.max(0, sparkIn + 1 / 90);
    if (scraping) {
      right.crossVectors(sim.forward, sim.normal);
      sparkAt.copy(target.pos).addScaledVector(right, Math.sign(sim.local.u) * 2.3).addScaledVector(sim.normal, -0.6);
      sparks.emit(sparkAt, sim.vel, sim.normal, 0.74, 38);
    }
    if (boosting) sparks.emit(sparkAt.copy(jets[jet ^= 1]!).applyQuaternion(shipRoot.quaternion).add(shipRoot.position), sim.vel, sim.normal, 0.92, 26);
  }

  if (mode === 'race') clashes();

  chase.update(target, dt, time);
  // Im Windschatten zieht die Luft sichtbar dichter vorbei
  const draft = blast.active ? 0 : sim.draft;
  streaks.update(chase.camera.position, target.vel, speed + draft * 0.35, Math.max(boostGlow, draft * 0.7));
  environment.light(sim.local, dt);
  environment.update(chase.camera, dt, time);
  trackVisual.update(chase.camera);
  if (mode === 'race') field.place(race, alpha, dt, race.phase === 'lights' ? 0.55 + 0.45 * Math.sin(time * 9) ** 2 : 0.2);
  lights.update(mode === 'race' ? race.lamps : 0, mode === 'race' && race.phase === 'green' ? race.clock : mode === 'race' ? -1 : 99);
  shared.uTime.value = time;
  if (rear.tick(dt)) {
    rear.aim(target.pos, chase.fwd, chase.up);
    if (mode === 'race') field.show(rear.camera, time);
    rear.capture(renderer, scene, notInMirror);
  }
  if (mode === 'race') field.show(chase.camera, time);
  flash *= Math.exp(-5 * dt);

  // Das HUD ist DOM. 30 Aktualisierungen pro Sekunde reichen dem Auge und entlasten das Layout.
  hudIn -= dt;
  if (hudIn <= 0) {
    hudIn = 1 / 30;
    if (sounds) {
      listen();
      drive.alive = !blast.active;
      drive.speed = speed;
      drive.throttle = input.throttle;
      drive.boost = boostGlow;
      drive.airborne = !sim.grounded;
      drive.draft = draft;
      drive.scraping = scraping;
      drive.recharging = sim.recharging && !blast.active;
      sounds.drive(drive);
    }
    hudState.kmh = target.vel.length() * 3.6;
    hudState.energy = sim.energy;
    hudState.boosting = boosting;
    hudState.draft = draft > 0.3;
    hudState.boostReady = sim.energy > sim.params.boostCost;
    hudState.x = target.pos.x;
    hudState.z = target.pos.z;
    hudState.recharging = sim.recharging;
    hudState.alarm = alarm.level;
    hudState.pulse = alarm.pulse;
    hudState.lap = sim.lap;
    hudState.lapTime = sim.lapTime;
    hudState.lastLap = sim.lastLap;
    hudState.bestLap = sim.bestLap;
    hudState.wrongWay = wrongWayFor > 0.8;
    hudState.message = message;
    hudState.detail = detail;
    hudState.record = record && message !== '';
    hudState.showHelp = !pilot && waiting && (!driven || idleFor > 4);
    hudState.race = mode === 'race' ? race : null;
    hudState.fastest = fastest;
    hudState.choice = !pilot && rivalCount > 0 && (waiting || (mode === 'race' && me.finish > 0 && stage.layout === 'wide')) ? nextChoice : null;
    hudState.level = choice;
    hud.update(hudState);
    pads.update();
  }
  look.blur = Math.min(0.2, Math.max(0, speed - 0.55) * 0.07 + boostGlow * 0.14);
  look.rush = boostGlow;
  look.flash = flash;
  fx.render(look);
  rear.draw(renderer);
}

const forced = query.get('level');
const period = await measureRefresh();
const quality = new QualityGovernor(forced === null ? 0 : Number(forced), period);

/** ?mirror=0 schaltet den Rückspiegel ab, zum Messen. */
const mirror = query.get('mirror') !== '0';

function resize(): void {
  const { width: w, height: h } = stage;
  const { phone } = stage;
  const full = fullRatio(w, h, window.devicePixelRatio, phone);
  quality.last = lastLevel(h * full, phone ? h * 1.1 : undefined);
  if (forced === null) quality.level = Math.min(quality.level, quality.last);
  const { scale } = quality.current;
  const ratio = full * scale;
  // Was der Browser hochrechnet, wird weich. Dagegen hilft Nachschärfen, bei voller Auflösung reicht ein Hauch
  const shown = phone ? ratio / window.devicePixelRatio : scale;
  fx.sharp = 0.25 + 0.7 * Math.min(1, (1 - shown) / 0.3);
  fx.resize(w, h, ratio);
  streaks.resize(w * ratio, h * ratio);
  sparks.resize(h * ratio);
  rear.place(mirror ? hud.mirrorShape(MIRROR_COLUMNS) : null, ratio);
  fx.shade(stage.layout);
  chase.frame(w / h);
}

/** Neue Größe, gedreht oder andere Eingabe: Bühne messen, Anzeigen neu legen, Leinwand anpassen. */
function arrange(): void {
  stage.measure();
  hud.layout();
  pads.layout(hud.wordBoxes(), `${stage.device} ${stage.layout} ${stage.width}`);
  resize();
  hudIn = 0;
}
window.addEventListener('resize', arrange);
// Halb herum gedreht bleibt die Größe gleich, aber die Aussparung der Kamera wechselt die Seite
screen.orientation?.addEventListener('change', () => { shifted = true; });
/** Handys melden Drehen und Adressleiste teils zu früh oder gar nicht. Dann merkt es dieser Beobachter, gezeichnet wird im nächsten Bild. */
let shifted = false;
new ResizeObserver(() => { shifted ||= stage.stale; }).observe(canvas.parentElement!);

/**
 * Renderzeit einer Qualitätsstufe in ms je Bild, unabhängig von der Bildwiederholrate. Gemessen an mehreren
 * Bildern am Stück: Wartet man nach jedem einzelnen, taktet die Grafikkarte herunter und wirkt halb so schnell.
 * Es zählt der schnellste von mehreren Durchgängen, andere Programme können ihn nur verlangsamen.
 */
function bench(level: number, rounds = 4): number {
  const before = quality.level;
  quality.level = level;
  resize();
  const gl = renderer.getContext();
  const pixel = new Uint8Array(4);
  const run = (count: number): number => {
    const from = performance.now();
    for (let i = 0; i < count; i++) {
      rear.due = i % 3 === 0; // der Spiegel nimmt nur in jedem dritten oder vierten Bild auf
      draw(0);
    }
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // wartet auf die GPU
    return (performance.now() - from) / count;
  };
  run(4);
  const ms = Math.min(...Array.from({ length: rounds }, () => run(5)));
  quality.level = before;
  resize();
  return ms;
}

/**
 * Zeichnet einmal alles, auch was gerade verdeckt, ausgeblendet oder weit weg ist. So liegen Shader, Netze
 * und Texturen vor dem Losfahren auf der Grafikkarte und nicht erst mitten in der ersten Runde.
 * Danach wählt es die erste Qualitätsstufe, die in den Bildtakt passt.
 */
function warmUp(): void {
  compile();
  if (forced === null) {
    quality.level = pickLevel(bench, quality.goal, quality.last);
    quality.settle();
  }
  resize();
}

/** Der erste Teil von warmUp(), auch nach einem Wechsel der Strecke. */
function compile(): void {
  fx.prepare();
  draw(0);
  const before: [Object3D, boolean, boolean][] = [];
  scene.traverse((o) => {
    before.push([o, o.visible, o.frustumCulled]);
    o.visible = true;
    o.frustumCulled = false;
  });
  fx.render(look);
  for (const [o, visible, culled] of before) {
    o.visible = visible;
    o.frustumCulled = culled;
  }
}

/**
 * Beim Laden hat der Rechner noch anderes zu tun, die erste Messung fällt leicht zu schlecht aus. Darum probiert das Spiel
 * im Stand und hinter der Abblende die nächstfeinere Stufe, etwa eine Zehntelsekunde lang, bis eine nicht mehr passt.
 */
let climbing = forced === null;
let climbIn = 1.5;
function climb(): void {
  const next = quality.level - 1;
  climbing = next >= 0 && !quality.lowered && fits(bench(next, 2), next, quality.goal);
  climbIn = 1.5;
  if (!climbing) return;
  quality.level = next;
  quality.settle();
  resize();
}

function advance(dt: number): void {
  time += dt;
  const boostHeld = input.boost;
  if (!pilot) {
    reader.read(input, sim.grounded);
    input.boost ||= boostHeld;
  }
  if (reader.device !== stage.device) {
    stage.device = reader.device;
    pads.go = !waiting && !choosing; // wer mitten in der Fahrt zum Finger wechselt, behält das Gas
    arrange();
  }
  if (dark && (darkIn -= dt) <= 0) {
    const work = dark;
    dark = null;
    work();
    hud.fade(false);
    return; // die Eingabe dieses Bildes galt noch dem, was vorher zu sehen war
  }
  if (choosing) {
    select(dt);
    return;
  }
  // Was nur für die Auswahl zählt, staut sich in der Fahrt nicht auf
  reader.takeTap();
  reader.takeEnter();
  if (reader.takeLeave(waiting || (mode === 'race' && me.finish > 0)) && !pilot && !dark) behindCurtain(openChoice);
  if (reader.takeReset()) {
    sounds?.hush();
    restart();
  }
  const pick = reader.takePick();
  const tapped = reader.takeChoice();
  if ((pick || tapped) && rivalCount > 0 && (waiting || (me.finish && stage.layout === 'wide'))) {
    const before = nextChoice;
    nextChoice = tapped ?? CHOICES[Math.max(0, Math.min(CHOICES.length - 1, CHOICES.indexOf(nextChoice) + pick))]!;
    if (nextChoice !== before) {
      openSound();
      sounds?.play('pick');
    }
    try { localStorage.setItem(CHOICE_KEY, nextChoice); } catch { /* ohne Speicher gilt sie bis zum Neuladen */ }
    if (waiting && nextChoice !== choice) restart(false);
  }
  // Kein Menü: Gas geben und los. Im Rennen beginnt damit die Ampel
  const throttle = pilot ? 1 : input.throttle;
  if (throttle < 0.1) released = true;
  if (waiting && released && !dark && throttle > 0.1) {
    waiting = false;
    driven = true;
    if (!pilot || query.has('sound')) {
      openSound();
      music.start();
    }
    if (mode === 'race') race.start();
  }
  pads.stand = waiting ? 'wait' : me.finish > 0 && mode === 'race' ? 'done' : 'run';
  accumulator += dt;
  while (accumulator >= FIXED_DT) {
    accumulator -= FIXED_DT;
    tick();
  }
  if (heldEnergy && lostFor === 0) sim.energy = (Math.min(100, heldEnergy) / 100) * sim.params.maxEnergy;
  const calm = alarm.level;
  alarm.update(sim.energy / sim.params.maxEnergy, sim.recharging, dt);
  if (alarm.level > calm) sounds?.play(alarm.level === 2 ? 'danger' : 'warn');
  if (heldPulse !== null && alarm.level) alarm.pulse = Number(heldPulse);
  if (messageLeft > 0 && (messageLeft -= dt) <= 0) message = '';
  idleFor = sim.speed < 1 && lostFor === 0 && (mode === 'solo' || waiting) ? idleFor + dt : 0;
  const against = sim.speed > 20 && sim.vel.dot(sim.local.frame.tangent) < 0;
  wrongWayFor = against ? wrongWayFor + dt : 0;
  if (lostFor > 0 && !sim.lost) rejoin();
  if (lostFor > 0) {
    lostFor += dt;
    const after = AFTER[doom];
    if (lostFor > after.fade && !me.finish) hud.fade(true); // im Ziel bliebe sonst das Ergebnis dunkel
    if (lostFor > after.restart && (mode === 'solo' || doom === 'energy')) {
      if (climbing) climb(); // die Blende ist zu, niemand sieht es
      restart(true, mode === 'solo' && nextChoice === 'solo' && doom === 'fall');
    }
  }
}

arrange();
restart();
// Name und Karte stehen schon da, während der Rest noch auf die Grafikkarte wandert
if (!direct) {
  hud.choose(world);
  pads.stand = 'pick';
  pads.update();
}
// Bei langsamer Leitung geht es nach zwei Sekunden auch ohne die Detailtexturen los
await Promise.race([shipTexturesReady(), new Promise((done) => setTimeout(done, 2000))]);
warmUp();
if (!direct) openChoice();
if (!speaker.muted) void stock.fill();

// Für Screenshots und Tests: ?auto&skip=20 spult vor, &freeze hält das Bild an.
const skip = Math.min(300, Number(query.get('skip')) || 0);
for (let t = 0; t < skip; t += 1 / 60) {
  advance(1 / 60);
  if (t > skip - 1.5) draw(1 / 60);
}
// ?knall=0.35 zeigt die Explosion nach so vielen Sekunden
if (import.meta.env.DEV && query.has('knall')) {
  sim.energy = 0;
  sim['lose']('energy');
  for (let t = 0; t < Number(query.get('knall')); t += 1 / 120) {
    advance(1 / 120);
    draw(1 / 120);
  }
}

// ?info zeigt, was der Rechner leistet. Ein Foto davon sagt mehr als „ruckelt“ oder „unscharf“.
const report = query.has('info') ? createReport() : null;
function createReport(): (ms: number) => void {
  const line = document.body.appendChild(document.createElement('output'));
  line.className = 'info';
  const gl = renderer.getContext();
  const names = gl.getExtension('WEBGL_debug_renderer_info');
  const chip = String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  let frames = 0; let sum = 0; let worst = 0;
  return (ms) => {
    frames++; sum += ms; worst = Math.max(worst, ms);
    if (sum < 1000) return;
    const full = fullRatio(stage.width, stage.height, devicePixelRatio, stage.phone);
    line.textContent = `Screen ${Math.round(innerWidth * devicePixelRatio)} × ${Math.round(innerHeight * devicePixelRatio)}, scaling ${Math.round(devicePixelRatio * 100)}% | rendered ${canvas.width} × ${canvas.height} (${Math.round((canvas.width / (stage.width * full)) * 100)}%) | ${Math.round((1000 * frames) / sum)} fps, longest frame ${worst.toFixed(0)} ms | ${chip}`;
    frames = sum = worst = 0;
  };
}

// Handys nehmen dem Spiel die Grafik weg, wenn der Speicher knapp wird. three.js baut alles wieder auf, so lange steht das Spiel
let lost = false;
let patience = 0;
const RELOAD_KEY = 'vibe-zero.reloaded';
/** Kommt die Grafik nicht zurück, hilft nur neu laden. Einmal, sonst lüde die Seite im Kreis. */
function reload(): void {
  if (document.hidden) return; // erst wieder, wenn jemand hinsieht
  let before = Date.now();
  try {
    before = Number(sessionStorage.getItem(RELOAD_KEY));
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch { /* ohne Speicher lieber gar nicht neu laden */ }
  if (Date.now() - before < 60_000) apologize();
  else location.reload();
}
function expectBack(): void {
  clearTimeout(patience);
  if (lost) patience = window.setTimeout(reload, 4000);
}
canvas.addEventListener('webglcontextlost', () => { lost = true; expectBack(); });
canvas.addEventListener('webglcontextrestored', () => {
  lost = false;
  expectBack();
  document.querySelector('.sorry')?.remove();
  for (const v of venues.values()) v.bake();
  shifted = true;
});
document.addEventListener('visibilitychange', expectBack);

/** Handys mit 120 Hz zeichnen jedes zweite Bild: 60 sind flüssig, das doppelte macht sie nur heiß und dann langsam. */
const HALVED = period < 9.5 ? period * 1.5 : 0;
let last = performance.now();
renderer.setAnimationLoop((now) => {
  if (lost) {
    last = now;
    return;
  }
  // Nach der Uhr, nicht abwechselnd: Dauerte ein Bild schon zwei Takte, fiele sonst noch eines aus
  if (stage.phone && now - last < HALVED) return;
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  const before = last;
  last = now;
  if (shifted) {
    shifted = false;
    arrange();
  }
  if (query.has('freeze')) {
    draw(0);
    return;
  }
  // Der Blick von außen kostet anders viel als die Fahrt, nach ihm richtet sich die Qualität nicht
  if (forced === null && !choosing) {
    climbIn = idleFor > 0 ? climbIn - dt : 1.5;
    if (climbing && climbIn < 0) {
      climb();
      last = performance.now();
    } else if (quality.push(now - before)) resize();
  }
  report?.(now - before);
  advance(dt);
  draw(dt);
});

if (import.meta.env.DEV) {
  /** Spielt bei &freeze eine feste Zeit weiter. */
  const step = (seconds: number): void => { for (let t = 0; t < seconds - 1e-6; t += 1 / 120) { advance(1 / 120); draw(1 / 120); } };
  /** Wie step, aber ohne zu zeichnen: ein ganzes Rennen in Sekundenbruchteilen. */
  const run = (seconds: number): void => { for (let t = 0; t < seconds - 1e-6; t += 1 / 120) advance(1 / 120); };
  Object.assign(window, { vibeZero: {
    renderer, chase, restart, quality, bench, levels: quality.last + 1, fx, scene, rear, alarm, ship: shipRoot, stage, step, run,
    get sim() { return sim; }, get race() { return race; }, get field() { return field; }, get me() { return me; }, get blast() { return blast; },
    get world() { return world.id; }, get choosing() { return choosing; }, get dark() { return dark !== null; },
  } });
}
