// Prüft die Auswahl des Gleiters mit echten Tasten und Fingern, das gemischte Feld, den Speicher und was ohne Netz geschieht.
// node scripts/e2e-glider.mjs [tasten|finger]   (BASE_URL überschreibt die Adresse, ohne Angabe laufen beide)
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:5188';
const parts = process.argv[2] ? [process.argv[2]] : ['tasten', 'finger'];
const NAMES = ['Limelight', 'Parallax', 'Undertow', 'Longshot'];
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FEHL'} ${name} ${detail}`); };
const errors = [];
const watch = (page) => { page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); };
const until = (page, what, arg, timeout = 30000) => page.waitForFunction(what, arg, { timeout });
const inTitle = (page) => until(page, () => window.vibeZero?.titled, null, 60000);
const inTracks = (page) => until(page, () => window.vibeZero.choosing && !window.vibeZero.dark);
const inHangar = (page) => until(page, () => window.vibeZero.hangar && !window.vibeZero.dark);
const inGrid = (page) => until(page, () => !window.vibeZero.choosing && !window.vibeZero.hangar && !window.vibeZero.dark);
/** Der genannte Gleiter ist da und an seinem Platz. */
const parked = async (page, name) => { await until(page, (id) => window.vibeZero.glider === id, name.toLowerCase()); await page.waitForTimeout(900); };
const read = (page) => page.evaluate(() => {
  const z = window.vibeZero; const seen = (q) => { const e = document.querySelector(q); return Boolean(e) && e.checkVisibility({ visibilityProperty: true }) && e.getBoundingClientRect().width > 0; };
  return { hangar: z.hangar, glider: z.glider, model: z.ship.children.map((c) => c.name).join(), shown: z.ship.visible, name: document.querySelector('.title .name').textContent, trait: document.querySelector('.title .where').textContent,
    bars: document.querySelector('.rates .full').getAttribute('d') ?? '', rates: [...document.querySelectorAll('.rates text')].map((t) => t.textContent), keys: [...document.querySelectorAll('.pickkeys text')].map((t) => t.textContent).join(' '),
    pick: ['.title .name', '.rates .full', '.turn', '.plan .road'].filter(seen), race: ['.lap', '.time', '.speed', '.marker', '.dots', '.mirror', '.map .road', '.choice text', '.help .key'].filter(seen),
    top: z.sim.params.maxSpeed, me: document.querySelector('#game').style.getPropertyValue('--me'), kept: localStorage.getItem('vibe-zero.glider.v1'), phase: z.race.phase, v: z.sim.speed, memory: [z.renderer.info.memory.geometries, z.renderer.info.memory.textures] };
});
/** Längster Abstand zwischen zwei Bildern, während `act` läuft. */
async function worst(page, act) {
  await page.evaluate(() => { window.gap = 0; window.look = true; let last = 0; const f = (t) => { if (last) window.gap = Math.max(window.gap, t - last); last = t; if (window.look) requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await act(); return page.evaluate(() => { window.look = false; return window.gap; });
}

async function tasten() {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } }); watch(page);
  await page.goto(`${base}/?level=3`, { waitUntil: 'load' }); await inTitle(page); await page.keyboard.press('Space'); await inTracks(page); await page.keyboard.press('Enter'); await inHangar(page); await page.waitForTimeout(600);
  const a = await read(page);
  check('nach der Strecke kommt der Gleiter', a.name === 'Limelight' && a.trait.length > 3 && a.glider === 'limelight' && a.shown, `${a.name}: ${a.trait}`);
  check('zeigt Name, Pfeile und Balken statt der Karte', a.pick.join() === '.title .name,.rates .full,.turn' && a.rates.length === 4 && a.bars.length > 200, a.pick.join(' '));
  check('zeigt keine Anzeige aus dem Rennen', a.race.length === 0, a.race.join(' ')); check('nennt die Tasten', a.keys === 'A D Glider Enter Race', a.keys);

  const seen = new Map([[a.name, a]]);
  for (const name of [...NAMES.slice(1), NAMES[0]]) {
    const gap = await worst(page, async () => { await page.keyboard.press('KeyD'); await page.waitForTimeout(60); const now = await read(page); check(`D nennt sofort ${name}`, now.name === name && now.kept !== name.toLowerCase()); await parked(page, name); });
    const b = await read(page); seen.set(name, b); check(`und zeigt ihn mit seinen Werten`, b.glider === name.toLowerCase() && b.kept === b.glider && b.model === name && b.shown && b.pick.length === 3, `${b.trait}, ${(b.top * 3.6).toFixed(0)} km/h, längstes Bild ${gap.toFixed(0)} ms`);
  }
  check('jeder sieht anders aus und fährt anders', ['trait', 'bars', 'top', 'me'].every((k) => new Set([...seen.values()].map((s) => s[k])).size === NAMES.length));
  const full = (await read(page)).memory; for (let i = 0; i < 4; i++) { await page.keyboard.press('KeyA'); await page.waitForTimeout(700); }
  const again = (await read(page)).memory; check('Speicher wächst beim Blättern nicht', again.join() === full.join(), `${full.join('/')} → ${again.join('/')}`);
  for (let i = 0; i < 3; i++) { await page.keyboard.press('KeyD'); await page.waitForTimeout(70); }
  await page.keyboard.press('Enter'); await inGrid(page); await page.waitForTimeout(300); const c = await read(page);
  check('schnell geblättert und bestätigt: es fährt der zuletzt genannte', c.glider === 'longshot' && c.model === 'Longshot' && c.shown && c.race.includes('.speed') && c.pick.length === 0 && c.phase === 'grid', `${c.glider}, ${c.race.length} Anzeigen`);
  const field = await page.evaluate(() => { const { field, scene, sim } = window.vibeZero; const tops = field.ships.map((s) => s.params); const drawn = []; scene.traverse((o) => { if (o.isInstancedMesh && o.count && o.name) drawn.push(`${o.name} ${o.count}`); }); return { kinds: new Set(tops).size, own: tops.filter((t) => t === sim.params).length, count: tops.length, drawn }; });
  check('das Feld fährt vier verschiedene Gleiter', field.kinds === 4 && field.count === 19, `${field.own} davon wie der Spieler, ${field.drawn.join(', ')}`);
  await page.keyboard.down('KeyW'); await until(page, () => window.vibeZero.sim.speed > 120); await page.keyboard.up('KeyW');
  await page.keyboard.press('KeyR'); await page.waitForTimeout(300); const d = await read(page); check('R stellt ihn wieder an den Start', d.phase === 'grid' && d.v === 0 && d.glider === 'longshot');
  await page.keyboard.press('Escape'); await inTracks(page); await page.keyboard.press('Enter'); await inHangar(page); await page.waitForTimeout(300); check('beim nächsten Mal steht er wieder da', (await read(page)).name === 'Longshot');
  await page.keyboard.press('Escape'); await inTracks(page); await page.waitForTimeout(300); const e = await read(page); check('Esc führt zur Strecke zurück', !e.hangar && !e.shown && e.pick.join() === '.title .name,.turn,.plan .road', e.pick.join(' '));
  await page.keyboard.press('Escape'); await inTitle(page); await page.waitForTimeout(300); check('auch auf dem Startbildschirm steht der gewählte', (await read(page)).model === 'Longshot');
  await page.reload({ waitUntil: 'load' }); await inTitle(page); check('und nach dem Neuladen', (await read(page)).model === 'Longshot');
  await page.goto(`${base}/?level=4&rivals=0&track=mirage`, { waitUntil: 'load' }); await until(page, () => window.vibeZero, null, 60000); check('ein direkter Aufruf fährt den Limelight', (await read(page)).model === 'Limelight');
  await page.goto(`${base}/?level=4&rivals=0&track=mirage&glider=undertow`, { waitUntil: 'load' }); await until(page, () => window.vibeZero, null, 60000); const f = await read(page); check('?glider= legt ihn fest', f.model === 'Undertow' && f.phase === 'grid');
  await page.close();

  // Ohne Netz: Der gemerkte fehlt, und einer aus der Auswahl lässt sich nicht laden
  const lone = await browser.newPage({ viewport: { width: 1280, height: 720 } }); lone.on('pageerror', (x) => errors.push(x.message));
  await lone.addInitScript(() => localStorage.setItem('vibe-zero.glider.v1', 'parallax')); await lone.route(/parallax\/.*\.bin/, (r) => r.abort());
  await lone.goto(`${base}/?level=4`, { waitUntil: 'load' }); await inTitle(lone); check('fehlt der gemerkte, steht der Limelight da', (await read(lone)).model === 'Limelight');
  await lone.keyboard.press('Space'); await inTracks(lone); await lone.keyboard.press('Enter'); await inHangar(lone); await lone.keyboard.press('KeyD'); await lone.waitForTimeout(1500); const g = await read(lone);
  check('lässt sich einer nicht laden, bleibt der bisherige', g.name === 'Limelight' && g.glider === 'limelight' && g.shown, g.name);
  await lone.keyboard.press('KeyA'); await parked(lone, 'Longshot'); await lone.keyboard.press('Enter'); await inGrid(lone); check('und die anderen gehen trotzdem', (await read(lone)).model === 'Longshot'); await lone.close();
}

