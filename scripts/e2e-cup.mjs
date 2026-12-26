// Spielt den Cup einmal durch, mit echten Tasten: Karten, Gleiter, vier Rennen, Zwischenstand, Aufhören und Fortsetzen, Siegerehrung.
// node scripts/e2e-cup.mjs [tasten|finger]   (BASE_URL überschreibt die Adresse, ohne Angabe läuft beides)
import { chromium } from 'playwright-core';
import { inCards, inGrid, inHangar, next, skipFlight, toCards } from './flow.mjs';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:5188';
const parts = process.argv[2] ? [process.argv[2]] : ['tasten', 'finger'];
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
let failed = 0;
const errors = [];
const watch = (page) => { page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); };
/** Was gerade zu sehen ist und wie es um den Cup steht. */
const read = (page) => page.evaluate(() => {
  const { game, world, glider, race, me } = window.vibeZero;
  const words = (q) => [...document.querySelectorAll(q)].filter((e) => e.checkVisibility({ visibilityProperty: true })).map((e) => e.textContent.trim());
  return {
    flags: { ...document.querySelector('#game').dataset }, world, glider, phase: race.phase, finish: me.finish, place: me.place, launch: me.launch,
    event: document.querySelector('[data-hud=event]').textContent, head: words('#panel h2').join(), sub: words('#panel p').join('|'), offers: words('.choices button').join(), on: words('.choices .on').join(), go: document.querySelector('.go b').textContent,
    rows: words('#panel .rows p').length, me: words('#panel .rows .me, #panel .rows .you').join(), cards: words('.options button').join(), front: document.querySelector('#modes .on')?.textContent ?? '',
    races: game.session.raced, mode: game.session.mode, choice: game.session.choice, points: game.session.raced ? game.session.mine.points : 0, kept: JSON.parse(localStorage.getItem('vibe-zero.cup.v1') || 'null'), won: JSON.parse(localStorage.getItem('vibe-zero.trophies.v1') ?? '{}'),
    tags: [...document.querySelectorAll('#panel .tag')].map((e) => { const r = e.getBoundingClientRect(); return { text: e.textContent, x: r.x + r.width / 2 }; }),
  };
});
const panel = (page, kind, timeout = 15000) => page.waitForFunction((k) => document.querySelector('#game').dataset.panel === k, kind, { timeout });
/** Vom Stand über die Ampel bis ins Ziel. Der Spieler wird Erster oder kommt als `place` an. */
async function drive(page, touch, place = 1) {
  if (touch) await next(page); else await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.vibeZero.race.phase === 'green' && window.vibeZero.race.clock > 0.6, null, { timeout: 15000 });
  await page.evaluate((place) => {
    const { race, me } = window.vibeZero; const goal = race.laps * me.sim.track.length;
    race.racers.filter((r) => r !== me).forEach((r, i) => { r.sim.energy = 90; r.sim.odometer = i < place - 1 ? goal - 5 - i * 3 : goal - 900 - 30 * i; r.sim.lap = race.laps; r.sim.nextLine = goal; });
    me.sim.energy = 90; me.sim.odometer = goal - 100; me.sim.lap = race.laps; me.sim.nextLine = goal;
  }, place);
  await page.waitForFunction(() => window.vibeZero.me.finish > 0, null, { timeout: 15000 });
  if (!touch) await page.keyboard.up('KeyW');
  await panel(page, 'result');
  if (!touch) { await page.keyboard.press('Escape'); await page.waitForTimeout(80); } // eben erst im Ziel, das zählt noch nicht
  const early = await page.evaluate(() => document.querySelector('#game').dataset.panel === 'result');
  await page.waitForTimeout(1100);
  return early;
}

