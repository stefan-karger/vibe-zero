// Prüft den Ton in Chrome: Musik erst nach dem Start, M und das Symbol am Handy, Merken, verdeckter Tab, die Naht der Schleife
// und ob jeder Klang im richtigen Augenblick kommt. Braucht laufendes npm run dev. node scripts/e2e-sound.mjs [keys|gamepad|effects|recipes|silent|seam|change|early|touch]
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL ?? 'http://localhost:5188';
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = 0;
const check = (name, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FEHL'} ${name}${more ? `  (${more})` : ''}`); };

/** Statt einer Adresse: eine leere Seite ohne das Spiel, für alles, was nur den Ton braucht. */
const BARE = null;
/** Hört Musik und Geräusche am Ausgang getrennt mit und zählt die Abrufe des Stücks. */
async function open(options, before = () => {}, search = '?track=saltglass') {
  const context = await browser.newContext(options);
  await context.addInitScript(before);
  await context.addInitScript(() => {
    if (!window.AudioContext) return;
    window.cooked = 0;
    const { startRendering } = OfflineAudioContext.prototype;
    OfflineAudioContext.prototype.startRendering = async function () { const buffer = await startRendering.call(this); window.cooked++; return buffer; };
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to === this.context.destination && this.context instanceof AudioContext) {
        const ear = this.context.createAnalyser();
        connect.call(this, ear);
        window[this instanceof DynamicsCompressorNode ? 'noises' : 'ear'] = ear;
        if (!(this instanceof DynamicsCompressorNode)) (window.ears ??= []).push(ear);
      }
      return connect.call(this, to, ...rest);
    };
  });
  const page = await context.newPage();
  const seen = { songs: 0, errors: [] };
  page.on('request', (r) => { if (r.url().includes('.mp3') && r.resourceType() === 'fetch') seen.songs++; });
  page.on('pageerror', (e) => seen.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') seen.errors.push(m.text()); });
  if (search === BARE) await page.route('**/bare', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(`${base}/${search ?? 'bare'}`, { waitUntil: 'load' });
  if (search !== BARE) await page.waitForFunction(() => window.vibeZero);
  return { page, seen };
}
/** Bis alle Klänge ausgerechnet sind. Sonst dauert das keine halbe Sekunde, neben den anderen Prüfungen auch zwei. */
const cooked = (page) => page.waitForFunction(async () => window.cooked >= (await import('/src/audio/sounds.ts')).SOUNDS.length);
/** Lautstärke am Ausgang. Angehalten: null. */
const level = (page, what = 'ear') => page.evaluate((what) => {
  const ear = window[what];
  if (!ear || ear.context.state !== 'running') return null;
  const data = new Float32Array(ear.fftSize);
  ear.getFloatTimeDomainData(data);
  return Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length);
}, what);
const until = async (page, test, ms) => {
  for (const end = Date.now() + ms; Date.now() < end; await page.waitForTimeout(50)) if (await test()) return true;
  return false;
};
const plays = (page, ms = 8000) => until(page, async () => (await level(page)) > 0.005, ms);
const quiet = (page) => until(page, async () => (await level(page)) === null, 2000);

