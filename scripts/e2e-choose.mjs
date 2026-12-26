// Prüft die Auswahl der Strecke mit echten Tasten, Maus und Fingern, dazu Speicher und Bild nach dem Wechsel.
// node scripts/e2e-choose.mjs [ablauf|finger|bild]   (BASE_URL überschreibt die Adresse, ohne Angabe laufen alle drei)
import { chromium } from 'playwright-core';
import { inCards, inGrid, inHangar, last, next, toTracks } from './flow.mjs';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:5188';
const parts = process.argv[2] ? [process.argv[2]] : ['ablauf', 'finger', 'bild'];
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FEHL'} ${name} ${detail}`); };
const errors = [];
const ready = async (page, what = () => window.vibeZero?.choosing) => { await page.waitForFunction(what, null, { timeout: 60000 }); await page.waitForTimeout(400); };
/** Durch Startbildschirm und Karten hindurch. */
const pass = async (page) => { await toTracks(page); await page.waitForTimeout(400); };
const watch = (page) => { page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); };
/** Was gerade zu sehen ist. */
const read = (page) => page.evaluate(() => {
  const z = window.vibeZero; const { flags } = { flags: { ...document.querySelector('#game').dataset } };
  const seen = (q) => { const e = document.querySelector(q); return Boolean(e) && e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 0; };
  return { choosing: z.choosing, hangar: z.hangar, dark: z.dark, world: z.world, flags, name: document.querySelector('.title .name').textContent, where: document.querySelector('.title .where').textContent, map: document.querySelector('.plan .road').getAttribute('d') ?? '', mapAt: document.querySelector('.plan .road').getBoundingClientRect().toJSON(),
    race: ['.lap', '.time', '.speed', '.marker', '.dots', '.mirror', '.map .road', '.help .key'].filter(seen), pick: ['.title .name', '.title .where', '.plan .road', '.turn'].filter(seen), v: z.sim.speed * 3.6, phase: z.race.phase, kept: localStorage.getItem('vibe-zero.track.v1'), memory: { ...z.renderer.info.memory } };
});
const settled = (page, world) => page.waitForFunction((w) => window.vibeZero.world === w && !window.vibeZero.dark && document.querySelector('#game').dataset.fade !== 'true', world, { timeout: 30000 });

