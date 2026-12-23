import { Group, Matrix4, NoToneMapping, type Object3D, Quaternion, Scene, Vector3, WebGLRenderer } from 'three';
import './style.css';
import { formatTime, Hud, type HudState } from './game/hud';
import { InputReader } from './game/input';
import { Rivals } from './game/rivals';
import { ChaseCamera, type CameraTarget } from './render/chase-camera';
import type { ShipVisualState } from './render/contracts';
import { Sparks, SpeedStreaks } from './render/effects';
import { createEnvironment } from './render/environment';
import { Pipeline } from './render/pipeline';
import { LEVELS, measureRefresh, QualityGovernor } from './render/quality';
import { MIRROR_COLUMNS, RearView } from './render/rear-view';
import { createShipFleet, createShipModel, shipTexturesReady } from './render/ship-model';
import { shared } from './render/shading';
import { createTrackVisual } from './render/track-mesh';
import { Autopilot } from './sim/autopilot';
import { FIXED_DT, NEUTRAL_INPUT, ShipSim, type ShipInput } from './sim/ship-sim';
import { saltglassBarrage } from './track/layout';
import { Track } from './track/track';

const BEST_KEY = 'keelburn.best.saltglass-barrage.v1';
/** Gesperrter Speicher (eingebettete Seite, strenger Datenschutz) wirft Fehler. Dann gilt die Bestzeit nur für diesen Besuch. */
function loadBest(): number {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}
function saveBest(seconds: number): void {
  try {
    localStorage.setItem(BEST_KEY, String(seconds));
  } catch { /* siehe loadBest */ }
}
const query = new URLSearchParams(location.search);

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const renderer = new WebGLRenderer({
  canvas, powerPreference: 'high-performance', antialias: false, alpha: false, depth: false, stencil: false,
});
// Tonemapping und Farbraum macht der letzte Durchgang der Pipeline
renderer.toneMapping = NoToneMapping;
renderer.autoClear = false;

const scene = new Scene();
const track = new Track(saltglassBarrage);
const environment = createEnvironment(scene, track);
const trackVisual = createTrackVisual(track);
scene.add(trackVisual.object);

const ship = createShipModel();
const shipRoot = new Group();
shipRoot.add(ship.object);
scene.add(shipRoot);
const streaks = new SpeedStreaks();
const sparks = new Sparks();
scene.add(streaks.object, sparks.object);

const chase = new ChaseCamera();
const fx = new Pipeline(renderer, scene, chase.camera);
fx.corners = 1;
const rear = new RearView();
/** Im Spiegel nicht zu sehen: der eigene Gleiter und was nur um die Kamera herum schwebt. */
const notInMirror = [shipRoot, streaks.object, sparks.object];

const sim = new ShipSim(track);
sim.bestLap = loadBest();
const reader = new InputReader();
const pilot = query.has('auto') ? new Autopilot(sim, { boost: query.get('auto') !== 'calm' }) : null;
const input: ShipInput = { ...NEUTRAL_INPUT };

// Lasttest: ?rivals=19 lässt weitere Gleiter mit voller Physik um den Spieler herum fahren
const rivalCount = Math.min(40, Number(query.get('rivals')) || 0);
let rivals: Rivals | null = null;
if (rivalCount > 0) {
  const fleet = createShipFleet(rivalCount);
  scene.add(fleet.object);
  rivals = new Rivals(track, fleet, rivalCount);
}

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
const visual: ShipVisualState = { throttle: 0, boost: 0, brake: 0, steer: 0, lean: 0, speed: 0, airborne: false };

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
/** So lange steht der Gleiter schon, nach ein paar Sekunden erscheint die Tastenhilfe wieder. */
let idleFor = 0;
let roll = 0;
let pitch = 0;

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

function restart(): void {
  sim.reset();
  rivals?.reset();
  Object.assign(input, NEUTRAL_INPUT);
  accumulator = 0;
  lostFor = boostGlow = flash = wrongWayFor = roll = pitch = 0;
  say('', 0);
  prevPos.copy(sim.pos);
  shipQuaternion(prevQuat);
  currQuat.copy(prevQuat);
  target.pos.copy(sim.pos);
  target.forward.copy(sim.forward);
  target.normal.copy(sim.normal);
  chase.snap(target);
  hud.fade(false);
}

const hud = new Hud(document.querySelector<HTMLElement>('#hud')!, track);
/** Bestzeit vor der letzten Zieldurchfahrt, für den Abstand in der Meldung. */
let bestBefore = sim.bestLap;