async function finger() {
  await Promise.all([['hochkant', 390, 750], ['quer', 844, 340]].map(async ([name, W, H]) => {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: name === 'quer' ? 'reduce' : 'no-preference' });
    const page = await context.newPage(); watch(page); await page.goto(`${base}/?level=4`, { waitUntil: 'load' }); await inTitle(page);
    const box = (q) => page.evaluate((n) => { const r = document.querySelector(n).getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, q);
    const tap = async (q) => { const r = await box(q); await page.touchscreen.tap(r.x + r.w / 2, r.y + r.h / 2); };
    await page.touchscreen.tap(W / 2, H / 2); await inTracks(page); await tap('.go'); await inHangar(page); await page.waitForTimeout(500);
    const a = await read(page); check(`${name}: Auswahl mit Taste „Race“`, a.pick.length === 3 && a.race.length === 0 && (await page.textContent('.go b')) === 'Race', a.pick.join(' '));
    const [go, rates, title, where, back] = [await box('.go'), await box('.rates g'), await box('.title .name'), await box('.title .where'), await box('.tracks')];
    const apart = (p, q) => p.r < q.x || q.r < p.x || p.b < q.y || q.b < p.y;
    check(`${name}: Taste, Balken und Name liegen frei`, apart(go, rates) && apart(rates, where) && apart(go, where) && rates.x >= 0 && rates.r <= W && title.x > 0 && title.r < W, `Balken ab ${rates.x.toFixed(0)}`);
    check(`${name}: Lenkung und Bremse sind weg, die Taste zurück ist da`, (await box('.brake')).w === 0 && (await box('.steer')).w === 0 && back.w >= 48);
    await page.touchscreen.tap(W * 0.93, title.y + 10); await parked(page, 'Parallax'); const one = await read(page); check(`${name}: rechts tippen blättert`, one.name === 'Parallax' && one.model === 'Parallax');
    for (const next of ['Undertow', 'Longshot', 'Limelight', 'Parallax']) { await page.touchscreen.tap(W * 0.93, title.y + 10); await parked(page, next); }
    const two = await read(page); check(`${name}: nur ein Gleiter im Speicher`, two.memory.join() === one.memory.join(), `${one.memory.join('/')} → ${two.memory.join('/')}`);
    await page.touchscreen.tap(W / 2, title.y - 20); await page.waitForTimeout(400); check(`${name}: in die Mitte tippen startet nichts`, (await read(page)).hangar);
    await tap('.tracks'); await inTracks(page); check(`${name}: zurück zur Strecke`, true); await page.waitForTimeout(300); await tap('.go'); await inHangar(page); await page.waitForTimeout(300);
    await tap('.go'); await inGrid(page); await page.waitForTimeout(300); const b = await read(page); check(`${name}: „Race“ führt in die Aufstellung`, b.phase === 'grid' && b.model === 'Parallax' && (await page.textContent('.go b')) === 'Start');
    await context.close();
  }));
}

try {
  for (const part of parts) await { tasten, finger }[part]();
  check('keine Fehler in der Konsole', errors.length === 0, errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
}
console.log(failed ? `${failed} Prüfungen fehlgeschlagen` : 'alles in Ordnung');
process.exitCode = failed ? 1 : 0;