async function ablauf() {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } }); watch(page); await last(page, 'race');
  await page.goto(`${base}/?level=4`, { waitUntil: 'load' }); await pass(page);
  const a = await read(page);
  check('nach den Karten kommt die Auswahl', a.choosing && a.name === 'Saltglass Barrage' && a.where === 'Saltglass City', `${a.name}, ${a.where}`);
  check('zeigt Name, Ort, Pfeile und Karte', a.pick.length === 4 && a.map.length > 500, a.pick.join(' '));
  check('zeigt keine Anzeige aus dem Rennen', a.race.length === 0, a.race.join(' '));
  check('Karte steht unten rechts', a.mapAt.x > 1200 && a.mapAt.y > 500 && a.mapAt.right < 1590 && a.mapAt.bottom < 890, `${a.mapAt.x.toFixed(0)}, ${a.mapAt.y.toFixed(0)}`);
  const s0 = await page.evaluate(() => window.vibeZero.field.ships.map((s) => s.local.s)); await page.waitForTimeout(500);
  const s1 = await page.evaluate(() => window.vibeZero.field.ships.map((s) => s.local.s));
  check('dahinter fahren die Gegner', s1.filter((s, i) => Math.abs(s - s0[i]) > 50).length >= 17);

  const t0 = Date.now(); await page.keyboard.press('KeyD');
  await page.waitForFunction(() => document.querySelector('.title .name').textContent === 'Moondog Ridge'); const said = Date.now() - t0;
  const b = await read(page);
  check('D nennt sofort die nächste Strecke', b.where === 'Whiteline Station' && b.kept === 'moondog' && b.map !== a.map, `nach ${said} ms`);
  await settled(page, 'moondog'); check('und zeigt sie', true, `nach ${Date.now() - t0} ms`);
  const t1 = Date.now(); await page.keyboard.press('ArrowLeft'); await settled(page, 'saltglass');
  check('zurück geht es ohne Bauzeit', Date.now() - t1 < 1500, `${Date.now() - t1} ms`);
  await page.keyboard.press('KeyA'); await page.waitForTimeout(80); await page.keyboard.press('KeyD'); await page.waitForTimeout(700);
  const c = await read(page); check('schnell hin und zurück bleibt es bei der alten', c.world === 'saltglass' && c.name === 'Saltglass Barrage' && !c.dark && c.flags.fade !== 'true');
  await page.mouse.click(1480, 280); await settled(page, 'moondog'); check('Klick auf den Pfeil blättert', (await read(page)).name === 'Moondog Ridge');
  await page.mouse.click(1480, 280, { button: 'right' }); await page.waitForTimeout(400); check('die rechte Maustaste nicht', (await read(page)).name === 'Moondog Ridge');

  // Mit W bestätigt und festgehalten: Beim Gleiter ist erst einmal Schluss, danach darf das Rennen noch nicht beginnen
  await page.keyboard.down('KeyW'); await inHangar(page); await page.waitForTimeout(500); check('W führt zum Gleiter und festgehalten nicht weiter', (await read(page)).hangar);
  await page.keyboard.up('KeyW'); await page.waitForTimeout(80); await page.keyboard.down('KeyW'); await inGrid(page); await page.waitForTimeout(500);
  const d = await read(page);
  check('noch einmal W führt in die Aufstellung', !d.choosing && d.world === 'moondog' && d.flags.choosing === 'false' && d.race.includes('.speed') && d.pick.length === 0, d.pick.join(' '));
  check('festgehalten startet es noch nicht', d.phase === 'grid');
  await page.keyboard.up('KeyW'); await page.waitForTimeout(80); await page.keyboard.down('KeyW'); await page.waitForTimeout(300);
  check('neu gedrückt läuft die Ampel', (await read(page)).phase === 'lights');
  await page.waitForFunction(() => window.vibeZero.sim.speed > 60, null, { timeout: 10000 }); await page.keyboard.up('KeyW');
  // Abbruch mitten im Boost und mit fast leerer Energie: Die Farben am Visier dürfen nicht stehen bleiben
  // Festgehalten, weil der Gleiter mit dem Rest sonst an der nächsten Bande ausscheidet, bevor die Prüfung hinsieht
  await page.evaluate(() => { window.hold = setInterval(() => { const { sim } = window.vibeZero; sim.energy = sim.boosting ? 3 : 16; }, 4); }); await page.keyboard.press('Space');
  await page.waitForFunction(() => { const { boosting, alarm } = document.querySelector('#game').dataset; return boosting === 'true' && (alarm ?? '0') !== '0'; }, null, { timeout: 5000 }).catch(() => {}); const hot = await read(page);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200); await page.evaluate(() => clearInterval(window.hold));
  const held = await page.evaluate(() => { const { game, race } = window.vibeZero; return { still: game.screen.still, clock: race.clock, words: [...document.querySelectorAll('#panel .choices span')].map((e) => e.textContent).join() }; }); await page.waitForTimeout(300);
  check('Esc hält das Rennen an', held.still && held.words === 'Resume,Restart,Leave race' && held.clock === await page.evaluate(() => window.vibeZero.race.clock), held.words);
  await page.keyboard.press('KeyS'); await page.waitForTimeout(80); await page.keyboard.press('KeyS'); await page.waitForTimeout(80); await page.keyboard.press('Enter'); await ready(page);
  const e = await read(page); check('und räumt Boost und Warnung ab', hot.flags.boosting === 'true' && hot.flags.alarm !== '0' && e.flags.boosting !== 'true' && e.flags.alarm === '0', `${hot.flags.boosting}/${hot.flags.alarm} → ${e.flags.boosting}/${e.flags.alarm}`);
  check('und „Leave race“ führt zur Auswahl zurück', e.choosing && e.world === 'moondog' && e.race.length === 0 && e.pick.length === 4);
  await page.keyboard.press('KeyA'); await page.waitForTimeout(60); await page.keyboard.press('Enter');
  await inHangar(page); check('Enter gilt auch, während die Blende noch zugeht', (await read(page)).world === 'saltglass');
  await page.keyboard.press('Enter'); await inGrid(page);

  // Speicher: Nach dem Bestätigen liegt nur noch eine Strecke auf der Grafikkarte, und beim Hin und Her wächst nichts
  const sizes = [];
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Escape'); await ready(page); await page.keyboard.press(i % 2 ? 'KeyA' : 'KeyD'); await settled(page, i % 2 ? 'saltglass' : 'moondog'); await page.keyboard.press('Enter');
    await inHangar(page); await page.keyboard.press('Enter'); await inGrid(page); await page.waitForTimeout(300); const { memory } = await read(page); sizes.push([memory.geometries, memory.textures]);
  }
  check('Speicher wächst nicht', String(sizes[0]) === String(sizes[2]) && String(sizes[1]) === String(sizes[3]), JSON.stringify(sizes));
  await page.reload({ waitUntil: 'load' }); await pass(page); check('merkt sich die letzte Strecke', (await read(page)).name === 'Saltglass Barrage');
  await page.goto(`${base}/?level=4&track=mirage`, { waitUntil: 'load' }); await ready(page, () => window.vibeZero); const f = await read(page);
  check('?track= geht an der Auswahl vorbei', !f.choosing && f.world === 'mirage');
  await page.close();
}

