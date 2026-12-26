// Prüft den Ablauf eines Rennens mit echten Tastendrücken: Aufstellung, Auswahl, Ampel, Sturz, Explosion, Ziel.
// node scripts/e2e-race.mjs   (BASE_URL überschreibt die Adresse, SHOTS=ordner speichert Bilder)
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:5188';
// TRACK=mirage prüft auf der zweiten Strecke. Mit Angabe fällt die Auswahl weg, die prüft e2e-choose.mjs
const track = `&track=${process.env.TRACK ?? 'saltglass'}`;
const shots = process.env.SHOTS;
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FEHL'} ${name} ${detail}`); };
const errors = [];
const open = async (query) => {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${base}/${query || '?'}${track}`);
  await page.waitForFunction(() => window.vibeZero?.run, null, { timeout: 60000 });
  await page.waitForTimeout(300);
  return page;
};
const shot = async (page, name) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
const read = (page) => page.evaluate(() => {
  const { sim, race, me, field, scene } = window.vibeZero;
  const hud = document.querySelector('#game');
  const text = (n) => hud.querySelector(`[data-hud='${n}']`)?.textContent;
  return {
    phase: race.phase, racers: race.order.length, mode: text('mode'), clock: race.clock, lamps: race.lamps, place: me.place, finish: me.finish, out: me.out, safe: me.safe, energy: sim.energy, v: sim.speed * 3.6, s: sim.local.s,
    ahead: race.order.filter((r) => r !== me && r.sim.distance > sim.distance).length, moved: field.ships.filter((x) => x.speed > 1).length, fleet: scene.children.some((o) => o.visible && o === field.fleet?.object),
    hud: { ...hud.dataset }, rank: text('place'), of: text('starters'), lap: text('lap'), time: text('time'), message: text('message'), result: text('result'), length: sim.track.length,
  };
});
const until = async (page, test, ms) => { const from = Date.now(); let now = await read(page); while (!test(now) && Date.now() - from < ms) { await page.waitForTimeout(12); now = await read(page); } return { ...now, after: Date.now() - from, ok: test(now) }; };

/** Drückt links oder rechts und wartet, bis die Auswahl darauf steht. Zwei Drücke im selben Bild zählten nur einmal. */
const choose = async (page, key, choice) => { await page.keyboard.press(key); await until(page, (x) => x.hud.choice === choice, 2000); return read(page); };

/** Von Hand: alles bis zum Unfall, dann das Ziel. */
async function player() {
  const page = await open('');
  const a = await read(page);
  check('beginnt in der Aufstellung als Letzter von 20', a.phase === 'grid' && a.rank === '20' && a.of === '/20' && a.lap === '1/3' && a.hud.choice === 'medium' && a.moved === 0, `${a.rank}${a.of}`);
  const h = await choose(page, 'ArrowRight', 'hard');
  check('rechts wählt Schwer, weiter rechts bleibt es dabei', h.hud.choice === 'hard' && h.hud.race === 'true' && h.rank === '20');
  await shot(page, 'klassen');
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(150);
  await choose(page, 'ArrowLeft', 'medium');
  await choose(page, 'ArrowLeft', 'easy');
  await page.reload(); await page.waitForFunction(() => window.vibeZero?.run, null, { timeout: 60000 }); await page.waitForTimeout(600);
  const kept = await read(page);
  check('die Wahl bleibt nach dem Neuladen', kept.hud.choice === 'easy' && kept.phase === 'grid', kept.hud.choice);
  const b = await choose(page, 'ArrowLeft', 'solo');
  check('links wählt das Zeitfahren: allein in der Aufstellung', b.hud.race === 'false' && b.hud.choice === 'solo' && !b.fleet && b.phase === 'grid' && b.racers === 1 && b.mode === 'Time trial' && Math.abs(b.s - b.length + 20) < 1);
  await shot(page, 'frei');
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(150);
  const c = await read(page);
  check('rechts wählt wieder das Rennen', c.hud.race === 'true' && c.fleet && c.rank === '20');
  await page.keyboard.down('KeyW');
  const lit = await until(page, (x) => x.phase === 'lights', 500);
  const seen = new Set();
  let still = true;
  const green = await until(page, (x) => { seen.add(x.lamps); if (x.phase === 'lights' && (x.v > 1 || x.moved)) still = false; return x.phase === 'green'; }, 5000);
  check('Gas schaltet die Ampel ein, bis Grün steht alles still', lit.ok && still && [1, 2, 3].every((n) => seen.has(n)), `${green.after} ms bis Grün`);
  const go = await until(page, (x) => x.v > 200 && x.moved === 19, 3000);
  check('bei Grün fahren alle los', go.ok && go.moved === 19 && go.message === 'Go', `${go.v.toFixed(0)} km/h, ${go.moved} Gegner`);
  await page.waitForTimeout(700);
  const front = await page.evaluate(() => ({ on: document.querySelector('#game').dataset.chase, name: document.querySelector("[data-hud='chaseName']").textContent, gap: document.querySelector("[data-hud='chaseGap']").textContent }));
  check('die Anzeige nennt den Vordermann', front.on === 'true' && front.name.length > 2 && /\d\.\d s/.test(front.gap), `${front.name}${front.gap}`);
  check('Platz stimmt mit der Strecke überein', (await page.evaluate(() => { const { race } = window.vibeZero; return race.order.every((r, i) => r.place === i + 1 && (i === 0 || race.order[i - 1].sim.distance >= r.sim.distance)); })));

  await page.evaluate(() => window.vibeZero.sim.lose('fall')); await page.waitForTimeout(500);
  const shown = () => page.evaluate(() => { const { blast, ship, field } = window.vibeZero; return { bang: blast.active, ship: ship.visible, wrecks: field.wrecks.filter((w) => w.blast.active).length }; });
  const boom = await shown();
  check('ein Sturz endet mit einem Knall', boom.bang && !boom.ship);
  const back = await until(page, (x) => x.safe > 0, 3000);
  check('nach einem Sturz geht es hinter der Lücke weiter', back.ok && back.v > 500 && back.energy > 70 && back.energy < 90 && back.phase === 'green', `${back.v.toFixed(0)} km/h, Energie ${back.energy.toFixed(0)}`);
  await until(page, (x) => x.hud.fade === 'false', 1000);
  const whole = await shown();
  check('danach ist der Gleiter wieder ganz', !whole.bang && whole.ship);
  await page.evaluate(() => { const { ships } = window.vibeZero.field; ships[3].lose('fall'); ships[7].lose('fall'); }); await page.waitForTimeout(300);
  const pair = await shown();
  check('zwei gestürzte Gegner explodieren zugleich', pair.wrecks === 2 && !pair.bang && pair.ship);

  await page.evaluate(() => window.vibeZero.sim.damage(1000)); await page.waitForTimeout(150);
  const bang = await read(page);
  check('ohne Energie ist das Rennen vorbei', bang.out && bang.place === 20 && bang.message === 'Eliminated');
  await page.keyboard.up('KeyW');
  const grid = await until(page, (x) => x.phase === 'grid', 3000);
  check('danach neue Aufstellung', grid.ok && !grid.out && grid.energy === 100 && grid.rank === '20' && grid.moved === 0);

  // Neues Rennen: Ein Gegner platzt nebenan. Danach kurz vor das Ziel setzen, den Rest fährt der Gleiter selbst
  await page.keyboard.down('KeyW'); await until(page, (x) => x.v > 100, 6000);
  const near = await page.evaluate(() => {
    const { sim, field } = window.vibeZero; const r = field.ships[5]; const s = sim.local.s + 10;
    r.placeAt(sim.track.wrap(s), sim.local.u / (sim.local.frame.width / 2) + (sim.local.u > 0 ? -0.3 : 0.3), sim.speed); r.energy = 9; sim.energy = 80;
    return { smoke: field.fleet.object.getObjectByName('smoke').visible };
  });
  await page.waitForTimeout(120);
  const smoke = await page.evaluate(() => window.vibeZero.field.fleet.object.getObjectByName('smoke').visible);
  check('ein Gegner mit wenig Energie zieht Rauch hinter sich her', smoke && !near.smoke);
  await page.evaluate(() => { const { sim, field } = window.vibeZero; sim.energy = 80; field.ships[5].damage(1000); }); await page.waitForTimeout(200);
  const wave = await read(page);
  check('platzt er, trifft die Druckwelle auch den Spieler', wave.energy > 60 && wave.energy < 78 && !wave.out, `Energie ${wave.energy.toFixed(0)}`);
  await page.evaluate(() => { const { sim, race } = window.vibeZero; sim.odometer += race.laps * sim.track.length; });
  const done = await until(page, (x) => x.finish > 0 && x.hud.done === 'true', 6000);
  await page.keyboard.up('KeyW');
  check('Ziel nach drei Runden', done.ok && done.hud.done === 'true' && done.result === 'Victory', `Zeit ${done.finish.toFixed(3)}`);
  await page.waitForTimeout(900);
  const roll = await read(page);
  check('im Ziel bleibt die Uhr stehen und der Autopilot fährt weiter', roll.time === done.time && roll.v > 100 && roll.hud.choice === 'easy', roll.time);
  await shot(page, 'ziel');
  await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(120);
  const pick = await read(page);
  check('im Ziel ändert links nur die Auswahl', pick.hud.choice === 'solo' && pick.hud.done === 'true');
  // Zweiter Sieg in Folge mit anderer Zeit: Die Liste muss neu sein
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(100);
  await page.keyboard.down('KeyW'); await page.keyboard.press('KeyR'); await until(page, (x) => x.phase === 'lights', 1000); await until(page, (x) => x.v > 300, 7000);
  await page.evaluate(() => { const { sim, race } = window.vibeZero; sim.odometer += race.laps * sim.track.length + 40; });
  const twice = await until(page, (x) => x.finish > 0 && x.hud.done === 'true', 6000); await page.keyboard.up('KeyW'); await page.waitForTimeout(150);
  const list = await page.evaluate(() => [...document.querySelectorAll('.results g > g .gap')].map((t) => t.textContent));
  const mine = await page.evaluate(() => document.querySelector("[data-hud='time']").textContent);
  check('zweites Ergebnis ist neu', twice.ok && twice.place === done.place && mine !== done.time && list[0] === mine, `${list[0]} statt ${done.time}`);
  await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(100);
  await page.keyboard.press('KeyR'); await page.waitForTimeout(150);
  const solo = await read(page);
  check('R beginnt mit der Auswahl', solo.hud.race === 'false' && solo.hud.done === 'false' && solo.v < 1 && !solo.fleet);
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(100);
  await page.keyboard.down('KeyW'); await until(page, (x) => x.lamps === 2, 3000);
  await page.keyboard.press('KeyR'); await page.keyboard.up('KeyW'); await page.waitForTimeout(150);
  const abort = await read(page);
  check('R bricht die Ampel ab', abort.phase === 'grid' && abort.hud.lamps === '0');
  await page.close();
}

/** Ein ganzes Rennen im Zeitraffer, mit dem ruhigen Autopiloten: Der schnelle fährt seine Energie fast leer und scheidet auf manchen Strecken immer wieder gleich aus. */
async function whole() {
  const page = await open('?auto=calm&rivals=19&freeze');
  const r = await page.evaluate(() => {
    const k = window.vibeZero; const laps = []; let lap = 1;
    // Scheidet der Autopilot aus, beginnt das Rennen von vorn, dann zählt auch die Prüfung von vorn
    for (let i = 0; !k.me.finish && i < 120 * 900; i++) { k.run(1 / 120); if (k.sim.lap < lap) { lap = 1; laps.length = 0; } if (k.sim.lap > lap) { lap = k.sim.lap; laps.push(k.sim.lastLap); } }
    for (let t = 0; t < 400 && k.race.order.some((x) => !x.finish && !x.out); t++) k.run(0.5);
    k.step(1);
    const rows = [...document.querySelectorAll('.results g > g')].filter((g) => g.style.display !== 'none').map((g) => [...g.querySelectorAll('text')].map((t) => t.textContent).join(' '));
    const best = Math.min(...laps); const time = `${Math.floor(best / 60)}:${(best % 60).toFixed(3).padStart(6, '0')}`;
    return { fastest: document.querySelector("[data-hud='resultDetail']").textContent.slice(-8), laps: time, rows, lost: k.race.order.filter((x) => !x.finish).map((x) => `${x.id}: ${x.sim.energy}`), times: k.race.order.map((x) => x.finish), out: k.race.order.filter((x) => x.out).length, places: k.race.order.map((x) => x.place) };
  });
  check('Beste Runde zählt alle drei Runden', r.fastest === r.laps, `${r.fastest} ${r.laps}`);
  const finished = r.times.filter(Boolean);
  // Wer zu oft angestoßen wird, kann ausscheiden. Mehr als zwei von 20 wären zu viele
  check('höchstens zwei scheiden aus, alle anderen kommen ins Ziel, nach Zeit sortiert', r.out <= 2 && finished.length === 20 - r.out && finished.every((t, i) => !i || t >= finished[i - 1]) && r.places.every((p, i) => p === i + 1), `${finished[0]?.toFixed(2)} bis ${finished.at(-1)?.toFixed(2)} s ${r.out ? `ausgeschieden ${r.lost.join(', ')}` : ''}`);
  check('Ergebnisliste zeigt die ersten fünf', r.rows.length >= 5 && r.rows.every((x) => !x.includes('racing')), r.rows.join(' | '));
  await shot(page, 'liste');
  await page.close();
}

try {
  await Promise.all([player(), whole()]);
  check('keine Fehler in der Konsole', errors.length === 0, errors.join(' | '));
} finally {
  await browser.close();
}
process.exitCode = failed ? 1 : 0;
