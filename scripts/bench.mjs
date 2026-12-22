// Misst die reine Renderzeit je Qualitätsstufe an mehreren Stellen der Strecke.
import { chromium } from 'playwright-core';
const base = process.env.BASE_URL ?? 'http://localhost:5188';
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.goto('about:blank');
  const hz = await page.evaluate(() => new Promise((done) => { const t = []; const f = (n) => { t.push(n); if (t.length < 40) requestAnimationFrame(f); else done((t.at(-1) - t[0]) / 39); }; requestAnimationFrame(f); }));
  console.log(`Leere Seite: ${hz.toFixed(1)} ms pro Bild`);
  for (const skip of [3, 13, 26]) {
    await page.goto(`${base}/?auto&freeze&skip=${skip}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.keelburn, null, { timeout: 30000 });
    const r = await page.evaluate(() => Array.from({ length: window.keelburn.levels - 1 }, (_, i) => window.keelburn.bench(i + 1)));
    console.log(`Sekunde ${skip}: ${r.map((x, i) => `Stufe ${i + 1} ${x.toFixed(1)} ms`).join('  ')}`);
  }
} finally { await browser.close(); }
