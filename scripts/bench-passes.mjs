// GPU-Zeit je Durchgang der Pipeline und je Szenenteil, gemessen über Wiederholung und readPixels.
// node scripts/bench-passes.mjs [sekunde] [stufe]
import { chromium } from 'playwright-core';
const base = process.env.BASE_URL ?? 'http://127.0.0.1:5188';
const [skip = '13', level = '4'] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.goto(`${base}/?auto=calm&freeze&skip=${skip}&level=${level}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.vibeZero, null, { timeout: 60000 });
  await page.waitForTimeout(500);
  const out = await page.evaluate(() => {
    const { fx, scene, renderer, chase } = window.vibeZero;
    const gl = renderer.getContext(); const px = new Uint8Array(4);
    const flush = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const time = (fn, n = 40) => {
      const runs = [];
      for (let k = 0; k < 5; k++) { renderer.setRenderTarget(null); flush(); const t = performance.now(); for (let i = 0; i < n; i++) fn(); renderer.setRenderTarget(null); flush(); runs.push((performance.now() - t) / n); }
      return runs.sort((a, b) => a - b)[2];
    };
    const draw = () => { renderer.autoClear = true; renderer.setRenderTarget(fx.hdr); renderer.render(scene, chase.camera); renderer.autoClear = false; };
    const res = { 'ganzes Bild': time(() => fx.render({ blur: 0.03, flash: 0 }), 20) };
    renderer.info.autoReset = false; renderer.info.reset(); draw(); const info = { ...renderer.info.render }; renderer.info.autoReset = true;
    res.Szene = time(draw, 20);
    res['Bloom erste Stufe'] = time(() => fx.draw(fx.first, fx.hdr, fx.down[0], 1));
    res['Bloom Rest'] = time(() => { for (let i = 1; i < 4; i++) fx.draw(fx.shrink, fx.down[i - 1], fx.down[i], 1); for (let i = 3; i > 0; i--) fx.draw(fx.grow, fx.down[i], fx.down[i - 1], 1); });
    const u = fx.final.uniforms;
    u.uBlur.value = 0; res['Letzter Durchgang, FXAA'] = time(() => fx.draw(fx.final, fx.hdr, null, 1));
    u.uBlur.value = 0.1; res['Letzter Durchgang, Unschärfe'] = time(() => fx.draw(fx.final, fx.hdr, null, 1));
    const root = scene.children.filter((o) => o.visible);
    for (const o of root) { o.visible = false; res[`ohne ${o.name || o.type}`] = time(draw, 20); o.visible = true; }
    return { res, info, size: [fx.hdr.width, fx.hdr.height] };
  });
  console.log(`${out.size.join('x')}, ${out.info.calls} Draw Calls, ${(out.info.triangles / 1000).toFixed(0)}k Dreiecke`);
  for (const [k, v] of Object.entries(out.res)) console.log(`${v.toFixed(2).padStart(7)} ms  ${k}`);
} finally { await browser.close(); }
