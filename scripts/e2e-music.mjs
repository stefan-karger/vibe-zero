// Prüft die Musik in Chrome: Laden erst nach dem Start, M und das Symbol am Handy, Merken, verdeckter Tab und die Naht der Schleife.
// Braucht laufendes npm run dev. node scripts/e2e-music.mjs
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL ?? 'http://localhost:5188';
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = 0;
const check = (name, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FEHL'} ${name}${more ? `  (${more})` : ''}`); };

/** Hört am Ausgang mit und zählt die Abrufe des Stücks. */
async function open(options, before = () => {}) {
  const context = await browser.newContext(options);
  await context.addInitScript(before);
  await context.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (to, ...rest) {
      if (to === this.context.destination && this.context instanceof AudioContext) {
        const ear = this.context.createAnalyser();
        connect.call(this, ear);
        window.ear = ear;
      }
      return connect.call(this, to, ...rest);
    };
  });
  const page = await context.newPage();
  const seen = { songs: 0, errors: [] };
  page.on('request', (r) => { if (r.url().includes('.mp3') && r.resourceType() === 'fetch') seen.songs++; });
  page.on('pageerror', (e) => seen.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') seen.errors.push(m.text()); });
  await page.goto(`${base}/`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.vibeZero);
  return { page, seen };
}
/** Lautstärke am Ausgang. Angehalten: null. */
const level = (page) => page.evaluate(() => {
  if (!window.ear || window.ear.context.state !== 'running') return null;
  const data = new Float32Array(window.ear.fftSize);
  window.ear.getFloatTimeDomainData(data);
  return Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length);
});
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
  const said = await until(page, async () => (await page.textContent('[data-hud=message]')) === 'Music off', 2000);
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
}

/** Mit Gamepad ändert M nichts an der Anordnung, und ohne Tastendruck geht der Ton trotzdem an. */
async function gamepad() {
  const { page, seen } = await open({ viewport: { width: 960, height: 540 } }, () => {
    const pad = { connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    window.pad = pad;
    navigator.getGamepads = () => [pad];
  });
  await page.evaluate(() => { window.pad.buttons[0] = { pressed: true, value: 1 }; });
  await page.waitForTimeout(3000);
  await page.evaluate(() => { window.devices = []; new MutationObserver(() => window.devices.push(document.querySelector('#game').dataset.device)).observe(document.querySelector('#game'), { attributeFilter: ['data-device'] }); });
  check('Gamepad: die Datei ist da', seen.songs === 1);
  await page.keyboard.press('KeyM');
  const said = await until(page, async () => (await page.textContent('[data-hud=message]')) === 'Music off', 2000);
  check('Gamepad: M schaltet aus, ohne alles neu anzuordnen', said && await quiet(page) && (await page.evaluate(() => window.devices.length)) === 0);
  await page.keyboard.press('KeyM');
  check('Gamepad: und wieder ein', await plays(page));
  check('Gamepad: keine Fehler', seen.errors.length === 0, seen.errors.join(' | '));
}

async function touch(name, viewport) {
  const { page, seen } = await open({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 3 });
  await page.touchscreen.tap(...(await middle(page, '.go')));
  check(`${name}: nach „Start“ spielt sie`, await plays(page));
  const spot = await middle(page, '.music');
  check(`${name}: das Symbol liegt frei`, await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-pad]')?.dataset.pad === 'music', spot));
  await page.touchscreen.tap(...spot);
  check(`${name}: das Symbol hält sie an und ist durchgestrichen`, await quiet(page) && await page.isVisible('.music .mute:not(.under)') && !(await page.isVisible('.music .loud:not(.under)')));
  await page.touchscreen.tap(...spot);
  check(`${name}: und schaltet sie wieder ein`, await plays(page));
  check(`${name}: keine Fehler`, seen.errors.length === 0, seen.errors.join(' | '));
}
const middle = async (page, name) => { const b = await page.locator(name).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };

/** Spielt die Schleife im Browser ab und vergleicht den Sprung mit der Stelle, an die er führt: Rechts der Naht muss es klingen wie dort. */
async function seam() {
  const { page } = await open({ viewport: { width: 640, height: 360 } });
  const r = await page.evaluate(async () => {
    const { NEON_VELOCITY: song } = await import('/src/game/music.ts');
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
  });
  check('Naht: Datei reicht über das Schleifenende hinaus', r.seconds > 144.2, `${r.seconds.toFixed(2)} s`);
  check('Naht: nach dem Sprung läuft es weiter wie an der Zielstelle', r.after > 0.99, r.after.toFixed(4));
  check('Naht: schon davor klingen beide Stellen gleich', r.twin > 0.95, r.twin.toFixed(4));
  check('Naht: kein Knacken', r.jump < r.usual, `${r.jump.toFixed(3)}, größter Sprung im Umfeld ${r.usual.toFixed(3)}`);
}

try {
  await Promise.all([keys(), gamepad(), touch('Handy hochkant', { width: 390, height: 750 }), touch('Handy quer', { width: 844, height: 390 }), seam()]);
} finally {
  await browser.close();
}
console.log(failed ? `${failed} Fehler` : 'alles in Ordnung');
process.exitCode = failed ? 1 : 0;
