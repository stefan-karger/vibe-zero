// Prüft den Startbildschirm mit echten Tasten, Gamepad und Fingern: Laden, Warten, Karten, Losfahren, Zurück.
// node scripts/e2e-title.mjs [tasten|finger]   (BASE_URL überschreibt die Adresse, ohne Angabe läuft beides)
import { chromium } from 'playwright-core';
import { inCards, inGrid, inHangar, last, next } from './flow.mjs';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:5188';
const parts = process.argv[2] ? [process.argv[2]] : ['tasten', 'finger'];
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FEHL'} ${name} ${detail}`); };
const errors = [];
const watch = (page) => { page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); };
/** Was gerade zu sehen ist. */
const read = (page) => page.evaluate(() => {
  const z = window.vibeZero;
  const seen = (q) => { const e = document.querySelector(q); return e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && e.getBoundingClientRect().width > 0; };
  const at = (q) => document.querySelector(q).getBoundingClientRect().toJSON();
  return {
    dark: Number(getComputedStyle(document.querySelector('.curtain')).opacity), above: [...document.querySelectorAll('#hud > *')].filter((e) => e.checkVisibility({ visibilityProperty: true }) && document.querySelector('.curtain').compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING).map((e) => e.classList[1] ?? e.classList[0]).join(' '),
    titled: z?.titled, choosing: z?.choosing, world: z?.world, speed: z?.sim.speed, sign: Boolean(z?.scene.getObjectByName('neon')), flags: { ...document.querySelector('#game').dataset }, prompt: document.querySelector('.prompt').textContent, cards: [...document.querySelectorAll('#modes .words b')].map((e) => e.textContent), on: document.querySelector('#modes .on b')?.textContent, at: at('.prompt span'), brandAt: at('.brand'),
    shown: ['.brand', '.prompt span', '.curtain', '.lap', '.time', '.speed', '.mirror', '.map .road', '.help .key', '.message', '.results', '.title .name', '.plan .road'].filter(seen), pads: [...document.querySelectorAll('#pads [data-pad], #pads .steer, #pads .brake')].filter((e) => e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 0).map((e) => e.dataset.pad ?? e.className),
  };
});
const waits = (page) => page.waitForFunction(() => window.vibeZero?.titled && !window.vibeZero.dark && document.querySelector('#game').dataset.title === 'wait', null, { timeout: 60000 });
const chosen = (page, timeout = 10000) => page.waitForFunction(() => window.vibeZero.choosing && !window.vibeZero.dark, null, { timeout });

