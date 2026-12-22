// Macht einen Screenshot einer Seite des laufenden Dev-Servers.
// node scripts/shot.mjs <pfad-mit-query> <ausgabe.png> [wartezeit-ms] [breite] [höhe]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const [path = '/', out = '.shots/shot.png', wait = '1500', w = '1280', h = '720'] = process.argv.slice(2);
const base = process.env.BASE_URL ?? 'http://localhost:5188';
mkdirSync(dirname(out), { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) } });
  let errors = 0;
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') console.log(`[${m.type()}] ${m.text()}`);
    if (m.type() === 'error') errors++;
  });
  page.on('pageerror', (e) => { errors++; console.log(`[pageerror] ${e.message}`); });
  await page.goto(new URL(path, base).href, { waitUntil: 'load', timeout: 20000 });
  await page.waitForTimeout(Number(wait));
  await page.screenshot({ path: out });
  console.log(`${out} (${errors} Fehler)`);
  process.exitCode = errors ? 1 : 0;
} finally {
  await browser.close();
}
