// Fährt nur mit Fingern auf einem nachgestellten Handy: eine Runde Zeitfahren, dann alle Funktionen, ein Rennen und das Drehen.
// node scripts/e2e-touch.mjs portrait|landscape [runde|griffe]   (BASE_URL überschreibt die Adresse, SCHOTT=ordner legt Bilder ab)
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:5188';
// TRACK=mirage prüft auf der zweiten Strecke. Mit Angabe fällt die Auswahl weg, die prüft e2e-choose.mjs
const track = `&track=${process.env.TRACK ?? 'saltglass'}`;
const upright = process.argv[2] !== 'landscape';
const part = process.argv[3];
const [W, H] = upright ? [390, 750] : [844, 340];
const REACH = 48;
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FEHL'} ${name} ${detail}`); };
try {
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const cdp = await context.newCDPSession(page);
  const enter = async (choice) => {
    await page.goto(`${base}/?level=4&class=${choice}${track}`);
    await page.waitForFunction(() => window.vibeZero?.renderer.info.render.frame > 3, null, { timeout: 30000 });
  };
  await enter('solo');

  // Finger: jeder hat eine Nummer, die Liste geht als Ganzes an den Browser
  const fingers = new Map();
  const send = (type, points = [...fingers.values()]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const down = (id, x, y) => { fingers.set(id, { id, x, y }); return send('touchStart'); };
  const move = (id, x) => { fingers.get(id).x = x; return send('touchMove'); };
  // „touchEnd“ will genau die Finger, die gehen
  const up = (id) => { const gone = fingers.get(id); fingers.delete(id); return send('touchEnd', [gone]); };
  const at = (name) => page.evaluate((n) => { const r = document.querySelector(`[data-pad='${n}']`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height }; }, name);
  const tap = async (name, ms = 60) => { const p = await at(name); await down(9, p.x, p.y); await page.waitForTimeout(ms); await up(9); await page.waitForTimeout(60); };
  const read = () => page.evaluate(() => {
    const { sim, race } = window.vibeZero; const g = document.querySelector('#game').dataset;
    return { v: sim.speed * 3.6, e: sim.energy, steer: sim.steer, lean: sim.lean, drift: sim.drift, boost: sim.boosting, lap: sim.lap, lastLap: sim.lastLap, lost: sim.lost, laps: sim.lapTime, phase: race.phase, clock: race.clock, flags: { ...g }, scale: visualViewport.scale, scroll: scrollY };
  });
  const shot = async (name) => { if (process.env.SCHOTT) await page.screenshot({ path: `${process.env.SCHOTT}/${upright ? 'portrait' : 'landscape'}-${name}.png`, scale: 'css' }); };

  const a = await read();
  check('Handy erkannt', a.flags.device === 'touch' && a.flags.deck === String(upright), `${a.flags.device}, ${a.flags.layout}, Bedienfeld ${a.flags.deck}`);
  for (const [name, least] of [['go', 72], ['brake', 48]]) {
    const p = await at(name);
    check(`${name} groß genug`, p.w >= least && p.h >= (name === 'go' ? 68 : 48), `${p.w.toFixed(0)} x ${p.h.toFixed(0)}`);
  }
  const gap = await page.evaluate(() => {
    const hex = (n) => { const r = document.querySelector(n).getBoundingClientRect(); return [[27, 3], [73, 3], [97, 46], [73, 89], [27, 89], [3, 46]].map(([x, y]) => [r.x + (x / 100) * r.width, r.y + (y / 92) * r.height]); };
    const line = (h) => h.flatMap((p, i) => { const q = h[(i + 1) % 6]; return Array.from({ length: 12 }, (_, k) => [p[0] + ((q[0] - p[0]) * k) / 12, p[1] + ((q[1] - p[1]) * k) / 12]); });
    let least = 1e9; for (const p of line(hex('.go'))) for (const q of line(hex('.brake'))) least = Math.min(least, Math.hypot(p[0] - q[0], p[1] - q[1])); return least;
  });
  check('Abstand Boost und Bremse', gap >= 12, `${gap.toFixed(0)} px`);

  await shot('start');
  const green = () => page.waitForFunction(() => window.vibeZero.race.phase === 'green', null, { timeout: 8000 });
  const launch = async () => { await tap('go'); await green(); };
  await launch();
  await page.waitForTimeout(700);
  const b = await read();
  check('Start gibt Gas', b.v > 60 && b.flags.stand === 'run', `${b.v.toFixed(0)} km/h`);

  // Eine Runde: Ein Fahrer im Kopf sagt in jedem Bild, wohin, gelenkt wird nur mit dem Finger
  let latest = null; let wake = () => {}; let flying = 0;
  await page.exposeFunction('tell', (w) => { latest = w; wake(); });
  const fly = (sent) => { flying++; void sent.catch(() => {}).finally(() => { flying--; }); };
  await page.evaluate(async () => {
    // Er schaut ein Drittel einer Sekunde voraus und hält sich in der Mitte, wie jemand, der das Spiel gerade kennenlernt
    const { Autopilot } = await import('/src/sim/autopilot.ts');
    const { sim } = window.vibeZero;
    const mind = new Autopilot(sim, { boost: true });
    const out = { steer: 0, throttle: 0, brake: 0, leanLeft: false, leanRight: false, drift: false, boost: false };
    const wish = () => { mind.read(out); return { steer: out.steer, lean: Number(out.leanRight) - Number(out.leanLeft), boost: out.boost, lap: sim.lap, lost: Boolean(sim.lost), brake: out.brake, s: sim.local.s }; };
    const each = () => { window.tell(wish()); requestAnimationFrame(each); };
    each();
  });
  const zone = await at('steer');
  const x0 = zone.x; const y0 = upright ? zone.y : H - 90;
  const go = await at('go');
  await down(1, x0, y0);
  if (part !== 'griffe') {
  let laps = 0; let falls = 0; let pressed = 0; let boosts = 0; let both = 0; let leans = 0; let steps = 0; const from = Date.now();
  while (Date.now() - from < 75000) {
    if (!latest) await new Promise((done) => { wake = done; });
    const w = latest;
    latest = null;
    if (flying > 2 && !w.lost && w.lap < 2) continue;
    steps++;
    if (w.lost) { falls++; console.log(`     gestürzt bei Meter ${w.s.toFixed(0)}`); break; }
    if (w.lap > 1) { laps++; break; }
    const m = Math.sign(w.steer) * (w.steer ? 0.05 + 0.95 * Math.abs(w.steer) ** (1 / 1.3) : 0);
    const lean = w.lean && Math.sign(w.steer) === w.lean;
    if (lean) leans++;
    fly(move(1, x0 + (lean ? w.lean * 1.42 : m) * REACH));
    if (pressed && Date.now() - pressed > 80) { fly(up(2)); pressed = 0; } else if (w.boost && !pressed) { fly(down(2, go.x, go.y)); pressed = Date.now(); boosts++; if (Math.abs(m) > 0.1) both++; }
    if (steps === 60) await shot('fahrt');
  }
  while (flying) await page.waitForTimeout(20);
  if (pressed) await up(2);
  const c = await read();
  check('Eine Runde nur mit dem Finger, ohne Sturz', laps === 1 && falls === 0, `${c.lastLap.toFixed(2)} s, ${(steps / ((Date.now() - from) / 1000)).toFixed(0)} Fingerzüge je s`);
  // Etwa ein Siebtel mehr, als der Fahrer allein braucht
  const limit = process.env.TRACK === 'mirage' ? 55 : 50;
  check(`unter ${limit} s`, c.lastLap > 0 && c.lastLap < limit);
  check('Boost, auch beim Lenken', boosts > 0 && both > 0, `${boosts} mal, davon ${both} beim Lenken`);
  }
  if (part !== 'runde') {
  // Nach einer Runde ist das Zeitfahren im Ziel, für die Griffe braucht es eine neue Fahrt
  if (!part) { await up(1); await page.evaluate(() => window.vibeZero.restart(true)); await page.waitForTimeout(200); await launch(); await down(1, x0, y0); }
  await page.waitForTimeout(1500);
  // Vom Finger bis zur Zündung, im Bildtakt gemessen
  await page.waitForFunction(() => !window.vibeZero.sim.boosting && window.vibeZero.sim.energy > 20, null, { timeout: 5000 }).catch(() => {});
  await page.evaluate(() => { const { sim } = window.vibeZero; window.lag = new Promise((done) => window.addEventListener('pointerdown', () => { const from = performance.now(); const look = () => (sim.boosting ? done(performance.now() - from) : performance.now() - from > 1000 ? done(-1) : requestAnimationFrame(look)); look(); }, { once: true })); });
  await down(2, go.x, go.y);
  const lag = await page.evaluate(() => window.lag);
  await up(2);
  check('Boost zündet sofort', lag >= 0 && lag < 60, `${lag.toFixed(0)} ms`);

  // Einzelne Griffe
  await move(1, x0 + 1.42 * REACH); await page.waitForTimeout(150);
  const lean = await read();
  check('Ganz außen kommt der Seitenschub', lean.lean > 0.3 && lean.flags.stand === 'run', lean.lean.toFixed(2));
  await move(1, x0 + 200); await page.waitForTimeout(40);
  await move(1, x0 + 200 - 2.5 * REACH); await page.waitForTimeout(160);
  const back = await read();
  check('Zurück ohne langen Weg: Aufsetzpunkt wandert mit', back.steer < -0.5, back.steer.toFixed(2));
  await move(1, x0 + 200 - 1.5 * REACH); await page.waitForTimeout(80);
  const rail = await page.evaluate(() => { const r = document.querySelector('.knob').getBoundingClientRect(); return r.x + r.width / 2; });
  check('Schiene und Knopf bleiben unter dem Daumen', Math.abs(rail - (x0 + 200 - 1.5 * REACH)) < 3, `${rail.toFixed(0)} statt ${(x0 + 200 - 1.5 * REACH).toFixed(0)}`);
  // Pause: erst die Taste, dann eins der Worte bei den Daumen
  const word = async (name) => { const p = await page.evaluate((n) => { const e = [...document.querySelectorAll('#pads .choices button')].find((x) => x.textContent === n); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, name); await down(8, p.x, p.y); await page.waitForTimeout(60); await up(8); await page.waitForTimeout(150); };
  await tap('pause'); await page.waitForTimeout(150);
  const held = await read(); await page.waitForTimeout(300); const pauseKey = await at('go');
  check('die Pausentaste hält an, die große Taste führt zurück', held.flags.stand === 'menu' && held.flags.panel === 'pause' && (await read()).clock === held.clock && pauseKey.w >= 72 && (await page.textContent('.go b')) === 'Resume', held.flags.stand);
  await shot('pause');
  await tap('go'); await page.waitForTimeout(1900); check('danach geht es weiter', (await read()).clock > held.clock);
  await tap('pause'); await page.waitForTimeout(150); await word('Restart');
  const home = await read();
  check('„Restart“ bringt zum Start', home.v < 1 && home.flags.stand === 'wait', home.flags.stand);
  await up(1);
  await launch(); await page.waitForTimeout(2600);
  const brake = await at('brake');
  await page.evaluate(() => { const { sim } = window.vibeZero; sim.placeAt(sim.local.s, 0, sim.speed); }); // aus der Mitte, sonst bremst die Bande
  await down(1, x0, y0); await move(1, x0 + 0.7 * REACH); await page.waitForTimeout(50);
  const v0 = (await read()).v;
  await down(3, brake.x, brake.y); await page.waitForTimeout(300);
  const drift = await read();
  check('Bremse mit Lenken: Drift, ohne zu bremsen', drift.drift > 0.4 && drift.v > v0 * 0.93, `Drift ${drift.drift.toFixed(2)}, ${v0.toFixed(0)} -> ${drift.v.toFixed(0)} km/h`);
  await up(3); await move(1, x0); await page.waitForTimeout(60);
  const v1 = (await read()).v;
  await down(3, brake.x, brake.y); await page.waitForTimeout(400);
  const slow = await read();
  check('Bremse geradeaus: bremst', slow.v < v1 * 0.9 && slow.drift < 0.4, `${v1.toFixed(0)} -> ${slow.v.toFixed(0)} km/h`);
  // In der Luft: Drift halten darf nicht nach unten drücken, sondern gleitet
  await up(3); await move(1, x0 + 0.7 * REACH); await page.waitForTimeout(60); await down(3, brake.x, brake.y); await page.waitForTimeout(150);
  const flight = await page.evaluate(async () => {
    const { sim } = window.vibeZero; const wait = () => new Promise((done) => setTimeout(done, 100));
    let seen; sim.step = (input) => { seen = { drift: input.drift, brake: input.brake }; }; // die Physik steht so lange
    await wait(); const ground = seen;
    Object.defineProperty(sim, 'grounded', { get: () => false, set() {}, configurable: true });
    await wait(); const air = seen;
    delete sim.grounded; sim.grounded = true; delete sim.step;
    return { ground, air };
  });
  check('Abheben im Drift: gleiten statt sinken', flight.ground.drift && !flight.air.drift && flight.air.brake === 1, JSON.stringify(flight.air));
  await move(1, x0); await up(3); await page.waitForTimeout(400); await down(3, brake.x, brake.y); await page.waitForTimeout(300);
  // Der Browser nimmt die Finger weg, etwa bei einem Anruf
  const prior = await read();
  await send('touchCancel', []); fingers.clear(); await page.waitForTimeout(400);
  const free = await read();
  check('Anruf: keine Taste hängt', free.v > prior.v * 1.05 && Math.abs(free.steer) < 0.05, `${prior.v.toFixed(0)} -> ${free.v.toFixed(0)} km/h`);

  await page.evaluate(() => window.dispatchEvent(new Event('blur'))); await page.waitForTimeout(500);
  const gone = await read();
  await tap('go'); await page.waitForTimeout(2400);
  const again = await read();
  check('Weggewischt: Das Rennen wartet, danach gibt er wieder Gas', gone.flags.panel === 'pause' && again.flags.panel === 'none' && again.v > gone.v * 0.98 && again.clock > gone.clock, `${gone.v.toFixed(0)} -> ${again.v.toFixed(0)} km/h`);

  await enter('medium');
  await tap('go');
  const lamp = await read();
  check('Rennen: Start löst die Ampel aus', lamp.phase === 'lights' && lamp.flags.race === 'true', lamp.phase);
  await green();
  await page.waitForTimeout(600);
  const before = await read();
  const turned = await (async () => {
    await page.evaluate(() => {
      window.fits = new Promise((done) => { const t0 = performance.now(); let turned = 0; const look = () => {
        const c = document.querySelector('#view'); const s = document.querySelector('#stage'); const now = performance.now();
        if (!turned && innerWidth > innerHeight !== (window.wasWide ??= innerWidth > innerHeight)) turned = now;
        if (turned && Math.abs(c.width / c.height - s.clientWidth / s.clientHeight) < 0.01) done(now - turned); else if (now - t0 > 5000) done(-1); else requestAnimationFrame(look); }; window.wasWide = innerWidth > innerHeight; look(); });
    });
    await page.setViewportSize({ width: H === 340 ? 390 : 844, height: H === 340 ? 750 : 340 });
    return page.evaluate(() => window.fits);
  })();
  await page.waitForTimeout(300);
  const after = await read();
  check('Drehen in der Fahrt', turned >= 0 && turned < 500 && after.clock > before.clock && after.flags.layout !== before.flags.layout, `${turned.toFixed(0)} ms, ${before.flags.layout} -> ${after.flags.layout}, Uhr ${before.clock.toFixed(1)} -> ${after.clock.toFixed(1)}`);
  await shot('gedreht');
  // Ziel: kurz davor setzen, dann zurück in die Aufstellung
  await page.evaluate(() => { const { sim, race } = window.vibeZero; sim.odometer += race.laps * sim.track.length; });
  await page.waitForFunction(() => document.querySelector('#game').dataset.stand === 'menu', null, { timeout: 6000 }); await page.waitForTimeout(1100);
  const idle = await page.evaluate(() => ['.steer', '.brake'].every((s) => getComputedStyle(document.querySelector(s)).visibility === 'hidden'));
  await shot('ziel');
  await tap('go'); await page.waitForTimeout(150);
  const next = await read();
  const words = await page.evaluate(() => [...document.querySelectorAll('.word')].every((w) => getComputedStyle(w).display !== 'none'));
  check('Im Ziel führt die große Taste wieder zur Aufstellung', idle && next.flags.stand === 'wait' && next.phase === 'grid' && words, next.phase);
  await page.keyboard.press('KeyR'); await page.waitForTimeout(150);
  const keys = await read();
  const hidden = await page.evaluate(() => getComputedStyle(document.querySelector('#pads')).display === 'none');
  check('Taste gedrückt: Bedienfeld weg', keys.flags.device === 'keys' && hidden && keys.flags.deck === 'false');
  await page.waitForTimeout(4300);
  check('Tastaturhilfe im Stand', (await read()).flags.help === 'true');
  await shot('tasten');
  await down(5, 100, 100); await up(5); await page.waitForTimeout(100);
  const touch = await read();
  check('Berührt: wieder Touch', touch.flags.device === 'touch');
  // Mit der Tastatur losfahren und mitten in der Fahrt zum Finger greifen
  await enter('solo'); await page.keyboard.press('KeyR'); await page.waitForTimeout(100);
  await page.keyboard.down('KeyW'); await green(); await page.waitForTimeout(900); await page.keyboard.up('KeyW');
  await down(5, 100, 100); await up(5); await page.waitForTimeout(80);
  const mid = await read(); await page.waitForTimeout(500);
  const on = await read();
  check('Von der Tastatur zum Finger: Gas bleibt', mid.flags.device === 'touch' && on.v > mid.v * 1.1, `${mid.v.toFixed(0)} -> ${on.v.toFixed(0)} km/h`);
  // Explosion im Zeitfahren: danach wartet Start. Nach einem Sturz geht es gleich weiter
  await page.evaluate(() => { const { sim } = window.vibeZero; sim.energy = 0; sim.lose('energy'); });
  await page.waitForFunction(() => window.vibeZero.sim.speed < 1 && !window.vibeZero.blast.active, null, { timeout: 4000 }); await page.waitForTimeout(500);
  const wreck = await read();
  check('Nach der Explosion wartet Start', wreck.v < 1 && wreck.flags.stand === 'wait', wreck.flags.stand);
  await launch(); await page.waitForTimeout(800);
  await page.evaluate(() => window.vibeZero.sim.lose('fall')); await page.waitForTimeout(2300);
  const fell = await read();
  check('Nach einem Sturz geht es gleich weiter', fell.flags.stand === 'run' && fell.v > 60, `${fell.v.toFixed(0)} km/h`);
  for (let i = 0; i < 4; i++) { await down(5, 60, 60); await up(5); }
  }
  const end = await read();
  check('Nichts gezoomt oder gescrollt', end.scale === 1 && end.scroll === 0);
  check('Keine Fehler', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