async function keys() {
  const { page, seen } = await open({ viewport: { width: 1280, height: 720 } });
  await page.waitForTimeout(1000);
  check('Tastatur: vor dem Start wird nichts geladen', seen.songs === 0);
  const told = (state) => page.locator('.help .loud, .help .mute').evaluateAll((list) => list.filter((e) => getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility === 'visible').map((e) => e.textContent).join()).then((t) => t === state);
  const on = await told('on');
  await page.keyboard.press('KeyM');
  const off = await told('off');
  await page.keyboard.press('KeyM');
  check('Tastatur: im Stand zeigt die Hilfe, ob sie an ist', on && off && await told('on'));
  await page.keyboard.down('KeyW');
  check('Tastatur: nach dem Start spielt sie', await plays(page), `${seen.songs} Abruf`);
  await page.keyboard.press('KeyM');
  const said = await until(page, async () => (await page.textContent('[data-hud=message]')) === 'Sound off', 2000);
  check('Tastatur: M hält sie an und sagt es', await quiet(page) && said);
  await page.keyboard.press('KeyM');
  check('Tastatur: M schaltet sie wieder ein', await plays(page) && seen.songs === 1);
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(800);
  check('Tastatur: nach R spielt sie weiter, ohne neu zu laden', await plays(page) && seen.songs === 1);
  const hide = (hidden) => page.evaluate((h) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);
  await hide(true);
  check('Tastatur: im verdeckten Tab ist Ruhe', await quiet(page));
  await hide(false);
  check('Tastatur: danach geht es weiter', await plays(page));
  await page.keyboard.press('KeyM');
  await page.keyboard.up('KeyW');
  await page.reload();
  await page.waitForFunction(() => window.vibeZero);
  const before = seen.songs;
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1500);
  check('Tastatur: „aus“ gilt nach dem Neuladen und spart den Abruf', seen.songs === before);
  await page.keyboard.press('KeyM');
  check('Tastatur: M holt sie dann nach', await plays(page));
  check('Tastatur: keine Fehler', seen.errors.length === 0, seen.errors.join(' | '));
  await page.context().close();
}

/** Der erste Druck auf dem Startbildschirm öffnet den Ton: Klänge, Musik, und sie spielt in der Auswahl und im Rennen weiter. */
async function title(name, options, press) {
  const { page, seen } = await open(options, undefined, '?rivals=3');
  await page.waitForFunction(() => window.vibeZero.titled);
  await record(page);
  await cooked(page);
  check(`${name}: vor dem ersten Druck ist Ruhe`, seen.songs === 0 && (await level(page)) === null);
  await press(page);
  const [loud, all] = await heard(page, 'go', 'boost');
  check(`${name}: der erste Druck ist zu hören`, loud, all);
  await page.waitForFunction(() => window.vibeZero.choosing);
  check(`${name}: in der Auswahl spielt die Musik`, await plays(page) && seen.songs === 1);
  check(`${name}: keine Fehler`, seen.errors.length === 0, seen.errors.join(' | '));
  await page.context().close();
}

