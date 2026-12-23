import { Group, Matrix4, NoToneMapping, type Object3D, Quaternion, Scene, Vector3, WebGLRenderer } from 'three';
import './style.css';
import { EnergyAlarm } from './game/alarm';
import { formatTime, Hud, type HudState } from './game/hud';
import { InputReader } from './game/input';
import { Rivals } from './game/rivals';
import { ChaseCamera, type CameraTarget } from './render/chase-camera';
import type { ShipVisualState } from './render/contracts';
import { Sparks, SpeedStreaks } from './render/effects';
import { createEnvironment } from './render/environment';
import { BLAST, Explosion } from './render/explosion';
import { Pipeline } from './render/pipeline';
import { fits, fullRatio, lastLevel, measureRefresh, pickLevel, QualityGovernor } from './render/quality';
import { MIRROR_COLUMNS, RearView } from './render/rear-view';
import { createShipFleet, createShipModel, shipTexturesReady } from './render/ship-model';
import { shared } from './render/shading';
import { createTrackVisual } from './render/track-mesh';
import { Autopilot } from './sim/autopilot';
import { LIMELIGHT } from './sim/params';
import { FIXED_DT, NEUTRAL_INPUT, ShipSim, type ShipInput } from './sim/ship-sim';
import { saltglassBarrage } from './track/layout';
import { createFrame, createSurfacePoint, Track } from './track/track';

