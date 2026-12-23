// Erzeugt die Bilder fürs README: Titelbild, vier Augenblicke einer Runde, Gleiter rundum, Stadtplan.
// node scripts/pictures.mjs [titel] [fahrt] [gleiter] [plan]   ohne Angabe alle. Braucht laufendes npm run dev, Chrome und ImageMagick (magick)
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL ?? 'http://localhost:5188';
const wanted = process.argv.slice(2);
const want = (name) => !wanted.length || wanted.includes(name);
/** Sekunden nach dem Start mit zündendem Autopiloten. */
const TITLE = 13;
const RIDE = [5.5, 17.5, 22, 26];
/** Winkel um den Gleiter (0 = von vorn), Neigung, Abstand. */
const VIEWS = [[35, 22, 8.6], [215, 24, 8.6], [90, 6, 8.6], [180, 89, 9.4], [0, 12, 8.6], [180, 18, 8.6]];
const dir = '.shots/bilder';
mkdirSync(dir, { recursive: true });
const magick = (...args) => execFileSync('magick', args);

const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => { throw e; });
  if (want('titel') || want('fahrt')) {
    await page.setViewportSize({ width: 1600, height: 900 });
    const times = [...new Set([...(want('titel') ? [TITLE] : []), ...(want('fahrt') ? RIDE : [])])].sort((a, b) => a - b);
    await page.goto(new URL(`?auto&skip=${times[0]}&freeze&level=0`, base).href, { waitUntil: 'load', timeout: 40000 });
    await page.waitForFunction(() => window.vibeZero?.step, null, { timeout: 40000 });
    let now = times[0];
    for (const t of times) {
      await page.evaluate((d) => window.vibeZero.step(d), t - now);
      now = t;
      await page.waitForTimeout(200);
      await page.screenshot({ path: `${dir}/fahrt-${t}.png` });
    }
    if (want('titel')) magick(`${dir}/fahrt-${TITLE}.png`, '-quality', '88', 'docs/vibe-zero.jpg');
    if (want('fahrt')) magick('montage', ...RIDE.map((t) => `${dir}/fahrt-${t}.png`), '-tile', '2x', '-geometry', '800x450+3+3', '-background', '#0a1020', '-quality', '84', 'docs/fahrt.jpg');
  }
  if (want('gleiter')) {
    await page.setViewportSize({ width: 960, height: 640 });
    for (const [i, [angle, pitch, dist]] of VIEWS.entries()) {
      await page.goto(new URL(`dev/ship.html?info=0&angle=${angle}&pitch=${pitch}&dist=${dist}&fov=45`, base).href, { waitUntil: 'load', timeout: 40000 });
      await page.waitForFunction(() => Number(document.body.dataset.ready) > 12, null, { timeout: 40000 });
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${dir}/gleiter-${i}.png` });
    }
    magick('montage', ...VIEWS.map((_, i) => `${dir}/gleiter-${i}.png`), '-tile', '2x', '-geometry', '800x533+3+3', '-background', '#0a1020', '-quality', '86', 'docs/gleiter.jpg');
  }
} finally {
  await browser.close();
}
if (want('plan')) execFileSync(process.execPath, ['scripts/plot-city.ts'], { stdio: 'inherit' });