async function tasten() {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } }); watch(page); await last(page, 'race');
  await page.goto(`${base}/?level=4`, { waitUntil: 'commit' });
  await page.waitForFunction(() => document.querySelector('.brand')?.getBoundingClientRect().width > 0 && getComputedStyle(document.querySelector('.curtain')).position === 'fixed');
  const l = await read(page); const middle = l.brandAt.x + l.brandAt.width / 2;
  check('beim Laden steht nur der Schriftzug da, mitten im Bild', l.flags.loading === 'true' && l.shown.includes('.brand') && l.dark === 1 && l.above === 'brand' && Math.abs(middle - 800) < 2 && l.brandAt.width > 700, `${l.above}, Blende ${l.dark}, ${l.brandAt.width.toFixed(0)} breit`);
  await waits(page); await page.waitForTimeout(1200);
  const a = await read(page);
  check('dann nur die Aufforderung, der Name hängt am Tor', a.shown.join() === '.prompt span' && a.prompt === 'Press any key' && a.sign, a.shown.join(' '));
  check('er steht vor dem Tor und wartet', a.speed === 0 && a.world === 'saltglass');

  for (const key of ['Escape', 'Shift', 'Tab', 'F2', 'CapsLock', 'NumLock', 'Control', 'KeyM', 'KeyM']) await page.keyboard.press(key);
  await page.keyboard.press('Control+KeyC'); await page.mouse.click(300, 300, { button: 'right' }); await page.waitForTimeout(200);
  check('Esc, rechte Maustaste und Tasten von Browser, System und Ton starten nichts', (await read(page)).flags.title === 'wait');

  await page.keyboard.press('NumpadEnter'); await inCards(page); await page.waitForTimeout(400); const k = await read(page);
  check('auf Druck liegen drei Karten da, die zuletzt gespielte vorn', k.flags.title === 'cards' && k.cards.join() === 'Time trial,Cup,Race' && k.on === 'Race' && k.speed === 0 && !k.shown.includes('.prompt span'), `${k.cards.join(', ')}, vorn ${k.on}`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300); check('Esc legt sie wieder weg', (await read(page)).flags.title === 'wait'); await page.keyboard.press('KeyF'); await inCards(page); await page.waitForTimeout(200);

  let t = Date.now(); await page.keyboard.press('NumpadEnter'); await page.waitForTimeout(500); const b = await read(page);
  check('auf eine Karte schießt er los', b.flags.title === 'go' && b.speed > 40 && !b.shown.includes('.prompt span'), `${b.speed.toFixed(0)} m/s nach einer halben Sekunde`);
  await chosen(page); const took = Date.now() - t; const c = await read(page);
  check('und die Auswahl kommt', c.shown.includes('.title .name') && c.flags.title === 'none' && !c.sign && took < 2500, `nach ${took} ms`);

  await page.keyboard.press('KeyD'); await page.waitForFunction(() => window.vibeZero.world === 'moondog' && !window.vibeZero.dark, null, { timeout: 30000 });
  await page.keyboard.press('Escape'); await inCards(page); await page.waitForTimeout(300); await page.keyboard.press('Escape'); await waits(page); await page.waitForTimeout(1200); const d = await read(page);
  check('Esc führt zu den Karten zurück und von dort vor das Tor der anderen Strecke', d.world === 'moondog' && d.sign && d.shown.join() === '.prompt span' && d.speed === 0, d.shown.join(' '));
  await page.keyboard.press('KeyR'); await inCards(page); await page.waitForTimeout(200); t = Date.now(); await page.keyboard.press('Space'); await page.waitForTimeout(120); await page.keyboard.press('KeyR'); await chosen(page); const quick = Date.now() - t;
  check('ein zweiter Druck kürzt ab', quick < took - 300, `${quick} statt ${took} ms`);
  await next(page); await inHangar(page); await next(page); await inGrid(page); await page.waitForTimeout(400);
  const e = await read(page); const start = await page.evaluate(() => { const { sim, race } = window.vibeZero; return { s: Math.abs(sim.track.delta(sim.track.startS, sim.local.s)), v: sim.speed, lap: sim.lapTime, best: sim.bestLap, phase: race.phase, energy: sim.energy }; });
  check('das Rennen beginnt davon unberührt', e.shown.includes('.speed') && e.shown.includes('.lap') && start.s < 130 && start.v === 0 && start.lap === 0 && start.best === 0 && start.phase === 'grid' && start.energy === 100, JSON.stringify(start));

  await page.reload({ waitUntil: 'commit' }); await page.waitForFunction(() => document.querySelector('#game')?.dataset.device); await page.keyboard.press('Space'); await waits(page); const early = await read(page); await inCards(page);
  check('ein Druck beim Laden gilt, sobald die Blende offen ist', early.flags.title === 'wait' && early.sign);
  await page.reload({ waitUntil: 'load' }); await waits(page); check('beim nächsten Mal beginnt er auf der letzten Strecke', (await read(page)).world === 'moondog');
  await page.mouse.click(300, 300); check('ein Klick gilt auch', await page.waitForFunction(() => document.querySelector('#game').dataset.title === 'cards', null, { timeout: 3000 }).then(() => true, () => false));
  await page.waitForTimeout(300); await page.locator("[data-mode='time'] .card").click(); await page.waitForTimeout(200); const m = await read(page); await page.locator("[data-mode='time'] .card").click(); await chosen(page);
  check('mit der Maus: ein Klick wählt die Karte, ein zweiter nimmt sie', m.on === 'Time trial' && m.flags.title === 'cards');
  await page.goto(`${base}/?level=4&track=saltglass`, { waitUntil: 'load' }); await page.waitForFunction(() => window.vibeZero); const f = await read(page);
  check('?track= geht daran vorbei, der Schriftzug vom Laden ist weg', !f.titled && !f.choosing && f.flags.loading === 'false' && f.shown.includes('.speed'));

  const pad = await browser.newPage({ viewport: { width: 960, height: 540 } }); watch(pad); await last(pad, 'race');
  await pad.addInitScript(() => { window.pad = { connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; navigator.getGamepads = () => [window.pad]; });
  await pad.goto(`${base}/?level=4`, { waitUntil: 'load' }); await waits(pad);
  await pad.evaluate(() => { window.pad.buttons[3] = { pressed: true, value: 1 }; }); await inCards(pad);
  check('Gamepad: jede Taste gilt', true);
  const press = async (button) => { await pad.evaluate((n) => { window.pad.buttons[n] = { pressed: true, value: 1 }; }, button); await pad.waitForTimeout(100); await pad.evaluate((n) => { window.pad.buttons[n] = { pressed: false, value: 0 }; }, button); };
  await pad.evaluate(() => { window.pad.buttons[3] = { pressed: false, value: 0 }; }); await pad.waitForTimeout(200); await press(14); await pad.waitForTimeout(150); check('Gamepad: links wählt die nächste Karte', (await read(pad)).on === 'Cup'); await press(15); await pad.waitForTimeout(150); await press(0); await chosen(pad); await pad.waitForTimeout(200); await press(1); await inCards(pad); await pad.waitForTimeout(200); await pad.evaluate(() => { window.pad.buttons[1] = { pressed: true, value: 1 }; }); await waits(pad); await pad.evaluate(() => { window.pad.buttons[1] = { pressed: false, value: 0 }; }); await pad.waitForTimeout(100); await press(1); await pad.waitForTimeout(1200);
  const g = await read(pad); check('Gamepad: B führt zurück, ein zweites B gleich danach startet nicht, die Aufforderung nennt eine Taste', g.prompt === 'Press any button' && g.shown.join() === '.prompt span', g.prompt);
}

