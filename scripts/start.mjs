// Misst die Bilder vom ersten bewegten Bild bis Sekunde 2 (Ziel C7), je Lauf in einer frischen Seite.
// node scripts/start.mjs [--runs 3] [--rivals 0] [--level 4] [--vsync] [--trace]
import { chromium } from 'playwright-core';
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const base = process.env.BASE_URL ?? 'http://127.0.0.1:5188';
const level = arg('level', '');
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', ...(process.argv.includes('--vsync') ? [] : ['--disable-gpu-vsync', '--disable-frame-rate-limit'])],
});
try {
  for (let run = 0; run < Number(arg('runs', 3)); run++) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    page.on('pageerror', (e) => console.log('[Fehler]', e.message));
    page.on('response', (r) => { if (r.status() >= 400) console.log('[HTTP]', r.status(), r.url()); });
    // Vor dem Spiel eingehängt. Nur die Spielschleife (three: onAnimationFrame) zählt, nicht das Vorbereiten davor
    await page.addInitScript(() => {
      const raf = window.requestAnimationFrame.bind(window);
      window.__frames = []; window.__long = [];
      window.requestAnimationFrame = (cb) => raf((now) => {
        const t = performance.now(); cb(now); window.__frames.push([now, performance.now() - t, cb.name === 'onAnimationFrame' ? 1 : 0]);
      });
      new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push([e.startTime, e.duration]))).observe({ entryTypes: ['longtask'] });
    });
    await page.goto(`${base}/?auto=calm&rivals=${arg('rivals', 0)}${level ? `&level=${level}` : ''}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.vibeZero, null, { timeout: 60000 });
    await page.waitForTimeout(2600);
    const r = await page.evaluate(() => ({ frames: window.__frames, long: window.__long }));
    const game = r.frames.filter((f) => f[2]); const from = game[0][0];
    const list = game.filter((f) => f[0] - from <= 2000);
    const gaps = list.slice(1).map((f, i) => [f[0] - list[i][0], i, list[i][0] - from, list[i][1]]).sort((a, b) => b[0] - a[0]);
    console.log(`Lauf ${run + 1}: ${list.length} Bilder in 2 s, längstes ${gaps[0][0].toFixed(1)} ms | ` +
      gaps.slice(0, 5).map(([d, i, at, js]) => `Bild ${i} bei ${at.toFixed(0)} ms: ${d.toFixed(0)} ms (JS ${js.toFixed(0)})`).join(', '));
    console.log(`  Lange Aufgaben: ${r.long.map(([s, d]) => `${(s - from).toFixed(0)}: ${d.toFixed(0)} ms`).join(', ')}`);
    await page.close();
  }
} finally { await browser.close(); }