function tick(): void {
  prevPos.copy(sim.pos);
  prevQuat.copy(currQuat);
  if (pilot) pilot.read(input);
  sim.step(input);
  rivals?.step(sim);
  input.boost = false;
  shipQuaternion(currQuat);
  for (const e of sim.events) {
    switch (e.type) {
      case 'wall':
        chase.bump(Math.min(0.9, e.impact / 60));
        flash = Math.min(0.5, flash + e.impact / 110);
        break;
      case 'boost':
        chase.kick(1);
        break;
      case 'dash':
        chase.kick(0.8);
        break;
      case 'land':
        chase.bump(Math.min(0.6, e.impact / 130));
        break;
      case 'lap': {
        const best = e.time <= sim.bestLap;
        const gap = bestBefore > 0 ? `\u2003${e.time < bestBefore ? '\u2212' : '+'}${Math.abs(e.time - bestBefore).toFixed(3)}` : '';
        say(best ? 'Bestzeit' : `Runde ${sim.lap - 1}`, 2.5, formatTime(e.time) + gap, best);
        bestBefore = sim.bestLap;
        if (!pilot && best) saveBest(e.time);
        break;
      }
      case 'lost':
        say(e.reason === 'fall' ? 'Von der Strecke gefallen' : 'Keine Energie mehr', 2);
        lostFor = 1e-6;
        break;
    }
  }
  sim.events.length = 0;
}

const look = { blur: 0, flash: 0, rush: 0 };
let hudIn = 0;
const hudState: HudState = {
  kmh: 0, energy: 0, maxEnergy: sim.params.maxEnergy, boosting: false, boostReady: true, recharging: false, lap: 1,
  lapTime: 0, lastLap: 0, bestLap: 0, wrongWay: false, message: '', detail: '', record: false, showHelp: false, x: 0, z: 0,
};
const sparkAt = new Vector3();
/** Zeit bis zum nächsten Stoß Funken. */
let sparkIn = 0;
/** Die beiden großen Düsen, sie wechseln sich ab. */
let jet = 0;
const jets = ship.nozzles.slice(0, 2);

function draw(dt: number): void {
  const alpha = accumulator / FIXED_DT;
  target.pos.lerpVectors(prevPos, sim.pos, alpha);
  drawQuat.slerpQuaternions(prevQuat, currQuat, alpha);
  target.forward.set(0, 0, -1).applyQuaternion(drawQuat);
  target.normal.set(0, 1, 0).applyQuaternion(drawQuat);
  const speed = sim.speed / sim.params.maxSpeed;
  boostGlow += ((sim.boosting ? 1 : 0) - boostGlow) * (1 - Math.exp(-(sim.boosting ? 14 : 3) * dt));
  target.speed = speed;
  target.boost = boostGlow;
  target.airborne = !sim.grounded;

  const ease = 1 - Math.exp(-9 * dt);
  const bank = -(sim.steer * 0.3 * Math.min(1, speed * 1.4) + sim.lean * 0.34);
  roll += (bank - roll) * ease;
  const nose = !sim.grounded ? Math.atan2(sim.vel.dot(sim.normal), sim.speed + 20) * 0.8 + input.brake * 0.12 : input.brake * -0.05 + boostGlow * 0.03;
  pitch += (nose - pitch) * ease;
  // Beim Rollen anheben, damit die Außenkante nicht in die Fahrbahn taucht
  shipRoot.position.copy(target.pos).addScaledVector(target.normal, Math.abs(Math.sin(roll)) * 1.5);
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
  ship.update(visual, dt, time);

  // Funken an der Bande und beim Boost aus den großen Düsen, gleich viele je Sekunde bei jeder Bildrate
  sparks.update(time);
  const scraping = sim.grounded && sim.sinceWall < 0.05 && sim.speed > 40;
  sparkIn = scraping || sim.boosting ? sparkIn - dt : 0;
  if (sparkIn < 0) {
    sparkIn = Math.max(0, sparkIn + 1 / 90);
    if (scraping) {
      right.crossVectors(sim.forward, sim.normal);
      sparkAt.copy(target.pos).addScaledVector(right, Math.sign(sim.local.u) * 2.3).addScaledVector(sim.normal, -0.6);
      sparks.emit(sparkAt, sim.vel, sim.normal, 0.74, 38);
    }
    if (sim.boosting) sparks.emit(sparkAt.copy(jets[jet ^= 1]!).applyQuaternion(shipRoot.quaternion).add(shipRoot.position), sim.vel, sim.normal, 0.92, 26);
  }

  chase.update(target, dt, time);
  streaks.update(chase.camera.position, sim.vel, speed, boostGlow);
  environment.light(sim.local, dt);
  environment.update(chase.camera, dt, time);
  trackVisual.update(chase.camera);
  rivals?.place(alpha, dt);
  shared.uTime.value = time;
  if (rear.tick(dt)) {
    rear.aim(target.pos, chase.fwd, chase.up);
    rivals?.show(rear.camera, time);
    rear.capture(renderer, scene, notInMirror);
  }
  rivals?.show(chase.camera, time);
  flash *= Math.exp(-5 * dt);

  // Das HUD ist DOM. 30 Aktualisierungen pro Sekunde reichen dem Auge und entlasten das Layout.
  hudIn -= dt;
  if (hudIn <= 0) {
    hudIn = 1 / 30;
    hudState.kmh = sim.speed * 3.6;
    hudState.energy = sim.energy;
    hudState.boosting = sim.boosting;
    hudState.boostReady = sim.energy > sim.params.boostCost;
    hudState.x = target.pos.x;
    hudState.z = target.pos.z;
    hudState.recharging = sim.recharging;
    hudState.lap = sim.lap;
    hudState.lapTime = sim.lapTime;
    hudState.lastLap = sim.lastLap;
    hudState.bestLap = sim.bestLap;
    hudState.wrongWay = wrongWayFor > 0.8;
    hudState.message = message;
    hudState.detail = detail;
    hudState.record = record && message !== '';
    hudState.showHelp = !pilot && (!reader.used || idleFor > 4);
    hud.update(hudState);
  }
  look.blur = Math.min(0.2, Math.max(0, speed - 0.55) * 0.07 + boostGlow * 0.14);
  look.rush = boostGlow;
  look.flash = flash;
  fx.render(look);
  rear.draw(renderer);
}