async function finger() {
  for (const [name, W, H] of [['hochkant', 390, 750], ['quer', 844, 340]]) {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await context.newPage(); watch(page); await last(page, 'race'); await page.goto(`${base}/?level=4`, { waitUntil: 'commit' });
    await page.waitForFunction(() => document.querySelector('#game')?.dataset.device === 'touch' && getComputedStyle(document.querySelector('.curtain')).position === 'fixed');
    check(`${name}: beim Laden stehen noch keine Tasten da`, await page.evaluate(() => document.querySelector('#game').dataset.loading === 'true' && getComputedStyle(document.querySelector('#pads')).opacity === '0'));
    await waits(page); await page.waitForTimeout(1200);
    const a = await read(page); const box = await page.evaluate(() => { const r = document.querySelector('#stage').getBoundingClientRect(); return [r.width, r.height]; }); const canvas = () => page.evaluate(() => { const { width, height } = document.querySelector('#view'); return [width, height]; }); const [tw, th] = await canvas();
    check(`${name}: das Bild füllt das ganze Handy`, box[0] === W && box[1] === H && a.flags.deck === 'false', box.join(' × '));
    check(`${name}: nur Aufforderung, Ton und Vollbild`, a.prompt === 'Tap to start' && a.shown.join() === '.prompt span' && a.at.x > 0 && a.at.right < W && a.at.bottom < H && a.pads.every((p) => ['sound', 'full'].includes(p)) && a.pads.includes('sound'), `${a.shown.join(' ')} ${a.pads.join(' ')}`);
    const sound = await page.locator('.sound').boundingBox(); await page.touchscreen.tap(sound.x + sound.width / 2, sound.y + sound.height / 2); await page.waitForTimeout(300); const b = await read(page);
    check(`${name}: der Ton lässt sich ausschalten, ohne loszufahren`, b.flags.muted === 'true' && b.flags.title === 'wait');
    // Gedreht, während der Startbildschirm steht: Danach muss jede Anzeige wieder an ihrem Platz sein
    await page.setViewportSize({ width: H + 60, height: W }); await page.waitForTimeout(400); await page.setViewportSize({ width: W, height: H }); await page.waitForTimeout(400);
    await page.touchscreen.tap(W / 2, H * 0.4); await inCards(page); await page.waitForTimeout(300); const k = await read(page); await page.evaluate(() => document.querySelector('.go').getBoundingClientRect());
    check(`${name}: tippen zeigt die Karten und eine Taste zum Weitergehen`, k.on === 'Race' && k.pads.includes('go') && k.flags.deck === 'false', k.pads.join(' '));
    await next(page); await chosen(page); await page.waitForTimeout(300); const c = await read(page);
    check(`${name}: danach ist das Bedienfeld da`, c.choosing && c.flags.deck === String(name === 'hochkant') && c.pads.some((p) => p === 'go'), c.pads.join(' '));
    await next(page); await inHangar(page); await next(page); await inGrid(page); await page.waitForTimeout(400);
    const places = () => page.evaluate(() => ['.lap', '.time', '.speed', '.map .road', '.go', '.sound'].map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); }).join(' '));
    const after = await places(); const race = await canvas(); check(`${name}: er zeichnet nicht mehr Bildpunkte als das Rennen`, tw * th <= race[0] * race[1] * 1.01, `${tw} × ${th}, im Rennen ${race.join(' × ')}`); await page.goto(`${base}/?level=4&track=saltglass`, { waitUntil: 'load' }); await page.waitForFunction(() => window.vibeZero); await page.waitForTimeout(500);
    check(`${name}: im Rennen sitzt jede Anzeige wie ohne Startbildschirm`, after === await places() && race.join() === (await canvas()).join(), after);
    await context.close();
  }
}

try {
  for (const part of parts) await { tasten, finger }[part]();
  check('keine Fehler in der Konsole', errors.length === 0, errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
}
console.log(failed ? `${failed} Prüfungen fehlgeschlagen` : 'alles in Ordnung');
process.exitCode = failed ? 1 : 0;
