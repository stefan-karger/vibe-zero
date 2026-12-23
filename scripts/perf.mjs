// Misst die Leistung über eine Autopilot-Runde.
// node scripts/perf.mjs [--rivals 0,19] [--seconds 46] [--size 1920x1080] [--level n] [--vsync] [--boost] [--query spiegel=0] [--phone 390x750] [--cpu 4]
//
// --phone: Handy mit dreifacher Pixeldichte und Touch, dazu bremst --cpu den Prozessor so viele Male.
// Ohne Bildtakt (Standard):
//   Durchsatz  = Bilder pro Sekunde, so schnell der Rechner kann, mit HUD und Chrome.
//   Rechenzeit = Spielcode + Grafikkarte (Timer Query) je Bild, als liefe beides nacheinander. Vorsichtig
//                gerechnet und unabhängig davon, wie Chrome die Bilder verteilt.
//   Abstände   = Zeit zwischen zwei Bildern. Enthält auch Wartezeiten, wenn Chrome Bilder staut.
// --vsync: normaler Betrieb. Zählt, wie oft ein Bild den Takt des Bildschirms verpasst hat, also sichtbare Ruckler.
import { chromium } from 'playwright-core';
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const vsync = process.argv.includes('--vsync');
const boost = process.argv.includes('--boost'); // Autopilot zündet, wo es geht
const base = process.env.BASE_URL ?? 'http://127.0.0.1:5188';
const phone = arg('phone', '');
const cpu = Number(arg('cpu', 1));
const [w, h] = (phone || arg('size', '1920x1080')).split('x').map(Number);
const seconds = Number(arg('seconds', 46));
const level = arg('level', '');
const extra = arg('query', '');
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc', '--autoplay-policy=no-user-gesture-required',
    ...(vsync ? [] : ['--disable-gpu-vsync', '--disable-frame-rate-limit'])],
});
try {
  for (const rivals of arg('rivals', '0').split(',')) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, ...(phone ? { deviceScaleFactor: 3, isMobile: true, hasTouch: true } : {}) });
    if (cpu > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: cpu });
    page.on('pageerror', (e) => console.log('[Fehler]', e.message));
    await page.addInitScript(() => {
      const raf = window.requestAnimationFrame.bind(window);
      const open = []; let ext; window.__log = null;
      window.requestAnimationFrame = (cb) => raf((now) => {
        const log = window.__log; const k = window.vibeZero;
        if (!log || cb.name !== 'onAnimationFrame') return void cb(now);
        const gl = k.renderer.getContext(); ext ??= gl.getExtension('EXT_disjoint_timer_query_webgl2');
        while (open.length && gl.getQueryParameter(open[0].q, gl.QUERY_RESULT_AVAILABLE)) { const o = open.shift(); o.f.gpu = gl.getQueryParameter(o.q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(o.q); }
        const f = { t: now, js: 0, gpu: -1, s: k.sim.local.s }; const q = gl.createQuery();
        const from = performance.now();
        gl.beginQuery(ext.TIME_ELAPSED_EXT, q); cb(now); gl.endQuery(ext.TIME_ELAPSED_EXT);
        f.js = performance.now() - from; open.push({ q, f }); log.push(f);
      });
    });
    await page.goto(`${base}/?${boost ? 'auto' : 'auto=calm'}&rivals=${rivals}${level ? `&level=${level}` : ''}${extra ? `&${extra}` : ''}`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.vibeZero, null, { timeout: 60000 });
    await page.waitForTimeout(500);
    const heap0 = await page.evaluate(() => { window.gc?.(); window.__log = []; return performance.memory?.usedJSHeapSize ?? 0; });
    await page.waitForTimeout(seconds * 1000);
    const { log, heap, length, lv, size } = await page.evaluate(() => {
      const log = window.__log; const k = window.vibeZero; const packed = log.map((f) => [f.t, f.js, f.gpu, f.s]);
      window.__log = null; log.length = 0; window.gc?.();
      return { log: packed, heap: performance.memory?.usedJSHeapSize ?? 0, length: k.sim.track.length, lv: k.quality.level, size: `${k.renderer.domElement.width}x${k.renderer.domElement.height}` };
    });
    const all = log.slice(1).map(([t, js, gpu, s], i) => ({ gap: t - log[i][0], js, gpu, cost: gpu < 0 ? -1 : js + gpu, s, i }));
    const timed = all.filter((f) => f.cost >= 0);
    const q = (list, key, p) => { const v = list.map((f) => f[key]).sort((a, b) => a - b); return v[Math.min(v.length - 1, Math.floor(v.length * p))]; };
    const span = all.reduce((a, f) => a + f.gap, 0);
    const worst = (list, key) => [...list].sort((a, b) => b[key] - a[key]).slice(0, 5).map((f) => `${f[key].toFixed(1)} ms bei Meter ${f.s.toFixed(0)} (Code ${f.js.toFixed(1)}, Grafik ${f.gpu.toFixed(1)})`).join(', ');
    const dist = (list, key) => `Median ${q(list, key, 0.5).toFixed(1)} | p95 ${q(list, key, 0.95).toFixed(1)} | p99 ${q(list, key, 0.99).toFixed(1)} | max ${q(list, key, 1).toFixed(1)} ms`;
    console.log(`Gegner ${rivals}, Stufe ${lv}, ${size}, ${all.length} Bilder in ${(span / 1000).toFixed(0)} s, ${timed.length} mit Grafikzeit`);
    if (vsync) {
      const beat = q(all, 'gap', 0.5);
      const missed = all.filter((f) => f.gap > beat * 1.5);
      console.log(`  Bildtakt ${beat.toFixed(1)} ms, verpasst: ${missed.length} Bilder${missed.length ? `, längste ${worst(missed, 'gap')}` : ''}`);
    } else {
      const secs = Array.from({ length: 12 }, () => [0, 0, 0]);
      for (const f of all) { const b = secs[Math.min(11, Math.floor((f.s / length) * 12))]; b[0] += f.gap; b[1]++; if (f.cost > b[2]) b[2] = f.cost; }
      console.log(`  Durchsatz:  Ø ${(1000 / (span / all.length)).toFixed(0)} fps, je Zwölftel der Strecke ${secs.map(([a, n]) => (n ? Math.round(1000 / (a / n)) : 0)).join(' ')}`);
      console.log(`  Abstände:   ${dist(all, 'gap')}, über 33,3 ms: ${all.filter((f) => f.gap > 33.3).length}`);
    }
    console.log(`  Rechenzeit: ${dist(timed, 'cost')}, über 33,3 ms: ${timed.filter((f) => f.cost > 33.3).length}`);
    console.log(`              davon Code ${dist(timed, 'js')}; Grafik ${dist(timed, 'gpu')}`);
    console.log(`  Teuerste:   ${worst(timed, 'cost')}`);
    console.log(`  Speicher nach der Runde, bereinigt: ${((heap - heap0) / 1e6).toFixed(2)} MB`);
    await page.close();
  }
} finally { await browser.close(); }