/** Mit Gamepad ändert M nichts an der Anordnung, und ohne Tastendruck geht der Ton trotzdem an. */
async function gamepad() {
  const { page, seen } = await open({ viewport: { width: 960, height: 540 } }, () => {
    const pad = { connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    window.pad = pad;
    navigator.getGamepads = () => [pad];
  });
  await record(page);
  await cooked(page);
  const press = async (button, pressed) => { await page.evaluate(([b, p]) => { window.pad.buttons[b] = { pressed: p, value: Number(p) }; }, [button, pressed]); await page.waitForTimeout(150); };
  let way = 14; const sounds = await until(page, async () => { await press(way, true); await press(way, false); way = 29 - way; return (await page.evaluate(() => window.started)) > 0; }, 6000);
  const [picked, all] = await heard(page, 'pick');
  check('Gamepad: die Auswahl ist schon vor dem Start zu hören', picked && sounds, all);
  await page.evaluate(() => { window.pad.buttons[0] = { pressed: true, value: 1 }; });
  // Erst wenn „Go“ wieder weg ist, sonst löst es die Meldung zum Ton gleich ab
  await page.waitForFunction(() => window.vibeZero.race.phase === 'green' && window.vibeZero.race.clock > 1.2);
  await page.evaluate(() => { window.devices = []; new MutationObserver(() => window.devices.push(document.querySelector('#game').dataset.device)).observe(document.querySelector('#game'), { attributeFilter: ['data-device'] }); });
  check('Gamepad: die Datei ist da', seen.songs === 1);
  await page.keyboard.press('KeyM');
  const said = await until(page, async () => (await page.textContent('[data-hud=message]')) === 'Sound off', 2000);
  const still = await quiet(page);
  const devices = await page.evaluate(() => window.devices);
  check('Gamepad: M schaltet aus, ohne alles neu anzuordnen', said && still && devices.length === 0, `Meldung ${said}, still ${still}, Wechsel ${devices.join()}`);
  await page.keyboard.press('KeyM');
  check('Gamepad: und wieder ein', await plays(page));
  check('Gamepad: keine Fehler', seen.errors.length === 0, seen.errors.join(' | '));
  await page.context().close();
}

async function touch(name, viewport) {
  const { page, seen } = await open({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 3 });
  await record(page);
  await cooked(page);
  const other = await page.evaluate(() => [...document.querySelectorAll('[data-pad]')].map((e) => e.dataset.pad).find((p) => p === 'easy' || p === 'hard'));
  await page.touchscreen.tap(...(await middle(page, `[data-pad=${other}]`)));
  const [picked, all] = await heard(page, 'pick');
  check(`${name}: schon das erste Antippen ist zu hören`, picked && (await page.evaluate(() => window.started)) > 0, all);
  await page.touchscreen.tap(...(await middle(page, '.go')));
  check(`${name}: nach „Start“ spielt sie`, await plays(page));
  const spot = await middle(page, '.sound');
  check(`${name}: das Symbol liegt frei`, await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-pad]')?.dataset.pad === 'sound', spot));
  await page.touchscreen.tap(...spot);
  check(`${name}: das Symbol hält sie an und ist durchgestrichen`, await quiet(page) && await page.isVisible('.sound .mute:not(.under)') && !(await page.isVisible('.sound .loud:not(.under)')));
  await page.touchscreen.tap(...spot);
  check(`${name}: und schaltet sie wieder ein`, await plays(page));
  check(`${name}: keine Fehler`, seen.errors.length === 0, seen.errors.join(' | '));
  await page.context().close();
}
const middle = async (page, name) => { const b = await page.locator(name).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };

/** Die erste Berührung ist „Start“: Sie öffnet den Ton erst beim Loslassen, da brennt die erste Lampe schon. */
async function direct(left = 3) {
  const { page } = await open({ viewport: { width: 390, height: 750 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, undefined, '?track=saltglass&rivals=3&class=medium');
  await record(page);
  await cooked(page);
  const [x, y] = await middle(page, '.go');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await page.waitForFunction(() => { const lit = window.vibeZero.race.lamps > 0; if (lit) { window.shut = window.started === 0 && window.vibeZero.race.lamps === 1; const at = performance.now(); window.addEventListener('pointerup', () => { window.held = performance.now() - at; }, true); } return lit; });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const [, order] = await heard(page, 'go');
  // Nach 0,4 s holt das Spiel die erste Lampe mit Absicht nicht mehr nach. War der Rechner so langsam, sagt der Versuch nichts
  const { closed, held } = await page.evaluate(() => ({ closed: window.shut, held: window.held }));
  if (held > 350 && left > 1) { await page.context().close(); return direct(left - 1); }
  check('Handy, gleich „Start“: alle drei Lampen und Go sind zu hören', closed && order === "lamp,lamp,lamp,go" && (await page.evaluate(() => window.started)) === 4, `${order}, zu ${closed}, ${await page.evaluate(() => window.started)} begonnen, nach ${held?.toFixed(0)} ms`);
  await page.context().close();
}

/** Schreibt mit, welcher Klang verlangt wird und wie viele wirklich beginnen. */
const record = (page) => page.evaluate(async () => {
  const { Soundscape } = await import('/src/audio/soundscape.ts');
  const { play } = Soundscape.prototype; const { start } = AudioBufferSourceNode.prototype;
  window.played = []; window.started = 0;
  Soundscape.prototype.play = function (name, ...rest) { window.played.push(name); return play.call(this, name, ...rest); };
  AudioBufferSourceNode.prototype.start = function (...a) { if (!this.loop) window.started++; return start.apply(this, a); };
});
/** Wartet auf diese Klänge. Ergebnis: ob alle kamen, und was in der Zeit alles kam. */
const heard = async (page, ...names) => [
  await until(page, () => page.evaluate((n) => n.every((x) => window.played.includes(x)), names), 6000),
  await page.evaluate(() => window.played.splice(0).join()),
];

/** Vor dem Start oder gleich danach ausgeschaltet: Es bleibt still, nichts staut sich, und M holt den Ton zurück. */
async function early(name, first) {
  const { page, seen } = await open({ viewport: { width: 640, height: 360 } }, undefined, '?track=saltglass&rivals=3&class=medium');
  await record(page);
  await cooked(page);
  await first(page);
  const before = await page.evaluate(() => window.started);
  await until(page, () => page.evaluate(() => window.vibeZero.race.phase === 'green'), 10000);
  await page.keyboard.press('Space');
  await page.waitForTimeout(700);
  const during = await page.evaluate(() => window.started);
  check(`${name}: es bleibt still und staut sich nichts`, during === before && (await level(page, 'noises')) === null, `${during - before} begonnen`);
  await page.keyboard.press('KeyM');
  check(`${name}: M holt den Ton zurück`, await until(page, async () => (await level(page, 'noises')) > 0.005, 4000));
  const after = await page.evaluate(() => window.started);
  check(`${name}: dabei bricht nichts los`, after - during <= 1, `${after - during} begonnen`);
  check(`${name}: keine Fehler`, seen.errors.length === 0, seen.errors.join(' | '));
  await page.context().close();
}

/** Browser ohne Web Audio: Das Spiel läuft trotzdem. */
async function silent() {
  const { page, seen } = await open({ viewport: { width: 640, height: 360 } }, () => { delete window.AudioContext; delete window.OfflineAudioContext; }, '?track=saltglass&rivals=0');
  await page.keyboard.down('KeyW');
  const drives = await until(page, () => page.evaluate(() => window.vibeZero.sim.speed > 50), 6000);
  await page.keyboard.press('KeyM'); await page.keyboard.press('KeyM');
  check('Ohne Web Audio: es fährt sich trotzdem, ohne Fehler', drives && seen.errors.length === 0, seen.errors.join(' | '));
  await page.context().close();
}

/** Fährt die Ereignisse ab. */
async function effects() {
  const { page, seen } = await open({ viewport: { width: 640, height: 360 } }, undefined, '?track=saltglass&rivals=3&class=medium');
  await record(page);
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowLeft');
  check('Klänge: Auswahl', ...(await heard(page, 'pick')));
  await page.keyboard.down('KeyW');
  const [lit, order] = await heard(page, 'lamp', 'go');
  check('Klänge: drei Lampen, dann Go', lit && order.endsWith('lamp,lamp,lamp,go'), order);
  await page.waitForTimeout(600);
  check('Klänge: das Triebwerk läuft', (await level(page, 'noises')) > 0.005);
  await page.keyboard.press('Space');
  check('Klänge: Boost', ...(await heard(page, 'boost')));
  await page.evaluate(() => { const { sim, field } = window.vibeZero; const gap = sim.track.zones.find((z) => z.kind === 'gap'); sim.placeAt(gap.s0 - 40, 0, 900 / 3.6); field.ships[0].placeAt(gap.s0 - 14, 0.5, 600 / 3.6); });
  check('Klänge: Landung, und ein Gegner explodiert', ...(await heard(page, 'land', 'blast')));
  await page.evaluate(() => { const { sim } = window.vibeZero; sim.placeAt(150, 0.6, 700 / 3.6); sim.push(0, 60); });
  check('Klänge: Bande', ...(await heard(page, 'wall')));
  await page.evaluate(() => { const { sim } = window.vibeZero; sim.placeAt(700, 0, 100); sim.hit(1, 30, 1); sim.energy = 20; });
  check('Klänge: Rempler und Warnung', ...(await heard(page, 'hit', 'warn')));
  await page.evaluate(() => { const { sim } = window.vibeZero; sim.placeAt(700, 0, 100); sim.energy = 5; });
  check('Klänge: letzte Warnung', ...(await heard(page, 'danger')));
  await page.evaluate(() => { const { sim } = window.vibeZero; sim.energy = 90; sim.lose('fall'); });
  check('Klänge: Explosion', ...(await heard(page, 'blast')));
  await until(page, () => page.evaluate(() => !window.vibeZero.sim.lost), 6000);
  await page.evaluate(() => { const { sim } = window.vibeZero; const pad = sim.track.zones.find((z) => z.kind === 'dash'); sim.placeAt(pad.s0 - 20, (pad.u0 + pad.u1) / 2, 150); });
  check('Klänge: Schubplatte', ...(await heard(page, 'dash')));
  // Drei Runden im Zeitraffer: immer kurz vor die Linie
  const line = () => page.evaluate(() => { const { sim } = window.vibeZero; window.played.length = 0; sim.energy = 90; sim.odometer = sim.nextLine - 60; sim.placeAt(sim.track.length - 60, 0, 200); sim.odometer = sim.nextLine - 60; });
  await page.evaluate(() => { window.vibeZero.sim.bestLap = 1; });
  await line();
  check('Klänge: Runde', ...(await heard(page, 'lap')));
  await line();
  check('Klänge: letzte Runde', ...(await heard(page, 'best')));
  await line();
  check('Klänge: Ziel', ...(await heard(page, 'finish')));
  // Was bei ausgeschaltetem Ton geschieht, darf beim Einschalten nicht auf einmal losbrechen
  await page.keyboard.press('KeyM'); await quiet(page);
  const late = await page.evaluate(async () => { const n = window.started; const { sim } = window.vibeZero; for (let i = 0; i < 6; i++) { sim.hit(1, 30, 1); await new Promise((r) => setTimeout(r, 60)); } return [window.played.splice(0).length, window.started - n]; });
  check('Klänge: ausgeschaltet sammelt sich nichts an', late[0] >= 5 && late[1] === 0, `${late[0]} verlangt, ${late[1]} begonnen`);
  check('Klänge: keine Fehler', seen.errors.length === 0, seen.errors.join(' | '));
  await page.context().close();
}

/** Rechnet alle Klänge aus: keiner fehlt, verzerrt oder endet mit einem Knacken. */
async function recipes() {
  const { page } = await open({}, undefined, BARE);
  const bad = await page.evaluate(async () => {
    const { SOUNDS, cook, noise } = await import('/src/audio/sounds.ts');
    const out = [];
    for (const rate of [48000, 32000]) for (const name of SOUNDS) {
      const data = (await cook(name, noise(new OfflineAudioContext(1, 1, rate)))).getChannelData(0);
      let peak = 0; let sum = 0; for (const v of data) { peak = Math.max(peak, Math.abs(v)); sum += v; }
      const end = Math.max(...data.slice(-Math.round(rate / 200)).map(Math.abs));
      if (!(peak > 0.15 && peak <= 1 && end < 0.005 && Math.abs(sum / data.length) < 0.005)) out.push(`${name} bei ${rate}: Spitze ${peak.toFixed(2)}, Ende ${end.toFixed(4)}`);
    }
    return out;
  });
  check('Klänge: alle sauber ausgerechnet', bad.length === 0, bad.join(' | '));
  // Neustart eine halbe Sekunde nach einer Explosion: Sie verklingt, und was danach kommt, ist wieder zu hören
  const [blast, rest, lamp] = await page.evaluate(async () => {
    const { Stock } = await import('/src/audio/sounds.ts'); const { Soundscape } = await import('/src/audio/soundscape.ts');
    const rate = 48000; const stock = new Stock(rate); await stock.fill();
    const context = new OfflineAudioContext(1, 2 * rate, rate); const sounds = new Soundscape(context, context.destination, stock);
    sounds.play('blast');
    void context.suspend(0.5).then(() => { sounds.hush(); void context.resume(); });
    void context.suspend(1.2).then(() => { sounds.play('lamp'); void context.resume(); });
    const data = (await context.startRendering()).getChannelData(0);
    return [[0.3, 0.5], [0.9, 1.2], [1.2, 1.4]].map(([from, to]) => Math.sqrt(data.slice(from * rate, to * rate).reduce((s, v) => s + v * v, 0) / ((to - from) * rate)));
  });
  check('Klänge: nach R verklingt die Explosion, die Lampen sind zu hören', blast > 0.05 && rest < blast / 100 && lamp > 0.02, [blast, rest, lamp].map((v) => v.toFixed(4)).join(' '));
  await page.context().close();
}

/** Spielt die Schleife jedes Stücks im Browser ab und vergleicht den Sprung mit der Stelle, an die er führt: Rechts der Naht muss es klingen wie dort. */
async function seam() {
  const { page } = await open({}, undefined, BARE);
  const songs = await page.evaluate(async () => { const { WORLDS } = await import('/src/worlds/index.ts'); return [...new Map(WORLDS.flatMap((w) => w.songs).map((s) => [s.url, s])).values()]; });
  for (const song of songs) {
    const r = await page.evaluate(async (song) => {
      const rate = 48000;
      const buffer = await new OfflineAudioContext(2, 1, rate).decodeAudioData(await (await fetch(song.url)).arrayBuffer());
      const offline = new OfflineAudioContext(2, rate * 4, rate);
      const source = Object.assign(offline.createBufferSource(), { buffer, loop: true, loopStart: song.from, loopEnd: song.to });
      source.connect(offline.destination);
      source.start(0, song.to - 2);
      const out = (await offline.startRendering()).getChannelData(0);
      const data = buffer.getChannelData(0);
      const compare = (a, b, n) => { let ab = 0, aa = 0, bb = 0; for (let i = 0; i < n; i++) { const p = out[a + i], q = data[b + i]; ab += p * q; aa += p * p; bb += q * q; } return ab / Math.sqrt(aa * bb); };
      // Größter Sprung von einem Abtastwert zum nächsten, an der Naht und in den Sekunden darum herum
      const step = (from, to) => { let m = 0; for (let i = from; i < to; i++) m = Math.max(m, Math.abs(out[i + 1] - out[i])); return m; };
      return {
        seconds: buffer.duration, after: compare(2 * rate, Math.round(song.from * rate), rate), twin: compare(2 * rate - 4800, Math.round(song.from * rate) - 4800, 4800),
        jump: step(2 * rate - 5, 2 * rate + 5), usual: step(0, 4 * rate - 2),
      };
    }, song);
    const name = `Naht von ${song.title}`;
    check(`${name}: Datei reicht über das Schleifenende hinaus`, r.seconds > song.to + 0.3, `${r.seconds.toFixed(2)} s`);
    check(`${name}: nach dem Sprung läuft es weiter wie an der Zielstelle`, r.after > 0.99, r.after.toFixed(4));
    check(`${name}: schon davor klingen beide Stellen gleich`, r.twin > 0.95, r.twin.toFixed(4));
    check(`${name}: kein Knacken`, r.jump < r.usual, `${r.jump.toFixed(3)}, größter Sprung im Umfeld ${r.usual.toFixed(3)}`);
  }
  await page.context().close();
}

/** Wechselt zwischen Tönen statt ganzer Stücke: Der eine geht, der andere kommt, dazwischen ist es nie still. Auch mitten in der Blende. */
async function change() {
  const { page, seen } = await open({}, undefined, BARE);
  await page.evaluate(async () => {
    const { Music } = await import('/src/audio/music.ts'); const { Speaker } = await import('/src/audio/speaker.ts');
    const tone = (title, hz) => { const n = 48000; const wav = new DataView(new ArrayBuffer(44 + n * 2)); const text = (at, s) => [...s].forEach((c, i) => wav.setUint8(at + i, c.charCodeAt(0)));
      text(0, 'RIFF'); wav.setUint32(4, 36 + n * 2, true); text(8, 'WAVEfmt '); wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true); wav.setUint32(24, n, true); wav.setUint32(28, n * 2, true); wav.setUint16(32, 2, true); wav.setUint16(34, 16, true); text(36, 'data'); wav.setUint32(40, n * 2, true);
      for (let i = 0; i < n; i++) wav.setInt16(44 + i * 2, 16000 * Math.sin((2 * Math.PI * hz * i) / n), true); return { title, url: URL.createObjectURL(new Blob([wav])), from: 0, to: 1, volume: 0.5 }; };
    window.tones = [tone('tief', 200), tone('hoch', 330)]; window.music = new Music(new Speaker()); window.music.choose([window.tones[0]]); window.music.start();
  });
  await page.keyboard.press('KeyP');
  check('Wechsel: das erste Stück spielt sofort in voller Lautstärke', await until(page, async () => (await level(page)) > 0.15, 4000));
  /** Hört so lange zu und schreibt mit, wie laut jedes Stück ist, das je begonnen hat. */
  const listen = (seconds) => page.evaluate(async (seconds) => {
    const log = []; const clock = window.ears[0].context;
    for (const end = clock.currentTime + seconds; clock.currentTime < end; await new Promise((r) => setTimeout(r, 40))) {
      log.push({ at: clock.currentTime, levels: window.ears.map((ear) => { const data = new Float32Array(ear.fftSize); ear.getFloatTimeDomainData(data); return Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length); }) });
    }
    return log;
  }, seconds);
  /** Der größte Sprung über das hinaus, was eine Blende von 2,5 s in der Zeit schafft. */
  const jump = (log) => Math.max(...log.slice(1).flatMap(({ at, levels }, i) => levels.map((v, k) => Math.abs(v - (log[i].levels[k] ?? 0)) - (at - log[i].at) * 0.36 / 2.5)));
  const least = (log) => Math.min(...log.map(({ levels }) => Math.hypot(...levels)));
  const told = (log) => `leiseste Stelle ${least(log).toFixed(3)}, größter Sprung ${jump(log).toFixed(3)}`;
  await page.evaluate(() => window.music.choose([window.tones[1]]));
  const once = await listen(3.3);
  const [old, fresh] = once.at(-1).levels;
  check('Wechsel: danach ist nur noch das zweite zu hören', old < 0.001 && fresh > 0.15, `${old.toFixed(4)}, ${fresh.toFixed(3)}`);
  check('Wechsel: dazwischen ist es nie still und nichts springt', least(once) > 0.1 && jump(once) < 0.03, told(once));
  await page.evaluate(() => window.music.choose([window.tones[0]]));
  const twice = await listen(1.2);
  await page.evaluate(() => window.music.choose([window.tones[1]])); // mitten in der Blende zurück
  twice.push(...await listen(3.3));
  const end = twice.at(-1).levels;
  check('Wechsel: auch mitten in der Blende springt nichts', least(twice) > 0.1 && jump(twice) < 0.03 && end.length === 4 && end[3] > 0.15 && Math.max(...end.slice(0, 3)) < 0.001, told(twice));
  check('Wechsel: keine Fehler', seen.errors.length === 0, seen.errors.join(' | '));
  await page.context().close();
}

const parts = {
  effects: [effects], keys: [keys], gamepad: [gamepad],
  touch: [direct, () => touch('Handy hochkant', { width: 390, height: 750 }), () => touch('Handy quer', { width: 844, height: 390 })],
  title: [
    () => title('Startbildschirm', { viewport: { width: 960, height: 540 } }, (page) => page.keyboard.press('Space')),
    () => title('Startbildschirm am Handy', { viewport: { width: 390, height: 750 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, (page) => page.touchscreen.tap(190, 300)),
  ],
  early: [
    () => early('Früh aus, vor dem Start', async (page) => { await page.keyboard.press('KeyM'); await page.keyboard.down('KeyW'); }),
    () => early('Früh aus, gleich danach', async (page) => { await page.keyboard.down('KeyW'); await page.waitForTimeout(120); await page.keyboard.press('KeyM'); }),
  ],
  change: [change], silent: [silent], seam: [seam], recipes: [recipes],
};
const only = process.argv[2];
const jobs = Object.entries(parts).filter(([name]) => !only || name === only).flatMap(([, list]) => list);
try {
  // Vier auf einmal. Alle zusammen überlasten den Rechner, dann kommt der Ton zu spät und jedes Mal scheitert etwas anderes
  await Promise.all(Array.from({ length: 4 }, async () => { for (let job; (job = jobs.shift());) await job(); }));
} finally {
  await browser.close();
}
console.log(failed ? `${failed} Fehler` : 'alles in Ordnung');
process.exitCode = failed ? 1 : 0;
