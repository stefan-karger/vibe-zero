// Misst echte Bildraten ohne Bildtakt-Limit über eine Autopilot-Runde.
// node scripts/perf.mjs [--rivals 0,19] [--seconds 46] [--size 1920x1080] [--level n]
import { chromium } from 'playwright-core';
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const base = process.env.BASE_URL ?? 'http://127.0.0.1:5188';
const [w, h] = arg('size', '1920x1080').split('x').map(Number);
const seconds = Number(arg('seconds', 46));
const level = arg('level', '');
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit', '--enable-precise-memory-info', '--js-flags=--expose-gc'],
});
try {
  for (const rivals of arg('rivals', '0').split(',')) {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    page.on('pageerror', (e) => console.log('[Fehler]', e.message));
    await page.goto(`${base}/?auto=calm&rivals=${rivals}${level ? `&level=${level}` : ''}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.keelburn, null, { timeout: 60000 });
    const r = await page.evaluate((ms) => new Promise((done) => {
      const k = window.keelburn; const dts = []; const at = []; let last = performance.now(); const from = last;
      window.gc?.(); const heap0 = performance.memory?.usedJSHeapSize ?? 0;
      const f = (now) => {
        dts.push(now - last); at.push(k.sim.local.s); last = now;
        if (now - from < ms) return void requestAnimationFrame(f);
        dts.shift(); at.shift();
        const sorted = [...dts].sort((a, b) => a - b); const q = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
        const L = k.sim.track.length; const secs = Array.from({ length: 12 }, () => [0, 0]);
        dts.forEach((d, i) => { const b = secs[Math.min(11, Math.floor((at[i] / L) * 12))]; b[0] += d; b[1]++; });
        window.gc?.();
        done({
          frames: dts.length, avg: 1000 / (dts.reduce((a, b) => a + b, 0) / dts.length), p50: q(0.5), p95: q(0.95), p99: q(0.99), max: sorted.at(-1),
          under30: dts.filter((d) => d > 33.4).length, under100: dts.filter((d) => d > 10).length / dts.length,
          secs: secs.map(([a, n]) => (n ? Math.round(1000 / (a / n)) : 0)), worst: dts.map((d, i) => [d, i, at[i]]).sort((a, b) => b[0] - a[0]).slice(0, 6), level: k.quality.level, size: `${k.renderer.domElement.width}x${k.renderer.domElement.height}`,
          heap: ((performance.memory?.usedJSHeapSize ?? 0) - heap0) / 1e6,
        });
      };
      requestAnimationFrame(f);
    }), seconds * 1000);
    console.log(`Gegner ${rivals}: Ø ${r.avg.toFixed(0)} fps | Median ${r.p50.toFixed(1)} p95 ${r.p95.toFixed(1)} p99 ${r.p99.toFixed(1)} max ${r.max.toFixed(1)} ms | unter 30 fps: ${r.under30} Bilder | unter 100 fps: ${(r.under100 * 100).toFixed(0)} % | Stufe ${r.level} ${r.size}`);
    console.log(`  fps je Zwölftel der Strecke: ${r.secs.join(' ')}`);
    console.log(`  Längste Bilder: ${r.worst.map(([d, i, s]) => `${d.toFixed(1)} ms (Bild ${i}, Meter ${s.toFixed(0)})`).join(', ')}`);
    console.log(`  Speicher nach der Runde, bereinigt: ${r.heap >= 0 ? '+' : ''}${r.heap.toFixed(2)} MB`);
    await page.close();
  }
} finally { await browser.close(); }