async function finger() {
  for (const [name, W, H] of [['hochkant', 390, 750], ['quer', 844, 340]]) {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await context.newPage(); watch(page); await last(page, 'race'); await page.goto(`${base}/?level=4`, { waitUntil: 'load' }); await pass(page);
    const box = (q) => page.evaluate((n) => { const r = document.querySelector(n).getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, q);
    const tap = async (q) => { const r = await box(q); await page.touchscreen.tap(r.x + r.w / 2, r.y + r.h / 2); };
    const a = await read(page); const [go, plan, title, where, turn] = [await box('.go'), await box('.plan .road'), await box('.title .name'), await box('.title .where'), await box('.title .turn:not(.under)')];
    check(`${name}: Auswahl mit Taste „Next“`, a.choosing && a.pick.length === 4 && a.race.length === 0 && (await page.textContent('.go b')) === 'Next', a.race.join(' '));
    check(`${name}: Lenkung und Bremse sind weg`, (await box('.brake')).w === 0 && (await box('.steer')).w === 0);
    const apart = (p, q) => p.r < q.x || q.r < p.x || p.b < q.y || q.b < p.y;
    check(`${name}: Taste, Karte und Name liegen frei`, apart(go, plan) && apart(plan, title) && apart(plan, where) && apart(go, where) && title.x > turn.x && title.r < turn.r && turn.x >= 0 && turn.r <= W && plan.r <= W, `Name ${title.x.toFixed(0)}–${title.r.toFixed(0)}`);
    await page.touchscreen.tap(W * 0.93, title.y + 10); await settled(page, 'moondog'); check(`${name}: rechts tippen blättert`, (await read(page)).name === 'Moondog Ridge');
    const one = (await read(page)).memory;
    await page.touchscreen.tap(W / 2, title.y - 30); await page.waitForTimeout(500); check(`${name}: in die Mitte tippen startet nichts`, (await read(page)).choosing);
    const cdp = await context.newCDPSession(page); const send = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: title.y + 20, id: 1 }] });
    await page.touchscreen.tap(W * 0.07, title.y + 10); await settled(page, 'saltglass'); check(`${name}: links tippen blättert zurück`, (await read(page)).name === 'Saltglass Barrage');
    await send('touchStart', W * 0.65); await send('touchMove', W * 0.5); await send('touchMove', W * 0.4); await send('touchEnd'); await settled(page, 'moondog'); check(`${name}: wischen blättert`, (await read(page)).name === 'Moondog Ridge'); const two = (await read(page)).memory;
    check(`${name}: nur eine Strecke im Speicher`, two.geometries === one.geometries && two.textures === one.textures, `${two.geometries} Netze, ${two.textures} Bilder`);
    await tap('.go'); await inHangar(page); await page.waitForTimeout(300); await tap('.go'); await inGrid(page); await page.waitForTimeout(400);
    const b = await read(page); check(`${name}: „Race“ führt in die Aufstellung`, b.flags.stand === 'wait' && b.phase === 'grid' && (await page.textContent('.go b')) === 'Start');
    const [tracks, sound] = [await box('.tracks'), await box('.sound')]; check(`${name}: Taste für die Auswahl ist da`, tracks.w >= 48 && tracks.h >= 48 && apart(tracks, sound), `${tracks.x.toFixed(0)}, ${tracks.y.toFixed(0)}`);
    await tap('.go'); await page.waitForTimeout(400); const c = await read(page); check(`${name}: „Start“ zündet die Ampel, die Taste verschwindet`, c.phase === 'lights' && (await box('.tracks')).w === 0);
    await page.waitForTimeout(3200); await tap('.hold'); await page.waitForTimeout(400); const held = await page.evaluate(() => [window.vibeZero.game.screen.still, document.querySelector('.go b').textContent, ...[...document.querySelectorAll('#pads .choices button')].filter((e) => e.checkVisibility()).map((e) => { const r = e.getBoundingClientRect(); return r.height >= 48 && r.right <= innerWidth && r.bottom <= innerHeight ? e.textContent : `${e.textContent} liegt falsch`; })].join());
    check(`${name}: die Pausentaste hält an, die Worte liegen bei den Daumen`, held === 'true,Resume,Restart,Leave race', held);
    await page.locator('#pads .choices button').nth(2).tap(); await ready(page); check(`${name}: zurück zur Auswahl`, (await read(page)).choosing);
    await context.close();
  }
}

