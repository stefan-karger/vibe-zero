// Erzeugt die Bilder fürs README: Titelbild, vier Augenblicke eines Rennens, die Auswahl, je vier Stellen beider Strecken, Handys, Gleiter rundum, die Pläne beider Strecken.
// node scripts/pictures.mjs [titel] [rennen] [auswahl] [strecke] [wueste] [handy] [gleiter] [plan]   ohne Angabe alle. Braucht laufendes npm run dev, Chrome und ImageMagick (magick)
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL ?? 'http://localhost:5188';
const wanted = process.argv.slice(2);
const want = (name) => !wanted.length || wanted.includes(name);
/** Sekunden nach dem Zünden der Ampel. Der ruhige Autopilot bleibt mitten im Feld, der schnelle fährt vorneweg. Beide fahren jedes Mal gleich. */
const FIELD = '?track=saltglass&auto=calm&rivals=19&class=medium';
const FAST = '?track=saltglass&auto&rivals=19&class=hard';
const DESERT = '?track=mirage&auto=calm&rivals=19&class=medium';
const TITLE = 28;
const RACE = [2.4, 5.6, 18.4];
const WIN = 124;
const TRACK = [12, 18.4, 31.2, 34.4];
/** In der Wüste: Start, letzte Kurve, Looping. Dazu die Röhre: Stelle auf der Strecke in Metern und wie lange der Gleiter dort mit gehaltenem Lenken herumwandert. */
const DUNES = [3.2, 33, 41.6];
const PIPE = { s: 3700, after: 1.3 };
const PHONES = { hoch: { at: 28, width: 390, height: 844, show: 352 }, quer: { at: 18.4, width: 844, height: 390, show: 1120 } };
/** Winkel um den Gleiter (0 = von vorn), Neigung, Abstand. */
const VIEWS = [[35, 22, 8.6], [215, 24, 8.6], [90, 6, 8.6], [180, 89, 9.4], [0, 12, 8.6], [180, 18, 8.6]];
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
  const four = (files, to) => magick('montage', ...files, '-tile', '2x', '-geometry', '800x450+3+3', '-background', '#0a1020', '-quality', '84', to);
  await page.setViewportSize({ width: 1600, height: 900 });
  if (want('titel')) magick(...(await stops(page, FIELD, [TITLE], 'titel')), '-quality', '88', 'docs/vibe-zero.jpg');
  if (want('rennen')) four([...(await stops(page, FIELD, RACE, 'rennen')), ...(await stops(page, FAST, [WIN], 'ziel'))], 'docs/race.jpg');
  if (want('strecke')) four(await stops(page, FAST, TRACK, 'strecke'), 'docs/track.jpg');
  if (want('auswahl')) {
    const files = [];
    await page.goto(new URL('?level=0', base).href, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => window.vibeZero?.titled, null, { timeout: 60000 });
    await page.keyboard.press('Space');
    for (const world of ['saltglass', 'mirage']) {
      await page.waitForFunction((w) => window.vibeZero.choosing && window.vibeZero.world === w && !window.vibeZero.dark, world, { timeout: 60000 });
      await page.waitForTimeout(1500);
      files.push(`${dir}/auswahl-${world}.png`);
      await page.screenshot({ path: files.at(-1) });
      await page.keyboard.press('KeyD');
    }
    four(files, 'docs/tracks.jpg');
  }
  if (want('wueste')) {
    const [start, bend, loop] = await stops(page, DESERT, DUNES, 'wueste');
    const pipe = `${dir}/wueste-roehre.png`;
    await page.goto(new URL('?track=mirage&rivals=0&freeze&level=0', base).href, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => window.vibeZero?.step, null, { timeout: 60000 });
    for (const key of ['KeyW', 'KeyD']) await page.keyboard.down(key);
    await page.evaluate(({ s, after }) => { const { sim, step } = window.vibeZero; step(0.1); sim.placeAt(s, 0, 270); step(after); }, PIPE);
    for (const key of ['KeyW', 'KeyD']) await page.keyboard.up(key);
    await page.waitForTimeout(200);
    await page.screenshot({ path: pipe });
    four([start, pipe, bend, loop], 'docs/mirage.jpg');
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
    for (const [i, [angle, pitch, dist]] of VIEWS.entries()) {
      await page.goto(new URL(`dev/ship.html?info=0&angle=${angle}&pitch=${pitch}&dist=${dist}&fov=45`, base).href, { waitUntil: 'load', timeout: 40000 });
      await page.waitForFunction(() => Number(document.body.dataset.ready) > 12, null, { timeout: 40000 });
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${dir}/gleiter-${i}.png` });
    }
    magick('montage', ...VIEWS.map((_, i) => `${dir}/gleiter-${i}.png`), '-tile', '2x', '-geometry', '800x533+3+3', '-background', '#0a1020', '-quality', '86', 'docs/glider.jpg');
  }
} finally {
  await browser.close();
}
if (want('plan')) for (const track of ['saltglass', 'mirage']) execFileSync(process.execPath, ['scripts/plot-map.ts', track], { stdio: 'inherit' });