const forced = query.get('level');
const quality = new QualityGovernor(forced === null ? 0 : Number(forced), await measureRefresh());

/** ?spiegel=0 schaltet den Rückspiegel ab, zum Messen. */
const mirror = query.get('spiegel') !== '0';

function resize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const ratio = Math.min(window.devicePixelRatio, quality.current.scale);
  fx.resize(w, h, ratio);
  streaks.resize(w * ratio, h * ratio);
  rear.place(mirror ? hud.mirrorShape(MIRROR_COLUMNS) : null, ratio);
  chase.camera.aspect = w / h;
  chase.camera.updateProjectionMatrix();
}
window.addEventListener('resize', () => {
  hud.layout();
  resize();
});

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
  const ms = Math.min(...Array.from({ length: rounds }, () => run(6)));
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
  if (forced === null) {
    // Feiner als der Bildschirm bringt nichts: Solche Stufen wären alle gleich groß
    while (LEVELS[quality.level + 1]!.scale >= window.devicePixelRatio) quality.level++;
    while (quality.level < LEVELS.length - 1 && bench(quality.level) > quality.budget) quality.level++;
    quality.settle();
  }
  resize();
}

function advance(dt: number): void {
  time += dt;
  const boostHeld = input.boost;
  if (!pilot) {
    reader.read(input);
    input.boost ||= boostHeld;
  }
  if (reader.takeReset()) restart();
  accumulator += dt;
  while (accumulator >= FIXED_DT) {
    accumulator -= FIXED_DT;
    tick();
  }
  if (messageLeft > 0 && (messageLeft -= dt) <= 0) message = '';
  idleFor = sim.speed < 1 && lostFor === 0 ? idleFor + dt : 0;
  const against = sim.speed > 20 && sim.vel.dot(sim.local.frame.tangent) < 0;
  wrongWayFor = against ? wrongWayFor + dt : 0;
  if (lostFor > 0) {
    lostFor += dt;
    if (lostFor > 0.5) hud.fade(true);
    if (lostFor > 1.1) restart();
  }
}

resize();
restart();
// Bei langsamer Leitung geht es nach zwei Sekunden auch ohne die Detailtexturen los
await Promise.race([shipTexturesReady(), new Promise((done) => setTimeout(done, 2000))]);
warmUp();

// Für Screenshots und Tests: ?auto&skip=20 spult vor, &freeze hält das Bild an.
const skip = Math.min(300, Number(query.get('skip')) || 0);
for (let t = 0; t < skip; t += 1 / 60) {
  advance(1 / 60);
  if (t > skip - 1.5) draw(1 / 60);
}

let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  const before = last;
  last = now;
  if (query.has('freeze')) {
    draw(0);
    return;
  }
  if (forced === null && quality.push(now - before)) resize();
  advance(dt);
  draw(dt);
});

if (import.meta.env.DEV) {
  Object.assign(window, { keelburn: { sim, renderer, chase, restart, quality, bench, levels: LEVELS.length, fx, scene, rear } });
}
