// Prüft das Zeitfahren: Ampel, eine Runde, Bestzeit, und dass ihr Geist beim nächsten Mal dieselbe Runde fährt.
// Gefahren wird im Zeitraffer, am Steuer sitzt der Fahrer der Gegner.
// node scripts/e2e-ghost.mjs   (BASE_URL überschreibt die Adresse, TRACK=mirage die Strecke)
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:5188';
const world = process.env.TRACK ?? 'saltglass';
const other = world === 'mirage' ? 'saltglass' : 'mirage';
const KEY = `vibe-zero.trial.${world}.v1`;
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FEHL'} ${name} ${detail}`); };
const errors = [];
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(() => { try { localStorage.setItem('vibe-zero.choice.v1', 'solo'); } catch { /* gesperrt */ } });
  /** `share` = Tempo als Anteil der Spitze. */
  const open = async (glider, share, track = world) => {
    await page.goto(`${base}/?track=${track}&glider=${glider}&freeze&level=4`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.vibeZero?.run, null, { timeout: 60000 });
    await page.evaluate(async (share) => {
      const { InputReader } = await import('/src/game/input.ts');
      const { Driver, courseOf } = await import('/src/sim/driver.ts');
      const { sim, race } = window.vibeZero;
      const options = { boost: true };
      const driver = new Driver(sim, courseOf(sim.track, sim.params), options);
      window.pace = (share) => { options.speedLimit = sim.params.maxSpeed * share; options.boost = share > 0.97; };
      window.pace(share);
      InputReader.prototype.drive = (out) => { if (race.phase === 'grid') driver.reset(); driver.read(out); out.throttle = window.idle ? 0 : race.phase === 'grid' ? 1 : out.throttle; };
      window.idle = true;
      window.vibeZero.step(0.1);
    }, share);
  };
  const read = () => page.evaluate((key) => {
    const { race, me, ghost, sim, field, ship } = window.vibeZero;
    const text = (n) => document.querySelector(`[data-hud='${n}']`).textContent;
    const shown = (q) => getComputedStyle(document.querySelector(q)).visibility === 'visible';
    let saved = null;
    try { saved = localStorage.getItem(key); } catch { /* gesperrt */ }
    return {
      phase: race.phase, clock: race.clock, laps: race.laps, racers: race.order.length, finish: me.finish, best: ghost.best?.time ?? 0, glider: ghost.best?.glider, target: ghost.target,
      seen: ghost.objects.map((o) => o.visible), form: ghost.hologram.form.name, apart: ghost.at ? ghost.at.distanceTo(ship.position) : -1, on: ghost.at !== null, way: sim.distance, v: sim.speed * 3.6, crowd: field.fleet.object.visible,
      saved, mode: text('mode'), lap: text('lap'), gap: text('gap'), hint: text('choiceHint'), result: text('result'), detail: text('resultDetail'), time: text('time'), bestText: text('best'),
      versus: document.querySelector('#game').dataset.versus, done: shown('.results .call'), rows: [...document.querySelectorAll('.results g > g')].filter((r) => r.style.display !== 'none').length, place: shown('.rank'), gapShown: shown('.versus .rank'),
    };
  }, KEY);
  const run = (seconds) => page.evaluate((s) => { window.vibeZero.run(s); window.vibeZero.step(0.1); }, seconds);
  /** Von der Aufstellung bis eine Sekunde hinter das Ziel. */
  const lap = async () => {
    await page.evaluate(() => { window.idle = false; for (let i = 0; i < 1000 && !window.vibeZero.me.finish; i++) window.vibeZero.run(0.1); window.vibeZero.step(1); });
    return read();
  };
  const restart = () => page.evaluate(() => { window.idle = true; window.vibeZero.restart(); window.vibeZero.step(0.1); });

  await open('limelight', 0.93);
  const a = await read();
  check('allein in der Aufstellung, noch keine Bestzeit', a.phase === 'grid' && a.racers === 1 && a.laps === 1 && !a.crowd && a.best === 0 && a.saved === null && a.mode === 'Time trial' && a.lap === '');
  check('der Hinweis lädt zur ersten Zeit ein', a.hint === 'Hit the throttle to set a time', a.hint);
  await page.evaluate(() => { window.idle = false; }); await run(1.2);
  const lights = await read();
  check('Gas schaltet die Ampel ein, bis Grün steht alles still', lights.phase === 'lights' && lights.v < 1);
  await run(4);
  const first = await read();
  check('ohne Bestzeit fährt kein Geist mit', first.phase === 'green' && first.v > 300 && !first.on && !first.seen.some(Boolean) && first.versus === 'none' && !first.gapShown && !first.place);
  const one = await lap();
  check('nach einer Runde ist Schluss', one.finish > 25 && one.done && one.rows === 0, one.finish.toFixed(3));
  check('die erste Zeit ist die Bestzeit und liegt samt Fahrt im Speicher', one.result === 'New record' && one.best === one.finish && one.detail.includes('Now beat your ghost') && one.saved?.length > 20000 && one.saved.length < 200000, `${one.detail}, ${(one.saved?.length / 1024).toFixed(0)} KB`);
  await run(3);
  check('im Ziel bleibt die Uhr stehen', (await read()).time === one.time);

  await open('undertow', 0.99);
  const b = await read();
  check('nach dem Neuladen wartet der Geist', b.target === one.finish && b.bestText === one.time && b.hint === 'Hit the throttle to race your ghost' && !b.seen.some(Boolean), b.hint);
  await page.evaluate(() => { window.idle = false; }); await run(9);
  const c = await read();
  check('er fährt im Gleiter der Bestzeit mit', c.on && c.form === 'Limelight' && c.glider === 'limelight' && c.gapShown && !c.place, `${c.apart.toFixed(0)} m entfernt`);
  const sum = c.gap.replace('\u2212', '-');
  check('Vorzeichen und Farbe des Abstands passen zusammen', /^[+\u2212]\d+\.\d\d$/.test(c.gap) && (Number(sum) > 0 ? c.versus === 'behind' : c.versus === 'ahead'), c.gap);
  // Von Hand nachgerechnet: Wann war der Geist dort, wo der Spieler jetzt ist?
  const real = await page.evaluate(async () => {
    const { ghost, race, sim } = window.vibeZero; const { data } = ghost.best; const WAY = 11; const SIZE = 12;
    let i = 0; while (data[(i + 1) * SIZE + WAY] <= sim.distance) i++;
    const [p, q] = [data[i * SIZE + WAY], data[(i + 1) * SIZE + WAY]];
    return { hand: race.clock - (i + (sim.distance - p) / (q - p)) * 0.05, said: ghost.gap(sim, race.clock) };
  });
  check('der Abstand stimmt', Math.abs(real.hand - real.said) < 0.002, `${real.hand.toFixed(3)} und ${real.said.toFixed(3)} s`);
  const two = await lap();
  // Aus den gezeigten Zeiten gerechnet, sonst ginge die Rechnung auf dem Bildschirm nicht auf
  const shown = ([one.finish, two.finish].map((t) => Math.round(t * 1000)).reduce((x, y) => x - y) / 1000).toFixed(3);
  check('schneller: neuer Rekord mit Vorsprung', two.finish < one.finish && two.result === 'New record' && two.best === two.finish && two.versus === 'ahead' && two.detail.includes(`${shown} s faster than your ghost`), two.detail);
  await restart();
  const d = await read();
  check('danach steht der neue Geist bereit', d.phase === 'grid' && d.target === two.finish && d.versus === 'none' && !d.done);
  await page.evaluate(() => window.pace(0.9));
  const three = await lap();
  check('langsamer: die Bestzeit bleibt', three.finish > two.finish && three.result === 'Finished' && three.best === two.finish && three.saved === two.saved && three.versus === 'behind' && three.detail.includes('slower than your ghost'), three.detail);
  check('der Geist ist im Ziel verschwunden', !three.on && !three.seen.some(Boolean));

  // Sturz: Die Uhr läuft weiter, es geht hinter der Stelle weiter
  await restart(); await page.evaluate(() => { window.idle = false; }); await run(8);
  await page.evaluate(() => window.vibeZero.sim.lose('fall')); await run(2.2);
  const e = await read();
  check('nach einem Sturz geht es weiter, die Uhr läuft mit', e.phase === 'green' && e.v > 300 && e.clock > 6, `${e.v.toFixed(0)} km/h`);
  await page.evaluate(() => window.vibeZero.sim.damage(1000)); await run(3);
  check('ohne Energie steht er wieder in der Aufstellung', ['grid', 'lights'].includes((await read()).phase));

  await restart(); await page.keyboard.press('ArrowRight'); await run(0.2);
  const race = await read();
  check('im Rennen ist der Geist weg und das Feld da', race.racers === 20 && race.laps === 3 && race.crowd && race.target === 0 && race.mode === 'Lap' && race.lap === '1/3' && race.place && !race.gapShown);
  await page.keyboard.press('ArrowLeft'); await run(0.2);
  check('zurück im Zeitfahren ist er wieder da', (await read()).target === two.finish);

  await open('limelight', 1, other);
  check('jede Strecke hat ihre eigene Bestzeit', (await read()).best === 0);
  // Kaputter Speicher darf nichts verhindern
  await page.evaluate((key) => localStorage.setItem(key, '{"time":3,"glider":"x","length":1,"data":"AAAA"}'), KEY);
  await open('limelight', 1);
  check('Unlesbares im Speicher zählt nicht', (await read()).best === 0);
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('gesperrt'); } }));
  await open('limelight', 1);
  await page.evaluate(() => { window.idle = true; }); await page.keyboard.press('ArrowLeft'); await run(0.1); await page.keyboard.press('ArrowLeft'); await run(0.2);
  const four = await lap(); await restart();
  const kept = await read();
  check('ohne Speicher gilt die Bestzeit für diesen Besuch', four.result === 'New record' && kept.target === four.finish);
  check('keine Fehler in der Konsole', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
}
process.exitCode = failed ? 1 : 0;