const BEST_KEY = 'vibe-zero.best.saltglass-barrage.v1';
/** Bis 0.3.0 hieß das Spiel anders. Wer damals gefahren ist, behält seine Bestzeit. */
const OLD_KEY = 'keelburn.best.saltglass-barrage.v1';
/** Gesperrter Speicher (eingebettete Seite, strenger Datenschutz) wirft Fehler. Dann gilt die Bestzeit nur für diesen Besuch. */
function loadBest(): number {
  try {
    return Number(localStorage.getItem(BEST_KEY) ?? localStorage.getItem(OLD_KEY)) || 0;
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
const blast = new Explosion(LIMELIGHT.hoverHeight);
scene.add(streaks.object, sparks.object, blast.object);

const chase = new ChaseCamera();
const fx = new Pipeline(renderer, scene, chase.camera);
fx.corners = 1;
const rear = new RearView();
/** Im Spiegel nicht zu sehen: der eigene Gleiter und was nur um die Kamera herum schwebt. */
const notInMirror = [shipRoot, streaks.object, sparks.object, blast.object];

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
/** Nur in der Entwicklung, zum Prüfen der Warnung: ?energie=18 hält den Vorrat bei 18 Prozent, &takt=1 den Puls auf dem Gipfel, &takt=0 im Tal. */
const heldEnergy = import.meta.env.DEV ? Number(query.get('energie')) || 0 : 0;
const heldPulse = import.meta.env.DEV ? query.get('takt') : null;
const visual: ShipVisualState = { throttle: 0, boost: 0, brake: 0, steer: 0, lean: 0, speed: 0, airborne: false };

const alarm = new EnergyAlarm();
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

/** Vom Unglück bis zur Abblende und zum Neustart, in Sekunden. Die Explosion bekommt Zeit, ein Sturz nicht. */
const AFTER = { fall: { fade: 0.5, restart: 1.1 }, energy: { fade: 1.35, restart: 1.85 } } as const;
/** Nach der Explosion rollt der Blick auf der Strecke aus, statt bei 1000 km/h stehen zu bleiben. */
const wreck = { s: 0, u: 0, speed: 0, frame: createFrame(), at: createSurfacePoint(), vel: new Vector3() };

function explode(): void {
  wreck.s = sim.local.s;
  wreck.u = sim.local.u;
  wreck.speed = sim.vel.dot(sim.local.frame.tangent);
  target.vel = wreck.vel;
  chase.bump(1);
  blast.fire();
}

/** Schiebt die Unglücksstelle weiter und legt Blick und Explosion darauf. */
function drift(dt: number): void {
  const { frame, at } = wreck;
  wreck.speed *= Math.exp(-4.5 * dt);
  wreck.s += wreck.speed * dt;
  track.surface(track.frameAt(wreck.s, frame), wreck.u, sim.params.hoverHeight, at);
  wreck.vel.copy(frame.tangent).multiplyScalar(wreck.speed);
  target.pos.copy(at.pos);
  target.normal.copy(at.normal);
  target.forward.copy(frame.tangent);
  right.crossVectors(frame.tangent, at.normal);
  blast.object.position.copy(at.pos);
  blast.object.setRotationFromMatrix(basis.makeBasis(right, at.normal, back.copy(frame.tangent).negate()));
  blast.update(dt);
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

function restart(): void {
  sim.reset();
  rivals?.reset();
  Object.assign(input, NEUTRAL_INPUT);
  accumulator = 0;
  lostFor = boostGlow = flash = wrongWayFor = roll = pitch = 0;
  say('', 0);
  alarm.reset();
  blast.stop();
  target.vel = sim.vel;
  shipRoot.visible = true;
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
        if (e.reason === 'energy') explode();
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
  alarm: 0, pulse: 0,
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
  if (blast.active) {
    drift(dt);
    shipRoot.visible = blast.age < BLAST.gone;
  }
  const speed = target.vel.length() / sim.params.maxSpeed;
  const boosting = sim.boosting && !blast.active;
  boostGlow += ((boosting ? 1 : 0) - boostGlow) * (1 - Math.exp(-(boosting ? 14 : 3) * dt));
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

  chase.update(target, dt, time);
  streaks.update(chase.camera.position, target.vel, speed, boostGlow);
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
    hudState.kmh = target.vel.length() * 3.6;
    hudState.energy = sim.energy;
    hudState.boosting = boosting;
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
  const full = fullRatio(w, h, window.devicePixelRatio);
  quality.last = lastLevel(h * full);
  if (forced === null) quality.level = Math.min(quality.level, quality.last);
  const { scale } = quality.current;
  const ratio = full * scale;
  // Was der Browser hochrechnet, wird weich. Dagegen hilft Nachschärfen, bei voller Auflösung reicht ein Hauch
  fx.sharp = 0.25 + 0.7 * Math.min(1, (1 - scale) / 0.3);
  fx.resize(w, h, ratio);
  streaks.resize(w * ratio, h * ratio);
  sparks.resize(h * ratio);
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
    quality.level = pickLevel(bench, quality.goal, quality.last);
    quality.settle();
  }
  resize();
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
    reader.read(input);
    input.boost ||= boostHeld;
  }
  if (reader.takeReset()) restart();
  accumulator += dt;
  while (accumulator >= FIXED_DT) {
    accumulator -= FIXED_DT;
    tick();
  }
  if (heldEnergy && lostFor === 0) sim.energy = (Math.min(100, heldEnergy) / 100) * sim.params.maxEnergy;
  alarm.update(sim.energy / sim.params.maxEnergy, sim.recharging, dt);
  if (heldPulse !== null && alarm.level) alarm.pulse = Number(heldPulse);
  if (messageLeft > 0 && (messageLeft -= dt) <= 0) message = '';
  idleFor = sim.speed < 1 && lostFor === 0 ? idleFor + dt : 0;
  const against = sim.speed > 20 && sim.vel.dot(sim.local.frame.tangent) < 0;
  wrongWayFor = against ? wrongWayFor + dt : 0;
  if (lostFor > 0) {
    lostFor += dt;
    const after = AFTER[blast.active ? 'energy' : 'fall'];
    if (lostFor > after.fade) hud.fade(true);
    if (lostFor > after.restart) {
      if (climbing) climb(); // die Blende ist zu, niemand sieht es
      restart();
    }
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
    const full = fullRatio(innerWidth, innerHeight, devicePixelRatio);
    line.textContent = `Bildschirm ${Math.round(innerWidth * devicePixelRatio)} × ${Math.round(innerHeight * devicePixelRatio)}, Skalierung ${Math.round(devicePixelRatio * 100)} % | gerechnet ${canvas.width} × ${canvas.height} (${Math.round((canvas.width / (innerWidth * full)) * 100)} %) | ${Math.round((1000 * frames) / sum)} Bilder/s, längstes ${worst.toFixed(0)} ms | ${chip}`;
    frames = sum = worst = 0;
  };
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
  if (forced === null) {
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
  Object.assign(window, { vibeZero: { sim, renderer, chase, restart, quality, bench, levels: quality.last + 1, fx, scene, rear, blast, alarm, ship: shipRoot, step } });
}
