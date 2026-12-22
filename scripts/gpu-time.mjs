// Gegenprobe zu perf.mjs: Zeit auf der Grafikkarte je Bild (Timer Query) und fertig gerechnete Bilder (Fence).
// node scripts/gpu-time.mjs [--rivals 0] [--seconds 15] [--level 4] [--skip 0]
import { chromium } from 'playwright-core';
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const base = process.env.BASE_URL ?? 'http://127.0.0.1:5188';
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit', '--enable-webgl-developer-extensions'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.goto(`${base}/?auto=calm&rivals=${arg('rivals', 0)}&level=${arg('level', 4)}&skip=${arg('skip', 0)}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.keelburn, null, { timeout: 60000 });
  const r = await page.evaluate((ms) => new Promise((done) => {
    const k = window.keelburn; const gl = k.renderer.getContext();
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const inner = k.fx.render.bind(k.fx); const open = []; const gpu = []; const fences = [];
    let submitted = 0; let finished = 0; let behind = 0; let disjoint = 0; const from = performance.now();
    const poll = () => {
      while (fences.length && gl.getSyncParameter(fences[0], gl.SYNC_STATUS) === gl.SIGNALED) { gl.deleteSync(fences.shift()); finished++; }
      behind = Math.max(behind, fences.length);
      if (ext && gl.getParameter(ext.GPU_DISJOINT_EXT)) { disjoint++; open.length = 0; }
      while (open.length && gl.getQueryParameter(open[0], gl.QUERY_RESULT_AVAILABLE)) { const q = open.shift(); gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); }
    };
    k.fx.render = (look) => {
      poll();
      let q = null; if (ext) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); }
      inner(look);
      if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); open.push(q); }
      fences.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)); submitted++;
    };
    setTimeout(() => {
      const span = (performance.now() - from) / 1000; poll(); gpu.sort((a, b) => a - b);
      const at = (p) => gpu[Math.min(gpu.length - 1, Math.floor(gpu.length * p))] ?? NaN;
      done({ span, submitted, finished, behind, disjoint, timer: Boolean(ext), n: gpu.length, avg: gpu.reduce((a, b) => a + b, 0) / gpu.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: gpu.at(-1) });
    }, ms);
  }), Number(arg('seconds', 15)) * 1000);
  console.log(`Abgeschickt ${(r.submitted / r.span).toFixed(0)}/s, fertig ${(r.finished / r.span).toFixed(0)}/s, höchstens ${r.behind} Bilder im Rückstand`);
  console.log(r.timer ? `Grafikkarte je Bild: Ø ${r.avg.toFixed(2)} Median ${r.p50.toFixed(2)} p95 ${r.p95.toFixed(2)} p99 ${r.p99.toFixed(2)} max ${r.max.toFixed(2)} ms (${r.n} Messungen, ${r.disjoint} ungültig)` : 'Timer Query nicht verfügbar');
} finally { await browser.close(); }