/** Nach dem Wechsel sieht eine Strecke genauso aus wie nach dem direkten Aufruf. */
async function bild() {
  const shot = async (query, moves) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }); watch(page); await last(page, 'race'); await page.goto(`${base}/?rivals=0&freeze&level=0&mirror=0${query}`, { waitUntil: 'load' }); await ready(page, () => window.vibeZero?.step);
    await page.evaluate(() => { const z = window.vibeZero; z.clockTo = (t) => { z.passed ??= 0; z.step(t - z.passed); z.passed = t; }; z.clockTo(0.5); });
    for (const [key, t] of moves) { await page.keyboard.press(key); await page.evaluate((s) => window.vibeZero.clockTo(s), t); }
    const out = [];
    for (const [i, s] of [0, 3000, 7000, 11000].entries()) {
      await page.evaluate(([at, t]) => { const z = window.vibeZero; z.clockTo(t); z.sim.placeAt(at, 0, 0); z.clockTo(t + 1 / 60); }, [s, 5 + i]);
      await page.addStyleTag({ content: '#hud, #pads { visibility: hidden !important } #hud * { visibility: hidden !important }' }); await page.waitForTimeout(120); out.push((await page.screenshot()).toString('base64'));
    }
    await page.close(); return out;
  };
  const tools = await browser.newPage();
  const differ = (a, b) => tools.evaluate(async ([p, q]) => {
    const load = async (s) => { const i = new Image(); i.src = `data:image/png;base64,${s}`; await i.decode(); const c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height).data; };
    const [x, y] = [await load(p), await load(q)]; let n = 0; for (let k = 0; k < x.length; k += 4) if (Math.abs(x[k] - y[k]) + Math.abs(x[k + 1] - y[k + 1]) + Math.abs(x[k + 2] - y[k + 2]) > 6) n++; return n;
  }, [a, b]);
  const go = [['Enter', 3.5], ['Enter', 4]];
  const cases = [['moondog', [['Space', 0.8], ['Space', 2.4], ['KeyD', 3], ...go]], ['nightpour', [['Space', 0.8], ['Space', 2.4], ['KeyA', 3], ...go]], ['saltglass', [['Space', 0.8], ['Space', 2.4], ['KeyD', 2.7], ['KeyA', 3], ...go]]];
  const compare = async ([world, moves]) => {
    const direct = await shot(`&track=${world}`, []); const changed = await shot('', moves);
    const n = []; for (let i = 0; i < direct.length; i++) n.push(await differ(direct[i], changed[i]));
    check(`${world} sieht nach dem Wechsel gleich aus`, n.every((k) => k < 40), `${n.join(', ')} abweichende Bildpunkte`);
  };
  await Promise.all(cases.slice(0, 2).map(compare)); await compare(cases[2]); // drei zugleich wären zu viel
}

try {
  for (const part of parts) await { ablauf, finger, bild }[part]();
  check('keine Fehler in der Konsole', errors.length === 0, errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
}
console.log(failed ? `${failed} Prüfungen fehlgeschlagen` : 'alles in Ordnung');
process.exitCode = failed ? 1 : 0;
