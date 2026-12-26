// Spielt mit echten Tastendrücken gegen den laufenden Dev-Server und misst die Bildrate.
// Allein im Zeitfahren, das Rennen prüft e2e-race.mjs, den Geist e2e-ghost.mjs.
// node scripts/e2e.mjs   (BASE_URL überschreibt die Adresse)
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:5188';
// TRACK=mirage prüft auf der zweiten Strecke. Mit Angabe fällt die Auswahl weg, die prüft e2e-choose.mjs
const track = `&track=${process.env.TRACK ?? 'saltglass'}`;
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FEHL'} ${name} ${detail}`); };
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const t0 = Date.now();
  await page.goto(`${base}/?rivals=0${track}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.vibeZero?.renderer.info.render.frame > 3, null, { timeout: 30000 });
  console.log(`     erstes Bild nach ${Date.now() - t0} ms`);
  const read = () => page.evaluate(() => {
    const { sim } = window.vibeZero;
    return { v: sim.speed * 3.6, e: sim.energy, u: sim.local.u, s: sim.local.s, boost: sim.boostLeft, lap: sim.lapTime, phase: window.vibeZero.race.phase, start: sim.track.length - 20 };
  });
  /** Hält Gas und wartet, bis die Ampel grün ist. */
  const launch = async () => { await page.keyboard.down('KeyW'); await page.waitForFunction(() => window.vibeZero.race.phase === 'green', null, { timeout: 8000 }); };

  const a = await read();
  check('steht am Start', a.v < 1 && a.phase === 'grid' && Math.abs(a.s - a.start) < 1, `s=${a.s.toFixed(0)}`);
  await launch();
  await page.waitForTimeout(2500);
  const b = await read();
  check('W beschleunigt', b.v > 400, `${b.v.toFixed(0)} km/h`);
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  const c = await read();
  check('Leertaste boostet und kostet Energie', c.boost > 0 && c.e < b.e, `Energie ${c.e.toFixed(0)}`);
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(350);
  await page.keyboard.up('KeyD');
  const d = await read();
  check('D lenkt nach rechts', d.u > c.u, `u ${c.u.toFixed(1)} -> ${d.u.toFixed(1)}`);

  const fps = await page.evaluate(() => new Promise((done) => {
    const { renderer } = window.vibeZero;
    const times = []; let last = performance.now(); const from = last;
    renderer.info.autoReset = false; renderer.info.reset();
    let calls = 0; let tris = 0;
    const loop = (now) => {
      times.push(now - last); last = now;
      calls = renderer.info.render.calls; tris = renderer.info.render.triangles; renderer.info.reset();
      if (now - from < 3000) requestAnimationFrame(loop);
      else { renderer.info.autoReset = true; times.sort((x, y) => x - y); done({ level: window.vibeZero.quality.level, median: times[times.length >> 1], p95: times[Math.floor(times.length * 0.95)], calls, tris }); }
    };
    requestAnimationFrame(loop);
  }));
  console.log(`     Bildzeit 1080p: Median ${fps.median.toFixed(1)} ms, p95 ${fps.p95.toFixed(1)} ms, ${fps.calls} Draw Calls, ${(fps.tris / 1000).toFixed(0)}k Dreiecke, Qualitätsstufe ${fps.level}`);

  await page.keyboard.up('KeyW');
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(150);
  const e = await read();
  check('R setzt an den Startpunkt', e.v < 1 && Math.abs(e.s - a.s) < 0.5 && e.e === 100);
  await launch();
  await page.waitForTimeout(1200);
  await page.keyboard.press('Space');
  await page.waitForTimeout(200);
  const f = await read();
  check('Leertaste nach Knopfdruck boostet statt zurückzusetzen', f.v > 100 && f.boost > 0, `${f.v.toFixed(0)} km/h`);
  await page.keyboard.up('KeyW');
  await page.keyboard.press('KeyR');
  await page.waitForTimeout(150);
  const g = await read();
  check('R setzt zurück', g.v < 1 && Math.abs(g.s - a.s) < 0.5);

  // Letzte Energie an der Bande verlieren: Warnung, Explosion, sauberer Neustart
  const state = () => page.evaluate(() => {
    const { sim, blast, ship, alarm, scene } = window.vibeZero;
    return { age: blast.age, blastSeen: blast.object.visible, ship: ship.visible, level: alarm.level, e: sim.energy, v: sim.speed * 3.6, s: sim.local.s, warn: Boolean(document.querySelector("[data-alarm='1'], [data-alarm='2']")), objects: scene.children.length };
  });
  const until = async (test, ms) => { const from = Date.now(); let now = await state(); let oldest = now.age; while (!test(now) && Date.now() - from < ms) { await page.waitForTimeout(15); now = await state(); oldest = Math.max(oldest, now.age); } return { ...now, oldest, after: Date.now() - from, ok: test(now) }; };
  const clean = await state();
  check('volle Energie: keine Warnung, keine Explosion', clean.level === 0 && !clean.warn && clean.age < 0 && !clean.blastSeen && clean.ship);
  await launch();
  await page.evaluate(() => { window.vibeZero.sim.energy = 30; });
  await page.keyboard.down('KeyD');
  const low = await until((x) => x.level > 0 && x.warn, 15000);
  check('Bande kostet Energie bis zur Warnung', low.ok && low.age < 0, `bei ${low.e.toFixed(0)} nach ${low.after} ms`);
  const bang = await until((x) => x.age >= 0, 25000);
  check('Energie 0 löst die Explosion aus', bang.ok && bang.e === 0, `nach ${bang.after} ms`);
  const gone = await until((x) => x.age > 0.08, 1000);
  check('Gleiter ist nach dem Knall weg', !gone.ship && gone.blastSeen && gone.level === 0 && !gone.warn);
  const again = await until((x) => x.age < 0, 4000);
  await page.keyboard.up('KeyD'); await page.keyboard.up('KeyW');
  // Zeit im Spiel, die Uhr an der Wand ginge auf einem ausgelasteten Rechner vor
  check('nach höchstens 2 s wieder am Start', again.ok && again.oldest > 1 && again.oldest < 2.05, `${(again.oldest * 1000).toFixed(0)} ms`);
  check('Neustart ist sauber', again.ship && !again.blastSeen && again.e > 99 && again.level === 0 && again.objects === clean.objects);
  await page.evaluate(() => { const { sim } = window.vibeZero; sim.damage(1000); });
  await until((x) => x.age > 0.2, 1000);
  await page.keyboard.press('KeyR'); await page.waitForTimeout(100);
  const quick = await state();
  check('R bricht die Explosion ab', quick.age < 0 && quick.ship && !quick.blastSeen && quick.e > 99);
  // Zu langsam in die Lücke: Aufprall am Pfeiler. Ohne Lücke über die offene Kante. Wo es rundum Banden gibt, stürzt niemand von selbst, dort von Hand. Danach geht es auf der Strecke weiter
  await launch();
  const brim = await page.evaluate(() => { const { sim } = window.vibeZero; const { track } = sim; const gap = track.zones.find((z) => z.kind === 'gap'); if (gap) { sim.placeAt(track.wrap(gap.s0 - 14), 0, 620 / 3.6); return false; } const edge = track.zones.findLast((z) => z.kind === 'open'); if (!edge) { sim.placeAt(track.wrap(2000), 0, 620 / 3.6); sim.lose('fall'); return null; } sim.placeAt((edge.s0 + edge.s1) / 2, 0.9, 620 / 3.6); return true; });
  if (brim) await page.keyboard.down('KeyD');
  const crash = await until((x) => x.age > 0.08, 4000);
  check('Sturz endet mit einem Knall', crash.ok && !crash.ship && crash.blastSeen && (brim !== false || crash.v < 1) && crash.e > 0, `nach ${crash.after} ms${crash.ok ? '' : ', ohne Knall'}, ${crash.v.toFixed(0)} km/h, Energie ${crash.e.toFixed(0)}`);
  if (brim) await page.keyboard.up('KeyD');
  const back = await until((x) => x.age < 0, 3000);
  check('danach geht es auf der Strecke weiter', back.ok && back.after < 1900 && back.ship && !back.blastSeen && back.v > 300 && Math.abs(back.s - a.s) > 100, `${back.after} ms, ${back.v.toFixed(0)} km/h`);

  // Heißer Stahl kostet Energie, der Rest der Fahrbahn daneben nicht
  const hot = await page.evaluate(() => { const { sim } = window.vibeZero; const { track } = sim; const zone = track.zones.findLast((z) => z.kind === 'heat'); if (!zone) return null; return { s: (zone.s0 + zone.s1) / 2, on: (zone.u0 + zone.u1) / 2, off: (zone.u0 - 1) / 2 }; });
  if (hot) {
    const cost = (lane) => page.evaluate(([s, lane]) => { const { sim, run } = window.vibeZero; sim.placeAt(s, lane, 700 / 3.6); sim.energy = 90; run(0.25); return 90 - sim.energy; }, [hot.s, lane]);
    const [on, off] = [await cost(hot.on), await cost(hot.off)];
    check('heißer Stahl kostet Energie, daneben nicht', on > 0.3 && off === 0, `${on.toFixed(1)} und ${off.toFixed(1)}`);
  }

  check('keine Fehler in der Konsole', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
}
process.exitCode = failed ? 1 : 0;
