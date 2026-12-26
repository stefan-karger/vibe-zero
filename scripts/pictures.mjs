// Erzeugt die Bilder fürs README: Titelbild, vier Augenblicke eines Rennens, die Karten, den Zwischenstand und die Siegerehrung des Cups, das Zeitfahren gegen den Geist, die Auswahl der Strecke und des Gleiters, je vier Stellen aller Strecken, Handys, alle Gleiter im Studio, die Pläne aller Strecken.
// node scripts/pictures.mjs [titel] [rennen] [cup] [zeitfahren] [auswahl] [umsteigen] [strecke] [polar] [wueste] [stahlwerk] [handy] [gleiter] [plan]   ohne Angabe alle. Braucht laufendes npm run dev, Chrome und ImageMagick (magick)
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { inHangar, last, next, toCards, toTracks } from './flow.mjs';

const base = process.env.BASE_URL ?? 'http://localhost:5188';
const wanted = process.argv.slice(2);
const want = (name) => !wanted.length || wanted.includes(name);
/** Sekunden nach dem Zünden der Ampel. Der ruhige Autopilot bleibt mitten im Feld, der schnelle fährt vorneweg. Beide fahren jedes Mal gleich. */
const FIELD = '?track=saltglass&auto=calm&rivals=19&class=medium';
const FAST = '?track=saltglass&auto&rivals=19&class=hard';
const DESERT = '?track=mirage&auto=calm&rivals=19&class=medium';
const TITLE = 17.36;
const RACE = [2.4, 5.6, 18.4];
const WIN = 124;
const TRACK = [12, 18.4, 31.2, 34.4];
/** In der Wüste: Start, letzte Kurve, Looping. Dazu die Röhre: Stelle auf der Strecke in Metern und wie lange der Gleiter dort mit gehaltenem Lenken herumwandert. */
const DUNES = [3.2, 33, 41.6];
const PIPE = { s: 3700, after: 1.3 };
/** Jede Stelle mit dem Gleiter, der dort dicht hinter anderen fährt. Polarnacht: Start, Anstieg, Eis, Himmel in der letzten Runde. Stahlwerk: Start, Engstelle, glühende Kurve in der letzten Runde, Kühlbögen. */
const POLAR = [['medium', 'undertow', 3.9], ['medium', 'parallax', 14.6], ['hard', 'longshot', 37.75], ['medium', 'limelight', 114]];
const FOUNDRY = [['medium', 'limelight', 3.9], ['easy', 'limelight', 10.75], ['medium', 'undertow', 106.75], ['medium', 'parallax', 33.5]];
/** Zeitfahren: Sekunden seit Grün. Der zweite Versuch gibt etwas später Gas und zieht vor dem Bild zur Seite, so ist der Geist zu sehen. */
const TRIAL = { at: 12.6, late: 0.045, aside: 0.45 };
/** Ein halber Cup auf Medium: wer in den ersten beiden Rennen in welcher Reihenfolge ankam. -1 ist der Spieler. */
const CUP = [[0, 3, 2, 10, -1, 1, 5, 4, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18], [-1, 0, 1, 3, 9, 5, 4, 6, 2, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18]];
/** So endet er: Sieg und zweiter Platz. */
const END = [[-1, 3, 0, 1, 9, 5, 4, 6, 2, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18], [0, -1, 3, 1, 9, 5, 4, 6, 2, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18]];
const PHONES = { hoch: { at: 28, width: 390, height: 844, show: 352 }, quer: { at: 18.4, width: 844, height: 390, show: 1120 } };
const GLIDERS = ['limelight', 'parallax', 'undertow', 'longshot'];
/** Winkel um den Gleiter (0 = von vorn), Neigung, Abstand. */
const VIEWS = [[36, 22, 9.2], [180, 88, 11.5], [214, 24, 9.2]];
const dir = '.shots/bilder';
mkdirSync(dir, { recursive: true });
const magick = (...args) => execFileSync('magick', args);

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => { throw e; });
  /** Hält ein Rennen zu den genannten Zeiten an und liefert die Bilder. */
  const stops = async (on, query, times, name) => {
    await on.goto(new URL(`${query}&skip=${times[0]}&freeze&level=0`, base).href, { waitUntil: 'load', timeout: 60000 });
    await on.waitForFunction(() => window.vibeZero?.step, null, { timeout: 60000 });
    let now = times[0];
    const files = [];
    for (const t of times) {
      await on.evaluate((d) => { window.vibeZero.run(Math.max(0, d - 1.5)); window.vibeZero.step(Math.min(d, 1.5)); }, t - now);
      now = t;
      await on.waitForTimeout(200);
      files.push(`${dir}/${name}-${t}.png`);
      await on.screenshot({ path: files.at(-1) });
    }
    return files;
  };
  const four = (files, to) => magick('montage', ...files, '-tile', files.length === 3 ? '3x' : '2x', '-geometry', '800x450+3+3', '-background', '#0a1020', '-quality', '84', to);
  await page.setViewportSize({ width: 1600, height: 900 });
  if (want('titel')) magick(...(await stops(page, `${FIELD}&glider=longshot`, [TITLE], 'titel')), '-quality', '88', 'docs/vibe-zero.jpg');
  if (want('rennen')) four([...(await stops(page, FIELD, RACE, 'rennen')), ...(await stops(page, FAST, [WIN], 'ziel'))], 'docs/race.jpg');
  if (want('cup')) {
    const own = await browser.newContext({ viewport: { width: 1600, height: 900 } });
    const on = await own.newPage();
    const files = [];
    const shot = async (name, wait) => { await on.waitForTimeout(wait); files.push(`${dir}/cup-${name}.png`); await on.screenshot({ path: files.at(-1) }); };
    await on.addInitScript((trophies) => localStorage.setItem('vibe-zero.trophies.v1', trophies), '{"easy":1}');
    await on.goto(new URL('?level=0', base).href, { waitUntil: 'load', timeout: 60000 });
    await toCards(on);
    await shot('karten', 900);
    await on.goto(new URL('?track=nightpour&class=medium&glider=limelight&level=0', base).href, { waitUntil: 'load', timeout: 60000 });
    await on.waitForFunction(() => document.querySelector('#game').dataset.loading === 'false', null, { timeout: 60000 });
    await on.waitForTimeout(1500);
    const play = (races, screen) => on.evaluate(([races, screen]) => { const { game } = window.vibeZero; const { session } = game; session.mode = 'cup'; session.cup = { level: 'medium', glider: 'limelight', races }; game.show(game.race); if (screen === 'ceremony') game.race.tidy(); game.show(game[screen]); }, [races, screen]);
    await play(CUP, 'standings');
    await shot('stand', 900);
    await play([...CUP, ...END], 'ceremony');
    await shot('ehrung', 5200);
    await own.close();
    magick('montage', ...files, '-tile', '3x', '-geometry', '800x450+3+3', '-background', '#0a1020', '-quality', '84', 'docs/cup.jpg');
  }
  if (want('zeitfahren')) {
    const own = await browser.newContext({ viewport: { width: 1600, height: 900 } });
    const on = await own.newPage();
    const files = [];
    for (const chase of [false, true]) {
      await on.goto(new URL('?track=saltglass&class=solo&glider=limelight&freeze&level=0', base).href, { waitUntil: 'load', timeout: 60000 });
      await on.waitForFunction(() => window.vibeZero?.step, null, { timeout: 60000 });
      await on.evaluate(async ({ chase, at, late, aside }) => {
        const { InputReader } = await import('/src/game/input.ts');
        const { Driver, courseOf } = await import('/src/sim/driver.ts');
        const { sim, race, run } = window.vibeZero;
        const course = courseOf(sim.track, sim.params);
        const drivers = { fast: new Driver(sim, course, { boost: true }), calm: new Driver(sim, course, { boost: false }) };
        InputReader.prototype.drive = function (out) {
          // Bis zum Bild fahren beide gleich, danach nutzt nur der zweite Versuch den Boost und gewinnt
          drivers[chase && race.clock > at ? 'fast' : 'calm'].read(out);
          if (race.phase !== 'green') out.throttle = 1;
          else if (chase && race.clock < late) out.throttle = 0;
          if (chase && race.clock > at - aside && race.clock < at) out.leanRight = true;
        };
        while (race.phase !== 'green') run(1 / 120);
      }, { chase, ...TRIAL });
      const shot = async (name) => { await on.waitForTimeout(200); files.push(`${dir}/zeitfahren-${name}.png`); await on.screenshot({ path: files.at(-1) }); };
      if (chase) {
        await on.evaluate((at) => { window.vibeZero.run(at - 1.5); window.vibeZero.step(1.5); }, TRIAL.at);
        await shot('jagd');
      }
      for (let i = 0; i < 40 && !(await on.evaluate(() => { window.vibeZero.run(2); return window.vibeZero.me.finish; })); i++);
      if (chase) {
        await on.evaluate(() => window.vibeZero.step(0.5));
        await shot('ziel');
      }
    }
    await own.close();
    four(files, 'docs/ghost.jpg');
  }
  if (want('strecke')) four(await stops(page, FAST, TRACK, 'strecke'), 'docs/track.jpg');
  if (want('auswahl')) {
    const files = [];
    await last(page, 'race');
    await page.goto(new URL('?level=0', base).href, { waitUntil: 'load', timeout: 60000 });
    await toTracks(page);
    for (const world of ['saltglass', 'moondog', 'mirage', 'nightpour']) {
      await page.waitForFunction((w) => window.vibeZero.choosing && window.vibeZero.world === w && !window.vibeZero.dark, world, { timeout: 60000 });
      await page.waitForTimeout(1500);
      files.push(`${dir}/auswahl-${world}.png`);
      await page.screenshot({ path: files.at(-1) });
      await page.keyboard.press('KeyD');
    }
    four(files, 'docs/tracks.jpg');
  }
  if (want('umsteigen')) {
    const files = await Promise.all(GLIDERS.map(async (glider, i) => {
      const own = await browser.newContext({ viewport: { width: 1600, height: 900 } });
      const on = await own.newPage();
      await on.addInitScript(([track, id]) => { localStorage.setItem('vibe-zero.track.v1', track); localStorage.setItem('vibe-zero.glider.v1', id); }, [i % 2 ? 'mirage' : 'saltglass', glider]);
      await last(on, 'race');
      await on.goto(new URL('?level=0', base).href, { waitUntil: 'load', timeout: 60000 });
      await toTracks(on);
      await next(on);
      await inHangar(on);
      await on.waitForTimeout(1500);
      const file = `${dir}/umsteigen-${glider}.png`;
      await on.screenshot({ path: file });
      await own.close();
      return file;
    }));
    four(files, 'docs/gliders.jpg');
  }
  if (want('wueste')) {
    const [start, bend, loop] = await stops(page, DESERT, DUNES, 'wueste');
    const pipe = `${dir}/wueste-roehre.png`;
    await page.goto(new URL('?track=mirage&rivals=0&freeze&level=0', base).href, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => window.vibeZero?.step, null, { timeout: 60000 });
    for (const key of ['KeyW', 'KeyD']) await page.keyboard.down(key);
    await page.evaluate(({ s, after }) => { const { sim, race, run, step } = window.vibeZero; while (race.phase !== 'green') run(1 / 120); run(3); sim.placeAt(s, 0, 270); step(after); }, PIPE);
    for (const key of ['KeyW', 'KeyD']) await page.keyboard.up(key);
    await page.waitForTimeout(200);
    await page.screenshot({ path: pipe });
    four([start, pipe, bend, loop], 'docs/mirage.jpg');
  }
  for (const [name, world, moments] of [['polar', 'moondog', POLAR], ['stahlwerk', 'nightpour', FOUNDRY]]) if (want(name)) {
    const files = [];
    for (const [level, glider, t] of moments) files.push(...(await stops(page, `?track=${world}&auto=calm&rivals=19&class=${level}&glider=${glider}`, [t], `${name}-${glider}`)));
    four(files, `docs/${world}.jpg`);
  }
  if (want('handy')) {
    const shown = [];
    for (const [name, { at, width, height, show }] of Object.entries(PHONES)) {
      const phone = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      const [file] = await stops(await phone.newPage(), FIELD, [at], `handy-${name}`);
      shown.push(`<img width="${show}" src="data:image/png;base64,${readFileSync(file, 'base64')}">`);
      await phone.close();
    }
    await page.setViewportSize({ width: 1600, height: 820 });
    await page.setContent(`<style>body { margin: 0; height: 100vh; display: flex; align-items: center; justify-content: center; gap: 48px; background: #0a1020 } img { border: 9px solid #1c2438; border-radius: 40px; outline: 2px solid #46546f }</style>${shown.join('')}`);
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${dir}/handy.png` });
    magick(`${dir}/handy.png`, '-quality', '86', 'docs/phone.jpg');
  }
  if (want('gleiter')) {
    await page.setViewportSize({ width: 960, height: 640 });
    const files = [];
    for (const [i, [angle, pitch, dist]] of VIEWS.entries()) for (const glider of GLIDERS) {
      await page.goto(new URL(`dev/ship.html?info=0&form=${glider}&angle=${angle}&pitch=${pitch}&dist=${dist}&fov=45`, base).href, { waitUntil: 'load', timeout: 40000 });
      await page.waitForFunction(() => Number(document.body.dataset.ready) > 12, null, { timeout: 40000 });
      await page.waitForTimeout(250);
      files.push(`${dir}/gleiter-${glider}-${i}.png`);
      await page.screenshot({ path: files.at(-1) });
    }
    magick('montage', ...files, '-tile', '4x', '-geometry', '480x320+3+3', '-background', '#0a1020', '-quality', '86', 'docs/glider.jpg');
  }
} finally {
  await browser.close();
}
if (want('plan')) for (const track of ['saltglass', 'moondog', 'mirage', 'nightpour']) execFileSync(process.execPath, ['scripts/plot-map.ts', track], { stdio: 'inherit' });
