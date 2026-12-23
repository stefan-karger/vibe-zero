// Erzeugt die festen Prüfbilder für docs/GOALS.md: 12 Stellen im Spiel plus Bögen zum Vergleichen.
// node scripts/score-look.mjs
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:5188';
const out = '.shots/score';
mkdirSync(out, { recursive: true });
// Sekunden einer Autopilot-Runde: jede Landmarke der Strecke mindestens einmal
export const POINTS = [0, 4, 7.5, 10.5, 13.5, 16.5, 19.3, 23, 27, 31.5, 36, 40.5];
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = 0;
const shoot = async (path, file, w = 1600, h = 900) => {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.on('pageerror', (e) => { failed++; console.log(`[${file}] ${e.message}`); });
  page.on('console', (m) => { if (m.type() === 'error') { failed++; console.log(`[${file}] ${m.text()}`); } });
  await page.goto(base + path, { waitUntil: 'load' });
  await page.waitForFunction(() => window.vibeZero || document.readyState === 'complete');
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/${file}.png` });
  await page.close();
};
try {
  for (let i = 0; i < POINTS.length; i += 2) {
    await Promise.all(POINTS.slice(i, i + 2).map((t, k) => shoot(`/?auto=calm&skip=${t}&freeze&level=2`, `welt-${String(i + k + 1).padStart(2, '0')}`)));
  }
  await shoot('/?auto&skip=14&freeze&level=2&rivals=19', 'feld');
} finally { await browser.close(); }
const names = POINTS.map((_, i) => `${out}/welt-${String(i + 1).padStart(2, '0')}.png`);
execFileSync('magick', ['montage', ...names.slice(0, 6), '-tile', '2x3', '-geometry', '960x540+4+4', `${out}/bogen-1.png`]);
execFileSync('magick', ['montage', ...names.slice(6), '-tile', '2x3', '-geometry', '960x540+4+4', `${out}/bogen-2.png`]);
console.log(`${names.length + 1} Bilder in ${out}, ${failed} Fehler`);
process.exitCode = failed ? 1 : 0;