async function run(name, options) {
  const touch = Boolean(options.hasTouch);
  const check = (what, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FEHL'} ${name}: ${what} ${detail}`); };
  const context = await browser.newContext(options); const page = await context.newPage(); watch(page);
  const tap = async (word) => { const r = await page.locator('#pads .choices button', { hasText: word }).boundingBox(); await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); };
  /** Wählt ein Wort: mit dem Finger direkt, sonst mit den Pfeilen und Enter. */
  const pick = async (word, steps) => { if (touch) await tap(word); else { for (let i = 0; i < steps; i++) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(80); } await page.keyboard.press('Enter'); } };
  await page.goto(`${base}/?level=4`);
  await toCards(page); await page.waitForTimeout(300);
  const a = await read(page);
  check('beim ersten Besuch liegt der Cup vorn, Medium ist gewählt', a.front.startsWith('Cup') && a.mode === 'cup' && a.choice === 'medium', `${a.front}, ${a.choice}`);
  await next(page); await inHangar(page); await page.waitForTimeout(300);
  check('gleich zum Gleiter, die Strecken stehen fest', (await read(page)).world === 'saltglass');
  await next(page); await page.waitForFunction(() => window.vibeZero.racing && !window.vibeZero.dark, null, { timeout: 20000 });
  const flying = await page.evaluate(() => document.querySelector('#game').dataset.fly);
  if (touch) await skipFlight(page); else await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const b = await read(page);
  check('ein kurzer Flug, dann steht die Aufstellung', flying === 'true' && b.flags.fly === 'false' && b.event === 'Arclight Cup, race 1 of 4' && b.phase === 'grid', b.event);

  const calm = await drive(page, touch); const c = await read(page);
  check('ein Druck auf Esc gleich nach der Linie überspringt nichts', calm);
  check('im Ziel steht das Ergebnis, noch zählt es nicht', c.place === 1 && c.races === 0 && c.kept === null && (touch ? c.go === 'Next' && c.offers === 'Race again' : c.offers === 'Standings,Race again'), c.offers);
  await pick('Race again', 1); await page.waitForTimeout(300); const d = await read(page);
  check('noch einmal fahren geht, so oft man will', d.phase === 'grid' && d.races === 0 && d.event === 'Arclight Cup, race 1 of 4');
  await drive(page, touch, 3); await next(page); await panel(page, 'table'); await page.waitForTimeout(500); const e = await read(page);
  check('der Zwischenstand zählt den dritten Platz', e.races === 1 && e.points === 22 && e.kept?.races.length === 1 && e.head === 'Standings' && e.sub.includes('After race 1 of 4'), `${e.points} Punkte, ${e.sub.slice(0, 60)}`);

  const size = page.viewportSize(); const heard = await page.evaluate(() => { const { ears } = window.vibeZero.game.race; const update = ears.update; window.heard = 0; ears.update = function (...a) { window.heard++; return update.apply(this, a); }; return window.vibeZero.game.audio.ready; });
  if (!touch) { await page.keyboard.press('KeyM'); await page.keyboard.press('KeyM'); }
  await page.setViewportSize({ width: size.width, height: size.height - 60 }); await page.waitForTimeout(200); await page.setViewportSize(size); await page.waitForTimeout(200);
  check('unter dem Zwischenstand bleibt das Triebwerk still', heard && await page.evaluate(() => window.heard === 0));

  await next(page); await inGrid(page); await page.waitForTimeout(300); const f = await read(page);
  check('weiter auf der zweiten Strecke', f.world === 'moondog' && f.event === 'Arclight Cup, race 2 of 4', `${f.world}, ${f.event}`);
  if (touch) await next(page); else await page.keyboard.press('KeyW', { delay: 150 });
  await page.waitForFunction(() => window.vibeZero.race.phase === 'green', null, { timeout: 15000 });
  if (touch) { const r = await page.locator('.hold').boundingBox(); await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); } else await page.keyboard.press('Escape');
  await panel(page, 'pause'); await page.waitForTimeout(200); const g = await read(page);
  check('die Pause nennt den Cup und bietet das Aufhören an', g.sub === 'Arclight Cup, race 2 of 4' && g.offers.endsWith('Restart,Save and leave'), g.offers);
  await pick('Save and leave', 2); await inCards(page); await page.waitForTimeout(300); const h = await read(page);
  check('aufgehört wird bei den Karten, der Cup wartet', h.cards.startsWith('Continue,New cup') && h.front.includes('after one race') && h.kept.races.length === 1, `${h.front}, ${h.cards}`);

  await page.reload(); await toCards(page); await page.waitForTimeout(300);
  check('auch nach dem Neuladen', (await read(page)).cards.startsWith('Continue,New cup'));
  await next(page); await inGrid(page); await page.waitForTimeout(300); const i = await read(page);
  check('Continue führt ohne Umweg ins zweite Rennen', i.world === 'moondog' && i.event === 'Arclight Cup, race 2 of 4' && i.glider === b.glider);
  for (const [place, world] of [[2, 'mirage'], [1, 'nightpour']]) { await drive(page, touch, place); await next(page); await panel(page, 'table'); await page.waitForTimeout(500); await next(page); await inGrid(page); check(`danach ${world}`, (await read(page)).world === world); }
  await drive(page, touch, 2); const j = await read(page);
  check('nach dem letzten Rennen geht es zur Ehrung', touch ? j.go === 'Next' : j.offers.startsWith('Final result'), j.offers);
  // Die anderen wechseln sich ab, so reicht es für den zweiten Platz: vorn steht dann ein Gegner
  await page.evaluate(() => { const { session } = window.vibeZero.game; const { races } = session.cup; session.cup.races = races.map((order) => { const rest = order.filter((w) => w !== 0 && w !== -1); return [0, -1, ...rest]; }); });
  await next(page); await panel(page, 'honor', 20000); await page.waitForFunction(() => document.querySelectorAll('#panel .tag').length === 3, null, { timeout: 15000 }); await page.waitForTimeout(1200);
  const k = await read(page); const middle = page.viewportSize().width / 2; const [first, second, third] = k.tags;
  check('zweiter: Der Sieger steht in der Mitte, der Spieler links, der Dritte rechts', k.head === '2nd place' && second.text.includes('You') && Math.abs(first.x - middle) < 60 && second.x < middle - 60 && third.x > middle + 60, k.tags.map((t) => `${t.text} ${t.x.toFixed(0)}`).join(', '));
  check('der Platz ist gemerkt, der Cup abgeschlossen', k.kept === null && k.won.medium >= 1 && k.won.medium <= 3, JSON.stringify(k.won));
  await pick('All standings', 2); await panel(page, 'table'); await page.waitForTimeout(300); const l = await read(page);
  check('alle zwanzig stehen in der Tabelle', l.rows === 20 && l.head === 'Final standings', String(l.rows));
  await next(page); await panel(page, 'honor'); await page.waitForTimeout(500);
  await pick('New cup', 1); await inHangar(page); await page.waitForTimeout(300);
  check('New cup beginnt wieder beim Gleiter auf der ersten Strecke', (await read(page)).world === 'saltglass');
  if (!touch) {
    await page.keyboard.press('Escape'); await inCards(page); await page.waitForTimeout(300); const o = await read(page);
    check('Esc führt von dort zu den Karten, kein Cup wartet', o.cards.startsWith('Easy,Medium') && o.kept === null, o.cards);
    await next(page); await inHangar(page); await page.waitForTimeout(300);
    await next(page); await inGrid(page); await page.keyboard.press('KeyW', { delay: 150 }); await page.waitForFunction(() => window.vibeZero.race.phase === 'green', null, { timeout: 15000 });
    await page.keyboard.press('Escape'); await panel(page, 'pause'); const m = await read(page); await pick('Leave cup', 2); await inCards(page); await page.waitForTimeout(300); const n = await read(page);
    check('vor dem ersten Ergebnis gibt es nichts zu sichern', m.offers.endsWith('Leave cup') && /^Easy,Medium\d?,Hard/.test(n.cards) && n.kept === null, `${m.offers}, danach ${n.cards}`);
  }
  await context.close();
}

try {
  if (parts.includes('tasten')) await run('Tastatur', { viewport: { width: 1280, height: 720 } });
  if (parts.includes('finger')) await run('Handy', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
} finally {
  await browser.close();
}
for (const e of errors) { failed++; console.log(`FEHL Fehler im Browser: ${e}`); }
console.log(failed ? `\n${failed} Fehler` : '\nAlles bestanden.');
process.exit(failed ? 1 : 0);
